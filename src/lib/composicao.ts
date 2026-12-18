// COMPOSIÇÃO DO MÊS POR CATEGORIA (08/08): o campo que o motor já somava e ninguém lia.
//
// `resumoMes` monta `porCategoria` desde sempre, mês a mês, e até hoje NENHUMA tela do
// app lia esse mapa: a categoria só servia de filtro em Lançamentos. São 18 categorias e
// 136 linhas no plano do dono sem nenhuma resposta para "quanto disso é assinatura,
// quanto é livre". Esta lib não inventa conta nova; ela só arruma para a tela o que o
// motor já tinha na mão.
//
// O QUE ENTRA É EXATAMENTE `sai`, E ISSO É INVARIANTE. As três coisas que somam em
// `r.sai` são as mesmas três que somam em `porCategoria`: as saídas do plano, as
// avulsas e a reserva de cada budget. O total líquido fecha ao centavo com `sai -
// ajusteFatura`: pagar uma fatura por valor diferente muda o caixa, não a natureza das
// compras. A rosca recebe só os valores positivos; créditos e abatimentos ficam
// separados porque arco negativo não existe.
//
// O QUE FICA DE FORA, e de propósito: REPASSE DA FAMÍLIA. O motor manda repasse para
// `repSai`, nunca para `porCategoria`, porque repasse não é consumo do casal, é dinheiro
// que passa. No plano do dono são poucas saídas de valor alto: se entrassem aqui, a maior
// "categoria de gasto" da casa seria dinheiro que nem era gasto. Entrada também não
// entra: composição de saída só fala de saída.

import { EstadoOutliers } from "@/types/outliers";
import { resumoMes } from "@/lib/outliers";
import { gruposCategoriasDoEstado } from "@/lib/categorias";

/** Quem foi lançado sem categoria nenhuma existe, e o total precisa dele para fechar. */
export const SEM_CATEGORIA = "Sem categoria";

/**
 * Quantas categorias ganham cor própria antes de o resto virar uma fatia só. Oito é o
 * tamanho da paleta da casa (`CORES_BUDGET`): passar disso obrigaria a repetir cor, e
 * duas fatias da mesma cor numa rosca é uma leitura errada esperando para acontecer.
 * A lista de barras continua mostrando TODAS, uma a uma: resumo conta, linha varre.
 */
export const TOPO_PADRAO = 8;

export interface FatiaCategoria {
  categoria: string;
  valor: number;
  /** a parte dela no total do mês, de 0 a 1 */
  fracao: number;
}

export interface AbatimentoCategoria {
  categoria: string;
  /** valor assinado, sempre menor que zero */
  valor: number;
}

export interface ComposicaoDoMes {
  /** total líquido das categorias, incluindo créditos e abatimentos */
  total: number;
  /** soma das fatias positivas que a rosca consegue representar */
  totalPositivo: number;
  /** todas as categorias com saldo positivo, da maior para a menor */
  itens: FatiaCategoria[];
  /** categorias cujo saldo líquido é negativo, fora da geometria da rosca */
  abatimentos: AbatimentoCategoria[];
  /** as maiores, que ganham cor própria na rosca */
  topo: FatiaCategoria[];
  /** o resto somado numa fatia só, ou null quando ninguém sobrou */
  outras: { quantas: number; valor: number; fracao: number } | null;
}

/**
 * A composição das saídas daquele mês, pronta para desenhar.
 *
 * Ordem: do maior para o menor e, no empate, pelo nome em pt-BR. O desempate por nome
 * não é preciosismo: sem ele duas categorias de mesmo valor trocariam de lugar entre um
 * render e outro conforme a ordem das chaves do objeto, e a rosca piscaria de cor sozinha.
 */
export function composicaoPorCategoria(
  estado: EstadoOutliers,
  mi: number,
  topoN: number = TOPO_PADRAO,
): ComposicaoDoMes {
  const bruto = resumoMes(estado, mi).porCategoria;

  // nome em branco vira "Sem categoria", e duas chaves que caiam no mesmo nome somam
  const somado = new Map<string, number>();
  for (const chave of Object.keys(bruto)) {
    const valor = bruto[chave];
    const nome = chave.trim() || SEM_CATEGORIA;
    somado.set(nome, (somado.get(nome) ?? 0) + valor);
  }

  // A conta líquida acontece antes do filtro geométrico. Descartar o negativo primeiro
  // fazia a rosca afirmar um total maior que `sai` quando uma categoria tinha somente
  // crédito ou abatimento naquele mês.
  const total = [...somado.values()].reduce((s, v) => s + v, 0);
  const positivos = [...somado.entries()].filter(([, valor]) => valor > 0);
  const totalPositivo = positivos.reduce((s, [, valor]) => s + valor, 0);
  const itens: FatiaCategoria[] = positivos
    .map(([categoria, valor]) => ({ categoria, valor, fracao: valor / totalPositivo }))
    .sort((a, b) => b.valor - a.valor || a.categoria.localeCompare(b.categoria, "pt-BR"));
  const abatimentos: AbatimentoCategoria[] = [...somado.entries()]
    .filter(([, valor]) => valor < 0)
    .map(([categoria, valor]) => ({ categoria, valor }))
    .sort((a, b) => a.valor - b.valor || a.categoria.localeCompare(b.categoria, "pt-BR"));

  const resto = itens.slice(topoN);
  const valorResto = resto.reduce((s, i) => s + i.valor, 0);

  return {
    total,
    totalPositivo,
    itens,
    abatimentos,
    topo: itens.slice(0, topoN),
    outras: resto.length > 0
      ? { quantas: resto.length, valor: valorResto, fracao: valorResto / totalPositivo }
      : null,
  };
}

/* ── o mesmo mês, agora em dois níveis ────────────────────────────────── */

/**
 * O id do balde das categorias que não pertencem a grupo nenhum: as SINTÉTICAS que o
 * motor inventa ("Reserva de budget: X") e o "Sem categoria". Elas não são
 * gaveta do dono, e por isso não cabem em «Outros», que é gaveta dele.
 */
export const FORA_DOS_GRUPOS = "__fora";
export const ROTULO_FORA = "Fora das categorias";

export interface GrupoDaComposicao {
  /** o id do grupo no plano, ou `FORA_DOS_GRUPOS` */
  id: string;
  nome: string;
  valor: number;
  /** a parte do grupo no total do mês, de 0 a 1 */
  fracao: number;
  /** as subcategorias com valor, da maior para a menor */
  itens: FatiaCategoria[];
}

export interface ComposicaoEmDoisNiveis {
  /** total líquido, igual ao da composição por categoria */
  total: number;
  /** soma dos grupos positivos */
  totalPositivo: number;
  abatimentos: AbatimentoCategoria[];
  grupos: GrupoDaComposicao[];
}

/**
 * A COMPOSIÇÃO DO MÊS EM CATEGORIA PAI E SUBCATEGORIA (pedido dele, 11/08): "não está
 * dividido por Categoria e Subcategoria".
 *
 * Ela não soma nada de novo: recebe as fatias de `composicaoPorCategoria`, que já são o
 * `porCategoria` do `resumoMes`, e só as arruma na hierarquia que o dono montou em
 * Configurações. O total continua sendo o mesmo `sai` do mês, ao centavo, e é isso que
 * mantém a invariante da rosca valendo nos dois níveis: a soma dos grupos é a soma das
 * fatias, porque são as mesmas fatias.
 *
 * A HIERARQUIA VEM DO PLANO, não de heurística: `gruposCategoriasDoEstado` devolve os
 * grupos que ele vê no gerenciador, então a tela de Budgets e a de Configurações contam a
 * mesma história sobre onde cada subcategoria mora.
 *
 * O QUE NÃO ESTÁ EM GRUPO NENHUM cai em «Fora das categorias», e não em «Outros». São as
 * sintéticas do motor (a reserva de cada budget) e o "Sem categoria": nenhuma delas é
 * gaveta que o dono criou, e misturá-las com «Outros», que é
 * gaveta dele, faria a tela dizer que ele guardou ali o que na verdade o motor inventou.
 *
 * Grupo sem nenhuma fatia com valor não aparece: com 16 grupos de fábrica, listar os
 * vazios encheria a tela de zeros num mês que teve gasto em três deles.
 */
export function composicaoPorGrupo(
  estado: EstadoOutliers,
  mi: number,
): ComposicaoEmDoisNiveis {
  const { total, totalPositivo, itens, abatimentos } = composicaoPorCategoria(estado, mi);

  const grupoDe = new Map<string, { id: string; nome: string }>();
  for (const g of gruposCategoriasDoEstado(estado)) {
    for (const sub of g.subcategorias) {
      // primeira ocorrência manda: subcategoria repetida entre grupos é dado inválido,
      // e escolher sempre a mesma evita a fatia pular de grupo entre dois renders
      if (!grupoDe.has(sub)) grupoDe.set(sub, { id: g.id, nome: g.nome });
    }
  }

  const baldes = new Map<string, GrupoDaComposicao>();
  for (const item of itens) {
    const dono = grupoDe.get(item.categoria)
      ?? { id: FORA_DOS_GRUPOS, nome: ROTULO_FORA };
    const balde = baldes.get(dono.id);
    if (balde) {
      balde.valor += item.valor;
      balde.itens.push(item);
    } else {
      baldes.set(dono.id, { id: dono.id, nome: dono.nome, valor: item.valor, fracao: 0, itens: [item] });
    }
  }

  const grupos = [...baldes.values()]
    .map(g => ({ ...g, fracao: g.valor / totalPositivo }))
    // mesma ordem das fatias, e pelo mesmo motivo: sem o desempate por nome dois grupos
    // de valor igual trocariam de lugar entre um render e outro
    .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));

  return { total, totalPositivo, abatimentos, grupos };
}
