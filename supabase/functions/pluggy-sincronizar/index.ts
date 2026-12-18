// pluggy-sincronizar (Fase 4, desenho §1.3 e §1.4), dois modos:
// (a) do dono: o botão Atualizar do app manda o JWT do login, e a função lê na Pluggy só os itens
//     dele, no máximo uma vez a cada 5 min;
// (b) varredura das 23h (nó T12): o pg_cron chama com o cabeçalho x-segredo-varredura; a função
//     refaz os eventos do webhook que ficaram pendentes, lê todo item sem autorização vencida, de
//     todos os donos, e poda o bruto velho (DEC-O-0018, DEC-O-0019).
// O app nunca fala com a Pluggy: só com esta função e com o bruto pela RLS. Nenhum valor, descrição
// ou corpo de resposta vai para o log. verify_jwt fica desligado no config.jsonc porque a varredura
// chama sem JWT; quem confere o chamador é a própria função.
import { createClient } from "@supabase/supabase-js";
import { cabecalhosCors } from "../_shared/cors.ts";
import { mesmoSegredo } from "../_shared/pluggy/assinatura.ts";
import { conferir, criarBancoSupabase } from "../_shared/pluggy/banco.ts";
import { criarClientePluggy } from "../_shared/pluggy/cliente.ts";
import { processarEvento, type EventoGravado } from "../_shared/pluggy/eventos.ts";
import { sincronizarItem, type ResumoDaLeitura } from "../_shared/pluggy/sincronizar.ts";

const INTERVALO = 5 * 60 * 1000;
// As mesmas 3 entregas que a Pluggy faz (pesquisa §5): o evento que falhou no webhook e em duas
// varreduras fica com o código para diagnóstico, em vez de bater na Pluggy toda noite. A poda leva
// o evento em 30 dias.
const TENTATIVAS = 3;
const SEGREDO_VARREDURA = Deno.env.get("PLUGGY_SEGREDO_VARREDURA") ?? "";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const banco = criarBancoSupabase(admin);
// Fora do handler: a apiKey de 2 h vale para todos os pedidos que este worker atender.
const pluggy = criarClientePluggy({
  url: Deno.env.get("PLUGGY_API_URL") ?? "https://api.pluggy.ai",
  clientId: Deno.env.get("PLUGGY_CLIENT_ID") ?? "",
  clientSecret: Deno.env.get("PLUGGY_CLIENT_SECRET") ?? "",
});

/** Cada item no seu try: erro de rede ou do banco num item não segura os outros. */
async function lerItens(itens: { item_id: string }[], agora: Date) {
  const resumos: ResumoDaLeitura[] = [];
  for (const { item_id } of itens) {
    try {
      resumos.push(await sincronizarItem({ pluggy, banco, agora }, item_id));
    } catch (e) {
      // o log leva só o tipo do erro
      console.error("pluggy-sincronizar: falha num item", e instanceof Error ? e.name : typeof e);
      resumos.push({ itemId: item_id, situacao: null, erro: "falha", contas: 0, transacoes: 0, faturas: 0 });
    }
  }
  return resumos;
}

async function varredura(agora: Date) {
  // Os eventos antes da leitura: um item/deleted pendente apaga o item antes de alguém lê-lo de novo.
  const pendentes = conferir(await admin.from("pluggy_eventos")
    .select("event_id, evento, item_id, conta_id, transacao_ids, client_user_id, tentativas")
    .is("processado_em", null).lt("tentativas", TENTATIVAS).order("recebido_em"));
  for (const evento of pendentes) {
    await processarEvento({ pluggy, banco, agora }, evento as EventoGravado)
      .catch(e => console.error("pluggy-sincronizar: falha ao anotar o evento", e instanceof Error ? e.name : typeof e));
  }
  // Autorização vencida devolve leitura vazia (pesquisa §6): só o reconectar resolve.
  const itens = conferir(await admin.from("pluggy_itens").select("item_id").or("situacao.is.null,situacao.neq.LOGIN_ERROR"));
  const resumos = await lerItens(itens, agora);
  conferir(await admin.rpc("pluggy_podar"));
  return { tipo: "varredura", lidoEm: agora.toISOString(), eventos: pendentes.length, itens: resumos };
}

Deno.serve(async req => {
  const cabecalhos = cabecalhosCors(req.headers.get("origin"));
  const responder = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cabecalhos, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cabecalhos });
  if (req.method !== "POST") return responder(405, { erro: "metodo" });

  const daVarredura = req.headers.get("x-segredo-varredura");
  if (daVarredura !== null) {
    if (!SEGREDO_VARREDURA || !(await mesmoSegredo(daVarredura, SEGREDO_VARREDURA))) return responder(401, { erro: "segredo" });
    try {
      return responder(200, await varredura(new Date()));
    } catch (e) {
      console.error("pluggy-sincronizar: falha na varredura", e instanceof Error ? e.message : typeof e);
      return responder(500, { erro: "falha" });
    }
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const { data: login } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!login.user) return responder(401, { erro: "sem-login" });

  try {
    const itens = conferir(await admin.from("pluggy_itens").select("item_id, lido_em").eq("dono", login.user.id));
    const ultima = Math.max(0, ...itens.map(i => (i.lido_em ? Date.parse(i.lido_em) : 0)));
    const agora = new Date();
    if (agora.getTime() - ultima < INTERVALO) return responder(200, { tipo: "lido-ha-pouco", lidoEm: new Date(ultima).toISOString() });
    return responder(200, { tipo: "lido", lidoEm: agora.toISOString(), itens: await lerItens(itens, agora) });
  } catch (e) {
    console.error("pluggy-sincronizar: falha", e instanceof Error ? e.message : typeof e);
    return responder(500, { erro: "falha" });
  }
});
