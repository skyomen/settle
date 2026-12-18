import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function BotaoMemoria({ alvo, rotulo, children, className }: {
  alvo: string; rotulo: string; children: ReactNode; className?: string;
}) {
  return <button type="button" aria-label={rotulo} aria-controls={alvo}
    id={`${alvo}-${rotulo.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-zA-Z0-9]+/g, "-")}`}
    onClick={() => {
      const painel = document.getElementById(alvo);
      if (!(painel instanceof HTMLDetailsElement)) return;
      painel.open = true;
      painel.querySelector("summary")?.focus({ preventScroll: true });
      painel.scrollIntoView?.({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "nearest" });
    }}
    className={cn("rounded text-left underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
    {children}
  </button>;
}
