// Renomear cartão reaponta tudo que usa o nome como chave: linhas, avulsas,
// budgets de ciclo e ticks `fatura:<nome>`. Igual categoria renomeada, o registro
// continua; só muda o rótulo que o plano indexa.

import { EstadoOutliers, ExecucaoMes, ReferenciaExtrato } from "@/types/outliers";
import { avulsasDo, hojeISO, mesAlvoDaAvulsa } from "@/lib/avulsas";
import { chaveFatura, execucaoDoMes, faturaPrevista, mesFechado, PREFIXO_FATURA } from "@/lib/fechamento";
import { ehParcelamento } from "@/lib/outliers";

function nomeLimpo(nome: string): string {
  return nome.trim();
}

function execucoesComFaturaRenomeada(
  execucoes: Record<number, ExecucaoMes>,
  de: string,
  para: string,
): Record<number, ExecucaoMes> {
  const chaveDe = chaveFatura(de);
  const chavePara = chaveFatura(para);
  let mudou = false;
  const out: Record<number, ExecucaoMes> = { ...execucoes };
  for (const mi of Object.keys(execucoes)) {
    const ex = execucoes[Number(mi)];
    if (!ex.ticks[chaveDe]) continue;
    mudou = true;
    const ticks = { ...ex.ticks, [chavePara]: ex.ticks[chaveDe] };
    delete ticks[chaveDe];
    out[Number(mi)] = { ...ex, ticks };
  }
  return mudou ? out : execucoes;
}

/**
 * Troca o nome de um cartão em todo lugar que o plano referencia pelo rótulo.
 * Nome em branco, igual ao anterior ou já usado por outro cartão devolve o MESMO estado.
 */
export function renomearCartao(estado: EstadoOutliers, de: string, para: string): EstadoOutliers {
  const origem = nomeLimpo(de);
  const destino = nomeLimpo(para);
  if (!origem || !destino || origem === destino) return estado;
  if (!estado.cartoes.some(c => c.nome === origem)) return estado;
  if (estado.cartoes.some(c => c.nome === destino)) return estado;

  const cartoes = estado.cartoes.map(c => (c.nome === origem ? { ...c, nome: destino } : c));
  const linhas = estado.linhas.map(l => (l.onde === origem ? { ...l, onde: destino } : l));
  const avulsas = avulsasDo(estado);
  const avulsasNovas = avulsas.some(a => a.onde === origem)
    ? avulsas.map(a => (a.onde === origem ? { ...a, onde: destino } : a))
    : avulsas;
  const budgets = estado.budgets.map(b =>
    b.ciclo?.tipo === "cartao" && b.ciclo.cartao === origem
      ? { ...b, ciclo: { ...b.ciclo, cartao: destino } }
      : b,
  );
  const execucoes = execucoesComFaturaRenomeada(estado.execucoes, origem, destino);
  // A chave bancária sobrevive ao rename. Mesclar referências do mesmo instrumento
  // também preserva tombstones antigos, caso o nome de destino já tenha sido usado.
  const referencias = new Map<string, ReferenciaExtrato>();
  for (const r of estado.importacoesExtrato ?? []) {
    const nova: ReferenciaExtrato = {
      ...r,
      instrumento: r.instrumento.tipo === "cartao" && r.instrumento.id === origem
        ? { ...r.instrumento, id: destino } : r.instrumento,
      vinculos: r.vinculos.map(v => v.tipo === "fatura" && v.id === origem ? { ...v, id: destino } : v),
    };
    const chave = JSON.stringify([nova.instrumento.tipo, nova.instrumento.id, nova.chave]);
    const anterior = referencias.get(chave);
    if (anterior) {
      const vinculos = new Map([...anterior.vinculos, ...nova.vinculos].map(v => [JSON.stringify(v), v]));
      nova.vinculos = [...vinculos.values()];
    }
    referencias.set(chave, nova);
  }

  return {
    ...estado,
    cartoes,
    linhas,
    ...(avulsasNovas !== avulsas ? { avulsas: avulsasNovas } : {}),
    budgets,
    execucoes,
    ...(estado.importacoesExtrato ? { importacoesExtrato: [...referencias.values()] } : {}),
    // a ligação com o banco aponta o cartão pelo nome, como a referência de extrato
    ...(estado.doBanco ? { doBanco: { ...estado.doBanco, ligacoes: estado.doBanco.ligacoes.map(l =>
      l.para.tipo === "cartao" && l.para.id === origem ? { ...l, para: { ...l.para, id: destino } } : l) } } : {}),
  };
}

/** Quantos registros o rename encostaria, medido antes de confirmar na tela. */
export function previaRenomearCartao(estado: EstadoOutliers, nome: string) {
  const alvo = nomeLimpo(nome);
  const linhas = estado.linhas.filter(l => l.onde === alvo).length;
  const avulsas = avulsasDo(estado).filter(a => a.onde === alvo).length;
  const budgets = estado.budgets.filter(b => b.ciclo?.tipo === "cartao" && b.ciclo.cartao === alvo).length;
  let ticks = 0;
  const chave = PREFIXO_FATURA + alvo;
  for (const ex of Object.values(estado.execucoes)) {
    if (ex.ticks[chave]) ticks += 1;
  }
  return { linhas, avulsas, budgets, ticks };
}

// ---------- o limite disponível (Fase 1b, 11/12) ----------

export interface LimiteDoCartao {
  limite: number;
  /** tudo o que já está comprometido neste cartão e ainda não foi pago */
  usado: number;
  /** limite menos usado; NEGATIVO quando estourou, e negativo é informação */
  disponivel: number;
}

/**
 * O LIMITE COMO O BANCO MOSTRA (decisão dele, 11/12). O usado é o que já está
 * comprometido hoje e ainda vai ser cobrado deste cartão:
 *
 * - as faturas em aberto até `mi`: a do mês e as atrasadas, que o banco também cobra.
 *   Fatura paga (tick) ou mês fechado não ocupa nada;
 * - as parcelas FUTURAS das compras parceladas, que o banco reserva no limite desde o
 *   dia da compra;
 * - as compras avulsas já feitas (data até hoje) que só caem numa fatura depois de `mi`,
 *   porque passaram do fechamento.
 *
 * Assinatura recorrente de meses que não chegaram NÃO entra: ela ainda não foi cobrada,
 * e o banco não segura limite por ela. Compra avulsa com data futura também não, porque
 * ainda não aconteceu. Sem limite cadastrado não há o que dizer: `undefined`.
 */
export function limiteDisponivel(estado: EstadoOutliers, cartao: string, mi: number): LimiteDoCartao | undefined {
  const limite = estado.cartoes.find(c => c.nome === cartao)?.limite;
  if (limite === undefined) return undefined;
  let usado = 0;
  for (let m = 0; m <= mi; m++) {
    if (mesFechado(estado, m) || execucaoDoMes(estado, m).ticks[chaveFatura(cartao)]) continue;
    usado += faturaPrevista(estado, m, cartao);
  }
  for (const l of estado.linhas) {
    if (l.onde !== cartao || !ehParcelamento(l)) continue;
    for (const [k, v] of Object.entries(l.valores)) if (Number(k) > mi) usado += v;
  }
  const hoje = hojeISO();
  for (const a of avulsasDo(estado)) {
    if (a.onde === cartao && a.data <= hoje && mesAlvoDaAvulsa(estado, a) > mi) usado += a.valor;
  }
  const centavos = (v: number) => Math.round(v * 100) / 100;
  return { limite, usado: centavos(usado), disponivel: centavos(limite - usado) };
}
