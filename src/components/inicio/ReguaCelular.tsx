// A RÉGUA DE MESES DO CELULAR — faixa contínua do Settle v2 (prévia), a pedido dele.
//
// Os meses fluem um após o outro numa faixa rolável com o dedo, com separadores de
// ano; o mês selecionado fica centralizado (snap no centro) e destacado, e o app
// acompanha o mês que para no centro conforme a faixa desliza. As bordas laterais se
// dissolvem (máscara) para reforçar o fluxo contínuo, sem começo nem fim secos. Um
// botãozinho de vidro na borda direita volta ao mês de hoje quando ele está longe.
//
// A barra é de VIDRO: sem fundo sólido, o conteúdo sobe por baixo desfocado, com o
// blur progressivo em camadas do v2 (mais forte no alto, dissolvendo para baixo).

import { Fragment, useEffect, useMemo, useRef } from "react";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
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

  // centralizações programáticas não disparam a troca no meio da animação
  const animandoAte = useRef(0);
  const primeiraVez = useRef(true);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = trilho.current?.querySelector<HTMLElement>(`[data-mi="${mesSel}"]`);
    if (!el || !trilho.current) return;
    const alvo = el.offsetLeft - (trilho.current.clientWidth - el.offsetWidth) / 2;
    const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const suave = !primeiraVez.current && !reduzir;
    animandoAte.current = Date.now() + (suave ? 520 : 60);
    trilho.current.scrollTo({ left: alvo, behavior: suave ? "smooth" : "auto" });
    if (!primeiraVez.current && raiz.current) raiz.current.dataset.troca = raiz.current.dataset.troca === "a" ? "b" : "a";
    primeiraVez.current = false;
  }, [mesSel]);

  // conforme a faixa desliza e para, o mês que ficou no centro vira o mês do app
  useEffect(() => {
    const faixa = trilho.current;
    if (!faixa) return;
    let t: number | undefined;
    const aoRolar = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        if (Date.now() < animandoAte.current) return;
        const centro = faixa.scrollLeft + faixa.clientWidth / 2;
        let melhor: number | null = null;
        let menorDist = Infinity;
        faixa.querySelectorAll<HTMLElement>("[data-mi]").forEach((it) => {
          const d = Math.abs(it.offsetLeft + it.offsetWidth / 2 - centro);
          if (d < menorDist) { menorDist = d; melhor = Number(it.dataset.mi); }
        });
        if (melhor !== null && melhor !== mesSel) setMesSel(melhor);
      }, 130);
    };
    faixa.addEventListener("scroll", aoRolar, { passive: true });
    return () => { window.clearTimeout(t); faixa.removeEventListener("scroll", aoRolar); };
  }, [mesSel, setMesSel]);

  const longeDeHoje = hoje !== null && hoje !== undefined && mesSel !== hoje;

  return (
    <div ref={raiz} className="regua-celular regua-vidro sticky top-0 z-30 -mx-4 pt-[env(safe-area-inset-top)]">
      {/* camadas do vidro: blur progressivo, o conteúdo sobe por baixo desfocado */}
      <i aria-hidden className="regua-vidro-camada regua-vidro-camada-1" />
      <i aria-hidden className="regua-vidro-camada regua-vidro-camada-2" />
      <i aria-hidden className="regua-vidro-camada regua-vidro-camada-3" />
      <div ref={trilho} role="tablist" aria-label="meses do plano"
        className="regua-faixa relative z-[1] flex items-center gap-0.5 overflow-x-auto px-[calc(50%-34px)] py-1.5 scrollbar-none">
        {meses.map(mi => {
          const sel = mi === mesSel;
          const { mes, ano } = anoMes(estado, mi);
          return (
            <Fragment key={mi}>
              {mes === 1 && mi > 0 && (
                <span aria-hidden className="regua-ano flex shrink-0 items-center gap-2 px-2 txt-micro font-extrabold tracking-[.09em] text-muted-foreground/80">
                  <i className="h-5 w-px bg-foreground/20" />{ano}
                </span>
              )}
              <button type="button" role="tab" aria-selected={sel} data-mi={mi}
                aria-label={mesLongo(estado, mi) + (mi === hoje ? ", mês de hoje" : "")}
                onClick={() => setMesSel(mi)}
                className={cn(
                  "pressionavel relative flex h-10 w-[68px] shrink-0 snap-center flex-col items-center justify-center rounded-full",
                  "transition-[background-color,color,transform] duration-300",
                  sel ? "scale-105 bg-foreground text-background shadow-lg" : "text-muted-foreground",
                )}>
                <span className="txt-corpo font-semibold capitalize leading-tight">{mesLabel(estado, mi, false)}</span>
                <span className={cn("txt-micro font-semibold leading-tight", sel ? "text-background/60" : "text-muted-foreground/70")}>{ano}</span>
                {mi === hoje && !sel && (
                  <i aria-hidden className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[hsl(var(--primary-ink))]" />
                )}
              </button>
            </Fragment>
          );
        })}
      </div>
      {longeDeHoje && (
        <button type="button" onClick={() => setMesSel(hoje)}
          aria-label={`voltar ao mês atual, ${mesLongo(estado, hoje)}`}
          className="regua-salto pressionavel absolute right-2 top-1/2 z-[2] grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-foreground">
          {hoje > mesSel ? <ChevronsRight size={19} strokeWidth={2.4} aria-hidden /> : <ChevronsLeft size={19} strokeWidth={2.4} aria-hidden />}
        </button>
      )}
    </div>
  );
}
