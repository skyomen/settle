/**
 * Acompanhamento do horário da coleta da fonte (§8.20).
 *
 * A fonte Open Finance coleta 1×/24h num horário que não escolhemos
 * (fim da manhã, janela inferida ~8h–12:17 em 14–15/12/2026). O sync
 * diário do app mudou das 17h para as 12h a pedido do Meykson, para
 * copiar logo depois da coleta e trazer o dia anterior completo —
 * mas 12h pode ficar apertado se a coleta for, por exemplo, 11:50.
 * Para cravar a margem com dado real (não chute), cada sync registra
 * uma observação: quando o app sincronizou, qual era a hora da coleta
 * na fonte (sourceUpdatedAt) e o que disparou o sync. O histórico
 * fica na própria conexão (pluggy_items.collectionLog, JSON, últimas
 * 60 observações ≈ 2 meses de sync diário) e também numa linha de
 * log estruturado, que funciona mesmo antes da migração da coluna.
 *
 * Módulo puro: sem banco, sem rede — testável isolado.
 */

export type SyncTrigger = 'cron' | 'app' | 'webhook';

export interface CollectionObservation {
  /** ISO de quando o app sincronizou e observou a coleta. */
  observedAt: string;
  /** ISO da última coleta na fonte; null = fonte não informou. */
  sourceUpdatedAt: string | null;
  trigger: SyncTrigger;
}

export const COLLECTION_LOG_CAP = 60;

/** Normaliza qualquer valor guardado para uma lista de observações. */
export function parseCollectionLog(value: unknown): CollectionObservation[] {
  if (!Array.isArray(value)) return [];
  const out: CollectionObservation[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.observedAt !== 'string') continue;
    out.push({
      observedAt: e.observedAt,
      sourceUpdatedAt:
        typeof e.sourceUpdatedAt === 'string' ? e.sourceUpdatedAt : null,
      trigger:
        e.trigger === 'cron' || e.trigger === 'webhook' ? e.trigger : 'app',
    });
  }
  return out;
}

/**
 * Acrescenta uma observação ao histórico, sem duplicar a mesma coleta
 * observada de novo pelo mesmo gatilho em seguida (abrir o app várias
 * vezes na mesma manhã não infla o histórico com a mesma coleta).
 * Mantém só as últimas COLLECTION_LOG_CAP.
 */
export function appendCollectionObservation(
  log: CollectionObservation[],
  obs: CollectionObservation,
): CollectionObservation[] {
  const last = log[log.length - 1];
  if (
    last &&
    last.sourceUpdatedAt !== null &&
    last.sourceUpdatedAt === obs.sourceUpdatedAt &&
    last.trigger === obs.trigger
  ) {
    return log;
  }
  return [...log, obs].slice(-COLLECTION_LOG_CAP);
}

/**
 * Horários de coleta distintos já observados (um por coleta, em ordem),
 * para decidir a margem do sync diário: se a coleta mais tardia fica
 * perto das 12h, o sync precisa mover.
 */
export function distinctCollectionTimes(
  log: CollectionObservation[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const obs of log) {
    if (!obs.sourceUpdatedAt || seen.has(obs.sourceUpdatedAt)) continue;
    seen.add(obs.sourceUpdatedAt);
    out.push(obs.sourceUpdatedAt);
  }
  return out;
}
