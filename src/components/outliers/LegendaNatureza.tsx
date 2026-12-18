// A LEGENDA DAS TRÊS NATUREZAS, compartilhada entre a tabela-mãe e a janela de conferir
// fatura (14/08). Friso colorido sem legenda é enigma: a cor só conta alguma coisa para
// quem já sabe o que ela quer dizer, e quem confere fatura pela primeira vez não sabe.
//
// É `list` com nome acessível, e não uma fileira de spans: são três itens de um mesmo
// conjunto, e quem navega por leitor de tela precisa ouvir "lista de 3" em vez de três
// palavras soltas ao lado de uma tabela de dinheiro.

import { NaturezaLinha } from "@/types/outliers";
import { NOME_NATUREZA, ORDEM_NATUREZA, TRACO_NATUREZA } from "@/lib/naturezaUI";
import { cn } from "@/lib/utils";

export function LegendaNatureza({ className }: { className?: string }) {
  return (
    <ul
      aria-label="Legenda das naturezas"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", className)}
      title="a tinta de fundo da linha conta a natureza do lançamento"
    >
      {ORDEM_NATUREZA.map((n: NaturezaLinha) => (
        <li key={n} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("h-3 w-[3px] rounded-full", TRACO_NATUREZA[n])} />
          {NOME_NATUREZA[n]}
        </li>
      ))}
    </ul>
  );
}
