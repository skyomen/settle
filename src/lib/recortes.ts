import type { EstadoOutliers, TipoLinha } from "@/types/outliers";

/** A investigação é uma lente de navegação, nunca uma alteração no plano. */
export interface RecorteLancamentos {
  mi: number;
  titulo: string;
  categorias?: string[];
  ondes?: string[];
  budgetId?: string;
  tipo?: TipoLinha;
  /** Despesas do resumo: saídas e créditos de cartão, sem receitas e repasses. */
  despesas?: boolean;
  /** Receitas próprias do resumo, sem estornos e entradas do modelo da família. */
  receitas?: boolean;
  observacao?: string;
  ids?: string[];
  origem?: { caminho: string; rotulo: string; mi: number };
}

export function lerRecorte(valor: unknown, estado: EstadoOutliers): RecorteLancamentos | null {
  if (!valor || typeof valor !== "object") return null;
  const r = valor as Partial<RecorteLancamentos>;
  if (!Number.isInteger(r.mi) || r.mi! < 0 || r.mi! >= estado.config.totalMeses) return null;
  if (typeof r.titulo !== "string" || !r.titulo.trim()) return null;
  const textos = (v: unknown) => Array.isArray(v)
    ? [...new Set(v.filter((s): s is string => typeof s === "string" && s.length > 0))]
    : undefined;
  const origem = r.origem && typeof r.origem.caminho === "string"
    && /^\/(?!\/)/.test(r.origem.caminho) && Number.isInteger(r.origem.mi)
    && r.origem.mi >= 0 && r.origem.mi < estado.config.totalMeses
    ? { caminho: r.origem.caminho, rotulo: String(r.origem.rotulo ?? "origem"), mi: r.origem.mi }
    : undefined;
  // Um vínculo que não existe mais continua explícito: não virar "todos" em silêncio.
  return {
    mi: r.mi!, titulo: r.titulo.slice(0, 160), categorias: textos(r.categorias),
    ondes: textos(r.ondes), budgetId: typeof r.budgetId === "string" ? r.budgetId : undefined,
    tipo: r.tipo === "Entrada" || r.tipo === "Saida" ? r.tipo : undefined, origem,
    despesas: r.despesas === true ? true : undefined,
    receitas: r.receitas === true ? true : undefined,
    observacao: typeof r.observacao === "string" && r.observacao.trim() ? r.observacao.trim().slice(0, 500) : undefined,
    ids: textos(r.ids),
  };
}
