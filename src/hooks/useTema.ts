// Tema do Settle: quatro paletas para escolher, mais o "seguir o sistema".
//
// A IDEIA (pedido dele, 08/08): como no Opera, escolher um tema repinta o app
// inteiro. Dá para fazer barato porque nada aqui tem cor cravada: tudo lê
// `--primary`, `--primary-glow` e `--accent2` do index.css.
//
// O DESENHO EM DOIS EIXOS é o que tornou a mudança segura:
//
//   data-theme   = "dark" | "light"   -> a BASE (fundos, superfícies, texto)
//   data-paleta  = id do tema         -> só as CHAVES DE COR, por cima da base
//
// `data-theme` continua com os dois valores de sempre, então os blocos `:root` e
// `:root[data-theme="light"]` do index.css não mudaram uma linha, e os dez
// roteiros de QA que injetam `outliers-tema` seguem valendo sem edição.
//
// COMPATIBILIDADE: "dark", "light" e "auto" continuam sendo valores aceitos no
// storage. Quem tinha "dark" salvo abre no Suave; quem tinha "light" abre no
// Claro. Ninguém perde a escolha ao atualizar.
//
// A escolha é aplicada no carregamento do módulo, antes do primeiro paint do
// React: sem piscada de tema errado.

import { useCallback, useEffect, useState } from "react";

/** Os quatro temas, mais o modo que obedece ao sistema. */
export type Tema = "suave" | "escuro" | "vibrante" | "claro" | "auto";
export type TemaEfetivo = "dark" | "light";

export interface DefinicaoTema {
  id: Exclude<Tema, "auto">;
  nome: string;
  base: TemaEfetivo;
  /** as duas cores que a paleta troca, em HSL, para o mostruário do seletor */
  amostra: { primaria: string; glow: string; fundo: string };
}

/**
 * A ORDEM É A DA TELA: os três escuros do Settle (suave, escuro, vibrante) e depois o claro.
 * `suave` e `claro` não têm bloco de CSS próprio porque eles
 * SÃO as bases; os outros dois entram por `data-paleta`.
 */
export const DEFINICOES: DefinicaoTema[] = [
  {
    id: "suave", nome: "Suave", base: "dark",
    amostra: { primaria: "161 72% 56%", glow: "191 62% 38%", fundo: "195 75% 16%" },
  },
  {
    id: "escuro", nome: "Escuro", base: "dark",
    amostra: { primaria: "161 65% 50%", glow: "192 60% 17%", fundo: "198 68% 4%" },
  },
  {
    id: "vibrante", nome: "Vibrante", base: "dark",
    amostra: { primaria: "161 72% 56%", glow: "193 60% 48%", fundo: "196 76% 22%" },
  },
  {
    id: "claro", nome: "Claro", base: "light",
    amostra: { primaria: "195 74% 24%", glow: "163 83% 33%", fundo: "48 29% 97%" },
  },
];

export const CHAVE_TEMA = "outliers-tema";
export const TEMAS: Tema[] = [...DEFINICOES.map(d => d.id), "auto"];

/** O escuro e o claro que o "seguir o sistema" escolhe. */
const AUTO_ESCURO = "suave";
const AUTO_CLARO = "claro";

/** Os nomes antigos, de quando o tema era só dark/light/auto. */
const LEGADO: Record<string, Tema> = {
  dark: "suave", light: "claro", auto: "auto",
  // nomes de antes do rebatismo: quem tinha um salvo não perde a escolha
  lima: "suave", cobalto: "vibrante", papel: "claro", alvo: "claro",
};

const CONSULTA_CLARO = "(prefers-color-scheme: light)";

const definicaoDe = (t: Exclude<Tema, "auto">): DefinicaoTema =>
  DEFINICOES.find(d => d.id === t) ?? DEFINICOES[0];

function ehTema(v: unknown): v is Tema {
  return typeof v === "string" && (TEMAS as string[]).includes(v);
}

/** O que está salvo, traduzindo nome antigo; `suave` é o padrão da casa. */
export function lerTema(): Tema {
  try {
    const salvo = localStorage.getItem(CHAVE_TEMA);
    if (ehTema(salvo)) return salvo;
    if (salvo && salvo in LEGADO) return LEGADO[salvo];
  } catch { /* storage bloqueado: suave nesta sessão */ }
  return "suave";
}

/** O sistema pede claro? Sem matchMedia, assume escuro. */
export function sistemaClaro(): boolean {
  try {
    return typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia(CONSULTA_CLARO).matches;
  } catch {
    return false;
  }
}

/** Qual dos quatro está valendo de fato; `auto` resolve contra o sistema. */
export function paletaEfetiva(t: Tema): Exclude<Tema, "auto"> {
  if (t !== "auto") return t;
  return sistemaClaro() ? AUTO_CLARO : AUTO_ESCURO;
}

/** A base (dark/light) do tema em vigor. */
export function temaEfetivo(t: Tema): TemaEfetivo {
  return definicaoDe(paletaEfetiva(t)).base;
}

/** Carimba o <html> nos dois eixos. Devolve a base aplicada. */
export function aplicarTema(t: Tema): TemaEfetivo {
  const paleta = paletaEfetiva(t);
  const base = definicaoDe(paleta).base;
  if (typeof document === "undefined") return base;
  const raiz = document.documentElement;
  raiz.setAttribute("data-theme", base);
  raiz.setAttribute("data-paleta", paleta);
  raiz.classList.toggle("dark", base === "dark");
  raiz.classList.toggle("light", base === "light");
  return base;
}

export function salvarTema(t: Tema): void {
  try {
    localStorage.setItem(CHAVE_TEMA, t);
  } catch { /* storage bloqueado: a escolha vale só nesta sessão */ }
}

/** Aplica o tema salvo já na importação do módulo (antes do primeiro paint). */
export function iniciarTema(): TemaEfetivo {
  return aplicarTema(lerTema());
}

if (typeof document !== "undefined") iniciarTema();

/**
 * Estado do tema para a UI. `setTema` persiste e carimba o <html> na hora;
 * em `auto`, mudar o tema do sistema reflete sem recarregar a página.
 */
export function useTema() {
  const [tema, setTemaEstado] = useState<Tema>(lerTema);
  const [efetivo, setEfetivo] = useState<TemaEfetivo>(() => temaEfetivo(lerTema()));
  const [paleta, setPaleta] = useState(() => paletaEfetiva(lerTema()));

  const setTema = useCallback((t: Tema) => {
    setTemaEstado(t);
    salvarTema(t);
    setEfetivo(aplicarTema(t));
    setPaleta(paletaEfetiva(t));
  }, []);

  useEffect(() => {
    setEfetivo(aplicarTema(tema));
    setPaleta(paletaEfetiva(tema));
    if (tema !== "auto") return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(CONSULTA_CLARO);
    const aoTrocar = () => {
      setEfetivo(aplicarTema("auto"));
      setPaleta(paletaEfetiva("auto"));
    };
    // Safari antigo só tem addListener; os dois caminhos ficam cobertos.
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", aoTrocar);
      return () => mq.removeEventListener("change", aoTrocar);
    }
    mq.addListener(aoTrocar);
    return () => mq.removeListener(aoTrocar);
  }, [tema]);

  return { tema, efetivo, paleta, setTema };
}
