/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" só no deploy de pré-visualização: liga o selo "Versão de teste". */
  readonly VITE_VERSAO_TESTE?: string;
  /**
   * As duas do modo nuvem (Fase 2). Só valem no `--mode nuvem`, lidas de `.env.nuvem.local`
   * (fora do git pelo `*.local`); nunca em `.env.local` nem `.env.production*`, que entram
   * no build padrão da 4599. A chave é a publicável (`sb_publishable_...`), nunca a secreta.
   */
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
