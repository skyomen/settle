// JSON DA PLUGGY PARA LINHAS DAS TABELAS DO BRUTO (desenho §1.2). Cada função escolhe campo a
// campo: o que não está aqui (paymentData, transferNumber, owner, taxNumber) nunca chega ao banco.
import type { ContaPluggy, FaturaPluggy, TransacaoPluggy } from "./cliente.ts";

const TRES_HORAS = 3 * 60 * 60 * 1000;

/** O dia de Brasília de um instante: UTC-3 o ano todo (sem horário de verão desde 2019). */
export const diaDeBrasilia = (instante: string | Date) =>
  new Date(new Date(instante).getTime() - TRES_HORAS).toISOString().slice(0, 10);

/** O 1º dia do mês anterior ao de `agora`, no calendário de Brasília: a janela da primeira carga. */
export function primeiroDiaDoMesAnterior(agora: Date) {
  const [ano, mes] = diaDeBrasilia(agora).split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 2, 1)).toISOString().slice(0, 10);
}

// Vencimento, fechamento e data da compra são dia do calendário, não instante: a doc os manda à
// meia-noite, com Z, sem fuso ou só a data. Converter jogaria o dia para trás; vale o texto.
const diaDoTexto = (dia?: string | null) => (dia ? dia.slice(0, 10) : null);

export function linhaConta(dono: string, itemId: string, c: ContaPluggy) {
  return {
    id: c.id, dono, item_id: itemId,
    tipo: c.type === "CREDIT" ? "cartao" : "conta",
    subtipo: c.subtype ?? null,
    // o Open Finance manda "OUTROS" de marketingName em cartão: aí vale o nome do produto
    nome: (c.marketingName && !/^outros$/i.test(c.marketingName.trim()) ? c.marketingName : c.name ?? c.marketingName) ?? null,
    // só os 4 últimos dígitos do número; o transferNumber inteiro não se guarda
    final: (c.number ?? "").replace(/\D/g, "").slice(-4) || null,
    moeda: c.currencyCode ?? null,
    limite: c.creditData?.creditLimit ?? null,
  };
}

export function linhaSaldo(dono: string, contaId: string, saldo: number, limiteDisponivel: number | null, agora: Date) {
  return { conta_id: contaId, dia: diaDeBrasilia(agora), dono, saldo, limite_disponivel: limiteDisponivel, lido_em: agora.toISOString() };
}

export function linhaTransacao(dono: string, itemId: string, t: TransacaoPluggy) {
  const cartao = t.creditCardMetadata;
  return {
    id: t.id, dono, item_id: itemId, conta_id: t.accountId,
    data: diaDeBrasilia(t.date),
    descricao: t.description ?? null,
    descricao_bruta: t.descriptionRaw ?? null,
    // o sinal muda de banco para banco e entre conta e cartão; o type é a verdade (pesquisa §4)
    valor: Math.abs(t.amount),
    direcao: t.type === "CREDIT" ? "entrada" : "saida",
    situacao: t.status === "PENDING" ? "pendente" : "confirmada",
    parcela: cartao?.installmentNumber ?? null,
    parcelas: cartao?.totalInstallments ?? null,
    data_compra: diaDoTexto(cartao?.purchaseDate),
    fatura_id: cartao?.billId ?? null,
    provider_id: t.providerId ?? null,
    criado_pluggy: t.createdAt,
    atualizado_pluggy: t.updatedAt,
    // a transação apagada que volta (pesquisa §5) deixa de estar apagada
    apagado_em: null,
  };
}

export function linhaFatura(dono: string, contaId: string, b: FaturaPluggy) {
  return {
    id: b.id, dono, conta_id: contaId,
    fechamento: diaDoTexto(b.billClosingDate),
    vencimento: diaDoTexto(b.dueDate),
    total: b.totalAmount,
    minimo: b.minimumPaymentAmount ?? null,
  };
}
