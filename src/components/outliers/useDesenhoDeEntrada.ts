// GRÁFICOS VIVOS (RF-C, item 2 do spec 29/07): UM hook rege a entrada de todos os
// gráficos do Settle. A mecânica é a mais barata possível: o primeiro paint sai no
// ESTADO RECOLHIDO (curva escondida via stroke-dashoffset, área transparente, barra
// com scaleY 0) e, dois quadros depois, o hook libera o estado final e a transição
// CSS desenha tudo no compositor: só transform/opacity/dash, zero layout, 60fps.
//
// `assinatura` é o retrato do dado desenhado (troca de mês = assinatura nova): quando
// ela muda, o gráfico recolhe NO ATO (sem transição de volta) e desenha de novo.
// Com prefers-reduced-motion o hook devolve `animar: false` e nada anima: os helpers
// de estilo pintam o estado final direto, sem transição nenhuma.
//
// Os tooltips seguem vivos durante o desenho: as faixas de hover são estáticas e
// nenhum helper daqui mexe em pointer-events.

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";

/** Cadência contemplativa (pedido do dono, 29/07: "quero ver ele desenhando"):
 *  o traço leva 1400ms e o resto acompanha em camadas, sem virar lentidão de UI. */
export const DURACAO_DESENHO = 1400;
export const EASE_DESENHO = "cubic-bezier(0.33, 1, 0.68, 1)";

/**
 * A PERGUNTA ÚNICA DO APP SOBRE MOVIMENTO, e por isso é exportada.
 *
 * Toda peça animada da casa consulta esta função, e não o `matchMedia` na mão: duas
 * leituras da mesma preferência é o jeito conhecido de um dia uma delas ficar para trás e
 * um canto do app continuar se mexendo para quem pediu que nada se mexesse.
 */
export function prefereMenosMovimento(): boolean {
  return typeof window !== "undefined"
    && !!window.matchMedia
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface DesenhoDeEntrada {
  /** false = prefers-reduced-motion: nenhum estilo de animação é aplicado */
  animar: boolean;
  /** true só nos primeiros quadros: é o estado recolhido de onde o desenho parte */
  entrando: boolean;
}

export function useDesenhoDeEntrada(assinatura: unknown): DesenhoDeEntrada {
  const [animar, setAnimar] = useState(() => !prefereMenosMovimento());
  const [entrando, setEntrando] = useState(animar);

  useEffect(() => {
    const quer = !prefereMenosMovimento();
    setAnimar(quer);
    if (!quer || typeof requestAnimationFrame !== "function") {
      setEntrando(false);
      return;
    }
    setEntrando(true);
    // dois quadros: o primeiro garante o paint do estado recolhido, o segundo solta a
    // transição. Um quadro só e o navegador pula direto pro estado final.
    let q2 = 0;
    const q1 = requestAnimationFrame(() => {
      q2 = requestAnimationFrame(() => setEntrando(false));
    });
    return () => {
      cancelAnimationFrame(q1);
      if (q2) cancelAnimationFrame(q2);
    };
  }, [assinatura]);

  return { animar, entrando };
}

// ---------- helpers de estilo: cada tipo de gráfico pinta com um deles ----------
// O estado `entrando` NUNCA carrega transition: a recolhida é instantânea e só a
// ida (recolhido -> final) desenha. Todos respeitam `animar: false` devolvendo o
// estado final parado.

/** Curva que se DESENHA da esquerda pra direita: usar com `pathLength={1}` no path. */
export function estiloTracado(d: DesenhoDeEntrada): CSSProperties {
  if (!d.animar) return {};
  if (d.entrando) return { strokeDasharray: 1, strokeDashoffset: 1 };
  return {
    strokeDasharray: 1,
    strokeDashoffset: 0,
    transition: `stroke-dashoffset ${DURACAO_DESENHO}ms ${EASE_DESENHO}`,
  };
}

/** Fade atrasado (área sob a curva, marcadores): entra depois que o traço andou. */
export function estiloFade(d: DesenhoDeEntrada, opacidade: number, atraso = 650): CSSProperties {
  if (!d.animar) return { opacity: opacidade };
  if (d.entrando) return { opacity: 0 };
  return { opacity: opacidade, transition: `opacity 700ms ease-out ${atraso}ms` };
}

/** Barra crescendo da BASE (scaleY 0 a 1) com stagger leve por índice. */
export function estiloBarra(
  d: DesenhoDeEntrada, xOrigem: number, yBase: number, indice = 0,
): CSSProperties {
  if (!d.animar) return {};
  const origem = { transformOrigin: `${xOrigem}px ${yBase}px` };
  if (d.entrando) return { transform: "scaleY(0)", ...origem };
  return {
    transform: "scaleY(1)",
    ...origem,
    transition: `transform 800ms ${EASE_DESENHO} ${Math.min(indice * 50, 500)}ms`,
  };
}

/** Crescimento HORIZONTAL (gantt e barras de progresso): largura de 0% à final. */
export function larguraCrescente(
  d: DesenhoDeEntrada, largura: string, indice = 0,
): CSSProperties {
  if (!d.animar) return { width: largura };
  if (d.entrando) return { width: "0%" };
  return {
    width: largura,
    transition: `width 850ms ${EASE_DESENHO} ${Math.min(indice * 70, 560)}ms`,
  };
}

/**
 * A LUZ QUE SEGUE O CURSOR num card (spec 08/08). Escreve a posição do ponteiro no
 * próprio elemento, e o resto é CSS (`.card-vivo` em index.css).
 *
 * É função solta, e não hook nem componente que embrulha, de propósito: assim o card
 * existente ganha o efeito com uma classe e um `onPointerMove`, sem uma div a mais no
 * meio de um layout que já está resolvido. Mora aqui, com os outros helpers de
 * movimento, e não em primitives.tsx, que é casa de componente.
 */
export function seguirCursor(e: ReactPointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${e.clientX - r.left}px`);
  el.style.setProperty("--my", `${e.clientY - r.top}px`);
}

/**
 * PARA ONDE O TEMPO ANDOU: `1` foi para a frente, `-1` voltou, `0` não mudou.
 *
 * SEGURA A RENDER DUPLO DO StrictMode, e por isso a ref guarda o par (mês, direção) em
 * vez de só o mês anterior: atualizando a ref só quando o mês REALMENTE muda, a segunda
 * passada do StrictMode encontra o mesmo mês, não mexe em nada e devolve a mesma direção.
 * Uma ref com só o valor anterior devolveria `1` na primeira passada e `0` na segunda, e
 * a animação sumiria em desenvolvimento sem sumir em produção, que é o pior tipo de bug.
 */
export function useDirecaoDoMes(mesSel: number): -1 | 0 | 1 {
  const marca = useRef<{ mes: number; direcao: -1 | 0 | 1 }>({ mes: mesSel, direcao: 0 });
  if (marca.current.mes !== mesSel) {
    marca.current = { mes: mesSel, direcao: mesSel > marca.current.mes ? 1 : -1 };
  }
  return marca.current.direcao;
}

/**
 * A ENTRADA LATERAL DO CONTEÚDO quando o mês troca, SEM REMONTAR NADA.
 *
 * O caminho óbvio seria `key={mesSel}`, e ele está errado aqui por dois motivos que só
 * aparecem neste app: remontar zera o estado local das peças de dentro (o checklist, os
 * diálogos abertos) e, pior, faz o `NumeroQueConta` perder a memória do valor anterior,
 * então o número voltaria a contar do ZERO em vez de contar a partir do mês que saiu.
 *
 * Aqui a animação é reiniciada na mão, como o CSS manda: tira a classe, força o
 * navegador a recalcular o layout e põe de volta. Nada desmonta, nada perde estado.
 */
export function useEntradaLateral(mesSel: number) {
  const alvo = useRef<HTMLDivElement>(null);
  const direcao = useDirecaoDoMes(mesSel);

  useEffect(() => {
    const el = alvo.current;
    if (!el || direcao === 0 || prefereMenosMovimento()) return;
    el.classList.remove("entra-dir", "entra-esq");
    void el.offsetWidth; // o reflow é o que permite a mesma animação rodar de novo
    el.classList.add(direcao > 0 ? "entra-dir" : "entra-esq");
  }, [mesSel, direcao]);

  return alvo;
}

/**
 * ITENS QUE SURGEM (pedido do dono, 29/07: "quero ver a linha surgindo"): compara a
 * lista de ids entre renders e devolve os que ACABARAM de entrar, para a linha nascer
 * com a animação `.linha-surgindo`. A primeira render nunca anima (a lista já existia);
 * o conjunto se esvazia sozinho depois da animação para o item virar linha comum.
 */
export function useItensQueSurgem(ids: string[], duracao = 1000): Set<string> {
  const [novos, setNovos] = useState<Set<string>>(() => new Set());
  const conhecidos = useRef<Set<string> | null>(null);

  /**
   * O QUE DISPARA O EFEITO É O CONTEÚDO DA LISTA, NUNCA O ARRAY, e isso é decisão, não
   * descuido: os dois chamadores entregam `.map(...)` (LancamentosPage e GastosDoDia),
   * ou seja, um array NOVO a cada render. Depender do array faria o efeito reiniciar em
   * toda render, e a limpeza dele cortaria a animação no meio. Pior: no reinício o
   * `entraram` sai vazio e o efeito devolve cedo, então o relógio nunca é rearmado e a
   * marca fica presa no item para sempre.
   *
   * A lista viaja por REF e a chave do conteúdo ocupa o lugar dela nas dependências. Era
   * `[ids.join("|"), duracao]`, que dizia a mesma coisa mas de um jeito que o
   * `react-hooks/exhaustive-deps` não consegue conferir (expressão composta na lista, e
   * `ids` usado dentro sem ser declarado). Agora a regra confere e continua concordando.
   * A armadilha que prova tudo isto está na suíte, em "render no meio da animação".
   */
  const ultimosIds = useRef(ids);
  ultimosIds.current = ids;
  const chaveDoConteudo = ids.join("|");

  useEffect(() => {
    const atuais = ultimosIds.current;
    const atual = new Set(atuais);
    if (conhecidos.current === null) {
      conhecidos.current = atual;
      return;
    }
    const entraram = atuais.filter(id => !conhecidos.current?.has(id));
    conhecidos.current = atual;
    if (entraram.length === 0 || prefereMenosMovimento()) return;
    setNovos(new Set(entraram));
    const t = setTimeout(() => setNovos(new Set()), duracao);
    return () => clearTimeout(t);
  }, [chaveDoConteudo, duracao]);

  return novos;
}

/** Fatia da rosca em VARREDURA: o dasharray parte de "0 C" e cresce até o arco. */
export function estiloVarredura(
  d: DesenhoDeEntrada, comprimento: number, circunferencia: number, indice = 0,
): CSSProperties {
  const cheio = `${comprimento.toFixed(2)} ${circunferencia.toFixed(2)}`;
  if (!d.animar) return { strokeDasharray: cheio };
  if (d.entrando) return { strokeDasharray: `0 ${circunferencia.toFixed(2)}` };
  return {
    strokeDasharray: cheio,
    transition: `stroke-dasharray ${DURACAO_DESENHO}ms ${EASE_DESENHO} ${Math.min(indice * 110, 660)}ms`,
  };
}
