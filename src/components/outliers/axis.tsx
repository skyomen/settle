// Peças compartilhadas dos gráficos SVG do Settle.
// As 3 telas com gráfico (Visão Geral, Fluxo de Caixa, Parcelas) desenhavam a mesma
// grade e o mesmo gradiente cada uma por conta própria. Aqui fica a versão única.
// As faixas de hover e a caixa de tooltip moram em TooltipGrafico.tsx.

import { fmtCompact } from "@/lib/outliers";

/** Estilo do texto dos eixos: o mesmo em todos os gráficos. */
export const EIXO = { fontSize: 10.5, fill: "hsl(var(--muted-foreground))" } as const;

/** n+1 valores igualmente espaçados de `lo` a `hi` (as linhas de grade do eixo Y). */
export function ticks(lo: number, hi: number, n = 4): number[] {
  const out: number[] = [];
  for (let t = 0; t <= n; t++) out.push(lo + ((hi - lo) * t) / n);
  return out;
}

/**
 * "R$ 4,5k" · "R$ 950": o ÚNICO formato de eixo monetário do app (auditoria, item 9).
 * Delegar para o fmtCompact do motor garante que eixo, régua de meses e chips
 * escrevam dinheiro do mesmo jeito em todas as telas.
 */
export function compacto(v: number): string {
  return fmtCompact(v);
}

/** Linhas de grade horizontais + rótulo à esquerda. `valores` já vem calculado
 *  pelo gráfico para preservar exatamente a aritmética de cada escala. */
export function GradeY({ valores, py, W, L, R, fmt = compacto }: {
  valores: number[];
  py: (v: number) => number;
  W: number; L: number; R: number;
  fmt?: (v: number) => string;
}) {
  return (
    <>
      {valores.map((t, k) => (
        <g key={k}>
          <line x1={L} x2={W - R} y1={py(t)} y2={py(t)} stroke="hsl(var(--border))" strokeWidth={1} />
          <text x={L - 7} y={py(t) + 3.5} textAnchor="end" style={EIXO}>{fmt(t)}</text>
        </g>
      ))}
    </>
  );
}

/** Gradiente vertical sob a curva de área.
 *  `id` precisa ser único no documento: cada gráfico passa o seu. */
export function DefsGradienteArea({ id, cor = "hsl(var(--primary))", opacidade = 0.18 }: {
  id: string; cor?: string; opacidade?: number;
}) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={cor} stopOpacity={opacidade} />
        <stop offset="100%" stopColor={cor} stopOpacity={0} />
      </linearGradient>
    </defs>
  );
}
