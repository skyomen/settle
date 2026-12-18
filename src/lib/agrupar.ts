// Consolidação por descrição: o SOMASE do Summary da planilha, só que na apresentação.
//
// O motor (lib/outliers.ts) já soma tudo certo: as abas da planilha vieram como linhas
// separadas de propósito. Mas nas LISTAS isso aparecia duas vezes (a mesma descrição em
// duas abas, cada uma com uma parte do valor) e o dono leu como lançamento duplicado. Aqui
// as linhas viram uma só, com o valor somado. Funções puras: nenhuma delas toca no
// estado nem calcula total do mês.
//
// O DONO SAIU DAQUI (spec 31/07, item 1). A auditoria da DD-A mediu o que ele fazia:
// nada. `dono` NUNCA entrou na chave do agrupamento, que sempre foi só a `descricao`,
// então a lista tem exatamente o mesmo tamanho e exatamente os mesmos valores de antes.
// O campo era coletado para virar um sufixo de texto na tela de Parcelas, e é esse
// sufixo, não o cálculo, que a despersonalização apaga. `Linha.dono` segue gravado no
// estado: o rastro da planilha não se perde, ele só para de ser usado.

import type { Linha } from "@/types/outliers";

/** Quando as linhas somadas discordam de um campo textual (onde/categoria). */
export const VARIOS = "vários";

export interface FixaAgrupada {
  /** id da primeira linha do grupo, serve de key estável na lista */
  id: string;
  descricao: string;
  /** soma de valores[mi] de todas as linhas com esta descrição */
  valor: number;
  /** menor dia DEFINIDO do grupo; undefined se nenhuma linha tem dia */
  dia?: number;
  /** o "onde" comum, ou VARIOS se as linhas discordam */
  onde: string;
  /** a categoria comum, ou VARIOS se as linhas discordam */
  categoria: string;
}

/**
 * Agrupa contas fixas por `descricao` EXATA, somando `valores[mi]`.
 * A ordem de entrada é preservada (contasFixas já vem ordenada por dia).
 */
export function agruparFixas(fixas: Linha[], mi: number): FixaAgrupada[] {
  const mapa = new Map<string, FixaAgrupada>();

  for (const l of fixas) {
    const v = l.valores[mi] ?? 0;
    const atual = mapa.get(l.descricao);

    if (!atual) {
      mapa.set(l.descricao, {
        id: l.id,
        descricao: l.descricao,
        valor: v,
        dia: l.dia,
        onde: l.onde,
        categoria: l.categoria,
      });
      continue;
    }

    atual.valor += v;
    if (l.dia !== undefined && (atual.dia === undefined || l.dia < atual.dia)) atual.dia = l.dia;
    if (atual.onde !== l.onde) atual.onde = VARIOS;
    if (atual.categoria !== l.categoria) atual.categoria = VARIOS;
  }

  return [...mapa.values()];
}

export interface EventoAgrupavel { dia: number; label: string; valor: number }

/**
 * O separador da chave composta (dia + label): o caractere 0, que nenhum label do app
 * contém. Sem ele, o dia 12 com label "3 Luz" e o dia 123 com label "Luz" cairiam no
 * mesmo grupo, e dois eventos diferentes virariam um só na lista.
 *
 * CALCULADO, NUNCA ESCRITO COMO BYTE CRU (onda DD-F): o NUL literal dentro do arquivo
 * fazia o grep classificar agrupar.ts como BINÁRIO e PULAR o arquivo inteiro, tirando-o
 * de todas as varreduras da casa, a do travessão inclusive. O caractere no runtime é
 * exatamente o mesmo; o que muda é o arquivo voltar a ser legível pelas ferramentas.
 */
const SEPARADOR = String.fromCharCode(0);

/**
 * Agrupa eventos do mês por (dia, label), somando o valor. Mesmo label em dias
 * diferentes NÃO se junta: a lista é "o que bate na conta, em ordem de dia".
 */
export function agruparEventos<T extends EventoAgrupavel>(eventos: T[]): EventoAgrupavel[] {
  const mapa = new Map<string, EventoAgrupavel>();

  for (const e of eventos) {
    const chave = `${e.dia}${SEPARADOR}${e.label}`;
    const atual = mapa.get(chave);
    if (atual) atual.valor += e.valor;
    else mapa.set(chave, { dia: e.dia, label: e.label, valor: e.valor });
  }

  return [...mapa.values()];
}
