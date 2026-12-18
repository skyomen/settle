import type { ConfigDaNuvem } from "./modo";

/**
 * A PÁGINA DO LINK FALA COM A `pluggy-conectar` (Fase 4, desenho §1.3 e §1.5), modos (b) e (c):
 * sem login, com o token do link e depois com a sessão de 60 min que ele abre. `fetch` puro, e
 * não o supabase-js: o cliente da nuvem guarda e renova a sessão do login, e quem abre o link
 * no celular dela não tem login nenhum. Só a chave publicável vai junto, como em todo pedido à
 * nuvem; sem `authorization`, para a função não ler o pedido como o modo (a), do dono logado.
 */
export type LeituraDoLink = { vale: true; titular: string } | { vale: false; motivo: MotivoDoLink; titular?: string };

export type MotivoDoLink = "usado" | "vencido" | "invalido";

/** o que o widget precisa para abrir: o connect token de 30 min e, se a função souber, o MeuPluggy */
export interface Conexao { connectToken: string; conectorId?: number }

/**
 * `pendente`: o item que o widget criou e a função ainda não confirmou ter registrado.
 * `conectou`: a função já registrou um item por esta aba, a única prova para a volta dizer "pronto".
 */
export interface SessaoDoLink { titular: string; sessao: string; sessaoAte: string; pendente?: string; conectou?: true }

export interface ServicoDoLink {
  /** GET: diz o titular e se o link vale, sem consumir (o WhatsApp visita o link antes dela) */
  ler(link: string): Promise<LeituraDoLink>;
  /** POST com o token: consome o link e abre a sessão; quem chegar depois recebe o motivo */
  abrir(link: string): Promise<({ vale: true } & SessaoDoLink & Conexao) | (LeituraDoLink & { vale: false })>;
  /** POST com a sessão: o connect token do próximo banco */
  pedirConexao(sessao: string): Promise<Conexao>;
  /** POST com a sessão e o item: a primeira das duas vias que registram o item (a outra é o webhook) */
  registrarItem(sessao: string, itemId: string): Promise<void>;
}

/** a sessão de 60 min acabou (ou a função não a conhece): só um link novo resolve */
export class SessaoVencida extends Error {
  constructor() { super("A sessão deste link acabou."); }
}

/**
 * A função recusou o item. 403 (de outro titular) é definitivo. 404 (a Pluggy ainda não vê o
 * item) NÃO é: no Meu Pluggy o item aparece no widget antes da autorização e a função responde
 * 404 nesse meio (visto em 2026-12-18: 404 às 08:00, tela de autorizar às 08:01) — depois de
 * autorizar, o mesmo item passa a existir para ela. Quem chama guarda o pendente e tenta de novo.
 */
export class ItemRecusado extends Error {
  constructor(readonly status: number) { super("A função recusou este item."); }
  get definitivo() { return this.status === 403; }
}

const FALHA = "Não deu para falar com o Settle agora.";

/**
 * O que a função respondeu sobre o link. O veredito vale venha em 200 ou num 4xx, e em qualquer
 * das duas formas: `motivo` (o desenho só diz que "usado e vencido respondem com o motivo") ou a
 * da pluggy-conectar do T31 (`estado` no GET, 410 `{ erro: "link-usado" }` no POST). 404 sem
 * veredito é token que ela não conhece; o resto que não deu 2xx é queda, e não veredito: a página
 * oferece tentar de novo em vez de dizer a quem tem um link bom que ele não vale.
 */
async function lerResposta(resposta: Response): Promise<{ recusa: LeituraDoLink & { vale: false } } | { corpo: Record<string, unknown> }> {
  const corpo = await resposta.json().catch(() => ({}));
  const titular = typeof corpo?.titular === "string" ? { titular: corpo.titular as string } : {};
  const motivo = [corpo?.motivo, corpo?.estado, typeof corpo?.erro === "string" ? corpo.erro.replace(/^link-/, "") : null]
    .find((m): m is "usado" | "vencido" => m === "usado" || m === "vencido");
  if (motivo) return { recusa: { vale: false, motivo, ...titular } };
  if (resposta.status === 404) return { recusa: { vale: false, motivo: "invalido" } };
  if (!resposta.ok) throw new Error(FALHA);
  return { corpo };
}

/** o corpo de 2xx que a página usa, conferido na borda: sem o campo, é falha e não meio caminho */
function texto(corpo: Record<string, unknown>, campo: string): string {
  if (typeof corpo[campo] !== "string") throw new Error(FALHA);
  return corpo[campo] as string;
}

function conexao(corpo: Record<string, unknown>): Conexao {
  const token = typeof corpo.connectToken === "string" ? corpo.connectToken : texto(corpo, "accessToken");
  const conector = typeof corpo.conectorId === "number" ? corpo.conectorId : corpo.connectorId;
  return { connectToken: token, ...(typeof conector === "number" ? { conectorId: conector } : {}) };
}

export function criarServicoDoLink({ url, chave }: ConfigDaNuvem, buscar: typeof fetch = fetch): ServicoDoLink {
  const funcao = `${url}/functions/v1/pluggy-conectar`;
  const postar = (corpo: object) => buscar(funcao, {
    method: "POST", headers: { apikey: chave, "content-type": "application/json" }, body: JSON.stringify(corpo),
  });
  /** com a sessão, 401 ou "vencido" falam dela, e não do link: só um link novo resolve */
  const comSessao = async (corpo: object) => {
    const resposta = await postar(corpo);
    if (resposta.status === 401) throw new SessaoVencida();
    // com a sessão, a T31 só responde 403 e 404 sobre o item (item-de-outro-titular, item-inexistente)
    if (resposta.status === 403 || resposta.status === 404) throw new ItemRecusado(resposta.status);
    const r = await lerResposta(resposta);
    if ("recusa" in r) throw new SessaoVencida();
    return r.corpo;
  };
  return {
    async ler(link) {
      // o GET sem link é o do dono logado (modo a), que responderia 401: o link cortado não abre
      if (!link) return { vale: false, motivo: "invalido" };
      const r = await lerResposta(await buscar(`${funcao}?link=${encodeURIComponent(link)}`, { headers: { apikey: chave } }));
      return "recusa" in r ? r.recusa : { vale: true, titular: texto(r.corpo, "titular") };
    },
    async abrir(link) {
      const r = await lerResposta(await postar({ link }));
      if ("recusa" in r) return r.recusa;
      return {
        vale: true, titular: texto(r.corpo, "titular"), sessao: texto(r.corpo, "sessao"),
        sessaoAte: texto(r.corpo, "sessaoAte"), ...conexao(r.corpo),
      };
    },
    async pedirConexao(sessao) {
      return conexao(await comSessao({ sessao, acao: "token" }));
    },
    async registrarItem(sessao, itemId) {
      await comSessao({ sessao, acao: "registrar", itemId });
    },
  };
}

/**
 * A SESSÃO MORA NA ABA (`sessionStorage`), e não no aparelho: no celular o OAuth do Meu Pluggy
 * leva a aba embora e a devolve em `?conectar=retorno` (pesquisa §3), e a aba é o que volta. Uma
 * aba nova, ou o mesmo celular amanhã, não herda nada: aí só um link novo.
 */
const CHAVE_DA_SESSAO_DO_LINK = "outliers-link-sessao";

/** o `?conectar=` do `oauthRedirectUri` que a `pluggy-conectar` põe no connect token (desenho §1.5, passo 4) */
export const VOLTA_DO_OAUTH = "retorno";

export function guardarSessaoDoLink(sessao: SessaoDoLink) {
  sessionStorage.setItem(CHAVE_DA_SESSAO_DO_LINK, JSON.stringify(sessao));
}

/** a sessão guardada nesta aba, se ainda vale; vencida ou quebrada é como não ter */
export function lerSessaoDoLink(agora = Date.now()): SessaoDoLink | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(CHAVE_DA_SESSAO_DO_LINK) ?? "null");
    return typeof s?.sessao === "string" && typeof s.titular === "string" && Date.parse(s.sessaoAte) > agora ? s : null;
  } catch {
    return null;
  }
}

export function esquecerSessaoDoLink() {
  sessionStorage.removeItem(CHAVE_DA_SESSAO_DO_LINK);
}
