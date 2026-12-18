// O CABEÇALHO ORDENÁVEL DA CASA. Nasceu dentro da `LancamentosPage` em 29/07 e mudou de
// casa em 13/08, quando a janela de conferir fatura pediu o mesmo comportamento (item «4»
// da conversa de 12/08). Uma tabela, um cabeçalho: duas cópias divergiriam no primeiro dia
// em que alguém ajustasse a seta de um lado só.
//
// É GENÉRICO SOBRE A COLUNA de propósito. Cada tabela tem o seu conjunto de colunas
// ordenáveis (a tabela-mãe ordena por «vence», a conferência não tem essa coluna), e um
// tipo de coluna comum às duas seria um vocabulário inventado para a soma delas, que não
// descreve nenhuma. O componente não sabe COMO ordenar — só conta o estado e avisa o
// clique; o par {coluna, direcao} e os comparadores são da `lib`.

import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import type { Ordem } from "@/lib/ordenacao";
import { cn } from "@/lib/utils";

/**
 * Padrão clássico de tabela: o título da coluna é um botão, clique escolhe a coluna,
 * segundo clique inverte, e o aria-sort do th conta a direção ao leitor de tela. A seta
 * cheia (ChevronUp/Down) marca a coluna ativa; nas outras, um chevron duplo fantasma
 * aparece no hover como affordance discreta, sempre ocupando o espaço para o layout não
 * deslocar.
 *
 * O TÍTULO É BOLD desde 13/08 (pedido dele): num cabeçalho de 11px em cinza, o peso é o
 * que separa o rótulo da coluna do dado abaixo quando o olho varre a tabela de cima.
 */
export function ThOrdenavel<C extends string>({ coluna, rotulo, ordem, aoOrdenar, className }: {
  coluna: C;
  rotulo: string;
  ordem: Ordem<C>;
  aoOrdenar: (c: C) => void;
  className?: string;
}) {
  const ativa = ordem.coluna === coluna;
  const Seta = ativa ? (ordem.direcao === "asc" ? ChevronUp : ChevronDown) : ChevronsUpDown;
  return (
    <th scope="col" className={cn("py-2.5 font-bold", className)}
      aria-sort={ativa ? (ordem.direcao === "asc" ? "ascending" : "descending") : undefined}>
      <button
        type="button"
        onClick={() => aoOrdenar(coluna)}
        title={ativa
          ? `ordenando ${ordem.direcao === "asc" ? "crescente" : "decrescente"}; clique para inverter`
          : `ordenar por ${rotulo}`}
        className={cn(
          "group inline-flex max-w-full items-center gap-1 rounded-md transition-colors hover:text-foreground",
          ativa && "text-foreground",
        )}>
        <span className="truncate">{rotulo}</span>
        <Seta size={12} aria-hidden
          className={cn(
            "shrink-0",
            !ativa && "opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-60",
          )} />
      </button>
    </th>
  );
}
