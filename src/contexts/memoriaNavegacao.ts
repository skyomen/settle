import { createContext, useContext } from "react";

export interface MemoriaDaNavegacao {
  ler: <T>(chave: string) => T | undefined;
  guardar: (chave: string, valor: unknown) => void;
}

export const MemoriaNavegacaoContext = createContext<MemoriaDaNavegacao>({
  ler: () => undefined,
  guardar: () => undefined,
});

export const useMemoriaNavegacao = () => useContext(MemoriaNavegacaoContext);
