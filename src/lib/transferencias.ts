// Transferência interna é um registro com duas pontas. Caixa e saldos por conta
// leem suas pernas; receita, despesa, budget e família continuam neutros.
import type { Aporte, Conta, EstadoOutliers, SaldoContaInformado, TransferenciaInterna } from "@/types/outliers";
import { hojeISO } from "@/lib/avulsas";
import { mesDeCaixa, ultimoFechamento } from "@/lib/fechamento";
import { dataCivilValida } from "@/lib/validacaoPlano";

export function transferenciasDo(estado: EstadoOutliers): TransferenciaInterna[] {
  return estado.transferencias ?? [];
}

/** A principal representa o consolidado, não uma segunda conta individual. */
export function contasParaTransferencia(estado: EstadoOutliers): Conta[] {
  return (estado.contas ?? []).filter(c => (c.tipo === "corrente" || c.tipo === "investimento")
    && c.moeda === "BRL" && !c.principal);
}

/** Centavos entram e saem do mesmo evento, sem formar receita ou despesa. */
export function deltaDaTransferenciaNaConta(t: TransferenciaInterna, contaId: string): number {
  const centavos = Math.round(t.valor * 100);
  return ((t.contaDestino === contaId ? centavos : 0) - (t.contaOrigem === contaId ? centavos : 0)) / 100;
}

export function deltaDaTransferenciaNoCaixa(estado: EstadoOutliers, t: TransferenciaInterna): number {
  const correntes = new Set(contasParaTransferencia(estado).filter(c => c.tipo === "corrente").map(c => c.id));
  const centavos = Math.round(t.valor * 100);
  return ((correntes.has(t.contaDestino) ? centavos : 0) - (correntes.has(t.contaOrigem) ? centavos : 0)) / 100;
}

/** Um vínculo é identidade declarada, nunca coincidência de valor ou data. */
export function validarVinculoMovimentoTransferencia(estado: EstadoOutliers, m: Aporte): string | undefined {
  if (m.transferenciaId === undefined) return undefined;
  const t = transferenciasDo(estado).find(item => item.id === m.transferenciaId);
  if (!t) return "A transferência vinculada à caixinha não existe.";
  if (estado.aportes.some(item => item.id !== m.id && item.transferenciaId === t.id)) {
    return "Uma transferência só pode estar vinculada a um movimento de caixinha.";
  }
  const tipo = m.tipo ?? "aporte";
  if (m.caixa !== true || (tipo !== "aporte" && tipo !== "resgate")
    || m.data !== t.data || Math.round(m.valor * 100) !== Math.round(t.valor * 100)
    || m.valor !== t.valor) return "O movimento e a transferência vinculados devem ter tipo, data e valor compatíveis.";
  const investimento = m.contaInvestimento === undefined
    ? estado.metas.find(meta => meta.id === m.meta || meta.nome === m.meta)?.conta
    : m.contaInvestimento;
  if (typeof investimento !== "string" || !estado.contas?.some(c => c.id === investimento && c.tipo === "investimento" && c.moeda === "BRL")) {
    return "A caixinha vinculada deve indicar uma conta de investimento BRL.";
  }
  if ((tipo === "aporte" && (m.conta !== t.contaOrigem || investimento !== t.contaDestino))
    || (tipo === "resgate" && (investimento !== t.contaOrigem || m.conta !== t.contaDestino))) {
    return "As contas da caixinha e da transferência vinculadas não coincidem.";
  }
  return undefined;
}

export function transferenciaVinculadaACaixinha(estado: EstadoOutliers, id: string): boolean {
  return estado.aportes.some(m => m.transferenciaId === id);
}

export function validarTransferencia(
  estado: EstadoOutliers, t: Omit<TransferenciaInterna, "id"> & { id?: string },
): string | undefined {
  if (t.id !== undefined && (typeof t.id !== "string" || !t.id.trim()
    || Object.prototype.hasOwnProperty.call(Object.prototype, t.id) || t.id === "prototype")) {
    return "O identificador da transferência é inválido.";
  }
  if (!dataCivilValida(t.data)) return "Informe uma data válida para a transferência.";
  const mi = (Number(t.data.slice(0, 4)) - estado.config.mesZero.ano) * 12
    + Number(t.data.slice(5, 7)) - estado.config.mesZero.mes;
  if (mi < 0) return "A data está antes do início do plano. Confira a data da transferência.";
  if (mi >= estado.config.totalMeses) return "Expanda o horizonte do plano para registrar uma transferência nesta data.";
  if (!Number.isFinite(t.valor) || t.valor <= 0) return "Informe um valor maior que zero.";
  const centavos = Math.round(t.valor * 100);
  if (!Number.isSafeInteger(centavos) || Math.abs(t.valor * 100 - centavos) > 0.0000001 || centavos === 0) {
    return "Informe um valor em reais com até duas casas decimais.";
  }
  if (typeof t.descricao !== "undefined" && typeof t.descricao !== "string") return "A descrição deve ser um texto.";
  if (t.contaOrigem === t.contaDestino) return "Escolha contas diferentes para origem e destino.";
  const contas = contasParaTransferencia(estado);
  if (!contas.some(c => c.id === t.contaOrigem)) return "Escolha uma conta individual em reais para a origem.";
  if (!contas.some(c => c.id === t.contaDestino)) return "Escolha uma conta individual em reais para o destino.";
  return undefined;
}

export interface PendenciaSaldoTransferencia {
  chave: string;
  contaId: string;
  nome: string;
  mi: number;
  /** Ausente no informe mensal legado: não inventar dia para a âncora. */
  data?: string;
  saldo: number;
}

function mesmoEfeitoFinanceiro(a: Omit<TransferenciaInterna, "id">, b: Omit<TransferenciaInterna, "id">): boolean {
  return a.data === b.data && a.valor === b.valor
    && a.contaOrigem === b.contaOrigem && a.contaDestino === b.contaDestino;
}

/** A decisão por ID também vale no mês legado, sem inventar seu dia de referência. */
export function pendenciasDeSaldoDaTransferencia(
  estado: EstadoOutliers, t: Omit<TransferenciaInterna, "id"> & { id?: string },
): PendenciaSaldoTransferencia[] {
  const anterior = t.id ? transferenciasDo(estado).find(item => item.id === t.id) : undefined;
  if (anterior && mesmoEfeitoFinanceiro(anterior, t)) return [];
  const pontas = [t.contaOrigem, t.contaDestino];
  const pendencias: PendenciaSaldoTransferencia[] = [];
  const competencia = mesDeCaixa(estado, t.data);
  for (const [mes, ex] of Object.entries(estado.execucoes)) {
    for (const contaId of pontas) {
      const saldo = ex.saldosContas?.[contaId];
      const conta = estado.contas?.find(c => c.id === contaId);
      const mi = Number(mes);
      if (!saldo || !conta || (saldo.data ? saldo.data < t.data : competencia > mi)) continue;
      pendencias.push({ chave: `${mi}:${contaId}`, contaId, nome: conta.nome, mi, data: saldo.data, saldo: saldo.saldo });
    }
  }
  return pendencias.sort((a, b) => a.mi - b.mi || a.contaId.localeCompare(b.contaId));
}

export interface ReferenciaTransferenciasNoSaldo {
  transferenciasIncorporadas: string[];
  transferenciasPosteriores: string[];
  erro?: string;
}

/** O informe pergunta por identidade; data igual/anterior não prova liquidação bancária. */
export function referenciaDasTransferenciasNoSaldo(
  estado: EstadoOutliers, contaId: string, data: string, confirmacoes?: Record<string, boolean>,
): ReferenciaTransferenciasNoSaldo {
  const incorporadas: string[] = [];
  const posteriores: string[] = [];
  for (const t of transferenciasDo(estado)) {
    if (t.data > data || (t.contaOrigem !== contaId && t.contaDestino !== contaId)) continue;
    const inclusa = confirmacoes?.[t.id];
    if (typeof inclusa !== "boolean") return { transferenciasIncorporadas: incorporadas,
      transferenciasPosteriores: posteriores, erro: `Confirme se a transferência de ${t.data} já está incluída no saldo informado.` };
    (inclusa ? incorporadas : posteriores).push(t.id);
  }
  return { transferenciasIncorporadas: incorporadas, transferenciasPosteriores: posteriores };
}

/** Diferença factual a preservar além do saldo recém-informado. */
export function ajusteDasTransferenciasAposInforme(
  estado: EstadoOutliers, contaId: string, mi: number, data: string, incorporadas: string[],
): number {
  const base = ultimoFechamento(estado, mi);
  const jaIncluidas = new Set(incorporadas);
  let centavos = 0;
  for (const t of transferenciasDo(estado)) {
    if (t.data > hojeISO() || (t.contaOrigem !== contaId && t.contaDestino !== contaId)
      || (t.data <= data && jaIncluidas.has(t.id))) continue;
    const competencia = mesDeCaixa(estado, t.data);
    if (competencia <= (base?.mi ?? -1) || competencia > mi) continue;
    centavos += Math.round(deltaDaTransferenciaNaConta(t, contaId) * 100);
  }
  return centavos / 100;
}

function fechamentoAtivoComTransferencia(estado: EstadoOutliers, id: string): boolean {
  return Object.values(estado.execucoes).some(ex => {
    const f = ex.fechado;
    return !!f && !f.reabertoEm && (f.resumo.transferenciasIncorporadas?.includes(id)
      || Object.values(f.resumo.investimentos ?? {}).some(s => s.transferenciasIncorporadas?.includes(id)));
  });
}

export function travaDeExclusaoTransferencia(estado: EstadoOutliers, id: string): string | undefined {
  const t = transferenciasDo(estado).find(item => item.id === id);
  if (estado.aportes.some(m => m.transferenciaId === id)) {
    return "Remova o movimento vinculado na caixinha antes de alterar ou excluir esta transferência.";
  }
  if (fechamentoAtivoComTransferencia(estado, id)) {
    return "Reabra o fechamento que incorporou a transferência antes de alterar ou excluir.";
  }
  if (t && Object.values(estado.execucoes).some(ex => {
    const f = ex.fechado;
    if (!f || f.reabertoEm) return false;
    const instante = new Date(f.em);
    const dia = `${instante.getFullYear()}-${String(instante.getMonth() + 1).padStart(2, "0")}-${String(instante.getDate()).padStart(2, "0")}`;
    return t.data <= dia;
  })) return "Reabra o fechamento antigo antes de corrigir uma transferência deste período.";
  if (t && Object.entries(estado.execucoes).some(([mes, ex]) => [t.contaOrigem, t.contaDestino].some(contaId => {
    const saldo = ex.saldosContas?.[contaId];
    return saldo && (saldo.data ? t.data <= saldo.data : mesDeCaixa(estado, t.data) <= Number(mes))
      && !saldo.transferenciasIncorporadas?.includes(id) && !saldo.transferenciasPosteriores?.includes(id);
  }))) return "Informe novamente o saldo após a transferência para confirmar se ela já estava incluída.";
  return undefined;
}

/** Retira a decisão antiga e sua compensação antes de editar/excluir o fato aberto. */
function retirarTransferenciaDasReferencias(estado: EstadoOutliers, t: TransferenciaInterna): EstadoOutliers {
  const execucoes = { ...estado.execucoes };
  let mudou = false;
  for (const contaId of [t.contaOrigem, t.contaDestino]) {
    let anteriorIncorporada = false;
    const delta = deltaDaTransferenciaNaConta(t, contaId);
    const corrente = estado.contas?.find(c => c.id === contaId)?.tipo === "corrente";
    const meses = Object.keys(estado.execucoes).map(Number).sort((a, b) => a - b);
    for (const mi of meses) {
      const ex = execucoes[mi];
      const saldo = ex.saldosContas?.[contaId];
      if (!saldo) continue;
      const incorporada = saldo.transferenciasIncorporadas?.includes(t.id) ?? false;
      const posterior = saldo.transferenciasPosteriores?.includes(t.id) ?? false;
      if (!incorporada && !posterior) continue;
      const ajuste = (Number(incorporada) - Number(anteriorIncorporada)) * delta;
      const atualizado: SaldoContaInformado = {
        ...saldo,
        ...(corrente && saldo.conciliacao !== undefined
          ? { conciliacao: Math.round((saldo.conciliacao + ajuste) * 100) / 100 } : {}),
        ...(saldo.transferenciasIncorporadas !== undefined
          ? { transferenciasIncorporadas: saldo.transferenciasIncorporadas.filter(id => id !== t.id) } : {}),
        ...(saldo.transferenciasPosteriores !== undefined
          ? { transferenciasPosteriores: saldo.transferenciasPosteriores.filter(id => id !== t.id) } : {}),
      };
      execucoes[mi] = { ...ex, saldosContas: { ...ex.saldosContas, [contaId]: atualizado } };
      anteriorIncorporada = incorporada;
      mudou = true;
    }
  }
  return mudou ? { ...estado, execucoes } : estado;
}

/** Retrodatação dentro de um mês selado antes do selo exige reabertura explícita. */
function travaDeNovaTransferenciaEmFechamento(estado: EstadoOutliers, t: TransferenciaInterna): string | undefined {
  const mi = (Number(t.data.slice(0, 4)) - estado.config.mesZero.ano) * 12
    + Number(t.data.slice(5, 7)) - estado.config.mesZero.mes;
  const fechado = estado.execucoes[mi]?.fechado;
  if (!fechado || fechado.reabertoEm || mesDeCaixa(estado, t.data) !== mi) return undefined;
  const instante = new Date(fechado.em);
  const dia = `${instante.getFullYear()}-${String(instante.getMonth() + 1).padStart(2, "0")}-${String(instante.getDate()).padStart(2, "0")}`;
  return t.data <= dia
    ? "Reabra o mês fechado para registrar uma transferência anterior ao selo."
    : "Expanda o horizonte ou reabra o último mês fechado antes de registrar esta transferência.";
}

export interface AlteracaoDeTransferencia { estado: EstadoOutliers; erro?: string }

/** O chamador fornece o id: gerar identificadores não faz parte da operação pura. */
export function gravarTransferencia(
  estado: EstadoOutliers, transferencia: TransferenciaInterna, confirmacoes?: Record<string, boolean>,
  movimentoCaixinhaId?: string,
): AlteracaoDeTransferencia {
  if (typeof transferencia.id !== "string") return { estado, erro: "O identificador da transferência é obrigatório." };
  const erro = validarTransferencia(estado, transferencia);
  if (erro) return { estado, erro };
  const atuais = transferenciasDo(estado);
  const anterior = atuais.find(t => t.id === transferencia.id);
  if (anterior && movimentoCaixinhaId !== undefined) {
    return { estado, erro: "Vincule a caixinha ao criar a transferência; para alterar o vínculo, confira os saldos antes." };
  }
  if (anterior && mesmoEfeitoFinanceiro(anterior, transferencia)) {
    if (anterior.descricao === transferencia.descricao) return { estado };
    return { estado: { ...estado, transferencias: atuais.map(t => t.id === transferencia.id ? { ...transferencia } : t) } };
  }
  if (anterior) {
    const trava = travaDeExclusaoTransferencia(estado, transferencia.id);
    if (trava) return { estado, erro: trava };
  }
  const travaDeSelo = travaDeNovaTransferenciaEmFechamento(estado, transferencia);
  if (travaDeSelo) return { estado, erro: travaDeSelo };
  let movimentoVinculado: Aporte | undefined;
  if (movimentoCaixinhaId !== undefined) {
    movimentoVinculado = estado.aportes.find(m => m.id === movimentoCaixinhaId);
    if (!movimentoVinculado) return { estado, erro: "O movimento de caixinha escolhido não existe." };
    if (movimentoVinculado.transferenciaId) {
      return { estado, erro: "Este movimento de caixinha já está vinculado a outra transferência." };
    }
    const endereco = movimentoVinculado.contaInvestimento === undefined
      ? estado.metas.find(meta => meta.id === movimentoVinculado.meta || meta.nome === movimentoVinculado.meta)?.conta ?? null
      : movimentoVinculado.contaInvestimento;
    const candidato: Aporte = { ...movimentoVinculado, transferenciaId: transferencia.id, contaInvestimento: endereco };
    const erroVinculo = validarVinculoMovimentoTransferencia({ ...estado, transferencias: [...atuais, transferencia] }, candidato);
    if (erroVinculo) return { estado, erro: erroVinculo };
    if (Object.values(estado.execucoes).some(ex =>
      (ex.fechado && !ex.fechado.reabertoEm && (ex.fechado.resumo.movimentosCaixinhasIncorporados?.includes(candidato.id)
        || Object.values(ex.fechado.resumo.investimentos ?? {}).some(s => s.movimentosIncorporados.includes(candidato.id))))
      || Object.values(ex.saldosContas ?? {}).some(s => s.movimentosIncorporados?.includes(candidato.id))
      || [transferencia.contaOrigem, transferencia.contaDestino].some(contaId => {
        const saldo = ex.saldosContas?.[contaId];
        return saldo?.data && candidato.data <= saldo.data;
      }))) {
      return { estado, erro: "Confira ou reabra os saldos que já incorporaram a caixinha antes de vinculá-la." };
    }
    movimentoVinculado = candidato;
  }
  const base = anterior ? retirarTransferenciaDasReferencias(estado, anterior) : estado;
  const pendencias = pendenciasDeSaldoDaTransferencia({ ...base,
    transferencias: atuais.filter(t => t.id !== transferencia.id) }, transferencia);
  for (const p of pendencias) {
    if (typeof confirmacoes?.[p.chave] !== "boolean") {
      const totalMeses = estado.config.mesZero.ano * 12 + estado.config.mesZero.mes - 1 + p.mi;
      const referencia = p.data ?? `${String(totalMeses % 12 + 1).padStart(2, "0")}/${Math.floor(totalMeses / 12)}`;
      return { estado, erro: `Confirme se a transferência já estava incluída no saldo informado de ${p.nome} em ${referencia}.` };
    }
  }
  const existe = anterior !== undefined;
  const transferencias = existe
    ? atuais.map(t => t.id === transferencia.id ? { ...transferencia } : t)
    : [...atuais, { ...transferencia }];
  const aportes = movimentoVinculado
    ? estado.aportes.map(m => m.id === movimentoVinculado.id ? movimentoVinculado : m)
    : estado.aportes;
  if (pendencias.length === 0) return { estado: { ...base, transferencias, aportes } };
  const execucoes = { ...base.execucoes };
  const porConta = new Map<string, boolean>();
  for (const p of pendencias) {
    const ex = execucoes[p.mi];
    const saldo = ex.saldosContas![p.contaId];
    const incorporada = confirmacoes![p.chave];
    const anteriorIncorporada = porConta.get(p.contaId) ?? false;
    const delta = deltaDaTransferenciaNaConta(transferencia, p.contaId);
    const conta = estado.contas?.find(c => c.id === p.contaId);
    const novaConciliacao = conta?.tipo === "corrente" && saldo.conciliacao !== undefined
      ? Math.round((saldo.conciliacao + (Number(incorporada) - Number(anteriorIncorporada)) * -delta) * 100) / 100
      : saldo.conciliacao;
    const atualizado: SaldoContaInformado = {
      ...saldo,
      ...(novaConciliacao !== undefined ? { conciliacao: novaConciliacao } : {}),
      transferenciasIncorporadas: incorporada
        ? [...(saldo.transferenciasIncorporadas ?? []), transferencia.id] : saldo.transferenciasIncorporadas,
      transferenciasPosteriores: incorporada
        ? saldo.transferenciasPosteriores : [...(saldo.transferenciasPosteriores ?? []), transferencia.id],
    };
    execucoes[p.mi] = { ...ex, saldosContas: { ...ex.saldosContas, [p.contaId]: atualizado } };
    porConta.set(p.contaId, incorporada);
  }
  return { estado: { ...base, execucoes, transferencias, aportes } };
}

export function removerTransferenciaDoEstado(estado: EstadoOutliers, id: string): EstadoOutliers {
  if (travaDeExclusaoTransferencia(estado, id)) return estado;
  const atuais = transferenciasDo(estado);
  const transferencias = atuais.filter(t => t.id !== id);
  if (transferencias.length === atuais.length) return estado;
  const anterior = atuais.find(t => t.id === id)!;
  return { ...retirarTransferenciaDasReferencias(estado, anterior), transferencias };
}

/** Sem cadastro individual nas duas pontas o fato perde sua identidade financeira. */
export function travaDeContaComTransferencias(
  estado: EstadoOutliers, contaId: string, substituta?: Conta,
): string | undefined {
  if (!transferenciasDo(estado).some(t => t.contaOrigem === contaId || t.contaDestino === contaId)) return undefined;
  if (!substituta) return "Esta conta possui transferências. Exclua ou corrija esses registros antes de remover a conta.";
  const atual = estado.contas?.find(c => c.id === contaId);
  if (substituta.id !== contaId || substituta.tipo !== atual?.tipo || substituta.moeda !== "BRL" || substituta.principal) {
    return "Uma conta com transferências deve preservar seu id, tipo e moeda BRL individual.";
  }
  return undefined;
}

/** Mesma competência do caixa e mesmo corte de realizado das avulsas de conta. */
export function transferenciasNoMes(
  estado: EstadoOutliers, mi: number, hoje: string = hojeISO(),
): TransferenciaInterna[] {
  return transferenciasDo(estado).filter(t => t.data <= hoje && mesDeCaixa(estado, t.data) === mi);
}

/** IDs conhecidos que realmente cabem no fechamento; agendadas não entram no selo. */
export function idsDasTransferenciasNoFechamento(estado: EstadoOutliers, mi: number): string[] {
  const limite = hojeISO();
  return transferenciasDo(estado).filter(t => t.data <= limite && mesDeCaixa(estado, t.data) === mi).map(t => t.id);
}

/** Transferências cruzando corrente/investimento mudam só o caixa, com sinal. */
export function caixaTransferenciasNoMes(
  estado: EstadoOutliers, mi: number, incluirAgendadas = false, hoje: string = hojeISO(),
): number {
  let centavos = 0;
  for (const t of transferenciasDo(estado)) {
    if (!incluirAgendadas && t.data > hoje) continue;
    const selado = Object.entries(estado.execucoes).find(([, ex]) => {
      const f = ex.fechado;
      if (!f || f.reabertoEm || !f.resumo.transferenciasIncorporadas?.includes(t.id)) return false;
      const instante = new Date(f.em);
      const dia = `${instante.getFullYear()}-${String(instante.getMonth() + 1).padStart(2, "0")}-${String(instante.getDate()).padStart(2, "0")}`;
      return t.data <= dia;
    });
    const competencia = selado ? Number(selado[0]) : mesDeCaixa(estado, t.data);
    if (competencia === mi) centavos += Math.round(deltaDaTransferenciaNoCaixa(estado, t) * 100);
  }
  return centavos / 100;
}
