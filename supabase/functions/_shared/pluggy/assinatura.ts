// A ASSINATURA DO WEBHOOK DA PLUGGY (pesquisa §5): X-Pluggy-Signature: t=<segundos>,v1=<hex do
// HMAC-SHA256 de "<t>.<corpo cru>">. O corpo tem de ser o texto cru (req.text()), antes de
// qualquer parse. O crypto.subtle.verify compara em tempo constante.

const TOLERANCIA_S = 5 * 60;
const encoder = new TextEncoder();

export async function verificarAssinatura(corpo: string, cabecalho: string | null, segredo: string, agora: Date): Promise<boolean> {
  const partes = new Map((cabecalho ?? "").split(",").map(p => p.trim().split("=", 2) as [string, string]));
  const t = partes.get("t") ?? "";
  const v1 = partes.get("v1") ?? "";
  if (!/^\d+$/.test(t) || !/^([0-9a-f]{2})+$/i.test(v1)) return false;
  if (Math.abs(agora.getTime() / 1000 - Number(t)) > TOLERANCIA_S) return false;
  const chave = await crypto.subtle.importKey("raw", encoder.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const assinatura = new Uint8Array(v1.match(/../g)!.map(par => parseInt(par, 16)));
  return crypto.subtle.verify("HMAC", chave, assinatura, encoder.encode(`${t}.${corpo}`));
}

/**
 * O segredo da varredura (x-segredo-varredura) contra o esperado, em tempo constante: os dois
 * passam pelo mesmo HMAC de chave sorteada, e o crypto.subtle.verify compara.
 */
export async function mesmoSegredo(recebido: string, esperado: string): Promise<boolean> {
  const chave = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const doEsperado = await crypto.subtle.sign("HMAC", chave, encoder.encode(esperado));
  return crypto.subtle.verify("HMAC", chave, doEsperado, encoder.encode(recebido));
}
