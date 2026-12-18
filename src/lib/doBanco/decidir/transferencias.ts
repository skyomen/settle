// AS TRANSFERÊNCIAS ENTRE DESTINOS (Fase 4, nó T24; desenho de 14/12, §2.2 passo 8; DEC-O-0019):
// o débito numa conta do plano e o crédito igual noutra, até 2 dias depois, são UMA
// transferência, na data da saída: nem gasto, nem entrada. Quem acha o par é o motor, uma vez
// por leitura (`Contexto.pares`); as pernas entre bancos do MESMO destino se anulam antes daqui.

import type { InstrumentoExtrato, TransferenciaInterna } from "@/types/outliers";
import { chaveDoVinculo, datasCasam, mesmoValor, TOLERANCIA_DO_BANCO, type ItemImportacaoExtrato } from "@/lib/importacaoExtrato";
import { dataCurta, fmtBRLcent } from "@/lib/outliers";
import { pendenciasDeSaldoDaTransferencia, transferenciasDo } from "@/lib/transferencias";
import { ligacaoValida } from "../ligacoes";
import type { TransacaoDoBanco } from "../tipos";
import type { Contexto, Decisor } from "./index";
import { itemDaTransacao } from "./item";

const outraConta = (ctx: Pick<Contexto, "estado">, par: TransacaoDoBanco) => (ligacaoValida(ctx.estado, par.conta_id)!.para as InstrumentoExtrato).id;

/**
 * A transferência que o dono já lançou (ou que a outra perna já criou) e esta perna confirma,
 * como no casamento (DEC-O-0019): mesmas contas, mesmo valor e data até 3 dias da saída, da
 * mais perto para a mais longe. A que outro movimento do banco desta conta já confirmou não
 * conta. Sem a outra perna (`par`), a conta do outro lado é qualquer uma.
 */
export function lancadasDaPerna(ctx: Pick<Contexto, "estado" | "para">, t: TransacaoDoBanco, par?: TransacaoDoBanco): TransferenciaInterna[] {
  const outra = par && outraConta(ctx, par);
  const saida = t.direcao === "saida" ? t : par ?? t;
  const [origem, destino] = t.direcao === "saida" ? [ctx.para.id, outra] : [outra, ctx.para.id];
  const usadas = new Set((ctx.estado.importacoesExtrato ?? [])
    .filter(r => r.chave.startsWith("pluggy:") && r.instrumento.tipo === "conta" && r.instrumento.id === ctx.para.id)
    .flatMap(r => r.vinculos.filter(v => v.tipo === "transferencia").map(v => v.id)));
  const longe = (data: string) => Math.abs(Date.parse(data) - Date.parse(saida.data));
  return transferenciasDo(ctx.estado).filter(tr => !usadas.has(tr.id) && mesmoValor(tr.valor, t.valor)
    && tr.contaOrigem === (origem ?? tr.contaOrigem) && tr.contaDestino === (destino ?? tr.contaDestino)
    && datasCasam(tr.data, saida.data, TOLERANCIA_DO_BANCO.conta)).sort((a, b) => longe(a.data) - longe(b.data));
}

/** A perna como o item que confirma a transferência lançada: a aplicação a confere na data dela. */
export function itemDaLancada(t: TransacaoDoBanco, para: InstrumentoExtrato, tr: TransferenciaInterna): ItemImportacaoExtrato {
  return { ...itemDaTransacao(t, para), tipo: "transferencia", data: tr.data, contaDestino: t.direcao === "saida" ? tr.contaDestino : tr.contaOrigem,
    vinculoExistente: { tipo: "transferencia", id: tr.id } };
}

/**
 * Com as duas pernas, as lançadas iguais são intercambiáveis e vence a de data mais perto; a
 * perna única casa com uma só, e com duas ou mais é a pergunta do empate. Sem nenhuma, as duas
 * pernas criam a transferência, e a perna única segue para A classificar.
 */
export const transferencias: Decisor = (ctx, t) => {
  if (ctx.para.tipo !== "conta") return undefined;
  const par = ctx.pares.get(t.id);
  const lancadas = lancadasDaPerna(ctx, t, par);
  if (lancadas.length === 1 || (par && lancadas.length)) return { tipo: "aplicar", item: itemDaLancada(t, ctx.para, lancadas[0]) };
  if (lancadas.length) return { tipo: "pergunta", candidatos: lancadas.map(tr => {
    const vinculo = { tipo: "transferencia" as const, id: tr.id };
    return { chave: chaveDoVinculo(vinculo), nome: `Transferência já registrada: ${tr.descricao || "entre contas"} · ${dataCurta(tr.data)} · ${fmtBRLcent(tr.valor)}`, vinculo };
  }) };
  if (!par) return undefined;
  const outra = outraConta(ctx, par);
  const saida = t.direcao === "saida" ? t : par;
  // o banco leu o saldo com tudo o que passou até o dia: a transferência de antes já está nele
  const movimento = { data: saida.data, valor: t.valor, contaOrigem: saida === t ? ctx.para.id : outra, contaDestino: saida === t ? outra : ctx.para.id };
  const confirmacoes = Object.fromEntries(pendenciasDeSaldoDaTransferencia(ctx.estado, movimento).map(p => [p.chave, true]));
  // a igual já confirmada por outro movimento desta conta é outra ocorrência: a livre teria casado acima
  return { tipo: "aplicar", item: { ...itemDaTransacao(t, ctx.para), tipo: "transferencia", data: saida.data, contaDestino: outra, confirmacoes, outraOcorrencia: true } };
};
