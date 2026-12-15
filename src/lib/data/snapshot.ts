/**
 * Snapshot do bootstrap NO SERVIDOR (§8.19, aprovado pelo Meykson em
 * 2026-12-14: "implementa o snapshot no servidor, sem guardar nada no
 * celular").
 *
 * Problema: abrir o app pagava ~16 consultas seriais (connection_limit=1)
 * + recálculo completo do engine, toda vez, embora o dado do banco mude
 * 1×/dia (coleta Open Finance 1×/24h; sync às 12h, ao abrir e manual) e
 * nas edições manuais dele. Agora o payload do bootstrap é pré-calculado
 * e guardado no banco do app, versionado:
 *
 *   - `data_versions`: uma linha por usuário com um contador monotônico.
 *     TODA escrita que pode mudar o payload incrementa a versão DEPOIS de
 *     gravar (métodos de escrita do provedor via wrapper em
 *     `src/lib/data/index.ts`, sync em `src/lib/pluggy/sync.ts`, conexão
 *     salva/excluída/status em items/webhook). Bump depois — nunca antes:
 *     quem lê a versão nova necessariamente carrega o dataset já com a
 *     mutação commitada; quem leu a versão velha grava snapshot tagueado
 *     com ela e a próxima leitura descarta (versão diferente).
 *   - `bootstrap_snapshots`: payload JSON do bootstrap por usuário+mês,
 *     com a versão de dados, a versão de schema do payload e a data de
 *     cálculo. Abertura com snapshot válido = 2 consultas (sessão +
 *     snapshot). Versão diferente/ausente = recalcula pelo caminho atual,
 *     grava e serve.
 *
 * Validade (todas precisam valer, senão recalcula):
 *   1. `dataVersion` do snapshot == versão corrente;
 *   2. `computedDate` == hoje do engine (`todayISODate`): o payload tem
 *      partes que dependem do dia (checklist, vencimentos, custo do mês
 *      corrente) — virada de dia recalcula uma vez, mesmo sem mutação;
 *   3. `schemaVersion` == SNAPSHOT_SCHEMA_VERSION do código: deploy que
 *      mude engine/payload incrementa a constante e snapshots antigos
 *      são descartados sozinhos.
 *
 * Corrida mutação × recálculo: o recálculo lê a versão ANTES de carregar
 * o dataset e só grava se ela ainda for a corrente (INSERT ... SELECT
 * ... WHERE versão = lida, numa instrução só). Mesmo se um bump commitar
 * no meio da gravação, o snapshot gravado fica tagueado com a versão
 * velha e a próxima leitura o descarta — nunca se serve número anterior
 * à última edição/sync. E um recálculo lento nunca sobrescreve um
 * snapshot mais novo já gravado (a guarda de versão barra).
 *
 * ANTES da migração (supabase/migrations/20261214_bootstrap_snapshot.sql)
 * as tabelas não existem: leitura/gravação/bump detectam
 * tabela-ausente/sem-permissão e o app cai para o cálculo direto atual,
 * sem erro na tela e sem quebrar o deploy (mesmo padrão de sessões e
 * investment_positions). Depois de aplicar, o snapshot passa a valer
 * sozinho, sem novo deploy (a detecção de ausência expira em 60s por
 * instância). NADA é guardado no aparelho: sem IndexedDB, sem
 * localStorage de dados, sem service worker de dados — o cache em
 * memória do cliente (§8.17) continua como está.
 *
 * Falha de bump (mutação já commitada, versão não incrementou): tenta de
 * novo (incremento repetido é inofensivo — só força recálculo), depois
 * tenta apagar os snapshots do usuário (invalidação direta) e, se nem
 * isso gravar, lança erro amigável para a tela pedir nova tentativa em
 * vez de servir número velho em silêncio. Tabela ausente NÃO é falha:
 * é o modo fallback pré-migração.
 */
import 'server-only';
import type { BootstrapData } from '@/lib/data/provider';
import { todayISODate } from '@/lib/data/engine';
import { addMonths, currentMonthKey } from '@/lib/month';
import { isTransientDbError } from '@/lib/friendly-error';

/** App de usuário único: os dados da casa são do usuário 'default'. */
export const SNAPSHOT_USER_ID = 'default';

/**
 * Versão do formato/cálculo do payload guardado. Incrementar quando o
 * engine ou o formato do BootstrapData mudar de um jeito que torne um
 * snapshot antigo errado ou incompatível — snapshots da versão anterior
 * são descartados e recalculados na primeira abertura.
 */
export const SNAPSHOT_SCHEMA_VERSION = 1;

export interface StoredSnapshot {
  dataVersion: number;
  schemaVersion: number;
  /** 'YYYY-MM-DD' do engine no momento do cálculo. */
  computedDate: string;
  payload: BootstrapData;
}

export interface SnapshotRead {
  /** Versão corrente dos dados (0 = nenhuma escrita registrada ainda). */
  version: number;
  snapshot: StoredSnapshot | null;
}

/**
 * Persistência do snapshot/versão. `null` nos retornos = recurso
 * indisponível (tabela ainda não migrada / sem permissão): quem chama
 * cai para o cálculo direto, sem erro na tela.
 */
export interface SnapshotStore {
  /** Versão corrente + snapshot do mês, numa consulta só. */
  read(userId: string, month: string): Promise<SnapshotRead | null>;
  /**
   * Grava o snapshot SOMENTE se `expectedVersion` ainda for a versão
   * corrente (guarda de corrida). Devolve true se gravou, false se a
   * versão já tinha mudado (snapshot descartado) ou se indisponível.
   */
  storeIfVersionCurrent(
    userId: string,
    month: string,
    expectedVersion: number,
    snapshot: StoredSnapshot,
  ): Promise<boolean>;
  /** Incrementa a versão. false = indisponível (pré-migração). */
  bump(userId: string): Promise<boolean>;
  /** Apaga todos os snapshots do usuário (invalidação de emergência). */
  deleteAll(userId: string): Promise<boolean>;
  /** Meses com snapshot guardado (pré-aquecimento dos vizinhos). */
  listMonths(userId: string): Promise<string[]>;
  /** Remove snapshots fora da janela de meses informada. */
  pruneOutside(userId: string, fromMonth: string, toMonth: string): Promise<void>;
}

/** O snapshot pode ser servido? (versão, dia e schema conferem) */
export function isSnapshotValid(
  snapshot: StoredSnapshot | null,
  currentVersion: number,
  today: string,
  schemaVersion: number = SNAPSHOT_SCHEMA_VERSION,
): snapshot is StoredSnapshot {
  return (
    snapshot !== null &&
    snapshot.dataVersion === currentVersion &&
    snapshot.computedDate === today &&
    snapshot.schemaVersion === schemaVersion &&
    typeof snapshot.payload === 'object' &&
    snapshot.payload !== null
  );
}

/**
 * O erro é "tabela do snapshot ainda não existe / sem permissão" — a
 * migração 20261214_bootstrap_snapshot.sql ainda não foi aplicada (ou
 * foi sem o GRANT)? Códigos: Prisma P2021, Postgres 42P01
 * (undefined_table) e 42501 (insufficient_privilege) — no SQL cru o
 * código do Postgres vem em `meta.code` (P2010). Mesmo padrão de
 * `isSessionsTableUnavailable`.
 */
export function isSnapshotTablesUnavailable(err: unknown): boolean {
  const e = err as { code?: unknown; meta?: { code?: unknown }; message?: unknown } | null;
  const code = typeof e?.code === 'string' ? e.code : '';
  const metaCode = typeof e?.meta?.code === 'string' ? e.meta.code : '';
  if (code === 'P2021' || metaCode === '42P01' || metaCode === '42501') return true;
  const message = typeof e?.message === 'string' ? e.message : '';
  return (
    /relation "?(data_versions|bootstrap_snapshots)"? does not exist/i.test(message) ||
    /table .*(data_versions|bootstrap_snapshots).* does not exist/i.test(message) ||
    /permission denied for table (data_versions|bootstrap_snapshots)/i.test(message)
  );
}

// ── Store em memória (dev sem DATABASE_URL e testes) ───────────────────
// Não persiste entre restarts; em produção quem vale é o banco. É o que
// permite medir/testar o caminho snapshot no harness sem tocar no banco
// real. A guarda de versão é síncrona (sem await entre conferir e
// gravar), como a instrução única do SQL.
export class MemorySnapshotStore implements SnapshotStore {
  private versions = new Map<string, number>();
  private snapshots = new Map<string, StoredSnapshot>();
  /** Contagem de operações, para medição em teste/harness. */
  ops = { read: 0, store: 0, bump: 0, deleteAll: 0, listMonths: 0, prune: 0 };

  private key(userId: string, month: string): string {
    return `${userId}|${month}`;
  }

  async read(userId: string, month: string): Promise<SnapshotRead> {
    this.ops.read++;
    const snap = this.snapshots.get(this.key(userId, month));
    return {
      version: this.versions.get(userId) ?? 0,
      // Cópia profunda via JSON: o payload servido é o mesmo que iria
      // para o JSONB — nada de referência viva vazando entre pedidos.
      snapshot: snap ? (JSON.parse(JSON.stringify(snap)) as StoredSnapshot) : null,
    };
  }

  async storeIfVersionCurrent(
    userId: string,
    month: string,
    expectedVersion: number,
    snapshot: StoredSnapshot,
  ): Promise<boolean> {
    this.ops.store++;
    if ((this.versions.get(userId) ?? 0) !== expectedVersion) return false;
    this.snapshots.set(
      this.key(userId, month),
      JSON.parse(JSON.stringify(snapshot)) as StoredSnapshot,
    );
    return true;
  }

  async bump(userId: string): Promise<boolean> {
    this.ops.bump++;
    this.versions.set(userId, (this.versions.get(userId) ?? 0) + 1);
    return true;
  }

  async deleteAll(userId: string): Promise<boolean> {
    this.ops.deleteAll++;
    for (const k of [...this.snapshots.keys()]) {
      if (k.startsWith(`${userId}|`)) this.snapshots.delete(k);
    }
    return true;
  }

  async listMonths(userId: string): Promise<string[]> {
    this.ops.listMonths++;
    return [...this.snapshots.keys()]
      .filter((k) => k.startsWith(`${userId}|`))
      .map((k) => k.slice(userId.length + 1))
      .sort();
  }

  async pruneOutside(userId: string, fromMonth: string, toMonth: string): Promise<void> {
    this.ops.prune++;
    for (const k of [...this.snapshots.keys()]) {
      if (!k.startsWith(`${userId}|`)) continue;
      const month = k.slice(userId.length + 1);
      if (month < fromMonth || month > toMonth) this.snapshots.delete(k);
    }
  }
}

// ── Store Prisma (SQL cru parametrizado) ───────────────────────────────
// SQL cru porque a leitura (versão + snapshot) e a gravação guardada por
// versão precisam ser UMA instrução cada (connection_limit=1: cada
// consulta extra é fila; e a guarda de corrida tem que ser atômica com
// a gravação). Todos os valores vão como parâmetros — nada interpolado.
const UNAVAILABLE_TTL_MS = 60_000;

class PrismaSnapshotStore implements SnapshotStore {
  private unavailableUntil = 0;

  private get unavailable(): boolean {
    return Date.now() < this.unavailableUntil;
  }

  private markUnavailable(err: unknown): void {
    this.unavailableUntil = Date.now() + UNAVAILABLE_TTL_MS;
    console.warn(
      '[snapshot] tabelas data_versions/bootstrap_snapshots indisponíveis ' +
        '(migração 20261214_bootstrap_snapshot.sql pendente?) — cálculo direto.',
      err instanceof Error ? err.message : err,
    );
  }

  private async db() {
    const { prisma } = await import('@/lib/db/prisma');
    return prisma;
  }

  async read(userId: string, month: string): Promise<SnapshotRead | null> {
    if (this.unavailable) return null;
    try {
      const prisma = await this.db();
      const rows = await prisma.$queryRaw<
        {
          version: bigint | number;
          dataVersion: bigint | number | null;
          schemaVersion: number | null;
          computedDate: string | null;
          payload: BootstrapData | null;
        }[]
      >`
        SELECT COALESCE(dv."version", 0) AS "version",
               s."dataVersion" AS "dataVersion",
               s."schemaVersion" AS "schemaVersion",
               s."computedDate" AS "computedDate",
               s."payload" AS "payload"
        FROM (SELECT ${userId}::text AS uid) u
        LEFT JOIN "data_versions" dv ON dv."userId" = u.uid
        LEFT JOIN "bootstrap_snapshots" s
          ON s."userId" = u.uid AND s."month" = ${month}`;
      const row = rows[0];
      if (!row) return { version: 0, snapshot: null };
      return {
        version: Number(row.version),
        snapshot:
          row.dataVersion === null || row.payload === null
            ? null
            : {
                dataVersion: Number(row.dataVersion),
                schemaVersion: Number(row.schemaVersion),
                computedDate: String(row.computedDate),
                payload: row.payload,
              },
      };
    } catch (err) {
      if (isSnapshotTablesUnavailable(err)) {
        this.markUnavailable(err);
        return null;
      }
      throw err;
    }
  }

  async storeIfVersionCurrent(
    userId: string,
    month: string,
    expectedVersion: number,
    snapshot: StoredSnapshot,
  ): Promise<boolean> {
    if (this.unavailable) return false;
    try {
      const prisma = await this.db();
      const payloadJson = JSON.stringify(snapshot.payload);
      const affected = await prisma.$executeRaw`
        INSERT INTO "bootstrap_snapshots"
          ("userId", "month", "dataVersion", "schemaVersion", "computedDate", "payload", "computedAt")
        SELECT ${userId}, ${month}, ${expectedVersion}, ${snapshot.schemaVersion},
               ${snapshot.computedDate}, ${payloadJson}::jsonb, now()
        WHERE COALESCE(
                (SELECT "version" FROM "data_versions" WHERE "userId" = ${userId}), 0
              ) = ${expectedVersion}
        ON CONFLICT ("userId", "month") DO UPDATE SET
          "dataVersion" = EXCLUDED."dataVersion",
          "schemaVersion" = EXCLUDED."schemaVersion",
          "computedDate" = EXCLUDED."computedDate",
          "payload" = EXCLUDED."payload",
          "computedAt" = EXCLUDED."computedAt"`;
      return affected > 0;
    } catch (err) {
      if (isSnapshotTablesUnavailable(err)) {
        this.markUnavailable(err);
        return false;
      }
      throw err;
    }
  }

  async bump(userId: string): Promise<boolean> {
    if (this.unavailable) return false;
    try {
      const prisma = await this.db();
      // Garante a linha do usuário na mesma instrução (FK), como o
      // ensureDefaultUser das escritas do repositório — uma consulta só.
      await prisma.$executeRaw`
        WITH u AS (
          INSERT INTO "users" ("id", "email")
          VALUES (${userId}, 'local@dashboard')
          ON CONFLICT ("id") DO NOTHING
          RETURNING "id"
        )
        INSERT INTO "data_versions" ("userId", "version", "updatedAt")
        VALUES (${userId}, 1, now())
        ON CONFLICT ("userId") DO UPDATE SET
          "version" = "data_versions"."version" + 1,
          "updatedAt" = now()`;
      return true;
    } catch (err) {
      if (isSnapshotTablesUnavailable(err)) {
        this.markUnavailable(err);
        return false;
      }
      throw err;
    }
  }

  async deleteAll(userId: string): Promise<boolean> {
    if (this.unavailable) return false;
    try {
      const prisma = await this.db();
      await prisma.$executeRaw`
        DELETE FROM "bootstrap_snapshots" WHERE "userId" = ${userId}`;
      return true;
    } catch (err) {
      if (isSnapshotTablesUnavailable(err)) {
        this.markUnavailable(err);
        return false;
      }
      throw err;
    }
  }

  async listMonths(userId: string): Promise<string[]> {
    if (this.unavailable) return [];
    try {
      const prisma = await this.db();
      const rows = await prisma.$queryRaw<{ month: string }[]>`
        SELECT "month" FROM "bootstrap_snapshots"
        WHERE "userId" = ${userId} ORDER BY "month"`;
      return rows.map((r) => r.month);
    } catch (err) {
      if (isSnapshotTablesUnavailable(err)) {
        this.markUnavailable(err);
        return [];
      }
      throw err;
    }
  }

  async pruneOutside(userId: string, fromMonth: string, toMonth: string): Promise<void> {
    if (this.unavailable) return;
    try {
      const prisma = await this.db();
      await prisma.$executeRaw`
        DELETE FROM "bootstrap_snapshots"
        WHERE "userId" = ${userId} AND ("month" < ${fromMonth} OR "month" > ${toMonth})`;
    } catch (err) {
      if (isSnapshotTablesUnavailable(err)) {
        this.markUnavailable(err);
        return;
      }
      throw err;
    }
  }
}

let storeSingleton: SnapshotStore | null = null;

/** Store do processo: banco quando há DATABASE_URL, memória senão. */
export function getSnapshotStore(): SnapshotStore {
  if (!storeSingleton) {
    storeSingleton = process.env.DATABASE_URL
      ? new PrismaSnapshotStore()
      : new MemorySnapshotStore();
  }
  return storeSingleton;
}

/** Só para testes: troca o store do processo. */
export function setSnapshotStoreForTests(store: SnapshotStore | null): void {
  storeSingleton = store;
}

export type BootstrapSource = 'snapshot' | 'recomputed' | 'direct';

/**
 * Bootstrap com snapshot: serve o payload guardado quando válido
 * (1 consulta); senão recalcula via `compute` (caminho atual), grava
 * guardado pela versão lida antes do cálculo e serve o recalculado.
 * Indisponibilidade do snapshot (pré-migração) ou falha ao ler/gravar
 * NUNCA quebra a abertura: cai para o cálculo direto e só loga.
 */
export async function bootstrapWithSnapshot(
  month: string,
  compute: (month: string) => Promise<BootstrapData>,
  store: SnapshotStore = getSnapshotStore(),
  today: string = todayISODate(),
): Promise<{ data: BootstrapData; source: BootstrapSource }> {
  let read: SnapshotRead | null = null;
  try {
    read = await store.read(SNAPSHOT_USER_ID, month);
  } catch (err) {
    console.error('[snapshot] leitura do snapshot falhou; cálculo direto:', err);
  }
  if (read && isSnapshotValid(read.snapshot, read.version, today)) {
    return { data: read.snapshot.payload, source: 'snapshot' };
  }
  const data = await compute(month);
  if (!read) return { data, source: 'direct' };
  try {
    await store.storeIfVersionCurrent(SNAPSHOT_USER_ID, month, read.version, {
      dataVersion: read.version,
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      computedDate: today,
      payload: data,
    });
  } catch (err) {
    // Gravar é otimização: o número recalculado já está certo; a próxima
    // abertura recalcula de novo. Nunca derruba a resposta.
    console.error('[snapshot] gravação do snapshot falhou (segue sem gravar):', err);
  }
  return { data, source: 'recomputed' };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Incrementa a versão dos dados após uma escrita commitada. Pré-migração
 * (tabelas ausentes) é no-op silencioso — o app está no cálculo direto.
 * Falha transitória repete (incremento a mais só força recálculo);
 * persistindo, apaga os snapshots (invalidação direta) e, se nem isso
 * gravar, lança erro amigável: melhor a tela pedir nova tentativa do
 * que servir número anterior à edição em silêncio.
 */
export async function bumpDataVersion(
  reason: string,
  store: SnapshotStore = getSnapshotStore(),
): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await store.bump(SNAPSHOT_USER_ID);
      return;
    } catch (err) {
      lastErr = err;
      if (!isTransientDbError(err) || attempt === 2) break;
      await sleep(300 * (attempt + 1));
    }
  }
  console.error(`[snapshot] bump de versão falhou (${reason}); apagando snapshots:`, lastErr);
  try {
    await store.deleteAll(SNAPSHOT_USER_ID);
    return;
  } catch (err) {
    console.error(`[snapshot] apagar snapshots também falhou (${reason}):`, err);
  }
  throw new Error('Não foi possível confirmar a alteração. Tente de novo.');
}

/**
 * Como `bumpDataVersion`, mas nunca lança: para caminhos onde a escrita
 * já falhou (sync que morreu no meio pode ter gravado parte) ou onde
 * derrubar o chamador seria pior que o risco — o erro fica no log e a
 * próxima escrita/sync bem-sucedida invalida.
 */
export async function bumpDataVersionBestEffort(
  reason: string,
  store: SnapshotStore = getSnapshotStore(),
): Promise<void> {
  try {
    await bumpDataVersion(reason, store);
  } catch (err) {
    console.error(`[snapshot] bump best-effort falhou (${reason}):`, err);
  }
}

/**
 * Pré-aquece o snapshot após um sync: mês corrente sempre; vizinhos já
 * cacheados (mês anterior/seguinte) só quando `neighbors` — no cron das
 * 12h ninguém está esperando; no sync manual/auto a resposta não espera
 * vizinho (a revalidação do cliente pega o mês corrente já pronto e
 * vizinho recalcula na visita). Sequencial (conexão única), teto de 3
 * meses, falha em um não derruba os outros nem o sync — só loga.
 * Também poda snapshots fora de ±13 meses do corrente (egress/espaço
 * contidos no free tier).
 */
export async function prewarmBootstrapSnapshots(
  compute: (month: string) => Promise<unknown>,
  opts: { neighbors?: boolean } = {},
  store: SnapshotStore = getSnapshotStore(),
): Promise<string[]> {
  const current = currentMonthKey();
  const months = [current];
  if (opts.neighbors) {
    try {
      const cached = await store.listMonths(SNAPSHOT_USER_ID);
      for (const m of [addMonths(current, -1), addMonths(current, 1)]) {
        if (cached.includes(m)) months.push(m);
      }
    } catch (err) {
      console.error('[snapshot] listar meses cacheados falhou; só o corrente:', err);
    }
  }
  const warmed: string[] = [];
  for (const month of months.slice(0, 3)) {
    try {
      await compute(month);
      warmed.push(month);
    } catch (err) {
      console.error(`[snapshot] pré-aquecimento de ${month} falhou (sync segue):`, err);
    }
  }
  try {
    await store.pruneOutside(
      SNAPSHOT_USER_ID,
      addMonths(current, -13),
      addMonths(current, 13),
    );
  } catch (err) {
    console.error('[snapshot] poda de snapshots antigos falhou:', err);
  }
  return warmed;
}
