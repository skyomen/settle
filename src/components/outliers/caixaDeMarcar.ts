// A CAIXA DE MARCAR DOS SELETORES, num dono só.
//
// Ela nasceu com `border-input` e ele viu o defeito na tela (12/08): "a cor do checkbox
// está muito escura no tema escuro". No escuro, `border-input` é 14% de luz sobre um
// painel de 9%, ou seja 1,2:1, o mesmo que não desenhar borda nenhuma; numa lista de 104
// categorias, era não ter onde clicar.
//
// POR QUE UM ARQUIVO SÓ PARA TRÊS STRINGS: o conserto foi feito em três telas separadas e
// as três ficaram com a MESMA linha copiada. Duas delas eram medidas pelo teste de
// contraste e uma não, então a terceira podia escurecer de novo sem ninguém perceber, e o
// defeito voltaria só naquela tela. Contraste aprovado em dois lugares e reprovado no
// terceiro é pior que reprovado nos três: ninguém procura o que já foi consertado.
//
// `.ts` e não `.tsx` de propósito (AGENTS.md §4): constante exportada de arquivo com JSX
// vira "componente" para o react-refresh e enche o lint de warning.
//
// O que NÃO mora aqui, e é decisão: o `ITEM` dos dois seletores PARECE igual e não é
// (`px-2.5 py-2.5` com `hover:text-accent-foreground` num, `px-2 py-2` no outro). Juntar
// os dois mudaria o desenho de uma das listas de lado, que é conserto de aparência
// disfarçado de faxina.

/** O quadrado do checkbox: só a forma, sem a tinta que diz se está marcado. */
export const CAIXA = "grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors";

/**
 * A borda de quando NÃO está marcado, e é ela que o `SeletorCategoria.contraste.test.ts`
 * mede. Mexer nesta opacidade mexe em todas as telas de uma vez, que é o ponto.
 */
export const CAIXA_VAZIA = "border-[hsl(var(--muted-foreground)/0.75)]";

/** Marcado no sentido de "escolhido no filtro". Conferência usa o positivo, não este. */
export const CAIXA_CHEIA = "border-primary bg-primary text-primary-foreground";
