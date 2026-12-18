// AS FATURAS (Fase 4, nó T23; desenho de 14/12, §2.2 passos 6 e 7 e §2.3; DEC-O-0018): o
// débito na conta que paga o cartão tica a fatura com o valor pago, e o crédito do mesmo
// pagamento no cartão é ignorado. O banco é a verdade: a fatura que o dono já marcou paga com
// outro valor fica com o do banco, e a paga em partes fica com a soma delas, sem pergunta, quando
// o banco traz o total. Com a fatura fechada no bruto, o tique pago com centavos de diferença
// termina no total dela, e o centavo fica na conta (M5, `informarFaturasDoBanco`); o pagamento
// parcial de verdade fica como foi pago. Mês fechado já virou aviso antes daqui.

import type { Cartao, InstrumentoExtrato } from "@/types/outliers";
import { mesAlvoParaGastoEmCartao } from "@/lib/ciclo";
import { chaveFatura, execucaoDoMes, faturaPrevista } from "@/lib/fechamento";
import { datasCasam, mesmoValor, TOLERANCIA_DO_BANCO } from "@/lib/importacaoExtrato";
import { ligacaoValida } from "../ligacoes";
import { centavos, faturaFechadaDoBanco } from "../saldos";
import type { TransacaoDoBanco } from "../tipos";
import type { Contexto, Decisor } from "./index";
import { itemDaTransacao } from "./item";

/** As referências deste instrumento ligadas à fatura do cartão no mês. */
const ligadasAFatura = ({ estado, para }: Contexto, cartao: string, mi: number) => (estado.importacoesExtrato ?? []).filter(r =>
  r.instrumento.tipo === para.tipo && r.instrumento.id === para.id && r.vinculos.some(v => v.tipo === "fatura" && v.id === cartao && v.mes === mi));

/**
 * O mês da fatura que um movimento do cartão paga, ou undefined se ele não é pagamento dela.
 * A fatura paga é a última que fechou: a compra do mesmo dia já cai na seguinte. É pagamento
 * se o valor é o total do banco, a prevista ou o pago que o dono marcou, ou se a outra perna
 * (o débito na conta que paga, o crédito no cartão) está no bruto: o pagamento parcial. O par
 * não vale com o crédito antes do débito, nem quando outro movimento do mesmo lado quita a
 * fatura (o total do banco, ou sem ele o devido), nem quando as partes até ele passam do total
 * do banco: aí o par é um PIX e um estorno do mesmo valor, por coincidência.
 */
function mesPago(ctx: Contexto, t: TransacaoDoBanco, c: Cartao, outraPerna?: InstrumentoExtrato): number | undefined {
  const { estado, bruto, para } = ctx;
  const mesDe = (data: string) => mesAlvoParaGastoEmCartao(estado, c.nome, data) - (c.fecha === undefined ? 0 : 1);
  const mi = mesDe(t.data);
  const doBanco = faturaFechadaDoBanco(estado, bruto, c.nome, mi);
  const devido = [doBanco, faturaPrevista(estado, mi, c.nome)];
  const paga = (x: TransacaoDoBanco, valores = devido) => valores.some(v => v !== undefined && mesmoValor(v, x.valor));
  // o débito depois que outro do banco já pagou esta fatura é gasto, mesmo com o valor dela (uma conta fixa que coincide)
  const jaPaga = t.direcao === "saida" && ligadasAFatura(ctx, c.nome, mi).some(r => r.chave.startsWith("pluggy:"));
  if (!jaPaga && paga(t, [...devido, execucaoDoMes(estado, mi).ticks[chaveFatura(c.nome)]?.valorReal])) return mi;
  if (!outraPerna) return undefined;
  const em = (x: TransacaoDoBanco, i: InstrumentoExtrato) => {
    const p = ligacaoValida(estado, x.conta_id)?.para;
    return !x.apagado_em && p?.tipo === i.tipo && p.id === i.id;
  };
  const temPar = (x: TransacaoDoBanco) => bruto.transacoes.some(y => y.direcao !== x.direcao && em(y, outraPerna)
    && mesmoValor(y.valor, x.valor) && datasCasam(y.data, x.data, TOLERANCIA_DO_BANCO.conta) && (x.direcao === "saida" ? x.data <= y.data : y.data <= x.data));
  if (!temPar(t)) return undefined;
  const outras = bruto.transacoes.filter(x => x.id !== t.id && x.direcao === t.direcao && em(x, para) && mesDe(x.data) === mi);
  // com o total do banco, a parte que só bate a prevista do plano não quita a fatura (DEC-O-0018)
  if (outras.some(x => paga(x, doBanco === undefined ? devido : [doBanco]))) return undefined;
  const ate = centavos(outras.filter(x => x.data <= t.data && (paga(x) || temPar(x))).reduce((s, x) => s + x.valor, t.valor));
  // o par pago a mais por centavos ainda é o pagamento (M5): a diferença fica na conta, que segue o saldo do banco
  return doBanco !== undefined && Math.round(ate * 100) - Math.round(doBanco * 100) >= 100 ? undefined : mi;
}

export const faturas: Decisor = (ctx, t) => {
  const { estado, para } = ctx;
  if (para.tipo === "cartao") {
    // passo 6: o crédito que paga a fatura; o que não paga segue e entra como estorno
    const c = estado.cartoes.find(x => x.nome === para.id)!;
    const pago = t.direcao === "entrada" && mesPago(ctx, t, c, c.conta ? { tipo: "conta", id: c.conta } : undefined) !== undefined;
    return pago ? { tipo: "aplicar", item: { ...itemDaTransacao(t, para), tipo: "ignorar" } } : undefined;
  }
  if (t.direcao !== "saida") return undefined;
  // passo 7: o débito que paga UM cartão desta conta; dois que batem não se escolhe no chute
  const pagos = estado.cartoes.filter(c => c.conta === para.id)
    .map(c => ({ c, mi: mesPago(ctx, t, c, { tipo: "cartao", id: c.nome }) })).filter(x => x.mi !== undefined);
  if (pagos.length !== 1) return undefined;
  const [{ c, mi }] = pagos;
  // a fatura paga em partes soma as do banco já ligadas a ela, só com o total do banco para conferir;
  // sem ele, ou com o vínculo que o bruto não traz (a importação à mão, o item de antes de reconectar),
  // não é parte, e pagamento() recusa o item
  const ligadas = ligadasAFatura(ctx, c.nome, mi!);
  const partes = ligadas.map(r => ctx.bruto.transacoes.find(x => `pluggy:${x.id}` === r.chave));
  const soma = ligadas.length && partes.every(x => x) && faturaFechadaDoBanco(estado, ctx.bruto, c.nome, mi!) !== undefined
    ? { somaDoBanco: centavos(partes.reduce((s, x) => s + x!.valor, t.valor)) } : {};
  return { tipo: "aplicar", item: { ...itemDaTransacao(t, para), tipo: "pagamento-fatura", cartaoFatura: c.nome, mesFatura: mi!, valorDoBanco: true, ...soma } };
};
