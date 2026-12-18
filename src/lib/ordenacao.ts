// O VOCABULÁRIO DE ORDENAÇÃO DAS TABELAS, e só ele: o par {coluna, direcao} e o que um
// clique no cabeçalho faz com esse par.
//
// MORA NA `lib` e não junto do `ThOrdenavel` porque os comparadores moram aqui — o da
// conferência fica ao lado do `casaComABusca`, que é da mesma janela. Se o tipo nascesse
// no componente, `lib/conferencia.ts` teria que importar de `components/`, e a seta de
// dependência da casa aponta para cá, nunca de volta.

export type DirecaoOrdem = "asc" | "desc";

/** A coluna escolhida e para que lado ela aponta. */
export interface Ordem<C extends string> {
  coluna: C;
  direcao: DirecaoOrdem;
}

/**
 * O que o clique faz: coluna nova nasce na direção INICIAL dela, coluna repetida
 * inverte. A direção inicial é POR COLUNA, e não uma constante, porque texto e data se
 * lêem do menor para o maior e dinheiro se lê do maior para o menor. Essa exceção do
 * dinheiro é decisão do dono (13/08), confirmada quando ele escolheu manter o modo
 * clássico da coluna Valor em vez de uma regra única sem exceção.
 */
export function proximaOrdem<C extends string>(
  atual: Ordem<C>, coluna: C, inicial: Record<C, DirecaoOrdem>,
): Ordem<C> {
  return atual.coluna === coluna
    ? { coluna, direcao: atual.direcao === "asc" ? "desc" : "asc" }
    : { coluna, direcao: inicial[coluna] };
}
