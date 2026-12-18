// MOTOR DA EXECUÇÃO (spec 29/07, revisto em 30/07): o lançamento que JÁ ACONTECEU.
//
// Ele nasce tickado quando a data já chegou (em cartão sempre, quem paga é a
// fatura) e nunca vira item de checklist. O que ele faz é:
//
// 1. ABSORÇÃO: com budget e verba do ciclo ainda disponível, consome essa verba.
// 2. TRANSBORDO: mede o excesso sobre o budget do ciclo. O forecast calcula dinheiro
//    separadamente: soma a avulsa inteira no mês-alvo e desconta o compromisso da
//    reserva mensal. Ciclo de compra e mês de pagamento podem ser diferentes.
// 3. FATURA: a fatura prevista do cartão passa a incluir a execução do ciclo
//    (`totalAvulsasCartaoNoMes`, somado em `faturaPrevista` de fechamento.ts).
//
// UM LANÇAMENTO SÓ (spec 30/07): a "promoção a plano" morreu. Na tela existe um
// conceito só, o LANÇAMENTO, e quem escolhe a forma interna é a DATA
// (`formaDoLancamento`); `gravarLancamento` grava na forma escolhida e converte de
// uma para a outra em silêncio, sem duplicar efeito no mês corrente.
//
// A curva diária segue lendo só o plano: a execução muda o agregado do mês, não o
// desenho dia a dia. Também aqui: `percentualComprometido`, o conserto do "113%".

import {
  Avulsa, Budget, EstadoOutliers, Linha, NaturezaLinha, TipoLinha, CONTA_CORRENTE,
} from "@/types/outliers";
import { cicloParaGastoEmCartao, mesAlvoParaGastoEmCartao, reservaBudgetNoCiclo } from "@/lib/ciclo";
// ciclo consciente, como a volta outliers -> fechamento: `mesDeCaixa` é `export
// function`, hoisted e chamada em tempo de execução; nenhum topo de módulo avalia nada
import { mesDeCaixa } from "@/lib/fechamento";

// ---------- identidade e datas ----------

/** Id novo com prefixo: crypto.randomUUID nunca colide, nem no mesmo milissegundo. */
export function novoId(prefixo: string): string {
  return prefixo + "-" + crypto.randomUUID();
}

/**
 * Hoje em yyyy-mm-dd pelo relógio LOCAL, nunca por toISOString: o ISO é UTC e o
 * Brasil vive em UTC-3. Na auditoria de 01/08 o dono pegou o app virando o dia às
 * 21h: às 22h locais já era madrugada de 02/08 em UTC, e QuickAdd, Nova linha e
 * aportes defaultavam AMANHÃ com a copy "já aconteceu". A regra da casa ficou
 * assim: dia-calendário nasce sempre do relógio local; toISOString completo fica
 * reservado para carimbo de instante (fechadoEm, em), que é outro papel.
 */
export function hojeISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A lista de avulsas do estado; estado gravado antes do campo existir devolve vazia. */
export function avulsasDo(estado: EstadoOutliers): Avulsa[] {
  return estado.avulsas ?? [];
}

export function novaAvulsa(dados: Omit<Avulsa, "id">): Avulsa {
  return { ...dados, id: novoId("av") };
}

/** Índice de mês de uma data ISO, preso ao horizonte do plano. */
export function mesDaData(estado: EstadoOutliers, iso: string): number {
  const absoluto = Number(iso.slice(0, 4)) * 12 + (Number(iso.slice(5, 7)) - 1);
  const { mesZero, totalMeses } = estado.config;
  const mi = absoluto - (mesZero.ano * 12 + (mesZero.mes - 1));
  return Math.min(Math.max(mi, 0), totalMeses - 1);
}

/**
 * Mês em que o dinheiro da avulsa bate: conta corrente no MÊS DE CAIXA da data (o do
 * calendário, rolando para o primeiro mês aberto quando o dela já foi selado, decisão
 * de 24/08); cartão no mês do VENCIMENTO da fatura que contém a compra
 * (pós-fechamento cai na fatura seguinte, e vencimento que vira o mês empurra mais
 * um: num cartão que fecha 25 e vence 01, a compra de 28/07 é paga em 01/09).
 */
export function mesAlvoDaAvulsa(estado: EstadoOutliers, a: Avulsa): number {
  if (a.onde === CONTA_CORRENTE) return mesDeCaixa(estado, a.data);
  return mesAlvoParaGastoEmCartao(estado, a.onde, a.data);
}

/**
 * Avulsa nasce tickada: em cartão sempre (quem paga é a fatura); na conta corrente
 * quando a data já chegou. Em nenhum caso ela vira item de checklist.
 */
export function avulsaTickada(a: Avulsa, hoje: string = hojeISO()): boolean {
  return a.onde !== CONTA_CORRENTE || a.data <= hoje;
}

/**
 * O ciclo do budget a que a avulsa pertence. Budget que segue cartão usa SÓ o
 * fechamento (comprou no dia do fechamento ou depois, é do ciclo seguinte);
 * calendário usa o mês da própria data. Aqui o vencimento não manda: consumo e
 * dinheiro vivem em calendários diferentes, e a compra de 28/07 nesse mesmo cartão
 * consome o ciclo de agosto mesmo com a fatura sendo paga em setembro.
 */
export function cicloDaAvulsa(estado: EstadoOutliers, budget: Budget, a: Avulsa): number {
  const c = budget.ciclo;
  if (c && c.tipo === "cartao") return cicloParaGastoEmCartao(estado, c.cartao, a.data);
  return mesDaData(estado, a.data);
}

// ---------- absorção por provisão e transbordo ----------

export interface DistribuicaoAvulsa {
  avulsa: Avulsa;
  /** mês em que o dinheiro bate (fatura do cartão ou conta no próprio mês) */
  mesAlvo: number;
  /** parte coberta pela verba disponível do ciclo; reserva mensal tem outro calendário */
  absorvida: number;
  /** excesso sobre a verba do ciclo; créditos preservam seu sinal financeiro */
  transbordo: number;
}

const cacheDistribuicao = new WeakMap<EstadoOutliers, DistribuicaoAvulsa[]>();

/**
 * Reparte cada avulsa entre reserva e transbordo, em ordem cronológica (empate
 * mantém a ordem de registro: sort estável). O bolso de cada ciclo é a RESERVA
 * daquele budget (`reservaBudgetNoCiclo`: teto menos o consumo do PLANO no ciclo, que
 * não conta avulsas, então não há dupla contagem) e vai sendo abatida avulsa a avulsa.
 * Valor não positivo (estorno) nunca consome reserva: vai inteiro ao transbordo.
 *
 * MAT-004-A: este bolso lê a janela do ciclo. O forecast soma a avulsa inteira e
 * desconta o comprometimento na reserva do mês de pagamento, calculada à parte.
 */
export function distribuirAvulsas(estado: EstadoOutliers): DistribuicaoAvulsa[] {
  const memo = cacheDistribuicao.get(estado);
  if (memo) return memo;
  const ordenadas = [...avulsasDo(estado)].sort((a, b) => a.data.localeCompare(b.data));
  const saldos = new Map<string, number>();
  const out: DistribuicaoAvulsa[] = [];
  for (const a of ordenadas) {
    const mesAlvo = mesAlvoDaAvulsa(estado, a);
    const budget = a.budgetId ? estado.budgets.find(b => b.id === a.budgetId) : undefined;
    if (!budget || a.valor <= 0) {
      out.push({ avulsa: a, mesAlvo, absorvida: 0, transbordo: a.valor });
      continue;
    }
    const ciclo = cicloDaAvulsa(estado, budget, a);
    const chave = budget.id + ":" + ciclo;
    let saldo = saldos.get(chave);
    if (saldo === undefined) saldo = reservaBudgetNoCiclo(estado, budget, ciclo);
    const absorvida = Math.min(a.valor, saldo);
    saldos.set(chave, saldo - absorvida);
    out.push({ avulsa: a, mesAlvo, absorvida, transbordo: a.valor - absorvida });
  }
  cacheDistribuicao.set(estado, out);
  return out;
}

/** Soma do transbordo das avulsas cujo mês-alvo é `mi`, preservando créditos assinados. */
export function transbordoAvulsasNoMes(estado: EstadoOutliers, mi: number): number {
  let s = 0;
  for (const d of distribuirAvulsas(estado)) if (d.mesAlvo === mi) s += d.transbordo;
  return s;
}

/**
 * As avulsas do cartão que caem na fatura de `mi`, em ordem cronológica: a listinha
 * da conciliação, para bater com o extrato do banco linha a linha.
 */
export function avulsasCartaoNoMes(estado: EstadoOutliers, mi: number, cartao: string): Avulsa[] {
  return avulsasDo(estado)
    .filter(a => a.onde === cartao && a.onde !== CONTA_CORRENTE && mesAlvoDaAvulsa(estado, a) === mi)
    .sort((a, b) => a.data.localeCompare(b.data));
}

/** Total das avulsas do cartão que caem na fatura de `mi` (absorvidas e transbordadas). */
export function totalAvulsasCartaoNoMes(estado: EstadoOutliers, mi: number, cartao: string): number {
  let s = 0;
  for (const a of avulsasCartaoNoMes(estado, mi, cartao)) s += a.valor;
  return s;
}

/**
 * Soma das avulsas do budget MARCADAS para o mês `mi`: as que o DINHEIRO bate ali,
 * pelo mesmo `mesAlvoDaAvulsa` de sempre (conta corrente no mês da própria data,
 * cartão no vencimento da fatura que contém a compra). É o "marcado" que a reserva
 * do mês desconta em `reservaBudgetNoMes` (ciclo.ts), o SUMIF por coluna da planilha
 * aposentada: reservar o teto inteiro POR CIMA da avulsa que a fatura do mês já
 * cobra foi a dupla contagem provada em 08/08 com o arquivo do dono (uma avulsa no
 * cartão: a sobra do mês seguinte caiu exatamente o valor dela, com a barra do budget
 * contando o mesmo dinheiro de novo). Q4/Q5 (10/09):
 * estorno não reduz este comprometimento, senão a reserva capturaria novamente o
 * dinheiro devolvido. As somas financeiras do cartão/caixa continuam assinadas.
 */
export function totalAvulsasBudgetNoMesAlvo(
  estado: EstadoOutliers, budget: Budget, mi: number,
): number {
  let s = 0;
  for (const a of avulsasDo(estado)) {
    if (a.budgetId === budget.id && mesAlvoDaAvulsa(estado, a) === mi) s += Math.max(a.valor, 0);
  }
  return s;
}

/**
 * Soma das avulsas do budget cujo ciclo é `mi`. É o pedaço que o consumo do ciclo
 * ganha além do plano: avulsa não é linha nem ajuste, então não há dupla contagem
 * com o que o consumo do PLANO no ciclo já conta.
 */
export function totalAvulsasBudgetNoCiclo(estado: EstadoOutliers, budget: Budget, mi: number): number {
  let s = 0;
  for (const a of avulsasDo(estado)) {
    if (a.budgetId === budget.id && cicloDaAvulsa(estado, budget, a) === mi) s += Math.max(a.valor, 0);
  }
  return s;
}

/**
 * Como `totalAvulsasBudgetNoCiclo`, mas só o que JÁ ACONTECEU: avulsa com data até
 * hoje, em qualquer lugar. É a fatia de avulsas do "marcado até hoje" da barra
 * (08/08, pedido do dono): avulsa datada para a semana que vem é intenção, não gasto.
 */
export function totalAvulsasBudgetNoCicloAteHoje(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: string = hojeISO(),
): number {
  let s = 0;
  for (const a of avulsasDo(estado)) {
    if (a.budgetId !== budget.id || a.data > hoje) continue;
    if (cicloDaAvulsa(estado, budget, a) === mi) s += Math.max(a.valor, 0);
  }
  return s;
}

/**
 * Como `totalAvulsasBudgetNoCiclo`, mas só as avulsas TICKADAS: cartão sempre (quem
 * paga é a fatura), conta corrente quando a data já chegou. É a fatia de avulsas do
 * consumo REALIZADO do ciclo (`consumoBudgetCicloRealizado` em ciclo.ts).
 */
export function totalAvulsasBudgetRealizadasNoCiclo(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: string = hojeISO(),
): number {
  let s = 0;
  for (const a of avulsasDo(estado)) {
    if (a.budgetId !== budget.id || !avulsaTickada(a, hoje)) continue;
    if (cicloDaAvulsa(estado, budget, a) === mi) s += Math.max(a.valor, 0);
  }
  return s;
}

/**
 * Saídas avulsas já realizadas na CONTA CORRENTE do mês `mi`: dinheiro que saiu
 * por débito/Pix sem passar pelo checklist. Cartão fica de fora: quem realiza é o
 * tick da fatura, cujo previsto já inclui as avulsas.
 */
export function saidasAvulsasRealizadas(
  estado: EstadoOutliers, mi: number, hoje: string = hojeISO(),
): number {
  let s = 0;
  for (const a of avulsasDo(estado)) {
    if (a.onde !== CONTA_CORRENTE || !avulsaTickada(a, hoje)) continue;
    // pelo MÊS DE CAIXA (24/08): gasto datado num mês já selado consome o mês aberto
    if (mesDeCaixa(estado, a.data) === mi) s += a.valor;
  }
  return s;
}

// ---------- a DATA decide a forma do lançamento ----------

/**
 * As duas formas internas de um lançamento. Na TELA existe um conceito só, o
 * LANÇAMENTO: quem lê estes nomes é o motor, nunca o dono.
 */
export type FormaLancamento = "plano" | "execucao";

/** O que a tela sabe do lançamento na hora de escolher a forma dele. */
export interface PistaDaForma {
  /** ISO yyyy-mm-dd da ocorrência; vazia quando não há data informada */
  data: string;
  natureza: NaturezaLinha;
  tipo: TipoLinha;
  /** o valor vale só no mês da data ou em todos os meses do horizonte */
  aplicacao: "mes" | "sempre";
  /** alguém da família devolve este valor ("Alguém devolve?" preenchido) */
  familiar?: boolean;
}

/**
 * A DATA DECIDE (decisão do dono, 30/07). Data de HOJE OU PASSADA é fato consumado:
 * o lançamento vira EXECUÇÃO, consome budget com a absorção de sempre e não vira item
 * de checklist. Data FUTURA é compromisso: vira linha do PLANO no mês da data e
 * aparece no checklist para tickar quando o dinheiro sair.
 *
 * Três coisas nunca são fato isolado e caem sempre no plano: natureza recorrente ou
 * parcelada (o que se repete é plano por definição), valor aplicado em todos os meses,
 * e ENTRADA, que a execução não sabe representar (ela é sempre gasto). Sem data não há
 * fato nenhum: linha antiga do dono, gravada antes deste campo existir, segue plano e
 * continua exatamente como está.
 *
 * O GASTO QUE ALGUÉM DEVOLVE também fica no plano (B2 da auditoria de 26/11). A execução
 * não sabe de quem é a dívida, e a tela Família só lê linhas: um gasto de familiar lançado
 * com data passada perdia o familiar em silêncio, e o dono passou a montar o recebível à mão
 * com uma Entrada em Outras Entradas. Na conta corrente o fato consumado continua fato:
 * a linha nasce tickada na data (`pagoEm` da gravação).
 */
export function formaDoLancamento(p: PistaDaForma, hoje: string = hojeISO()): FormaLancamento {
  if (p.familiar) return "plano";
  if (p.tipo === "Entrada") return "plano";
  if (p.natureza !== "pontual") return "plano";
  if (p.aplicacao === "sempre") return "plano";
  if (p.data === "") return "plano";
  return p.data > hoje ? "plano" : "execucao";
}

/**
 * O lançamento pronto para gravar, já na forma que a data pediu. `substitui` é o id
 * do registro da OUTRA forma que deixa de existir: é a conversão silenciosa (a
 * "promoção" que perdeu o nome), e ela vale nos dois sentidos.
 */
export type GravacaoLancamento =
  | {
    forma: "plano"; linha: Linha; substitui?: string;
    /**
     * A linha já foi paga nesta data: nasce tickada nos meses em que tem valor. É o fato
     * consumado que ficou no plano porque alguém devolve (B2); tique que já existe não
     * é tocado, porque pode carregar o valor real confirmado pelo dono.
     */
    pagoEm?: string;
  }
  | {
    forma: "execucao"; avulsa: Avulsa; substitui?: string;
    /**
     * O MÊS DA OCORRÊNCIA que a execução substitui (B1 da auditoria de 26/11). Linha
     * recorrente ou parcelada editada num mês e trocada para Pontual com data passada
     * sumia do plano INTEIRA, passado e futuro, enquanto a tela dizia "Impacta só" aquele
     * mês: foi assim que uma assinatura mensal desapareceu do plano. Com o mês, a
     * linha perde só aquela ocorrência; ausente, vale o caso de sempre (a pontual, que
     * só tinha um mês, sai inteira).
     */
    mes?: number;
  };

/**
 * Grava o lançamento: cria quando o id é novo, atualiza quando já existe, e apaga o
 * registro da forma anterior quando a natureza ou a data mudaram de lado. Nunca sobra
 * o mesmo dinheiro nas duas listas, então não há dupla contagem em mês nenhum.
 */
export function gravarLancamento(estado: EstadoOutliers, g: GravacaoLancamento): EstadoOutliers {
  const avulsas = avulsasDo(estado);
  if (g.forma === "plano") {
    const alvo = g.linha;
    let execucoes = estado.execucoes;
    if (g.pagoEm !== undefined) {
      for (const [mi, v] of Object.entries(alvo.valores)) {
        const ex = execucoes[Number(mi)] ?? { ticks: {}, ajustes: [] };
        if (!(v > 0) || ex.ticks[alvo.id]) continue;
        execucoes = { ...execucoes, [mi]: { ...ex, ticks: { ...ex.ticks, [alvo.id]: { pagoEm: g.pagoEm } } } };
      }
    }
    return {
      ...estado,
      execucoes,
      linhas: estado.linhas.some(l => l.id === alvo.id)
        ? estado.linhas.map(l => (l.id === alvo.id ? alvo : l))
        : [...estado.linhas, alvo],
      avulsas: g.substitui === undefined ? avulsas : avulsas.filter(a => a.id !== g.substitui),
    };
  }
  const alvo = g.avulsa;
  const { substitui, mes } = g;
  return {
    ...estado,
    linhas: substitui === undefined
      ? estado.linhas
      : estado.linhas.flatMap(l => {
        if (l.id !== substitui) return [l];
        if (mes === undefined) return [];
        const resto: Linha = { ...l, valores: { ...l.valores, [mes]: 0 } };
        return Object.values(resto.valores).some(v => v) ? [resto] : [];
      }),
    avulsas: avulsas.some(a => a.id === alvo.id)
      ? avulsas.map(a => (a.id === alvo.id ? alvo : a))
      : [...avulsas, alvo],
  };
}

// ---------- percentual comprometido ----------

export interface PercentualLimitado {
  /** 0 a 100, nunca acima */
  pct: number;
  /** o que passa do total, em reais: a UI explica em campo separado */
  excedente: number;
}

/**
 * Percentual de comprometimento limitado a 100. Nunca mais um "113% comprometido":
 * a barra para no teto e o excedente sai num campo próprio.
 */
export function percentualComprometido(parte: number, total: number): PercentualLimitado {
  if (total <= 0) return { pct: 0, excedente: Math.max(parte, 0) };
  return {
    pct: Math.max(0, Math.min(parte / total, 1)) * 100,
    excedente: Math.max(parte - total, 0),
  };
}
