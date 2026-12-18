// A RÉGUA DE MESES DO CELULAR (Fase 1b, escolha dele: "régua mais enxuta").
//
// A régua do desktop tem abas altas, a sobra de cada mês, setas e o seletor de ano: no
// celular eram 104 px presos no topo, e o mês atual ainda saía cortado (achado P0 da
// auditoria). Aqui sobra o essencial: os meses numa fila que o dedo rola, o escolhido
// numa pílula cheia e sempre centralizado, e um ponto embaixo do mês de hoje para quem
// rolou longe saber voltar. Sem setas. A sobra de cada mês continua na Visão Geral e no
// Fluxo, onde ela é lida com calma.

import { useEffect, useMemo, useRef } from "react";
import { useOutliers } from "@/contexts/OutliersContext";
import { anoMes, mesIndexHoje, mesLabel, mesLongo } from "@/lib/outliers";
import { cn } from "@/lib/utils";

export function ReguaCelular() {
  const { estado, mesSel, setMesSel } = useOutliers();
  const trilho = useRef<HTMLDivElement>(null);
  const hoje = mesIndexHoje(estado);
  const meses = useMemo(
    () => Array.from({ length: estado.config.totalMeses }, (_, mi) => mi),
    [estado.config.totalMeses],
  );

  // o escolhido vai para o centro: na abertura sem animação, depois deslizando
  const primeiraVez = useRef(true);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = trilho.current?.querySelector<HTMLElement>(`[data-mi="${mesSel}"]`);
    if (!el || !trilho.current) return;
    const alvo = el.offsetLeft - (trilho.current.clientWidth - el.offsetWidth) / 2;
    const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    trilho.current.scrollTo({ left: alvo, behavior: primeiraVez.current || reduzir ? "auto" : "smooth" });
    // na troca (não na abertura), o fio de luz corre a borda de baixo da régua, que fica
    // sempre na tela: no alto do `main` ele passava escondido com a página rolada
    if (!primeiraVez.current && raiz.current) raiz.current.dataset.troca = raiz.current.dataset.troca === "a" ? "b" : "a";
    primeiraVez.current = false;
  }, [mesSel]);

  return (
    <div ref={raiz} className="regua-celular sticky top-0 z-30 -mx-4 border-b border-border/60 pt-[env(safe-area-inset-top)]"
      style={{ background: "hsl(var(--background) / .92)", backdropFilter: "blur(12px)" }}>
      <div ref={trilho} role="tablist" aria-label="meses do plano"
        className="flex gap-1 overflow-x-auto px-4 py-1.5 scrollbar-none">
        {meses.map(mi => {
          const sel = mi === mesSel;
          const { mes } = anoMes(estado, mi);
          // janeiro carrega o ano, para a virada não passar batida na fila
          const rotulo = mes === 1 ? mesLabel(estado, mi) : mesLabel(estado, mi, false);
          return (
            <button key={mi} type="button" role="tab" aria-selected={sel} data-mi={mi}
              aria-label={mesLongo(estado, mi) + (mi === hoje ? ", mês de hoje" : "")}
              onClick={() => setMesSel(mi)}
              className={cn(
                "pressionavel relative flex h-9 min-w-[52px] shrink-0 items-center justify-center rounded-full px-3 txt-corpo font-medium",
                "transition-[background-color,color] duration-200",
                sel ? "bg-foreground text-background" : "text-muted-foreground",
              )}>
              {rotulo}
              {mi === hoje && !sel && (
                <i aria-hidden className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[hsl(var(--primary-ink))]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
