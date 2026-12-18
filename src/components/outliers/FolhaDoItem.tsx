// A FOLHA DO ITEM (Fase 1b): o detalhe de um item no celular. Uma folha para editar no
// lugar do dropdown, que quebrava a imersão, e o mesmo padrão em todas as telas. Toda linha do celular que
// tem detalhe (caixinha, familiar, parcelamento, ano do fluxo) abre AQUI, de baixo para
// cima, com a mesma pele: a alça, o halo na cor do item, o visual dele (emoji, avatar,
// logo) ao lado do título e o X grande. Lista que só cresce ("mostrar todos") continua
// abrindo no lugar: ali não há item para abrir, só mais linhas.
//
// Ação que abre outro diálogo (aportar, editar, relatório) fecha a folha antes, para não
// empilhar duas camadas modais.

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export function FolhaDoItem({ aberta, aoFechar, titulo, sub, visual, cor, children, className }: {
  aberta: boolean;
  aoFechar: () => void;
  titulo: string;
  /** a linha de baixo do título: quanto já foi, de quanto, e até quando */
  sub?: ReactNode;
  /** o rosto do item: emoji tingido, avatar, logo do banco */
  visual?: ReactNode;
  /** a cor do halo no topo (a tinta da caixinha, a cor do familiar) */
  cor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Sheet open={aberta} onOpenChange={v => { if (!v) aoFechar(); }}>
      {/* o foco de abertura vai para a própria folha, e não para o X: no toque, o anel
          aceso no X logo de cara parecia um botão escolhido sem ninguém ter escolhido */}
      <SheetContent side="bottom" tabIndex={-1}
        onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        style={cor ? {
          // o halo na cor do item desce pela folha e some sozinho; `local` faz ele rolar junto
          backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${cor} 16%, transparent), transparent 220px)`,
          backgroundAttachment: "local",
        } : undefined}
        className={cn(
          "max-h-[90dvh] overflow-y-auto rounded-t-[28px] border-border bg-popover p-0 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none focus-visible:ring-0 focus-visible:ring-offset-0",
          "[&>button.absolute]:hidden motion-reduce:animate-none motion-reduce:transition-none",
          className,
        )}>
        <div className="relative px-5 pt-3">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
          <div className="mt-4 flex items-start gap-3">
            {visual}
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[19px] font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]">{titulo}</SheetTitle>
              {sub
                ? <SheetDescription asChild><div className="mt-0.5 txt-corpo text-muted-foreground nums">{sub}</div></SheetDescription>
                : <SheetDescription className="sr-only">Detalhe de {titulo}</SheetDescription>}
            </div>
            <button type="button" onClick={aoFechar} aria-label="Fechar"
              className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors active:bg-secondary">
              <X size={20} aria-hidden />
            </button>
          </div>
        </div>
        {/* o miolo surge em cascata, peça por peça (index.css, .folha-miolo) */}
        <div className="folha-miolo px-5 pt-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/** As ações da folha: um botão de cada, ícone em cima e rótulo embaixo. */
export function AcaoDaFolha({ rotulo, aoTocar, children }: {
  rotulo: string; aoTocar: () => void; children: ReactNode;
}) {
  return (
    <button type="button" onClick={aoTocar}
      className="flex flex-col items-center gap-1.5 rounded-2xl border border-border bg-card py-3 text-foreground transition-transform active:scale-[0.97]">
      {children}
      <span className="txt-micro font-medium">{rotulo}</span>
    </button>
  );
}
