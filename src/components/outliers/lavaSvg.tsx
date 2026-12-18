// A LAVA NOS GRÁFICOS SVG (11/12): a mesma ideia da BarraLava, para rosca, anel e
// barras verticais, que não têm pseudo-elemento. Cada forma ganha uma CAMADA DE BRILHO
// por cima, com a mesma geometria, pintada por um gradiente de faixas de luz que gira
// (rosca e anel) ou corre (barras) devagar. A cor de baixo continua sendo a do dado,
// um pouco translúcida; o brilho que passa é o que dá a sensação de matéria viva.
// Gradiente animado custa pouco (nada de filtro por quadro). Com movimento reduzido o
// brilho fica parado.


function prefereMenosMovimento(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * `giro`: faixas que rodam em volta do centro (rosca, anel). Sem giro, as faixas sobem
 * e descem pela barra, como cera que flutua.
 */
export function DefsLava({ id, giro = false, segundos = 9 }: { id: string; giro?: boolean; segundos?: number }) {
  const mover = !prefereMenosMovimento();
  return (
    <defs>
      <linearGradient id={id} gradientUnits="objectBoundingBox" spreadMethod="reflect"
        x1="0" y1="0" x2={giro ? "1" : "0"} y2={giro ? "0.6" : "0.7"}>
        <stop offset="0" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.28" stopColor="#fff" stopOpacity="0.38" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0.04" />
        <stop offset="0.74" stopColor="#fff" stopOpacity="0.26" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
        {mover && (giro
          ? <animateTransform attributeName="gradientTransform" type="rotate"
              values="0 .5 .5;360 .5 .5" dur={`${segundos}s`} repeatCount="indefinite" />
          : <animateTransform attributeName="gradientTransform" type="translate"
              values="0 0;0 .7;0 0" dur={`${segundos}s`} repeatCount="indefinite" />)}
      </linearGradient>
    </defs>
  );
}
