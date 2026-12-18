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
