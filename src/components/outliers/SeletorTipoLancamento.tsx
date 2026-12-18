/** Tipo do lançamento: toggle discreto, vermelho suave na saída e verde na entrada. */

import type { CSSProperties } from "react";
import type { TipoLinha } from "@/types/outliers";
import { cn } from "@/lib/utils";

const OPCOES: { valor: TipoLinha; rotulo: string }[] = [
  { valor: "Saida", rotulo: "Saída" },
  { valor: "Entrada", rotulo: "Entrada" },
];

function classeAtiva(tipo: TipoLinha) {
  return tipo === "Entrada"
    ? "bg-[hsl(var(--success)/0.14)] text-positive ring-1 ring-[hsl(var(--success)/0.28)]"
    : "bg-[hsl(var(--destructive)/0.12)] text-negative ring-1 ring-[hsl(var(--destructive)/0.25)]";
}

export default function SeletorTipoLancamento({ valor, aoMudar, rotuloId }: {
  valor: TipoLinha;
  aoMudar: (v: TipoLinha) => void;
  rotuloId: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={rotuloId}
      className="grid grid-cols-2 gap-1 rounded-full p-0.5 hairline"
      style={{ background: "hsl(var(--secondary) / .45)" }}>
      {OPCOES.map(op => (
        <button key={op.valor} type="button" role="radio"
          aria-checked={valor === op.valor} aria-label={op.rotulo}
          onClick={() => aoMudar(op.valor)}
          className={cn(
            "rounded-full px-3 py-1.5 txt-corpo font-semibold transition-colors",
            valor === op.valor
              ? classeAtiva(op.valor)
              : "text-muted-foreground hover:text-foreground",
          )}>
          {op.rotulo}
        </button>
      ))}
    </div>
  );
}

export function fundoValorPorTipo(tipo: TipoLinha): CSSProperties {
  const token = tipo === "Entrada" ? "var(--success)" : "var(--destructive)";
  return {
    borderColor: "hsl(var(--foreground) / 0.09)",
    background: `linear-gradient(180deg, hsl(${token} / 0.07), transparent)`,
  };
}
