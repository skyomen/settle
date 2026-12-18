import { useLocation, useNavigate } from "react-router-dom";
import { useOutliers } from "@/contexts/OutliersContext";
import type { RecorteLancamentos } from "@/lib/recortes";

export function useAbrirRecorte(rotuloOrigem: string) {
  const { mesSel } = useOutliers();
  const location = useLocation();
  const navigate = useNavigate();
  return (recorte: Omit<RecorteLancamentos, "origem">) => {
    const origem = { caminho: location.pathname + location.search, rotulo: rotuloOrigem, mi: mesSel };
    // O destino sincroniza o mês ao montar. Alterá-lo ainda na origem pode
    // sobrescrever a memória dela antes de a navegação desmontar sua tabela.
    // Categorias, cartões e descrições não são expostos na URL compartilhável.
    navigate("/lancamentos", { state: { recorte: { ...recorte, origem } } });
  };
}
