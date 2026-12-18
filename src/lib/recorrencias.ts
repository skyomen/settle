import type { EstadoOutliers } from "@/types/outliers";
import { mesesAtivos, naturezaDaLinha } from "@/lib/outliers";

/**
 * Q3 / DEC-O-0005: o legado com cauda vazia encerra no último mês preenchido.
 * O carimbo distingue esta migração de uma edição atual ou retomada explícita:
 * nenhuma recarga pode voltar a interpretar a ausência de valores como término.
 * Executar após a migração de natureza e antes de ampliar o horizonte original.
 */
export function migrarRecorrenciasEncerradas(estado: EstadoOutliers): EstadoOutliers {
  if (estado.config.versaoRecorrencias === 1) return estado;
  const linhas = estado.linhas.map(linha => {
    if (linha.encerradaEm !== undefined || naturezaDaLinha(linha) !== "recorrente") return linha;
    const meses = mesesAtivos(linha);
    if (meses.length === 0) return linha;
    const ultimo = meses[meses.length - 1];
    if (ultimo >= estado.config.totalMeses - 1) return linha;
    return { ...linha, encerradaEm: ultimo };
  });
  return { ...estado, config: { ...estado.config, versaoRecorrencias: 1 }, linhas };
}
