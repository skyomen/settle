// O DESCONTO EM FOLHA (DEC-O-0024, FCT-0001; onda F, F4). A empresa paga o convênio do dono direto da
// folha, e o banco só mostra o salário líquido. Em 15/12 a conciliação baixou o salário ao líquido e
// encerrou o convênio, que voltou a aparecer em aberto no checklist: o dono usa o checklist para não
// esquecer de pagar, e o convênio já estava pago. Aqui o salário que o banco confirma leva junto as
// linhas descontadas dele: elas ficam pagas no dia do salário, e o salário fica com o líquido mais
// elas. A conta segue igual ao banco, e o checklist só mostra em aberto o que o dono ainda paga.

import type { EstadoOutliers, Linha, ReferenciaExtrato, Tick } from "@/types/outliers";
import { execucaoDoMes } from "@/lib/fechamento";
import { centavos } from "./saldos";

/** As linhas que a empresa desconta da folha deste salário, com valor no mês. */
const descontadasDoMes = (estado: EstadoOutliers, salario: string, mi: number): Linha[] =>
  estado.linhas.filter(l => l.descontadaDe === salario && (l.valores[mi] ?? 0) > 0);

/** Quanto a folha desconta do salário no mês: o valor do tique da descontada, ou o previsto. */
export function descontoDoMes(estado: EstadoOutliers, salario: string, mi: number): number {
  const ticks = execucaoDoMes(estado, mi).ticks;
  return centavos(descontadasDoMes(estado, salario, mi).reduce((s, l) => s + (ticks[l.id]?.valorReal ?? l.valores[mi]), 0));
}

/**
 * O salário que o banco confirmou no mês paga a folha: as descontadas sem tique ficam pagas no dia
 * do salário (a que o dono já marcou fica como está, e ainda soma), e o salário fica com o líquido
 * do banco mais elas. Sem desconto no mês (nenhuma descontada, ou a que o dono marcou com zero
 * porque a empresa não cobrou), não há folha.
 *
 * A marcada leva o valor que entrou na soma (revisão de 16/12): sem ele, o tique seguiria o
 * previsto, e mudar o previsto depois descolaria a conta do banco, com o salário já gravado.
 */
export function pagarAFolha(estado: EstadoOutliers, salario: string, mi: number, data: string, liquido: number) {
  const soma = descontoDoMes(estado, salario, mi);
  if (soma <= 0) return undefined;
  const ex = execucaoDoMes(estado, mi);
  const marcadas = descontadasDoMes(estado, salario, mi).filter(l => !ex.ticks[l.id]).map(l => ({ id: l.id, valor: l.valores[mi] }));
  const ticks: Record<string, Tick> = { ...ex.ticks, [salario]: { pagoEm: data, valorReal: centavos(liquido + soma) } };
  for (const { id, valor } of marcadas) ticks[id] = { pagoEm: data, valorReal: valor };
  const folha: NonNullable<ReferenciaExtrato["folha"]> = { soma, marcadas };
  return { estado: { ...estado, execucoes: { ...estado.execucoes, [mi]: { ...ex, ticks } } }, folha };
}
