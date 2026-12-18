// Protege a fronteira entre o extrato do cartao e o pagamento ja confirmado. A edicao
// continua sendo calculada pelo motor normal; esta lente apenas compara a fatura prevista
// antes e depois e aponta as que ja possuem tique de pagamento.

import { gravarLancamento, type GravacaoLancamento } from "@/lib/avulsas";
import { chaveFatura, faturaPrevista } from "@/lib/fechamento";
import type { Avulsa, EstadoOutliers, Linha } from "@/types/outliers";

export type LancamentoOriginal = { linha: Linha } | { avulsa: Avulsa };

export interface FaturaPagaAfetada {
  cartao: string;
  mi: number;
  previstoAntes: number;
  previstoDepois: number;
  impacto: number;
  /** O valor ja pago: explicito no tique ou, no legado, o previsto confirmado na epoca. */
  valorPago: number;
}

/**
 * Simula a gravacao sem tocar no estado e devolve apenas faturas cujo previsto mudaria
 * depois de ja terem sido marcadas como pagas. O tique nao e alterado aqui.
 */
export function faturasPagasAfetadas(
  estado: EstadoOutliers,
  _original: LancamentoOriginal,
  gravacao: GravacaoLancamento,
): FaturaPagaAfetada[] {
  return faturasPagasAfetadasNaAlteracao(estado, gravarLancamento(estado, gravacao));
}

/** Cadastro, exclusão e edição passam pela mesma comparação financeira.
 * Categoria pode mudar a semântica de um estorno; texto sem efeito não interrompe.
 * O mapa de nomes mantém a identidade quando o cadastro é renomeado junto do ciclo.
 */
export function faturasPagasAfetadasNaAlteracao(
  estado: EstadoOutliers, depois: EstadoOutliers, nomes: Record<string, string> = {},
): FaturaPagaAfetada[] {
  const afetadas: FaturaPagaAfetada[] = [];
  for (let mi = 0; mi < estado.config.totalMeses; mi++) {
    for (const cartao of estado.cartoes) {
      const tick = estado.execucoes?.[mi]?.ticks?.[chaveFatura(cartao.nome)];
      if (!tick) continue;
      const previstoAntes = faturaPrevista(estado, mi, cartao.nome);
      const nomeDepois = Object.prototype.hasOwnProperty.call(nomes, cartao.nome)
        ? nomes[cartao.nome] : cartao.nome;
      const previstoDepois = faturaPrevista(depois, mi, nomeDepois);
      const impacto = previstoDepois - previstoAntes;
      if (Math.abs(impacto) < 0.005) continue;
      afetadas.push({
        cartao: cartao.nome,
        mi,
        previstoAntes,
        previstoDepois,
        impacto,
        valorPago: tick.valorReal ?? previstoAntes,
      });
    }
  }
  return afetadas;
}
