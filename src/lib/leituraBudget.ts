// A LEITURA DE UM BUDGET NO CICLO: o número forte, a barra, o % e a frase de fecho.
//
// MOROU DENTRO DO BudgetBars até a Fase 1b (11/12), escrita no meio do JSX. Com a tela
// do celular lendo os mesmos budgets, a regra ia nascer duas vezes; aqui ela mora uma
// vez só e as duas telas leem daqui. O motor continua sendo a fonte: esta lib só junta
// o consumo do ciclo (lib/ciclo) na gramática que o BudgetBars já usava.

import type { Budget, EstadoOutliers } from "@/types/outliers";
import { consumoBudgetCicloAteHoje, consumoBudgetCicloRealizado, janelaDoCiclo } from "@/lib/ciclo";
import { anoMes } from "@/lib/outliers";

export interface LeituraBudget {
  /** gasto real no ciclo */
  consumido: number;
  /** marcado até hoje no ciclo */
  planejado: number;
  /** teto sem negativo */
  teto: number;
  /**
   * O COMPROMETIDO é a régua da peça inteira (spec 08/08, print de 10/08):
   * o MAIOR entre consumido e marcado, nunca a soma, porque o marcado já inclui o
   * consumido que veio de linha.
   */
  comprometido: number;
  /** quanto ainda cabe no teto pelo comprometido; nunca negativo */
  cabem: number;
  /** só o gasto REAL passando o teto é alarme (30/07) */
  estourou: boolean;
  /** o comprometido passa o teto sem o gasto real passar: informação, não bronca */
  passaDoTeto: boolean;
  /** quanto o comprometido passa do teto, quando passa */
  excedenteComprometido: number;
  /** % do teto pelo comprometido, inteiro; 0 sem teto */
  pctTeto: number;
  /** teto menos o gasto real: negativo diz quanto passou */
  sobra: number;
  /** preenchimento da barra, de 0 a 1, na escala do maior entre teto e comprometido */
  fracao: number;
}

export function lerBudget(consumido: number, planejado: number, tetoBruto: number): LeituraBudget {
  const teto = Math.max(tetoBruto, 0);
  const comprometido = Math.max(consumido, planejado);
  const estourou = teto > 0 && consumido > teto;
  const escala = Math.max(teto, comprometido, 1);
  return {
    consumido,
    planejado,
    teto,
    comprometido,
    cabem: Math.max(teto - comprometido, 0),
    estourou,
    passaDoTeto: !estourou && teto > 0 && comprometido > teto,
    excedenteComprometido: Math.max(comprometido - teto, 0),
    pctTeto: teto > 0 ? Math.round((comprometido / teto) * 100) : 0,
    sobra: teto - consumido,
    fracao: Math.max(comprometido, 0) / escala,
  };
}

export function leituraDoBudget(estado: EstadoOutliers, b: Budget, mi: number): LeituraBudget {
  return lerBudget(
    consumoBudgetCicloRealizado(estado, b, mi),
    consumoBudgetCicloAteHoje(estado, b, mi),
    b.teto,
  );
}

// ---------- o ritmo do envelope (Fase 1b, página Budgets do celular, 11/12) ----------

export interface RitmoDoCiclo {
  /** fração do ciclo já vivida, de 0 a 1, contando o dia de hoje inteiro */
  decorrido: number;
  /** dias que faltam até a virada, contando hoje; 0 em ciclo encerrado */
  diasRestantes: number;
}

const UM_DIA = 24 * 60 * 60 * 1000;

/** O quanto do ciclo do budget no mês `mi` já passou em `hoje`, pelo calendário. */
export function ritmoDoCiclo(estado: EstadoOutliers, budget: Budget, mi: number, hoje: Date): RitmoDoCiclo {
  const j = janelaDoCiclo(estado, budget, mi);
  const data = (p: { mi: number; dia: number }) => {
    const { ano, mes } = anoMes(estado, p.mi);
    return new Date(ano, mes - 1, p.dia).getTime();
  };
  const inicio = data(j.inicio);
  const total = Math.round((data(j.fim) - inicio) / UM_DIA) + 1;
  const hoje0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  const vividos = Math.min(Math.max(Math.round((hoje0 - inicio) / UM_DIA) + 1, 0), total);
  const restantes = Math.min(Math.max(Math.round((data(j.fim) - hoje0) / UM_DIA) + 1, 0), total);
  return { decorrido: vividos / total, diasRestantes: restantes };
}

/**
 * A situação do envelope, do mais grave ao mais calmo. Só o gasto REAL passando o teto
 * é `passou` (regra de 30/07); o comprometido passando é `comprometido`, informação e
 * não bronca; gastar mais de 10 pontos à frente do calendário é `acima` do ritmo.
 */
export type SituacaoBudget = "passou" | "comprometido" | "acima" | "folga";

export function situacaoDoBudget(l: LeituraBudget, decorrido: number): SituacaoBudget {
  if (l.estourou) return "passou";
  if (l.passaDoTeto) return "comprometido";
  if (l.teto > 0 && l.comprometido / l.teto > decorrido + 0.1) return "acima";
  return "folga";
}

/** O que ainda cabe por dia até a virada, para baixo no centavo: prometer a mais estoura. */
export function cabePorDia(l: LeituraBudget, diasRestantes: number): number {
  if (diasRestantes <= 0) return 0;
  return Math.floor((l.cabem / diasRestantes) * 100) / 100;
}
