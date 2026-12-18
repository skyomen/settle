// A leitura dos envelopes do mês, compartilhada pela página Budgets do celular e pelo
// bloco do Início. Só junta o que o motor já calcula (leituraBudget, ciclo); nenhuma
// regra de dinheiro nasce aqui.

import type { Budget, EstadoOutliers } from "@/types/outliers";
import { janelaDoCiclo } from "@/lib/ciclo";
import {
  cabePorDia, LeituraBudget, leituraDoBudget, ritmoDoCiclo, RitmoDoCiclo, situacaoDoBudget, SituacaoBudget,
} from "@/lib/leituraBudget";
import { corDoBudget } from "@/components/outliers/paletaBudgets";

export interface EnvelopeDoMes {
  budget: Budget;
  cor: string;
  leitura: LeituraBudget;
  ritmo: RitmoDoCiclo;
  situacao: SituacaoBudget;
  porDia: number;
  rotuloCiclo: string;
}

const GRAVIDADE: Record<SituacaoBudget, number> = { passou: 0, comprometido: 1, acima: 2, folga: 3 };

/** Todos os envelopes com teto do mês, do mais urgente ao mais folgado. */
export function envelopesDoMes(estado: EstadoOutliers, mi: number, hoje: Date): EnvelopeDoMes[] {
  return estado.budgets
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.teto > 0)
    .map(({ b, i }) => {
      const leitura = leituraDoBudget(estado, b, mi);
      const ritmo = ritmoDoCiclo(estado, b, mi, hoje);
      return {
        budget: b,
        cor: corDoBudget(b, i),
        leitura,
        ritmo,
        situacao: situacaoDoBudget(leitura, ritmo.decorrido),
        porDia: cabePorDia(leitura, ritmo.diasRestantes),
        rotuloCiclo: janelaDoCiclo(estado, b, mi).rotulo,
      };
    })
    .sort((x, y) => GRAVIDADE[x.situacao] - GRAVIDADE[y.situacao] || y.leitura.fracao - x.leitura.fracao);
}

/** O ciclo que dá o tom do topo: quem segue cartão primeiro, como no desktop. */
export function cicloDeReferencia(estado: EstadoOutliers): Budget | undefined {
  return estado.budgets.find(b => b.ciclo?.tipo === "cartao") ?? estado.budgets[0];
}

/** "vira amanhã", "vira em 14 dias" */
export function rotuloVirada(dias: number): string {
  return dias <= 1 ? "vira amanhã" : `vira em ${dias} dias`;
}

