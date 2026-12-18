// O QUE SOBROU DA PONTE DE UM CLIQUE: só o resgate.
//
// A PONTE FOI REMOVIDA em 08/08, a pedido do dono ("não gostaria de ver ela").
//
// Ela existia para um fluxo que acabou: a IA corrigia o `/dados-outliers.json` por
// fora, ele dava F5, e um banner no topo de todas as telas oferecia trocar o plano da
// tela pelo do arquivo. Hoje a IA mexe no código, não nos dados dele, e o arquivo
// virou uma armadilha: ficou parado com ZERO lançamentos enquanto o plano de verdade
// crescia no navegador, então o banner aparecia a cada carregamento oferecendo apagar
// tudo. Um clique errado num app de dinheiro não se desfaz com "ctrl+z".
//
// Quem precisa trocar o plano por um arquivo continua tendo o caminho certo:
// Configurações > Importar, que pergunta antes e conta quantas linhas entram.
//
// O RESGATE FICA, e é a única razão deste arquivo existir. Quem aplicou a ponte alguma
// vez tem, no `localStorage`, o backup daquele instante. Apagar a leitura junto com o
// recurso destruiria o único caminho de volta de um dado que talvez ainda importe.
// Não se cria backup novo aqui: isto é resgate de quem já tem um.

import { EstadoOutliers, ExecucaoMes } from "@/types/outliers";

export const CHAVE_BACKUP_PRE_PONTE = "outliers-backup-pre-ponte";

/** O backup guardado pelo último "Aplicar" da ponte, se existir. */
export function lerBackupPrePonte(): string | null {
  try {
    return localStorage.getItem(CHAVE_BACKUP_PRE_PONTE);
  } catch {
    return null;
  }
}

/** Lista de `base` mais os itens de `extra` cuja chave a base não tem (base manda). */
function unirPorChave<T>(base: T[], extra: T[], chave: (t: T) => string): T[] {
  const vistas = new Set(base.map(chave));
  return [...base, ...extra.filter(t => !vistas.has(chave(t)))];
}

/** Uma chave bancária não pode recuperar um segundo fato com outro ID interno. */
export function conflitoNaRecuperacaoDoExtrato(atual: EstadoOutliers, backup: EstadoOutliers): string | undefined {
  const chave = (r: NonNullable<EstadoOutliers["importacoesExtrato"]>[number]) =>
    JSON.stringify([r.instrumento.tipo, r.instrumento.id, r.chave]);
  const vinculos = (r: NonNullable<EstadoOutliers["importacoesExtrato"]>[number]) =>
    JSON.stringify(r.vinculos.map(v => JSON.stringify([v.tipo, v.id, v.mes])).sort());
  const atuais = new Map((atual.importacoesExtrato ?? []).map(r => [chave(r), vinculos(r)]));
  for (const r of backup.importacoesExtrato ?? []) {
    const presente = atuais.get(chave(r));
    if (presente !== undefined && presente !== vinculos(r)) {
      return "O backup e o plano vinculam o mesmo movimento bancário a registros diferentes. A recuperação foi cancelada para não duplicar valores.";
    }
  }
  return undefined;
}

/**
 * Devolve o estado com a EXECUÇÃO do backup somada de volta: o resgate de quem
 * aplicou a ponte e perdeu ticks, avulsas e movimentos das caixinhas.
 * Une por id, então rodar duas vezes não duplica nada.
 */
export function recuperarExecucao(atual: EstadoOutliers, backup: EstadoOutliers): EstadoOutliers {
  const conflito = conflitoNaRecuperacaoDoExtrato(atual, backup);
  if (conflito) throw new Error(conflito);
  const execucoes: Record<number, ExecucaoMes> = { ...backup.execucoes };
  for (const [k, ex] of Object.entries(atual.execucoes)) {
    const mi = Number(k);
    const antiga = execucoes[mi];
    execucoes[mi] = antiga === undefined ? ex : {
      ...antiga,
      ...ex,
      ticks: { ...antiga.ticks, ...ex.ticks },
      ajustes: unirPorChave(antiga.ajustes, ex.ajustes, a => a.id),
      recebimentos: { ...(antiga.recebimentos ?? {}), ...(ex.recebimentos ?? {}) },
    };
  }
  return {
    ...atual,
    aportes: unirPorChave(atual.aportes, backup.aportes, a => a.id),
    avulsas: unirPorChave(atual.avulsas ?? [], backup.avulsas ?? [], a => a.id),
    ...((atual.transferencias || backup.transferencias) ? {
      transferencias: unirPorChave(atual.transferencias ?? [], backup.transferencias ?? [], t => t.id),
    } : {}),
    ...((atual.importacoesExtrato || backup.importacoesExtrato) ? {
      importacoesExtrato: unirPorChave(atual.importacoesExtrato ?? [], backup.importacoesExtrato ?? [],
        r => JSON.stringify([r.instrumento.tipo, r.instrumento.id, r.chave])),
    } : {}),
    execucoes,
  };
}
