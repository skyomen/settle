// Saldo informado é âncora, nunca uma célula reescrita pela movimentação.
// BRL permite somar o movimento registrado; USD exige câmbio transacional e segue manual.
import type { Aporte, Conta, EstadoOutliers, SaldoContaInformado } from "@/types/outliers";
import { deltaDoMovimento } from "@/lib/caixinhas";
import { mesDeCaixa } from "@/lib/fechamento";
import { hojeISO } from "@/lib/avulsas";
import { anoMes } from "@/lib/outliers";
import { dataCivilValida } from "@/lib/validacaoPlano";
import { deltaDaTransferenciaNaConta, transferenciasDo } from "@/lib/transferencias";

/** Referência sugerida, sem fingir que o informe mensal legado tinha um dia. */
export function dataPadraoDoSaldo(estado: EstadoOutliers, mi: number): string {
  const { ano, mes } = anoMes(estado, mi);
  const prefixo = `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}`;
  const hoje = hojeISO();
  return hoje.startsWith(prefixo + "-") ? hoje
    : `${prefixo}-${new Date(ano, mes, 0).getDate()}`;
}

/** Mesma porta para formulário, fechamento e contexto; negativo pode ser dívida. */
export function validarInformeDeSaldo(
  estado: EstadoOutliers, mi: number, contaId: string, saldo: number,
  rendimento?: number, dataReferencia?: string,
): string | undefined {
  if (!Number.isInteger(mi) || mi < 0 || mi >= estado.config.totalMeses) return "Escolha um mês dentro do plano.";
  if (!Number.isFinite(saldo) || (rendimento !== undefined && !Number.isFinite(rendimento))) {
    return "Informe saldo e rendimento com números finitos.";
  }
  const conta = estado.contas?.find(c => c.id === contaId);
  if (!conta && (contaId !== "principal" || estado.contas?.some(c => c.principal))) return "Escolha uma conta cadastrada.";
  if (conta?.moeda === "BRL" && !conta.principal) {
    const data = dataReferencia ?? dataPadraoDoSaldo(estado, mi);
    if (!dataCivilValida(data) || mesCivil(estado, data) !== mi) return "A data do saldo deve ser válida e pertencer ao mês escolhido.";
  }
  return undefined;
}

/** Ausência explícita (null) não volta a herdar um cadastro editado depois. */
export function contaInvestimentoDoMovimento(estado: EstadoOutliers, movimento: Aporte): string | null {
  if (movimento.contaInvestimento !== undefined) return movimento.contaInvestimento;
  const meta = estado.metas.find(m => m.id === movimento.meta || m.nome === movimento.meta);
  return meta?.conta ?? null;
}

export function capturarVinculoInvestimento(estado: EstadoOutliers, movimento: Aporte): Aporte {
  if (movimento.contaInvestimento !== undefined) return movimento;
  const endereco = contaInvestimentoDoMovimento(estado, movimento);
  // O cadastro antigo aceitava referência órfã/principal. Congelar isso como um
  // endereço novo válido fabricaria localização: segue sem endereço, como antes.
  const contaInvestimento = estado.contas?.some(c => c.id === endereco && !c.principal) ? endereco : null;
  return { ...movimento, contaInvestimento };
}

/** Renomear preserva o endereço; remover ou trocar sua natureza perderia o histórico. */
export function travaDeContaComInvestimentos(
  estado: EstadoOutliers, contaId: string, substituta?: Conta,
): string | undefined {
  if (!estado.aportes.some(m => contaInvestimentoDoMovimento(estado, m) === contaId)) return undefined;
  const atual = estado.contas?.find(c => c.id === contaId);
  if (substituta && atual && substituta.id === contaId && substituta.tipo === atual.tipo
    && substituta.moeda === atual.moeda && Boolean(substituta.principal) === Boolean(atual.principal)) {
    return undefined;
  }
  return "Esta conta tem movimentos de caixinhas vinculados. Preserve o cadastro, o tipo e a moeda para manter o histórico.";
}

function mesCivil(estado: EstadoOutliers, data: string): number {
  const { ano, mes } = estado.config.mesZero;
  return Number(data.slice(0, 4)) * 12 + Number(data.slice(5, 7)) - (ano * 12 + mes);
}

/** O informe inclui os movimentos que a pessoa já registrou até a data escolhida. */
export function referenciaDoSaldoInvestimento(
  estado: EstadoOutliers, contaId: string, data: string, transferenciasIncorporadas?: string[],
): Pick<SaldoContaInformado, "data" | "movimentosIncorporados" | "transferenciasIncorporadas"> {
  return {
    data,
    ...(transferenciasIncorporadas === undefined ? {} : { transferenciasIncorporadas }),
    movimentosIncorporados: estado.aportes
      .filter(m => contaInvestimentoDoMovimento(estado, m) === contaId && m.data <= data)
      .map(m => m.id),
  };
}

/**
 * Migração de metadados: fixa o vínculo que ainda existe e os IDs já conhecidos
 * pelas âncoras. Não inventa dia para informe mensal nem muda valores/data/caixa.
 * Chamá-la antes de editar o cadastro impede que a edição mova dinheiro antigo.
 */
export function fixarVinculosDeInvestimento(estado: EstadoOutliers): EstadoOutliers {
  const aportes = estado.aportes.map(m => capturarVinculoInvestimento(estado, m));
  const mudouMovimento = aportes.some((m, i) => m !== estado.aportes[i]);
  const comVinculos = mudouMovimento ? { ...estado, aportes } : estado;
  const execucoes = { ...estado.execucoes };
  let mudouInforme = false;
  for (const [mes, ex] of Object.entries(estado.execucoes)) {
    if (!ex.saldosContas) continue;
    const saldosContas = { ...ex.saldosContas };
    let mudouMes = false;
    for (const [contaId, saldo] of Object.entries(ex.saldosContas)) {
      if (saldo.movimentosIncorporados !== undefined
        || !estado.contas?.some(c => c.id === contaId && c.tipo === "investimento")) continue;
      const incorporados = aportes.filter(m => m.contaInvestimento === contaId
        && (saldo.data ? m.data <= saldo.data : mesCivil(estado, m.data) <= Number(mes)));
      saldosContas[contaId] = { ...saldo, movimentosIncorporados: incorporados.map(m => m.id) };
      mudouMes = true;
    }
    if (mudouMes) {
      execucoes[Number(mes)] = { ...ex, saldosContas };
      mudouInforme = true;
    }
  }
  return mudouInforme ? { ...comVinculos, execucoes } : comVinculos;
}

export interface VariacaoInvestimento {
  valor: number;
  movimentos: string[];
  transferencias?: string[];
}

/**
 * Snapshot/informe sem data cobre o mês inteiro. Depois dele vale a competência
 * do caixa: um movimento novo posterior ao selo pode ter data no mês anterior,
 * mas movimenta o primeiro mês aberto. IDs incorporados nunca entram novamente.
 */
export function variacaoInvestimentoAposSaldo(
  estado: EstadoOutliers, conta: Conta, miAncora: number, ancora: SaldoContaInformado, miLeitura: number,
): VariacaoInvestimento {
  const movimentos: string[] = [];
  if (conta.tipo !== "investimento" || conta.moeda !== "BRL" || miLeitura < miAncora) {
    return { valor: 0, movimentos };
  }
  const incorporados = new Set(ancora.movimentosIncorporados ?? []);
  const transferenciasIncorporadas = new Set(ancora.transferenciasIncorporadas ?? []);
  const transferenciasPosteriores = new Set(ancora.transferenciasPosteriores ?? []);
  let total = 0;
  for (const m of estado.aportes) {
    if (m.transferenciaId && transferenciasDo(estado).some(t => t.id === m.transferenciaId)) continue;
    if (contaInvestimentoDoMovimento(estado, m) !== conta.id || incorporados.has(m.id)) continue;
    const civil = mesCivil(estado, m.data);
    if (civil > miLeitura) continue;
    const competencia = mesDeCaixa(estado, m.data);
    if (competencia > miLeitura || competencia < miAncora) continue;
    if (competencia === miAncora) {
      if (!ancora.data) continue;
      const temIdentidades = ancora.movimentosIncorporados !== undefined;
      const mesmoDiaNovo = m.data === ancora.data && temIdentidades;
      const roteadoAposSelo = civil >= 0 && civil < competencia && temIdentidades;
      if (m.data < ancora.data && !roteadoAposSelo) continue;
      if (m.data === ancora.data && !mesmoDiaNovo) continue;
    }
    total += Math.round(deltaDoMovimento(m) * 100);
    movimentos.push(m.id);
  }
  const transferencias: string[] = [];
  for (const t of transferenciasDo(estado)) {
    if (transferenciasIncorporadas.has(t.id) || (t.contaOrigem !== conta.id && t.contaDestino !== conta.id)) continue;
    const civil = mesCivil(estado, t.data);
    const competencia = mesDeCaixa(estado, t.data);
    const posteriorConfirmada = transferenciasPosteriores.has(t.id);
    if (civil > miLeitura || competencia > miLeitura || (competencia < miAncora && !posteriorConfirmada)) continue;
    if (t.data > hojeISO()) continue;
    if (competencia === miAncora && !posteriorConfirmada) {
      if (!ancora.data || t.data <= ancora.data) continue;
    }
    total += Math.round(deltaDaTransferenciaNaConta(t, conta.id) * 100);
    transferencias.push(t.id);
  }
  return { valor: total / 100, movimentos, ...(transferencias.length ? { transferencias } : {}) };
}

export interface SaldoInvestimentoLido {
  saldo: number;
  ancora: SaldoContaInformado;
  miAncora: number;
  deFechamento: boolean;
  variacao: VariacaoInvestimento;
}

/** Última âncora até o mês lido; o snapshot fechado ganha do informe desse mês. */
export function saldoDoInvestimento(
  estado: EstadoOutliers, conta: Conta, mi: number,
): SaldoInvestimentoLido | undefined {
  if (conta.tipo !== "investimento" || conta.moeda !== "BRL") return undefined;
  for (let m = mi; m >= 0; m--) {
    const ex = estado.execucoes[m];
    const fechado = ex?.fechado && !ex.fechado.reabertoEm ? ex.fechado : undefined;
    const fotografia = fechado?.resumo.investimentos?.[conta.id];
    const ancora = fotografia ?? ex?.saldosContas?.[conta.id];
    if (!ancora) continue;
    const variacao = variacaoInvestimentoAposSaldo(estado, conta, m, ancora, mi);
    return {
      saldo: (Math.round(ancora.saldo * 100) + Math.round(variacao.valor * 100)) / 100,
      ancora, miAncora: m, deFechamento: fotografia !== undefined, variacao,
    };
  }
  return undefined;
}

/** Fotografia independente do snapshot de caixa; não chama calcularSnapshot. */
export function snapshotDosInvestimentos(
  estado: EstadoOutliers, mi: number,
): Record<string, { saldo: number; movimentosIncorporados: string[]; transferenciasIncorporadas?: string[]; transferenciasPosteriores?: string[] }> {
  const ex = estado.execucoes[mi];
  if (ex?.fechado && !ex.fechado.reabertoEm && ex.fechado.resumo.investimentos) {
    return ex.fechado.resumo.investimentos;
  }
  const out: Record<string, { saldo: number; movimentosIncorporados: string[]; transferenciasIncorporadas?: string[]; transferenciasPosteriores?: string[] }> = Object.create(null);
  for (const conta of estado.contas ?? []) {
    const lido = saldoDoInvestimento(estado, conta, mi);
    if (!lido) continue;
    const incorporados = new Set(lido.ancora.movimentosIncorporados ?? []);
    for (const movimento of estado.aportes) {
      if (contaInvestimentoDoMovimento(estado, movimento) === conta.id
        && mesCivil(estado, movimento.data) <= mi && mesDeCaixa(estado, movimento.data) <= mi) {
        incorporados.add(movimento.id);
      }
    }
    const transferenciasIncorporadas = [...new Set([...(lido.ancora.transferenciasIncorporadas ?? []),
      ...(lido.variacao.transferencias ?? [])])];
    out[conta.id] = { saldo: lido.saldo, movimentosIncorporados: [...incorporados],
      ...(transferenciasIncorporadas.length ? { transferenciasIncorporadas } : {}),
      ...(lido.ancora.transferenciasPosteriores?.length
        ? { transferenciasPosteriores: lido.ancora.transferenciasPosteriores } : {}) };
  }
  return out;
}
