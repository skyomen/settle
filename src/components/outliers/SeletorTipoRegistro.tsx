import { useRef, type KeyboardEvent } from "react";
import { ArrowRightLeft, ReceiptText } from "lucide-react";
import { cn } from "@/lib/utils";

export type TipoRegistro = "lancamento" | "transferencia";

const OPCOES = [
  { valor: "lancamento", rotulo: "Lançamento", Icone: ReceiptText },
  { valor: "transferencia", rotulo: "Transferência", Icone: ArrowRightLeft },
] as const;

/** A escolha muda o formulário de criação; editar preserva a natureza do registro. */
export function SeletorTipoRegistro({ valor, aoMudar, bloqueado = false }: {
  valor: TipoRegistro;
  aoMudar: (valor: TipoRegistro) => void;
  bloqueado?: boolean;
}) {
  const botoes = useRef<Array<HTMLButtonElement | null>>([]);

  function navegar(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    if (bloqueado || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const proximo = e.key === "Home" ? 0 : e.key === "End" ? 1 : 1 - indice;
    aoMudar(OPCOES[proximo].valor);
    botoes.current[proximo]?.focus();
  }

  return (
    <div role="radiogroup" aria-label="O que registrar" data-testid="seletor-tipo-registro"
      className="relative isolate grid min-w-0 grid-cols-2 rounded-2xl border border-border/70 bg-background/60 p-1">
      <span aria-hidden className={cn(
        "pointer-events-none absolute inset-y-1 left-1 -z-10 w-[calc(50%-4px)] rounded-xl bg-brand-gradient transition-transform duration-200 ease-out motion-reduce:transition-none",
        valor === "transferencia" && "translate-x-full",
      )} />
      {OPCOES.map(({ valor: escolha, rotulo, Icone }, indice) => (
        <button key={escolha} type="button" role="radio" aria-checked={valor === escolha}
          ref={el => { botoes.current[indice] = el; }}
          tabIndex={valor === escolha ? 0 : -1}
          disabled={bloqueado && valor !== escolha}
          onClick={() => { if (!bloqueado && escolha !== valor) aoMudar(escolha); }}
          onKeyDown={e => navegar(e, indice)}
          className={cn(
            "flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none",
            valor === escolha ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground disabled:cursor-default disabled:opacity-60",
          )}>
          <Icone size={18} aria-hidden className="shrink-0" strokeWidth={1.8} />
          <span>{rotulo}</span>
        </button>
      ))}
    </div>
  );
}
