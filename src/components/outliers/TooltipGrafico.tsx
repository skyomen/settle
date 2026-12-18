// Tooltip compartilhada dos gráficos SVG do Settle.
//
// Pedido do dono (28/07): "gráfico estático não me deixa ver os valores". O <title>
// nativo do SVG demora ~1s, some sozinho e não estiliza. Aqui a caixa é do app:
// hairline, fundo de card, números tabulares, e segue o ponteiro.
//
// Três peças que andam juntas:
//   useTooltipGrafico() guarda qual índice está sob o mouse e onde ele está na tela;
//   <FaixasHover>       desenha as faixas invisíveis por índice dentro do SVG;
//   <TooltipGrafico>    pinta a caixa flutuante (em portal, fora de qualquer transform).
//
// ── 60fps (F4) ──────────────────────────────────────────────────────────────
// A versão anterior chamava setState a CADA mousemove: com o ponteiro andando, o
// React re-renderizava a página inteira do gráfico 60 a 120 vezes por segundo, e
// a caixa era posicionada por `left/top` (layout + paint a cada quadro).
//
// A técnica do Lovable (recharts 2.x, `TooltipBoundingBox.js`) é a que está aqui:
//   · a caixa é UMA só, sempre no mesmo lugar do DOM, com `position: fixed` em 0,0;
//   · ela anda por `transform: translate3d(...)`, que é trabalho de compositor,
//     nunca por left/top;
//   · `pointer-events: none` para não roubar o mouse do próprio gráfico;
//   · e o React só re-renderiza quando muda o ÍNDICE (o dado sob o ponteiro),
//     não a cada pixel: recharts faz isso "grudando" na categoria mais próxima.
//
// Aqui o movimento por pixel é aplicado direto no nó, dentro de um
// requestAnimationFrame (um write por quadro, no máximo), e o `setState` só
// dispara quando o índice troca. Medido em `__tests__/TooltipGrafico.render.test.tsx`:
// 60 mousemoves sobre a mesma faixa = 60 renders antes, 1 render depois.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ItemTooltip {
  rotulo: string;
  valor: string;
  /** quadradinho de cor à esquerda (séries por cartão, por exemplo) */
  cor?: string;
}

/** Manípulo imperativo: a caixa se registra aqui e passa a ser movida sem render. */
export interface PontoHover {
  /** índice da faixa sob o ponteiro */
  i: number;
  /** posição do ponteiro na viewport (mutável, lida dentro do rAF) */
  x: number;
  y: number;
  /** nó da caixa, quando montado */
  caixa: HTMLDivElement | null;
  /** id do requestAnimationFrame pendente */
  quadro: number | null;
}

const LARGURA = 250;
const AFASTAMENTO = 16;

/** Posiciona a caixa no nó, sem passar pelo React. */
export function posicionarCaixa(p: PontoHover): void {
  const el = p.caixa;
  if (!el) return;
  const larguraJanela = typeof window === "undefined" ? 1600 : window.innerWidth;
  const alturaJanela = typeof window === "undefined" ? 900 : window.innerHeight;
  const alturaCaixa = el.offsetHeight || 40;
  const x = p.x + AFASTAMENTO + LARGURA > larguraJanela
    ? Math.max(8, p.x - AFASTAMENTO - LARGURA)
    : p.x + AFASTAMENTO;
  const y = p.y + AFASTAMENTO + alturaCaixa > alturaJanela
    ? Math.max(8, p.y - AFASTAMENTO - alturaCaixa)
    : p.y + AFASTAMENTO;
  el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function agendar(p: PontoHover): void {
  if (p.quadro != null) return;
  if (typeof requestAnimationFrame !== "function") {
    posicionarCaixa(p);
    return;
  }
  p.quadro = requestAnimationFrame(() => {
    p.quadro = null;
    posicionarCaixa(p);
  });
}

/**
 * Estado de hover de um gráfico. `indice` é null quando o ponteiro está fora.
 *
 * `aoMover(i)` devolve SEMPRE o mesmo handler para o mesmo `i` (cache), então o
 * React não troca listener de faixa nenhuma entre renders.
 */
export function useTooltipGrafico() {
  const [indice, setIndice] = useState<number | null>(null);
  const ref = useRef<PontoHover>({ i: -1, x: 0, y: 0, caixa: null, quadro: null });
  const cache = useRef(new Map<number, (e: { clientX: number; clientY: number }) => void>());

  const aoMover = useCallback((i: number) => {
    const guardado = cache.current.get(i);
    if (guardado) return guardado;
    const handler = (e: { clientX: number; clientY: number }) => {
      const p = ref.current;
      p.x = e.clientX;
      p.y = e.clientY;
      agendar(p);
      // re-render só quando o DADO muda; o pixel a pixel foi resolvido acima
      if (p.i !== i) {
        p.i = i;
        setIndice(i);
      }
    };
    cache.current.set(i, handler);
    return handler;
  }, []);

  const aoSair = useCallback(() => {
    const p = ref.current;
    if (p.quadro != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(p.quadro);
    p.quadro = null;
    p.i = -1;
    setIndice(null);
  }, []);

  useEffect(() => () => {
    const p = ref.current;
    if (p.quadro != null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(p.quadro);
  }, []);

  const ponto = useMemo<PontoHover | null>(
    () => (indice == null ? null : ref.current),
    [indice],
  );

  return { ponto, indice, aoMover, aoSair };
}

/** A caixa flutuante. Vai em portal no body: nenhum `transform` de card a captura. */
export function TooltipGrafico({ ponto, titulo, itens }: {
  ponto: PontoHover | null;
  titulo: string;
  itens: ItemTooltip[];
}) {
  const caixa = useRef<HTMLDivElement | null>(null);

  // o conteúdo mudou de tamanho: reposiciona antes do paint, sem esperar mousemove
  useEffect(() => {
    if (ponto) posicionarCaixa(ponto);
  });

  if (!ponto || typeof document === "undefined") return null;

  const registrar = (el: HTMLDivElement | null) => {
    caixa.current = el;
    ponto.caixa = el;
    if (el) posicionarCaixa(ponto);
  };

  return createPortal(
    <div
      ref={registrar}
      role="tooltip"
      aria-live="polite"
      aria-atomic="true"
      data-tooltip-grafico=""
      // z-[90] porque o palco da Reunião vive em z-[80] (para cobrir o FAB): com z-50 o
      // cartão existia mas ficava ATRÁS do palco, e foi exatamente o que o dono viu em
      // 02/08 ("o tooltip não saiu nos slides"). O cartão é pointer-events-none e só
      // existe durante o hover, então viver acima de tudo não atrapalha ninguém.
      className="pointer-events-none fixed left-0 top-0 z-[90] rounded-xl bg-card px-3 py-2 shadow-lg hairline"
      style={{ width: LARGURA, willChange: "transform" }}
    >
      <div className="truncate txt-secundario font-semibold">{titulo}</div>
      <ul className="mt-1 space-y-0.5">
        {itens.map((it, k) => (
          <li key={k} className="flex items-center gap-2 txt-secundario leading-[15px]">
            {it.cor && (
              <i className="h-2 w-2 shrink-0 rounded-sm" style={{ background: it.cor }} aria-hidden />
            )}
            <span className="min-w-0 truncate text-muted-foreground">{it.rotulo}</span>
            <span className="nums ml-auto shrink-0 font-semibold">{it.valor}</span>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
}

/**
 * Faixas invisíveis de hover, uma por índice, dentro do SVG. `cx` devolve o centro
 * de cada faixa no sistema do viewBox.
 *
 * SEM `<title>` NATIVO, de propósito (pedido do dono, 02/08: "o cardzinho tem que
 * ser um só e padronizado"). As faixas existem para abrir a caixa da casa; o
 * `<title>` do navegador abria JUNTO dela, branco e minúsculo, e os dois cartões
 * apareciam ao mesmo tempo. Foco e toque abrem a mesma caixa; uma única parada
 * Tab e as setas permitem ler todos os pontos sem atravessar o gráfico inteiro.
 */
export function FaixasHover({ indices, cx, largura, y, altura, aoMover, aoSair, rotuloPonto }: {
  indices: number[];
  cx: (i: number) => number;
  largura: number;
  y: number;
  altura: number;
  aoMover: (i: number) => (e: { clientX: number; clientY: number }) => void;
  aoSair: () => void;
  rotuloPonto?: (i: number) => string;
}) {
  const [indiceFoco, setIndiceFoco] = useState(indices[0]);
  const faixas = useRef(new Map<number, SVGRectElement>());
  const foco = indices.includes(indiceFoco) ? indiceFoco : indices[0];
  const mostrar = (i: number, el: SVGRectElement) => {
    const r = el.getBoundingClientRect();
    aoMover(i)({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  };
  return (
    <g role="group" aria-label="Detalhes do gráfico: use as setas para ler os pontos">
      {indices.map(i => (
        <rect
          key={i}
          ref={el => { if (el) faixas.current.set(i, el); else faixas.current.delete(i); }}
          role="button"
          tabIndex={i === foco ? 0 : -1}
          aria-label={rotuloPonto?.(i) ?? `Ver detalhes do ponto ${indices.indexOf(i) + 1}`}
          className="faixa-grafico"
          x={cx(i) - largura / 2}
          y={y}
          width={largura}
          height={altura}
          fill="transparent"
          style={{ cursor: "crosshair" }}
          onMouseMove={aoMover(i)}
          onMouseLeave={aoSair}
          onFocus={e => { setIndiceFoco(i); mostrar(i, e.currentTarget); }}
          onBlur={aoSair}
          onClick={e => { setIndiceFoco(i); mostrar(i, e.currentTarget); }}
          onKeyDown={e => {
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); aoSair(); return; }
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); mostrar(i, e.currentTarget); return; }
            const pos = indices.indexOf(i);
            const destino = e.key === "Home" ? 0 : e.key === "End" ? indices.length - 1
              : e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(indices.length - 1, pos + 1)
                : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, pos - 1) : null;
            if (destino === null) return;
            e.preventDefault();
            faixas.current.get(indices[destino])?.focus({ preventScroll: true });
          }}
        />
      ))}
    </g>
  );
}
