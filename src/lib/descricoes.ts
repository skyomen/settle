// Autocompletar de descrição aprendido do plano: o dono repete "iFood", "Mercado" e
// prefixos de fatura; o editor mostra o resto em fantasma e Tab completa.

import { EstadoOutliers } from "@/types/outliers";
import { avulsasDo } from "@/lib/avulsas";
import { achatar } from "@/lib/busca";

/** Uma descrição que o plano já usou, com contagem para desempate. */
export interface DescricaoAprendida {
  /** forma exibida (a última grafia vista) */
  texto: string;
  /** chave de busca, sem diferenciar maiúsculas */
  chave: string;
  /** quantas vezes apareceu no plano */
  total: number;
  /** votos dentro de cada categoria */
  porCategoria: Record<string, number>;
  /**
   * A CATEGORIA E O BUDGET DO ÚLTIMO registro com esta descrição, e não o majoritário
   * (pedido do dono, 30/08: "sempre base do último lançamento"). Reclassificar uma
   * descrição de uma categoria para outra tem que valer já no próximo, e o voto da
   * maioria seguraria a classificação velha por mais alguns lançamentos.
   *
   * O registro de data mais recente fornece os dois campos juntos. Em empate de data,
   * vale o último da varredura. Budget ausente ensina explicitamente "sem budget",
   * sem recuperar um vínculo de um registro anterior ou da memória do quick-add.
   */
  ultimaCategoria?: string;
  ultimoBudget?: string | null;
  /**
   * A data do registro de onde saiu a classificação acima; "" é registro sem data (linha
   * do plano que ele nunca datou, ajuste de fechamento). Guardada porque a ORDEM DA
   * VARREDURA NÃO É A ORDEM DO TEMPO: avulsa editada, importação e o próprio "lançar e
   * novo" fora de ordem deixam no arquivo um gasto de agosto depois de um de setembro, e
   * sem esta comparação o carry repetiria a classificação velha.
   */
  ultimaEm?: string;
}

function registrar(
  mapa: Map<string, DescricaoAprendida>,
  bruto: string | undefined,
  categoria?: string,
  budget?: string,
  quando = "",
) {
  const limpo = (bruto ?? "").trim();
  if (!limpo) return;
  const chave = limpo.toLowerCase();
  const atual = mapa.get(chave) ?? { texto: limpo, chave, total: 0, porCategoria: {} };
  atual.total += 1;
  atual.texto = limpo;
  if (categoria) atual.porCategoria[categoria] = (atual.porCategoria[categoria] ?? 0) + 1;
  // ISO compara como texto, então `>=` já é ordem cronológica; o empate (mesma data, ou
  // os dois sem data) fica com o último registrado, que é a regra que o `texto` já segue.
  // A classificação vem inteira do mesmo registro, inclusive a ausência de budget.
  if (quando >= (atual.ultimaEm ?? "")) {
    atual.ultimaCategoria = categoria || undefined;
    atual.ultimoBudget = budget || null;
    atual.ultimaEm = quando;
  }
  mapa.set(chave, atual);
}

/** Varre linhas, avulsas e ajustes de fechamento; devolve do mais frequente ao menos. */
export function aprenderDescricoes(estado: EstadoOutliers): DescricaoAprendida[] {
  const mapa = new Map<string, DescricaoAprendida>();
  // a data da compra é a única que existe em linha (recorrente vive em vários meses de
  // uma vez, e o mês dela não é um instante); avulsa sempre tem a sua, e ajuste de
  // fechamento não tem nenhuma
  for (const l of estado.linhas) registrar(mapa, l.descricao, l.categoria, l.budget, l.compra);
  for (const a of avulsasDo(estado)) {
    registrar(mapa, a.descricao, a.categoria, a.budgetId, a.data);
  }
  for (const ex of Object.values(estado.execucoes)) {
    for (const aj of ex.ajustes ?? []) {
      if (aj.tipo === "justificativa") continue;
      registrar(mapa, aj.descricao, aj.categoria, aj.budget);
    }
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

/** O que uma descrição já usada ensina sobre como ele classifica aquele gasto. */
export interface ClassificacaoAprendida {
  categoria?: string;
  /** null representa a escolha conhecida de lançar sem budget. */
  budget?: string | null;
}

/**
 * COMO ELE CLASSIFICOU ISSO DA ÚLTIMA VEZ (pedido do dono, 30/08: "é ruim ficar
 * ajustando toda vez na mão coisas que são padrões"). Um estabelecimento que é sempre a
 * mesma categoria no mesmo budget, e repetir os dois cliques em cada compra é
 * trabalho que o estado já sabe fazer.
 *
 * ISTO NÃO É ADIVINHAR CATEGORIA POR DESCRIÇÃO, que é o vício que a §9 do AGENTS.md
 * proíbe e que quase estourou um budget de verdade. Lá o app deduzia pelo NOME, com
 * heurística de pedaço de texto; aqui ele repete o que ELE MESMO gravou naquela mesma
 * descrição, e devolve nada quando a descrição é nova. Nenhum palpite nasce de texto que
 * o plano nunca viu.
 *
 * O CASAMENTO É EXATO, sem acento e sem caixa (`achatar`, lib/busca.ts): é a mesma régua
 * com que ele acha "farmacia" na caixa de escolha, e é o que faz "assai supermercado"
 * reencontrar o "Assaí SuperMercado" que ele digitou mês passado. Casar por PEDAÇO seria
 * outra coisa: "Mercado" acenderia em "Mercado Livre", e o palpite chegaria antes de ele
 * terminar de digitar.
 */
export function classificacaoDaDescricao(
  descricao: string,
  aprendizado: readonly DescricaoAprendida[],
): ClassificacaoAprendida | undefined {
  const chave = achatar(descricao.trim());
  if (!chave) return undefined;
  const d = aprendizado.find(x => achatar(x.chave) === chave);
  if (!d) return undefined;
  const { ultimaCategoria: categoria, ultimoBudget: budget } = d;
  if (categoria === undefined && budget === undefined) return undefined;
  return {
    ...(categoria === undefined ? {} : { categoria }),
    ...(budget === undefined ? {} : { budget }),
  };
}

/** Pontua candidato: frequência geral + peso extra na categoria atual. */
function pontuar(d: DescricaoAprendida, categoria?: string): number {
  const local = categoria ? (d.porCategoria[categoria] ?? 0) : 0;
  return d.total + local * 100;
}

/**
 * Melhor descrição cujo início casa com o que o dono digitou. Devolve undefined quando
 * não há completar (vazio, já igual ou nenhuma histórica começa assim).
 *
 * NOME CONHECIDO DIGITADO INTEIRO NÃO ESTENDE (P2 da auditoria de 26/11). Com "iFood"
 * pronto, o fantasma ainda oferecia "iFoods"; o Tab que ele aperta para ir ao próximo
 * campo aceitava o outro nome e a classificação dele junto. Quem quer o mais longo
 * segue digitando e o fantasma volta na letra seguinte.
 */
export function sugerirCompletarDescricao(
  digitado: string,
  aprendizado: readonly DescricaoAprendida[],
  categoria?: string,
): string | undefined {
  const prefixo = digitado.trimEnd();
  if (!prefixo) return undefined;
  const chavePrefixo = prefixo.toLowerCase();
  if (aprendizado.some(d => d.chave === chavePrefixo)) return undefined;

  let eleita: DescricaoAprendida | undefined;
  let melhor = -1;

  for (const d of aprendizado) {
    if (!d.chave.startsWith(chavePrefixo)) continue;
    if (d.chave === chavePrefixo) continue;
    const pts = pontuar(d, categoria);
    if (pts > melhor) {
      eleita = d;
      melhor = pts;
    }
  }
  return eleita?.texto;
}

/** O trecho fantasma depois do que já foi digitado, respeitando a grafia aprendida. */
export function sufixoCompletarDescricao(digitado: string, sugestao: string): string {
  if (!sugestao || !digitado) return "";
  const pref = digitado.trimEnd();
  if (!pref) return "";
  if (!sugestao.toLowerCase().startsWith(pref.toLowerCase())) return "";
  return sugestao.slice(pref.length);
}
