// A CLASSIFICAÇÃO AUTOMÁTICA DO INÍCIO (DEC-O-0025): o que o banco criou e o dono ainda confere.
// Entra só o lançamento que o motor criou (a referência com `criado`) e que é compra, do mês vigente
// em diante, mais o que falta do mês que vai fechar; o mês fechado e o passado ficam fora ("passado
// morre"). Três perguntas: o que é (a compra sem categoria), o budget que o app pôs sozinho, e o
// palpite para a compra com categoria e sem budget. Sem resposta, fica como o app pôs.
//
// SÓ A TROCA ENSINA: concordar não grava nada na regra da loja; corrigir grava, e a regra passa a
// lembrar também o "sem budget". O Visto do que chegou do banco é o contexto quem marca.

import type { Avulsa, EstadoOutliers, InstrumentoExtrato } from "@/types/outliers";
import { avulsasDo } from "@/lib/avulsas";
import { categoriasDoEstado } from "@/lib/categorias";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { mesFechado, mesVigente } from "@/lib/fechamento";
import { contasDoEstado } from "@/lib/patrimonio";
import { aprenderComACorrecao, budgetDaLoja, budgetDoBanco } from "@/lib/doBanco/decidir/regras";
import { normalizar } from "@/lib/doBanco/decidir/item";

export type TipoDaConferencia = "oQueE" | "sozinho" | "palpite";

export interface ParaConferir {
  /** a avulsa que o banco criou */
  id: string;
  /** a chave da referência do banco: a resposta marca o Visto por ela */
  chave: string;
  tipo: TipoDaConferencia;
  /** a loja, sem o texto do banco em volta: "Transferência enviada pelo Pix|Fulano" é "Fulano" */
  loja: string;
  /** "Pix enviado", "Pix recebido": o que o banco escreveu antes da loja */
  como?: string;
  instrumento: InstrumentoExtrato;
  /** o nome da conta ou do cartão em que caiu */
  onde: string;
  data: string;
  valor: number;
  categoria?: string;
  /** o budget que está (o que o app pôs) ou o palpite */
  budget?: string;
}

/**
 * O banco escreve o Pix como "Transferência enviada pelo Pix|Fulano": a loja é o que vem depois da
 * barra, e o antes diz como o dinheiro andou. Na tela de 16/12, o texto inteiro do Pix com o budget
 * de um Pix antigo ao lado foi o que pareceu "meio curioso" ao dono.
 */
export function lojaDe(descricao = ""): { loja: string; como?: string } {
  const barra = descricao.indexOf("|");
  const antes = barra < 0 ? "" : descricao.slice(0, barra);
  const como = /pix/i.test(antes) ? (/receb/i.test(antes) ? "Pix recebido" : "Pix enviado") : antes.trim();
  return { loja: descricao.slice(barra + 1).trim() || "Movimento do banco", ...(como ? { como } : {}) };
}

/** O nome da conta ou do cartão do plano: o cartão o plano aponta pelo nome. */
export const nomeDoInstrumento = (estado: EstadoOutliers, para: InstrumentoExtrato) =>
  para.tipo === "cartao" ? para.id : contasDoEstado(estado).find(c => c.id === para.id)?.nome ?? "Conta";

/** O mês do plano da data ISO, negativo antes do primeiro mês e além do último depois do horizonte. */
function mesDoPlano(estado: EstadoOutliers, iso: string): number {
  const { mesZero } = estado.config;
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 - (mesZero.ano * 12 + mesZero.mes - 1);
}

/** O mais antigo primeiro; no mesmo dia, pela chave, para a linha que sai da tela voltar ao lugar dela. */
export const maisAntigoPrimeiro = (x: ParaConferir, y: ParaConferir) => x.data.localeCompare(y.data) || x.chave.localeCompare(y.chave);

/**
 * A lista, o mais antigo primeiro. O mês vigente começa no calendário, e por isso a conta começa
 * um mês antes dele: na virada, o que falta do mês que vai fechar aparece junto do que chegou no
 * seguinte, e morre com o fechamento. O mês fechado nunca entra.
 */
export function paraConferir(estado: EstadoOutliers): ParaConferir[] {
  const desde = mesVigente(estado) - 1;
  const budgets = new Set(estado.budgets.map(b => b.id));
  const avulsas = new Map(avulsasDo(estado).map(a => [a.id, a]));
  const itens: ParaConferir[] = [];
  for (const ref of estado.importacoesExtrato ?? []) {
    const v = ref.vinculos[0];
    const a = ref.criado && v?.tipo === "avulsa" ? avulsas.get(v.id) : undefined;
    if (!a || a.valor <= 0) continue;
    // o mês inteiro da data, sem a borda do `mesDaData`: a compra de antes do plano é passado, e não o mês 0
    const mi = mesDoPlano(estado, a.data);
    if (mi < 0 || mi < desde || mi >= estado.config.totalMeses || mesFechado(estado, mi)) continue;
    const semCategoria = !a.categoria || a.categoria === SEM_CATEGORIA;
    // o budget que saiu do plano não conta como budget
    const atual = a.budgetId && budgets.has(a.budgetId) ? a.budgetId : undefined;
    // o palpite é a conta do motor (DEC-O-0024), e não a primeira palavra da descrição: o Pix para
    // uma pessoa fazia todo Pix sugerir o budget dela
    const palpite = semCategoria || atual ? undefined : budgetDaLoja(estado, ref.criado!.descricao ?? "", a.categoria!);
    const tipo = semCategoria ? "oQueE" : a.classificadoSozinho && atual ? "sozinho" : palpite ? "palpite" : undefined;
    if (!tipo) continue;
    const budget = atual ?? palpite;
    itens.push({ id: a.id, chave: ref.chave, tipo, ...lojaDe(a.descricao), instrumento: ref.instrumento,
      onde: nomeDoInstrumento(estado, ref.instrumento), data: a.data, valor: a.valor,
      ...(semCategoria ? {} : { categoria: a.categoria }), ...(budget ? { budget } : {}) });
  }
  return itens.sort(maisAntigoPrimeiro);
}

/**
 * O passo "o que é?": as categorias pelo uso nas compras do plano, cada uma com as lojas que mais
 * aparecem nela, sem os números que o banco põe na loja ("IFOOD *RESTAURANTE 123" e "456" são uma).
 */
export function categoriasPorUso(estado: EstadoOutliers): { nome: string; exemplos: string[] }[] {
  const lojas = new Map<string, Map<string, number>>();
  for (const a of avulsasDo(estado)) {
    if (!a.categoria || a.categoria === SEM_CATEGORIA) continue;
    const { loja } = lojaDe(a.descricao);
    const nome = loja.replace(/\d+/g, "").replace(/\s+/g, " ").trim() || loja;
    const daCategoria = lojas.get(a.categoria) ?? new Map<string, number>();
    lojas.set(a.categoria, daCategoria.set(nome, (daCategoria.get(nome) ?? 0) + 1));
  }
  const uso = new Map([...lojas].map(([c, l]) => [c, [...l.values()].reduce((s, n) => s + n, 0)]));
  return categoriasDoEstado(estado).filter(c => c !== SEM_CATEGORIA)
    .sort((x, y) => (uso.get(y) ?? 0) - (uso.get(x) ?? 0) || x.localeCompare(y))
    .map(nome => ({ nome, exemplos: [...(lojas.get(nome) ?? [])].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([l]) => l) }));
}

/** As palavras que dizem a loja: cinco letras ou mais, sem acento, sem as do texto do Pix. */
const palavras = (t: string) => normalizar(t).toLowerCase().split(/[^a-z]+/)
  .filter(p => p.length >= 5 && !["transferencia", "enviada", "recebida"].includes(p));

/** "Parece com": a categoria da compra mais recente de loja de nome parecido, para o dono tocar em vez de procurar. */
export function pareceCom(estado: EstadoOutliers, loja: string): { categoria: string; como: string } | undefined {
  const minhas = new Set(palavras(loja));
  for (const a of [...avulsasDo(estado)].reverse()) {
    const outra = lojaDe(a.descricao).loja;
    if (a.categoria && a.categoria !== SEM_CATEGORIA && outra !== loja && palavras(outra).some(p => minhas.has(p))) return { categoria: a.categoria, como: outra };
  }
  return undefined;
}

/**
 * O palpite para a compra na `categoria` que o dono escolher agora, e o hábito dele na categoria:
 * quando os dois diferem, o palpite veio do que o app aprendeu com a loja, e a folha diz isso.
 */
export function palpiteNaCategoria(estado: EstadoOutliers, chave: string, categoria: string): { palpite?: string; habito?: string } {
  const texto = estado.importacoesExtrato?.find(r => r.chave === chave)?.criado?.descricao ?? "";
  const palpite = budgetDaLoja(estado, texto, categoria);
  const habito = budgetDoBanco(estado, categoria);
  return { ...(palpite ? { palpite } : {}), ...(habito ? { habito } : {}) };
}

/**
 * O budget que a folha marca para a resposta, e por isso o que é concordar: o da compra quando a
 * categoria é a dela; senão o palpite da categoria escolhida. A tela e o `corrigir` perguntam aqui,
 * numa conta só (AGENTS.md §4): duas contas tinham deixado a troca sem ensinar nada.
 */
export function marcadoNaResposta(estado: EstadoOutliers, item: ParaConferir, categoria: string): string | undefined {
  return categoria === item.categoria ? item.budget : palpiteNaCategoria(estado, item.chave, categoria).palpite;
}

/** Concordar é tocar num budget marcado; "Sem budget" é sempre escolha do dono, e a loja lembra (grill de 16/12). */
export const concordaComOMarcado = (estado: EstadoOutliers, item: ParaConferir, r: RespostaDaConferencia) =>
  !!r.budget && r.budget === marcadoNaResposta(estado, item, r.categoria);

/** A resposta que troca: a categoria, e o budget; sem ele, "Sem budget". */
export interface RespostaDaConferencia { categoria: string; budget?: string }

/** A avulsa respondida: sem a marca de classificado sozinho, com o `budget` dado ou sem nenhum. */
const respondida = ({ budgetId: _budget, classificadoSozinho: _marca, ...a }: Avulsa, budget?: string): Avulsa =>
  ({ ...a, ...(budget ? { budgetId: budget } : {}) });

/** Troca a avulsa de cada item; sem item, o MESMO estado volta. */
function comAvulsas(estado: EstadoOutliers, itens: ParaConferir[], mudar: (i: ParaConferir, a: Avulsa) => Avulsa): EstadoOutliers {
  if (itens.length === 0) return estado;
  const porId = new Map(itens.map(i => [i.id, i]));
  return { ...estado, avulsas: avulsasDo(estado).map(a => { const i = porId.get(a.id); return i ? mudar(i, a) : a; }) };
}

/**
 * "ESTÁ CERTO" (o ✓ de um item, o "Está tudo certo" e o Visto da folha do banco): o budget que o
 * app pôs fica, sem a marca, e o palpite vira o budget. NENHUMA REGRA MUDA: foi o ✓ ensinando a
 * regra que prendeu o budget errado na assinatura. `tipos` deixa de fora o palpite onde ele não aparece.
 */
export function concordar(estado: EstadoOutliers, chaves: string[], tipos: TipoDaConferencia[] = ["sozinho", "palpite"]): EstadoOutliers {
  const itens = paraConferir(estado).filter(i => chaves.includes(i.chave) && tipos.includes(i.tipo));
  return comAvulsas(estado, itens, (i, a) => respondida(a, i.budget));
}

/**
 * SÓ A TROCA ENSINA: a compra fica com a categoria e o budget da resposta, sem a marca, e a regra
 * da loja aprende o que mudou (`aprenderComACorrecao`); "Sem budget" ensina o sem budget mesmo
 * quando não havia budget, que é recusar o palpite. Fora da lista, o MESMO estado volta.
 */
export function corrigir(estado: EstadoOutliers, chave: string, resposta: RespostaDaConferencia, agora: string): EstadoOutliers {
  const item = paraConferir(estado).find(i => i.chave === chave);
  if (!item) return estado;
  const concordou = concordaComOMarcado(estado, item, resposta);
  // o budget da compra, na categoria dela, é o "está certo": nenhuma regra muda
  if (concordou && resposta.categoria === item.categoria) return concordar(estado, [chave]);
  const depois = comAvulsas(estado, [item], (_i, a) => ({ ...respondida(a, resposta.budget), categoria: resposta.categoria }));
  // concordar com o palpite da categoria nova ensina só a categoria; trocar ensina o budget ou o sem budget
  return aprenderComACorrecao(estado, depois, agora, concordou ? { concordou: chave } : resposta.budget ? {} : { semBudget: chave });
}
