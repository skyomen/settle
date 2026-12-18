// AS PEÇAS PURAS DA pluggy-conectar (desenho §1.5 e §1.6): o hash do token do link e da sessão, a
// sessão sorteada e o "vence em N dias" do segredo da Pluggy. Só APIs da web, para o vitest do Node.
import { diaDeBrasilia } from "./traduzir.ts";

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
