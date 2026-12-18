// A BARRA DE LAVA (Fase 1b, 11/12): a barra de progresso do app inteiro. O tubo é um
// trilho fosco; dentro, bolhas nas cores da casa derivam devagar (o CSS `.lava` em
// index.css). O LIMITE é sempre um tracejado, o mesmo idioma das linhas de limite dos
// gráficos: enquanto o valor cabe, o tracejado fica no fim do tubo; quando passa, a
// escala cresce, o tracejado entra no tubo e a lava atravessa ele, à vista. Assim o
// fim da barra nunca finge "no limite" quando já passou (o receio de 31/07).
//
// A barra só desenha; quem decide fração, teto e situação é o motor (lerBudget,
// limiteDisponivel) na tela que chama.

import type React from "react";
import { cn } from "@/lib/utils";
import { duracaoAte } from "@/components/outliers/cena";

export type TomLava = "marca" | "passou" | "neutro" | "cor";

export function BarraLava({ valor, limite, hoje, tom = "marca", cor, semLimite, altura = "h-3", className, style }: {
  /** quanto já foi (mesma unidade do limite) */
  valor: number;
  /** o teto; sem teto (0) a barra mostra só a lava cheia até o valor relativo a si mesma */
  limite: number;
  /** marquinha de hoje, de 0 a 1 do tubo do LIMITE (onde o calendário está no ciclo) */
  hoje?: number;
  tom?: TomLava;
  /** a cor da lava quando tom="cor" (a de uma categoria, de um cartão) */
  cor?: string;
  /** barra de comparação (ranking): o "limite" é só a escala, sem tracejado */
  semLimite?: boolean;
  style?: React.CSSProperties;
  altura?: string;
  className?: string;
}) {
  const v = Math.max(valor, 0);
  const escala = Math.max(limite, v, 1e-9);
  const cheio = Math.min(v / escala, 1);
  const posLimite = limite > 0 && !semLimite ? limite / escala : null;
  const marcaHoje = hoje != null && posLimite != null ? hoje * posLimite : null;
  const pct = (f: number) => `${(f * 100).toFixed(1)}%`;
  const ate = cheio > 0 ? Math.max(cheio, 0.03) : 0;
  // no celular a lava enche na velocidade da casa (cena.ts): a duração é proporcional
  // ao quanto ela vai encher, e uma cabeça de luz corre na frente
  const ritmo = { "--lava-dur": `${duracaoAte(ate)}ms`, "--ate": pct(ate) } as React.CSSProperties;
  return (
    <div className={cn("lava-trilho", altura, className)} role="presentation" data-tom={tom} style={ritmo}>
      {/* sempre no DOM, mesmo vazia: zero é uma leitura, não ausência de barra */}
      <div className="lava" data-situacao={tom === "marca" ? "folga" : tom}
        style={{ width: pct(ate), ...(cor ? { "--lava-cor": cor } as React.CSSProperties : {}), ...style }} />
      {ate > 0 && <span aria-hidden className="lava-cabeca" />}
      {posLimite != null && (
        <span aria-hidden className={cn("lava-limite", posLimite >= 0.999 && "lava-limite-fim")}
          style={{ left: pct(posLimite) }} data-testid="lava-limite" />
      )}
      {marcaHoje != null && marcaHoje > 0 && marcaHoje < posLimite! && (
        <span aria-hidden className="lava-hoje" style={{ left: pct(marcaHoje) }} />
      )}
    </div>
  );
}
