import type { BootstrapData, FinanceProvider } from '@/lib/data/provider';
import { DbFinanceProvider } from '@/lib/data/db';
import { MockFinanceProvider } from '@/lib/data/mock';
import {
  bootstrapWithSnapshot,
  bumpDataVersion,
  type BootstrapSource,
} from '@/lib/data/snapshot';

/**
 * Escolhe o provedor de dados pela env FINANCE_PROVIDER.
 * - "db" (padrão): lê do banco (Prisma + Postgres quando `DATABASE_URL`
 *   está definida, senão do repositório em memória, vazio). Sem dados no
 *   banco, o dashboard mostra estados vazios honestos — nunca números
 *   inventados.
 * - "mock": dados FICTÍCIOS em memória — só para desenvolvimento explícito.
 * - "pluggy": alias do provedor de banco. A Pluggy é fonte de sincronização
 *   (o sync grava no banco), não um provedor de dados: o dashboard sempre
 *   lê do banco, seja o dado vindo da Pluggy ou cadastrado manualmente.
 *
 * §8.19 (snapshot no servidor): o provedor sai daqui ENVOLVIDO —
 * `getBootstrap` serve o snapshot versionado quando válido e todo método
 * de ESCRITA incrementa a versão dos dados depois de gravar, para
 * nenhuma tela servir número anterior à última edição. A classificação
 * leitura/escrita abaixo cobre TODOS os métodos da interface
 * (teste r319 confere contra provider.ts: método novo sem classificar
 * quebra o teste, não o número na tela). Escrita que não passa pelo
 * provedor (sync, conexão salva/excluída/status) incrementa nos seus
 * próprios módulos.
 */

/** Métodos que só leem: nunca invalidam o snapshot. */
export const PROVIDER_READ_METHODS = [
  'getBootstrap',
  'getDashboard',
  'getMonthSummary',
  'getCards',
  'getInstallments',
  'getFixedBills',
  'getProjection',
  'getClosingChecklist',
  'listBills',
  'getTransactions',
  'getRecurrenceSuggestions',
  'getAccounts',
  'getCategoryGoals',
  'listPhysicalAssets',
  'getProfile',
] as const;

/** Métodos que gravam algo que pode mudar o payload do bootstrap. */
export const PROVIDER_WRITE_METHODS = [
  'updateCard',
  'createCard',
  'createFixedBill',
  'updateFixedBill',
  'deleteFixedBill',
  'flagTransaction',
  'updateTransaction',
  'deleteTransaction',
  'categorizeTransaction',
  'resolveSuggestion',
  'createTransaction',
  'createAccount',
  'setCategoryGoal',
  'updateCategoryGoal',
  'createPhysicalAsset',
  'deletePhysicalAsset',
  // Perfil não entra no payload hoje (rota própria), mas invalidar é
  // barato e protege o dia em que entrar.
  'updateProfile',
] as const;

function rawProvider(): FinanceProvider {
  const which = (process.env.FINANCE_PROVIDER || 'db').toLowerCase();
  if (which === 'mock') {
    return new MockFinanceProvider();
  }
  return new DbFinanceProvider();
}

/**
 * Envolve o provedor: bootstrap via snapshot (§8.19) + bump de versão
 * após cada escrita bem-sucedida. Escrita que falha (validação) não
 * incrementa — nada mudou. Bump que falha de verdade lança erro
 * amigável (ver bumpDataVersion): a tela pede nova tentativa em vez de
 * mostrar número velho.
 */
export function wrapProviderWithSnapshot(raw: FinanceProvider): FinanceProvider {
  const wrapped: Record<string, unknown> = {};
  for (const method of PROVIDER_READ_METHODS) {
    if (method === 'getBootstrap') continue;
    wrapped[method] = (...args: unknown[]) =>
      (raw[method] as (...a: unknown[]) => unknown).apply(raw, args);
  }
  wrapped.getBootstrap = async (month: string): Promise<BootstrapData> =>
    (await bootstrapWithSnapshot(month, (m) => raw.getBootstrap(m))).data;
  for (const method of PROVIDER_WRITE_METHODS) {
    wrapped[method] = async (...args: unknown[]) => {
      const result = await (raw[method] as (...a: unknown[]) => Promise<unknown>).apply(
        raw,
        args,
      );
      await bumpDataVersion(`provider.${method}`);
      return result;
    };
  }
  return wrapped as unknown as FinanceProvider;
}

export function getFinanceProvider(): FinanceProvider {
  return wrapProviderWithSnapshot(rawProvider());
}

/**
 * Bootstrap com a origem do payload ('snapshot' | 'recomputed' |
 * 'direct'), para a rota expor no header de medição. Mesmo caminho do
 * `getBootstrap` envolvido — fonte única.
 */
export async function getBootstrapWithSnapshot(
  month: string,
): Promise<{ data: BootstrapData; source: BootstrapSource }> {
  const raw = rawProvider();
  return bootstrapWithSnapshot(month, (m) => raw.getBootstrap(m));
}

/** 'mock' quando o provedor é o fictício; 'db' nos demais casos. */
export function getFinanceProviderKind(): 'mock' | 'db' {
  return (process.env.FINANCE_PROVIDER || 'db').toLowerCase() === 'mock' ? 'mock' : 'db';
}
