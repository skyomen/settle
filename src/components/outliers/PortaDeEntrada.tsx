// A PORTA DE ENTRADA do app. Ordem: pasta obrigatória (só local) → primeiro plano
// (se zerado) → app. Enquanto verifica a pasta, nada pisca na tela.
//
// NA NUVEM NÃO HÁ CADASTRO NEM PASSO A PASSO OBRIGATÓRIO (decisão do Meykson,
// 17/12/2026): quem entrou com Google e ainda não tem plano salvo cai direto na
// importação do JSON dele. O onboarding de três perguntas segue sendo a porta do
// modo local, onde não há login nem plano esperando em arquivo de conta nenhuma.

import { ReactNode } from "react";
import { useOutliers } from "@/contexts/OutliersContext";
import EscolherPastaObrigatoria from "@/components/outliers/EscolherPastaObrigatoria";
import ImportarPlanoInicial from "@/components/outliers/ImportarPlanoInicial";
import Onboarding from "@/components/outliers/Onboarding";

export function PortaDeEntrada({ children }: { children: ReactNode }) {
  const { precisaPasta, precisaOnboarding, partida, modoLocal } = useOutliers();
  if (partida === "verificando") return null;
  if (precisaPasta) return <EscolherPastaObrigatoria />;
  if (precisaOnboarding) return modoLocal ? <Onboarding /> : <ImportarPlanoInicial />;
  return <>{children}</>;
}
