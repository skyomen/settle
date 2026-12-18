// MOTOR DAS CAIXINHAS 2.0 (spec 29/07): movimentos com efeito no caixa.
//
// O Aporte de sempre virou MOVIMENTO com tipo (aporte, rendimento, resgate):
// - saldo da caixinha = aportes + rendimentos - resgates (o saldo COMPOSTO);
// - aporte e resgate NOVOS nascem com `caixa: true` e entram no realizado do mês
//   na data real (aporte tira dinheiro da conta, resgate devolve); rendimento
//   nunca toca o caixa: é o investimento crescendo dentro da caixinha;
// - registro LEGADO não tem flag nenhuma e segue inerte no caixa: nenhum saldo
//   ou fechamento passado muda um centavo (prova de equivalência nos testes).
//
// O plano/forecast (`resumoMes`) não conhece movimento de caixinha: a sobra
// projetada é sempre pré-aportes, porque aportar é decisão do momento. Quem
// sente o movimento é o realizado (`totaisRealizados`), o saldo esperado e a
// curva diária do mês (evento no dia real, como os recebimentos da família).

import { Aporte, EstadoOutliers, Meta, TipoMovimento } from "@/types/outliers";
import { novoId } from "@/lib/avulsas";
import { dataCivilValida } from "@/lib/validacaoPlano";
// ciclo consciente, como a volta outliers -> fechamento: chamada em tempo de execução
import { mesDeCaixa } from "@/lib/fechamento";
import { anoMes } from "@/lib/outliers";
import { transferenciasDo, validarVinculoMovimentoTransferencia } from "@/lib/transferencias";

// ---------- identidade do movimento ----------

// O CAMPO `meta` DO MOVIMENTO CARREGA NOME OU ID (P0-2 da auditoria de 01/08). O
// registro sempre foi pelo NOME da caixinha, e renomear a meta descolava os movimentos
// dela: o saldo composto caía em silêncio. Desde o conserto, movimento NOVO grava o ID
// (imune a rename) e o rename reaponta os legados por nome na mesma mutação
// (OutliersContext, `upsertMeta`). Toda leitura aceita os dois: `movimentosDa` e
// `guardadoPorMeta` casam por nome OU id, então nenhum registro antigo muda de valor.

/** O id da meta a que `ref` (nome ou id) se refere; fora do cadastro, o próprio ref. */
export function idDaMetaRef(estado: EstadoOutliers, ref: string): string {
  return estado.metas.find(x => x.id === ref || x.nome === ref)?.id ?? ref;
}

/**
 * O NOME da caixinha de um movimento, para exibição: resolve `m.meta` (nome ou id)
 * pelo cadastro. Movimento órfão (a caixinha foi removida) mostra o rastro gravado,
 * que no legado é o próprio nome e nunca fica em branco.
 */
export function nomeDaMetaDoMovimento(estado: EstadoOutliers, m: Aporte): string {
  const meta = estado.metas.find(x => x.id === m.meta || x.nome === m.meta);
  if (meta) return meta.nome;
  // O legado pode guardar o próprio nome. Um identificador de cadastro não é nome.
  return /^(?:meta|seed|pot|caixinha)[-_]|^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(m.meta)
    ? "Caixinha removida (identificação pendente)"
    : m.meta;
}

/** O tipo declarado; registro pré-Caixinhas 2.0 é sempre aporte. */
export function tipoDoMovimento(m: Aporte): TipoMovimento {
  return m.tipo ?? "aporte";
}

/** O que o movimento faz com o SALDO da caixinha: resgate abate, o resto soma. */
export function deltaDoMovimento(m: Aporte): number {
  return tipoDoMovimento(m) === "resgate" ? -m.valor : m.valor;
}

/**
 * Movimento novo: aporte e resgate nascem mexendo no caixa (dinheiro que JÁ se
 * moveu na data informada, sem conceito de tick); rendimento nunca mexe.
 */
export function novoMovimento(
  dados: Omit<Aporte, "id" | "tipo" | "caixa">, tipo: TipoMovimento,
): Aporte {
  // rendimento não toca o caixa, então também não tem conta de origem: o campo é
  // descartado AQUI para nenhum formulário conseguir gravar um rendimento "de" alguém
  const { conta, ...resto } = dados;
  return {
    ...resto,
    ...(tipo !== "rendimento" && conta ? { conta } : {}),
    id: novoId("ap"),
    tipo,
    caixa: tipo !== "rendimento",
  };
}

// ---------- meta ou pote ----------

/** O alvo declarado; pote não tem e conta como zero em qualquer soma. */
export function alvoDaMeta(m: Meta): number {
  return m.alvo ?? 0;
}

/** Caixinha sem alvo é POTE de patrimônio: saldo e histórico, sem barra nem prazo. */
export function ehPote(m: Meta): boolean {
  return alvoDaMeta(m) <= 0;
}

// ---------- saldo composto ----------

/** Movimentos da caixinha (registrados pelo nome ou pelo id da meta), mais novos primeiro. */
export function movimentosDa(estado: EstadoOutliers, meta: Meta): Aporte[] {
  return estado.aportes
    .filter(m => m.meta === meta.nome || m.meta === meta.id)
    .sort((a, b) => b.data.localeCompare(a.data));
}

export interface TotaisCaixinha {
  aportado: number;
  rendido: number;
  resgatado: number;
  /** aportado + rendido - resgatado: o número grande do card */
  saldo: number;
}

/** Totais por tipo de movimento da caixinha: o detalhe discreto do card. */
export function totaisDaCaixinha(estado: EstadoOutliers, meta: Meta): TotaisCaixinha {
  const t: TotaisCaixinha = { aportado: 0, rendido: 0, resgatado: 0, saldo: 0 };
  for (const m of movimentosDa(estado, meta)) {
    const tipo = tipoDoMovimento(m);
    if (tipo === "aporte") t.aportado += m.valor;
    else if (tipo === "rendimento") t.rendido += m.valor;
    else t.resgatado += m.valor;
  }
  t.saldo = t.aportado + t.rendido - t.resgatado;
  return t;
}

/** O saldo composto da caixinha: aportes + rendimentos - resgates. */
export function saldoDaCaixinha(estado: EstadoOutliers, meta: Meta): number {
  return totaisDaCaixinha(estado, meta).saldo;
}

/** Saldo que já existia no dia escolhido; aportes futuros nunca autorizam resgate. */
export function saldoDaCaixinhaNaData(estado: EstadoOutliers, meta: Meta, data: string): number {
  return movimentosDa(estado, meta)
    .filter(m => m.data <= data)
    .reduce((s, m) => s + Math.round(deltaDoMovimento(m) * 100), 0) / 100;
}

/**
 * Conferir a sequência toda protege também resgates que já usam um aporte editado
 * ou excluído. Um negativo legado permanece visível até ser corrigido, mas nunca
 * autoriza outro resgate nem pode piorar por uma nova operação (DEC-O-0005/Q6).
 */
export function validarAlteracaoDeMovimentos(estado: EstadoOutliers, movimentos: Aporte[]): string | undefined {
  const proximo = { ...estado, aportes: movimentos };
  for (const m of movimentos) {
    const anterior = estado.aportes.find(a => a.id === m.id);
    if (anterior?.transferenciaId && anterior.transferenciaId !== m.transferenciaId) {
      return "Preserve o vínculo com a transferência ao editar este movimento.";
    }
    const erroVinculo = validarVinculoMovimentoTransferencia(proximo, m);
    if (erroVinculo) return erroVinculo;
  }
  const ordenados = (lista: Aporte[]) => [...lista].sort((a, b) => a.data.localeCompare(b.data));
  const saldos = new Map<string, number>();
  const anteriores = new Map<string, { movimento: Aporte; saldo: number }>();
  for (const m of ordenados(estado.aportes)) {
    const chave = idDaMetaRef(estado, m.meta);
    const saldo = (saldos.get(chave) ?? 0) + Math.round(deltaDoMovimento(m) * 100);
    saldos.set(chave, saldo);
    anteriores.set(m.id, { movimento: m, saldo });
  }
  saldos.clear();
  const ids = new Set<string>();
  for (const m of ordenados(movimentos)) {
    if (ids.has(m.id)) return "Este movimento já está registrado.";
    ids.add(m.id);
    const chave = idDaMetaRef(estado, m.meta);
    const saldo = (saldos.get(chave) ?? 0) + Math.round(deltaDoMovimento(m) * 100);
    saldos.set(chave, saldo);
    const anterior = anteriores.get(m.id);
    const igual = anterior && anterior.movimento.data === m.data
      && anterior.movimento.valor === m.valor
      && tipoDoMovimento(anterior.movimento) === tipoDoMovimento(m)
      && idDaMetaRef(estado, anterior.movimento.meta) === chave;
    if (!dataCivilValida(m.data)) return "Informe uma data válida para o movimento.";
    if (!Number.isFinite(m.valor) || (!igual && tipoDoMovimento(m) !== "rendimento" && m.valor <= 0)) {
      return "Informe um valor válido para o movimento.";
    }
    if (saldo < 0 && (!igual || saldo < Math.min(0, anterior.saldo))) {
      return "O movimento deixaria a caixinha sem saldo para um resgate. Confira o valor e o saldo na data escolhida.";
    }
  }
  return undefined;
}

/** Arquivar não movimenta dinheiro. Só um cadastro sem movimentos pode desaparecer. */
export function removerOuArquivarMeta(estado: EstadoOutliers, id: string): EstadoOutliers {
  const meta = estado.metas.find(m => m.id === id);
  if (!meta) return estado;
  if (movimentosDa(estado, meta).length > 0) {
    return { ...estado, metas: estado.metas.map(m => m.id === id ? { ...m, arquivada: true } : m) };
  }
  return { ...estado, metas: estado.metas.filter(m => m.id !== id) };
}

// ---------- efeito no caixa do mês ----------

/** IDs conhecidos no fechamento; inclui caixinhas sem conta de investimento. */
export function idsDasCaixinhasNoFechamento(estado: EstadoOutliers, mi: number): string[] {
  const { ano, mes } = anoMes(estado, mi);
  const limite = `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}`;
  return estado.aportes.filter(m => m.data.slice(0, 7) <= limite && mesDeCaixa(estado, m.data) <= mi).map(m => m.id);
}

function mesesConsolidadosDosMovimentos(estado: EstadoOutliers): Map<string, number> {
  const meses = new Map<string, number>();
  for (const [mes, ex] of Object.entries(estado.execucoes)) {
    const f = ex.fechado;
    if (!f || f.reabertoEm) continue;
    const ids = new Set(f.resumo?.movimentosCaixinhasIncorporados ?? []);
    // Compatibilidade do primeiro formato de fotografia de investimento.
    for (const investimento of Object.values(f.resumo?.investimentos ?? {})) {
      for (const id of investimento.movimentosIncorporados) ids.add(id);
    }
    for (const id of ids) meses.set(id, Math.min(meses.get(id) ?? Number(mes), Number(mes)));
  }
  return meses;
}

/**
 * Movimentos com efeito de caixa cujo MÊS DE CAIXA é `mi`, em ordem cronológica.
 * Data de mês já selado rola para o primeiro mês aberto (decisão dele, 24/08): o
 * aporte de dia 24 num agosto fechado desce o caixa de setembro, sem esperar dia 1.
 */
export function movimentosComCaixaNoMes(estado: EstadoOutliers, mi: number): Aporte[] {
  const consolidados = mesesConsolidadosDosMovimentos(estado);
  return estado.aportes
    // O snapshot preserva o compromisso no mês em que já foi contado. Isso também
    // mantém a divisão por conta daquele mês, da qual os grupos futuros partem.
    .filter(m => m.caixa === true && !transferenciasDo(estado).some(t => t.id === m.transferenciaId)
      && Math.min(mesDeCaixa(estado, m.data), consolidados.get(m.id) ?? Infinity) === mi)
    .sort((a, b) => a.data.localeCompare(b.data));
}

export interface CaixaCaixinhasMes {
  /** aportes novos do mês: dinheiro que SAIU da conta para as caixinhas */
  aportes: number;
  /** resgates novos do mês: dinheiro que VOLTOU das caixinhas para a conta */
  resgates: number;
}

/** Soma dos movimentos com caixa do mês, por lado. Rendimento nunca aparece aqui. */
export function caixaCaixinhasNoMes(estado: EstadoOutliers, mi: number): CaixaCaixinhasMes {
  const r: CaixaCaixinhasMes = { aportes: 0, resgates: 0 };
  for (const m of movimentosComCaixaNoMes(estado, mi)) {
    if (tipoDoMovimento(m) === "resgate") r.resgates += m.valor;
    else r.aportes += m.valor;
  }
  return r;
}

/**
 * O líquido que os movimentos do mês fazem no caixa: resgates - aportes.
 * Negativo = o mês guardou mais do que resgatou. É a linha "Movimentos de
 * caixinhas" do wizard de fechamento, em tom neutro: guardar não é erro.
 */
export function liquidoCaixinhasNoMes(estado: EstadoOutliers, mi: number): number {
  const { aportes, resgates } = caixaCaixinhasNoMes(estado, mi);
  return resgates - aportes;
}
