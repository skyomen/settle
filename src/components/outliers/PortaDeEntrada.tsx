// A PORTA DE ENTRADA do app: direto para a Home, mesmo sem plano salvo nem
// banco conectado (decisão do Meykson, 18/12/2026). Sem onboarding "Vamos
// montar seu plano" e sem tela de importação obrigatória: quem entra sem
// conectar vê a Home com estado vazio honesto (zeros), e conecta/importa
// quando quiser, pelas Configurações.

import { ReactNode } from "react";
import { useOutliers } from "@/contexts/OutliersContext";

export function PortaDeEntrada({ children }: { children: ReactNode }) {
  const { partida } = useOutliers();
  if (partida === "verificando") return null;
  return <>{children}</>;
}
