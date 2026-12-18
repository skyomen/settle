// Backup automático do plano (spec §5): o app é a fonte única da verdade, então
// perder o localStorage não pode custar o plano financeiro.
//
// Dois caminhos, escolhidos pelo navegador:
//   1. File System Access API: o dono escolhe UMA vez onde fica o
//      `dados-outliers-backup.json`; o handle vive no IndexedDB e o arquivo é
//      reescrito sozinho (debounced) a cada mudança do estado.
//   2. Sem suporte (ou sem pasta escolhida): download automático SEMANAL,
//      comparando a última data guardada no localStorage, mais o botão manual.
//
// Em qualquer um dos dois, passando de 7 dias sem backup o app avisa, discreto.
// A restauração é o "Importar JSON" que já existe: o arquivo é o mesmo export.

import { baixarArquivo } from "@/lib/csv";

/**
 * UM NOME SÓ PARA O ARQUIVO DO PLANO (pedido dele, 08/08): "fica confuso, ele tá salvando
 * meus dados no dados-outliers.json ou dados-outliers-backup.json, nem sei mais".
 *
 * Eram dois nomes para o mesmo conteúdo. O app SEMPRE gravou o export inteiro do plano,
 * não um recorte: chamar de "backup" sugeria uma segunda cópia, paralela ao arquivo de
 * verdade, quando na prática é O arquivo. Quem apontava o seletor para o próprio
 * `dados-outliers.json` (o caminho natural) via a tela prometer um
 * `dados-outliers-backup.json` que nunca aparecia, porque o nome daqui é só a SUGESTÃO do
 * seletor; o nome real é o que a pessoa escolheu.
 *
 * ⚠️ O `.gitignore` acompanha esta constante. Com o nome novo valendo em qualquer pasta,
 * a linha `dados-outliers.json` de lá é o que impede um `git add .` de publicar as
 * finanças da família num repo com colaborador.
 */
export const NOME_BACKUP = "dados-outliers.json";
export const CHAVE_ULTIMO = "outliers-backup-em";
export const CHAVE_PRIMEIRO_USO = "outliers-backup-inicio";
/** Pasta escolhida (ou fallback de downloads aceito) antes de usar o app. */
export const CHAVE_PASTA_OK = "outliers-pasta-ok";
/**
 * ONDE O ARQUIVO FICA, ESCRITO À MÃO (pedido dele, 11/08).
 *
 * A tela só sabia dizer o NOME do arquivo, porque `handle.name` é tudo o que a File
 * System Access API entrega. O caminho não está faltando por descuido: a spec esconde
 * ele de propósito, para uma página não descobrir o disco de quem a abriu. Nem o
 * seletor de salvar nem o de abrir devolvem pasta, e não existe `handle.path`.
 *
 * Então o caminho aqui é uma ANOTAÇÃO do dono, e só isso: serve para ele reconhecer de
 * relance em qual das pastas o plano está caindo. NINGUÉM LÊ ESTA CHAVE PARA GRAVAR;
 * quem grava é sempre o handle do IndexedDB. Mudar o texto daqui não move arquivo
 * nenhum, e é justamente por isso que ele é apagado junto quando o arquivo é trocado.
 */
export const CHAVE_LOCAL = "outliers-backup-local";
export const DIAS_LIMITE = 7;
/**
 * Espera o dedo parar antes de gravar: uma hora inteira de edições vira poucos
 * writes. Um minuto, e não segundos, porque a pasta do backup costuma viver numa
 * área sincronizada e cada gravação vira notificação do sistema. Quem garante que
 * nada se perde é o navegador (o estado é salvo a cada mudança) e a gravação
 * imediata quando a página sai de cena.
 */
export const ESPERA_MS = 60_000;

const DIA_MS = 86_400_000;

/* ── handle da pasta, guardado no IndexedDB ───────────────────────────── */

const DB_NOME = "outliers-backup";
const LOJA = "handles";
const ID_ARQUIVO = "arquivo";

/** Só o que usamos da File System Access API (lib.dom não tem em todo TS). */
export interface HandleArquivo {
  createWritable(): Promise<{ write(dados: string): Promise<void>; close(): Promise<void> }>;
  queryPermission?(desc: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(desc: { mode: "readwrite" }): Promise<PermissionState>;
  /** só o seletor de ABRIR devolve handle com leitura; o de salvar não precisa */
  getFile?(): Promise<{ text(): Promise<string> }>;
  name?: string;
}

type JanelaComPicker = Window & {
  showSaveFilePicker?: (opcoes: unknown) => Promise<HandleArquivo>;
  showOpenFilePicker?: (opcoes: unknown) => Promise<HandleArquivo[]>;
};

/** O tipo do seletor de arquivos, para os dois botões da porta de entrada. */
const TIPOS_JSON = [
  { description: "Backup do Settle (JSON)", accept: { "application/json": [".json"] } },
];

/** O navegador sabe gravar direto num arquivo escolhido? */
export function suportaPasta(): boolean {
  return typeof window !== "undefined"
    && typeof (window as JanelaComPicker).showSaveFilePicker === "function";
}

/** O navegador sabe ABRIR um arquivo que já existe (o segundo botão da porta). */
export function suportaAbrirArquivo(): boolean {
  return typeof window !== "undefined"
    && typeof (window as JanelaComPicker).showOpenFilePicker === "function";
}

function temIndexedDB(): boolean {
  return typeof indexedDB !== "undefined";
}

function abrirDB(): Promise<IDBDatabase | null> {
  if (!temIndexedDB()) return Promise.resolve(null);
  return new Promise(resolve => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NOME, 1);
    } catch {
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(LOJA)) req.result.createObjectStore(LOJA);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

interface ResultadoLoja<T> { ok: boolean; valor: T | null }
function naLoja<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest): Promise<ResultadoLoja<T>> {
  return abrirDB().then(db => {
    if (!db) return { ok: !temIndexedDB(), valor: null };
    return new Promise<ResultadoLoja<T>>(resolve => {
      try {
        const tx = db.transaction(LOJA, modo);
        const req = fn(tx.objectStore(LOJA));
        // Sucesso do pedido não significa commit: a transação ainda pode abortar.
        tx.oncomplete = () => { db.close(); resolve({ ok: true, valor: (req.result as T) ?? null }); };
        tx.onabort = tx.onerror = () => { db.close(); resolve({ ok: false, valor: null }); };
      } catch {
        resolve({ ok: false, valor: null });
      }
    });
  });
}

export async function guardarHandle(h: HandleArquivo): Promise<boolean> {
  const r = await naLoja("readwrite", loja => loja.put(h, ID_ARQUIVO));
  return r.ok && r.valor === ID_ARQUIVO;
}

interface DestinoPendente { pendente: true; candidato: HandleArquivo }
type RegistroDestino = HandleArquivo | DestinoPendente;
const lerDestino = () => naLoja<RegistroDestino>("readonly", loja => loja.get(ID_ARQUIVO));
const destinoPendente = (r: RegistroDestino): r is DestinoPendente => r !== null && "pendente" in r;

export async function lerHandle(): Promise<HandleArquivo | null> {
  const r = await lerDestino();
  if (!r.ok || destinoPendente(r.valor)) {
    erroAtual = "O destino do arquivo não pôde ser confirmado. Escolha o arquivo novamente ou baixe uma cópia do plano aberto.";
    return null;
  }
  return r.valor as HandleArquivo | null;
}

export async function limparHandle(): Promise<boolean> {
  const r = await naLoja("readwrite", loja => loja.delete(ID_ARQUIVO));
  if (r.ok) { versaoDestino++; avisar(null); }
  return r.ok;
}

/* ── permissão e escrita ──────────────────────────────────────────────── */

/** Pede (ou confere) a permissão de escrita do handle guardado. */
export async function permissaoOk(h: HandleArquivo): Promise<boolean> {
  try {
    if (typeof h.queryPermission === "function") {
      if (await h.queryPermission({ mode: "readwrite" }) === "granted") return true;
    }
    if (typeof h.requestPermission === "function") {
      return await h.requestPermission({ mode: "readwrite" }) === "granted";
    }
    // handle sem API de permissão: tenta escrever e deixa o erro falar
    return true;
  } catch {
    return false;
  }
}

/** O seletor só fornece um candidato. A adoção vem depois da validação/gravação. */
export async function escolherArquivo(): Promise<HandleArquivo | null> {
  const janela = window as JanelaComPicker;
  if (typeof janela.showSaveFilePicker !== "function") return null;
  try {
    const h = await janela.showSaveFilePicker({
      suggestedName: NOME_BACKUP,
      types: TIPOS_JSON,
    });
    return h;
  } catch {
    // o usuário cancelou o seletor: nada a fazer, sem erro na tela
    return null;
  }
}

/** A chave de resgate: o estado do navegador ANTES de um arquivo entrar por cima. */
export const CHAVE_RESGATE_ARQUIVO = "outliers-resgate-pre-arquivo";

/**
 * O resultado de apontar um arquivo que já existe. Cancelar e ter a permissão negada
 * são coisas diferentes na tela (uma é silêncio, a outra é recado), então o motivo
 * viaja junto em vez de tudo virar `null`.
 */
export type AberturaDeArquivo =
  | { ok: true; handle: HandleArquivo; texto: string }
  | { ok: false; motivo: "sem-suporte" | "cancelado" | "sem-permissao" };

/**
 * O ESTREITAMENTO À MÃO, porque `if (!r.ok)` não basta aqui.
 *
 * O projeto roda com `strictNullChecks: false`, e sem ele o TypeScript não estreita
 * união discriminada por campo booleano: dentro do `if`, `r` continua sendo os dois
 * lados, e ler `r.motivo` vira erro de tipo. O erro estava aberto em
 * `EscolherPastaObrigatoria.tsx:61` desde que a função nasceu, sobrevivendo porque o
 * `npm run typecheck` da casa apontava para um tsconfig sem arquivo nenhum dentro.
 *
 * Isto é um type guard de verdade, não um `as`: se um terceiro caso entrar na união
 * amanhã, o compilador cobra aqui.
 */
export function abriuComFalha(
  r: AberturaDeArquivo,
): r is Extract<AberturaDeArquivo, { ok: false }> {
  return !r.ok;
}

/**
 * ABRE UM PLANO QUE JÁ EXISTE NO DISCO, em vez de criar um por cima (spec 07/08).
 *
 * O botão que existia antes deste usa `showSaveFilePicker`, que é diálogo de SALVAR:
 * apontar um arquivo já existente ali significa sobrescrevê-lo. Quem chega com um plano
 * no disco (o caso do dono) só tinha essa porta, e ela apagava o que ele veio guardar.
 *
 * A PERMISSÃO DE ESCRITA É PEDIDA AQUI, e não na primeira gravação. O seletor de abrir
 * concede leitura; escrever é o que o app vai querer daqui para a frente, e é melhor
 * descobrir que não pode agora, com a pessoa olhando o diálogo, do que daqui a uma hora
 * de trabalho.
 *
 * NADA É ESCRITO NESTA FUNÇÃO. Ela lê, guarda o handle e devolve o texto cru; quem
 * decide o que fazer com ele é a tela. Gravar de volta na hora converteria um arquivo de
 * schema antigo para o novo antes de o dono ter visto um número na tela.
 */
export async function abrirArquivoExistente(): Promise<AberturaDeArquivo> {
  const janela = window as JanelaComPicker;
  if (typeof janela.showOpenFilePicker !== "function") return { ok: false, motivo: "sem-suporte" };
  let h: HandleArquivo | undefined;
  try {
    [h] = await janela.showOpenFilePicker({ multiple: false, types: TIPOS_JSON });
  } catch {
    // cancelou o seletor: silêncio, como no outro botão
    return { ok: false, motivo: "cancelado" };
  }
  if (!h) return { ok: false, motivo: "cancelado" };
  try {
    if (!(await permissaoOk(h))) return { ok: false, motivo: "sem-permissao" };
    const arquivo = await h.getFile?.();
    if (!arquivo) return { ok: false, motivo: "sem-permissao" };
    const texto = await arquivo.text();
    return { ok: true, handle: h, texto };
  } catch {
    // leitura ou permissão estouraram: a tela pede para escolher de novo
    return { ok: false, motivo: "sem-permissao" };
  }
}

async function escrever(h: HandleArquivo, texto: string): Promise<boolean> {
  try {
    const fluxo = await h.createWritable();
    await fluxo.write(texto);
    await fluxo.close();
    return true;
  } catch {
    return false;
  }
}

/* ── relógio do backup ────────────────────────────────────────────────── */

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function gravar(chave: string, valor: string): void {
  try {
    localStorage.setItem(chave, valor);
  } catch { /* quota/privado: o aviso volta na próxima sessão */ }
}

function apagar(chave: string): void {
  try {
    localStorage.removeItem(chave);
  } catch { /* privado: não havia o que apagar */ }
}

export function ultimoBackup(): Date | null {
  const s = ler(CHAVE_ULTIMO);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function marcarBackup(quando: Date = new Date()): void {
  gravar(CHAVE_ULTIMO, quando.toISOString());
}

/**
 * Marco zero do aviso: sem nenhum backup, a contagem começa no primeiro uso e
 * não no ano zero. Ninguém é avisado de "backup vencido" no dia da instalação.
 */
export function primeiroUso(agora: Date = new Date()): Date {
  const s = ler(CHAVE_PRIMEIRO_USO);
  if (s) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d;
  }
  gravar(CHAVE_PRIMEIRO_USO, agora.toISOString());
  return agora;
}

/** Dias inteiros entre `d` e agora. */
export function diasDesde(d: Date | null, agora: Date = new Date()): number | null {
  if (!d) return null;
  return Math.floor((agora.getTime() - d.getTime()) / DIA_MS);
}

/** Dias desde o último backup, ou desde o primeiro uso se nunca houve backup. */
export function idadeDoBackup(agora: Date = new Date()): number {
  return diasDesde(ultimoBackup() ?? primeiroUso(agora), agora) ?? 0;
}

/** Passou de 7 dias: o app avisa, discreto, com link para Configurações. */
export function backupVencido(agora: Date = new Date()): boolean {
  return idadeDoBackup(agora) > DIAS_LIMITE;
}

/** O usuário já indicou onde o plano será gravado (arquivo ou fallback de downloads). */
export async function pastaConfigurada(): Promise<boolean> {
  if (ler(CHAVE_PASTA_OK) === "1") return true;
  return (await lerHandle()) != null;
}

/** Marca a pasta como configurada (testes e fallback de downloads). */
export function marcarPastaConfigurada(): void {
  gravar(CHAVE_PASTA_OK, "1");
}

/** A pasta que o dono anotou para este arquivo, ou nada. Ver `CHAVE_LOCAL`. */
export function localDoArquivo(): string | null {
  const s = ler(CHAVE_LOCAL);
  return s?.trim() ? s : null;
}

/** Guarda (ou apaga, com texto vazio) a anotação de onde o arquivo mora. */
export function definirLocalDoArquivo(caminho: string): void {
  const limpo = caminho.trim();
  if (limpo) gravar(CHAVE_LOCAL, limpo);
  else apagar(CHAVE_LOCAL);
}

/* ── gravação ─────────────────────────────────────────────────────────── */

export type ResultadoBackup = "arquivo" | "download" | "sem-permissao" | "pulado";

let versaoDestino = 0;
let trocasPendentes = 0;
let fila: Promise<unknown> = Promise.resolve();
let erroAtual: string | null = null;
export const versaoDoDestino = () => versaoDestino;
export const erroDoBackup = () => erroAtual;

function avisar(erro: string | null): void {
  erroAtual = erro;
  window.dispatchEvent(new CustomEvent("outliers-backup"));
}

function serializar<T>(acao: () => Promise<T>): Promise<T> {
  const proxima = fila.then(acao);
  fila = proxima.catch(() => undefined);
  return proxima;
}

/**
 * Publica destino e plano enquanto os salvamentos automáticos estão suspensos.
 * A fila drena uma escrita já iniciada e invalida pedidos antigos ainda pendentes.
 * `confirmar` é síncrono: publica o novo estado apenas após o destino persistir.
 * `preparar` e `reverter` podem esperar: gravam pelo armazenamento do plano, e a nuvem
 * só responde depois. Falham lançando, síncronos ou não.
 */
export async function adotarArquivo(
  h: HandleArquivo,
  { preparar, confirmar = () => {}, reverter, texto }: {
    preparar?: () => void | Promise<void>; confirmar?: () => void;
    reverter?: () => void | Promise<void>; texto?: () => string;
  } = {},
): Promise<boolean> {
  versaoDestino++;
  trocasPendentes++;
  return serializar(async () => {
    const anterior = await lerDestino();
    let preparou = false;
    let registrou = false;
    try {
      if (!anterior.ok) throw new Error("Não foi possível conferir o destino anterior. Seu plano continua aberto.");
      if (!await permissaoOk(h)) throw new Error("Sem permissão para gravar no arquivo escolhido.");
      if (texto && !await escrever(h, texto())) throw new Error("Não foi possível gravar no arquivo escolhido.");
      // A marca pendente é durável. Se uma falha impedir o rollback, uma próxima
      // sessão também recusará escrever neste candidato com o plano antigo.
      const etapa = await naLoja("readwrite", loja => loja.put({ pendente: true, candidato: h }, ID_ARQUIVO));
      if (!etapa.ok || etapa.valor !== ID_ARQUIVO) throw new Error("Não foi possível guardar o destino no navegador. O arquivo anterior continua selecionado.");
      registrou = true;
      await preparar?.();
      preparou = true;
      if (!await guardarHandle(h)) throw new Error("Não foi possível concluir a troca do arquivo.");
      confirmar();
      marcarPastaConfigurada();
      definirLocalDoArquivo("");
      if (texto) marcarBackup();
      avisar(null);
      return true;
    } catch (erro) {
      if (preparou) {
        try { await reverter?.(); } catch {
          // Não restaurar A como destino enquanto o cache ainda pode conter B.
          // A marca pendente sobrevive ao reload e bloqueia qualquer escrita cruzada.
          avisar("A troca falhou e o navegador não conseguiu restaurar sua cópia anterior. O destino permanece bloqueado. Baixe uma cópia do plano aberto antes de sair.");
          return false;
        }
      }
      if (registrou) {
        const restauracao = await naLoja("readwrite", loja => anterior.valor
          ? loja.put(anterior.valor, ID_ARQUIVO) : loja.delete(ID_ARQUIVO));
        if (!restauracao.ok) {
          avisar("A troca do arquivo falhou e o destino ficou pendente. O salvamento automático está bloqueado. Escolha o arquivo novamente ou baixe uma cópia do plano aberto.");
          return false;
        }
      }
      avisar(erro instanceof Error ? erro.message : "Não foi possível trocar o arquivo. Seu plano continua aberto.");
      return false;
    } finally {
      trocasPendentes--;
      // Libera uma nova tentativa com a versão atual, inclusive se a adoção falhou.
      window.dispatchEvent(new CustomEvent("outliers-backup"));
    }
  });
}

/** Baixa o arquivo pelo navegador e carimba a data. */
export function baixarBackup(texto: string, agora: Date = new Date()): ResultadoBackup {
  baixarArquivo(NOME_BACKUP, texto, "application/json");
  marcarBackup(agora);
  return "download";
}

/**
 * Grava onde der: no arquivo escolhido (silencioso, toda mudança) ou, na falta
 * dele, num download semanal. `forcar` é o botão manual, que baixa na hora.
 */
export async function gravarBackup(
  texto: string,
  { forcar = false, agora = new Date(), versao = versaoDestino }: { forcar?: boolean; agora?: Date; versao?: number } = {},
): Promise<ResultadoBackup> {
  if (trocasPendentes > 0) return "pulado";
  return serializar(async () => {
    if (versao !== versaoDestino) return "pulado";
    const destino = await lerDestino();
    if (!destino.ok || destinoPendente(destino.valor)) {
      avisar("O destino do arquivo está pendente ou indisponível. O salvamento automático está bloqueado; escolha o arquivo novamente ou baixe uma cópia.");
      return "sem-permissao";
    }
    const h = destino.valor as HandleArquivo | null;
    if (h) {
      if (!await permissaoOk(h) || !await escrever(h, texto)) {
        avisar("A cópia no arquivo não foi salva. Confira a permissão ou escolha o arquivo novamente; seu plano continua aberto.");
        return "sem-permissao";
      }
      marcarBackup(agora);
      avisar(null);
      return "arquivo";
    }
    // fallback: só incomoda com um download quando a semana virou (ou no manual)
    if (forcar || idadeDoBackup(agora) >= DIAS_LIMITE) return baixarBackup(texto, agora);
    return "pulado";
  });
}
