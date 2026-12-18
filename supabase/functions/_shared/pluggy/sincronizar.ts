// O MÓDULO FUNDO DA LEITURA (desenho §1.3): toda leitura da Pluggy passa por aqui. Webhook,
// varredura das 23h e o botão Atualizar só decidem quando chamar. Idempotente: rodar duas vezes
// dá as mesmas linhas. Não escreve em log: quem chama recebe só contagens e códigos.
import type { Banco } from "./banco.ts";
import { type ContaPluggy, ErroDaPluggy, type Pluggy } from "./cliente.ts";
import { linhaConta, linhaFatura, linhaSaldo, linhaTransacao, primeiroDiaDoMesAnterior } from "./traduzir.ts";

export interface ResumoDaLeitura {
  itemId: string;
  /** O status do item na Pluggy (UPDATED, LOGIN_ERROR...), ou null se nem chegou a lê-lo. */
  situacao: string | null;
  /**
   * Código, nunca valor: o da Pluggy, "credencial", "pluggy-<status>", "item-sem-dono", ou
   * "tentativa-apagada" quando a leitura apagou a tentativa pela metade (M9).
   */
  erro: string | null;
  contas: number;
  transacoes: number;
  faturas: number;
}

const UM_DIA = 24 * 60 * 60 * 1000;
const UMA_HORA = 60 * 60 * 1000;
const MEU_PLUGGY = "MeuPluggy";

// O MAPA DE INSTITUIÇÃO (M7; DEC-O-0023): no MeuPluggy o nome da conta é o que diz o banco, e às
// vezes pela razão social ("Nu Pagamentos S.A." é o Nubank). Sem acento, palavra inteira.
const INSTITUICOES: [RegExp, string][] = [
  [/\bnu ?pagamentos\b|\bnubank\b/i, "Nubank"],
  [/\bporto ?bank\b|\bporto seguro\b/i, "Porto Bank"],
  [/\bmercado ?(pago|livre)\b/i, "Mercado Pago"],
  [/\bxp\b/i, "XP"],
  [/\bbradescard\b/i, "Bradescard"],
  [/\bbradesco\b/i, "Bradesco"],
  [/\bitau\b/i, "Itaú"],
  [/\bsantander\b/i, "Santander"],
  [/\bbanco do brasil\b/i, "Banco do Brasil"],
  [/\bcaixa economica\b/i, "Caixa"],
  [/\bbanco inter\b/i, "Inter"],
  [/\bc6\b/i, "C6 Bank"],
  [/\bbtg\b/i, "BTG Pactual"],
  [/\bpicpay\b/i, "PicPay"],
];

/**
 * No MeuPluggy todo item tem o mesmo conector: vale o nome gravado (o dono corrige); senão o banco
 * que o mapa reconhece no nome de uma conta, e por fim o nome da conta. A do banco antes do cartão.
 */
function nomeDoBanco(conector: string | null, gravado: string | null, contas: ContaPluggy[]): string | null {
  if (conector !== MEU_PLUGGY) return conector;
  if (gravado && gravado !== MEU_PLUGGY) return gravado;
  const ordem = [...contas].sort((a, b) => Number(b.type === "BANK") - Number(a.type === "BANK"));
  const reconhecido = ordem.flatMap(c => [c.name, c.marketingName])
    .map(n => n && INSTITUICOES.find(([r]) => r.test(n.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))?.[1])
    .find(Boolean);
  return reconhecido ?? ordem[0]?.name ?? ordem[0]?.marketingName ?? MEU_PLUGGY;
}

/** O código que fica no item (e no evento) quando a Pluggy recusa: segredo, ou o status HTTP. */
export const codigoDoErro = (e: ErroDaPluggy) => (e.naAutenticacao ? "credencial" : `pluggy-${e.status}`);

// Fatura e investimento são opcionais por banco (pesquisa §4): 4xx vira lista vazia. Menos o 429
// e o segredo recusado no /auth, que são falha da leitura e têm de aparecer no item.
const vazioNo4xx = (e: unknown) => {
  if (e instanceof ErroDaPluggy && e.status >= 400 && e.status < 500 && e.status !== 429 && !e.naAutenticacao) return [];
  throw e;
};

export async function sincronizarItem(
  { pluggy, banco, agora }: { pluggy: Pluggy; banco: Banco; agora: Date },
  itemId: string,
): Promise<ResumoDaLeitura> {
  const resumo: ResumoDaLeitura = { itemId, situacao: null, erro: null, contas: 0, transacoes: 0, faturas: 0 };
  const gravado = await banco.lerItem(itemId);
  if (!gravado) return { ...resumo, erro: "item-sem-dono" };
  const { dono } = gravado;
  const lidoEm = agora.toISOString();
  const criado = gravado.criado_em ? Date.parse(gravado.criado_em) : NaN;
  // a tentativa pela metade (M9): mais de 1 hora depois de entrar, e sem nunca ter trazido conta
  const tentativaVelha = async () => agora.getTime() - criado > UMA_HORA && !(await banco.temConta(itemId));
  // o 404 que diz que o item não existe é o do próprio item ou o do DELETE dele, e não o de outra chamada
  let doItem404 = true;

  try {
    const item = await pluggy.item(itemId);
    doItem404 = false;
    resumo.situacao = item.status;
    resumo.erro = item.error?.code ?? null;
    const doItem = {
      banco: nomeDoBanco(item.connector?.name ?? null, gravado.banco, []), situacao: item.status, erro: resumo.erro,
      consentimento_ate: item.consentExpiresAt ?? null, atualizado_pluggy: item.lastUpdatedAt ?? null, lido_em: lidoEm,
    };
    // Autorização vencida: as leituras voltam vazias (pesquisa §6). Grava a situação e para.
    if (item.status === "LOGIN_ERROR") {
      await banco.atualizarItem(itemId, doItem);
      return resumo;
    }

    const contas = await pluggy.contas(itemId);
    // A TENTATIVA PELA METADE (M9; DEC-O-0023): esperando o dono, vencida sem a resposta dele ou com a
    // leitura que falhou (OUTDATED), 1 hora depois de entrar e sem nunca ter trazido conta: sai da Pluggy
    // e daqui (o cascade leva o resto). A lista viva da Pluggy não basta: ela pode vir vazia no Reconectar
    // largado no meio, e não lista investimento (a corretora só de investimentos vive na conta
    // inv:<item>); o que vale é o que já está gravado, a mesma régua do app (separarTentativas). Item sem
    // a hora de entrada fica, na dúvida. Se a Pluggy recusar o DELETE, o catch anota o código e a próxima
    // leitura tenta.
    const esperando = item.status === "WAITING_USER_INPUT" || item.status === "OUTDATED" || item.executionStatus === "USER_INPUT_TIMEOUT";
    if (esperando && !contas.length && (await tentativaVelha())) {
      doItem404 = true;
      await pluggy.apagarItem(itemId);
      await banco.apagarItem(itemId);
      return { ...resumo, erro: "tentativa-apagada" };
    }
    const filtro = gravado.cursor_criado_em
      ? { createdAtFrom: new Date(Date.parse(gravado.cursor_criado_em) - UM_DIA).toISOString() }
      : { dateFrom: primeiroDiaDoMesAnterior(agora) };
    const transacoes = (await Promise.all(contas.map(c => pluggy.transacoes(c.id, filtro)))).flat();
    const faturas = (await Promise.all(contas.filter(c => c.type === "CREDIT").map(async c =>
      (await pluggy.faturas(c.id).catch(vazioNo4xx)).map(b => linhaFatura(dono, c.id, b))))).flat();
    const investimentos = await pluggy.investimentos(itemId).catch(vazioNo4xx);

    const linhasContas = contas.map(c => linhaConta(dono, itemId, c));
    const saldos = contas.map(c => linhaSaldo(dono, c.id, c.balance, c.creditData?.availableCreditLimit ?? null, agora));
    // Investimentos viram uma conta só por item, com a soma dos ativos como saldo do dia.
    if (investimentos.length) {
      const contaId = `inv:${itemId}`;
      const soma = investimentos.filter(i => (i.status ?? "ACTIVE") === "ACTIVE").reduce((s, i) => s + i.balance, 0);
      linhasContas.push({ id: contaId, dono, item_id: itemId, tipo: "investimento", subtipo: null, nome: "Investimentos", final: null, moeda: "BRL", limite: null });
      saldos.push(linhaSaldo(dono, contaId, Math.round(soma * 100) / 100, null, agora));
    }

    // Contas antes de tudo (as chaves estrangeiras), e o cursor só depois que o resto gravou.
    await banco.gravar("pluggy_contas", linhasContas);
    await banco.gravar("pluggy_saldos", saldos);
    await banco.gravar("pluggy_transacoes", transacoes.map(t => linhaTransacao(dono, itemId, t)));
    await banco.gravar("pluggy_faturas", faturas);
    const cursor = [gravado.cursor_criado_em, ...transacoes.map(t => t.createdAt)]
      .filter((c): c is string => !!c)
      .reduce<string | null>((maior, c) => (maior && Date.parse(maior) >= Date.parse(c) ? maior : c), null);
    await banco.atualizarItem(itemId, { ...doItem, banco: nomeDoBanco(item.connector?.name ?? null, gravado.banco, contas), cursor_criado_em: cursor });
    return { ...resumo, contas: linhasContas.length, transacoes: transacoes.length, faturas: faturas.length };
  } catch (e) {
    if (!(e instanceof ErroDaPluggy)) {
      // Rede ou banco: marca a tentativa (a trava de 5 min vale e a Config vê) e sobe para quem
      // chama logar o tipo. Se o próprio banco caiu, esta gravação falha junto e o erro original sobe.
      await banco.atualizarItem(itemId, { erro: "falha", lido_em: lidoEm }).catch(() => {});
      throw e;
    }
    // A tentativa que a Pluggy já não conhece (o DELETE dela passou e o daqui falhou): sai daqui também.
    if (e.status === 404 && doItem404 && !e.naAutenticacao && (await tentativaVelha())) {
      await banco.apagarItem(itemId);
      return { ...resumo, erro: "tentativa-apagada" };
    }
    // Segredo vencido ou chave recusada no /auth: a leitura para em todos os itens até o dono
    // trocar o segredo. Não lança: a Config mostra o código do item.
    const erro = codigoDoErro(e);
    await banco.atualizarItem(itemId, { erro, lido_em: lidoEm });
    return { ...resumo, erro };
  }
}
