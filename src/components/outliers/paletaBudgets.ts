// Paleta dos budgets, compartilhada pelo gerenciador, pelas barras e pelo donut da
// tela Budgets. Fica num módulo próprio para que o donut não precise arrastar o
// gerenciador inteiro (com diálogos e toasts) para dentro do bundle da Visão Geral.

export const CORES_BUDGET = [
  "hsl(var(--primary))",
  "hsl(var(--success))",
  "hsl(var(--warning))",
  "hsl(var(--destructive))",
  "hsl(var(--info))",
  "var(--bank-nubank)",
  "var(--bank-itau)",
  "var(--bank-neon)",
] as const;

export const COR_BUDGET_PADRAO = CORES_BUDGET[0];

/**
 * A cor de um budget: a escolhida pelo dono quando existe, senão uma da paleta pela
 * POSIÇÃO na lista. Como a ordem dos budgets é a mesma em todas as telas, o mesmo
 * budget sai da mesma cor no donut, nas barras e no chip do lançamento.
 */
export function corDoBudget(budget: { cor?: string }, indice: number): string {
  return budget.cor ?? CORES_BUDGET[indice % CORES_BUDGET.length];
}
