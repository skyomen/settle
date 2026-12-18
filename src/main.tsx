import React, { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { CarregandoRota } from "./components/outliers/EsqueletoDeRota";
import { LimiteDeRota } from "./components/outliers/QuedaDeRota";
import { iniciarTema } from "./hooks/useTema";
import { lerModoNuvem } from "./lib/nuvem/modo";
import { registrarServiceWorker } from "./pwa/registrarServiceWorker";
import "./index.css";

/**
 * O TEMA É APLICADO NA ENTRADA, antes do primeiro paint, e a chamada mora aqui por
 * necessidade, não por estilo.
 *
 * O bug que isto impede de voltar (08/08): `useTema.ts` carimba o <html> como efeito de
 * import, e quem puxava o módulo era a sidebar, que renderiza em toda rota. Quando o
 * seletor de tema saiu do rodapé, o único importador virou a tela de Configurações — e
 * ela é um CHUNK LAZY desde o code-splitting. Resultado: quem salvava Cobalto e abria o
 * app na Visão Geral via o Lima, porque o módulo que aplica a escolha nunca era baixado.
 * A escolha só passava a valer depois de visitar Configurações uma vez.
 *
 * Efeito de app inteiro pertence à entrada do app, não a um componente de tela.
 */
iniciarTema();
registrarServiceWorker();

/*
  A ENTRADA PRINCIPAL É O GOOGLE (decisão do Meykson, 18/12/2026): com as duas
  variáveis da nuvem presentes (lib/nuvem/modo.ts), em qualquer modo de build, o
  app abre na tela de login. Sem elas, abre no modo local, sem tela de onde
  guardar nem download do plano.
*/
const RaizDaNuvem = lerModoNuvem(import.meta.env)
  ? lazy(() => import("./components/nuvem/RaizDaNuvem"))
  : null;

/*
  O LINK DE CONEXÃO (Fase 4, desenho §1.5): `?conectar=<token>` abre a página do link ANTES da
  porta, sem login e sem plano, para quem recebeu o link conectar os bancos dela. Query na raiz, e
  não rota própria: o deploy da Vercel é estático e só a raiz responde. Mesma trava do ramo acima,
  sem as variáveis da nuvem o ramo some, e o widget da Pluggy junto.
*/
const RaizDoLink = lerModoNuvem(import.meta.env)
  && new URLSearchParams(window.location.search).has("conectar")
  ? lazy(() => import("./components/nuvem/RaizDoLink"))
  : null;
const Raiz = RaizDoLink ?? RaizDaNuvem;

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {Raiz ? (
      // O pedaço da nuvem vem da rede no primeiro acesso. Se não chegar, sem um limite o
      // React desmonta tudo e sobra a tela preta que só a recarga cura (bug de 13/08, ver
      // QuedaDeRota); com ele, o recado da casa com o botão Recarregar. Quem abriu o link não
      // tem plano: o recado dela não fala dele.
      <LimiteDeRota chaveDeReset="raiz" className="mx-4 mt-[max(1rem,calc(env(safe-area-inset-top)+1rem))]"
        recado={RaizDoLink ? "A página não terminou de abrir. Recarregar costuma resolver."
          : "O app não terminou de abrir. Recarregar costuma resolver, e o seu plano continua salvo."}>
        <Suspense fallback={<div className="px-4 pt-[env(safe-area-inset-top)]"><CarregandoRota /></div>}>
          <Raiz />
        </Suspense>
      </LimiteDeRota>
    ) : <App />}
  </React.StrictMode>
);
