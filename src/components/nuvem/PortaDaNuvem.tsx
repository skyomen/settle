// O PORTÃO DA NUVEM (Fase 2, DEC-O-0015): o plano é do login, então sem sessão nada do
// app aparece, só a entrada com Google. Com sessão, abre o que vem atrás da porta: no modo
// nuvem, o AppDaNuvem, com o plano do login.
//
// QUEM DECIDE É A SESSÃO GUARDADA NESTE APARELHO, já no primeiro quadro, e não a resposta
// da biblioteca: com o token vencido e sem rede, ela levava 26 s para responder e então
// mandava null com a sessão ainda guardada (revisão de 13/12). A tela ficava vazia e caía
// numa entrada que offline não entra; o PWA da Fase 1 deixava de abrir sem rede.

import { ReactNode, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "@/components/ui/sonner";
import { esquecerCopia } from "@/lib/armazenamento/nuvem";
import { lerContaGuardada } from "@/lib/nuvem/cliente";
import { EntradaComGoogle } from "./EntradaComGoogle";
import { ContextoDaConta } from "./sessao";

/** Só o pedaço de auth que a porta usa: é o que o teste troca por um cliente falso. */
export type AuthDaNuvem = Pick<SupabaseClient["auth"], "onAuthStateChange" | "initialize" | "signInWithOAuth" | "signOut">;

export function PortaDaNuvem({ auth, children }: { auth: AuthDaNuvem; children: ReactNode }) {
  const [conta, setConta] = useState(lerContaGuardada);
  // a volta do Google traz ?code=, e trocá-lo pela sessão leva um instante: até a biblioteca
  // responder, a entrada diz "Entrando…" em vez de oferecer o botão de novo
  const [trocando, setTrocando] = useState(() => new URLSearchParams(window.location.search).has("code"));
  const [erro, setErro] = useState<unknown>(null);
  const [indo, setIndo] = useState(false);

  useEffect(() => {
    const { data } = auth.onAuthStateChange((_evento, s) => {
      // null com a sessão ainda guardada é falta de rede, e o app fica; a biblioteca só a
      // apaga no Sair ou quando o servidor recusa a renovação, e aí a entrada volta
      setConta(s ? { email: s.user.email ?? null, id: s.user.id, nome: s.user.user_metadata?.full_name ?? s.user.user_metadata?.name ?? null, foto: s.user.user_metadata?.avatar_url ?? s.user.user_metadata?.picture ?? null } : lerContaGuardada());
      setTrocando(false);
    });
    // o erro da volta do Google (cancelou, código vencido) só sai daqui: a sessão não o carrega
    void auth.initialize().then(({ error }) => setErro(error));
    // o Voltar do navegador devolve a página congelada com o botão ainda "abrindo o Google"
    const voltou = (e: PageTransitionEvent) => { if (e.persisted) setIndo(false); };
    window.addEventListener("pageshow", voltou);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("pageshow", voltou);
    };
  }, [auth]);

  const contaComSaida = useMemo(() => conta && {
    ...conta,
    sair: async () => {
      // "local" encerra só este aparelho; o padrão da biblioteca derrubaria os outros também
      const { error } = await auth.signOut({ scope: "local" });
      if (error) toast.error("Não deu para sair agora", { description: "Confira a internet e tente de novo." });
      else esquecerCopia(conta.id);
    },
  }, [auth, conta]);

  const entrar = async () => {
    setIndo(true);
    setErro(null);
    // a volta é na origem, não na rota em que a pessoa estava: é o endereço que o painel
    // do Supabase lista como permitido. O seletor de contas sempre aparece: com o cadastro
    // fechado (DEC-O-0016), quem entrou com a conta errada e leu "sem acesso" voltaria
    // direto para a mesma conta e ficaria preso num laço.
    const { error } = await auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin, queryParams: { prompt: "select_account" } },
    });
    if (error) {
      setErro(error);
      setIndo(false);
    }
  };

  if (contaComSaida) return <ContextoDaConta.Provider value={contaComSaida}>{children}</ContextoDaConta.Provider>;
  return <EntradaComGoogle ocupado={trocando ? "entrando" : indo ? "abrindo" : undefined} erro={erro} aoEntrar={() => void entrar()} />;
}
