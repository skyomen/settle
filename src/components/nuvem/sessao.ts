import { createContext, useContext } from "react";

/**
 * A CONTA LOGADA, para quem mostra o que é dela (o Sair das Configurações). Mora num `.ts`
 * sem o supabase-js: a tela de Configurações importa daqui também no build local, e lá o
 * contexto fica vazio, sem trazer a biblioteca junto.
 */
export interface ContaDaNuvem {
  email: string | null;
  /** Nome e foto que vêm do Google logado. */
  nome?: string | null;
  foto?: string | null;
  /** O `auth.uid()` do login: é o dono do plano na nuvem (ADR-0006). */
  id: string;
  sair: () => Promise<void>;
}

export const ContextoDaConta = createContext<ContaDaNuvem | null>(null);

/** null no modo local: sem nuvem não há conta para mostrar nem de onde sair. */
export const useContaDaNuvem = () => useContext(ContextoDaConta);
