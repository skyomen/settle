import { createClient } from "@supabase/supabase-js";
import type { ConfigDaNuvem } from "./modo";

/**
 * ONDE A SESSÃO MORA NESTE APARELHO. Nome nosso, e não o `sb-<projeto>-auth-token` da
 * biblioteca, porque a porta lê esta chave direto (lerContaGuardada).
 */
export const CHAVE_DA_SESSAO = "outliers-sessao";

/**
 * O CLIENTE DA NUVEM. Só o pedaço do modo nuvem importa este arquivo: no build padrão o
 * supabase-js nem entra no pacote (main.tsx).
 *
 * PKCE e não o fluxo implícito, que é o padrão da biblioteca: no implícito o token volta
 * no endereço, à vista no histórico do navegador; no PKCE volta só um código de uso único,
 * trocado aqui com o segredo que ficou neste aparelho. A sessão fica guardada no navegador
 * (um PWA que pede login a cada abertura não serve) e é lida da URL na volta do Google.
 */
export function criarClienteDaNuvem({ url, chave }: ConfigDaNuvem) {
  return createClient(url, chave, {
    auth: {
      flowType: "pkce", persistSession: true, detectSessionInUrl: true, autoRefreshToken: true,
      storageKey: CHAVE_DA_SESSAO,
    },
  });
}

/**
 * A CONTA QUE ENTROU NESTE APARELHO, lida da sessão guardada, sem rede; null se não há.
 *
 * Por que não esperar a biblioteca: com o token vencido e sem rede, ela tenta renovar por
 * 26 s antes de dizer qualquer coisa, e então diz null, embora a sessão continue guardada
 * (medido na revisão de 13/12). O app instalado tem de abrir offline. A sessão só sai do
 * aparelho quando a biblioteca a apaga: Sair ou renovação recusada pelo servidor.
 *
 * Não é tranca: o plano local abre do mesmo jeito para quem tem este navegador, e o que
 * mora na nuvem só responde a um token que o servidor confere.
 */
export function lerContaGuardada(): { email: string | null; id: string; nome: string | null; foto: string | null } | null {
  try {
    const sessao = JSON.parse(localStorage.getItem(CHAVE_DA_SESSAO) ?? "null");
    // sem o id não há de quem ser o plano: a sessão não serve para abrir nada
    return sessao?.refresh_token && sessao.user?.id ? { email: sessao.user.email ?? null, id: sessao.user.id, nome: sessao.user.user_metadata?.full_name ?? sessao.user.user_metadata?.name ?? null, foto: sessao.user.user_metadata?.avatar_url ?? sessao.user.user_metadata?.picture ?? null } : null;
  } catch {
    return null;
  }
}
