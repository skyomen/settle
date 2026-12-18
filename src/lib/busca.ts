// A BUSCA DAS CAIXAS DE ESCOLHA, num lugar só.
//
// Ela nasceu privada no `SeletorCategoria` em 11/08, quando a lista passou de 19 para 104
// nomes e rolar virou caçada. Em 14/08 o seletor de MARCA pediu a mesma coisa ("preciso
// que seja possível pesquisar o nome do banco"), e copiar as sete linhas garantiria que um
// dia as duas caixas passassem a responder diferente para o mesmo termo. Uma busca, uma
// regra.
//
// AS DUAS DECISÕES QUE ELA CARREGA, e as duas vieram de como ele digita:
//   SEM ACENTO, dos dois lados: quem digita rápido não digita acento, e "farmacia" tem que
//   achar "Farmácia" e "itau" tem que achar "Itaú".
//   POR PEDAÇO SOLTO: cada palavra do que ele digitou é procurada em separado, então
//   "sup mer" acha "Supermercado" e "livre mercado" acha "Mercado Livre". Quem lembra do
//   nome pela metade lembra dele fora de ordem.

/** Sem acento e em minúscula: é assim que os dois lados da busca se encontram. */
export function achatar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Os termos de uma busca, já achatados. Lista vazia significa "não há busca", e quem chama
 * deve tratar isso como "mostre tudo", nunca como "nada bate".
 */
export function termosDaBusca(busca: string): string[] {
  return achatar(busca).split(/\s+/).filter(Boolean);
}

/** O texto casa quando TODOS os termos aparecem nele, em qualquer ordem. */
export function casaComTermos(texto: string, termos: readonly string[]): boolean {
  const alvo = achatar(texto);
  return termos.every(t => alvo.includes(t));
}
