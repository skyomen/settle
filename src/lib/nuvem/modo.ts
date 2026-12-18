/**
 * QUANDO O APP VIRA NUVEM (Fase 2, DEC-O-0015).
 *
 * O build padrão é o da 4599, com o plano real do dono guardado no navegador (AGENTS.md
 * §6). Por isso as variáveis sozinhas não bastam: elas também entrariam no build padrão
 * se alguém as pusesse em `.env.local` ou `.env.production*`. A nuvem exige o modo
 * próprio do Vite (`vite --mode nuvem`, `vite build --mode nuvem`, que leem
 * `.env.nuvem.local`) E as duas variáveis. Faltou qualquer uma, o app abre como hoje.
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
  if (env.MODE !== "nuvem" || !env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) return null;
  return { url: env.VITE_SUPABASE_URL, chave: env.VITE_SUPABASE_PUBLISHABLE_KEY };
}
