// pluggy-webhook (Fase 4, desenho §1.3, nó T11): a Pluggy avisa por aqui que algo mudou num item.
// Sem JWT (verify_jwt desligado no config.jsonc): a prova é a assinatura X-Pluggy-Signature sobre o
// corpo cru, com o segredo gerado no Dashboard. O evento só traz ids; a função grava o evento,
// responde na hora (a Pluggy desiste em 10 s) e busca o dado depois, em segundo plano, pelo núcleo
// da leitura. Nenhum valor, descrição ou corpo vai para o log.
import { createClient } from "@supabase/supabase-js";
import { verificarAssinatura } from "../_shared/pluggy/assinatura.ts";
import { criarBancoSupabase } from "../_shared/pluggy/banco.ts";
import { criarClientePluggy } from "../_shared/pluggy/cliente.ts";
import { processarEvento, type EventoGravado } from "../_shared/pluggy/eventos.ts";

// O global do Edge Runtime do Supabase que segura o worker até a promessa acabar (background tasks).
declare const EdgeRuntime: { waitUntil(promessa: Promise<unknown>): void };

const CLIENT_ID = Deno.env.get("PLUGGY_CLIENT_ID") ?? "";
const SEGREDO = Deno.env.get("PLUGGY_WEBHOOK_SEGREDO") ?? "";
// Na troca do segredo de assinatura, 503 faz a Pluggy entregar de novo mais tarde; 401 ela não
// repete (pesquisa §5). A variável existe só enquanto dura a troca.
const EM_TROCA = !!Deno.env.get("PLUGGY_WEBHOOK_SEGREDO_ANTERIOR");

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const banco = criarBancoSupabase(admin);
const pluggy = criarClientePluggy({ url: Deno.env.get("PLUGGY_API_URL") ?? "https://api.pluggy.ai", clientId: CLIENT_ID, clientSecret: Deno.env.get("PLUGGY_CLIENT_SECRET") ?? "" });

Deno.serve(async req => {
  const responder = (status: number, corpo: unknown) => Response.json(corpo, { status });
  if (req.method !== "POST") return responder(405, { erro: "metodo" });

  // O texto cru antes de qualquer parse: é sobre ele que a Pluggy assinou.
  const corpo = await req.text();
  const agora = new Date();
  if (!SEGREDO || !(await verificarAssinatura(corpo, req.headers.get("x-pluggy-signature"), SEGREDO, agora))) {
    // só o motivo: a Pluggy não repete 401, e o T13 precisa ver nos Logs se o defeito é nosso
    console.warn("pluggy-webhook: recusado", SEGREDO ? "assinatura" : "sem-segredo");
    return responder(EM_TROCA ? 503 : 401, { erro: "assinatura" });
  }
  let evento: { event?: unknown; eventId?: unknown; clientId?: unknown; clientUserId?: unknown; itemId?: unknown; accountId?: unknown; transactionIds?: unknown };
  try {
    evento = JSON.parse(corpo);
  } catch {
    return responder(400, { erro: "corpo" });
  }
  if (evento.clientId !== CLIENT_ID) {
    console.warn("pluggy-webhook: recusado", evento.clientId === undefined ? "sem-client-id" : "client-id");
    return responder(401, { erro: "client-id" });
  }
  if (typeof evento.event !== "string" || typeof evento.eventId !== "string") return responder(400, { erro: "evento" });

  const texto = (v: unknown) => (typeof v === "string" ? v : null);
  try {
    // Deduplica pelo eventId: a entrega repetida de um evento já processado não faz nada; a de um
    // que falhou (reenvio manual no Dashboard) processa de novo.
    const { error: erroAoGravar } = await admin.from("pluggy_eventos").upsert({
      event_id: evento.eventId, evento: evento.event, item_id: texto(evento.itemId), conta_id: texto(evento.accountId),
      transacao_ids: Array.isArray(evento.transactionIds) ? evento.transactionIds.filter(id => typeof id === "string") : null,
      client_user_id: texto(evento.clientUserId),
    }, { onConflict: "event_id", ignoreDuplicates: true });
    if (erroAoGravar) throw new Error(`banco ${erroAoGravar.code}`);
    const { data: gravado, error } = await admin.from("pluggy_eventos")
      .select("event_id, evento, item_id, conta_id, transacao_ids, client_user_id, tentativas, processado_em").eq("event_id", evento.eventId).single();
    if (error) throw new Error(`banco ${error.code}`);
    if (gravado.processado_em) return responder(200, { tipo: "repetido" });

    EdgeRuntime.waitUntil(processarEvento({ pluggy, banco, agora }, gravado as EventoGravado)
      .catch(e => console.error("pluggy-webhook: falha ao anotar o evento", e instanceof Error ? e.message : typeof e)));
    return responder(200, { tipo: "recebido" });
  } catch (e) {
    // 5xx: a Pluggy entrega de novo (em ~15 min e ~2 h)
    console.error("pluggy-webhook: falha", e instanceof Error ? e.message : typeof e);
    return responder(500, { erro: "falha" });
  }
});
