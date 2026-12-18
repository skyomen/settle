// A GRAMÁTICA VISUAL DA NATUREZA, num lugar só (14/08).
//
// Ela nasceu privada na tabela de Lançamentos, na RV-F2B: friso de 3px à esquerda na cor
// cheia da natureza e uma tinta de fundo por cima, contando o que a linha é sem ninguém
// abrir o editor. Recorrente veste o ciano que respira todo mês, parcelado o violeta que
// se estende no tempo (nunca o magenta, que é da celebração), pontual fica neutro: friso
// discreto e zero tinta.
//
// MUDOU DE CASA QUANDO A JANELA DE CONFERIR FATURA PEDIU A MESMA LEITURA. O pedido dele
// foi, ao pé da letra, "preciso diferenciar em conferir IGUAL na tabela de baixo o que é
// Recorrente do que é parcelado e o que é pontual". Igual é a palavra: duas telas que
// ficam abertas na mesma tarefa e pintam a mesma linha não podem ter duas paletas, e
// copiar as três constantes garantiria que um dia elas divergissem. Uma linha, uma cor.
//
// A FORÇA DA TINTA MORA NO TEMA (29/07): no carvão as três naturezas precisavam de neon
// para se distinguirem num relance, então a tinta vai a 12% e o friso ganha halo; no papel
// claro tudo segue a 7% e sem halo. Quem decide é `--tinta-natureza`/`--friso-halo` no
// index.css, e a classe continua sendo UMA só.
//
// Arquivo `.ts` e não `.tsx` de propósito (§4 das regras): constante exportada de um
// arquivo com JSX vira "componente" para o react-refresh e enche o lint de warning. Quem
// tem JSX aqui é a legenda, e ela mora no `LegendaNatureza.tsx`.

import { NaturezaLinha } from "@/types/outliers";

/** O nome que a tela imprime. Minúsculo: é rótulo de legenda, não título. */
export const NOME_NATUREZA: Record<NaturezaLinha, string> = {
  recorrente: "recorrente",
  pontual: "pontual",
  parcelado: "parcelado",
};

export const FRISO_NATUREZA: Record<NaturezaLinha, string> = {
  recorrente: "friso-recurring",
  parcelado: "friso-installment",
  pontual: "friso-oneoff",
};

export const TINTA_NATUREZA: Record<NaturezaLinha, string | null> = {
  recorrente: "tinta-recurring",
  parcelado: "tinta-installment",
  pontual: null,
};

/** traço da legenda: o friso das linhas em miniatura, nos mesmos tokens */
export const TRACO_NATUREZA: Record<NaturezaLinha, string> = {
  recorrente: "bg-[hsl(var(--nature-recurring))]",
  parcelado: "bg-[hsl(var(--nature-installment))]",
  pontual: "bg-[hsl(var(--nature-oneoff))]",
};

/** A ordem em que a legenda apresenta as três: do que mais volta ao que não volta. */
export const ORDEM_NATUREZA: readonly NaturezaLinha[] = [
  "recorrente", "parcelado", "pontual",
] as const;
