// RELATÓRIO DE COBRANÇA (spec v2, item 2): helpers PUROS que montam, a partir do
// estado, tudo que o preview exportável mostra. A regra de negócio mora aqui e nos
// módulos de família/outliers; o componente RelatorioCobranca.tsx só desenha e exporta.
//
// O tom é o da casa: o número manda, o texto acolhe. Nenhuma palavra de cobrança
// agressiva sai deste arquivo, porque a imagem vai direto para o WhatsApp do familiar.

import { EstadoOutliers, Recebimento } from "@/types/outliers";
import { mesLongo } from "@/lib/outliers";
import {
  aReceberDoMes, recebimentosDoFamiliar, saldoAbertoFamiliar, statusFamiliar,
  StatusFamiliar, totalRecebidoDoFamiliar,
} from "@/lib/familia";

export interface LinhaRelatorio {
  descricao: string;
  /** "Conta Corrente" ou o cartão em que o gasto foi feito */
  onde: string;
  /** "33/48" quando a linha é parcelada: a parcela atual sobre o total */
  parcela?: string;
  valor: number;
}

export interface DadosRelatorio {
  familiarId: string;
  familiarNome: string;
  /** "agosto de 2026" */
  mesReferencia: string;
  linhas: LinhaRelatorio[];
  totalDevido: number;
  totalRecebido: number;
  saldoAberto: number;
  status: StatusFamiliar;
  /** os Pix já recebidos no mês, na ordem em que foram registrados */
  recebimentos: Recebimento[];
}

/** { atual: 33, total: 48 } vira "33/48"; linha sem parcelamento fica sem rótulo. */
export function rotuloParcela(p?: { atual: number; total: number }): string | undefined {
  return p ? `${p.atual}/${p.total}` : undefined;
}

/**
 * Monta o relatório de um familiar no mês `mi`. Familiar sem nenhum item no mês
 * devolve null: não existe relatório de um mês em que ninguém deve nada.
 */
export function montarRelatorio(
  estado: EstadoOutliers, mi: number, familiarId: string,
): DadosRelatorio | null {
  const conta = aReceberDoMes(estado, mi).find(c => c.familiar.id === familiarId);
  if (!conta) return null;
  return {
    familiarId,
    familiarNome: conta.familiar.nome,
    mesReferencia: mesLongo(estado, mi),
    linhas: conta.itens.map(i => ({
      descricao: i.descricao,
      onde: i.onde,
      valor: i.valor,
      ...(i.parcela ? { parcela: rotuloParcela(i.parcela) } : {}),
    })),
    totalDevido: conta.totalDevido,
    totalRecebido: totalRecebidoDoFamiliar(estado, mi, familiarId),
    saldoAberto: saldoAbertoFamiliar(estado, mi, familiarId),
    status: statusFamiliar(estado, mi, familiarId),
    recebimentos: recebimentosDoFamiliar(estado, mi, familiarId),
  };
}

/** "2026-08-05" vira "05/08": a data curta das listas de recebimento. */
export function fmtDataCurta(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/** A frase do rodapé do relatório: acolhedora sempre, porque família não é bronca. */
export function fraseDoStatus(status: StatusFamiliar): string {
  if (status === "quitado") return "Mês em dia. Obrigado pela parceria!";
  if (status === "parcial") return "Uma parte já chegou. O restante pode vir quando der.";
  return "Quando puder, é só transferir. Qualquer dúvida, fala com a gente.";
}

/** "settle-<familiar>-<mês>-de-<ano>.png": nome do arquivo que o navegador baixa. */
export function nomeArquivoRelatorio(rel: DadosRelatorio): string {
  const limpo = (s: string) => s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `settle-${limpo(rel.familiarNome) || "familiar"}-${limpo(rel.mesReferencia)}.png`;
}

/** Máscara contábil dos inputs de valor: os dígitos preenchem os centavos. */
export function mascaraContabil(digitos: string): string {
  return (valorDaMascara(digitos)).toLocaleString("pt-BR", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

/** "100050" (dígitos crus da máscara) vira 1000.5, o número que o estado guarda. */
export function valorDaMascara(digitos: string): number {
  const so = digitos.replace(/\D/g, "");
  return so ? Number(so) / 100 : 0;
}
