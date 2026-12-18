// As peças sem JSX da lava dos gráficos (ver lavaSvg.tsx): o id do brilho, o
// preenchimento e a opacidade "meio opaca" da cor de baixo.

import { useId } from "react";

/** id único do brilho deste gráfico, para não colidir com outro na mesma tela */
export function useIdLava(): string {
  return `lava-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/** o preenchimento de brilho de uma forma */
export const brilho = (id: string) => `url(#${id})`;

/** opacidade da cor de baixo: "meio opaca", deixando a luz passar */
export const OPACIDADE_LAVA = 0.86;
