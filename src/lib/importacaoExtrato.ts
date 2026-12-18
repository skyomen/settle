import { CONTA_CORRENTE, type EstadoOutliers, type InstrumentoExtrato, type Linha, type ReferenciaExtrato, type Tick } from "@/types/outliers";
import { dataDaCompraNaLinha, isoDaPostagem } from "@/lib/ciclo";
import { execucaoDoMes } from "@/lib/fechamento";
import { catRepasses, fmtBRLcent, mesLabel } from "@/lib/outliers";

export interface ItemImportacaoExtrato {
  referencia: { chave: string };
  data: string;
  descricao: string;
  valor: number;
  direcao: "entrada" | "saida";
  /** `recebimento`: o Pix de um familiar (DEC-O-0023), que só o motor do banco dá */
  tipo: "entrada" | "saida" | "transferencia" | "estorno" | "pagamento-fatura" | "ignorar" | "recebimento";
  /** o familiar do recebimento */
  familiar?: string;
  categoria?: string;
  budgetId?: string;
  /**
   * O budget foi o motor do banco que pôs, e não o dono (F1, DEC-O-0024): a avulsa nasce com a
   * marca da Fase 1b, que a tela inicial conta. Só o motor a dá.
   */
  classificadoSozinho?: true;
  /** Respostas explícitas sobre inclusão nas âncoras de saldo após a transferência. */
  confirmacoes?: Record<string, boolean>;
  /** Contraparte: destino de uma saída ou origem de uma entrada. */
  contaDestino?: string;
  cartaoFatura?: string;
  mesFatura?: number;
  vinculoExistente?: ReferenciaExtrato["vinculos"][number];
  /**
   * Quantos dias a data do banco pode distar da do lançamento vinculado. Ausente é zero, a
   * data idêntica da importação manual; o banco (Fase 4) aceita a conta paga antes do
   * vencimento e a compra que o cartão posta no dia seguinte (DEC-O-0019), nunca além de
   * `TOLERANCIA_DO_BANCO`.
   */
  toleranciaDias?: number;
  /** Confirma que uma operação idêntica é outra ocorrência, não o segundo extrato do mesmo evento. */
  outraOcorrencia?: boolean;
  /**
   * A parcela N de M que o banco informa no cartão (Fase 4, T22). Com ela o vínculo confere o
   * número da parcela no mês, não a data, e o lançamento novo nasce parcelado, de N a M.
   */
  parcela?: { numero: number; total: number; compra?: string };
  /**
   * O banco é a verdade (DEC-O-0018, Fase 4, T23): o pagamento que ele informa substitui o
   * valor pago que o dono marcou na fatura, em vez de ser recusado. Na linha do mês da conta
   * (DEC-O-0023), o vínculo aceita outro valor e outro dia do mesmo mês, e o tique fica com os do banco.
   */
  valorDoBanco?: true;
  /**
   * A fatura que o banco pagou em partes (DEC-O-0018): esta com as partes do banco já ligadas a
   * ela, que o tique recebe. Só o motor do banco a dá, e só quando todo vínculo da fatura neste
   * instrumento é parte que o bruto ainda traz; sem ela, a fatura já conciliada recusa o item.
   */
  somaDoBanco?: number;
  /**
   * A linha do cartão que o banco cobra (Fase 4, M4; DEC-O-0023): o vínculo confere o mês da
   * fatura da compra, e não o valor nem a data, e o mês da linha fica com este valor. Só o
   * motor do banco o dá (`decidir/cartao.ts`).
   */
  valorDoMes?: number;
}

export interface LoteImportacaoExtrato {
  instrumento: InstrumentoExtrato;
  itens: ItemImportacaoExtrato[];
}

export interface MapeamentoCSV {
  separador: ";" | ",";
  cabecalho: boolean;
  data: number;
  descricao: number;
  valor: number;
  id?: number;
  direcao?: number;
  convencao: "negativo-saida" | "positivo-saida" | "coluna";
  debito?: string;
  credito?: string;
  decimal: "virgula" | "ponto";
}

export interface ItemLidoExtrato {
  chaveOrigem: string;
  idExterno?: string;
  data: string;
  descricao: string;
  valor: number;
  direcao: "entrada" | "saida";
  tipoOriginal: string;
  linha: number;
}

export interface ExtratoLido {
  itens: ItemLidoExtrato[];
  avisos: string[];
  erros: string[];
  origem?: { tipo: "conta" | "cartao"; identificacao: string; banco?: string; moeda: string };
}

export const LIMITE_BYTES_EXTRATO = 5 * 1024 * 1024;
export const LIMITE_ITENS_EXTRATO = 5000;

/** CSV com aspas pode conter separadores e quebras de linha dentro da célula. */
export function linhasCSV(texto: string, separador: ";" | ","): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [], celula = "", citada = false, fechada = false;
  const adicionarCelula = () => { linha.push(celula); celula = ""; fechada = false; };
  const adicionarLinha = () => {
    adicionarCelula();
    if (linha.some(c => c.trim() !== "")) linhas.push(linha);
    linha = [];
    if (linhas.length > LIMITE_ITENS_EXTRATO + 1) throw new Error("O extrato excede 5.000 movimentos. Divida o arquivo antes de importar.");
  };
  texto = texto.replace(/^\uFEFF/, "");
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (citada) {
      if (c === '"' && texto[i + 1] === '"') { celula += '"'; i++; }
      else if (c === '"') { citada = false; fechada = true; }
      else celula += c;
    } else if (c === separador) adicionarCelula();
    else if (c === "\r" || c === "\n") { adicionarLinha(); if (c === "\r" && texto[i + 1] === "\n") i++; }
    else if (c === '"' && celula === "" && !fechada) citada = true;
    else if (fechada || c === '"') throw new Error("CSV com aspas inválidas. Confira as células entre aspas e o separador escolhido.");
    else celula += c;
  }
  if (citada) throw new Error("CSV com aspas não fechadas.");
  adicionarLinha();
  return linhas;
}

export function dataDoExtrato(texto: string, ofx = false): string | undefined {
  const t = texto.trim();
  const partes = ofx ? /^(\d{4})(\d{2})(\d{2})(?:\d{6}(?:\.\d+)?(?:\[[^\]]+\])?)?$/.exec(t)
    : /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const br = !ofx && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (!partes && !br) return undefined;
  const [ano, mes, dia] = partes ? partes.slice(1, 4).map(Number) : [Number(br![3]), Number(br![2]), Number(br![1])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (ano < 1900 || ano > 9999 || d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return undefined;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** O formato decimal é escolhido; "1,234" nunca vira silenciosamente R$ 1,23. */
export function valorDoExtrato(texto: string, decimal: MapeamentoCSV["decimal"]): number | undefined {
  let t = texto.trim().replace(/^R\$\s*/, "");
  if (/^\(.*\)$/.test(t)) t = `-${t.slice(1, -1)}`;
  const formato = decimal === "virgula"
    ? /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/
    : /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
  if (!formato.test(t)) return undefined;
  const n = Number(decimal === "virgula" ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""));
  if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER / 100) return undefined;
  return Math.round(n * 100) / 100;
}

function textoXML(texto: string): string {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (todo, entidade: string) => {
    const nome = entidade.toLowerCase();
    const especiais: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    if (especiais[nome]) return especiais[nome];
    const n = nome.startsWith("#x") ? parseInt(nome.slice(2), 16) : Number(nome.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : todo;
  }).trim();
}

function campoOFX(texto: string, tag: string): string {
  const m = new RegExp(`<(?:(?:[\\w-]+):)?${tag}\\s*>([^<]*)`, "i").exec(texto);
  return m ? textoXML(m[1]) : "";
}

async function hash(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** A chave nasce do extrato original; editar categoria, destino ou descrição não a muda. */
async function atribuirChaves(itens: Omit<ItemLidoExtrato, "chaveOrigem">[], erros: string[]): Promise<ItemLidoExtrato[]> {
  const ocorrencias = new Map<string, number>(), ids = new Map<string, string>();
  const saida: ItemLidoExtrato[] = [];
  for (const item of itens) {
    const base = JSON.stringify([item.data, Math.round(item.valor * 100), item.direcao, item.descricao.trim().replace(/\s+/g, " ")]);
    let chaveOrigem: string;
    if (item.idExterno) {
      chaveOrigem = `id:${await hash(item.idExterno)}`;
      const anterior = ids.get(chaveOrigem);
      if (anterior && anterior !== base) erros.push(`Registro ${item.linha}: o mesmo identificador externo aparece com dados diferentes. Corrija o extrato antes de importar.`);
      ids.set(chaveOrigem, base);
    } else {
      const assinatura = await hash(base);
      const numero = (ocorrencias.get(assinatura) ?? 0) + 1;
      ocorrencias.set(assinatura, numero);
      chaveOrigem = `fp:${assinatura}:${numero}`;
    }
    saida.push({ ...item, chaveOrigem });
  }
  return saida;
}

export async function lerExtrato(texto: string, opcoes: { formato: "ofx" | "csv"; csv?: MapeamentoCSV }): Promise<ExtratoLido> {
  const resultado: ExtratoLido = { itens: [], avisos: [], erros: [] };
  const itens: Omit<ItemLidoExtrato, "chaveOrigem">[] = [];
  if (new TextEncoder().encode(texto).length > LIMITE_BYTES_EXTRATO) return { ...resultado, erros: ["Arquivo maior que 5 MB. Divida o extrato antes de importar."] };
  try {
    if (opcoes.formato === "csv") {
      const m = opcoes.csv;
      if (!m) throw new Error("Defina o mapeamento de colunas do CSV.");
      if ([m.data, m.descricao, m.valor, ...(m.id === undefined ? [] : [m.id]), ...(m.convencao === "coluna" ? [m.direcao ?? -1] : [])].some(i => !Number.isInteger(i) || i < 0)) throw new Error("Escolha as colunas de data, descrição, valor e direção, quando usada.");
      if (m.convencao === "coluna" && (!m.debito?.trim() || !m.credito?.trim() || m.debito.trim().toLowerCase() === m.credito.trim().toLowerCase())) throw new Error("Informe textos distintos para débito e crédito na coluna de direção.");
      const linhas = linhasCSV(texto, m.separador);
      const dados = m.cabecalho ? linhas.slice(1) : linhas;
      if (dados.length > LIMITE_ITENS_EXTRATO) throw new Error("O extrato excede 5.000 movimentos. Divida o arquivo antes de importar.");
      dados.forEach((l, i) => {
        const linha = i + (m.cabecalho ? 2 : 1);
        const data = dataDoExtrato(l[m.data] ?? "");
        const valor = valorDoExtrato(l[m.valor] ?? "", m.decimal);
        const descricao = l[m.descricao]?.trim();
        let direcao: "entrada" | "saida" = m.convencao === "positivo-saida" ? (Number(valor) > 0 ? "saida" : "entrada") : (Number(valor) < 0 ? "saida" : "entrada");
        if (m.convencao === "coluna") {
          const textoDirecao = l[m.direcao!]?.trim().toLowerCase();
          if (textoDirecao !== m.debito!.trim().toLowerCase() && textoDirecao !== m.credito!.trim().toLowerCase()) { resultado.erros.push(`Registro ${linha}: direção não reconhecida. Confira os textos de débito e crédito.`); return; }
          direcao = textoDirecao === m.debito!.trim().toLowerCase() ? "saida" : "entrada";
        }
        if (!data || valor === undefined || valor === 0 || !descricao) { resultado.erros.push(`Registro ${linha}: ${!data ? "data inválida (use dd/mm/aaaa ou aaaa-mm-dd)" : valor === undefined || valor === 0 ? "valor inválido ou zero para o formato decimal escolhido" : "descrição vazia"}.`); return; }
        itens.push({ data, descricao, valor: Math.abs(valor), direcao, tipoOriginal: "CSV", linha, ...(m.id !== undefined && l[m.id]?.trim() ? { idExterno: l[m.id].trim() } : {}) });
      });
      resultado.avisos.push("CSV em reais. O sinal ou a coluna de direção segue a convenção escolhida acima.");
    } else {
      if (/<!DOCTYPE|<!ENTITY/i.test(texto)) throw new Error("OFX com declaração de entidades não é aceito. Exporte um OFX bancário sem entidades externas.");
      const extratos = [...texto.matchAll(/<(?:[\w-]+:)?(STMTRS|CCSTMTRS)\s*>([\s\S]*?)<\/(?:[\w-]+:)?\1\s*>/gi)];
      if (extratos.length !== 1) throw new Error(extratos.length > 1 ? "Este OFX contém mais de uma conta ou cartão. Exporte um instrumento por arquivo para selecionar o destino com segurança." : "OFX bancário não reconhecido. São aceitos extratos de conta ou cartão em OFX 1 e 2.");
      const trecho = extratos[0][2];
      const moeda = campoOFX(trecho, "CURDEF").toUpperCase();
      resultado.origem = { tipo: extratos[0][1].toUpperCase() === "CCSTMTRS" ? "cartao" : "conta", identificacao: campoOFX(trecho, "ACCTID") || "Identificação não informada", banco: campoOFX(trecho, "BANKID") || undefined, moeda };
      if (moeda !== "BRL") throw new Error(`Moeda ${moeda || "não informada"}: importe um extrato em BRL. Não fazemos conversão automática.`);
      const registros = [...trecho.matchAll(/<(?:[\w-]+:)?STMTTRN\s*>([\s\S]*?)<\/(?:[\w-]+:)?STMTTRN\s*>/gi)];
      const aberturas = trecho.match(/<(?:[\w-]+:)?STMTTRN\s*>/gi)?.length ?? 0;
      if (registros.length !== aberturas) throw new Error("OFX incompleto: há um movimento sem fechamento. Exporte o arquivo novamente.");
      if (registros.length > LIMITE_ITENS_EXTRATO) throw new Error("O extrato excede 5.000 movimentos. Divida o arquivo antes de importar.");
      registros.forEach((r, i) => {
        const linha = i + 1, trn = r[1];
        if (campoOFX(trn, "CORRECTFITID") || campoOFX(trn, "CORRECTACTION")) { resultado.erros.push(`Registro ${linha}: correção OFX exige conferência manual do lançamento original. Nenhuma correção será aplicada automaticamente.`); return; }
        if (/<(?:[\w-]+:)?CURRENCY\s*>/i.test(trn)) { resultado.erros.push(`Registro ${linha}: moeda própria do movimento exige conversão e não será importada automaticamente.`); return; }
        const data = dataDoExtrato(campoOFX(trn, "DTPOSTED"), true);
        const valor = valorDoExtrato(campoOFX(trn, "TRNAMT"), "ponto");
        const nome = campoOFX(trn, "NAME"), memo = campoOFX(trn, "MEMO");
        const descricao = [nome, memo && memo !== nome ? memo : ""].filter(Boolean).join(" · ");
        if (!data || valor === undefined || valor === 0 || !descricao) { resultado.erros.push(`Registro ${linha}: ${!data ? "data OFX inválida" : valor === undefined || valor === 0 ? "valor OFX inválido ou zero" : "descrição OFX ausente"}.`); return; }
        const idExterno = campoOFX(trn, "FITID");
        itens.push({ data, valor: Math.abs(valor), direcao: valor < 0 ? "saida" : "entrada", descricao, tipoOriginal: campoOFX(trn, "TRNTYPE") || "Não informado", linha, ...(idExterno ? { idExterno } : {}) });
      });
      resultado.avisos.push("A direção vem do sinal TRNAMT do OFX. O tipo informado pelo banco não altera o sinal nem escolhe a categoria.");
    }
    resultado.itens = await atribuirChaves(itens, resultado.erros);
    if (!resultado.itens.length && !resultado.erros.length) resultado.avisos.push("O arquivo não contém movimentos.");
    if (resultado.itens.some(i => !i.idExterno)) resultado.avisos.push("Sem identificador bancário, comparamos data, valor, direção e descrição, preservando a quantidade de ocorrências. Outra transação idêntica exige sua confirmação na prévia.");
  } catch (e) { resultado.erros.push(e instanceof Error ? e.message : "Não foi possível ler o extrato."); }
  return resultado;
}

export function referenciaJaImportada(estado: EstadoOutliers, instrumento: InstrumentoExtrato, chave: string): boolean {
  return (estado.importacoesExtrato ?? []).some(r => r.instrumento.tipo === instrumento.tipo && r.instrumento.id === instrumento.id && r.chave === chave);
}

type Vinculo = ReferenciaExtrato["vinculos"][number];

/** Um registro do plano que o movimento do extrato pode ser, em vez de virar um novo. */
export interface CandidatoDeVinculo {
  chave: string;
  nome: string;
  vinculo: Vinculo;
}

export function chaveDoVinculo(v: Vinculo): string {
  return `${v.tipo}:${v.id}${v.mes === undefined ? "" : `:${v.mes}`}`;
}

/**
 * Quantos dias a data do banco pode distar da do lançamento (DEC-O-0019): 3 na conta, que
 * paga antes do vencimento que o plano anota; 1 no cartão, que posta a compra no dia seguinte.
 * É também o teto que a aplicação aceita em `toleranciaDias`.
 */
export const TOLERANCIA_DO_BANCO = { conta: 3, cartao: 1 } as const;

/** O mesmo valor ao centavo: a régua única do extrato e do motor do banco. */
export const mesmoValor = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * A parcela do banco é a do plano com o centavo do arredondamento (R$ 1.000 em 3x posta
 * 333,34 e 333,33) ou a diferença pequena que o dono digitou: até 1%, e no mínimo R$ 0,10.
 * shortcut: juros maiores que isso criam outro parcelado; rever com o primeiro dado real (T25).
 */
export const valorDaParcelaCasa = (doPlano: number, doBanco: number) => Math.abs(doPlano - doBanco) <= Math.max(0.1, doBanco * 0.01) + 0.005;

/**
 * A data do plano casa com a do extrato: a até `toleranciaDias` uma da outra (sem tolerância,
 * só a mesma data). No cartão vale também na véspera do fechamento: sem casar, a postagem do
 * dia de fechar entraria de novo na fatura seguinte. Data vazia ou inválida não casa.
 */
export function datasCasam(doPlano: string | null | undefined, doExtrato: string, toleranciaDias = 0): boolean {
  const distancia = doPlano ? Math.abs(Date.parse(doPlano) - Date.parse(doExtrato)) : NaN;
  return Number.isFinite(distancia) && distancia <= toleranciaDias * 86_400_000;
}

/**
 * O que entrou sozinho do banco na conta e o dono pode desfazer (DEC-O-0023): a linha, o lançamento e
 * o recebimento. A transferência e a fatura têm os caminhos delas. A folha e o motor leem a mesma regra.
 */
export const desfazivel = (ref: ReferenciaExtrato) => ref.instrumento.tipo === "conta" && ref.vinculos.slice(0, 1).some(v => ["linha", "avulsa", "recebimento"].includes(v.tipo));

/** O Pix casa com o recebimento registrado pelo valor ao centavo e pela data, na tolerância da conta (DEC-O-0023). */
export const pixDoRecebimento = (r: { data: string; valor: number }, pix: { data: string; valor: number }) =>
  mesmoValor(r.valor, pix.valor) && datasCasam(r.data, pix.data, TOLERANCIA_DO_BANCO.conta);

/**
 * A ENTRADA DA FAMÍLIA não é confirmada pelo extrato: quem entra no caixa é o recebimento do
 * familiar (anti-duplicação, `itensExecutaveis`), e tiquar a linha contaria o mesmo Pix duas vezes.
 * A saída da Família é linha como as outras (DEC-O-0023).
 */
export const entradaDaFamilia = (estado: EstadoOutliers, l: Linha) =>
  l.tipo === "Entrada" && (!!l.familiar || !!l.espelhoDe || l.categoria === catRepasses(estado));

/** A data que o extrato confere numa linha do mês: na conta, o pagamento já tickado; senão, a da compra. */
export function dataDaLinhaNoExtrato(
  estado: EstadoOutliers, instrumento: InstrumentoExtrato, linha: Linha, mi: number, tick: Tick | undefined,
): string | null {
  if (instrumento.tipo === "conta" && tick) return tick.pagoEm;
  const d = dataDaCompraNaLinha(estado, linha, mi);
  return d && isoDaPostagem(d);
}

/**
 * O QUE O MOVIMENTO JÁ PODE SER NO PLANO: a transferência registrada, a compra à mão, a
 * linha do mês com o mesmo valor. Mesmo instrumento, mesma direção, valor ao centavo e data
 * dentro da tolerância; a transferência segue na data idêntica, porque é assim que a
 * aplicação a confere. A tela da importação chama com 0 e o dono escolhe; o motor do banco
 * chama com a tolerância do DEC-O-0019 e só casa sozinho quando sobra um.
 */
export function candidatosDeVinculo(
  estado: EstadoOutliers, instrumento: InstrumentoExtrato,
  item: Pick<ItemImportacaoExtrato, "data" | "valor" | "direcao" | "contaDestino"> & { tipo: ItemImportacaoExtrato["tipo"] | "pendente" },
  toleranciaDias = 0,
): CandidatoDeVinculo[] {
  const opcoes: CandidatoDeVinculo[] = [];
  const igual = (valor: number) => mesmoValor(Math.abs(valor), item.valor);
  const perto = (data: string | null | undefined) => datasCasam(data, item.data, toleranciaDias);
  if (item.tipo === "transferencia") {
    const origem = item.direcao === "saida" ? instrumento.id : item.contaDestino;
    const destino = item.direcao === "saida" ? item.contaDestino : instrumento.id;
    for (const t of estado.transferencias ?? []) if (t.data === item.data && igual(t.valor) && t.contaOrigem === origem && t.contaDestino === destino) {
      opcoes.push({ chave: `transferencia:${t.id}`, nome: `Transferência já registrada: ${t.descricao || "entre contas"} · ${fmtBRLcent(t.valor)}`, vinculo: { tipo: "transferencia", id: t.id } });
    }
    return opcoes;
  }
  if (item.tipo === "pagamento-fatura" || item.tipo === "pendente" || item.tipo === "ignorar") return opcoes;
  const contaDoInstrumento = instrumento.tipo === "conta" ? estado.contas?.find(c => c.id === instrumento.id) : undefined;
  const pertence = (onde: string, conta?: string) => instrumento.tipo === "cartao" ? onde === instrumento.id
    : contaDoInstrumento?.tipo === "corrente" && onde === CONTA_CORRENTE && conta === instrumento.id;
  for (const a of estado.avulsas ?? []) if (perto(a.data) && igual(a.valor) && pertence(a.onde, a.conta) && (item.tipo === "estorno" ? a.valor < 0 : item.tipo === "saida" && a.valor > 0)) {
    opcoes.push({ chave: `avulsa:${a.id}`, nome: `${a.descricao || "Lançamento"} · ${fmtBRLcent(a.valor)}`, vinculo: { tipo: "avulsa", id: a.id } });
  }
  for (const l of estado.linhas) {
    // o desconto em folha não passa pela conta (DEC-O-0024): quem o confirma é o salário
    if (!pertence(l.onde, l.conta) || entradaDaFamilia(estado, l) || l.descontadaDe) continue;
    const tipo = l.tipo === "Saida" ? "saida" : instrumento.tipo === "cartao" ? "estorno" : "entrada";
    if (tipo !== item.tipo) continue;
    for (const [mes, previsto] of Object.entries(l.valores)) {
      const mi = Number(mes);
      if (mi < 0 || mi >= estado.config.totalMeses || previsto <= 0) continue;
      const tick = execucaoDoMes(estado, mi).ticks[l.id];
      if (!igual(tick?.valorReal ?? previsto)) continue;
      if (!perto(dataDaLinhaNoExtrato(estado, instrumento, l, mi, tick))) continue;
      const vinculo = { tipo: "linha" as const, id: l.id, mes: mi };
      opcoes.push({ chave: chaveDoVinculo(vinculo), nome: `${l.descricao} · ${mesLabel(estado, mi)} · ${fmtBRLcent(tick?.valorReal ?? previsto)}`, vinculo });
    }
  }
  return opcoes;
}

export function chaveDeOutraOcorrencia(chave: string, usadas: readonly string[]): string | undefined {
  const m = /^(fp:[a-f0-9]{64}:)(\d+)$/.exec(chave);
  if (!m) return undefined;
  const numeros = usadas.filter(c => c.startsWith(m[1])).map(c => Number(c.slice(m[1].length))).filter(Number.isSafeInteger);
  return `${m[1]}${Math.max(Number(m[2]), ...numeros) + 1}`;
}

/** Só repete uma classificação já presente para a mesma descrição, sem aproximar palavras. */
export function sugestaoCategoriaExtrato(estado: EstadoOutliers, descricao: string): { categoria: string; origem: string } | undefined {
  const normalizar = (v: string) => v.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const iguais = [...estado.linhas, ...(estado.avulsas ?? [])].filter(l => normalizar(l.descricao ?? "") === normalizar(descricao) && l.categoria?.trim() && l.categoria !== "Sem categoria");
  const categorias = new Set(iguais.map(l => l.categoria!));
  if (categorias.size !== 1) return undefined;
  return { categoria: [...categorias][0], origem: `Mesma descrição já classificada: ${iguais[0].descricao}` };
}
