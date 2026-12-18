// Sugestões aprendidas dos dados do Settle (onda de motor do editor de lançamentos).
// Nada aqui é hardcoded: o módulo olha as linhas que já têm budget (e as avulsas com
// budgetId) e aprende qual budget domina cada pista. Desde a aposentadoria da
// etiqueta (frente E, 08/08) as pistas são CATEGORIA e DESCRIÇÃO: eram elas que
// carregavam o sinal de verdade, e a tag que valia como pista virou prefixo da
// descrição na migração ("Projeto PC *Monitor 21x"), então o aprendizado por
// prefixo continua enxergando o mesmo agrupamento sem campo dedicado.

import { EstadoOutliers } from "@/types/outliers";
import { SEM_CATEGORIA } from "@/lib/composicao";

/** Votos por id de budget: quantas vezes aquele budget apareceu com a pista. */
export type ContagemBudgets = Record<string, number>;

/**
 * O que o estado ensina sobre budgets, por pista. As chaves de `porPrefixo` são a
 * primeira palavra da descrição em minúsculas (a planilha do dono prefixava a
 * descrição com "<nome> *"). `geral` é a frequência total de cada budget e serve de
 * critério de desempate.
 */
export interface AprendizadoBudgets {
  porCategoria: Record<string, ContagemBudgets>;
  porPrefixo: Record<string, ContagemBudgets>;
  geral: ContagemBudgets;
}

/** Pistas que o editor conhece na hora de sugerir. Todas opcionais. */
export interface PistaSugestao {
  categoria?: string;
  descricao?: string;
}

/** Primeira palavra da descrição, em minúsculas; "" quando não há descrição. */
function prefixoDe(descricao: string | undefined): string {
  return (descricao ?? "").trim().split(/\s+/)[0].toLowerCase();
}

/** Soma um voto de `budget` na chave `chave` do mapa; chave vazia não aprende nada. */
function votar(mapa: Record<string, ContagemBudgets>, chave: string, budget: string): void {
  if (!chave) return;
  const votos = (mapa[chave] ??= {});
  votos[budget] = (votos[budget] ?? 0) + 1;
}

/**
 * Varre linhas com budget e avulsas com budgetId e monta os mapas de aprendizado.
 * Cada uma ensina a categoria e o prefixo da descrição; a avulsa sem categoria, só o
 * prefixo. Tudo alimenta o `geral`.
 */
export function aprenderBudgets(estado: EstadoOutliers): AprendizadoBudgets {
  const ap: AprendizadoBudgets = { porCategoria: {}, porPrefixo: {}, geral: {} };
  // o envelope apagado não é sugestão: a avulsa guarda o id dele depois que o dono o tira do plano
  const existe = new Set(estado.budgets.map(b => b.id));
  for (const l of estado.linhas) {
    if (!l.budget) continue;
    votar(ap.porCategoria, l.categoria, l.budget);
    votar(ap.porPrefixo, prefixoDe(l.descricao), l.budget);
    ap.geral[l.budget] = (ap.geral[l.budget] ?? 0) + 1;
  }
  for (const a of estado.avulsas ?? []) {
    if (!a.budgetId) continue;
    // a compra do cartão o dono classifica como avulsa (F1): sem o voto dela, a categoria
    // de quem vive de cartão ficaria sem histórico, e o banco criaria tudo sem budget. O que
    // o app pôs sozinho não vota (o palpite dele se alimentaria), nem a avulsa ainda em A classificar
    const doDono = !a.classificadoSozinho && !!a.categoria && a.categoria !== SEM_CATEGORIA;
    if (doDono && existe.has(a.budgetId)) votar(ap.porCategoria, a.categoria!, a.budgetId);
    votar(ap.porPrefixo, prefixoDe(a.descricao), a.budgetId);
    ap.geral[a.budgetId] = (ap.geral[a.budgetId] ?? 0) + 1;
  }
  return ap;
}

/**
 * O budget com mais votos na contagem; empate cai para o mais frequente no `geral`
 * e, persistindo, fica o primeiro que apareceu nos dados. Sem contagem, undefined.
 */
export function majoritario(
  contagem: ContagemBudgets | undefined, geral: ContagemBudgets,
): string | undefined {
  let eleito: string | undefined;
  let votos = -1;
  for (const [budget, n] of Object.entries(contagem ?? {})) {
    const desempata = eleito !== undefined && n === votos
      && (geral[budget] ?? 0) > (geral[eleito] ?? 0);
    if (n > votos || desempata) {
      eleito = budget;
      votos = n;
    }
  }
  return eleito;
}

/**
 * Sugestão de budget APRENDIDA do estado, na força das pistas: categoria (ex.
 * "Pet" praticamente define o envelope), depois prefixo da descrição.
 * Devolve o budget majoritário da pista mais forte que tiver dados; nenhuma pista
 * com dados = undefined.
 */
export function sugerirBudget(estado: EstadoOutliers, pista: PistaSugestao): string | undefined {
  const ap = aprenderBudgets(estado);
  return majoritario(ap.porCategoria[pista.categoria ?? ""], ap.geral)
    ?? majoritario(ap.porPrefixo[prefixoDe(pista.descricao)], ap.geral);
}

// A `dataMaisRecenteParaDia` morava aqui: ela adivinhava a data cheia a partir do DIA
// digitado no editor de cartão. Com as duas datas (spec 30/07) o dono informa a data
// COMPLETA da compra num campo só, não há mais nada para adivinhar, e código sem
// consumidor não fica de enfeite. A `classificadosSozinhosNoMes` foi pelo mesmo caminho em
// 16/12 (DEC-O-0025): a Classificação do Início passou a ler `paraConferir`, em classificacaoDoBanco.ts.
