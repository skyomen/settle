// Motor do FECHAMENTO DE CAIXA: funções puras sobre o EstadoOutliers.
//
// Modelo (spec 28/07): uma conta corrente do plano e uma fatura por cartão.
// O mês tem itens executáveis (linhas de conta corrente + a fatura consolidada de
// cada cartão); tickar um item confirma o realizado; a diferença entre o saldo
// informado e o esperado se resolve por ajuste; fechar o mês grava um snapshot.
//
// Vocabulário de CAIXA, diferente do `resumoMes` de outliers.ts (que é a visão real do
// plano, item a item, sem repasses): aqui entradas e saídas são o que passou pela
// conta, e a compra no cartão só vira caixa quando a fatura é paga.

import {
  ConfigOutliers, EstadoOutliers, ExecucaoMes, Tick, Ajuste, Budget, Linha,
  FechamentoMes, SnapshotFechamento, TipoLinha, CONTA_CORRENTE,
} from "@/types/outliers";
import {
  anoMes, gerarValoresParcelado, mesLabel, mesesAtivos, naturezaDaLinha,
  parcelasDeclaradas, resumoMes,
} from "@/lib/outliers";
import { familiarDaLinha, totalRecebidoNoMes } from "@/lib/familia";
import { hojeISO, mesDaData, novoId, saidasAvulsasRealizadas, totalAvulsasCartaoNoMes } from "@/lib/avulsas";
import { caixaCaixinhasNoMes, idsDasCaixinhasNoFechamento } from "@/lib/caixinhas";
import { caixaTransferenciasNoMes, idsDasTransferenciasNoFechamento } from "@/lib/transferencias";
import { consumoDaLinhaNoBudget, diaEfetivoNoMes, ehDoBudget } from "@/lib/ciclo";

// ---------- chaves de tick ----------

/** Prefixo da chave de tick da fatura consolidada de um cartão. */
export const PREFIXO_FATURA = "fatura:";

export function chaveFatura(cartao: string): string {
  return PREFIXO_FATURA + cartao;
}

/** Nome do cartão quando a chave é de fatura; null quando a chave é de linha. */
export function cartaoDaChave(chave: string): string | null {
  return chave.startsWith(PREFIXO_FATURA) ? chave.slice(PREFIXO_FATURA.length) : null;
}

/** Mês sem nenhuma execução registrada: nada tickado, nada ajustado, nada fechado. */
const VAZIA: ExecucaoMes = Object.freeze({ ticks: Object.freeze({}), ajustes: Object.freeze([]) }) as ExecucaoMes;

export function execucaoDoMes(estado: EstadoOutliers, mi: number): ExecucaoMes {
  return estado.execucoes[mi] ?? VAZIA;
}

/**
 * Um mês reaberto NÃO conta como fechado: o registro do fechamento fica guardado em
 * `fechado.reabertoEm` para o histórico, mas o mês volta a ser editável e a não servir
 * de base para o saldo esperado.
 */
export function fechamentoVigente(ex: ExecucaoMes): FechamentoMes | null {
  return ex.fechado && !ex.fechado.reabertoEm ? ex.fechado : null;
}

export function estaFechado(ex: ExecucaoMes): boolean {
  return fechamentoVigente(ex) !== null;
}

export function mesFechado(estado: EstadoOutliers, mi: number): boolean {
  return estaFechado(execucaoDoMes(estado, mi));
}

/**
 * O MÊS VIGENTE, o "você está aqui" do plano: o primeiro mês SEM fechamento vigente a
 * partir do mês de hoje (pedido dele, 23/08, ao fechar agosto no dia 23 e ver setembro
 * sem a to-do list).
 *
 * Era o calendário puro (`mesIndexHoje`), e o calendário não conta a história inteira:
 * fechado o mês corrente, o ritual já mora no seguinte, e a Visão Geral, a régua e o
 * boot precisam apontar para lá. O CALENDÁRIO CONTINUA MANDANDO onde a pergunta é "que
 * dia é hoje": o atraso do checklist, a virada do ciclo dos budgets, a fatura atrasada
 * dos Cartões, o "futuro" da Família e a âncora do horizonte rolante não leem daqui.
 *
 * Mês REABERTO conta como aberto, como em todo o resto do motor: reabrir devolve o
 * posto. Tudo fechado até o fim do horizonte devolve o último mês, clampado: não há
 * mês seguinte para apontar. `hoje` explícito existe para os testes fixarem o relógio,
 * o mesmo contrato do horizonte rolante.
 */
export function mesVigente(estado: EstadoOutliers, hoje?: Date): number {
  const civil = indiceCivilDeHoje(estado, hoje);
  // Q1 amplia o plano automático, mas a régua do plano fixo continua dentro dele.
  // Fora do horizonte, preservar a âncora zero usada antes da expansão civil.
  return primeiroMesAberto(estado, civil < estado.config.totalMeses ? civil : 0);
}

/** O primeiro mês SEM fechamento vigente a partir de `mi`, preso ao fim do horizonte. */
function primeiroMesAberto(estado: EstadoOutliers, mi: number): number {
  const total = estado.config.totalMeses;
  let m = mi;
  while (m < total - 1 && estaFechado(execucaoDoMes(estado, m))) m++;
  return m;
}

/**
 * O MÊS DE CAIXA de uma data (decisão dele, 24/08: "se eu fechei agosto e eu tiver
 * algum lançamento, ele vai cair no mês aberto para consumo de caixa e tá tudo
 * certo"). Data que mora em mês FECHADO não tem caixa onde bater: aquele mês está
 * selado no snapshot, então o dinheiro rola para o primeiro mês aberto dali em
 * diante, o mesmo que o saldo esperado ainda constrói. Sem fechamento no caminho é o
 * mês do calendário de sempre: arquivo sem mês selado não muda um byte, e é isso que
 * as suítes golden continuam provando.
 *
 * Quem obedece: o CAIXA (avulsa de conta corrente, movimento de caixinha, e as lentes
 * que os repartem: realizado, saldo por conta, curva, escada). Quem NÃO obedece, de
 * propósito: o ciclo de consumo dos budgets e o guardado do patrimônio, que contam
 * QUANDO se consumiu ou guardou, não quando o caixa sente; e o cartão, cujo mês-alvo
 * sempre foi o vencimento da fatura, que já cai sozinho num mês aberto.
 *
 * A FRONTEIRA É O DIA DO FECHAMENTO: rola só a data POSTERIOR ao dia local do selo.
 * O que veio até ali já foi CONSOLIDADO no snapshot (o fechamento somou tudo do
 * período), e rolar de novo descontaria o mesmo dinheiro duas vezes no mês aberto:
 * foi pego ao vivo em 24/08, com as avulsas de agosto dele, todas anteriores ao
 * fechamento, reaparecendo como saída de setembro. Registro retro-datado para dentro
 * de um mês selado, criado depois do selo, fica inerte de propósito: reescrever
 * história selada é assunto de reabrir o mês, não de um lançamento calado.
 */
export function mesDeCaixa(estado: EstadoOutliers, iso: string): number {
  let mi = mesDaData(estado, iso);
  const total = estado.config.totalMeses;
  while (mi < total - 1) {
    const f = fechamentoVigente(execucaoDoMes(estado, mi));
    if (!f || iso <= diaLocalDoInstante(f.em)) break;
    mi++;
  }
  return mi;
}

/**
 * O dia-calendário LOCAL de um carimbo de instante (`fechado.em`), em yyyy-mm-dd: a
 * mesma convenção de `hojeISO` e do `dataCurta` das telas, porque o dono fecha o mês
 * pelo relógio da parede, não pelo UTC.
 */
function diaLocalDoInstante(instante: string): string {
  const d = new Date(instante);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- itens executáveis ----------

export interface ItemExecutavel {
  /** id da linha, ou "fatura:<cartão>" */
  chave: string;
  tipo: TipoLinha;
  descricao: string;
  /** valor do plano para o mês (sempre positivo, como no resto do app) */
  previsto: number;
  dia?: number;
  categoria?: string;
  budget?: string;
  /** presente quando o item é uma linha do plano */
  linhaId?: string;
  /** presente quando o item é a fatura consolidada de um cartão */
  cartao?: string;
}

/**
 * Fatura prevista do cartão no mês: as saídas do PLANO lançadas nele (mesma conta do
 * `porCartao`) mais as AVULSAS cujo mês-alvo é este (spec 29/07). Sem as avulsas,
 * bater a fatura no wizard nunca bateria.
 */
export function faturaPrevista(estado: EstadoOutliers, mi: number, cartao: string): number {
  return (resumoMes(estado, mi).porCartao[cartao] ?? 0) + totalAvulsasCartaoNoMes(estado, mi, cartao);
}

/**
 * O checklist do mês: linhas de Conta Corrente com valor (entradas e saídas) mais
 * um item por cartão com fatura prevista maior que zero. Compra em cartão não aparece
 * aqui: quem toca o caixa é o pagamento da fatura.
 *
 * ANTI-DUPLICAÇÃO DA FAMÍLIA (spec v2): entrada marcada com `familiar` também fica de
 * fora. O que aquela pessoa devolve é registrado como RECEBIMENTO, com valor e data
 * reais, e é isso que entra no caixa; deixar a entrada prevista tickável ao lado abriria
 * a porta para contar o mesmo Pix duas vezes.
 */
export function itensExecutaveis(estado: EstadoOutliers, mi: number): ItemExecutavel[] {
  const out: ItemExecutavel[] = [];
  for (const l of estado.linhas) {
    if (l.onde !== CONTA_CORRENTE) continue;
    // entrada de familiar sai do checklist: quem entra no caixa é o Pix
    // registrado, e ter os dois abriria a porta para contar duas vezes
    if (l.tipo === "Entrada" && familiarDaLinha(estado, l)) continue;
    const v = l.valores[mi] ?? 0;
    // valor não positivo não é conta a pagar: item assim não é tickável e não
    // bloqueia o fechamento (spec 29/07)
    if (v <= 0) continue;
    // sem `dono`: era rótulo de checklist que ninguém desenhava na tela, e carregá-lo
    // aqui obrigava o tipo do item a conhecer as três pessoas do plano (spec 31/07)
    out.push({
      chave: l.id, tipo: l.tipo, descricao: l.descricao, previsto: v,
      dia: l.dia, categoria: l.categoria, budget: l.budget, linhaId: l.id,
    });
  }
  for (const c of estado.cartoes) {
    const total = faturaPrevista(estado, mi, c.nome);
    // Depois de paga, a fatura é fato de caixa mesmo que uma correção remova ou zere
    // todas as compras que hoje compõem o previsto. O `valorReal` materializado preserva
    // o pagamento; tique legado sem valor e sem fatura continua órfão e invisível.
    const tick = execucaoDoMes(estado, mi).ticks[chaveFatura(c.nome)];
    if (total <= 0 && tick?.valorReal === undefined) continue;
    out.push({
      chave: chaveFatura(c.nome), tipo: "Saida", descricao: `Fatura ${c.nome}`,
      previsto: total, dia: c.vence, cartao: c.nome,
    });
  }
  return out.sort((a, b) => (a.dia ?? 99) - (b.dia ?? 99) || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

/**
 * A data em que o item VENCE no mês, em ISO, para o tick carimbar a data certa.
 *
 * O dinheiro sai no vencimento, não no dia em que a pessoa senta para conferir: a
 * fatura de agosto do Nubank sai dia 1 de agosto mesmo que o tick aconteça no dia 30
 * de julho (pedido do dono, 30/07). Fatura usa o vencimento do cartão, linha de conta
 * corrente usa o dia dela, e dia maior que o mês encolhe para o último dia. Item sem
 * dia nenhum devolve null, e aí quem chama fica com a data de hoje.
 */
export function vencimentoDoItem(estado: EstadoOutliers, mi: number, chave: string): string | null {
  const item = itensExecutaveis(estado, mi).find(i => i.chave === chave);
  if (item?.dia === undefined) return null;
  const { ano, mes } = anoMes(estado, mi);
  const dia = diaEfetivoNoMes(estado, mi, item.dia);
  const dd = (n: number) => String(n).padStart(2, "0");
  return `${ano}-${dd(mes)}-${dd(dia)}`;
}

/** Quanto o item de fato valeu: o valor real informado no tick, ou o previsto confirmado. */
export function realizadoDoItem(item: ItemExecutavel, tick?: Tick): number {
  return tick?.valorReal ?? item.previsto;
}

/** Itens do mês que ainda não foram tickados. */
export function pendentesDoMes(estado: EstadoOutliers, mi: number): ItemExecutavel[] {
  const ex = execucaoDoMes(estado, mi);
  return itensExecutaveis(estado, mi).filter(i => !ex.ticks[i.chave]);
}

// ---------- realizado e saldo ----------

export interface TotaisRealizados {
  entradas: number;
  saidas: number;
}

/**
 * Caixa realizado do mês: só o que foi tickado, mais os ajustes de LANÇAMENTO
 * (positivo entrou, negativo saiu) e mais os RECEBIMENTOS dos familiares, que são
 * dinheiro que entrou de verdade no dia informado. Justificativa é nota, não move caixa.
 */
export function totaisRealizados(estado: EstadoOutliers, mi: number): TotaisRealizados {
  const ex = execucaoDoMes(estado, mi);
  let entradas = 0;
  let saidas = 0;
  for (const item of itensExecutaveis(estado, mi)) {
    const t = ex.ticks[item.chave];
    if (!t) continue;
    const r = realizadoDoItem(item, t);
    if (item.tipo === "Entrada") entradas += r; else saidas += r;
  }
  for (const a of ex.ajustes) {
    if (a.tipo !== "lancamento") continue;
    if (a.valor >= 0) entradas += a.valor; else saidas += -a.valor;
  }
  entradas += totalRecebidoNoMes(estado, mi);
  // avulsas na conta corrente com a data já chegada nascem tickadas: saíram do caixa
  saidas += saidasAvulsasRealizadas(estado, mi);
  // CAIXINHAS 2.0: movimento com efeito de caixa é dinheiro que JÁ se moveu na data
  // registrada, sem conceito de tick: aporte novo saiu da conta, resgate voltou.
  // Registro legado (sem a flag) segue inerte: nenhum mês passado muda.
  const cx = caixaCaixinhasNoMes(estado, mi);
  entradas += cx.resgates;
  saidas += cx.aportes;
  return { entradas, saidas };
}

export interface FechamentoAnterior {
  mi: number;
  fechado: FechamentoMes;
}

/** O fechamento vigente mais recente antes de `antesDe`, ou null se nenhum. */
export function ultimoFechamento(estado: EstadoOutliers, antesDe: number): FechamentoAnterior | null {
  let achado: FechamentoAnterior | null = null;
  for (const chave of Object.keys(estado.execucoes)) {
    const mi = Number(chave);
    const f = fechamentoVigente(estado.execucoes[mi]);
    if (mi >= antesDe || !f) continue;
    if (achado === null || mi > achado.mi) achado = { mi, fechado: f };
  }
  return achado;
}

/** Último mês fechado antes de `mi`, ou null se nenhum foi fechado ainda. */
export function ultimoMesFechado(estado: EstadoOutliers, antesDe: number): number | null {
  return ultimoFechamento(estado, antesDe)?.mi ?? null;
}

/**
 * Saldo que a conta DEVERIA ter ao fim do mês `mi`: parte do saldo final do último
 * mês fechado (ou do saldo inicial do plano) e soma o que foi tickado desde então.
 */
export function saldoEsperado(estado: EstadoOutliers, mi: number): number {
  const base = ultimoFechamento(estado, mi);
  let s = base ? base.fechado.saldoFinal : estado.config.saldoInicial;
  for (let m = base ? base.mi + 1 : 0; m <= mi; m++) {
    const t = totaisRealizados(estado, m);
    // A transferência muda o dinheiro disponível sem criar receita ou despesa.
    s += t.entradas - t.saidas + caixaTransferenciasNoMes(estado, m);
  }
  return s;
}

/**
 * O que o extrato tem a mais (positivo) ou a menos (negativo) que o esperado.
 *
 * Arredondado ao centavo de propósito: somar dezenas de valores em ponto flutuante
 * deixa resíduo (1,8e-12), e sem isso o wizard mostrava "Diferença R$ 0" junto com o
 * aviso de que faltava registrar algo. Abaixo de um centavo, a conta bateu.
 */
export function diferenca(saldoInformado: number, esperado: number): number {
  const v = Math.round((saldoInformado - esperado) * 100) / 100;
  return v === 0 ? 0 : v;   // sem -0, que envenena comparação e formatação
}

/**
 * Fechar pede tudo tickado; sobrando pendência de CONTA, uma justificativa registrada
 * libera, e a pendência passa para o mês seguinte no fechamento (`rolarPendencias`).
 *
 * FATURA SEM PAGAMENTO NÃO FECHA (F1 da auditoria de 26/11). Qualquer nota liberava o
 * mês, até a de R$ 0 ou a de arredondamento de OUTRA fatura, e a fatura inteira sumia da
 * projeção: o saldo final do mês fechado não a conta e a escada lê esse saldo. Ela não
 * rola como a conta porque é a soma de compras já classificadas no mês dela: virar
 * linha no mês seguinte contaria cada categoria duas vezes.
 */
export function podeFechar(estado: EstadoOutliers, mi: number): boolean {
  const pendentes = pendentesDoMes(estado, mi);
  if (pendentes.length === 0) return true;
  if (pendentes.some(p => p.cartao)) return false;
  return execucaoDoMes(estado, mi).ajustes.some(a => a.tipo === "justificativa");
}

/**
 * A PENDÊNCIA NÃO SOME NO FECHAMENTO (F1 da auditoria de 26/11). O item de conta sem
 * tique, liberado pela justificativa, ficava fora do saldo final do mês fechado, e a
 * escada lê esse saldo: a conta que ficou para depois nunca mais descontava da
 * projeção. Agora ela passa, com o mesmo valor, para o primeiro mês aberto seguinte,
 * como cópia pontual "(pendente de <mês>)" que aparece no checklist para tickar (ou
 * apagar, se não vai acontecer).
 *
 * O ORIGINAL NÃO É REESCRITO: o plano do mês fechado continua dizendo o que foi
 * planejado (o histórico compara plano e real), e o item ganha ali um tique de R$ 0,
 * que é a verdade do mês (nada saiu) e é o que impede reabrir e fechar de novo de rolar
 * duas vezes. A cópia não leva o familiar: o a receber já mora no mês planejado, e
 * levar junto faria o familiar dever o mesmo valor em dois meses.
 */
export function rolarPendencias(estado: EstadoOutliers, mi: number): EstadoOutliers {
  const total = estado.config.totalMeses;
  let destino = mi + 1;
  while (destino < total && estaFechado(execucaoDoMes(estado, destino))) destino++;
  const pendentes = pendentesDoMes(estado, mi).filter(p => p.linhaId !== undefined);
  if (destino >= total || pendentes.length === 0) return estado;
  const rotulo = mesLabel(estado, mi);
  const ex = execucaoDoMes(estado, mi);
  const ticks = { ...ex.ticks };
  const copias: Linha[] = [];
  for (const p of pendentes) {
    const l = estado.linhas.find(x => x.id === p.linhaId)!;
    // o desconto em folha pendente vira conta comum, que o dono marca à mão: levar a marca faria o salário
    // seguinte conferir dois descontos e não casar com o líquido (DEC-O-0024)
    // shortcut: a cópia pode casar com um débito do mesmo valor na conta; rever se o salário atrasar de verdade
    const { parcelamento: _p, encerradaEm: _e, naturezaSugerida: _s, familiar: _f, espelhoDe: _m, descontadaDe: _d, ...base } = l;
    copias.push({
      ...base, id: novoId("li"), natureza: "pontual",
      descricao: `${l.descricao} (pendente de ${rotulo})`, valores: { [destino]: p.previsto },
    });
    ticks[p.chave] = { pagoEm: vencimentoDoItem(estado, mi, p.chave) ?? hojeISO(), valorReal: 0 };
  }
  return {
    ...estado,
    linhas: [...estado.linhas, ...copias],
    execucoes: { ...estado.execucoes, [mi]: { ...ex, ticks } },
  };
}

/**
 * O retrato do mês no momento do fechamento. Saldo final é o informado quando existe
 * (o extrato é a verdade) e o esperado quando não.
 */
export function fecharMes(estado: EstadoOutliers, mi: number): SnapshotFechamento {
  const ex = execucaoDoMes(estado, mi);
  const { entradas, saidas } = totaisRealizados(estado, mi);
  const faturasReais: Record<string, number> = Object.create(null);
  for (const item of itensExecutaveis(estado, mi)) {
    const t = ex.ticks[item.chave];
    if (!item.cartao || !t) continue;
    faturasReais[item.cartao] = realizadoDoItem(item, t);
  }
  const budgetsConsumidos: Record<string, number> = Object.create(null);
  for (const b of estado.budgets) budgetsConsumidos[b.id] = consumoBudget(estado, mi, b.id);
  const movimentosCaixinhasIncorporados = idsDasCaixinhasNoFechamento(estado, mi);
  const transferenciasIncorporadas = idsDasTransferenciasNoFechamento(estado, mi);
  return {
    entradas, saidas, sobra: entradas - saidas,
    saldoFinal: ex.saldoInformado ? ex.saldoInformado.valor : saldoEsperado(estado, mi),
    faturasReais, budgetsConsumidos,
    ...(movimentosCaixinhasIncorporados.length ? { movimentosCaixinhasIncorporados } : {}),
    ...(transferenciasIncorporadas.length ? { transferenciasIncorporadas } : {}),
  };
}

// ---------- fatura atrasada ----------

/** Fatura de um mês já vencido que continua sem pagamento registrado. */
export interface FaturaAtrasada {
  cartao: string;
  /** mês da fatura em aberto MAIS ANTIGA: é dela que a dívida vem se arrastando */
  mi: number;
  valor: number;
  /** quantas faturas do cartão seguem em aberto na janela olhada */
  quantas: number;
}

/**
 * O AVISO DE ATRASO (spec 30/07, item 4). O card não rola mais de ciclo sozinho: ele
 * mostra a fatura do mês selecionado e ponto. O que não pode sumir da vista é a
 * DÍVIDA, então esta varredura devolve, por cartão, a fatura em aberto mais antiga
 * ANTES de `antesDe`, com quantas ainda estão penduradas.
 *
 * `antesDe` é exclusivo e o chamador manda o mínimo entre o mês selecionado e o mês
 * de hoje: fatura de mês futuro não está atrasada, só ainda não venceu. Mês já
 * fechado resolveu a fatura dele e não conta. Cartão em dia devolve null.
 */
export function faturasAtrasadas(
  estado: EstadoOutliers, antesDe: number,
): Record<string, FaturaAtrasada | null> {
  const out: Record<string, FaturaAtrasada | null> = Object.create(null);
  for (const c of estado.cartoes) {
    let achado: FaturaAtrasada | null = null;
    for (let mi = 0; mi < antesDe; mi++) {
      const ex = execucaoDoMes(estado, mi);
      if (estaFechado(ex) || ex.ticks[chaveFatura(c.nome)]) continue;
      const valor = faturaPrevista(estado, mi, c.nome);
      if (valor <= 0) continue;
      achado = achado ?? { cartao: c.nome, mi, valor, quantas: 0 };
      achado.quantas++;
    }
    out[c.nome] = achado;
  }
  return out;
}

// ---------- budgets ----------

/**
 * Consumo do budget no mês: realizados das linhas do budget (tickadas usam o valor
 * real; as demais, o previsto) mais os ajustes de lançamento com o mesmo budget.
 * Q4/Q5: estorno devolve caixa e não recompõe disciplina no budget.
 *
 * O VÍNCULO É O MESMO DA RESERVA (P1-5 da auditoria de 01/08): `ehDoBudget`. Na era
 * da etiqueta este consumo casava por um critério e a reserva por outro, e a linha
 * ligada só por um deles descontava da reserva sem aparecer na barra: 0/1500 com o
 * mercado de 400 lançado ao lado. Desde 08/08 o vínculo é o campo `budget`, um
 * critério só nos dois lugares. Salário não é consumo, mesmo com vínculo declarado.
 *
 * CARTÃO CONTA PELO PREVISTO (confirmado pelo dono em 28/07). A varredura é por
 * `estado.linhas` inteiro, sem filtrar `onde`, e uma compra no cartão nunca tem tick
 * próprio (quem ticka é a fatura consolidada). Então a compra entra no consumo pelo
 * valor do mês em que foi lançada, ACUMULANDO antes de a fatura ser paga: é assim que
 * o budget avisa o estouro na hora da compra, e não trinta dias depois. Coberto em
 * `__tests__/fechamento.test.ts` ("cartão acumula no budget antes da fatura").
 */
export function consumoBudget(estado: EstadoOutliers, mi: number, budgetId: string): number {
  const ex = execucaoDoMes(estado, mi);
  const budget = estado.budgets.find(b => b.id === budgetId);
  let s = 0;
  for (const l of estado.linhas) {
    if (budget ? !ehDoBudget(l, budget) : l.budget !== budgetId) continue;
    // morta por construção desde 08/08 (vínculo só pelo campo); fica como cinto de
    // segurança da regra do salário
    /* v8 ignore next */
    if (l.tipo !== "Saida" && !l.budget) continue;
    const v = l.valores[mi] ?? 0;
    if (!v) continue;
    const r = ex.ticks[l.id]?.valorReal ?? v;
    s += consumoDaLinhaNoBudget(l, r);
  }
  for (const a of ex.ajustes) {
    if (a.tipo === "lancamento" && a.budget === budgetId) s += Math.max(-a.valor, 0);
  }
  return s;
}

// ---------- propagação da previsão ----------

/**
 * Meses FUTUROS (depois de `mi`) em que a linha ainda tem valor. É a base da escolha
 * que aparece quando o valor real diverge do previsto: só faz sentido oferecer
 * "atualizar os próximos" quando existe um "próximos" para atualizar.
 */
export function mesesFuturosComValor(estado: EstadoOutliers, linhaId: string, mi: number): number[] {
  const l = estado.linhas.find(x => x.id === linhaId);
  if (!l) return [];
  // as chaves vêm do próprio objeto: o valor sempre existe, não há caso "faltando"
  return Object.keys(l.valores)
    .map(Number)
    .filter(k => k > mi && l.valores[k] !== 0)
    .sort((a, b) => a - b);
}

/**
 * Mínimo de meses futuros para a linha contar como recorrente. Abaixo disso a
 * pergunta atrapalha mais do que ajuda: uma parcela que acaba no mês que vem não é
 * uma conta que subiu de vez.
 */
export const MIN_MESES_PROPAGACAO = 3;

export function podePropagar(estado: EstadoOutliers, linhaId: string, mi: number): boolean {
  return mesesFuturosComValor(estado, linhaId, mi).length >= MIN_MESES_PROPAGACAO;
}

// ---------- budgets iniciais e migração v3 ----------

/**
 * UMA REGRA DO VOCABULÁRIO DA PLANILHA v2: o budget que a linha do arquivo antigo herda
 * por etiqueta, descrição ou categoria, quando ele ainda não tinha budget nenhum.
 */
export interface RegraBudget {
  id: string;
  nome: string;
  /** teto fixo; ausente = teto pela média mensal prevista das linhas que casam */
  teto?: (e: EstadoOutliers) => number;
  /** desempate quando mais de uma regra casa com a linha: ganha a mais específica */
  peso: number;
  casa: (l: LinhaV2) => boolean;
}

/**
 * A LINHA COMO A PLANILHA v2 A GRAVAVA, com a etiqueta que o schema aposentou em
 * 08/08 (frente E). Só este vocabulário de migração ainda a lê, porque só ele
 * conhece arquivo daquela era; para linha de hoje o campo simplesmente não existe
 * e as regras casam por categoria e descrição.
 */
type LinhaV2 = Linha & { tag?: string };

/*
 * O VOCABULÁRIO É DE QUEM TEM O ARQUIVO, NÃO DO APP. A migração v2 para v3 nasceu para
 * converter UMA planilha, e as regras dela eram os nomes daquele plano. O sistema não
 * carrega vocabulário nenhum: arquivo v2 migra sem budget inferido, e quem precisa refazer
 * a conversão antiga (a régua golden, sobre a fixture congelada) passa as regras dela.
 * Estado que nasce vazio já é v3 e nem passa por aqui.
 */

/** Budget que a linha herda pelas regras, ou undefined se nenhuma casa. Ganha a de maior peso. */
export function budgetDaLinha(l: LinhaV2, regras: readonly RegraBudget[] = []): string | undefined {
  return [...regras].sort((a, b) => b.peso - a.peso).find(r => r.casa(l))?.id;
}

function tetoPelaMedia(estado: EstadoOutliers, budgetId: string, regras: readonly RegraBudget[]): number {
  const { totalMeses } = estado.config;
  let s = 0;
  for (const l of estado.linhas) {
    if (l.tipo !== "Saida" || budgetDaLinha(l, regras) !== budgetId) continue;
    for (let mi = 0; mi < totalMeses; mi++) s += l.valores[mi] ?? 0;
  }
  return Math.round(s / totalMeses);
}

/** Os budgets das regras, na ordem delas. Quem não tem teto declarado usa a média mensal prevista. */
export function budgetsIniciais(estado: EstadoOutliers, regras: readonly RegraBudget[] = []): Budget[] {
  return regras.map(r => ({
    id: r.id,
    nome: r.nome,
    teto: r.teto ? r.teto(estado) : tetoPelaMedia(estado, r.id, regras),
  }));
}

/** Estado salvo na v2: sem budgets e sem execuções. */
export type EstadoLegado =
  Omit<EstadoOutliers, "budgets" | "execucoes"> & Partial<Pick<EstadoOutliers, "budgets" | "execucoes">>;

export function ehV3(e: EstadoLegado): boolean {
  return Array.isArray(e.budgets) && !!e.execucoes;
}

/**
 * O PLANO QUE NASCE VAZIO (spec 31/07, item 6), e por que ele é uma factory e não um
 * objeto literal solto na tela do onboarding.
 *
 * `ehV3` pergunta duas coisas: `budgets` é array E `execucoes` existe. Um estado novo
 * montado à mão, sem esses dois campos, responde NÃO e cai na migração v2 para v3, que
 * é escrita para converter uma planilha antiga: o desconhecido que acabasse de instalar
 * o app passaria pelo tratamento de arquivo velho sem ter um. Aqui os
 * campos nascem VAZIOS e PRESENTES, então `ehV3` e `ehV4` (que pergunta por
 * `familiares`) já são verdadeiros e as duas migrações passam sem inventar nada.
 *
 * Nenhuma linha, nenhum familiar, nenhum budget: quem escolhe o que existe é quem
 * abriu o app pela primeira vez.
 */
export function estadoVazio(config: ConfigOutliers): EstadoOutliers {
  return {
    config: { ...config, versaoRecorrencias: 1 },
    linhas: [],
    cartoes: [],
    metas: [],
    aportes: [],
    budgets: [],
    familiares: [],
    avulsas: [],
    execucoes: {},
  };
}

/**
 * Migração v2 para v3: abre o mapa de execuções, cria os budgets das `regras` (nenhum,
 * sem elas) e grava o `budget` das linhas que as regras reconhecem. Idempotente: estado
 * que já é v3 volta como veio, na MESMA referência.
 *
 * A FAXINA DAS PROVISÕES SAIU DAQUI. A v3 antiga materializava duas linhas de "Gasto
 * livre", o spec de 30/07 as aposentou (budget não é linha: TODO budget reserva sozinho
 * no forecast) e esta migração as tirava do plano a cada load. O plano vivo já passou
 * por ela, e o id daquelas linhas era o nome de quem tinha a mesada.
 */
export function migrarParaV3(e: EstadoLegado, regras: readonly RegraBudget[] = []): EstadoOutliers {
  if (ehV3(e)) return e as EstadoOutliers;
  const base: EstadoOutliers = { ...e, budgets: e.budgets ?? [], execucoes: e.execucoes ?? {} };
  const budgets = base.budgets.length ? base.budgets : budgetsIniciais(base, regras);
  const linhas = base.linhas.map(l => {
    if (l.budget) return l;
    const b = budgetDaLinha(l, regras);
    return b ? { ...l, budget: b } : l;
  });
  return { ...base, budgets, linhas };
}

/** Ajuste novo, com id de crypto.randomUUID: nunca colide, nem no mesmo milissegundo. */
export function novoAjuste(a: Omit<Ajuste, "id">): Ajuste {
  return { ...a, id: "aj-" + crypto.randomUUID() };
}

// ---------- horizonte rolante ----------
//
// O plano deixa de ter fim fixo (spec 29/07): o app garante sempre `anos` anos de
// meses à frente de hoje, esticando `totalMeses` sozinho e materializando os meses
// novos pela NATUREZA de cada linha. A história é intocada: mesZero e os valores dos
// meses já existentes nunca mudam, e é isso que a suíte de equivalência prova com o
// estado real (resumoMes/saldoAte idênticos antes vs depois, mês a mês).

/** Anos garantidos à frente quando a config não diz outra coisa. */
export const ANOS_HORIZONTE = 5;

/** O default do spec: config sem `horizonte` é rolante LIGADO. */
export function horizonteRolante(config: ConfigOutliers): boolean {
  return config.horizonte?.rolante ?? true;
}

/**
 * A distância civil desde o mês zero não depende das colunas já existentes.
 * Plano expirado precisa recuperar também o intervalo até hoje (Q1/DEC-O-0005).
 * Se o plano ainda não começou, garantir o período a partir do mês zero.
 */
function indiceCivilDeHoje(estado: EstadoOutliers, hoje: Date = new Date()): number {
  const { ano, mes } = estado.config.mesZero;
  const off = (hoje.getFullYear() * 12 + hoje.getMonth()) - (ano * 12 + (mes - 1));
  return Math.max(off, 0);
}

/**
 * Meses novos de uma linha PARCELADA: o calendário segue até o fim do contrato e
 * PARA, nunca até o fim do horizonte.
 *
 * Com `parcelamento` declarado o fim é dos metadados: `gerarValoresParcelado`
 * recalcula o calendário no horizonte novo e só os índices que nasceram agora
 * entram (a Vans 10x do estado real termina em mar/27 e não ganha um mês).
 *
 * SEM metadados (heurística "Nx" da descrição), a decisão documentada: o modelo
 * canônico do app (`parcelaNoMes`) ancora a contagem no FIM, o último mês ativo
 * carrega a última parcela, então um parcelamento que termina DENTRO do horizonte
 * antigo já acabou e não estende nada. A única leitura possível de "truncado pelo
 * horizonte" é a linha ENCOSTADA no fim antigo (último mês ativo = último mês do
 * plano) com menos meses ativos que o N declarado: aí faltam `N - ativos` parcelas
 * e elas seguem no valor da última. Sem "Nx" nenhum não há contagem: nada a fazer.
 */
function estenderParcelado(l: Linha, antes: number, alvo: number): Linha {
  const meses = mesesAtivos(l);
  if (!meses.length) return l;
  const valorParcela = l.valores[meses[meses.length - 1]];
  const valores = { ...l.valores };
  if (l.parcelamento) {
    const calendario = gerarValoresParcelado(l.parcelamento, valorParcela, alvo);
    const novos = Object.keys(calendario).map(Number).filter(mi => mi >= antes);
    if (!novos.length) return l;
    for (const mi of novos) valores[mi] = calendario[mi];
    return { ...l, valores };
  }
  const total = parcelasDeclaradas(l.descricao);
  const restantes = total === undefined ? 0 : total - meses.length;
  if (meses[meses.length - 1] !== antes - 1 || restantes <= 0) return l;
  const fim = Math.min(antes + restantes, alvo);
  for (let mi = antes; mi < fim; mi++) valores[mi] = valorParcela;
  return { ...l, valores };
}

/**
 * Meses novos de uma linha comum, pela natureza (`naturezaDaLinha`): RECORRENTE
 * copia o último valor não-vazio para todos os meses novos; PARCELADO segue o
 * contrato e para; PONTUAL não anda. Entrada com `espelhoDe` não tem regra própria:
 * segue a natureza normal, como qualquer linha.
 *
 * Q2: término explícito limita a projeção. Q3 migra o legado ANTES desta função;
 * uma lacuna em série já migrada não é um novo pedido de encerramento.
 */
function estenderLinha(l: Linha, antes: number, alvo: number): Linha {
  const nat = naturezaDaLinha(l);
  if (nat === "parcelado") return estenderParcelado(l, antes, alvo);
  if (nat === "pontual") return l;
  const fim = Math.min(alvo, l.encerradaEm === undefined ? alvo : l.encerradaEm + 1);
  if (fim <= antes) return l;
  const meses = mesesAtivos(l);
  if (!meses.length) return l;
  const valores = { ...l.valores };
  const ultimo = l.valores[meses[meses.length - 1]];
  for (let mi = antes; mi < fim; mi++) valores[mi] = ultimo;
  return { ...l, valores };
}

/**
 * HORIZONTE ROLANTE: devolve o estado com `totalMeses` garantindo `anos` anos (60
 * meses no default) à frente de hoje, com os meses novos materializados pela
 * natureza de cada linha. IDEMPOTENTE E BARATA: quando não há o que esticar (config
 * já alcança o alvo, ou rolante desligado) devolve o MESMO estado, na mesma
 * referência, e os caches por WeakMap (`resumoMes`) seguem quentes.
 *
 * Nenhum caso especial de mesada aqui desde o spec de 30/07: as provisões saíram do
 * plano e o envelope não precisa de mês materializado nenhum, porque a RESERVA do
 * budget é calculada no `resumoMes` de cada mês, inclusive nos que acabaram de nascer.
 */
export function extenderHorizonte(estado: EstadoOutliers, hoje?: Date): EstadoOutliers {
  if (!horizonteRolante(estado.config)) return estado;
  return expandirHorizonteAteHoje(estado, hoje);
}

/** Expansão pedida pelo usuário também serve ao horizonte fixo, sem ligá-lo. */
export function expandirHorizonteAteHoje(estado: EstadoOutliers, hoje?: Date): EstadoOutliers {
  const alvo = indiceCivilDeHoje(estado, hoje) + 12 * (estado.config.horizonte?.anos ?? ANOS_HORIZONTE);
  const antes = estado.config.totalMeses;
  if (antes >= alvo) return estado;

  const linhas = estado.linhas.map(l => estenderLinha(l, antes, alvo));
  return { ...estado, config: { ...estado.config, totalMeses: alvo }, linhas };
}
