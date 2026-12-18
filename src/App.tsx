import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Suspense, lazy, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { MainLayout } from "./components/layout/MainLayout";
import QuickAdd from "./components/outliers/QuickAdd";
import { PortaDeEntrada } from "./components/outliers/PortaDeEntrada";
import { OutliersProvider } from "./contexts/OutliersContext";
import type { Armazenamento } from "./lib/armazenamento/tipos";
import type { FonteDoBanco } from "./lib/doBanco/tipos";
import HomePage from "./pages/HomePage";
import { CarregandoRota } from "./components/outliers/EsqueletoDeRota";
import { SeloVersaoDeTeste } from "./pwa/SeloVersaoDeTeste";
import { QuedaDeRota } from "./components/outliers/QuedaDeRota";

/*
  CADA TELA VIRA UM PEDAÇO PRÓPRIO (Fase 6 do relatório de auditoria). O app
  carregava 910KB de uma vez, acima do aviso do Vite, para abrir numa tela só.

  A VISÃO GERAL FICA JUNTO DO PACOTE PRINCIPAL, de propósito: ela é a porta, e quem abre
  o app quase sempre cai nela. Carregá-la sob demanda trocaria um ganho de bytes por um
  esqueleto piscando em TODA abertura, que é o pior negócio possível.

  As outras dez saem para pedaços próprios. A Reunião e a Configurações são as que mais
  pesam por visita rara; Lançamentos e Patrimônio, as mais visitadas depois da Home,
  chegam no primeiro clique e ficam no cache do navegador dali em diante.
*/
const LancamentosPage = lazy(() => import("./pages/LancamentosPage"));
const FluxoCaixaPage = lazy(() => import("./pages/FluxoCaixaPage"));
const ContasCartoesPage = lazy(() => import("./pages/ContasCartoesPage"));
const ParcelasPage = lazy(() => import("./pages/ParcelasPage"));
const MetasPage = lazy(() => import("./pages/MetasPage"));
const PatrimonioPage = lazy(() => import("./pages/PatrimonioPage"));
const BudgetsPage = lazy(() => import("./pages/BudgetsPage"));
const FamiliaPage = lazy(() => import("./pages/FamiliaPage"));
const ReuniaoPage = lazy(() => import("./pages/ReuniaoPage"));
const ConfiguracoesPage = lazy(() => import("./pages/ConfiguracoesPage"));
const PerfilPage = lazy(() => import("./pages/PerfilPage"));
// AS REGRAS DO BANCO (Fase 4, T27) só existem onde pode haver banco: no build padrão o MODE vira
// "production", o Rollup apaga o ramo e o pedaço da tela nem é gerado (o mesmo do `motorDoBanco`).
const RegrasPage = import.meta.env.MODE === "production" ? null : lazy(() => import("./pages/RegrasPage"));
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

/**
 * Sem `armazenamento`, o plano mora no navegador, como sempre; o modo nuvem passa o do login.
 * A `fonteDoBanco` (Fase 4) também só vem da nuvem: sem ela nada do banco aparece. `daNuvem` é o
 * que o app da nuvem põe por cima do plano aberto (a tela inicial da Pluggy, a volta do OAuth).
 */
const App = ({ armazenamento, fonteDoBanco, daNuvem }: { armazenamento?: Armazenamento; fonteDoBanco?: FonteDoBanco; daNuvem?: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <OutliersProvider armazenamento={armazenamento} fonteDoBanco={fonteDoBanco}>
      <TooltipProvider>
        <Toaster />
        <SeloVersaoDeTeste />
        {/*
          DEFEITO #10 (auditoria interativa da F5): no canto inferior direito o toast
          cobria exatamente a lixeira da última linha das listas (o aporte recém
          registrado, por exemplo) e engolia o clique. Centralizado e erguido 88px, ele
          sai de cima das ações alinhadas à direita e ainda passa longe da bottom-nav
          do mobile, que tem 64px + safe area.
        */}
        <Sonner position="bottom-center" offset="88px" duration={4000} />
        {/*
          O APP NASCE VAZIO (spec 31/07, item 6): sem plano salvo, a porta de
          entrada troca o app inteiro pela primeira tela — na nuvem, importar o
          JSON do plano direto após o login Google, sem cadastro nem passo a
          passo obrigatório (decisão do Meykson, 17/12/2026); no local, o
          onboarding. Quem já tem plano nem percebe que esta camada existe.
        */}
        <PortaDeEntrada>
        <BrowserRouter>
          {/* O Suspense mora AQUI, e não em cada rota: uma queda só, no lugar por onde
              toda tela passa. O esqueleto substitui o miolo, e a moldura (sidebar, régua
              do mês, FAB) continua na tela, porque ela já está carregada e sumir com ela
              seria piscar o app inteiro para trocar de página. */}
          {/* O LIMITE FICA POR FORA DO SUSPENSE (bug dele, 13/08): o pedaço de uma rota
              que não chega lançava sem ninguém segurar, e o React desmontava o app inteiro,
              deixando a tela preta que só a recarga curava. Aqui ele vira um recado com o
              botão que resolve. Por fora e não por dentro porque quem lança é o próprio
              `lazy()` ao resolver, e o Suspense não é um limite de erro. */}
          <QuedaDeRota>
          <Suspense fallback={<CarregandoRota />}>
          <Routes>
            <Route element={<MainLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/lancamentos" element={<LancamentosPage />} />
              <Route path="/fluxo-caixa" element={<FluxoCaixaPage />} />
              {/* PATRIMÔNIO (spec 31/07, item 1): "quanto a gente tem", ao lado do
                  "quanto vai sobrar" que a rota de cima já responde. */}
              <Route path="/patrimonio" element={<PatrimonioPage />} />
              <Route path="/contas-cartoes" element={<Navigate to="/configuracoes" replace />} />
              <Route path="/parcelas" element={<ParcelasPage />} />
              <Route path="/metas" element={<MetasPage />} />
              <Route path="/budgets" element={<BudgetsPage />} />
              <Route path="/familia" element={<FamiliaPage />} />
              <Route path="/configuracoes" element={<ConfiguracoesPage />} />
              <Route path="/perfil" element={<PerfilPage />} />
              {RegrasPage && <Route path="/regras" element={<RegrasPage />} />}
            </Route>
            <Route path="/reuniao" element={<ReuniaoPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </QuedaDeRota>
          {/* AJ-F2: lançar gasto em segundos, de QUALQUER tela (FAB + atalho "n") */}
          <QuickAdd />
          {daNuvem}
        </BrowserRouter>
        </PortaDeEntrada>
      </TooltipProvider>
    </OutliersProvider>
  </QueryClientProvider>
);

export default App;
