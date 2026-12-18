import { ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { MemoriaNavegacaoContext } from "./memoriaNavegacao";

/** Cada entrada do histórico guarda sua própria lente, posição e foco nesta sessão. */
export function MemoriaNavegacaoProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  const acao = useNavigationType();
  const entradas = useRef(new Map<string, Map<string, unknown>>());
  const memoria = useMemo(() => {
    const dados = entradas.current.get(key) ?? new Map<string, unknown>();
    entradas.current.set(key, dados);
    return {
      ler: <T,>(chave: string) => dados.get(chave) as T | undefined,
      guardar: (chave: string, valor: unknown) => { dados.set(chave, valor); },
    };
  }, [key]);

  useLayoutEffect(() => {
    const posicao = memoria.ler<{ y: number; foco?: string }>("posicao");
    // No desmontar, o elemento focado pode já ter saído do DOM. Guarde o último
    // foco desta entrada enquanto ela está visível, sem guardar elementos vivos.
    let ultimoFoco = document.activeElement instanceof HTMLElement ? document.activeElement.id : undefined;
    const guardarPosicao = () => memoria.guardar("posicao", { y: window.scrollY, foco: ultimoFoco });
    const registrarFoco = (evento: FocusEvent) => {
      if (evento.target instanceof HTMLElement) {
        ultimoFoco = evento.target.id || undefined;
        guardarPosicao();
      }
    };
    document.addEventListener("focusin", registrarFoco);
    window.addEventListener("scroll", guardarPosicao, { passive: true });
    let quadro = 0;
    if (acao === "POP" && posicao) {
      quadro = requestAnimationFrame(() => {
        window.scrollTo({ top: posicao.y, behavior: "instant" });
        if (posicao.foco) document.getElementById(posicao.foco)?.focus({ preventScroll: true });
      });
    }
    return () => {
      cancelAnimationFrame(quadro);
      document.removeEventListener("focusin", registrarFoco);
      window.removeEventListener("scroll", guardarPosicao);
    };
  }, [acao, memoria]);

  return <MemoriaNavegacaoContext.Provider value={memoria}>{children}</MemoriaNavegacaoContext.Provider>;
}
