// A CURVA DE LAVA (Fase 1b, 12/12): nasceu no Fluxo de caixa do celular e virou peça da
// casa quando Parcelas precisou da mesma linguagem. A área sob a linha é a lava de
// `.lava-curva` (index.css) recortada pelo próprio desenho; a linha brilha, o fundo tem
// a grade de pontos e o ponto vivo respira. Toca com o dedo: arrastar escolhe o ponto,
// soltar devolve; setas e Esc pelo teclado. Quem hospeda decide o que o toque mostra.

import { useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { usePrivacidade } from "@/components/inicio/Privacidade";
import { cn } from "@/lib/utils";
import { useCometaNaCurva } from "@/components/outliers/cena";

/** a máscara de um desenho: o SVG da área, cheio, em data URI esticado à caixa */
function mascaraDe(d: string, W: number, H: number): CSSProperties {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H}' preserveAspectRatio='none'><path d='${d}' fill='black'/></svg>`;
  const url = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  return { WebkitMaskImage: url, maskImage: url };
}

/**
 * A CURVA DE LAVA que se toca. Área de lava recortada pelo desenho (sólida até
 * `solidoAte`, fraca depois), linha com brilho (tracejada no que falta), grade de pontos
 * no fundo, o hoje com um ponto que respira, o fundo marcado e o mês escolhido.
 * Arrastar escolhe o ponto sob o dedo; as setas do teclado fazem o mesmo, e o Esc solta.
 */
export function CurvaDeLava({ valores, inicio, marcasX, margem = 8, altura = 150, solidoAte, hoje, destaque, marcado, tocado, aoTocar, rotulo, textoDoPonto, className }: {
  valores: number[];
  /** o primeiro índice que se pode tocar (a curva do dia começa no dia 1, o índice 0 é a abertura) */
  inicio: number;
  marcasX: { i: number; texto: string }[];
  margem?: number;
  altura?: number;
  solidoAte?: number | null;
  hoje?: number | null;
  destaque?: { i: number; cor: string };
  marcado?: number;
  tocado: number | null;
  aoTocar: (i: number | null) => void;
  rotulo: string;
  textoDoPonto: (i: number) => string;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const caixa = useRef<HTMLDivElement>(null);
  const arrastando = useRef(false);
  const tracoSolido = useRef<SVGPathElement>(null);
  const cabeca = useRef<SVGGElement>(null);
  const { oculto } = usePrivacidade();
  const W = 390, H = altura, L = margem, R = margem, T = 22, B = 26;
  const n = valores.length;
  const lo = Math.min(0, ...valores);
  const hi = Math.max(0, ...valores) || 1;
  const px = (i: number) => L + (i * (W - L - R)) / Math.max(n - 1, 1);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  const base = py(Math.max(lo, 0));
  const traco = (de: number, ate: number) =>
    valores.slice(de, ate + 1).map((v, k) => `${k ? "L" : "M"}${px(de + k).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
  const area = (de: number, ate: number) =>
    `${traco(de, ate)} L${px(ate).toFixed(1)},${base.toFixed(1)} L${px(de).toFixed(1)},${base.toFixed(1)} Z`;
  const fimSolido = solidoAte == null ? n - 1 : Math.min(Math.max(solidoAte, 0), n - 1);
  const temFuturo = fimSolido < n - 1;
  const assinatura = valores.join(",");
  // no celular a curva cresce no ritmo da casa, com o cometa na frente (cena.ts)
  useCometaNaCurva(caixa, tracoSolido, cabeca, assinatura);

  const indiceDe = (x: number) => {
    const r = caixa.current?.getBoundingClientRect();
    if (!r || r.width === 0) return inicio;
    const u = ((x - r.left) / r.width) * W;
    return Math.min(Math.max(Math.round(((u - L) / (W - L - R)) * (n - 1)), inicio), n - 1);
  };
  const aoDescer = (e: PointerEvent<HTMLDivElement>) => {
    arrastando.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    aoTocar(indiceDe(e.clientX));
  };
  const aoMover = (e: PointerEvent<HTMLDivElement>) => { if (arrastando.current) aoTocar(indiceDe(e.clientX)); };
  const aoSoltar = () => { arrastando.current = false; aoTocar(null); };
  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    const atual = tocado ?? (hoje ?? marcado ?? inicio);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      aoTocar(Math.min(Math.max(atual + (e.key === "ArrowRight" ? 1 : -1), inicio), n - 1));
    } else if (e.key === "Escape") aoTocar(null);
  };
  const agora = tocado ?? hoje ?? marcado ?? n - 1;
  const vivo = tocado ?? hoje ?? marcado;

  return (
    <div ref={caixa} className={cn("curva-de-lava relative touch-pan-y select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      style={{ aspectRatio: `${W} / ${H}` }}
      role="slider" tabIndex={0} aria-label={rotulo}
      aria-valuemin={inicio} aria-valuemax={n - 1} aria-valuenow={agora}
      aria-valuetext={oculto ? "valor oculto" : textoDoPonto(agora)}
      onPointerDown={aoDescer} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoSoltar}
      onKeyDown={aoTeclar} onBlur={() => aoTocar(null)}>
      <div className="grade-de-pontos" aria-hidden style={{ top: `${(T / H) * 100}%`, bottom: `${(B / H) * 100}%` }} />
      {/* a lava: o que já aconteceu forte, o que falta fraco; a chave força a varredura de entrada a cada troca */}
      <div key={`s${assinatura}`} className="lava-curva" aria-hidden style={mascaraDe(area(0, fimSolido), W, H)} />
      {temFuturo && (
        <div key={`f${assinatura}`} className="lava-curva" data-futuro aria-hidden
          style={{ ...mascaraDe(area(fimSolido, n - 1), W, H), ["--atraso" as string]: "220ms" }} />
      )}

      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <defs>
          <filter id={`brilho${id}`} x="-10%" y="-50%" width="120%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id={`cometa${id}`} x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="4" /></filter>
        </defs>
        {lo < 0 && (
          <line x1={L} x2={W - R} y1={py(0)} y2={py(0)} stroke="hsl(var(--negative))" strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
        )}
        <path ref={tracoSolido} d={traco(0, fimSolido)} fill="none" stroke="hsl(var(--primary))" strokeWidth={2.5}
          strokeLinejoin="round" strokeLinecap="round" filter={`url(#brilho${id})`} />
        {temFuturo && (
          <path d={traco(fimSolido, n - 1)} fill="none" stroke="hsl(var(--primary))" strokeWidth={2} strokeDasharray="2 5"
            strokeLinecap="round" opacity={0.85} />
        )}

        {hoje != null && (
          <g>
            <line x1={px(hoje)} x2={px(hoje)} y1={T - 4} y2={H - B}
              stroke="hsl(var(--foreground))" strokeWidth={1} strokeDasharray="1 4" strokeLinecap="round" opacity={0.6} />
            <text x={px(hoje)} y={T - 9} textAnchor="middle" style={{ fontSize: 11, fontWeight: 600, fill: "hsl(var(--foreground))" }}>hoje</text>
          </g>
        )}
        {destaque && valores[destaque.i] != null && tocado == null && (
          <circle cx={px(destaque.i)} cy={py(valores[destaque.i])} r={4} style={{ fill: destaque.cor, stroke: "hsl(var(--background))", strokeWidth: 2 }} />
        )}
        {marcado != null && valores[marcado] != null && tocado == null && (
          <line x1={px(marcado)} x2={px(marcado)} y1={T - 4} y2={H - B}
            stroke="hsl(var(--primary))" strokeWidth={1} strokeDasharray="1 4" strokeLinecap="round" opacity={0.7} />
        )}
        {tocado != null && valores[tocado] != null && (
          <line x1={px(tocado)} x2={px(tocado)} y1={T - 8} y2={H - B} stroke="hsl(var(--foreground))" strokeWidth={1} opacity={0.4} />
        )}
        {vivo != null && valores[vivo] != null && (
          <g>
            {tocado == null && <circle className="ponto-vivo" cx={px(vivo)} cy={py(valores[vivo])} r={4} fill="hsl(var(--primary))" />}
            <circle cx={px(vivo)} cy={py(valores[vivo])} r={tocado != null ? 6 : 4.5}
              style={{ fill: "hsl(var(--primary))", stroke: "hsl(var(--background))", strokeWidth: 2.5, filter: "drop-shadow(0 0 6px hsl(var(--primary) / .9))" }} />
          </g>
        )}

        {marcasX.map(m => {
          // as pontas encostam na borda em vez de cortar o rótulo ao meio
          const x = px(m.i);
          const ancora = x < L + 18 ? "start" : x > W - R - 18 ? "end" : "middle";
          return (
            <text key={m.i} x={ancora === "start" ? L : ancora === "end" ? W - R : x} y={H - 7} textAnchor={ancora}
              style={{ fontSize: 11, fill: "hsl(var(--muted-foreground))", fontVariantNumeric: "tabular-nums" }}>{m.texto}</text>
          );
        })}
        {/* o cometa da entrada: só anda no celular, e se apaga ao chegar */}
        <g ref={cabeca} style={{ opacity: 0 }} pointerEvents="none">
          <circle r={10} fill="hsl(var(--primary))" opacity={0.5} filter={`url(#cometa${id})`} />
          <circle r={3.4} fill="white" />
        </g>
      </svg>
    </div>
  );
}
