// Módulo FAMÍLIA: contas a receber por familiar e os Pix que quitam o mês.
//
// Modelo do spec v2. Nada de linha espelho manual: um gasto marcado com `familiar`
// (cartão ou conta) vira automaticamente um item "a receber" daquela pessoa no mês.
// Itens DIRETOS (a Venda de PC, por exemplo) são linhas de Entrada com `familiar` e
// sem par de saída: entram na conta do familiar sem gasto espelhado.
//
// ANTI-DUPLICAÇÃO (decisão da V2-F1): as devoluções que o dono cadastrava à mão
// continuam no plano, intocadas, mas a migração v4 as marca com `espelhoDe`. Assim o
// forecast não muda um centavo e, ao mesmo tempo, elas não viram item novo a receber.
// Quem entra no caixa REAL é o recebimento (lib/fechamento.ts), nunca as duas coisas:
// toda linha de Entrada com `familiar` sai do checklist do mês.

import { EstadoOutliers, Linha, Recebimento } from "@/types/outliers";
import {
  aReceberDoMes, ehDevolucao, familiarDaLinha, familiaresDo, idFamiliar,
  parcelaNoMes, recebimentosDoMes, resumoMes,
} from "@/lib/outliers";
import type { ContaFamiliar, ItemAReceber, OrigemAReceber } from "@/lib/outliers";

// O NÚCLEO DA FAMÍLIA MORA NO MOTOR, e este arquivo é o endereço público dele. A
// identidade (`familiarDaLinha`) desceu no spec de 31/07; o a-receber e os Pix
// (`aReceberDoMes`, `recebimentosDoMes`) desceram na frente B de 08/08, quando o
// `resumoMes` passou a computar os repasses pelo modelo da Família, e `outliers`
// importar `familia` fecharia um ciclo apertado (familia já chama `resumoMes` no
// `plGrupoDoMes`). Os nomes seguem publicados AQUI, o endereço que o app inteiro
// conhece: nenhum import de tela, lib ou teste precisou mudar de lado.
export { aReceberDoMes, familiaresDo, idFamiliar, familiarDaLinha, recebimentosDoMes };
export type { ContaFamiliar, ItemAReceber, OrigemAReceber };

/** O grupo Família como P&L de um mês: o que sai, o que volta e o líquido do grupo. */
export interface PLGrupoMes {
  /** saídas de Repasses Família: o que sai no nome do plano */
  sai: number;
  /** o que volta no mês: recebido de quem mandou Pix, esperado de quem ainda não */
  volta: number;
  /** a fatia ESPERADA de ganho DIRETO (Entrada com familiar fora de Repasses) */
  direto: number;
  /** volta menos sai: positivo é ganho do grupo */
  liquido: number;
}

/**
 * AS LINHAS QUE COMPÕEM O ESPERADO DO MÊS, e a razão de existirem como lista: a coluna
 * "O que volta" da tela Família mostra item por item o que o plano promete. Num mês sem
 * Pix a soma delas é exatamente o `volta` do `plGrupoDoMes`; com Pix no mês, o `volta`
 * do familiar que pagou passa a valer o RECEBIDO (frente B, 08/08) e esta lista segue
 * sendo o plano, porque é ela que diz o que estava combinado.
 *
 * A conta é o TOTAL A RECEBER do mês, pelo mesmo `aReceberDoMes` do Relatório de
 * Cobrança, e desde o P0-3 (01/08) a anti-duplicação por familiar mora LÁ: devolução
 * com `espelhoDe` não é item, e a manual só entra quando o familiar não tem espelho no
 * mês. Era esta função que aplicava a regra sozinha, e as duas leituras discordavam
 * (o relatório cobrava 1.000 de um acerto de 500). Agora os itens já chegam certos, e
 * o que resta aqui é o caso 3 da anti-duplicação: a devolução ÓRFÃ, que a migração não
 * soube de quem era, entra só num mês sem espelho nenhum, em que ela é a única notícia
 * do que volta.
 */
export function linhasQueVoltamNoMes(estado: EstadoOutliers, mi: number): Linha[] {
  const porId = new Map(estado.linhas.map(l => [l.id, l]));
  const out: Linha[] = [];
  let espelhosNoMes = 0;
  for (const conta of aReceberDoMes(estado, mi)) {
    const linhas = conta.itens
      .map(i => porId.get(i.linhaId))
      .filter((l): l is Linha => l !== undefined);
    espelhosNoMes += linhas.filter(l => l.tipo === "Saida").length;
    out.push(...linhas);
  }
  if (espelhosNoMes) return out;
  for (const l of estado.linhas) {
    if (!ehDevolucao(estado, l) || l.espelhoDe || familiarDaLinha(estado, l)) continue;
    if (l.valores[mi]) out.push(l);
  }
  return out;
}

/**
 * P&L do grupo no mês `mi`, no MODELO DO DONO (spec 31/07): "conceito de repasse
 * família é os cartões que vou receber; no repasse família vai ter o ganho de 270".
 *
 * DESDE A FRENTE B (08/08) o `volta` é o `repEntra` do `resumoMes`, isto é, a MESMA
 * fonte da linha "Repasses família (caixa)" do Fluxo: este líquido e o da tabela são
 * um número só por construção. Em 08/08 as duas lentes discordavam no app do dono
 * (agosto: -1.003,26 na tabela, +277,50 aqui), porque a tabela lia o caixa e esta aba
 * lia o a-receber; agora o motor computa o volta pelo modelo da Família, com o
 * realizado mandando por familiar (`repassesQueVoltamNoMes`, lib/outliers.ts).
 *
 * `direto` segue sendo a fatia ESPERADA de ganho direto, lida da lista da tela: é a
 * decomposição do plano, não do caixa. `sai` continua sendo só a saída de Repasses.
 */
export function plGrupoDoMes(estado: EstadoOutliers, mi: number): PLGrupoMes {
  const r = resumoMes(estado, mi);
  let direto = 0;
  // toda linha da lista tem valor no mês por construção: não há `?? 0` a defender aqui
  for (const l of linhasQueVoltamNoMes(estado, mi)) {
    if (l.tipo === "Entrada" && !ehDevolucao(estado, l)) direto += l.valores[mi];
  }
  return { sai: r.repSai, volta: r.repEntra, direto, liquido: r.repEntra - r.repSai };
}

export function recebimentosDoFamiliar(
  estado: EstadoOutliers, mi: number, familiarId: string,
): Recebimento[] {
  return recebimentosDoMes(estado, mi)[familiarId] ?? [];
}

export function totalRecebidoDoFamiliar(
  estado: EstadoOutliers, mi: number, familiarId: string,
): number {
  return recebimentosDoFamiliar(estado, mi, familiarId).reduce((s, r) => s + r.valor, 0);
}

/** Tudo que os familiares devolveram no mês: é o que a lib de fechamento joga no caixa. */
export function totalRecebidoNoMes(estado: EstadoOutliers, mi: number): number {
  let s = 0;
  for (const lista of Object.values(recebimentosDoMes(estado, mi))) {
    for (const r of lista) s += r.valor;
  }
  return s;
}

export function devidoDoFamiliar(estado: EstadoOutliers, mi: number, familiarId: string): number {
  return aReceberDoMes(estado, mi).find(c => c.familiar.id === familiarId)?.totalDevido ?? 0;
}

/**
 * Quanto ainda falta o familiar transferir no mês. Arredondado ao centavo pelo mesmo
 * motivo da `diferenca` do fechamento: somar valores em ponto flutuante deixa resíduo,
 * e resíduo faz uma conta quitada parecer em aberto.
 */
export function saldoAbertoFamiliar(estado: EstadoOutliers, mi: number, familiarId: string): number {
  const v = devidoDoFamiliar(estado, mi, familiarId) - totalRecebidoDoFamiliar(estado, mi, familiarId);
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}

// ---------------------------------------------------------------- a dívida inteira
//
// TUDO ACIMA OLHA UM MÊS SÓ, e foi assim até 14/08. O dono pediu o resto da história:
// "contas a receber da família precisa ser mais inteligente do total que precisa ser pago,
// do andamento dos pagamentos, e dos valores que precisam ser pagos mensalmente".
//
// A diferença entre as duas leituras é a diferença entre "quanto ele me manda esta semana"
// e "quanto ele ainda me deve". Emprestar uma compra parcelada e acompanhar isso mês a mês,
// sem nunca ver o total nem o quanto já andou, é olhar a dívida por um buraco de fechadura.

/** Um gasto que o familiar deve, com a história dele no plano inteiro. */
export interface ItemDaDivida {
  linhaId: string;
  descricao: string;
  /** o cartão ou a conta de onde o dinheiro sai */
  onde: string;
  /** o que esse gasto custa do começo ao fim (parcela x parcelas, quando há parcelamento) */
  total: number;
  /** o que ele cobra no mês olhado; zero quando a última parcela já passou */
  mensal: number;
  /** em qual parcela ele está no mês olhado, quando o mês cai dentro do intervalo */
  parcela?: { atual: number; total: number };
}

/* O MINI CARNÊ DE PARCELAS FOI EMBORA (decisão dele, 27/08), e com ele saíram a
   `parcelasDoItem`, a `ParcelaDaDivida` e os campos que só existiam para alimentá-las
   (`valorParcela`, `parcelas`, `mesDaPrimeira`).

   A CAUSA NÃO FOI ESTÉTICA, foi de dinheiro. O card chamava `parcelasDoItem(item, pago)`
   com o `pago` do FAMILIAR INTEIRO para CADA gasto, e a regra acumulada («a parcela k está
   paga quando o recebido cobre as k primeiras») então pintava de verde os carnês de todos
   os gastos ao mesmo tempo. No plano real do dono, o que um familiar tinha mandado
   aparecia como mais que o dobro em parcelas quitadas: o mesmo dinheiro contado várias vezes.

   A REGRA EM SI NÃO ERA CONSERTÁVEL SEM INVENTAR DADO, e é por isso que ela saiu inteira
   em vez de ganhar um `pago` por item: um Pix é um VALOR, nunca "a parcela 3 daquela compra".
   Ratear o dinheiro entre os gastos exigiria uma ordem de quitação que ninguém declarou, e
   qualquer ordem escolhida aqui seria o app decidindo, por conta própria, qual dívida o
   familiar quis pagar. A badge «parcela/total» no cabeçalho do gasto responde de que fatura se
   trata, que era para o que a tabela servia. */

/**
 * A conta de um familiar no plano inteiro, e não no mês.
 *
 * DE TUDO ISTO, SÓ `itens` CHEGA A ALGUMA TELA HOJE (27/08). O card da Família usa a lista
 * para dar a cada gasto a parcela declarada e o tamanho total dele; os agregados saíram
 * quando a tira "No plano inteiro" foi descontinuada. Eles ficam porque a aritmética está
 * certa e o cálculo já acontece, mas quem for desenhá-los de novo precisa saber de uma
 * ASSIMETRIA que a tela antiga escondia:
 *
 * `total` SÓ CONTA SAÍDA e `pago` CONTA TODO PIX. Uma Entrada vinculada ao familiar (uma
 * venda parcelada a ele, que o app cobra todo mês no `aReceberDoMes`) fica de fora do total, e
 * mesmo assim o Pix que o familiar manda para quitá-la entra no `pago` e derruba o `falta`.
 * O numerador conta um dinheiro que o denominador nunca contou. Consertar isso é decisão de
 * ESCOPO, não de código: se venda parcelada para o familiar é dívida dele, o filtro de
 * `dividaDoFamiliar` deve olhar a origem "direto" que o motor já classifica, e não
 * `l.tipo`, porque inverter o tipo cru faria devolução planejada virar dívida nova e
 * duplicar o espelho.
 */
export interface DividaFamiliar {
  /** todas as saídas vinculadas a ele, no horizonte inteiro; nenhuma tela mostra */
  total: number;
  /** todos os Pix dele, de todos os meses; nenhuma tela mostra */
  pago: number;
  /** o que ainda falta entrar; nunca negativo; nenhuma tela mostra */
  falta: number;
  /** de 0 a 1, para uma barra de andamento; nenhuma tela mostra */
  andamento: number;
  /** os gastos que compõem o total, na ordem em que aparecem no plano */
  itens: ItemDaDivida[];
}

/** centavo redondo: somar ponto flutuante deixa resíduo, e resíduo vira centavo teimoso */
function aoCentavo(v: number): number {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}

/**
 * O TOTAL ESTIMADO de um gasto: o que ele vai custar do começo ao fim.
 *
 * COM PARCELAMENTO DECLARADO, é a PARCELA VEZES O NÚMERO DE PARCELAS, e não a soma dos
 * meses gravados. A diferença sai calada e é enorme: uma compra em 48x num plano de 24 meses
 * tem só 24 parcelas em `valores`, porque o horizonte acaba antes da dívida. Somar os meses
 * respondia metade do que o familiar deve, com a mesma cara de verdade que o número certo
 * teria. Foi assim que ele pediu, com a conta escrita: "pegar o valor da parcela e ver em
 * quantas vezes foi parcelado e somar o total".
 *
 * SEM ELE, é a soma dos meses gravados, porque não há o que estimar: uma recorrente não tem
 * número de parcelas, e inventar um seria chutar dívida.
 *
 * A parcela usada é a PRIMEIRA com valor, e não a do mês olhado: o mês olhado pode estar
 * fora do intervalo do gasto (o seguro que já terminou), e aí o total viraria zero.
 */
function totalEstimado(l: Linha): number {
  const meses = mesesComValor(l);
  if (!meses.length) return 0;
  const p = l.parcelamento;
  const valores = meses.map(k => l.valores[k]);
  return p && p.total > 0 ? valores[0] * p.total : valores.reduce((s, v) => s + v, 0);
}

/**
 * Os meses em que o gasto cobra alguma coisa, em ordem.
 *
 * O `filter` pelo VALOR, e não `!== 0`: o mesmo teste descarta o mês zerado e o mês que um
 * arquivo antigo gravou sem valor nenhum, sem precisar de uma defesa que nunca roda.
 */
function mesesComValor(l: Linha): number[] {
  return Object.entries(l.valores)
    .filter(([, v]) => v)
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);
}

/**
 * Em que ponto da dívida aquele gasto está no mês `mi`: «2 de 4».
 *
 * O PARCELAMENTO DECLARADO MANDA, quando existe, e `parcelaNoMes` é quem sabe lê-lo: ela
 * aguenta a compra que começou ANTES do horizonte ("estou na 13ª de 48, referência ago/26")
 * e devolve a posição verdadeira, que a contagem de meses do plano não teria como saber.
 *
 * SEM ELE, A CONTAGEM É DOS MESES EM QUE O GASTO COBRA, e aqui está a diferença que fez
 * esta função existir em vez de um `parcelaNoMes` direto: aquela função só responde quando
 * a linha é PARCELADA por natureza, e natureza é classificação de lançamento. Na Família a
 * pergunta é outra e vale para todo item com prazo: um curso em seis meses tem um
 * "3 de 6" tão útil quanto uma compra em 48x, e recusá-lo porque ninguém marcou a natureza
 * seria esconder o andamento por causa de um campo que o dono não precisou preencher.
 *
 * Mês fora do intervalo não tem posição: o item terminou, e quem conta isso é o `mensal`
 * zero. Inventar "4 de 4" para um mês em que nada é cobrado faria a lista parecer viva.
 */
function posicaoNaDivida(l: Linha, mi: number): { atual: number; total: number } | undefined {
  const declarada = parcelaNoMes(l, mi);
  if (declarada) return declarada;
  const meses = mesesComValor(l);
  const idx = meses.indexOf(mi);
  return idx < 0 ? undefined : { atual: idx + 1, total: meses.length };
}

/**
 * Tudo que o familiar já mandou, em TODOS os meses.
 *
 * Os Pix moram na execução de cada mês (`execucoes[mi].recebimentos`), então a varredura é
 * pelo histórico inteiro, e não pelo mês da régua: um pagamento de agosto continua sendo
 * pagamento quando ele está olhando dezembro.
 */
export function totalPagoDoFamiliar(estado: EstadoOutliers, familiarId: string): number {
  let s = 0;
  for (const ex of Object.values(estado.execucoes)) {
    for (const r of ex.recebimentos?.[familiarId] ?? []) s += r.valor;
  }
  return aoCentavo(s);
}

/**
 * A dívida de um familiar: o total, o quanto já andou e o que cada gasto cobra por mês.
 *
 * SÓ SAÍDA É DÍVIDA. Entrada vinculada ao familiar (uma venda a ele, por exemplo) é
 * ganho do grupo, não algo que ele deva: contá-la no total inflaria a cobrança com um
 * dinheiro que ninguém prometeu devolver.
 *
 * QUEM QUITA É O PIX, e não a devolução planejada. As duas existem no plano e significam
 * coisas diferentes: a devolução é a promessa, escrita no forecast; o Pix é o dinheiro que
 * entrou. Somar as duas contaria o mesmo acerto duas vezes, que é o defeito que a
 * anti-duplicação do topo deste arquivo já existe para impedir no mês.
 *
 * ITEM TERMINADO NÃO SAI DA LISTA, e essa é a decisão que faz a barra significar algo: o
 * seguro de duas parcelas continua no total depois do mês 2, com `mensal` zero. Se ele
 * saísse, o total encolheria sozinho com o passar do tempo e o andamento andaria PARA TRÁS
 * sem ninguém pagar nada.
 */
export function dividaDoFamiliar(
  estado: EstadoOutliers, mi: number, familiarId: string,
): DividaFamiliar {
  const itens: ItemDaDivida[] = [];
  for (const l of estado.linhas) {
    if (l.tipo !== "Saida" || familiarDaLinha(estado, l) !== familiarId) continue;
    const total = totalEstimado(l);
    if (!total) continue;
    const posicao = posicaoNaDivida(l, mi);
    itens.push({
      linhaId: l.id,
      descricao: l.descricao,
      onde: l.onde,
      total: aoCentavo(total),
      mensal: l.valores[mi] ?? 0,
      ...(posicao ? { parcela: posicao } : {}),
    });
  }

  const total = aoCentavo(itens.reduce((s, i) => s + i.total, 0));
  const pago = totalPagoDoFamiliar(estado, familiarId);
  return {
    total,
    pago,
    // pagou a mais não vira dívida negativa: ele adianta parcela e arredonda o Pix para
    // cima, e "faltam menos R$ X" não é uma frase que a tela possa dizer
    falta: aoCentavo(Math.max(total - pago, 0)),
    andamento: total > 0 ? Math.min(pago / total, 1) : 0,
    itens,
  };
}

export type StatusFamiliar = "aberto" | "parcial" | "quitado";

export function statusFamiliar(
  estado: EstadoOutliers, mi: number, familiarId: string,
): StatusFamiliar {
  if (saldoAbertoFamiliar(estado, mi, familiarId) <= 0) return "quitado";
  return totalRecebidoDoFamiliar(estado, mi, familiarId) > 0 ? "parcial" : "aberto";
}
