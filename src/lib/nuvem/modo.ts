/**
 * QUANDO O APP VIRA NUVEM (Fase 2, DEC-O-0015).
 *
 * A entrada principal é o Google (decisão do Meykson, 18/12/2026): com as
 * duas variáveis presentes, em qualquer modo de build, o app abre na tela de
 * login. Sem elas não há nuvem para entrar, e o app abre no modo local.
 */
export interface ConfigDaNuvem {
  url: string;
  chave: string;
}

export function lerModoNuvem(env: {
  MODE: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}): ConfigDaNuvem | null {
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) return null;
  return { url: env.VITE_SUPABASE_URL, chave: env.VITE_SUPABASE_PUBLISHABLE_KEY };
}
