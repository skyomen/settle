import type { BrutoDoBanco, ItemDoBanco } from "@/lib/doBanco/tipos";
import { ItemRecusado, type Conexao } from "./link";
import type { ConfigDaNuvem } from "./modo";

/**
 * AS CONEXÕES DO DONO (Fase 4, desenho §3, Config; nós T34 e T35). Mora no pedaço da nuvem:
 * só a Config de conexões e a tela inicial da nuvem a importam, e o build padrão não a carrega.
 */

/** o Meu Pluggy conecta até 5 bancos do mesmo titular (DEC-O-0015, pesquisa §1) */
export const TETO_DE_BANCOS = 5;

/** o lembrete de renovar a autorização de cada banco e a chave do app: 15 dias antes (DEC-O-0020) */
export const AVISO_EM_DIAS = 15;

export type Tom = "normal" | "aviso" | "erro";

export interface SituacaoDoItem {
  /** quando o servidor leu este banco, ou por que a leitura parou */
  leitura: { texto: string; tom: Tom };
  /** "autorização vence em 214 dias"; ausente quando o banco não disse até quando vale */
  validade?: { texto: string; tom: Tom };
  /** venceu, está a 15 dias de vencer ou o banco pediu para entrar de novo */
  reconectar: boolean;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** dias de calendário entre dois instantes, no relógio do aparelho, como o `hojeISO` do app */
function diasEntre(de: Date, ate: Date): number {
  const meiaNoite = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((meiaNoite(ate) - meiaNoite(de)) / 86_400_000);
}

function validade(ate: Date, agora: Date): { texto: string; tom: Tom } {
  const dias = diasEntre(agora, ate);
  if (ate.getTime() <= agora.getTime()) {
    return { texto: `autorização venceu ${dias === 0 ? "hoje" : `em ${doisDigitos(ate.getDate())}/${doisDigitos(ate.getMonth() + 1)}`}`, tom: "erro" };
  }
  const quando = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;
  return { texto: `autorização vence ${quando}`, tom: dias <= AVISO_EM_DIAS ? "aviso" : "normal" };
}

/** "15/12 às 21:04": até quando o link vale, no relógio do aparelho */
export function quandoVenceOLink(expiraEm: string): string {
  const d = new Date(expiraEm);
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)} às ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

function lido(quando: Date, agora: Date): string {
  const dias = diasEntre(quando, agora);
  const hora = `${doisDigitos(quando.getHours())}:${doisDigitos(quando.getMinutes())}`;
  const dia = dias === 0 ? "hoje" : dias === 1 ? "ontem" : `em ${doisDigitos(quando.getDate())}/${doisDigitos(quando.getMonth() + 1)}`;
  return `lido ${dia} às ${hora}`;
}

/** a tentativa de conexão que não trouxe conta aparece "conectando" por 1 hora (M9; DEC-O-0023) */
const PRAZO_DA_TENTATIVA = 60 * 60 * 1000;

/** O que a leitura do servidor apaga depois da hora, sem conta: a tentativa esperando o dono, ou que falhou (sincronizar.ts). */
const APAGADA_PELO_SERVIDOR = new Set(["WAITING_USER_INPUT", "OUTDATED"]);

/**
 * BANCO É O QUE JÁ TROUXE CONTA (M9; DEC-O-0023). O item sem conta nenhuma é a tentativa de
 * conexão: na primeira hora ele aparece como "conectando"; depois some da tela o que a leitura do
 * servidor (varredura e webhook) apaga na Pluggy. O resto sem conta (lendo há mais de uma hora,
 * sem a hora de entrada) o servidor não apaga: segue na lista, para não sumir da tela e ficar na
 * Pluggy (revisão de 15/12). A entrada recusada (LOGIN_ERROR) também fica, com o Reconectar.
 */
export function separarTentativas(itens: ItemDoBanco[], bruto: Pick<BrutoDoBanco, "contas">, agora: Date) {
  const comConta = new Set(bruto.contas.map(c => c.item_id));
  const recente = (i: ItemDoBanco) => !!i.criado_em && agora.getTime() - Date.parse(i.criado_em) < PRAZO_DA_TENTATIVA;
  const tentativa = (i: ItemDoBanco) => !comConta.has(i.item_id) && i.situacao !== "LOGIN_ERROR";
  const apagada = (i: ItemDoBanco) => !!i.criado_em && APAGADA_PELO_SERVIDOR.has(i.situacao);
  return {
    bancos: itens.filter(i => !tentativa(i) || (!recente(i) && !apagada(i))),
    conectando: itens.filter(i => tentativa(i) && recente(i)),
  };
}

/**
 * O que a Config diz de um banco conectado, lido do bruto que o servidor gravou. O erro
 * "credencial" é a chave do app recusada pela Pluggy (pluggy-conectar), e não o banco: reconectar
 * não o resolve. O banco que pede para entrar de novo é o LOGIN_ERROR (pesquisa §6).
 */
export function situacaoDoItem(item: ItemDoBanco, agora: Date): SituacaoDoItem {
  const v = item.consentimento_ate ? validade(new Date(item.consentimento_ate), agora) : undefined;
  const venceu = v?.tom === "erro";
  // a autorização vencida já diz por que o banco parou: a linha da leitura não repete
  const pediu = item.situacao === "LOGIN_ERROR" && !venceu;
  const leitura: SituacaoDoItem["leitura"] = pediu ? { texto: "o banco pediu para conectar de novo", tom: "erro" }
    : item.erro === "credencial" ? { texto: "leitura parada: a chave do app na Pluggy venceu", tom: "erro" }
    : item.erro && item.situacao !== "LOGIN_ERROR" ? { texto: "a última leitura falhou; a das 23h tenta de novo", tom: "aviso" }
    : { texto: item.lido_em ? lido(new Date(item.lido_em), agora) : "lendo pela primeira vez", tom: "normal" };
  return { leitura, ...(v ? { validade: v } : {}), reconectar: pediu || (!!v && v.tom !== "normal") };
}

/**
 * O aviso da chave do app (o client secret da Pluggy vale 180 dias, pesquisa §2), a partir dos
 * `segredoVenceEmDias` que a pluggy-conectar devolve: zero é o dia do vencimento, negativo já
 * venceu, null é sem a data no servidor. Antes de 15 dias, nada a dizer.
 */
export function avisoDoSegredo(dias: number | null): string | null {
  if (dias === null || dias > AVISO_EM_DIAS) return null;
  if (dias < 0) return "A chave do app na Pluggy venceu, e a leitura dos bancos parou. Gere outra no painel da Pluggy.";
  const quando = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;
  return `A chave do app na Pluggy vence ${quando}. Gere outra no painel da Pluggy antes disso, ou a leitura dos bancos para.`;
}

const FALHA = "Não deu para falar com o Settle agora.";
const SEM_REDE = `${FALHA} Confira a internet e tente de novo.`;
const SEM_LOGIN = "A sua entrada venceu. Saia e entre de novo.";
const TETO = "Esta conta já tem duas pessoas com bancos conectados, o máximo.";

/** o código de cada recusa da pluggy-conectar (e do Postgres, na RPC), na frase que a tela mostra */
const FRASES: Record<string, string> = {
  "sem-login": SEM_LOGIN,
  "sessão inválida": SEM_LOGIN,
  "teto-de-titulares": TETO,
  "23514": TETO,
  "item-de-outro-dono": "Este banco não está nesta conta.",
  credencial: "A chave do app na Pluggy venceu. Gere outra no painel da Pluggy.",
};

export interface ServicoDeConexoes {
  /** GET: em quantos dias vence a chave do app na Pluggy; null sem a data no servidor */
  segredoVenceEmDias(): Promise<number | null>;
  /** o connect token para um titular do login (criado se faltar) ou para reconectar um banco dele */
  pedirConexao(alvo: { titular: string } | { itemId: string }): Promise<Conexao>;
  /** o item que o widget devolveu, no titular; a outra via é o webhook */
  registrarItem(titular: string, itemId: string): Promise<void>;
  /** a RPC `criar_link_conexao`: o link de uso único, por 24 h, para o titular conectar no aparelho dele */
  gerarLink(titular: string): Promise<{ link: string; expiraEm: string }>;
  /** os links que o login gerou (`links_conexao`, pela RLS), o mais novo primeiro */
  links(): Promise<LinkGerado[]>;
}

/** uma linha de `links_conexao` como o PostgREST a devolve; os hashes não saem do banco */
export interface LinkGerado { titular_id: string; expira_em: string; usado_em: string | null }

/**
 * O link de uma pessoa da casa (desenho §1.5 e §3): quem já usou um conectou os bancos pelo Meu
 * Pluggy do aparelho dela, então reconectar no aparelho do dono não serve, e o caminho é mandar
 * outro link. `valeAte`: o que ainda vale e não foi usado (a RPC vence os anteriores ao gerar).
 */
export function linkDoTitular(links: LinkGerado[], titularId: string, agora: Date): { usouLink: boolean; valeAte?: string } {
  const dele = links.filter(l => l.titular_id === titularId);
  const valendo = dele.find(l => !l.usado_em && new Date(l.expira_em) > agora);
  return { usouLink: dele.some(l => !!l.usado_em), ...(valendo ? { valeAte: valendo.expira_em } : {}) };
}

/**
 * O MODO (a) DA `pluggy-conectar` E A RPC DO LINK (desenho §1.3 e §1.5), com o JWT do login.
 * `fetch` puro, como o da página do link, com o token que o cliente da nuvem renova (`jwt`).
 */
export function criarServicoDeConexoes(
  { url, chave }: ConfigDaNuvem, jwt: () => Promise<string | undefined>, buscar: typeof fetch = fetch,
): ServicoDeConexoes {
  /** `recusado`: o status que diz que o pedido nunca vai dar certo, e o erro que o diz */
  async function pedir(destino: string, corpo?: object, recusado?: (status: number) => Error | undefined): Promise<Record<string, unknown>> {
    const token = await jwt();
    if (!token) throw new Error(SEM_LOGIN);
    const resposta = await buscar(destino, {
      method: corpo ? "POST" : "GET",
      headers: { apikey: chave, authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    }).catch(() => {
      // a queda de rede rejeita com a frase do navegador, em inglês ("Failed to fetch", "Load failed")
      throw new Error(SEM_REDE);
    });
    const lido = await resposta.json().catch(() => ({}));
    if (resposta.ok) return lido ?? {};
    const recusa = recusado?.(resposta.status);
    if (recusa) throw recusa;
    const codigo = String(lido?.erro ?? lido?.code ?? "");
    // a mensagem do servidor não vai para a tela: pode citar o dado
    throw new Error(FRASES[codigo] ?? (resposta.status === 502 ? "A Pluggy não respondeu agora. Tente de novo em alguns minutos." : FALHA));
  }
  const funcao = `${url}/functions/v1/pluggy-conectar`;
  const texto = (corpo: Record<string, unknown>, campo: string) => {
    if (typeof corpo[campo] !== "string") throw new Error(FALHA);
    return corpo[campo] as string;
  };
  return {
    async segredoVenceEmDias() {
      const { segredoVenceEmDias: dias } = await pedir(funcao);
      return typeof dias === "number" ? dias : null;
    },
    async pedirConexao(alvo) {
      const corpo = await pedir(funcao, { acao: "token", ...alvo });
      const token = typeof corpo.connectToken === "string" ? corpo.connectToken : texto(corpo, "accessToken");
      const conector = typeof corpo.conectorId === "number" ? corpo.conectorId : corpo.connectorId;
      return { connectToken: token, ...(typeof conector === "number" ? { conectorId: conector } : {}) };
    },
    async registrarItem(titular, itemId) {
      // o 403 e o 404 do registro falam do item: 403 é definitivo, 404 pode ser só o item ainda
      // não visível antes da autorização (ver ItemRecusado) e quem chama tenta de novo na volta
      await pedir(funcao, { acao: "registrar", titular, itemId }, s => (s === 403 || s === 404 ? new ItemRecusado(s) : undefined));
    },
    async gerarLink(titular) {
      const corpo = await pedir(`${url}/rest/v1/rpc/criar_link_conexao`, { titular });
      return { link: `${window.location.origin}/?conectar=${texto(corpo, "token")}`, expiraEm: texto(corpo, "expiraEm") };
    },
    async links() {
      const lidos = await pedir(`${url}/rest/v1/links_conexao?select=titular_id,expira_em,usado_em&order=criado_em.desc`);
      return Array.isArray(lidos) ? lidos as LinkGerado[] : [];
    },
  };
}

/** "Agora não" na tela inicial: preferência de tela, por login, fora do plano (desenho T35) */
const chaveDoAgoraNao = (login: string) => `outliers-pluggy-agora-nao-${login}`;

export function guardarAgoraNao(login: string) {
  try { localStorage.setItem(chaveDoAgoraNao(login), new Date().toISOString()); } catch { /* storage bloqueado: pede de novo na próxima vez */ }
}

/**
 * A tela inicial pede a Pluggy a quem ainda não tem titular nenhum e não disse "agora não". Antes
 * do bruto chegar não pede: o app não sabe ainda, e pedir a quem já conectou seria mentir.
 */
export function devePedirAPluggy(bruto: BrutoDoBanco | null, login: string): boolean {
  if (!bruto || bruto.titulares.length > 0) return false;
  try { return localStorage.getItem(chaveDoAgoraNao(login)) === null; } catch { return false; }
}
