/** Paginação de listas longas: fatia, intervalo e janela de números com reticências. */

export const OPCOES_POR_PAGINA = [10, 20, 30, 40, 50] as const;
export type PorPagina = typeof OPCOES_POR_PAGINA[number];
export const POR_PAGINA_PADRAO: PorPagina = 10;

export function totalPaginas(totalItens: number, porPagina: number): number {
  if (totalItens <= 0) return 1;
  return Math.ceil(totalItens / porPagina);
}

export function paginaValida(pagina: number, totalItens: number, porPagina: number): number {
  return Math.min(Math.max(1, pagina), totalPaginas(totalItens, porPagina));
}

export function fatiaPagina<T>(itens: readonly T[], pagina: number, porPagina: number): T[] {
  if (itens.length === 0) return [];
  const p = paginaValida(pagina, itens.length, porPagina);
  const ini = (p - 1) * porPagina;
  return itens.slice(ini, ini + porPagina);
}

export function intervaloPagina(
  pagina: number, totalItens: number, porPagina: number,
): { de: number; ate: number } {
  if (totalItens === 0) return { de: 0, ate: 0 };
  const p = paginaValida(pagina, totalItens, porPagina);
  const de = (p - 1) * porPagina + 1;
  return { de, ate: Math.min(p * porPagina, totalItens) };
}

/**
 * Janela inteligente de páginas: primeira, última, atual e vizinhas, com reticências
 * onde faltar sequência contínua.
 */
export function numerosDePagina(atual: number, total: number): Array<number | "…"> {
  if (total <= 1) return total === 1 ? [1] : [];
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const nums = new Set<number>([1, total, atual, atual - 1, atual + 1]);
  const ordenados = [...nums].filter(n => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: Array<number | "…"> = [];
  for (let i = 0; i < ordenados.length; i++) {
    if (i > 0 && ordenados[i] - ordenados[i - 1] > 1) out.push("…");
    out.push(ordenados[i]);
  }
  return out;
}

export function leuPorPaginaLanc(raw: string | null): PorPagina {
  const n = Number(raw);
  return OPCOES_POR_PAGINA.includes(n as PorPagina) ? n as PorPagina : POR_PAGINA_PADRAO;
}

/** Altura estimada da área da tabela: cabeçalho + N linhas. */
export const ALTURA_CABECALHO_LANC = 44;
export const ALTURA_LINHA_LANC = 46;

export function alturaCorpoTabelaLanc(linhasVisiveis: number): number {
  return ALTURA_CABECALHO_LANC + ALTURA_LINHA_LANC * Math.max(linhasVisiveis, 1);
}

/** Quantas linhas a janela da tabela precisa reservar (vazio, página cheia ou scroll). */
export function linhasAlturaTabelaLanc(itensNaPagina: number, porPagina: PorPagina): number {
  if (porPagina > POR_PAGINA_PADRAO) return POR_PAGINA_PADRAO;
  if (itensNaPagina === 0) return 3;
  return Math.min(itensNaPagina, POR_PAGINA_PADRAO);
}
