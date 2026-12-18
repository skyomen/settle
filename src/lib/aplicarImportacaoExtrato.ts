import { CONTA_CORRENTE, type EstadoOutliers, type InstrumentoExtrato, type ReferenciaExtrato, type Tick } from "@/types/outliers";
import { hojeISO, mesAlvoDaAvulsa, novoId } from "@/lib/avulsas";
import { mesAlvoParaGastoEmCartao } from "@/lib/ciclo";
import { categoriasDoEstado } from "@/lib/categorias";
import { chaveFatura, execucaoDoMes, faturaPrevista, mesDeCaixa, mesFechado } from "@/lib/fechamento";
import { dataDaLinhaNoExtrato, datasCasam, entradaDaFamilia, LIMITE_ITENS_EXTRATO, mesmoValor, pixDoRecebimento, referenciaJaImportada, TOLERANCIA_DO_BANCO, valorDaParcelaCasa, type ItemImportacaoExtrato, type LoteImportacaoExtrato } from "@/lib/importacaoExtrato";
import { familiaresDo, gerarValoresParcelado, parcelaNoMes } from "@/lib/outliers";
import { preservarPagamentosAoAlterarCompras } from "@/lib/pagamentosFatura";
import { faturasPagasAfetadasNaAlteracao, type FaturaPagaAfetada } from "@/lib/protecaoFaturaPaga";
import { contasParaTransferencia, gravarTransferencia, validarTransferencia } from "@/lib/transferencias";
import { dataCivilValida, validarEstruturaDoPlano } from "@/lib/validacaoPlano";

export interface ResultadoImportacaoExtrato {
  ok: boolean;
  estado: EstadoOutliers;
  erro?: string;
  resumo?: string;
  faturasAfetadas?: FaturaPagaAfetada[];
}

type Vinculo = ReferenciaExtrato["vinculos"][number];
type Aplicacao = { estado: EstadoOutliers; vinculos: Vinculo[] };
function exigir(condicao: unknown, erro: string): asserts condicao {
  if (!condicao) throw new Error(erro);
}
const texto = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

function validarItem(e: EstadoOutliers, i: ItemImportacaoExtrato, instrumento: InstrumentoExtrato): void {
  exigir(i && texto(i.referencia?.chave) && texto(i.descricao), "Todo movimento precisa de chave e descrição.");
  exigir(dataCivilValida(i.data), "Informe uma data civil válida no movimento.");
  exigir(i.data <= hojeISO(), "O extrato só pode registrar movimentos já ocorridos, sem data futura.");
  const mi = (Number(i.data.slice(0, 4)) - e.config.mesZero.ano) * 12 + Number(i.data.slice(5, 7)) - e.config.mesZero.mes;
  exigir(mi >= 0 && mi < e.config.totalMeses, "A data está fora do horizonte do plano. Confira a data ou expanda o horizonte.");
  const centavos = Math.round(i.valor * 100);
  if (i.confirmacoes !== undefined) {
    exigir(i.confirmacoes && typeof i.confirmacoes === "object" && !Array.isArray(i.confirmacoes)
      && Object.values(i.confirmacoes).every(v => typeof v === "boolean"),
    "As confirmaÃ§Ãµes de saldo da transferÃªncia sÃ£o invÃ¡lidas.");
  }
  exigir(i.outraOcorrencia === undefined || typeof i.outraOcorrencia === "boolean",
    "A confirmação de outra ocorrência é inválida.");
  exigir(i.toleranciaDias === undefined || (Number.isInteger(i.toleranciaDias) && i.toleranciaDias >= 0
    && i.toleranciaDias <= TOLERANCIA_DO_BANCO[instrumento.tipo]), "A tolerância de dias do vínculo é inválida.");
  exigir(Number.isFinite(i.valor) && i.valor > 0 && Number.isSafeInteger(centavos) && centavos > 0
    && Math.abs(i.valor * 100 - centavos) < 0.0000001, "O valor deve ser positivo, seguro e ter até duas casas decimais.");
  exigir(["entrada", "saida"].includes(i.direcao), "Escolha a direção do movimento.");
  exigir(["entrada", "saida", "transferencia", "estorno", "pagamento-fatura", "ignorar", "recebimento"].includes(i.tipo), "Escolha o destino do movimento.");
  if (i.budgetId !== undefined) exigir((e.budgets ?? []).some(b => b.id === i.budgetId), "O budget escolhido não existe.");
  if (i.categoria !== undefined) exigir(i.categoria === "Sem categoria" || categoriasDoEstado(e).includes(i.categoria), "A categoria escolhida não existe.");
  if (i.vinculoExistente !== undefined) {
    exigir(i.vinculoExistente && ["avulsa", "linha", "transferencia", "fatura", "recebimento"].includes(i.vinculoExistente.tipo)
      && texto(i.vinculoExistente.id), "O vínculo escolhido é inválido.");
    if (i.vinculoExistente.mes !== undefined) exigir(Number.isInteger(i.vinculoExistente.mes)
      && i.vinculoExistente.mes >= 0 && i.vinculoExistente.mes < e.config.totalMeses, "O mês do vínculo é inválido.");
  }
}

/** O motivo pelo qual o item seria recusado sozinho; o motor do banco confere o ajuste com ele. */
export function recusaDoItem(e: EstadoOutliers, i: ItemImportacaoExtrato, instrumento: InstrumentoExtrato): string | undefined {
  try {
    validarItem(e, i, instrumento);
  } catch (erro) {
    return (erro as Error).message;
  }
}

function exigirAberto(e: EstadoOutliers, mi: number): void {
  exigir(!mesFechado(e, mi), "O movimento alteraria um mês fechado. Reabra o mês, ignore ou vincule um registro já realizado.");
}

function tickar(e: EstadoOutliers, mi: number, chave: string, tick: Tick): EstadoOutliers {
  exigirAberto(e, mi);
  const ex = execucaoDoMes(e, mi);
  return { ...e, execucoes: { ...e.execucoes, [mi]: { ...ex, ticks: { ...ex.ticks, [chave]: tick } } } };
}

/** A identidade da conta depende do endereço declarado, nunca da descrição do banco. */
function correspondeInstrumento(onde: string, conta: string | undefined, instrumento: InstrumentoExtrato): boolean {
  return instrumento.tipo === "cartao" ? onde === instrumento.id : onde === CONTA_CORRENTE && conta === instrumento.id;
}

function pagamento(e: EstadoOutliers, instrumento: InstrumentoExtrato, i: ItemImportacaoExtrato): Aplicacao {
  const cartao = e.cartoes.find(c => c.nome === i.cartaoFatura);
  exigir(cartao, "Escolha o cartão da fatura.");
  const mi = i.mesFatura;
  exigir(Number.isInteger(mi) && mi! >= 0 && mi! < e.config.totalMeses, "Escolha o mês da fatura dentro do horizonte.");
  exigir(instrumento.tipo === "conta" ? i.direcao === "saida" && cartao.conta === instrumento.id
    : i.direcao === "entrada" && cartao.nome === instrumento.id,
  "Pagamento exige saída da conta cadastrada no cartão ou crédito no próprio cartão. Regularize o endereço em Cartões.");
  if (i.vinculoExistente) exigir(i.vinculoExistente.tipo === "fatura" && i.vinculoExistente.id === cartao.nome
    && i.vinculoExistente.mes === mi, "O vínculo não corresponde à fatura escolhida.");
  exigir(i.somaDoBanco !== undefined || !(e.importacoesExtrato ?? []).some(r => r.instrumento.tipo === instrumento.tipo && r.instrumento.id === instrumento.id
    && r.vinculos.some(v => v.tipo === "fatura" && v.id === cartao.nome && v.mes === mi)),
  "Outro movimento deste instrumento já conciliou esta fatura. Débitos distintos exigem regularização em Cartões.");
  const chave = chaveFatura(cartao.nome);
  const tick = execucaoDoMes(e, mi!).ticks[chave];
  // a fatura que o banco pagou em partes fica com a soma delas (DEC-O-0018), na data da última:
  // a parte regrava mesmo com o tique já no total do banco (M5), senão a data dependeria do dia da leitura
  const valor = i.somaDoBanco ?? i.valor;
  const mesmoPago = !!tick && i.somaDoBanco === undefined && mesmoValor(tick.valorReal ?? faturaPrevista(e, mi!, cartao.nome), valor);
  exigir(!tick || mesmoPago || i.valorDoBanco, "Esta fatura já tem outro valor pago. Regularize o pagamento em Cartões antes de importar.");
  return { estado: mesmoPago ? e : tickar(e, mi!, chave, { pagoEm: i.data, valorReal: valor }),
    vinculos: [{ tipo: "fatura", id: cartao.nome, mes: mi }] };
}

/**
 * O PIX DA FAMÍLIA (DEC-O-0023): a entrada na conta que vem de um familiar é o recebimento dele, e
 * não uma entrada nova, porque é o recebimento que entra no caixa (`itensExecutaveis`). Com o
 * vínculo, confirma o recebimento que o dono já registrou (mesmo valor, data até 3 dias, mesma conta)
 * sem mexer nele; sem vínculo, registra o Pix no mês de caixa da data.
 */
function recebimento(e: EstadoOutliers, instrumento: InstrumentoExtrato, i: ItemImportacaoExtrato): Aplicacao {
  exigir(instrumento.tipo === "conta" && i.direcao === "entrada", "O Pix da Família é uma entrada na conta corrente.");
  const familiar = i.familiar!;
  exigir(familiaresDo(e).some(f => f.id === familiar), "Escolha um familiar cadastrado.");
  const v = i.vinculoExistente;
  if (v) {
    exigir(v.tipo === "recebimento" && v.id === familiar && v.mes !== undefined && (execucaoDoMes(e, v.mes).recebimentos?.[familiar] ?? [])
      .some(r => r.conta === instrumento.id && pixDoRecebimento(r, i)),
    "O recebimento registrado não corresponde ao valor, à data e à conta do movimento.");
    return { estado: e, vinculos: [v] };
  }
  const mi = mesDeCaixa(e, i.data);
  exigirAberto(e, mi);
  const ex = execucaoDoMes(e, mi);
  const recebimentos = { ...ex.recebimentos, [familiar]: [...(ex.recebimentos?.[familiar] ?? []), { data: i.data, valor: i.valor, conta: instrumento.id }] };
  return { estado: { ...e, execucoes: { ...e.execucoes, [mi]: { ...ex, recebimentos } } }, vinculos: [{ tipo: "recebimento", id: familiar, mes: mi }] };
}

function transferencia(e: EstadoOutliers, instrumento: InstrumentoExtrato, i: ItemImportacaoExtrato): Aplicacao {
  exigir(instrumento.tipo === "conta", "Transferência interna exige extrato de conta.");
  const movimento = { id: novoId("tr"), data: i.data, valor: i.valor, descricao: i.descricao,
    contaOrigem: i.direcao === "saida" ? instrumento.id : i.contaDestino!,
    contaDestino: i.direcao === "saida" ? i.contaDestino! : instrumento.id };
  const erro = validarTransferencia(e, movimento);
  exigir(!erro, erro!);
  const iguais = (e.transferencias ?? []).filter(t => t.data === movimento.data && mesmoValor(t.valor, movimento.valor)
    && t.contaOrigem === movimento.contaOrigem && t.contaDestino === movimento.contaDestino);
  if (i.vinculoExistente) {
    exigir(i.vinculoExistente.tipo === "transferencia" && iguais.some(t => t.id === i.vinculoExistente!.id),
      "O vínculo não corresponde à data, valor e às duas contas da transferência.");
    return { estado: e, vinculos: [{ tipo: "transferencia", id: i.vinculoExistente.id }] };
  }
  exigir(iguais.length === 0 || i.outraOcorrencia === true,
    "Já existe transferência com essa data, valor e contas. Escolha o vínculo existente ou confirme que é outra ocorrência.");
  exigirAberto(e, mesDeCaixa(e, i.data));
  const gravada = gravarTransferencia(e, movimento, i.confirmacoes);
  exigir(!gravada.erro, gravada.erro ?? "Não foi possível registrar a transferência.");
  return { estado: gravada.estado, vinculos: [{ tipo: "transferencia", id: movimento.id }] };
}

function vincularLancamento(e: EstadoOutliers, instrumento: InstrumentoExtrato, i: ItemImportacaoExtrato): Aplicacao {
  const v = i.vinculoExistente!;
  if (v.tipo === "avulsa") {
    const a = (e.avulsas ?? []).find(a => a.id === v.id);
    exigir(a && correspondeInstrumento(a.onde, a.conta, instrumento) && datasCasam(a.data, i.data, i.toleranciaDias)
      && mesmoValor(Math.abs(a.valor), i.valor) && (a.valor < 0 ? "estorno" : "saida") === i.tipo,
    "O lançamento existente não corresponde à data, valor, direção e instrumento do extrato.");
    // o banco é a verdade (DEC-O-0018): a compra à mão vai para a data que ele postou, e com ela para a fatura dele
    const estado = a.data === i.data ? e : { ...e, avulsas: e.avulsas!.map(x => x.id === a.id ? { ...x, data: i.data } : x) };
    return { estado, vinculos: [{ tipo: "avulsa", id: a.id }] };
  }
  exigir(v.tipo === "linha", "Este destino exige vínculo com um lançamento, não com transferência ou fatura.");
  const l = e.linhas.find(l => l.id === v.id);
  exigir(l && correspondeInstrumento(l.onde, l.conta, instrumento), "O lançamento não pertence ao instrumento escolhido.");
  exigir(!entradaDaFamilia(e, l), "A entrada da Família entra pelo recebimento do familiar, no fluxo Família.");
  const mi = v.mes;
  exigir(mi !== undefined, "Escolha o mês do lançamento existente.");
  const tick = execucaoDoMes(e, mi).ticks[l.id];
  const previsto = l.valores[mi] ?? 0;
  // o banco é a verdade (DEC-O-0023): a linha do mês na conta fica com o valor e a data dele, até no tique que o dono marcou
  const doBanco = !!i.valorDoBanco && instrumento.tipo === "conta";
  // a linha do cartão que o banco cobra (M4) confere o mês da fatura da compra, não o valor nem a data
  const doMes = i.valorDoMes !== undefined;
  if (doMes) exigir(instrumento.tipo === "cartao" && mi === mesAlvoParaGastoEmCartao(e, instrumento.id, i.data) && i.valorDoMes! > 0,
    "O valor do mês só vale para a linha do cartão, na fatura da compra.");
  exigir(previsto > 0 && (doBanco || doMes || (i.parcela ? valorDaParcelaCasa : mesmoValor)(tick?.valorReal ?? previsto, i.valor)), "O valor do lançamento ou pagamento é diferente. Regularize-o manualmente antes de vincular.");
  const tipo = l.tipo === "Saida" ? "saida" : instrumento.tipo === "cartao" ? "estorno" : "entrada";
  exigir(tipo === i.tipo, "A direção do lançamento é diferente da classificação do extrato.");
  exigir(!doBanco || mesDeCaixa(e, i.data) === mi, "O movimento do banco é de outro mês que o do lançamento.");
  // a parcela confere pelo número no mês, não pela data: o banco posta cada parcela num dia, e a linha guarda o da compra
  const noMes = i.parcela && parcelaNoMes(l, mi);
  // shortcut: a linha do plano casada na véspera do fechamento fica na fatura dela, não na do banco; mover a linha de mês só se o T16 mostrar que acontece
  exigir(doBanco || doMes || (noMes && noMes.atual === i.parcela!.numero && noMes.total === i.parcela!.total)
    || datasCasam(dataDaLinhaNoExtrato(e, instrumento, l, mi, tick), i.data, i.toleranciaDias), "A data do lançamento é diferente ou não foi informada. Confira o registro manualmente.");
  const vinculos = [{ tipo: "linha" as const, id: l.id, mes: mi }];
  if (doMes && !mesmoValor(i.valorDoMes!, previsto)) {
    exigirAberto(e, mi);
    return { estado: { ...e, linhas: e.linhas.map(x => (x === l ? { ...x, valores: { ...x.valores, [mi]: i.valorDoMes! } } : x)) }, vinculos };
  }
  return { estado: instrumento.tipo === "conta" && (!tick || doBanco) ? tickar(e, mi, l.id, { pagoEm: i.data, valorReal: i.valor }) : e, vinculos };
}

function aplicarItem(e: EstadoOutliers, instrumento: InstrumentoExtrato, i: ItemImportacaoExtrato): Aplicacao {
  // Ignorar é uma decisão persistida, inclusive em mês fechado e com sugestão de vínculo.
  if (i.tipo === "ignorar") return { estado: e, vinculos: [] };
  if (i.tipo === "pagamento-fatura") return pagamento(e, instrumento, i);
  if (i.tipo === "transferencia") return transferencia(e, instrumento, i);
  if (i.tipo === "recebimento") return recebimento(e, instrumento, i);
  exigir(i.tipo === "saida" ? i.direcao === "saida" : i.direcao === "entrada", "A classificação não corresponde à direção bancária.");
  exigir(!(instrumento.tipo === "cartao" && i.tipo === "entrada"), "Crédito no cartão deve ser classificado como estorno ou pagamento de fatura.");
  exigir(!i.parcela || (instrumento.tipo === "cartao" && i.tipo === "saida" && Number.isInteger(i.parcela.numero)
    && Number.isInteger(i.parcela.total) && i.parcela.numero >= 1 && i.parcela.numero <= i.parcela.total
    && (i.parcela.compra === undefined || dataCivilValida(i.parcela.compra))), "A parcela do movimento é inválida.");
  if (i.vinculoExistente) return vincularLancamento(e, instrumento, i);
  exigir(texto(i.categoria), "Escolha uma categoria existente para o novo lançamento.");
  if (i.tipo === "entrada") {
    const mi = mesDeCaixa(e, i.data);
    const id = novoId("l");
    const linha = { id, tipo: "Entrada" as const, natureza: "pontual" as const, onde: CONTA_CORRENTE, conta: instrumento.id,
      descricao: i.descricao, categoria: i.categoria, compra: i.data, dia: Number(i.data.slice(8, 10)),
      valores: { [mi]: i.valor }, ...(i.budgetId ? { budget: i.budgetId } : {}) };
    return { estado: tickar({ ...e, linhas: [...e.linhas, linha] }, mi, id, { pagoEm: i.data, valorReal: i.valor }),
      vinculos: [{ tipo: "linha", id, mes: mi }] };
  }
  const a = { id: novoId("av"), valor: i.tipo === "estorno" ? -i.valor : i.valor, data: i.data,
    descricao: i.descricao, categoria: i.categoria, onde: instrumento.tipo === "cartao" ? instrumento.id : CONTA_CORRENTE,
    ...(instrumento.tipo === "conta" ? { conta: instrumento.id } : {}), ...(i.budgetId ? { budgetId: i.budgetId } : {}),
    ...(i.classificadoSozinho ? { classificadoSozinho: true as const } : {}) };
  // Consultar a mesma régua com duas colunas extras revela alvo que seria preso à borda.
  const mi = mesAlvoDaAvulsa({ ...e, config: { ...e.config, totalMeses: e.config.totalMeses + 2 } }, a);
  exigir(mi < e.config.totalMeses, "Expanda o horizonte para incluir a fatura deste movimento.");
  exigirAberto(e, mi);
  if (i.parcela) {
    // a parcela N nasce no mês da fatura dela, com as que faltam até M; as de antes já passaram
    const compra = i.parcela.compra ?? i.data;
    const parcelamento = { total: i.parcela.total, parcelaReferencia: i.parcela.numero, mesReferencia: mi };
    const linha = { id: novoId("li"), tipo: "Saida" as const, natureza: "parcelado" as const, onde: instrumento.id,
      descricao: i.descricao, categoria: i.categoria, compra, dia: Number(compra.slice(8, 10)), parcelamento,
      valores: gerarValoresParcelado(parcelamento, i.valor, e.config.totalMeses), ...(i.budgetId ? { budget: i.budgetId } : {}) };
    return { estado: { ...e, linhas: [...e.linhas, linha] }, vinculos: [{ tipo: "linha", id: linha.id, mes: mi }] };
  }
  return { estado: { ...e, avulsas: [...(e.avulsas ?? []), a] }, vinculos: [{ tipo: "avulsa", id: a.id }] };
}

/**
 * Tudo ou nada: até a referência de deduplicação só sai depois da validação financeira.
 * `validarPlano` falso pula só a validação do plano inteiro, nunca a do item: o motor do banco
 * aplica item a item e valida o plano uma vez no fim do lote dele (src/lib/doBanco/aplicar.ts).
 */
export function aplicarImportacaoExtrato(
  estado: EstadoOutliers, lote: LoteImportacaoExtrato, confirmarFaturasPagas = false, validarPlano = true,
): ResultadoImportacaoExtrato {
  try {
    const erroInicial = validarPlano ? validarEstruturaDoPlano(estado) : undefined;
    exigir(!erroInicial, erroInicial!);
    exigir(lote && lote.instrumento && texto(lote.instrumento.id), "Escolha o instrumento do extrato.");
    const instrumento = lote.instrumento;
    exigir(instrumento.tipo === "cartao" ? estado.cartoes.some(c => c.nome === instrumento.id)
      : instrumento.tipo === "conta" && contasParaTransferencia(estado).some(c => c.id === instrumento.id),
    "Escolha cartão cadastrado ou conta individual em reais.");
    exigir(Array.isArray(lote.itens) && lote.itens.length > 0 && lote.itens.length <= LIMITE_ITENS_EXTRATO, "O lote deve conter de 1 a 5.000 movimentos.");
    const base = { ...estado, execucoes: estado.execucoes ?? {} };
    let candidato = base;
    const vistos = new Map<string, string>();
    let novos = 0, repetidos = 0, ignorados = 0;
    for (const i of lote.itens) {
      validarItem(candidato, i, instrumento);
      const contaInstrumento = instrumento.tipo === "conta"
        ? candidato.contas!.find(c => c.id === instrumento.id)
        : undefined;
      exigir(!contaInstrumento || contaInstrumento.tipo !== "investimento"
        || i.tipo === "transferencia" || i.tipo === "ignorar",
      "Extrato de investimento só pode confirmar transferência entre contas ou ser ignorado. Não classifique movimento como receita ou despesa da conta corrente.");
      const assinatura = JSON.stringify([i.data, i.valor, i.direcao, i.tipo, i.descricao, i.categoria, i.budgetId,
        i.contaDestino, i.cartaoFatura, i.mesFatura, i.confirmacoes, i.vinculoExistente, i.outraOcorrencia, i.familiar]);
      const anterior = vistos.get(i.referencia.chave);
      exigir(anterior === undefined || anterior === assinatura, "A mesma chave aparece com decisões ou valores diferentes no lote. Confira os movimentos.");
      vistos.set(i.referencia.chave, assinatura);
      if (referenciaJaImportada(candidato, instrumento, i.referencia.chave)) { repetidos++; continue; }
      const aplicado = aplicarItem(candidato, instrumento, i);
      candidato = { ...aplicado.estado, importacoesExtrato: [...(candidato.importacoesExtrato ?? []),
        { instrumento: { ...instrumento }, chave: i.referencia.chave, vinculos: aplicado.vinculos }] };
      novos++;
      if (i.tipo === "ignorar") ignorados++;
    }
    if (novos === 0) return { ok: true, estado, resumo: `${repetidos} movimentos já importados. Nenhum registro alterado.` };
    const faturasAfetadas = faturasPagasAfetadasNaAlteracao(base, candidato);
    if (faturasAfetadas.length > 0 && !confirmarFaturasPagas) return { ok: false, estado, faturasAfetadas,
      erro: "A importação altera a previsão de fatura já paga. Confirme para preservar o valor efetivamente pago." };
    candidato = preservarPagamentosAoAlterarCompras(base, candidato);
    const erroFinal = validarPlano ? validarEstruturaDoPlano(candidato) : undefined;
    exigir(!erroFinal, erroFinal!);
    return { ok: true, estado: candidato, resumo: `${novos} movimentos conciliados, incluindo ${ignorados} ignorados. ${repetidos} já importados. As referências permanecem mesmo se o lançamento for excluído.` };
  } catch (erro) {
    return { ok: false, estado, erro: (erro as Error).message };
  }
}
