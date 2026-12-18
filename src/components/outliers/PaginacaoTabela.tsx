/** Rodapé de paginação: tamanho da página à esquerda, números inteligentes à direita. */

import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  intervaloPagina, numerosDePagina, OPCOES_POR_PAGINA, PorPagina, totalPaginas,
} from "@/lib/paginacao";
import { cn } from "@/lib/utils";

export default function PaginacaoTabela({
  totalItens, pagina, porPagina, aoMudarPagina, aoMudarPorPagina, idPorPagina = "pag-por-pagina",
}: {
  totalItens: number;
  pagina: number;
  porPagina: PorPagina;
  aoMudarPagina: (p: number) => void;
  aoMudarPorPagina: (n: PorPagina) => void;
  idPorPagina?: string;
}) {
  const paginas = totalPaginas(totalItens, porPagina);
  const { de, ate } = intervaloPagina(pagina, totalItens, porPagina);
  const nums = numerosDePagina(pagina, paginas);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 txt-corpo text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={idPorPagina} className="whitespace-nowrap">Mostrar</label>
        <Select value={String(porPagina)} onValueChange={(v) => aoMudarPorPagina(Number(v) as PorPagina)}>
          <SelectTrigger id={idPorPagina} aria-label="Itens por página"
            className="h-7 w-[4.25rem] px-2 txt-corpo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {OPCOES_POR_PAGINA.map(n => (
              <SelectItem key={n} value={String(n)} className="txt-corpo">{n}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="nums whitespace-nowrap">
          {totalItens === 0
            ? "nenhum item"
            : de === ate
              ? `item ${de} de ${totalItens}`
              : `itens ${de} a ${ate} de ${totalItens}`}
        </span>
      </div>

      {paginas > 1 && (
        <nav aria-label="Paginação da tabela" className="flex items-center gap-0.5">
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
            aria-label="Página anterior" disabled={pagina <= 1}
            onClick={() => aoMudarPagina(pagina - 1)}>
            <ChevronLeft size={15} aria-hidden />
          </Button>
          {nums.map((n, i) => n === "…" ? (
            <span key={`e-${i}`} aria-hidden
              className="grid h-7 w-7 place-items-center text-muted-foreground/70">
              <MoreHorizontal size={14} />
            </span>
          ) : (
            <Button key={n} type="button" variant={n === pagina ? "outline" : "ghost"}
              size="icon" aria-label={`Página ${n}`} aria-current={n === pagina ? "page" : undefined}
              className={cn("nums h-7 min-w-7 px-1 txt-corpo", n === pagina && "font-semibold")}
              onClick={() => aoMudarPagina(n)}>
              {n}
            </Button>
          ))}
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7"
            aria-label="Próxima página" disabled={pagina >= paginas}
            onClick={() => aoMudarPagina(pagina + 1)}>
            <ChevronRight size={15} aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}
