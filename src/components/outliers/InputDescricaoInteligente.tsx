/**
 * Descrição com autocompletar inline: o restante aparece em fantasma; Tab ou → completa.
 */
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  aprenderDescricoes, sufixoCompletarDescricao, sugerirCompletarDescricao,
} from "@/lib/descricoes";
import { EstadoOutliers } from "@/types/outliers";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface Props {
  id: string;
  valor: string;
  aoMudar: (valor: string) => void;
  estado: EstadoOutliers;
  categoria?: string;
  className?: string;
  placeholder?: string;
}

export default function InputDescricaoInteligente({
  id, valor, aoMudar, estado, categoria, className, placeholder,
}: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [suprimido, setSuprimido] = useState(false);

  const aprendizado = useMemo(() => aprenderDescricoes(estado), [estado]);
  const sugestao = useMemo(() => {
    if (suprimido) return undefined;
    return sugerirCompletarDescricao(valor, aprendizado, categoria);
  }, [suprimido, valor, aprendizado, categoria]);

  const sufixo = sugestao ? sufixoCompletarDescricao(valor, sugestao) : "";
  const mostraGhost = sufixo.length > 0;

  const aceitar = () => {
    if (!sugestao) return false;
    aoMudar(sugestao);
    setSuprimido(false);
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab" && mostraGhost && !e.shiftKey) {
      e.preventDefault();
      aceitar();
      return;
    }
    if (e.key === "ArrowRight" && mostraGhost) {
      const el = ref.current;
      if (el && el.selectionStart === el.selectionEnd && el.selectionStart === valor.length) {
        e.preventDefault();
        aceitar();
        return;
      }
    }
    if (e.key === "Escape" && mostraGhost) {
      e.preventDefault();
      setSuprimido(true);
    }
  };

  return (
    <div
      className={cn(
        "descricao-sugestao-campo group relative rounded-md transition-shadow duration-300",
        mostraGhost && "ring-1 ring-[hsl(var(--primary-glow)/0.22)]",
      )}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center overflow-hidden rounded-md border border-transparent px-3",
          "txt-corpo leading-none",
          mostraGhost && "pr-14",
        )}
      >
        <span className="invisible whitespace-pre">{valor}</span>
        {mostraGhost && (
          <span className="descricao-sugestao-fantasma whitespace-pre">{sufixo}</span>
        )}
      </div>
      <input
        ref={ref}
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        aria-autocomplete="inline"
        aria-describedby={mostraGhost ? `${id}-tab-dica` : undefined}
        placeholder={placeholder}
        value={valor}
        onChange={e => {
          setSuprimido(false);
          aoMudar(e.target.value);
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "flex h-8 w-full rounded-md border border-input bg-background/80 px-3 py-2",
          "txt-corpo ring-offset-background placeholder:text-muted-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "relative z-[1] transition-[padding,background-color] duration-200",
          mostraGhost && "bg-background/55 pr-14",
          className,
        )}
      />
      {mostraGhost && (
        <>
          <Tooltip delayDuration={280}>
            <TooltipTrigger asChild>
              <button
                type="button"
                tabIndex={-1}
                data-testid="descricao-sugestao-tab"
                aria-label={`Tab completa com ${sugestao}`}
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  aceitar();
                  ref.current?.focus();
                }}
                className={cn(
                  "absolute right-1.5 top-1/2 z-[2] -translate-y-1/2",
                  "rounded border border-[hsl(var(--primary-glow)/0.35)]",
                  "bg-[hsl(var(--primary-glow)/0.12)] px-1.5 py-0.5",
                  "font-mono txt-micro font-semibold leading-none tracking-wide",
                  "text-[hsl(var(--primary-glow))] shadow-[0_0_10px_-4px_hsl(var(--primary-glow)/0.55)]",
                  "transition-all duration-200",
                  "opacity-80 group-hover:opacity-100 group-hover:scale-[1.03]",
                  "group-hover:border-[hsl(var(--primary-glow)/0.55)]",
                  "group-hover:bg-[hsl(var(--primary-glow)/0.18)]",
                )}
              >
                Tab
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              Tab completa a descrição
            </TooltipContent>
          </Tooltip>
          <span id={`${id}-tab-dica`} className="sr-only">
            Pressione Tab para completar com {sugestao}
          </span>
        </>
      )}
    </div>
  );
}
