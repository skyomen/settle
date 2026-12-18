// O MOTOR QUE LANÇA O BANCO NO PLANO (Fase 4, nó T16; desenho de 14/12, §2.2; DEC-O-0019).
// Função pura do plano e do bruto: sem rede, sem React, e o MESMO objeto volta quando nada
// muda, para abrir o app sem bruto novo não gerar revisão na nuvem (§1.7). Todo lançamento
// novo e todo vínculo passam por `aplicarImportacaoExtrato`, um item por chamada: o lote de lá
// é tudo ou nada, e uma transação recusada não pode segurar as outras. A recusa vira aviso,
// nunca é forçada; o saldo entra por `informarSaldoConta`, o caminho de quem digita.

import type { EstadoOutliers, InstrumentoExtrato, LigacaoDoBanco, ReferenciaExtrato, Tick } from "@/types/outliers";
import { aplicarImportacaoExtrato, recusaDoItem } from "@/lib/aplicarImportacaoExtrato";
import { avulsasDo, mesAlvoDaAvulsa } from "@/lib/avulsas";
import { execucaoDoMes, mesDeCaixa, mesFechado } from "@/lib/fechamento";
import { chaveDoVinculo, dataDaLinhaNoExtrato, datasCasam, desfazivel, mesmoValor, TOLERANCIA_DO_BANCO, type CandidatoDeVinculo, type ItemImportacaoExtrato } from "@/lib/importacaoExtrato";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { preservarPagamentosAoAlterarCompras } from "@/lib/pagamentosFatura";
import { faturasPagasAfetadasNaAlteracao } from "@/lib/protecaoFaturaPaga";
import { contasParaTransferencia, transferenciasDo } from "@/lib/transferencias";
import { validarEstruturaDoPlano } from "@/lib/validacaoPlano";
import { candidatosDaParcela, DECISORES, itemDaLancada, itemDaParcela, lancadasDaPerna, vagasNoCartao, type Contexto, type Decisao } from "./decidir";
import { itemDaTransacao, normalizar } from "./decidir/item";
import { aprenderDaReferencia, candidatosDoPagador, ensinarQuemPaga, esquecerPagador, familiaresDosPagadores, itemDoPagador, pagadorDe, recebimentoDaReferencia, semearPagadores } from "./decidir/pagadores";
import { entraNoMotor, ligacaoValida } from "./ligacoes";
import { pagarAFolha } from "./folha";
import { baterOPontoComOsBancos, informarFaturasDoBanco, informarSaldosDoBanco } from "./saldos";
import { candidatosDoBanco, casarComLancado } from "./vinculo";
import type { BrutoDoBanco, TransacaoDoBanco } from "./tipos";

// as regras vão com o motor: o contexto as alcança pelo `motorDoBanco`, que o build local não gera
export { apagarRegra, aprenderComACorrecao, gravarRegra, importarRegras } from "./decidir/regras";

/** O empate entre dois ou mais lançamentos do plano (DEC-O-0019), ou o "De quem é este Pix?" (DEC-O-0023). */
export interface PerguntaDoBanco {
  transacao: TransacaoDoBanco;
  para: InstrumentoExtrato;
  candidatos: CandidatoDeVinculo[];
  /** os candidatos são os familiares, e "Não é da Família" também responde */
  deQuem?: true;
}

/** O que não entrou e o dono precisa saber: mês fechado, ou a recusa da aplicação. */
export interface AvisoDoBanco {
  transacao: TransacaoDoBanco;
  para: InstrumentoExtrato;
  motivo: string;
}

/** O que entrou sozinho e o dono ainda não viu; `transacao` falta quando saiu da janela lida. */
export interface NovoDoBanco {
  referencia: ReferenciaExtrato;
  transacao?: TransacaoDoBanco;
}

interface Processado {
  estado: EstadoOutliers;
  perguntas: PerguntaDoBanco[];
  avisos: AvisoDoBanco[];
}

const chaveDe = (id: string) => `pluggy:${id}`;
// a chave `pluggy:` é única entre instrumentos: religar a conta a outro destino não duplica
const referencia = (e: EstadoOutliers, chave: string) => (e.importacoesExtrato ?? []).find(r => r.chave === chave);
/** O banco tem hoje outra data ou outro valor que os que o motor escreveu. */
const bancoMudou = (criado: { data: string; valor: number }, t: TransacaoDoBanco) => criado.data !== t.data || !mesmoValor(criado.valor, t.valor);

/** Troca a referência da `chave` pela `nova`; sem a nova, a referência sai e o vínculo com ela. */
function trocarReferencia(e: EstadoOutliers, chave: string, nova?: ReferenciaExtrato): EstadoOutliers {
  return { ...e, importacoesExtrato: e.importacoesExtrato!.flatMap(r => (r.chave !== chave ? [r] : nova ? [nova] : [])) };
}

/** O lançamento que a referência aponta, com a data e o valor que o extrato confere nele. */
function doLancamento(e: EstadoOutliers, ref: ReferenciaExtrato): { data: string; valor: number } | undefined {
  const v = ref.vinculos[0];
  if (v?.tipo === "recebimento") {
    const { lista, i } = recebimentoDaReferencia(e, ref);
    return lista[i] && { data: lista[i].data, valor: lista[i].valor };
  }
  if (v?.tipo === "avulsa") {
    const a = avulsasDo(e).find(x => x.id === v.id);
    return a && { data: a.data, valor: Math.abs(a.valor) };
  }
  // o dono pode ter apagado o lançamento, e a ignorada não tem nenhum
  const l = v?.tipo === "linha" ? e.linhas.find(x => x.id === v.id) : undefined;
  const tick = l && execucaoDoMes(e, v.mes!).ticks[l.id];
  const data = l && dataDaLinhaNoExtrato(e, ref.instrumento, l, v.mes!, tick);
  // o salário que pagou a folha guarda o bruto, e o extrato conferiu o líquido (DEC-O-0024)
  return data ? { data, valor: (tick?.valorReal ?? l!.valores[v.mes!]) - (ref.folha?.soma ?? 0) } : undefined;
}

/**
 * O DONO NÃO MEXEU no que o motor criou: a data e o valor seguem os que o motor escreveu. A
 * categoria não conta: classificar o que estava em A classificar não tira o lançamento das
 * mãos do banco, que continua dono do valor (DEC-O-0019: "se o banco mudar o valor ou
 * cancelar, o app ajusta sozinho").
 */
function intocado(e: EstadoOutliers, ref: ReferenciaExtrato): boolean {
  const agora = ref.criado && doLancamento(e, ref);
  return !!agora && agora.data === ref.criado!.data && mesmoValor(agora.valor, ref.criado!.valor);
}

/**
 * Tira o lançamento que o motor criou, ou o leva para a data e o valor `novo` (só a compra:
 * o banco não muda um crédito confirmado). Mês fechado e fatura já paga não mudam: volta o
 * motivo, para virar aviso.
 */
function mexerNoCriado(e: EstadoOutliers, ref: ReferenciaExtrato, novo?: { data: string; valor: number }): EstadoOutliers | string {
  const v = ref.vinculos[0];
  let depois: EstadoOutliers;
  const meses: number[] = [];
  if (v.tipo === "avulsa") {
    const a = e.avulsas!.find(x => x.id === v.id)!;
    const trocada = novo && { ...a, data: novo.data, valor: Math.sign(a.valor) * novo.valor };
    meses.push(mesAlvoDaAvulsa(e, a), ...(trocada ? [mesAlvoDaAvulsa(e, trocada)] : []));
    depois = { ...e, avulsas: e.avulsas!.flatMap(x => (x !== a ? [x] : trocada ? [trocada] : [])) };
  } else if (v.tipo === "recebimento") {
    // o Pix que o motor registrou na Família sai da lista do familiar
    const { lista, i } = recebimentoDaReferencia(e, ref);
    const ex = execucaoDoMes(e, v.mes!);
    const { [v.id]: _pix, ...outros } = ex.recebimentos!;
    const resto = lista.filter((_, j) => j !== i);
    meses.push(v.mes!);
    depois = { ...e, execucoes: { ...e.execucoes, [v.mes!]: { ...ex, recebimentos: resto.length ? { ...outros, [v.id]: resto } : outros } } };
  } else {
    // a entrada que o motor criou na conta: a linha pontual e o tique dela
    const mi = v.mes!;
    const ex = execucaoDoMes(e, mi);
    const { [v.id]: _tique, ...ticks } = ex.ticks;
    meses.push(mi);
    depois = { ...e, linhas: e.linhas.filter(l => l.id !== v.id), execucoes: { ...e.execucoes, [mi]: { ...ex, ticks } } };
  }
  const o = novo ? "mudou" : "apagou";
  if (meses.some(mi => mesFechado(e, mi))) return `O banco ${o} este movimento, de um mês fechado; o lançamento ficou.`;
  if (faturasPagasAfetadasNaAlteracao(e, depois).length) return `O banco ${o} este movimento, de uma fatura já paga; o lançamento ficou.`;
  return preservarPagamentosAoAlterarCompras(e, depois);
}

/**
 * Aplica um item e põe na referência que a aplicação gravou as marcas do banco: `novoDoBanco`
 * (o dono ainda não viu), `pendente` e `criado`. Recusado, volta o motivo, e nada muda.
 */
function aplicarItem(
  e: EstadoOutliers, para: InstrumentoExtrato, t: TransacaoDoBanco, item: ItemImportacaoExtrato,
  marcas: { novo: boolean; criado: boolean }, validarPlano = true,
): EstadoOutliers | string {
  const v = item.vinculoExistente;
  const linhaDaConta = v?.tipo === "linha" && v.mes !== undefined && para.tipo === "conta" ? { id: v.id, mes: v.mes } : undefined;
  // o tique que a linha da conta tinha antes do banco ficar com ela: o Desfazer o devolve (DEC-O-0023)
  const antes = linhaDaConta && execucaoDoMes(e, linhaDaConta.mes).ticks[linhaDaConta.id];
  const r = aplicarImportacaoExtrato(e, { instrumento: para, itens: [item] }, false, validarPlano);
  if (!r.ok) return r.erro!;
  // o salário que o banco confirmou paga junto o que a empresa desconta da folha (DEC-O-0024)
  // shortcut: o crédito da empresa mais perto do previsto leva a linha e a folha; uma PLR mais perto que o salário levaria as duas, e o Desfazer conserta; perguntar entre os dois se acontecer
  const comFolha = linhaDaConta && pagarAFolha(r.estado, linhaDaConta.id, linhaDaConta.mes, t.data, t.valor);
  const extra: Partial<ReferenciaExtrato> = {
    ...(antes ? { antes } : {}),
    ...(comFolha ? { folha: comFolha.folha } : {}),
    ...(marcas.novo ? { novoDoBanco: true } : {}),
    ...(t.situacao === "pendente" ? { pendente: true } : {}),
    // a data que o plano guarda (a do parcelado é a da compra, não a da postagem) e o texto do banco,
    // de onde a correção tira o padrão da regra, porque o dono pode trocar a descrição
    ...(marcas.criado ? { criado: { data: item.parcela?.compra ?? t.data, valor: t.valor, descricao: t.descricao ?? "" } } : {}),
    // o Pix que confirmou o recebimento que o dono registrou: a gêmea e o Desfazer o acham fora da janela lida
    ...(item.tipo === "recebimento" && v ? { recebido: { data: t.data, valor: t.valor } } : {}),
  };
  const pago = comFolha ? comFolha.estado : r.estado;
  const estado = { ...pago, importacoesExtrato: pago.importacoesExtrato!.map(ref =>
    ref.chave === item.referencia.chave ? { ...ref, ...extra } : ref) };
  // o movimento que ficou ligado a uma linha da conta ensina o pagador dela (DEC-O-0023)
  return aprenderDaReferencia(estado, t, referencia(estado, item.referencia.chave)!);
}

/**
 * A GÊMEA (passo 4): o banco trocou o id de uma transação que já entrou (perto do fechamento
 * do cartão, ao confirmar a compra pendente, ou o item novo depois de reconectar). A nova
 * herda a referência da antiga, e com ela o vínculo e a classificação do dono. Antiga é a que
 * o bruto marca apagada ou não traz mais; casa pela mesma ligação, direção, data na
 * tolerância e valor, ou, se ela era pendente, pela descrição. A criada pelo banco fica com o
 * texto da nova, que pode vir outro na confirmação (sem texto, fica o de antes). Duas antigas
 * que casam (dois cafés iguais na semana) são intercambiáveis: cada nova fica com a de data
 * mais próxima. A antiga que sobra fica no plano: o bruto não diz se o banco a apagou ou se
 * ela só saiu da janela lida.
 */
function herdarDasGemeas(e: EstadoOutliers, bruto: BrutoDoBanco, hoje: string, paraDe: (conta: string) => InstrumentoExtrato | undefined): EstadoOutliers {
  const novas = bruto.transacoes.filter(t => paraDe(t.conta_id) && !t.apagado_em && t.data <= hoje && !referencia(e, chaveDe(t.id)));
  if (!novas.length) return e;
  const porId = new Map(bruto.transacoes.map(t => [chaveDe(t.id), t]));
  const orfas = (e.importacoesExtrato ?? []).flatMap(r => {
    const antiga = porId.get(r.chave);
    if (!r.chave.startsWith("pluggy:") || (antiga && !antiga.apagado_em)) return [];
    // shortcut: sem a linha do bruto, a antiga é o lançamento do plano; uma compra igual de 3 dias antes da janela lida pode passar por gêmea
    const velho = antiga ?? doLancamento(e, r);
    return velho ? [{ r, antiga, velho }] : [];
  });
  for (const t of novas) {
    const para = paraDe(t.conta_id)!;
    const gemeas = orfas.filter(({ r, antiga, velho }) => r.instrumento.tipo === para.tipo && r.instrumento.id === para.id
      && (!antiga || antiga.direcao === t.direcao) && datasCasam(velho.data, t.data, TOLERANCIA_DO_BANCO[para.tipo])
      && (mesmoValor(velho.valor, t.valor) || (!!r.pendente && !!antiga?.descricao && normalizar(antiga.descricao) === normalizar(t.descricao ?? ""))));
    const longe = (d: string) => Math.abs(Date.parse(d) - Date.parse(t.data));
    const [gemea] = gemeas.sort((a, b) => longe(a.velho.data) - longe(b.velho.data));
    if (!gemea) continue;
    orfas.splice(orfas.indexOf(gemea), 1);
    // a herdeira guarda o texto que o banco usa agora: é dele que a correção tira o padrão da regra
    const criado = gemea.r.criado && { criado: { ...gemea.r.criado, descricao: t.descricao ?? gemea.r.criado.descricao } };
    e = trocarReferencia(e, gemea.r.chave, { ...gemea.r, chave: chaveDe(t.id), ...criado });
  }
  return e;
}

/**
 * AS DUAS PERNAS QUE SE ANULAM (DEC-O-0020, nota do T24): dois bancos ligados à MESMA conta do
 * plano somam, então a saída num e a entrada igual no outro, até 2 dias depois, são dinheiro
 * que não saiu da conta do plano. Nem gasto, nem A classificar. A perna que entrou sozinha
 * antes da outra chegar (cada banco é lido num horário) e o dono não mexeu também se anula.
 */
function pernasQueSeAnulam(e: EstadoOutliers, bruto: BrutoDoBanco, hoje: string, paraDe: (conta: string) => InstrumentoExtrato | undefined): Set<string> {
  const perna = (t: TransacaoDoBanco) => paraDe(t.conta_id)?.tipo === "conta" && !t.apagado_em && t.data <= hoje && t.situacao !== "pendente";
  const anuladas = new Set<string>();
  for (const s of bruto.transacoes) {
    if (s.direcao !== "saida" || !perna(s)) continue;
    const par = bruto.transacoes.find(t => t.direcao === "entrada" && t.conta_id !== s.conta_id && !anuladas.has(t.id) && perna(t)
      && paraDe(t.conta_id)!.id === paraDe(s.conta_id)!.id && mesmoValor(t.valor, s.valor) && datasCasam(t.data, s.data, 2) && podeSair(e, t));
    if (par && podeSair(e, s)) [s.id, par.id].forEach(id => anuladas.add(id));
  }
  return anuladas;
}

/** A perna que já entrou só vira outra coisa se dá para tirar o lançamento dela (mês aberto, fatura não paga). */
function podeSair(e: EstadoOutliers, t: TransacaoDoBanco): boolean {
  const ref = referencia(e, chaveDe(t.id));
  return !ref || (intocado(e, ref) && typeof mexerNoCriado(e, ref) !== "string");
}

/**
 * AS DUAS PERNAS DE UMA TRANSFERÊNCIA ENTRE DESTINOS (T24): a saída numa conta do plano e a
 * entrada igual noutra, até 2 dias depois. Cada saída fica com a primeira entrada livre, na
 * ordem do bruto. A perna que entrou sozinha em A classificar antes da outra chegar (cada
 * banco é lido num horário) e o dono não mexeu entra no par e volta a ser decidida; a que já
 * é transferência entra no par como está.
 */
function paresDeTransferencia(
  e: EstadoOutliers, bruto: BrutoDoBanco, hoje: string, paraDe: (conta: string) => InstrumentoExtrato | undefined, anuladas: ReadonlySet<string>,
): Map<string, TransacaoDoBanco> {
  const contas = new Set(contasParaTransferencia(e).map(c => c.id));
  const destino = (t: TransacaoDoBanco) => {
    const p = paraDe(t.conta_id);
    return p?.tipo === "conta" && contas.has(p.id) ? p.id : undefined;
  };
  const perna = (t: TransacaoDoBanco) => !!destino(t) && !anuladas.has(t.id) && !t.apagado_em && t.data <= hoje && t.situacao !== "pendente";
  const daTransferencia = (t: TransacaoDoBanco) => {
    const v = referencia(e, chaveDe(t.id))?.vinculos[0];
    return v?.tipo === "transferencia" ? v.id : undefined;
  };
  const livre = (t: TransacaoDoBanco) => !!daTransferencia(t) || podeSair(e, t);
  // a perna já confirmada numa transferência só forma par com a conta do outro lado dela
  const lancadas = new Map(transferenciasDo(e).map(tr => [tr.id, tr]));
  const outroLado = (t: TransacaoDoBanco) => {
    const tr = lancadas.get(daTransferencia(t) ?? "");
    return tr && (t.direcao === "saida" ? tr.contaDestino : tr.contaOrigem);
  };
  const casam = (s: TransacaoDoBanco, t: TransacaoDoBanco) =>
    (outroLado(s) ?? destino(t)) === destino(t) && (outroLado(t) ?? destino(s)) === destino(s);
  const pares = new Map<string, TransacaoDoBanco>();
  for (const s of bruto.transacoes) {
    if (s.direcao !== "saida" || !perna(s) || !livre(s)) continue;
    const candidatas = bruto.transacoes.filter(t => t.direcao === "entrada" && !pares.has(t.id) && mesmoValor(t.valor, s.valor)
      && datasCasam(t.data, s.data, 2) && perna(t) && destino(t) !== destino(s) && livre(t) && casam(s, t));
    // a outra perna da mesma transferência vem antes de um crédito igual de terceiro
    const par = candidatas.find(t => !!daTransferencia(s) && daTransferencia(t) === daTransferencia(s)) ?? candidatas[0];
    if (par) pares.set(s.id, par).set(par.id, s);
  }
  return pares;
}

/**
 * O MOVIMENTO QUE O DONO DESFEZ pergunta com tudo o que ele pode ser: o lançamento do mesmo valor, as
 * linhas do pagador e as de perto do valor, e o familiar do Pix. Só de familiares, é o "De quem é este Pix?".
 */
function perguntaDoDesfeito(ctx: Contexto, t: TransacaoDoBanco): Decisao {
  const todos = [...candidatosDoBanco(ctx.estado, ctx.para, itemDaTransacao(t, ctx.para)), ...candidatosDoPagador(ctx, t)];
  const candidatos = todos.filter((c, i) => todos.findIndex(x => x.chave === c.chave) === i);
  return { tipo: "pergunta", candidatos, ...(candidatos.length && candidatos.every(c => c.vinculo.tipo === "recebimento") ? { deQuem: true as const } : {}) };
}

/**
 * VALIDAR O PLANO UMA VEZ POR LOTE (§6, o risco das 300 transações): validar o plano inteiro a
 * cada item era 90% do tempo. O lote passa sem a validação do plano e é validado uma vez no
 * fim; se não passar, refaz item a item com ela, e a transação culpada vira aviso. O que
 * ainda reprova (o saldo, um ajuste) não sai: o plano subiria para a nuvem e não abriria.
 */
function processar(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): Processado {
  // o bloco lê e o contexto aplica a MESMA entrada logo em seguida: a segunda vez é a primeira
  if (ultima?.estado === estado && ultima.bruto === bruto && ultima.hoje === hoje) return ultima.r;
  const r = processarSemMemoria(estado, bruto, hoje);
  ultima = { estado, bruto, hoje, r };
  return r;
}

let ultima: { estado: EstadoOutliers; bruto: BrutoDoBanco; hoje: string; r: Processado } | undefined;

function processarSemMemoria(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): Processado {
  let r = processarCom(estado, bruto, hoje, false);
  let erro = r.estado !== estado && validarEstruturaDoPlano(r.estado);
  if (erro) {
    r = processarCom(estado, bruto, hoje, true);
    erro = r.estado !== estado && validarEstruturaDoPlano(r.estado);
  }
  return erro ? { ...r, estado } : r;
}

/** A ligação de cada conta do banco e o destino dela no plano: a ignorada e a sem ligação não têm destino. */
function ligacoesDoBanco(estado: EstadoOutliers) {
  const ligacoes = new Map<string, LigacaoDoBanco | undefined>();
  const ligacaoDe = (conta: string) => {
    if (!ligacoes.has(conta)) ligacoes.set(conta, ligacaoValida(estado, conta));
    const l = ligacoes.get(conta);
    return l && entraNoMotor(l.para) ? { ligacao: l, para: l.para } : undefined;
  };
  return { ligacaoDe, paraDe: (conta: string) => ligacaoDe(conta)?.para };
}

function processarCom(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string, validarCadaItem: boolean): Processado {
  const perguntas: PerguntaDoBanco[] = [];
  const avisos: AvisoDoBanco[] = [];
  const { ligacaoDe, paraDe } = ligacoesDoBanco(estado);
  // a memória de pagador (DEC-O-0023) se semeia antes de decidir o que chegou, com as referências já herdadas
  let e = semearPagadores(herdarDasGemeas(estado, bruto, hoje, paraDe), bruto, paraDe);
  const anuladas = pernasQueSeAnulam(e, bruto, hoje, paraDe);
  const pares = paresDeTransferencia(e, bruto, hoje, paraDe, anuladas);

  // O QUE O BANCO MUDOU NO QUE JÁ ENTROU: apagou, mudou o valor ou a data, confirmou o pendente.
  for (const t of bruto.transacoes) {
    const ref = referencia(e, chaveDe(t.id));
    if (!ref) continue;
    const avisar = (motivo: string) => avisos.push({ transacao: t, para: ref.instrumento, motivo });
    const anulada = anuladas.has(t.id);
    // a perna que entrou sozinha em A classificar sai, e a transferência a decide de novo abaixo
    const virouTransferencia = pares.has(t.id) && ref.vinculos[0]?.tipo !== "transferencia";
    if (t.apagado_em || anulada || virouTransferencia) {
      // o que o dono lançou à mão, ou mexeu, fica com ele: só o vínculo sai. A perna anulada fica ignorada.
      // A linha da conta que o banco tiquou volta ao tique de antes dele, como no Desfazer; mês fechado não muda.
      const v = ref.vinculos[0];
      const linhaDoBanco = !ref.criado && ref.instrumento.tipo === "conta" && v?.tipo === "linha" && v.mes !== undefined && !mesFechado(e, v.mes);
      const r = intocado(e, ref) ? mexerNoCriado(e, ref) : linhaDoBanco ? voltarTique(e, ref, t) : e;
      if (typeof r === "string") avisar(r);
      else e = trocarReferencia(r, ref.chave, anulada ? { instrumento: ref.instrumento, chave: ref.chave, vinculos: [] } : undefined);
      continue;
    }
    let nova = ref;
    if (ref.criado && ref.vinculos[0].tipo === "avulsa" && bancoMudou(ref.criado, t) && intocado(e, ref)) {
      // o ajuste passa pelas regras do item da importação (valor, data, horizonte), como a entrada
      const r = recusaDoItem(e, itemDaTransacao(t, ref.instrumento), ref.instrumento) ?? mexerNoCriado(e, ref, t);
      if (typeof r === "string") avisar(r);
      else [e, nova] = [r, { ...nova, criado: { ...ref.criado, data: t.data, valor: t.valor } }];
    }
    if (nova.pendente && t.situacao !== "pendente") {
      const { pendente: _confirmou, ...resto } = nova;
      nova = resto;
    }
    if (nova !== ref) e = trocarReferencia(e, ref.chave, nova);
  }

  // O QUE CHEGOU: a lista de decisores, em ordem; a primeira resposta vence. O bruto vem na
  // ordem do id; na da data, a parcela 1 cria o parcelado antes da 2 chegar e o pagamento da
  // fatura vem antes do débito igual do resto do mês. "De quem é este Pix?" é perguntado uma vez
  // por pagador: a resposta decide os outros Pix dele.
  const perguntados = new Set<string>();
  for (const t of [...bruto.transacoes].sort((a, b) => a.data.localeCompare(b.data))) {
    const ligada = ligacaoDe(t.conta_id);
    const ref = referencia(e, chaveDe(t.id));
    if (!ligada || t.apagado_em || (ref && !ref.perguntar)) continue;
    const { ligacao, para } = ligada;
    const ctx: Contexto = { estado: e, bruto, hoje, ligacao, para, anuladas, pares };
    let d: Decisao | undefined;
    // o movimento que o dono desfez volta como pergunta: o motor não decide mais por ele
    if (ref) d = perguntaDoDesfeito(ctx, t);
    else for (const decidir of DECISORES) if ((d = decidir(ctx, t))) break;
    if (!d || d.tipo === "nada") continue;
    const pagador = d.tipo === "pergunta" && d.deQuem && pagadorDe(t);
    if (pagador && perguntados.has(pagador)) continue;
    if (pagador) perguntados.add(pagador);
    if (d.tipo === "pergunta") perguntas.push({ transacao: t, para, candidatos: d.candidatos, ...(d.deQuem && { deQuem: d.deQuem }) });
    else if (d.tipo === "aviso") avisos.push({ transacao: t, para, motivo: d.motivo });
    else {
      const r = aplicarItem(e, para, t, d.item, { novo: d.item.tipo !== "ignorar", criado: !!d.criado }, validarCadaItem);
      if (typeof r === "string") avisos.push({ transacao: t, para, motivo: r });
      else e = r;
    }
  }
  // A FATURA FECHADA E O SALDO POR ÚLTIMO (M5, §1.8): a conciliação é medida sobre o plano já com o
  // lote e com a fatura no total do banco, e é nela que fica o centavo do pagamento. O ponto com os
  // bancos (DEC-O-0023) vem depois de tudo: a sobra só é o que o plano não explica com as contas no banco.
  return { estado: baterOPontoComOsBancos(informarSaldosDoBanco(informarFaturasDoBanco(e, bruto), bruto, hoje), bruto, hoje), perguntas, avisos };
}

/**
 * O que o bloco "Do banco" mostra das transações. Perguntas e avisos NÃO são gravados: saem
 * do bruto que ainda não tem referência no plano, aplicado de novo aqui (§2.1). Responder ou
 * ignorar grava a referência, e o item some sozinho da próxima leitura.
 */
export function lerTransacoes(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string) {
  const { estado: aplicado, perguntas, avisos } = processar(estado, bruto, hoje);
  const porChave = new Map(bruto.transacoes.map(t => [chaveDe(t.id), t]));
  const novos: NovoDoBanco[] = (aplicado.importacoesExtrato ?? []).filter(r => r.novoDoBanco)
    .map(referencia => ({ referencia, ...(porChave.has(referencia.chave) ? { transacao: porChave.get(referencia.chave) } : {}) }));
  return { perguntas, avisos, novos };
}

/** O plano com o que o banco entregou; o MESMO objeto quando nada muda (§1.7). */
export function aplicarDoBanco(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): EstadoOutliers {
  return processar(estado, bruto, hoje).estado;
}

/**
 * As respostas da pergunta do empate (DEC-O-0019); "ignorar" também dispensa um aviso. No "De quem é
 * este Pix?" (DEC-O-0023), o candidato é o familiar, e o "Não é da Família" é o `novo`.
 */
export type RespostaDoBanco =
  | { tipo: "candidato"; vinculo: ReferenciaExtrato["vinculos"][number] }
  | { tipo: "novo" }
  | { tipo: "ignorar" };

/**
 * O DONO RESPONDE: é este lançamento, é um lançamento novo (em A classificar) ou ignorar; no "De
 * quem é este Pix?", é deste familiar ou não é da Família (o lançamento novo). Na conta, a resposta
 * ensina o pagador.
 * Grava a referência, e a pergunta ou o aviso some da próxima leitura. Quem respondeu já viu:
 * nada ganha a marca de novo. Com erro, o MESMO estado volta, intocado.
 */
export function responderPergunta(
  estado: EstadoOutliers, bruto: BrutoDoBanco, transacaoId: string, resposta: RespostaDoBanco, hoje: string,
): { ok: boolean; estado: EstadoOutliers; erro?: string } {
  const recusa = (erro: string) => ({ ok: false, estado, erro });
  const t = bruto.transacoes.find(x => x.id === transacaoId);
  const ligacao = t && ligacaoValida(estado, t.conta_id);
  if (!t || !ligacao || !entraNoMotor(ligacao.para)) return recusa("Este movimento do banco não está mais na leitura.");
  const para = ligacao.para;
  const ref = referencia(estado, chaveDe(t.id));
  // o movimento que o dono desfez responde como se chegasse agora: a resposta decide e ensina
  if (ref?.perguntar) {
    const r = responderPergunta(trocarReferencia(estado, ref.chave), bruto, transacaoId, resposta, hoje);
    return r.ok ? r : recusa(r.erro!);
  }
  if (ref && resposta.tipo === "ignorar") {
    // o banco apagou o que entrou num mês que depois fechou: ignorar solta só o vínculo
    if (t.apagado_em) return { ok: true, estado: trocarReferencia(estado, ref.chave) };
    // o banco mudou o que o mês fechado ou a fatura paga segurou: o lançamento fica, e o ajuste não volta
    if (ref.criado && bancoMudou(ref.criado, t)) return { ok: true, estado: trocarReferencia(estado, ref.chave, { ...ref, criado: { ...ref.criado, data: t.data, valor: t.valor } }) };
  }
  if (ref || t.apagado_em || t.data > hoje) return recusa("Este movimento do banco já foi resolvido.");
  // a parcela responde como parcela: o vínculo confere o número no mês, e o novo nasce parcelado
  const base = itemDaParcela(t, para) ?? itemDaTransacao(t, para);
  // a perna de transferência responde com a lançada: a transferência confirma, sem gasto
  const v = resposta.tipo === "candidato" ? resposta.vinculo : undefined;
  const lancada = v?.tipo === "transferencia" ? lancadasDaPerna({ estado, para }, t).find(tr => tr.id === v.id) : undefined;
  // a linha do pagador e a da primeira vez respondem com o valor e a data do banco, e o familiar com o recebimento dele (DEC-O-0023)
  const onde = { estado, bruto, para };
  const doPagador = v && !lancada ? candidatosDoPagador(onde, t).find(c => chaveDoVinculo(c.vinculo) === chaveDoVinculo(v)) : undefined;
  // a linha do cartão que o banco cobra (M4) responde com o valor do mês dela
  const doCartao = v && !lancada ? vagasNoCartao(onde, t).find(c => chaveDoVinculo(c.vinculo) === chaveDoVinculo(v)) : undefined;
  if (resposta.tipo === "candidato" && !lancada && !doPagador && !doCartao) {
    const r = casarComLancado(estado, para, base);
    const vinculos = ["item" in r ? [r.item.vinculoExistente!] : r.candidatos.map(c => c.vinculo),
      base.parcela ? candidatosDaParcela({ estado, para }, base).map(c => c.vinculo) : []].flat();
    if (!vinculos.some(v => chaveDoVinculo(v) === chaveDoVinculo(resposta.vinculo))) return recusa("Este lançamento não é candidato deste movimento do banco.");
  }
  const { item, criado }: { item: ItemImportacaoExtrato; criado?: true } = lancada ? { item: itemDaLancada(t, para, lancada) }
    : doPagador ? itemDoPagador(onde, t, doPagador.vinculo)
      : doCartao ? { item: { ...base, vinculoExistente: doCartao.vinculo, valorDoMes: doCartao.valorDoMes } }
        : resposta.tipo === "candidato" ? { item: { ...base, vinculoExistente: resposta.vinculo, toleranciaDias: TOLERANCIA_DO_BANCO[para.tipo] } }
          : resposta.tipo === "ignorar" ? { item: { ...base, tipo: "ignorar" } } : { item: { ...base, categoria: SEM_CATEGORIA }, criado: true };
  const r = aplicarItem(estado, para, t, item, { novo: false, criado: !!criado });
  if (typeof r === "string") return recusa(r);
  // quem é o pagador na conta, o dono disse: o familiar do Pix, ou o lançamento novo, que não se pergunta de novo; a resposta vence o que a memória sabia dele
  const quem = resposta.tipo === "novo" && para.tipo === "conta" ? { tipo: resposta.tipo }
    : doPagador?.vinculo.tipo === "recebimento" ? { tipo: "familiar" as const, id: doPagador.vinculo.id } : undefined;
  // menos o texto que o bruto mostra com outro familiar: é de mais de uma pessoa, e a resposta vale só para este Pix
  const deOutros = !!quem && [...(familiaresDosPagadores(r, bruto, ligacoesDoBanco(estado).paraDe).get(pagadorDe(t)) ?? [])].some(f => quem.tipo !== "familiar" || f !== quem.id);
  // o que a resposta ensinou decide já os outros movimentos que esperavam por ela (o segundo Pix do mesmo pagador)
  return { ok: true, estado: aplicarDoBanco(quem && !deOutros ? ensinarQuemPaga(r, t, quem) : r, bruto, hoje) };
}

/** "Visto": tira a marca do que entrou sozinho. Nada a tirar, o MESMO estado volta. */
export function marcarVisto(estado: EstadoOutliers, chaves: string[]): EstadoOutliers {
  const alvo = new Set(chaves);
  const marcada = (r: ReferenciaExtrato) => !!r.novoDoBanco && alvo.has(r.chave);
  if (!estado.importacoesExtrato?.some(marcada)) return estado;
  return { ...estado, importacoesExtrato: estado.importacoesExtrato!.map(r => {
    if (!marcada(r)) return r;
    const { novoDoBanco: _visto, ...resto } = r;
    return resto;
  }) };
}

/**
 * A linha volta ao tique que tinha antes do banco, ou fica sem ele; o tique que o dono mexeu depois do banco é dele, e fica.
 * O salário que pagou a folha (DEC-O-0024) devolve junto as descontadas que o banco marcou, menos a que o dono mexeu depois.
 */
function voltarTique(e: EstadoOutliers, ref: ReferenciaExtrato, t: TransacaoDoBanco): EstadoOutliers {
  const v = ref.vinculos[0];
  const ex = execucaoDoMes(e, v.mes!);
  const { [v.id]: tique, ...outros } = ex.ticks;
  if (tique?.pagoEm !== t.data || tique.valorReal === undefined || !mesmoValor(tique.valorReal, t.valor + (ref.folha?.soma ?? 0))) return e;
  const ticks: Record<string, Tick> = ref.antes ? { ...outros, [v.id]: ref.antes } : outros;
  for (const { id, valor } of ref.folha?.marcadas ?? []) if (ticks[id]?.pagoEm === t.data && ticks[id].valorReal === valor) delete ticks[id];
  return { ...e, execucoes: { ...e.execucoes, [v.mes!]: { ...ex, ticks } } };
}

/**
 * DESFAZER O QUE ENTROU SOZINHO NA CONTA (DEC-O-0023): o lançamento volta como estava (a linha com o
 * tique que o dono tinha, sem o recebimento ou o lançamento que o banco criou), a memória esquece o
 * que levou o movimento até lá, e o movimento volta como pergunta: o motor não decide mais por ele.
 * Mês fechado não muda, e o lançamento criado que o dono já mexeu se corrige por ele. Com erro, o
 * MESMO estado volta.
 */
export function desfazerDoBanco(estado: EstadoOutliers, bruto: BrutoDoBanco, chave: string): { ok: boolean; estado: EstadoOutliers; erro?: string } {
  const recusa = (erro: string) => ({ ok: false, estado, erro });
  const ref = referencia(estado, chave);
  const t = bruto.transacoes.find(x => chaveDe(x.id) === chave);
  if (!ref || !t || !desfazivel(ref)) return recusa("Não há o que desfazer neste movimento.");
  const v = ref.vinculos[0];
  if ([mesDeCaixa(estado, t.data), v.mes].some(mi => mi !== undefined && mesFechado(estado, mi))) return recusa("O movimento é de um mês fechado; nada mudou.");
  const r = ref.criado ? (intocado(estado, ref) ? mexerNoCriado(estado, ref) : "Você já mexeu no lançamento que o banco criou: corrija por ele.")
    : v.tipo === "linha" ? voltarTique(estado, ref, t) : estado;
  if (typeof r === "string") return recusa(r);
  return { ok: true, estado: trocarReferencia(esquecerPagador(r, t, ref), chave, { instrumento: ref.instrumento, chave, vinculos: [], perguntar: true }) };
}
