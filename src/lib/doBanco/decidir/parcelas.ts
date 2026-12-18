// AS PARCELAS (Fase 4, nó T22; desenho de 14/12, §2.2 passo 9 e §2.3; DEC-O-0019). A Pluggy
// não agrupa as parcelas de uma compra por id (pesquisa §4): a parcela N de M casa com o
// parcelado do plano no mesmo cartão que tem a parcela N de M naquele mês, com o valor dela
// ou o do centavo do arredondamento (`valorDaParcelaCasa`).

import type { InstrumentoExtrato } from "@/types/outliers";
import { mesAlvoParaGastoEmCartao } from "@/lib/ciclo";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { chaveDoVinculo, datasCasam, mesmoValor, valorDaParcelaCasa, type CandidatoDeVinculo, type ItemImportacaoExtrato } from "@/lib/importacaoExtrato";
import { fmtBRLcent, parcelaNoMes } from "@/lib/outliers";
import type { TransacaoDoBanco } from "../tipos";
import { casarComLancado, vinculosDoBanco } from "../vinculo";
import type { Contexto, Decisor } from "./index";
import { itemDaTransacao } from "./item";


/** A compra parcelada no cartão como item: com a parcela, ou undefined se não é parcela. */
export function itemDaParcela(t: TransacaoDoBanco, para: InstrumentoExtrato): ItemImportacaoExtrato | undefined {
  if (para.tipo !== "cartao" || t.direcao !== "saida" || !t.parcela || !t.parcelas || t.parcelas < 2) return undefined;
  return { ...itemDaTransacao(t, para), parcela: { numero: t.parcela, total: t.parcelas, ...(t.data_compra ? { compra: t.data_compra } : {}) } };
}

/**
 * O mês do parcelado em que cai a parcela N de M com o valor dela, a até um mês da fatura em
 * que o banco a postou: o parcelado antigo com o mesmo N de M em outro mês é outra compra. O mês
 * que outro movimento do banco já confirmou não conta, como no casamento (`casarComLancado`).
 */
export function candidatosDaParcela(ctx: Pick<Contexto, "estado" | "para">, item: ItemImportacaoExtrato): CandidatoDeVinculo[] {
  const { estado, para } = ctx;
  const usados = vinculosDoBanco(estado, para);
  const daFatura = mesAlvoParaGastoEmCartao(estado, para.id, item.data);
  return estado.linhas.flatMap(l => l.onde !== para.id || l.tipo !== "Saida" ? [] : Object.keys(l.valores).map(Number).flatMap(mi => {
    const noMes = parcelaNoMes(l, mi);
    // compra no cartão não tem tique: quem toca o caixa é o pagamento da fatura
    const valor = l.valores[mi];
    const vinculo = { tipo: "linha" as const, id: l.id, mes: mi };
    return noMes?.atual === item.parcela!.numero && noMes.total === item.parcela!.total && valorDaParcelaCasa(valor, item.valor)
      && Math.abs(mi - daFatura) <= 1 && !usados.has(chaveDoVinculo(vinculo))
      ? [{ chave: chaveDoVinculo(vinculo), nome: `${l.descricao} · parcela ${noMes.atual} de ${noMes.total} · ${fmtBRLcent(valor)}`, vinculo }] : [];
  }));
}

/**
 * Passo 9 pelo DEC-O-0019: um parcelado confirma; dois desempatam pela data da compra e depois
 * pelo valor ao centavo, e o que sobra é a pergunta do empate; nenhum cria o parcelado da
 * parcela N até M, em A classificar e sem perguntar (5 de 10 entra com as 6 que faltam). O lançamento à mão com a
 * mesma data e valor (a parcela lançada como compra) fica para o casamento: criar o
 * parcelado por cima dele contaria a parcela duas vezes.
 */
export const parcelas: Decisor = (ctx, t) => {
  const item = itemDaParcela(t, ctx.para);
  if (!item) return undefined;
  const candidatos = candidatosDaParcela(ctx, item);
  const linha = (c: CandidatoDeVinculo) => ctx.estado.linhas.find(l => l.id === c.vinculo.id)!;
  const compra = item.parcela!.compra;
  const desempates = [(c: CandidatoDeVinculo) => !!compra && datasCasam(linha(c).compra, compra, 1),
    (c: CandidatoDeVinculo) => mesmoValor(linha(c).valores[c.vinculo.mes!], item.valor)];
  const [um, ...outros] = desempates.reduce((cs, f) => (cs.some(f) ? cs.filter(f) : cs), candidatos);
  if (outros.length) return { tipo: "pergunta", candidatos };
  if (um) return { tipo: "aplicar", item: { ...item, vinculoExistente: um.vinculo } };
  const r = casarComLancado(ctx.estado, ctx.para, itemDaTransacao(t, ctx.para));
  if ("item" in r || r.candidatos.length) return undefined;
  return { tipo: "aplicar", item: { ...item, categoria: SEM_CATEGORIA }, criado: true };
};
