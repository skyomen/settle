// pluggy-conectar — arquivo único para colar no painel do Supabase (Edge Functions > Deploy new function > Via Editor).
// Gerado de supabase/functions/pluggy-conectar/index.ts com os imports de _shared embutidos; sem nenhum segredo no código
// (as chaves vêm das variáveis de ambiente da função). Ao publicar pelo painel, desligue "Verify JWT"
// (equivalente ao --no-verify-jwt do README), como está no supabase/config.jsonc.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";


// ===== _shared/cors.ts =====
// CORS das Edge Functions que o app chama (desenho §1.3): o app publicado na Vercel e o
// `npm run dev`. Origem exata, sem curinga. O JWT continua sendo a tranca; isto só fecha a porta
// para página de outro site usar o login do dono no navegador dele.
/** O app publicado: a única origem de produção, e para onde o OAuth da Pluggy volta. */
export const ORIGEM_DO_APP = "https://dashboard-settle.vercel.app";
const ORIGENS = [ORIGEM_DO_APP, "https://dashboard-settle-meyksons-projects.vercel.app", "http://localhost:8080"];

/** metodos: o que a função atende; a pluggy-conectar também lê o link e o prazo do segredo por GET. */
export function cabecalhosCors(origem: string | null, metodos = "POST, OPTIONS"): Record<string, string> {
  if (!origem || !ORIGENS.includes(origem)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origem,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": metodos,
    Vary: "Origin",
  };
}


// ===== _shared/pluggy/cliente.ts =====
// A COSTURA `pluggy` (desenho §1.3): a REST da Pluggy por fetch, porque o SDK Node não roda no
// Deno (pesquisa §8). Dois adaptadores pela mesma porta: api.pluggy.ai e o servidor falso dos
// testes, trocados pela URL (PLUGGY_API_URL). Só APIs da web, para o vitest do Node testar.
// Formatos: OpenAPI da Pluggy (docs.pluggy.ai/openapi/pluggy-api.json, lido em 2026-12-14).

/** Só os campos que a leitura usa. O resto do JSON (paymentData, owner, taxNumber) não passa daqui. */
export interface ItemPluggy {
  id: string;
  status: string;
  /** USER_INPUT_TIMEOUT: a espera pelo dono venceu sem resposta (M9) */
  executionStatus?: string | null;
  /** O clientUserId do connect token que criou o item: o id do titular. */
  clientUserId?: string | null;
  connector?: { name?: string } | null;
  error?: { code?: string } | null;
  consentExpiresAt?: string | null;
  lastUpdatedAt?: string | null;
}
export interface ContaPluggy {
  id: string;
  type: "BANK" | "CREDIT";
  subtype?: string | null;
  number?: string | null;
  name?: string | null;
  marketingName?: string | null;
  balance: number;
  currencyCode?: string | null;
  creditData?: { creditLimit?: number | null; availableCreditLimit?: number | null } | null;
}
export interface TransacaoPluggy {
  id: string;
  accountId: string;
  date: string;
  description?: string | null;
  descriptionRaw?: string | null;
  amount: number;
  type: "DEBIT" | "CREDIT";
  status?: "POSTED" | "PENDING" | null;
  providerId?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    purchaseDate?: string | null;
    billId?: string | null;
  } | null;
  createdAt: string;
  updatedAt: string;
}
export interface FaturaPluggy {
  id: string;
  dueDate: string;
  billClosingDate?: string | null;
  totalAmount: number;
  minimumPaymentAmount?: number | null;
}
export interface InvestimentoPluggy {
  id: string;
  balance: number;
  status?: string | null;
}

// ids: o transactions/updated do webhook traz só os ids (pesquisa §5), separados por vírgula.
export type FiltroDeTransacoes = { dateFrom: string } | { createdAtFrom: string } | { ids: string };

export interface Pluggy {
  item(itemId: string): Promise<ItemPluggy>;
  contas(itemId: string): Promise<ContaPluggy[]>;
  transacoes(contaId: string, filtro: FiltroDeTransacoes): Promise<TransacaoPluggy[]>;
  faturas(contaId: string): Promise<FaturaPluggy[]>;
  investimentos(itemId: string): Promise<InvestimentoPluggy[]>;
  /** POST /connect_token: o token de 30 min do widget; itemId na raiz limita a atualizar aquele item. */
  connectToken(opcoes: { clientUserId: string; oauthRedirectUri: string; itemId?: string }): Promise<string>;
  /** O id do conector MeuPluggy (GET /connectors?name=MeuPluggy), ou null se a aplicação não o vê. */
  conectorMeuPluggy(): Promise<number | null>;
  /** DELETE /items/{id}: a tentativa pela metade sai da Pluggy (M9). */
  apagarItem(itemId: string): Promise<void>;
}

/** Erro da Pluggy: só o status e o codeDescription, nunca o corpo. */
export class ErroDaPluggy extends Error {
  constructor(readonly status: number, readonly codigo: string | null, readonly naAutenticacao = false) {
    super(`pluggy ${status}${codigo ? ` ${codigo}` : ""}`);
  }
}

// A apiKey vale 2 h (pesquisa §2); 5 min de folga para não usá-la no último segundo.
const VALIDADE_DA_CHAVE = 115 * 60 * 1000;
const JSON_ = { "Content-Type": "application/json", Accept: "application/json" };

async function erroDa(resposta: Response, naAutenticacao = false) {
  const corpo = await resposta.json().catch(() => null);
  return new ErroDaPluggy(resposta.status, corpo?.codeDescription ?? null, naAutenticacao);
}

export function criarClientePluggy({ url, clientId, clientSecret }: { url: string; clientId: string; clientSecret: string }): Pluggy {
  let chave: { valor: string; ate: number } | null = null;

  async function autenticar() {
    const resposta = await fetch(`${url}/auth`, { method: "POST", headers: JSON_, body: JSON.stringify({ clientId, clientSecret }) });
    // Só 401 e 403 dizem que o segredo não vale; 429 e 5xx são a Pluggy, e o segredo segue bom.
    if (!resposta.ok) throw await erroDa(resposta, resposta.status === 401 || resposta.status === 403);
    chave = { valor: (await resposta.json()).apiKey, ate: Date.now() + VALIDADE_DA_CHAVE };
    return chave.valor;
  }

  // 401 numa rota de dado: a chave caiu antes da hora; refaz uma vez e tenta de novo. Com corpo, POST.
  // A resposta sem corpo (o 204 do DELETE) volta undefined.
  async function pedir<T>(caminho: string, corpo?: unknown, refeita = false, metodo = corpo === undefined ? "GET" : "POST"): Promise<T> {
    const apiKey = chave && chave.ate > Date.now() ? chave.valor : await autenticar();
    const resposta = await fetch(`${url}${caminho}`, {
      method: metodo,
      headers: { ...JSON_, "X-API-KEY": apiKey },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    if (resposta.status === 401 && !refeita) {
      chave = null;
      return pedir(caminho, corpo, true, metodo);
    }
    if (!resposta.ok) throw await erroDa(resposta);
    const texto = await resposta.text();
    return (texto ? JSON.parse(texto) : undefined) as T;
  }

  async function porPagina<T>(caminho: string): Promise<T[]> {
    const todas: T[] = [];
    for (let page = 1; ; page++) {
      const r = await pedir<{ results: T[]; totalPages?: number }>(`${caminho}&page=${page}`);
      todas.push(...r.results);
      if (!r.results.length || page >= (r.totalPages ?? 1)) return todas;
    }
  }

  // O next da Pluggy é a busca pronta da próxima página, para pendurar no caminho.
  async function porCursor<T>(caminho: string, busca: Record<string, string>): Promise<T[]> {
    const todas: T[] = [];
    let seguinte: string | null = `?${new URLSearchParams(busca)}`;
    while (seguinte) {
      const r: { results: T[]; next: string | null } = await pedir(`${caminho}${seguinte}`);
      todas.push(...r.results);
      seguinte = r.next;
    }
    return todas;
  }

  const id = encodeURIComponent;
  return {
    item: itemId => pedir(`/items/${id(itemId)}`),
    contas: itemId => porPagina(`/accounts?itemId=${id(itemId)}`),
    transacoes: (contaId, filtro) => porCursor("/v2/transactions", { accountId: contaId, ...filtro }),
    faturas: contaId => porPagina(`/bills?accountId=${id(contaId)}`),
    investimentos: itemId => porCursor("/v2/investments", { itemId }),
    // Tudo dentro de options; na raiz só o itemId: o clientUserId na raiz some em silêncio (pesquisa §2).
    connectToken: async ({ itemId, ...options }) =>
      (await pedir<{ accessToken: string }>("/connect_token", { ...(itemId && { itemId }), options })).accessToken,
    // O name da Pluggy acha também nome parecido: só o nome exato é o do Meu Pluggy.
    conectorMeuPluggy: async () =>
      (await porPagina<{ id: number; name: string }>("/connectors?name=MeuPluggy")).find(c => c.name === "MeuPluggy")?.id ?? null,
    apagarItem: async itemId => { await pedir(`/items/${id(itemId)}`, undefined, false, "DELETE"); },
  };
}


// ===== _shared/pluggy/traduzir.ts =====
// JSON DA PLUGGY PARA LINHAS DAS TABELAS DO BRUTO (desenho §1.2). Cada função escolhe campo a
// campo: o que não está aqui (paymentData, transferNumber, owner, taxNumber) nunca chega ao banco.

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


// ===== _shared/pluggy/banco.ts =====
// A COSTURA `banco` (desenho §1.3): onde a leitura da Pluggy grava o bruto. Dois adaptadores: o
// supabase-js com a chave de serviço, aqui, para as Edge Functions; e o banco em memória dos
// testes de unidade (__tests__/bancoEmMemoria.ts).

export type Tabela = "pluggy_contas" | "pluggy_saldos" | "pluggy_transacoes" | "pluggy_faturas";
export type Registro = "registrado" | "ja-registrado" | "de-outro-titular" | "titular-desconhecido";

export interface Banco {
  /** O dono, o cursor e a hora em que o item entrou (M9), ou null se nenhum login o registrou. */
  lerItem(itemId: string): Promise<{ dono: string; cursor_criado_em: string | null; banco: string | null; criado_em: string | null } | null>;
  atualizarItem(itemId: string, campos: Record<string, unknown>): Promise<void>;
  /** O item novo entra no titular (o clientUserId), uma vez só, venha pelo webhook ou pelo widget. */
  registrarItem(itemId: string, titular: string): Promise<Registro>;
  /** Upsert pela chave primária: rodar de novo com as mesmas linhas não muda nada. */
  gravar(tabela: Tabela, linhas: Record<string, unknown>[]): Promise<void>;
  /** O item já gravou alguma conta, do banco ou a dos investimentos: banco, e não tentativa (M9). */
  temConta(itemId: string): Promise<boolean>;
  /** item/deleted: o cascade leva contas, saldos, transações e faturas (DEC-O-0019). */
  apagarItem(itemId: string): Promise<void>;
  /** transactions/deleted: marca só as que ainda não estavam apagadas, para o primeiro instante ficar. */
  marcarApagadas(itemId: string, ids: string[], quando: string): Promise<void>;
  atualizarEvento(eventId: string, campos: Record<string, unknown>): Promise<void>;
}

// Do erro do PostgREST sai só o código: a mensagem e o detalhe podem trazer a linha inteira. Sem
// erro, o supabase-js sempre traz o data (null só no maybeSingle que não achou). As funções usam este.
export function conferir<T>({ data, error }: { data: T; error: { code?: string } | null }): NonNullable<T> {
  if (error) throw new Error(`banco ${error.code ?? "erro"}`);
  return data as NonNullable<T>;
}

export function criarBancoSupabase(cliente: SupabaseClient): Banco {
  return {
    async lerItem(itemId) {
      const resposta = await cliente.from("pluggy_itens").select("dono, cursor_criado_em, banco, criado_em").eq("item_id", itemId).maybeSingle();
      conferir(resposta);
      return resposta.data;
    },
    async atualizarItem(itemId, campos) {
      conferir(await cliente.from("pluggy_itens").update(campos).eq("item_id", itemId));
    },
    async registrarItem(itemId, titular) {
      const resposta = await cliente.rpc("pluggy_registrar_item", { item_id: itemId, titular });
      conferir(resposta);
      return resposta.data;
    },
    async gravar(tabela, linhas) {
      if (linhas.length) conferir(await cliente.from(tabela).upsert(linhas));
    },
    async temConta(itemId) {
      return conferir(await cliente.from("pluggy_contas").select("id").eq("item_id", itemId).limit(1)).length > 0;
    },
    async apagarItem(itemId) {
      conferir(await cliente.from("pluggy_itens").delete().eq("item_id", itemId));
    },
    async marcarApagadas(itemId, ids, quando) {
      if (ids.length) conferir(await cliente.from("pluggy_transacoes").update({ apagado_em: quando }).eq("item_id", itemId).in("id", ids).is("apagado_em", null));
    },
    async atualizarEvento(eventId, campos) {
      conferir(await cliente.from("pluggy_eventos").update(campos).eq("event_id", eventId));
    },
  };
}


// ===== _shared/pluggy/conectar.ts =====
// AS PEÇAS PURAS DA pluggy-conectar (desenho §1.5 e §1.6): o hash do token do link e da sessão, a
// sessão sorteada e o "vence em N dias" do segredo da Pluggy. Só APIs da web, para o vitest do Node.

const DIA = 24 * 60 * 60 * 1000;
// O client secret da Pluggy vale 180 dias a partir da geração (pesquisa §2).
const VALIDADE_DO_SEGREDO = 180;

/** O sha256 em hex, o mesmo que a criar_link_conexao grava pelo sha256 do Postgres. */
export async function sha256Hex(texto: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** 24 bytes sorteados em base64url: o formato do token do link. */
export function novaSessao(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

/**
 * Quantos dias faltam para o segredo vencer, contados no dia de Brasília; zero é o dia do
 * vencimento e negativo já venceu. `geradoEm` é o dia da geração, AAAA-MM-DD
 * (PLUGGY_CLIENT_SECRET_GERADO_EM); sem ele, ou fora do formato, null: a Config não mostra número.
 */
export function diasAteVencerSegredo(geradoEm: string | undefined, agora: Date): number | null {
  const gerado = Date.parse(geradoEm ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(geradoEm ?? "") || Number.isNaN(gerado)) return null;
  return VALIDADE_DO_SEGREDO - Math.round((Date.parse(diaDeBrasilia(agora)) - gerado) / DIA);
}


// ===== _shared/pluggy/sincronizar.ts =====
// O MÓDULO FUNDO DA LEITURA (desenho §1.3): toda leitura da Pluggy passa por aqui. Webhook,
// varredura das 23h e o botão Atualizar só decidem quando chamar. Idempotente: rodar duas vezes
// dá as mesmas linhas. Não escreve em log: quem chama recebe só contagens e códigos.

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


// ===== pluggy-conectar/index.ts =====
// pluggy-conectar (Fase 4, desenho §1.3 e §1.5, nó T31): o connect token do widget da Pluggy e o
// registro do item novo, para três chamadores:
// (a) o app com o JWT do dono: connect token para um titular dele (criado se faltar, teto de 2) ou
//     para atualizar um item dele; registro do item; o GET diz em quantos dias vence o segredo;
// (b) a página do link, com o token do link: o GET diz o titular e se o link vale, sem consumir
//     (o WhatsApp visita o link antes do titular); o POST consome e abre uma sessão de 60 min;
// (c) a página do link, com essa sessão: outro connect token para o próximo banco e o registro do
//     item que o widget devolveu.
// O item também chega pelo item/created do webhook (nó T32); o pluggy_registrar_item garante que
// ele entra uma vez só. Nenhum token, sessão, valor ou corpo vai para o log.

declare const EdgeRuntime: { waitUntil(promessa: Promise<unknown>): void };

// Para onde o OAuth do celular redireciona (pesquisa §3): a página do link retoma pela sessão no
// sessionStorage; o app logado volta fora do ramo ?conectar=, que não tem login. A Pluggy recusa
// localhost aqui, então o local usa os mesmos endereços e o falso não confere.
const RETORNO_DA_PAGINA = `${ORIGEM_DO_APP}/?conectar=retorno`;
const RETORNO_DO_APP = `${ORIGEM_DO_APP}/?pluggy=retorno`;
const SESSAO = 60 * 60 * 1000;

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const banco = criarBancoSupabase(admin);
const pluggy = criarClientePluggy({
  url: Deno.env.get("PLUGGY_API_URL") ?? "https://api.pluggy.ai",
  clientId: Deno.env.get("PLUGGY_CLIENT_ID") ?? "",
  clientSecret: Deno.env.get("PLUGGY_CLIENT_SECRET") ?? "",
});

/** A resposta 4xx com o código que a página mostra; o resto vira 500 ou 502. */
class Recusa {
  constructor(readonly status: number, readonly erro: string) {}
}

type Linha = { titular_id: string; titular: { nome: string } };

/** O connect token com o titular como clientUserId, e o conector MeuPluggy para o widget abrir nele. */
async function paraOWidget({ titular_id, titular }: Linha, oauthRedirectUri: string, itemId?: string) {
  const [connectToken, conectorId] = await Promise.all([
    pluggy.connectToken({ clientUserId: titular_id, oauthRedirectUri, itemId }),
    pluggy.conectorMeuPluggy(),
  ]);
  return { connectToken, conectorId, titular: titular.nome };
}

/** O item que o widget devolveu: existe na Pluggy, é do titular e entra uma vez só. */
async function registrar(titularId: string, itemId: unknown, agora: Date) {
  if (typeof itemId !== "string" || !itemId) throw new Recusa(400, "corpo");
  const item = await pluggy.item(itemId).catch(e => {
    throw e instanceof ErroDaPluggy && e.status === 404 ? new Recusa(404, "item-inexistente") : e;
  });
  // O clientUserId é o do connect token que criou o item: se veio, tem de ser este titular.
  if (item.clientUserId && item.clientUserId !== titularId) throw new Recusa(403, "item-de-outro-titular");
  const tipo = await banco.registrarItem(itemId, titularId);
  if (tipo !== "registrado" && tipo !== "ja-registrado") throw new Recusa(403, "item-de-outro-titular");
  // O registro lê o item, também o já registrado: no Reconectar é a leitura que tira o LOGIN_ERROR,
  // sem esperar o webhook nem a trava de 5 min. Não segura a resposta; o que falhar a varredura refaz.
  EdgeRuntime.waitUntil(sincronizarItem({ pluggy, banco, agora }, itemId)
    .catch(e => console.error("pluggy-conectar: falha na leitura do item", e instanceof Error ? e.name : typeof e)));
  return { tipo };
}

/** Modo (b): o token do link. O GET só lê; o POST gasta o link e abre a sessão. */
async function doLink(token: string, consumir: boolean, agora: Date) {
  const hash = await sha256Hex(token);
  const link = conferir(await admin.from("links_conexao")
    .select("titular_id, expira_em, usado_em, titular:pluggy_titulares(nome)").eq("token_hash", hash).maybeSingle()) as
    (Linha & { expira_em: string; usado_em: string | null }) | null;
  if (!link) throw new Recusa(404, "link-inexistente");
  const estado = link.usado_em ? "usado" : Date.parse(link.expira_em) <= agora.getTime() ? "vencido" : "valido";
  if (!consumir) return { estado, titular: link.titular.nome, expiraEm: link.expira_em };
  if (estado !== "valido") throw new Recusa(410, `link-${estado}`);

  // O connect token antes de gastar o link: a Pluggy fora do ar não queima o link do titular.
  const widget = await paraOWidget(link, RETORNO_DA_PAGINA);
  const sessao = novaSessao();
  const sessaoAte = new Date(agora.getTime() + SESSAO).toISOString();
  // Um update só, com a condição no where: de dois POST juntos, só um acha usado_em nulo.
  const gastos = conferir(await admin.from("links_conexao")
    .update({ usado_em: agora.toISOString(), sessao_hash: await sha256Hex(sessao), sessao_ate: sessaoAte })
    .eq("token_hash", hash).is("usado_em", null).gt("expira_em", agora.toISOString()).select("token_hash"));
  if (!gastos?.length) throw new Recusa(410, "link-usado");
  return { ...widget, sessao, sessaoAte };
}

/** Modo (c): a sessão que o POST do link abriu. */
async function daSessao(sessao: string, agora: Date) {
  const link = conferir(await admin.from("links_conexao")
    .select("titular_id, sessao_ate, titular:pluggy_titulares(nome)").eq("sessao_hash", await sha256Hex(sessao)).maybeSingle()) as
    (Linha & { sessao_ate: string }) | null;
  if (!link) throw new Recusa(401, "sessao-invalida");
  if (Date.parse(link.sessao_ate) <= agora.getTime()) throw new Recusa(401, "sessao-vencida");
  return link;
}

/** Modo (a): o titular do login pelo nome, criado se faltar; o gatilho do teto recusa o terceiro. */
async function titularDoLogin(dono: string, nome: unknown): Promise<Linha> {
  if (typeof nome !== "string" || !nome.trim()) throw new Recusa(400, "corpo");
  const { error } = await admin.from("pluggy_titulares").upsert({ dono, nome: nome.trim() }, { onConflict: "dono,nome", ignoreDuplicates: true });
  if (error?.code === "23514") throw new Recusa(409, "teto-de-titulares");
  conferir({ data: null, error });
  const { id } = conferir(await admin.from("pluggy_titulares").select("id").eq("dono", dono).eq("nome", nome.trim()).single()) as { id: string };
  return { titular_id: id, titular: { nome: nome.trim() } };
}

async function doDono(req: Request, corpo: Record<string, unknown>, agora: Date) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const { data: login } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
  if (!login.user) throw new Recusa(401, "sem-login");
  const dono = login.user.id;

  if (req.method === "GET") return { segredoVenceEmDias: diasAteVencerSegredo(Deno.env.get("PLUGGY_CLIENT_SECRET_GERADO_EM"), agora) };
  if (corpo.acao === "token" && corpo.itemId !== undefined) {
    // Atualizar (reconectar) só um item do próprio login: o itemId na raiz do connect token o abre.
    const item = conferir(await admin.from("pluggy_itens").select("titular_id, titular:pluggy_titulares(nome)")
      .eq("item_id", String(corpo.itemId)).eq("dono", dono).maybeSingle()) as Linha | null;
    if (!item) throw new Recusa(403, "item-de-outro-dono");
    return paraOWidget(item, RETORNO_DO_APP, String(corpo.itemId));
  }
  if (corpo.acao !== "token" && corpo.acao !== "registrar") throw new Recusa(400, "acao");
  const titular = await titularDoLogin(dono, corpo.titular);
  return corpo.acao === "token" ? paraOWidget(titular, RETORNO_DO_APP) : registrar(titular.titular_id, corpo.itemId, agora);
}

async function atender(req: Request, agora: Date) {
  if (req.method === "GET") {
    const link = new URL(req.url).searchParams.get("link");
    return link ? doLink(link, false, agora) : doDono(req, {}, agora);
  }
  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new Recusa(400, "corpo");
  if (typeof corpo.link === "string") return doLink(corpo.link, true, agora);
  if (typeof corpo.sessao === "string") {
    const link = await daSessao(corpo.sessao, agora);
    if (corpo.acao === "token") return paraOWidget(link, RETORNO_DA_PAGINA);
    if (corpo.acao === "registrar") return registrar(link.titular_id, corpo.itemId, agora);
    throw new Recusa(400, "acao");
  }
  return doDono(req, corpo, agora);
}

Deno.serve(async req => {
  const cabecalhos = cabecalhosCors(req.headers.get("origin"), "GET, POST, OPTIONS");
  const responder = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cabecalhos, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cabecalhos });
  if (req.method !== "GET" && req.method !== "POST") return responder(405, { erro: "metodo" });
  try {
    return responder(200, await atender(req, new Date()));
  } catch (e) {
    if (e instanceof Recusa) return responder(e.status, { erro: e.erro });
    // A Pluggy recusou ou caiu: o código ("credencial" é o segredo vencido), nunca o corpo.
    if (e instanceof ErroDaPluggy) return responder(502, { erro: codigoDoErro(e) });
    console.error("pluggy-conectar: falha", e instanceof Error ? e.message : typeof e);
    return responder(500, { erro: "falha" });
  }
});
