// O PLANO VISTO DE CIMA (spec 30/07, item 1). A dor literal do dono: "não herdou
// porque eu deletei, irmão, olha mês a mês que tu vai ver a merda". Ele apagava linha
// por linha, mês a mês, porque a lixeira só sabia apagar a linha INTEIRA e a edição de
// valor só mexia num mês.
//
// EXCLUIR COM ESCOPO é o que sobrou aqui: o que cada saída da lixeira apaga (quantos meses
// zeram e quanto some junto), medido ANTES de confirmar, e a linha que fica depois.
//
// O ITEM 2 DESTA SPEC, o "mês base", FOI EMBORA (11/08, por decisão dele). A tela dele
// saiu num trabalho anterior e o motor ficou aqui sem chamador nenhum, com as dez suítes
// dele passando: código morto verde é o pior tipo, porque parece manutenção em dia.
// Junto foram `sobraMediaDoPlano`, `JANELA_SOBRA` e `diferencasDoPlano`, que existiam só
// para servir aquela confirmação e o Desfazer dela. Quem precisar de novo desenterra do
// git; ninguém precisa carregar isso na cabeça enquanto lê o arquivo.
//
// Nada aqui toca o estado: as funções recebem linhas e devolvem linhas novas.

import { Linha } from "@/types/outliers";
import { mesesAtivos, naturezaDaLinha } from "@/lib/outliers";

// ---------- 1. excluir com escopo ----------

/**
 * As três saídas da lixeira, na ordem em que o diálogo as oferece:
 * - `mes`: zera o valor do mês da régua, e só dele;
 * - `adiante`: zera do mês da régua até o fim, preservando o passado (o PADRÃO);
 * - `tudo`: a linha inteira sai do plano, passado incluído.
 * Em `mes` e `adiante`, a linha que ficar sem valor nenhum também sai.
 */
export type EscopoExclusao = "mes" | "adiante" | "tudo";

/** O impacto escrito em números, o que o diálogo mostra antes do dono confirmar. */
export interface PreviaExclusao {
  /** quantos meses com valor somem */
  meses: number;
  /** a soma do que some, em reais */
  total: number;
  /** depois desta exclusão a linha não tem mais valor nenhum e sai do plano */
  saiDoPlano: boolean;
}

/** Os meses com valor que o escopo alcança, em ordem. */
function mesesDoEscopo(l: Linha, mesBase: number, escopo: EscopoExclusao): number[] {
  const ativos = mesesAtivos(l);
  if (escopo === "tudo") return ativos;
  if (escopo === "mes") return ativos.filter(mi => mi === mesBase);
  return ativos.filter(mi => mi >= mesBase);
}

/**
 * O preview do escopo: quantos meses somem, quanto dinheiro isso é e se a linha
 * ainda existe depois. Conta só mês com valor, que é o que o dono enxerga.
 */
export function previaDaExclusao(
  l: Linha, mesBase: number, escopo: EscopoExclusao,
): PreviaExclusao {
  const alvos = mesesDoEscopo(l, mesBase, escopo);
  // sem `?? 0`: `mesesDoEscopo` só devolve mês que TEM valor, então o fallback seria
  // um galho morto (e o gate mede galho morto)
  const total = alvos.reduce((s, mi) => s + l.valores[mi], 0);
  const sobrando = mesesAtivos(l).length - alvos.length;
  return { meses: alvos.length, total, saiDoPlano: escopo === "tudo" || sobrando === 0 };
}

/**
 * A linha DEPOIS da exclusão, ou null quando ela sai do plano (escopo `tudo`, ou
 * sobrou sem valor nenhum). Os meses zerados perdem a chave em vez de guardar um
 * zero: o plano fica limpo e `mesesAtivos` continua sendo a única verdade.
 */
export function aplicarExclusao(
  l: Linha, mesBase: number, escopo: EscopoExclusao,
): Linha | null {
  if (escopo === "tudo") return null;
  const apagar = new Set(mesesDoEscopo(l, mesBase, escopo));
  const valores: Record<number, number> = {};
  for (const chave of Object.keys(l.valores)) {
    const mi = Number(chave);
    if (!apagar.has(mi)) valores[mi] = l.valores[mi];
  }
  const nova: Linha = {
    ...l, valores,
    ...(escopo === "adiante" && naturezaDaLinha(l) === "recorrente"
      ? { encerradaEm: Math.min(l.encerradaEm ?? mesBase - 1, mesBase - 1) }
      : {}),
  };
  return mesesAtivos(nova).length === 0 ? null : nova;
}

/**
 * CON-002: o calendário gerado descreve um contrato novo; não substitui a história
 * de um parcelamento já lançado. Sem alteração contratual, cada parcela mantém seu
 * valor próprio. Alterar o contrato alcança somente o mês escolhido e os seguintes.
 */
export function valoresAoEditarParcelamento(
  original: Linha | null, calendario: Record<number, number>, mesBase: number,
  valor: number, contratoAlterado: boolean, aplicarAdiante: boolean,
): Record<number, number> {
  if (!original) return calendario;
  const valores = { ...original.valores };
  if (contratoAlterado) {
    for (const mi of Object.keys(valores).map(Number)) if (mi >= mesBase) delete valores[mi];
    for (const mi of Object.keys(calendario).map(Number)) if (mi >= mesBase) valores[mi] = calendario[mi];
  } else if (aplicarAdiante) {
    for (const mi of Object.keys(valores).map(Number)) if (mi >= mesBase) valores[mi] = valor;
  } else if ((valores[mesBase] ?? 0) !== valor) {
    valores[mesBase] = valor;
  }
  return valores;
}
