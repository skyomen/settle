// O RITMO DA CASA (Fase 1b). O carregamento dos gráficos estava rápido demais: tudo
// tem que crescer num padrão só no app, o mesmo dos pontinhos do mês a mês.
//
// O padrão, escrito como regra para valer em toda peça que cresce no celular:
// 1. VELOCIDADE CONSTANTE, NÃO DURAÇÃO CONSTANTE. Atravessar um gráfico de ponta a ponta
//    leva TRAVESSIA ms, em ritmo linear; uma barra de 30% chega em 30% desse tempo. É
//    assim que o mês a mês anda (o cometa não acelera nem freia), e é por isso que tudo
//    parece obedecer à mesma física.
// 2. UM COMETA NA FRENTE. O que cresce tem uma cabeça de luz no ponto que está nascendo,
//    e ela se apaga ao chegar.
// 3. A ZONA PRIMEIRO, O GRÁFICO DEPOIS. O gráfico começa quando a zona dele já surgiu
//    na cascata da tela (o --ordem que o palco do MainLayout dá a cada zona).
// Quem pede menos movimento recebe tudo pronto, sem um quadro de animação.
//
// Só o celular anda neste ritmo (o CSS mora sob `.imersao`); o computador segue igual.

import { useLayoutEffect, type RefObject } from "react";
import { prefereMenosMovimento } from "@/components/outliers/useDesenhoDeEntrada";

/** atravessar um gráfico inteiro: o mesmo passo dos doze meses da Rota do ano */
export const TRAVESSIA = 2800;
/** a distância entre uma zona e a próxima na cascata da tela */
export const DEGRAU = 80;
/** a etapa 1 da tela: os campos chegam embaçados, com o brilho de carregamento */
export const ETAPA_CAMPOS = 620;
/** o gráfico espera a própria zona se revelar (etapa 2) */
export const ESPERA_DO_GRAFICO = 360;

/**
 * QUANDO A PEÇA COMEÇA: depois das duas etapas da tela, na vez da sua zona; dentro de uma
 * folha, logo depois da cascata do miolo. A mesma conta do --espera-do-grafico do CSS.
 */
export function esperaDaPeca(el: Element): number {
  if (el.closest(".folha-miolo")) return 380;
  return ETAPA_CAMPOS + ordemDaZona(el) * DEGRAU + ESPERA_DO_GRAFICO;
}

/** em que posição da cascata está a zona deste elemento (0 fora do palco) */
export function ordemDaZona(el: Element): number {
  const v = parseInt(getComputedStyle(el).getPropertyValue("--ordem"), 10);
  return Number.isFinite(v) ? v : 0;
}

/**
 * QUANTO DURA A CENA de uma tela: a última zona revelada mais uma travessia inteira, com
 * folga. Enquanto ela dura, o `main` leva [data-cena] (MainLayout).
 */
export const FIM_DA_CENA = ETAPA_CAMPOS + 8 * DEGRAU + ESPERA_DO_GRAFICO + TRAVESSIA + 600;

/**
 * true quando a peça está numa tela do celular que ainda está entrando (ou numa folha) e o
 * movimento é bem-vindo. Depois da cena, o que monta ou muda de lugar (troca de mês, linha
 * que reordena) aparece direto e só desliza: renascer do zero, esperando a cena de novo,
 * era o que o revisor de movimento pegou nas barras dos Budgets (13/12).
 */
export function emCena(el: Element | null): el is Element {
  return !!el && !!el.closest(".imersao[data-cena], .folha-miolo") && !prefereMenosMovimento();
}

/**
 * O COMETA NUMA CURVA: a cabeça de luz corre o traço em ritmo linear no eixo X (o tempo
 * do gráfico), procurando no próprio <path> o ponto daquele X. Escreve o transform direto
 * no elemento, sem render do React por quadro. A revelação da curva é do CSS
 * (`.imersao .curva-de-lava`), com a mesma conta de atraso e a mesma TRAVESSIA.
 */
export function useCometaNaCurva(
  caixa: RefObject<HTMLElement>, traco: RefObject<SVGPathElement>, cabeca: RefObject<SVGGElement>, assinatura: string,
) {
  useLayoutEffect(() => {
    const c = caixa.current, p = traco.current, h = cabeca.current;
    if (!emCena(c) || !p || !h || typeof p.getTotalLength !== "function") return;
    let total = 0, x0 = 0, x1 = 0;
    try {
      total = p.getTotalLength();
      x0 = p.getPointAtLength(0).x;
      x1 = p.getPointAtLength(total).x;
    } catch { return; }
    if (!total) return;
    // o ponto do traço que está no X pedido (o traço só anda para a direita)
    const noX = (x: number) => {
      let a = 0, b = total;
      for (let k = 0; k < 18; k++) {
        const m = (a + b) / 2;
        if (p.getPointAtLength(m).x < x) a = m; else b = m;
      }
      return p.getPointAtLength(b);
    };
    // o trecho sólido pode acabar antes do fim do gráfico: a travessia é do gráfico inteiro
    const svg = p.ownerSVGElement;
    const vb = svg?.viewBox.baseVal;
    const largura = vb && vb.width ? vb.width : x1;
    const xIni = x0, xFim = largura - x0;
    // a ordem da zona só existe depois que o palco do MainLayout é marcado, o que acontece
    // depois deste efeito (o do filho roda antes) e antes do primeiro quadro: por isso o
    // atraso é lido no primeiro quadro. O CSS faz a mesma conta sozinho para a revelação.
    let raf = 0, t0 = 0;
    const passo = (agora: number) => {
      if (!t0) t0 = agora + esperaDaPeca(c);
      const t = (agora - t0) / TRAVESSIA;
      if (t < 0) { raf = requestAnimationFrame(passo); return; }
      const x = xIni + Math.min(t, 1) * (xFim - xIni);
      const pt = noX(Math.min(x, x1));
      const some = x > x1 ? Math.max(0, 1 - (x - x1) / 30) : 1;
      h.setAttribute("transform", `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
      h.style.opacity = String(t >= 1 ? 0 : Math.min(1, t * 12) * some);
      if (t < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [caixa, traco, cabeca, assinatura]);
}

/** a duração de uma barra que vai até a fração `f` do tubo, na velocidade da casa */
export function duracaoAte(f: number): number {
  return Math.round(Math.max(f, 0.12) * TRAVESSIA);
}
