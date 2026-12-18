// A LENTE, NUNCA O DADO (spec 02/08, "Modo Conferência"). O ritual do dono: a fatura
// do banco aberta de um lado, Lançamentos filtrado no cartão e no mês do outro. Ele
// lê a fatura linha a linha e procura cada uma na tela, e na caçada nº 50 ainda varre
// as 58 linhas, inclusive as 49 que já resolveu. O que mora aqui é só o marca-página
// dessa caçada: quem já foi achado, quanto ainda falta achar, e o casamento da busca
// por VALOR (quando o banco escreve "PAG*IFD BR" e ele escreveu "iFood", o valor é a
// única coisa que os dois lados têm em comum).
//
// Risco de lápis, por decisão dele: marca não é dado. Nada aqui toca `EstadoOutliers`,
// backup, ponte, migração ou o baseline dos 3.356 campos, e nenhuma destas funções
// conhece React ou `sessionStorage`: todas recebem e devolvem, sem efeito.

import type { DirecaoOrdem, Ordem } from "@/lib/ordenacao";
import { TipoLinha } from "@/types/outliers";

/** Chave única de `sessionStorage`. Morre com a aba, e é para morrer mesmo. */
export const CHAVE_CONFERENCIA = "outliers-conferencia";

/** O quadro inteiro da sessão: o modo, o recorte e as marcas de cada escopo. */
export interface QuadroDeConferencia {
  ativo: boolean;
  escondendo: boolean;
  /** ids marcados por escopo `${onde}|${mes}` */
  marcas: Record<string, string[]>;
}

/**
 * O escopo é o filtro "Onde" mais o mês da régua, e SÓ eles (spec §5). Categoria
 * e busca ficam de fora de propósito: filtrar por categoria no meio da
 * conferência é movimento de caça, não troca de assunto, e perder as marcas por
 * causa dele seria o acidente que o mapa existe para evitar. Buscar `54,88`, marcar
 * a linha e limpar a busca devolve a lista com aquela marca no lugar.
 */
export function chaveDoEscopo(onde: string, mes: number): string {
  return `${onde}|${mes}`;
}

function quadroVazio(): QuadroDeConferencia {
  return { ativo: false, escondendo: false, marcas: {} };
}

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Lê o que estiver guardado sem NUNCA lançar: `null`, JSON quebrado, formato velho
 * ou campo de tipo errado caem para o quadro vazio, campo a campo. Uma tela de
 * dinheiro não pode morrer por causa de um lixo na lente.
 */
export function lerQuadro(bruto: string | null): QuadroDeConferencia {
  if (!bruto) return quadroVazio();
  let cru: unknown;
  try {
    cru = JSON.parse(bruto);
  } catch {
    return quadroVazio();
  }
  if (!ehObjeto(cru)) return quadroVazio();

  const marcas: Record<string, string[]> = {};
  if (ehObjeto(cru.marcas)) {
    for (const [chave, ids] of Object.entries(cru.marcas)) {
      if (!Array.isArray(ids)) continue;
      marcas[chave] = ids.filter((id): id is string => typeof id === "string");
    }
  }
  return { ativo: cru.ativo === true, escondendo: cru.escondendo === true, marcas };
}

/** As marcas de um escopo, prontas para o `has` da linha. Escopo sem marca é vazio. */
export function marcasDoEscopo(q: QuadroDeConferencia, chave: string): Set<string> {
  return new Set(q.marcas[chave] ?? []);
}

/** Liga ou desliga a marca de uma linha. Imutável, e nunca encosta em outro escopo. */
export function alternarMarca(
  q: QuadroDeConferencia, chave: string, id: string,
): QuadroDeConferencia {
  const atuais = q.marcas[chave] ?? [];
  const proximas = atuais.includes(id) ? atuais.filter(x => x !== id) : [...atuais, id];
  return { ...q, marcas: { ...q.marcas, [chave]: proximas } };
}

/** Zera um escopo e preserva os outros: "limpar marcas" é do cartão e do mês na tela. */
export function limparEscopo(q: QuadroDeConferencia, chave: string): QuadroDeConferencia {
  const marcas = { ...q.marcas };
  delete marcas[chave];
  return { ...q, marcas };
}

/** O par de números do rodapé: quanto já foi batido e quanto ainda falta. */
export interface ResumoConferencia {
  total: number;
  conferidas: number;
  valorConferido: number;
  valorFalta: number;
}

/**
 * Conta sobre as linhas JÁ filtradas, nunca sobre o que está guardado, então id de
 * linha apagada é ignorado sozinho. `total` e `conferidas` contam tudo que está visível.
 *
 * O DINHEIRO SAI LÍQUIDO desde 13/08: saída soma, ENTRADA ABATE. A regra antiga era
 * "soma só saída, porque uma fatura só tem saída", e ela deixou de valer no dia em que o
 * dono perguntou se despesa e estorno na mesma fatura se anulam: uma fatura com devolução
 * tem os dois. Somar só a saída fazia o par de números pedir 500 quando o banco ia cobrar
 * 300, e o progresso nunca fechava em 100% com tudo marcado.
 *
 * A invariante continua sendo lei, só mudou de enunciado: `valorConferido + valorFalta`
 * tem que dar exatamente as saídas LÍQUIDAS do recorte, que é o que a fatura cobra.
 * Quem manda entrada para cá é a tela, e ela só manda a de CARTÃO (o salário da conta
 * corrente segue fora, senão o total a bater viraria outra coisa).
 */
export function resumoDaConferencia(
  linhas: { id: string; tipo: TipoLinha; valores: Record<number, number> }[],
  marcadas: Set<string>,
  mes: number,
): ResumoConferencia {
  let conferidas = 0;
  let valorConferido = 0;
  let valorFalta = 0;
  for (const l of linhas) {
    const marcada = marcadas.has(l.id);
    if (marcada) conferidas++;
    const v = (l.valores[mes] ?? 0) * (l.tipo === "Saida" ? 1 : -1);
    if (marcada) valorConferido += v;
    else valorFalta += v;
  }
  return { total: linhas.length, conferidas, valorConferido, valorFalta };
}

// ---------- busca por valor ----------

/**
 * O termo digitado virou número? Tira `R$`, espaço e sinal; se sobrou vírgula, os
 * pontos eram separador de milhar e caem (`1.234,56` -> `1234,56`); se não sobrou
 * vírgula mas sobrou ponto, o ponto era o decimal e vira vírgula (`54.88` ->
 * `54,88`). Texto devolve `null`, e aí a busca segue exatamente como sempre foi.
 */
export function termoDeValor(q: string): string | null {
  const limpo = q.replace(/r\$/gi, "").replace(/[\s+-]/g, "");
  const alvo = limpo.includes(",") ? limpo.replace(/\./g, "") : limpo.replace(/\./g, ",");
  if (!/\d/.test(alvo)) return null;
  return /^\d*,?\d*$/.test(alvo) ? alvo : null;
}

/**
 * O valor do mês como texto de comparação: absoluto, duas casas, vírgula, sem `R$` e
 * sem ponto de milhar. O casamento é `includes`, então o aproximado sai de graça e é
 * intencional: só a parte inteira acha todo valor que a contém, e o valor com centavos
 * acha só o exato.
 */
export function textoDoValor(v: number): string {
  return Math.abs(v).toFixed(2).replace(".", ",");
}

/** O mínimo que a busca precisa de uma linha: ela não conhece plano nem avulsa. */
export interface LinhaBuscavel {
  descricao?: string;
  categoria: string;
  valores: Record<number, number>;
}

/**
 * O PREDICADO DE BUSCA, INTEIRO, NUM LUGAR SÓ (12/08). Ele nasceu dentro do
 * `passaNosFiltros` da tela de Lançamentos e desceu para cá quando a janela de
 * conferência pediu o mesmo gesto por dentro: uma fatura se confere procurando, e
 * sair da janela para buscar era perder o lugar da caçada.
 *
 * DUAS TELAS, UMA VERDADE. Repetir as três linhas do `||` no modal teria funcionado
 * hoje e divergido no primeiro dia em que uma das duas ganhasse um campo novo, e aí
 * "buscar 63" passaria a querer dizer duas coisas diferentes na mesma sessão.
 *
 * O TERMO SEM ACENTO NÃO ENTRA AQUI, de propósito: a busca da tela sempre comparou só
 * em minúscula, e trocar isso agora mudaria calado o resultado de quem já tem o dedo
 * viciado no que ela acha. É mudança para pedir, não para embutir.
 */
export function casaComABusca(linha: LinhaBuscavel, busca: string, mes: number): boolean {
  const q = busca.trim().toLowerCase();
  if (!q) return true;
  if ((linha.descricao ?? "").toLowerCase().includes(q)) return true;
  if (linha.categoria.toLowerCase().includes(q)) return true;
  const alvo = termoDeValor(q);
  return alvo !== null && textoDoValor(linha.valores[mes] ?? 0).includes(alvo);
}

/* ---------- a ordem da lista da janela (item «4» dele, 12/08) ---------- */

/**
 * As colunas da janela. Não são as da tabela-mãe: aqui não existe «vence» (a fatura já
 * escolheu o mês) e o dia é DIA do ciclo, não data completa.
 */
export const COLUNAS_DA_CONFERENCIA = [
  "dia", "descricao", "onde", "categoria", "valor",
] as const;
export type ColunaConferencia = (typeof COLUNAS_DA_CONFERENCIA)[number];
export type OrdemConferencia = Ordem<ColunaConferencia>;

/**
 * DIA CRESCENTE É O NASCIMENTO e continua sendo, mesmo agora que dá para clicar. A
 * decisão está no cabeçalho do `ModalConferencia` desde 12/08: aqui se lê ao lado do
 * extrato do banco, que imprime do dia 1 ao 31. O clique é opção para quem procura um
 * valor ou um cartão específico, não a nova ordem da casa.
 */
export const ORDEM_PADRAO_CONFERENCIA: OrdemConferencia = { coluna: "dia", direcao: "asc" };

/** texto e dia nascem crescentes; dinheiro nasce do maior para o menor, como na tabela-mãe */
export const DIRECAO_INICIAL_CONFERENCIA: Record<ColunaConferencia, DirecaoOrdem> = {
  dia: "asc", descricao: "asc", onde: "asc", categoria: "asc", valor: "desc",
};

/** o rótulo que a linha MOSTRA, que é por onde ela se ordena e se desempata */
function rotulo(l: LinhaOrdenavel): string {
  return l.descricao?.trim() || "sem descrição";
}

/** O mínimo que a ordenação precisa de uma linha. */
export interface LinhaOrdenavel {
  descricao?: string;
  categoria: string;
  onde?: string;
  dia?: number;
  valores: Record<number, number>;
}

/**
 * O comparador de cada coluna da janela, puro para a suíte apertar sozinho.
 *
 * LINHA SEM DIA VAI PARA O FIM NAS DUAS DIREÇÕES, igual à tabela-mãe: ela não tem lugar
 * no extrato, e mandá-la para o topo no clique de inverter faria a caçada começar pelo
 * que o banco nem imprimiu.
 *
 * VALOR AQUI É SÓ O NÚMERO, sem o agrupamento entrada/saída da tabela-mãe, e não é
 * simplificação: a página manda para esta janela SÓ SAÍDA desde 12/08, então agrupar por
 * tipo seria uma partição de um grupo só.
 *
 * TODO EMPATE DESEMPATA PELO RÓTULO, para a lista não dançar entre renders — e é o
 * rótulo exibido, não o campo cru, senão duas linhas sem descrição trocariam de lugar
 * enquanto o olho passa por elas.
 */
export function compararConferencia(
  ordem: OrdemConferencia, mes: number,
): (a: LinhaOrdenavel, b: LinhaOrdenavel) => number {
  const { coluna, direcao } = ordem;
  const sinal = direcao === "desc" ? -1 : 1;
  const az = (a: LinhaOrdenavel, b: LinhaOrdenavel) => rotulo(a).localeCompare(rotulo(b), "pt-BR");
  if (coluna === "descricao") return (a, b) => sinal * az(a, b);
  if (coluna === "valor") {
    return (a, b) => sinal * ((a.valores[mes] ?? 0) - (b.valores[mes] ?? 0)) || az(a, b);
  }
  if (coluna === "dia") {
    return (a, b) => {
      if (a.dia === undefined || b.dia === undefined) {
        if (a.dia === b.dia) return az(a, b);
        return a.dia === undefined ? 1 : -1;
      }
      return sinal * (a.dia - b.dia) || az(a, b);
    };
  }
  return (a, b) => sinal * (a[coluna] ?? "").localeCompare(b[coluna] ?? "", "pt-BR") || az(a, b);
}
