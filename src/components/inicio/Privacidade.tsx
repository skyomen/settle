// O OLHO QUE ESCONDE OS VALORES (Fase 1b, 11/12), o gesto de todo app de banco.
//
// A escolha fica no aparelho, e não no plano: é sobre quem está olhando a tela, não
// sobre o dinheiro. Por isso mora no localStorage com chave própria e nunca entra no
// estado do Settle nem viaja para a nuvem na Fase 2.
//
// A TRANSIÇÃO É O PONTO (pedido dele): o número se desfoca e some enquanto uma pílula
// do tamanho exato dele cresce da esquerda no mesmo lugar, e cada valor entra com um
// atraso pequeno depois do anterior, para a tela "apagar" em onda e não piscar. Com
// "reduzir movimento" sobra só o esmaecimento. O CSS mora em index.css (.valor-privado).

import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

const CHAVE = "outliers-valores-ocultos";

function leuOculto(): boolean {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    return false;
  }
}

interface Privacidade {
  oculto: boolean;
  alternar: () => void;
}

const Contexto = createContext<Privacidade>({ oculto: false, alternar: () => {} });

export function PrivacidadeProvider({ children }: { children: ReactNode }) {
  const [oculto, setOculto] = useState(leuOculto);
  const alternar = useCallback(() => {
    setOculto(o => {
      const novo = !o;
      try {
        localStorage.setItem(CHAVE, novo ? "1" : "0");
      } catch {
        // sem armazenamento (aba privada cheia): a escolha vale só nesta visita
      }
      return novo;
    });
  }, []);
  const valor = useMemo(() => ({ oculto, alternar }), [oculto, alternar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function usePrivacidade(): Privacidade {
  return useContext(Contexto);
}

/**
 * Um valor que o olho esconde. `ordem` dá o lugar dele na onda (0 primeiro): 28ms por
 * passo, teto de 8 passos, para a última peça não chegar atrasada demais.
 */
export function Valor({ children, ordem = 0, className }: {
  children: ReactNode;
  ordem?: number;
  className?: string;
}) {
  const { oculto } = usePrivacidade();
  return (
    <span className={cn("valor-privado", className)} data-oculto={oculto}
      style={{ ["--atraso" as string]: `${Math.min(ordem, 8) * 28}ms` }}>
      <span className="valor-privado__texto" aria-hidden={oculto || undefined}>{children}</span>
      <span className="valor-privado__mascara" aria-hidden />
      {oculto && <span className="sr-only">valor oculto</span>}
    </span>
  );
}

/** O botão do olho: os dois ícones moram no mesmo lugar e trocam com desfoque cruzado. */
export function BotaoOlho({ className }: { className?: string }) {
  const { oculto, alternar } = usePrivacidade();
  return (
    <button type="button" onClick={alternar} aria-pressed={oculto}
      aria-label={oculto ? "Mostrar valores" : "Esconder valores"}
      data-testid="botao-olho"
      className={cn("botao-olho grid h-11 w-11 place-items-center rounded-full text-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      data-oculto={oculto}>
      <Eye className="botao-olho__aberto" size={22} strokeWidth={1.75} aria-hidden />
      <EyeOff className="botao-olho__fechado" size={22} strokeWidth={1.75} aria-hidden />
    </button>
  );
}
