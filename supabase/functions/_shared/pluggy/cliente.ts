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
