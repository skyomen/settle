// Régua do tempo v3 (spec 29/07) na pele V2 (SPEC-REGUA-V2.md, 07/08): a régua
// nasce ancorada no MÊS VIGENTE e cada aba conta em que estado o mês está.
//
// - FECHADO: placa assentada, selo de check no mint e o valor passa a ser a SOBRA
//   REAL do snapshot, não a projetada. Mês reaberto volta a ser mês comum.
// - VIGENTE: aceso no gradiente da marca, com anel. Segue aceso mesmo quando a
//   régua está parada noutro mês: é o "você está aqui" do plano.
// - COMUM (futuro, ou passado sem execução): neutro, com o valor projetado.
// - SELECIONADO: o MESMO gradiente do vigente, mais anel e uma leve elevação.
//
// Em cima disso, dois avisos: a aba do mês vigente PULSA quando o ritual está
// pronto (tudo tickado e a diferença resolvida) e a de um mês que ficou para trás
// aberto ganha um ponto âmbar. Nada fecha sozinho: o clique é do dono.
//
// A PELE V2 troca pílulas flutuantes por ABAS sobre um TRILHO. Duas linhas: a faixa
// em cima, o "voltar para hoje" embaixo em altura reservada. O que a pele NÃO muda
// é o que a régua declara: `data-mes`, `data-on`, `data-estado`, `data-aberto` e
// `data-pronto` continuam iguais, porque é por eles que os QA leem esta tela.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, LocateFixed } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useOutliers } from "@/contexts/OutliersContext";
import { anoMes, fmtBRL, fmtCompact, mesIndexHoje, mesLabel, mesLongo, resumoMes } from "@/lib/outliers";
import { execucaoDoMes, fechamentoVigente, mesVigente } from "@/lib/fechamento";
import {
  dataCurta, mesesAbertosAtras, prontoParaFechar, SeloFechado,
} from "@/components/outliers/fechamentoUI";
import { cn } from "@/lib/utils";

type AnoNaRegua = { ano: number; idx: number };

/**
 * Salto por ano: atalho de desktop; no mobile a régua já rola com o dedo.
 *
 * O `data-testid` mora NO GATILHO, nunca numa div em volta (spec §7). Envolver o
 * `PopoverTrigger` tira o botão do flex da linha 1, e aí o `self-end` passa a se
 * medir contra a div em vez das abas: o ano desalinha da base do trilho.
 */
function SeletorAno({ ano, anos, onAno }: {
  ano: number;
  anos: AnoNaRegua[];
  onAno: (idx: number) => void;
}) {
  const [aberto, setAberto] = useState(false);

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" data-testid="stepper-ano"
          aria-label={`selecionar ano, atual ${ano}`} aria-haspopup="listbox"
          className="aba-regua-esfumada mb-3 hidden min-h-[44px] min-w-[58px] shrink-0 items-center justify-center gap-1 self-end rounded-t-xl border-x border-t border-border/40 bg-card/40 px-2.5 pb-2 pt-2 transition-colors hover:bg-card/70 sm:inline-flex">
          <span className="relative z-[1] inline-flex items-center gap-1">
            <span className="nums txt-secundario font-semibold leading-none tabular-nums">{ano}</span>
            <ChevronDown size={12} strokeWidth={2} className="shrink-0 text-muted-foreground" aria-hidden />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-auto min-w-[7rem] p-2">
        <p className="eyebrow px-1 pb-1.5 txt-micro">ir para o ano</p>
        <div role="listbox" aria-label="anos do plano" className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
          {anos.map(a => (
            <button key={a.ano} type="button" role="option" aria-selected={a.ano === ano}
              onClick={() => { onAno(a.idx); setAberto(false); }}
              className={cn(
                "nums rounded-lg px-3 py-1.5 text-left txt-corpo font-medium transition-colors",
                a.ano === ano ? "bg-primary/15 text-primary" : "text-foreground hover:bg-accent",
              )}>
              {a.ano}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function MonthStrip() {
  const { estado, mesSel, setMesSel } = useOutliers();
  const scroll = useRef<HTMLDivElement>(null);
  const trilho = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState({ left: 0, width: 0 });
  // Hoje fora do horizonte (plano ainda por começar, ou já todo no passado) ancora
  // no mês zero, o mesmo fallback do resto do app.
  const hoje = mesIndexHoje(estado) ?? 0;
  // O "você está aqui" deixou de ser o calendário puro: fechado o mês de hoje, o posto
  // passa ao primeiro mês aberto (pedido dele, 23/08). O ponto âmbar do passado continua
  // olhando o calendário: mês atrás de hoje é passado, fechado ou não.
  const vigenteIdx = mesVigente(estado);

  /**
   * Âncora "dois antes": alinha o (selecionado − 2) à esquerda, para a faixa abrir
   * mostrando jun · jul · ago quando ago está ativo. O passado imediato é o que dá
   * contexto; o futuro rola à direita quando for procurado.
   *
   * `scrollLeft` direto, e não `scrollIntoView`: este último arrasta os ancestrais
   * junto e faz a página pular na vertical ao abrir. A suavidade vem do CSS
   * (`scroll-smooth`), que o prefers-reduced-motion já desliga sozinho.
   */
  const ancorar = useCallback(() => {
    const cx = scroll.current;
    if (!cx) return;
    const abas = cx.querySelectorAll<HTMLElement>("[data-mes]");
    let selIdx = -1;
    abas.forEach((a, i) => { if (a.getAttribute("data-on") === "1") selIdx = i; });
    if (selIdx < 0) return;
    cx.scrollLeft = Math.max(0, abas[Math.max(0, selIdx - 2)].offsetLeft - 4);
  }, []);

  useEffect(() => {
    ancorar();
    const id = requestAnimationFrame(() => ancorar());
    return () => cancelAnimationFrame(id);
  }, [ancorar, mesSel]);

  /**
   * O thumb persegue a aba selecionada. Ele vive DENTRO do trilho, que por sua vez
   * vive dentro do conteúdo que rola: preso à viewport do scroll, o indicador se
   * perderia da aba assim que a faixa rolasse.
   *
   * O `setTimeout(320)` cobre o fim do scroll suave, que não emite evento próprio.
   */
  useEffect(() => {
    const cx = scroll.current;
    const trilhoEl = trilho.current;
    if (!cx || !trilhoEl) return;

    const atualizar = () => {
      const alvo = trilhoEl.querySelector<HTMLElement>("[data-on='1']");
      if (!alvo) return;
      setInd({ left: alvo.offsetLeft, width: alvo.offsetWidth });
    };

    atualizar();
    const raf = requestAnimationFrame(atualizar);
    const fimDoSuave = window.setTimeout(atualizar, 320);
    cx.addEventListener("scroll", atualizar, { passive: true });
    window.addEventListener("resize", atualizar);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(fimDoSuave);
      cx.removeEventListener("scroll", atualizar);
      window.removeEventListener("resize", atualizar);
    };
  }, [mesSel, estado]);

  // Porta de entrada de cada ano do horizonte: janeiro, ou o primeiro mês
  // disponível quando o ano começa no meio (o ano de partida do plano).
  const anos = useMemo(() => {
    const primeiro = new Map<number, number>();
    for (let mi = 0; mi < estado.config.totalMeses; mi++) {
      const { ano } = anoMes(estado, mi);
      if (!primeiro.has(ano)) primeiro.set(ano, mi);
    }
    return [...primeiro.entries()].map(([ano, idx]) => ({ ano, idx }));
  }, [estado]);

  const anoSel = anoMes(estado, mesSel).ano;
  const abertos = useMemo(() => new Set(mesesAbertosAtras(estado, hoje)), [estado, hoje]);
  const convida = useMemo(() => prontoParaFechar(estado, vigenteIdx), [estado, vigenteIdx]);

  // Uma parada Tab para o horizonte inteiro: as setas exploram os meses sem
  // obrigar quem usa teclado a atravessar cinco anos antes de chegar à tarefa.
  const selecionarPeloTeclado = (mi: number, tecla: string) => {
    const ultimo = estado.config.totalMeses - 1;
    const destino = tecla === "Home" ? 0 : tecla === "End" ? ultimo
      : tecla === "ArrowLeft" ? Math.max(0, mi - 1)
        : tecla === "ArrowRight" ? Math.min(ultimo, mi + 1) : null;
    if (destino === null) return false;
    setMesSel(destino);
    trilho.current?.querySelector<HTMLButtonElement>(`[data-mes="${destino}"]`)?.focus({ preventScroll: true });
    return true;
  };

  return (
    <div className="month-ruler-glass sticky top-0 z-30 -mx-4 px-4 py-2 md:-mx-5 md:px-5 xl:-mx-6 xl:px-6">
      {/* Linha 1: setas + faixa + ano, alinhados pela BASE das abas */}
      <div className="flex items-end gap-1.5">
        <button type="button" aria-label="mês anterior" disabled={mesSel === 0} onClick={() => setMesSel(mesSel - 1)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40 sm:h-9 sm:w-9">
          <ChevronLeft size={17} strokeWidth={1.75} />
        </button>
        <div className="relative min-w-0 flex-1">
          <div ref={scroll} data-regua-scroll className="no-scrollbar overflow-x-auto scroll-smooth">
            <div ref={trilho} role="group" aria-label="Meses do plano: use as setas para selecionar" className="relative flex items-end gap-1 pb-3 pt-1">
              {Array.from({ length: estado.config.totalMeses }, (_, mi) => {
                const on = mi === mesSel;
                const { mes } = anoMes(estado, mi);
                const fech = fechamentoVigente(execucaoDoMes(estado, mi));
                const vigente = !fech && mi === vigenteIdx;
                const aberto = !fech && abertos.has(mi);
                const pulsa = vigente && convida;
                // o posto tem a frase certa em cada caso: no mês do calendário ele é "o
                // mês de hoje"; fechado o de hoje, o seguinte assume como "em execução"
                const papelDoVigente = mi === hoje ? "o mês de hoje" : "o mês em execução";
                // mês fechado mostra o que ACONTECEU; os outros, o que o plano prevê
                const valor = fech ? fech.resumo.sobra : resumoMes(estado, mi).sobra;
                const dica = fech
                  ? `fechado em ${dataCurta(fech.em)}, sobra real ${fmtBRL(fech.resumo.sobra)}`
                  : pulsa ? `${mesLongo(estado, mi)} está pronto para fechar`
                    : vigente ? `${mesLongo(estado, mi)}, ${papelDoVigente}`
                      : aberto ? `${mesLongo(estado, mi)} ficou aberto`
                        : undefined;
                return (
                  <Fragment key={mi}>
                    {mes === 1 && (
                      <span className="eyebrow mb-2 shrink-0 self-end px-1">
                        {anoMes(estado, mi).ano}
                      </span>
                    )}
                    <button type="button" data-on={on ? "1" : undefined} onClick={() => setMesSel(mi)}
                      tabIndex={on ? 0 : -1}
                      aria-pressed={on}
                      aria-label={`${mesLongo(estado, mi)}, ${fech ? "fechado, sobra realizada" : "sobra projetada"} ${fmtBRL(valor)}${vigente ? `, ${papelDoVigente}` : aberto ? ", em aberto" : ""}`}
                      onKeyDown={e => { if (selecionarPeloTeclado(mi, e.key)) e.preventDefault(); }}
                      data-mes={mi}
                      data-estado={fech ? "fechado" : vigente ? "vigente" : "comum"}
                      data-aberto={aberto ? "1" : undefined}
                      data-pronto={pulsa ? "1" : undefined}
                      title={dica}
                      className={cn(
                        "aba-regua-esfumada flex min-h-11 min-w-[76px] shrink-0 flex-col items-center rounded-t-xl border-x border-t px-2.5 pb-2 pt-2 transition-all duration-300",
                        fech ? "pilula-fechada opacity-80"
                          : vigente || on ? "pilula-vigente"
                            : "border-border/40 bg-card/40 hover:bg-card/70",
                        on && "ring-2 ring-primary/55 -translate-y-0.5 shadow-md",
                        pulsa && "pulso-convite",
                      )}>
                      <span className={cn(
                        "flex items-center justify-center gap-1 txt-secundario leading-tight",
                        vigente ? "font-bold text-foreground"
                          : on ? "font-semibold text-foreground" : "text-muted-foreground",
                      )}>
                        {mesLabel(estado, mi, false)}
                        {fech && <SeloFechado />}
                        {aberto && (
                          <i aria-label="mês passado em aberto"
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ background: "hsl(var(--warning))" }} />
                        )}
                        {vigente && (
                          <span className="sr-only">{mi === hoje ? "mês atual" : "mês em execução"}</span>
                        )}
                      </span>
                      <span className={cn("nums block txt-micro font-semibold leading-tight",
                        valor >= 0 ? "text-pos" : "text-neg")}>
                        {fmtCompact(valor, true)}
                      </span>
                    </button>
                  </Fragment>
                );
              })}
              <div aria-hidden className="trilho-fundo pointer-events-none absolute bottom-0 left-0 right-0 rounded-full" />
              <div aria-hidden data-testid="trilho-thumb"
                className="trilho-thumb pointer-events-none absolute bottom-0 rounded-full"
                style={{ left: ind.left, width: ind.width }} />
            </div>
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8"
            style={{ background: "linear-gradient(to right, hsl(var(--background) / .9), transparent)" }} />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8"
            style={{ background: "linear-gradient(to left, hsl(var(--background) / .9), transparent)" }} />
        </div>
        <button type="button" aria-label="próximo mês" disabled={mesSel >= estado.config.totalMeses - 1} onClick={() => setMesSel(mesSel + 1)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40 sm:h-9 sm:w-9">
          <ChevronRight size={17} strokeWidth={1.75} />
        </button>

        <SeletorAno ano={anoSel} anos={anos} onAno={setMesSel} />
      </div>

      {/* Linha 2: volta para hoje. O CONTAINER SAI SEMPRE, visível ou não, e é isso
          que impede a linha 1 de pular quando a régua entra e sai do mês vigente.
          Quem some é só o botão, e o `data-testid` mora nele. */}
      <div className="mt-1 flex min-h-[22px] items-center justify-center">
        {mesSel !== vigenteIdx && (
          <button type="button" data-testid="voltar-hoje" onClick={() => setMesSel(vigenteIdx)}
            aria-label={`voltar para ${mesLongo(estado, vigenteIdx)}, ${vigenteIdx === hoje ? "o mês de hoje" : "o mês em execução"}`}
            className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 txt-micro font-medium text-primary/90 transition-colors hover:bg-primary/15 hover:text-primary">
            <LocateFixed size={11} aria-hidden />
            {vigenteIdx === hoje ? "voltar para hoje" : "voltar para o mês em execução"}
          </button>
        )}
      </div>
    </div>
  );
}
