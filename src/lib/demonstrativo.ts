import type { Ajuste, EstadoOutliers } from "@/types/outliers";
import { resumoMes, saldoAte } from "@/lib/outliers";
import {
  execucaoDoMes, itensExecutaveis, mesFechado, pendentesDoMes, realizadoDoItem,
  saldoEsperado, totaisRealizados, type ItemExecutavel,
} from "@/lib/fechamento";
import { reservasDeBudgetsNoMes } from "@/lib/ciclo";
import { caixaCaixinhasNoMes } from "@/lib/caixinhas";
import { caixaTransferenciasNoMes } from "@/lib/transferencias";

export interface ParcelaDemonstrativo {
  id: string;
  rotulo: string;
  /** Contribuição em reais: positiva aumenta o total; negativa diminui. */
  valor: number;
  explicacao: string;
  destino?: "lancamentos" | "budgets" | "familia" | "metas" | "patrimonio" | "fluxo-caixa";
  tipo?: "Entrada" | "Saida";
}

export interface ConfirmadoDemonstrativo extends ItemExecutavel {
  /** Valor efetivamente confirmado, inclusive zero; o tipo indica o lado do caixa. */
  valorRealizado: number;
  pagoEm: string;
}

export interface DemonstrativoMes {
  saldoRealizado: number;
  saldoProjetado: number;
  saldoInicialProjetado: number;
  saldoInicialRealizado: number;
  sobra: number;
  fechado: boolean;
  entradasRealizadas: number;
  saidasRealizadas: number;
  reservaTotal: number;
  ajusteFatura: number;
  transferenciasRealizadas: number;
  transferenciasProjetadas: number;
  /** Parcelas do movimento mensal que compõe a sobra, sem saldo inicial. */
  fluxo: ParcelaDemonstrativo[];
  /** Contribuições que levam saldoRealizado até saldoProjetado. */
  ponte: ParcelaDemonstrativo[];
  pendentes: ItemExecutavel[];
  confirmados: ConfirmadoDemonstrativo[];
  ajustes: readonly Ajuste[];
  /** Diferença validada no fechamento; não é um novo lançamento de caixa. */
  ajusteConciliacao?: number;
}

const centavos = (valor: number) => Math.round(valor * 100);
const reais = (valor: number) => valor === 0 ? 0 : valor / 100;

/**
 * Expõe a composição das fontes canônicas, sem criar uma terceira conta de saldo.
 * A ponte distingue bases diferentes de meses abertos e a conciliação do selo:
 * esconder esses termos num residual faria o demonstrativo explicar dinheiro inventado.
 */
export function demonstrativoDoMes(estado: EstadoOutliers, mi: number): DemonstrativoMes {
  const resumo = resumoMes(estado, mi);
  const realizado = totaisRealizados(estado, mi);
  const caixinhas = caixaCaixinhasNoMes(estado, mi);
  const ex = execucaoDoMes(estado, mi);
  const fechado = mesFechado(estado, mi);
  const saldoReal = centavos(saldoEsperado(estado, mi));
  const saldoProjeto = centavos(saldoAte(estado, mi));
  const entradas = centavos(resumo.ent);
  const saidas = centavos(resumo.sai);
  const repEntra = centavos(resumo.repEntra);
  const repSai = centavos(resumo.repSai);
  const realEntra = centavos(realizado.entradas);
  const realSai = centavos(realizado.saidas);
  const reservas = reservasDeBudgetsNoMes(estado, mi)
    .reduce((total, reserva) => total + centavos(reserva.valor), 0);
  const transferReal = centavos(caixaTransferenciasNoMes(estado, mi));
  const transferProjeto = centavos(caixaTransferenciasNoMes(estado, mi, true));
  const baseProjeto = centavos(mi > 0 ? saldoAte(estado, mi - 1) : estado.config.saldoInicial);
  const baseReal = saldoReal - realEntra + realSai - transferReal;
  const parcela = (
    id: string, rotulo: string, valor: number, explicacao: string,
    destino: ParcelaDemonstrativo["destino"], tipo?: ParcelaDemonstrativo["tipo"],
  ): ParcelaDemonstrativo => ({ id, rotulo, valor: reais(valor), explicacao, destino, tipo });

  const fluxo = [
    parcela("entradas", "Entradas do mês", entradas,
      "Receitas do resumo mensal: o valor confirmado substitui a previsão da linha.", "lancamentos", "Entrada"),
    parcela("despesas", "Despesas do mês", -(saidas - reservas),
      "Despesas e créditos do resumo, incluindo o pagamento efetivo das faturas, sem a reserva restante.", "lancamentos", "Saida"),
    parcela("reserva", "Reserva de budgets", -reservas,
      "Saldo dos ciclos ainda ativos ou futuros, atribuído ao mês do pagamento. Ciclo encerrado não reserva novo gasto.", "budgets", "Saida"),
    parcela("repasses-recebidos", "Repasses que voltam", repEntra,
      "Devoluções da família consideradas no mês, pelo recebido e pelo restante esperado.", "familia", "Entrada"),
    parcela("repasses-enviados", "Repasses enviados", -repSai,
      "Gastos que o plano adianta para a família e que também saem do caixa.", "familia", "Saida"),
  ];

  const ponte = fechado ? [
    parcela("conciliacao", "Conciliação do fechamento", saldoProjeto - saldoReal,
      "Diferença entre os fatos registrados e o saldo final validado. Uma justificativa explica a diferença sem criar dinheiro.", "fluxo-caixa"),
  ] : [
    parcela("base-planejamento", "Diferença de base", baseProjeto - baseReal,
      "A projeção parte do saldo previsto anterior; o realizado parte do último fechamento e dos fatos posteriores. Pendências de meses abertos podem separar essas bases.", "fluxo-caixa"),
    parcela("entradas-restantes", "Entradas e resgates restantes", entradas + repEntra + centavos(caixinhas.resgates) - realEntra,
      "Entradas, devoluções e resgates considerados na projeção, descontando o que já está no realizado.", "lancamentos", "Entrada"),
    parcela("saidas-restantes", "Saídas e aportes restantes", -(saidas - reservas + repSai + centavos(caixinhas.aportes) - realSai),
      "Saídas e aportes considerados na projeção, descontando o que já está no realizado. Créditos podem tornar esta contribuição positiva.", "lancamentos", "Saida"),
    parcela("reserva", "Reserva de budgets", -reservas,
      "Saldo dos ciclos ainda ativos ou futuros, atribuído ao mês do pagamento. Ciclo encerrado não reserva novo gasto.", "budgets", "Saida"),
    parcela("transferencias-futuras", "Transferências agendadas", transferProjeto - transferReal,
      "Efeito de caixa das transferências ainda agendadas entre contas correntes e investimentos. Transferências entre contas correntes não mudam o caixa total.", "patrimonio"),
  ];

  const confirmados = itensExecutaveis(estado, mi)
    .filter(item => ex.ticks[item.chave] !== undefined)
    .map(item => ({
      ...item,
      valorRealizado: reais(centavos(realizadoDoItem(item, ex.ticks[item.chave]))),
      pagoEm: ex.ticks[item.chave].pagoEm,
    }));

  return {
    saldoRealizado: reais(saldoReal), saldoProjetado: reais(saldoProjeto),
    saldoInicialProjetado: reais(baseProjeto), saldoInicialRealizado: reais(baseReal),
    sobra: reais(centavos(resumo.sobra)), fechado,
    entradasRealizadas: reais(realEntra), saidasRealizadas: reais(realSai),
    reservaTotal: reais(reservas),
    ajusteFatura: reais(centavos(resumo.ajusteFatura)),
    transferenciasRealizadas: reais(transferReal), transferenciasProjetadas: reais(transferProjeto),
    fluxo, ponte, pendentes: pendentesDoMes(estado, mi), confirmados, ajustes: ex.ajustes,
    ...(fechado ? { ajusteConciliacao: reais(saldoProjeto - saldoReal) } : {}),
  };
}
