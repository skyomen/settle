import type { Aporte, Conta, EstadoOutliers, TransferenciaInterna } from "@/types/outliers";
import { hojeISO } from "@/lib/avulsas";
import { saldoPorConta } from "@/lib/contas";
import { saldoDoInvestimento } from "@/lib/investimentos";
import { mesDeCaixa } from "@/lib/fechamento";
import { contasParaTransferencia, deltaDaTransferenciaNaConta, deltaDaTransferenciaNoCaixa,
  gravarTransferencia, pendenciasDeSaldoDaTransferencia, removerTransferenciaDoEstado, transferenciasDo,
  validarTransferencia, validarVinculoMovimentoTransferencia } from "@/lib/transferencias";

type Rascunho = Omit<TransferenciaInterna, "id"> & { id?: string };
interface PontaDaPrevia {
  conta: Conta;
  saldoAntes?: number;
  saldoDepois?: number;
  delta: number;
  aguardaConfirmacao: boolean;
}
export interface PreviaDaTransferencia {
  origem?: PontaDaPrevia;
  destino?: PontaDaPrevia;
  caixa: number;
  mes: number;
  agendada: boolean;
}

function eventoDaPrevia(estado: EstadoOutliers, dados: Rascunho): TransferenciaInterna {
  let id = dados.id ?? "previa-transferencia";
  while (!dados.id && transferenciasDo(estado).some(t => t.id === id)) id += "-nova";
  return { ...dados, id };
}

/** Compatibilidade oferece uma escolha; coincidência nunca cria um vínculo sozinha. */
export function movimentosCompativeisComTransferencia(estado: EstadoOutliers, dados: Rascunho): Aporte[] {
  if (validarTransferencia(estado, dados)) return [];
  const evento = eventoDaPrevia(estado, dados);
  const candidato = { ...estado, transferencias: [...transferenciasDo(estado), evento] };
  return estado.aportes.filter(m => !m.transferenciaId
    && !validarVinculoMovimentoTransferencia(candidato, { ...m, transferenciaId: evento.id }));
}

function saldoLido(estado: EstadoOutliers, conta: Conta, mi: number): number | undefined {
  return conta.tipo === "corrente"
    ? saldoPorConta(estado, mi).contas.find(g => g.conta.id === conta.id)!.saldo
    : saldoDoInvestimento(estado, conta, mi)?.saldo;
}

/** A prévia usa a mesma gravação pura e os mesmos leitores da aplicação. */
export function previaDaTransferencia(
  estado: EstadoOutliers, dados: Rascunho, confirmacoes: Record<string, boolean> = {}, movimentoId?: string,
): PreviaDaTransferencia {
  const agendada = dados.data > hojeISO();
  if (validarTransferencia(estado, dados)) return { caixa: 0, mes: 0, agendada };
  const evento = eventoDaPrevia(estado, dados);
  const mes = mesDeCaixa(estado, evento.data);
  const antes = dados.id ? removerTransferenciaDoEstado(estado, dados.id) : estado;
  const pendencias = pendenciasDeSaldoDaTransferencia(estado, dados);
  const decisoes = Object.fromEntries(pendencias.map(p => [p.chave, confirmacoes[p.chave] ?? false]));
  const resultado = gravarTransferencia(estado, evento, decisoes, movimentoId);
  const ponta = (contaId: string): PontaDaPrevia => {
    const conta = contasParaTransferencia(estado).find(c => c.id === contaId)!;
    const saldoAntes = saldoLido(antes, conta, mes);
    const saldoCalculado = saldoLido(resultado.estado, conta, mes);
    const delta = deltaDaTransferenciaNaConta(evento, contaId);
    const aguardaConfirmacao = pendencias.some(p => p.contaId === contaId && confirmacoes[p.chave] === undefined);
    const incluida = Object.entries(resultado.estado.execucoes).some(([mi, ex]) => Number(mi) <= mes
      && ex.saldosContas?.[contaId]?.transferenciasIncorporadas?.includes(evento.id));
    const saldoDepois = saldoCalculado === undefined || resultado.erro || aguardaConfirmacao ? undefined
      : Math.round((saldoCalculado + (agendada && !incluida ? delta : 0)) * 100) / 100;
    return { conta, saldoAntes, saldoDepois, delta, aguardaConfirmacao };
  };
  return { origem: ponta(evento.contaOrigem), destino: ponta(evento.contaDestino),
    caixa: deltaDaTransferenciaNoCaixa(estado, evento), mes, agendada };
}
