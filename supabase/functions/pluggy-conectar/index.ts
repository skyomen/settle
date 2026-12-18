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
import { createClient } from "@supabase/supabase-js";
import { cabecalhosCors, ORIGEM_DO_APP } from "../_shared/cors.ts";
import { conferir, criarBancoSupabase } from "../_shared/pluggy/banco.ts";
import { ErroDaPluggy, criarClientePluggy } from "../_shared/pluggy/cliente.ts";
import { diasAteVencerSegredo, novaSessao, sha256Hex } from "../_shared/pluggy/conectar.ts";
import { codigoDoErro, sincronizarItem } from "../_shared/pluggy/sincronizar.ts";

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
