// A COSTURA DOS DECISORES (desenho de 14/12, §2.1 e §2.2): cada transação do bruto que ainda
// não tem referência no plano passa por esta lista, em ordem, e a primeira resposta vence.
// Os cortes 4 e 5 entram com um arquivo nesta pasta e uma linha na lista, sem disputar o
// mesmo trecho de código: faturas (T23), transferências entre destinos (T24), parcelas (T22)
// antes do casamento; regras (T26) entre o casamento e A classificar. Os pagadores da conta
// (DEC-O-0023) cercam o casamento: o Pix do familiar conhecido antes dele; a memória da linha e a
// primeira vez depois, porque o valor ao centavo vence o pagador lembrado (revisão de 15/12); e o
// "De quem é este Pix?" depois das regras. A linha do cartão (M4) também o cerca: a memória antes
// e a primeira vez depois. O decisor importa o item de `./item`, nunca de ".": o ciclo deixaria um
// buraco em `DECISORES`.

import type { EstadoOutliers, InstrumentoExtrato, LigacaoDoBanco } from "@/types/outliers";
import { mesAlvoParaGastoEmCartao } from "@/lib/ciclo";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { mesDeCaixa, mesFechado as fechado } from "@/lib/fechamento";
import type { CandidatoDeVinculo, ItemImportacaoExtrato } from "@/lib/importacaoExtrato";
import { mesLongo } from "@/lib/outliers";
import { contasParaTransferencia } from "@/lib/transferencias";
import type { BrutoDoBanco, TransacaoDoBanco } from "../tipos";
import { candidatosDoBanco, comVinculo } from "../vinculo";
import { itemDaTransacao } from "./item";
import { porRegra } from "./regras";
import { memoriaDoCartao, primeiraVezNoCartao } from "./cartao";
import { faturas } from "./faturas";
import { deQuemEOPix, doFamiliar, lembradaNoEmpate, pelaMemoria, primeiraVez } from "./pagadores";
import { parcelas } from "./parcelas";
import { transferencias } from "./transferencias";

export { candidatosDaParcela, itemDaParcela } from "./parcelas";
export { vagasNoCartao } from "./cartao";
export { itemDaLancada, lancadasDaPerna } from "./transferencias";

export interface Contexto {
  estado: EstadoOutliers;
  bruto: BrutoDoBanco;
  hoje: string;
  /** a ligação da conta do banco desta transação, e o instrumento do plano dela */
  ligacao: LigacaoDoBanco;
  para: InstrumentoExtrato;
  /** as pernas de transferência entre dois bancos do mesmo destino, que se anulam */
  anuladas: ReadonlySet<string>;
  /** a outra perna de cada transferência entre destinos diferentes (T24) */
  pares: ReadonlyMap<string, TransacaoDoBanco>;
}

export type Decisao =
  /** nada agora: espera (futuro, pendente da conta) ou histórico que fica calado */
  | { tipo: "nada" }
  | { tipo: "aviso"; motivo: string }
  /** o empate (DEC-O-0019); `deQuem`: o "De quem é este Pix?", com os familiares (DEC-O-0023) */
  | { tipo: "pergunta"; candidatos: CandidatoDeVinculo[]; deQuem?: true }
  /** `criado`: o lançamento nasce do banco, e não de um casamento com o que o dono lançou */
  | { tipo: "aplicar"; item: ItemImportacaoExtrato; criado?: true };

export type Decisor = (ctx: Contexto, t: TransacaoDoBanco) => Decisao | undefined;

/**
 * A PRINCIPAL SÓ RECEBE O SALDO: a importação de extrato não lança nela (é o caixa inteiro, e
 * as contas individuais são recorte dele), nem em conta fora do real. Dela o saldo entra
 * (§1.8) e os movimentos ficam calados, em vez de um aviso por movimento.
 */
const soSaldo: Decisor = (ctx) =>
  ctx.para.tipo === "conta" && !contasParaTransferencia(ctx.estado).some(c => c.id === ctx.para.id) ? { tipo: "nada" } : undefined;

/** Passo 3: o futuro e o pendente da conta esperam; o pendente do cartão entra marcado (DEC-O-0019). */
const esperar: Decisor = (ctx, t) =>
  t.data > ctx.hoje || (ctx.para.tipo === "conta" && t.situacao === "pendente") ? { tipo: "nada" } : undefined;

/**
 * As duas pernas entre dois bancos ligados à mesma conta do plano se anulam (DEC-O-0020, nota do
 * T24). Antes do plano ou em mês fechado não há o que anular: ficam caladas, sem o aviso do passo 5.
 */
const mesmoDestino: Decisor = (ctx, t) =>
  !ctx.anuladas.has(t.id) ? undefined
    : mesFechado(ctx, t) ? { tipo: "nada" }
      : { tipo: "aplicar", item: { ...itemDaTransacao(t, ctx.para), tipo: "ignorar" } };

/**
 * Passo 5: mês fechado não muda (DEC-O-0018) e não trava nada (DEC-O-0019). O que chegou do
 * banco depois da ligação vira aviso; o histórico que veio na primeira carga, e o de antes do
 * plano começar, fica calado.
 */
const mesFechado: Decisor = (ctx, t) => {
  const { ano, mes } = ctx.estado.config.mesZero;
  if (t.data < `${ano}-${String(mes).padStart(2, "0")}-01`) return { tipo: "nada" };
  // o mês da fatura no cartão, o de caixa na conta: o mesmo que o lançamento teria
  const mi = ctx.para.tipo === "cartao" ? mesAlvoParaGastoEmCartao(ctx.estado, ctx.para.id, t.data) : mesDeCaixa(ctx.estado, t.data);
  if (!fechado(ctx.estado, mi)) return undefined;
  return t.criado_pluggy > ctx.ligacao.desde
    ? { tipo: "aviso", motivo: `Chegou do banco para ${mesLongo(ctx.estado, mi)}, que está fechado.` } : { tipo: "nada" };
};

/**
 * Passos 10 e 11: um candidato casa sozinho; dois ou mais viram a pergunta, a não ser que a
 * memória de pagador ligue este movimento a um deles (DEC-O-0023): o empate de mesmo valor não
 * volta todo mês.
 */
const casamento: Decisor = (ctx, t) => {
  const item = itemDaTransacao(t, ctx.para);
  const candidatos = candidatosDoBanco(ctx.estado, ctx.para, item);
  const c = candidatos.length === 1 ? candidatos[0] : lembradaNoEmpate(ctx, t, candidatos);
  if (c) return { tipo: "aplicar", item: comVinculo(item, ctx.para, c) };
  return candidatos.length ? { tipo: "pergunta", candidatos } : undefined;
};

/**
 * Passo 13 pelo DEC-O-0019: sem candidato e sem regra, entra em A classificar sem perguntar.
 * No plano, A classificar é o lançamento do banco com a categoria `SEM_CATEGORIA`, a mesma
 * da importação de extrato: um nome novo de categoria entraria em budget, composição e
 * filtro como se fosse uma categoria de verdade. O crédito no cartão que chega aqui não é o
 * pagamento da fatura (o decisor de faturas o ignorou antes): entra como estorno.
 */
const aClassificar: Decisor = (ctx, t) =>
  ({ tipo: "aplicar", item: { ...itemDaTransacao(t, ctx.para), categoria: SEM_CATEGORIA }, criado: true });

export const DECISORES: readonly Decisor[] = [
  soSaldo,
  esperar,
  mesmoDestino,
  mesFechado,
  faturas,
  transferencias,
  parcelas,
  doFamiliar,
  memoriaDoCartao,
  casamento,
  pelaMemoria,
  primeiraVez,
  primeiraVezNoCartao,
  porRegra,
  deQuemEOPix,
  aClassificar,
];
