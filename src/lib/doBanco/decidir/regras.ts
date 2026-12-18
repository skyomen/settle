// AS REGRAS DE CLASSIFICAÇÃO (Fase 4, nó T26; desenho de 14/12, §2.3; DEC-O-0019). A regra nasce
// quando o dono corrige a categoria de um lançamento que o banco criou; o motor a aplica ao que
// chega depois, entre o casamento e A classificar. Mora no plano (§1.9): viaja com ele para a
// nuvem, com a revisão e a cópia diária.

import type { Avulsa, EstadoOutliers, ReferenciaExtrato, RegraDeClassificacao } from "@/types/outliers";
import { avulsasDo, mesAlvoDaAvulsa } from "@/lib/avulsas";
import { categoriasDoEstado } from "@/lib/categorias";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { mesFechado } from "@/lib/fechamento";
import { aprenderBudgets, majoritario } from "@/lib/sugestao";
import { erroDaRegra } from "@/lib/validacaoPlano";
import type { Decisor } from ".";
import { itemDaTransacao, normalizar } from "./item";

/** Maiúsculas, sem acento, sem dígitos, espaços colapsados: "Ifood *Restaurante 456" dá "IFOOD *RESTAURANTE". */
export const normalizarDescricao = (t: string) => normalizar(t.replace(/\d/g, ""));

type Direcao = RegraDeClassificacao["direcao"];

export const regrasDo = (estado: EstadoOutliers) => estado.doBanco?.regras ?? [];

/**
 * A aprendida é a descrição inteira, e só casa com ela ("PIX ENVIADO" não pega "PIX ENVIADO
 * FULANO"); a do pente fino casa por palavra inteira ("BAR" não pega "EMBARQUE").
 */
const casa = (d: string, r: RegraDeClassificacao) => (r.origem === "correcao" ? d === r.padrao : ` ${d} `.includes(` ${r.padrao} `));

/**
 * A regra de padrão mais longo que casa com a descrição, na mesma direção. A de categoria que
 * saiu do plano (apagada) não decide: o lançamento fica em A classificar, em vez de virar a
 * recusa da importação.
 */
function regraQueDecide(estado: EstadoOutliers, descricao: string, direcao: Direcao, categorias = categoriasDoEstado(estado)) {
  const d = normalizarDescricao(descricao);
  let melhor: RegraDeClassificacao | undefined;
  for (const r of regrasDo(estado)) if (r.direcao === direcao && casa(d, r) && r.padrao.length > (melhor?.padrao.length ?? 0)) melhor = r;
  return melhor && categorias.includes(melhor.destino.categoria) ? melhor : undefined;
}

/**
 * Passo 12: a regra casa com o texto do banco; o nome que o motor inventa para a descrição
 * nula não casa com nada. O crédito no cartão não passa pela regra: entra como estorno em A classificar.
 */
export const porRegra: Decisor = (ctx, t) => {
  const item = itemDaTransacao(t, ctx.para);
  const r = item.tipo !== "estorno" && regraQueDecide(ctx.estado, t.descricao ?? "", item.direcao);
  if (!r) return undefined;
  // só a saída: a entrada não consome budget, e a parcela não chega aqui (`parcelas` a manda antes para A classificar)
  return { tipo: "aplicar", item: { ...item, categoria: r.destino.categoria, ...(item.tipo === "saida" ? sugerido(ctx.estado, r) : {}) }, criado: true };
};

/**
 * O BUDGET DO QUE O BANCO CRIA (DEC-O-0022, DEC-O-0024): o da regra; senão o que o dono mais usa
 * na `categoria`. Só entre os budgets que o plano ainda tem: o apagado que domina o histórico de
 * uma categoria faria a importação recusar a compra. Sem histórico, nenhum: o motor não inventa.
 * Sem regra, é o hábito do dono na categoria, a conta que a Classificação automática mostra. A
 * regra que diz "sem budget" é a escolha do dono para a loja (DEC-O-0025): nenhum, nem o hábito.
 */
export function budgetDoBanco(e: EstadoOutliers, categoria: string, r?: RegraDeClassificacao): string | undefined {
  if (r?.destino.semBudget) return undefined;
  const existe = new Set(e.budgets.map(b => b.id));
  if (r?.destino.budget && existe.has(r.destino.budget)) return r.destino.budget;
  const ap = aprenderBudgets(e);
  const votos = Object.fromEntries(Object.entries(ap.porCategoria[categoria] ?? {}).filter(([b]) => existe.has(b)));
  const eleito = majoritario(votos, ap.geral);
  // "sem budget" também é escolha do dono (DEC-O-0024): na categoria que ele deixa mais vezes fora de
  // budget, como as assinaturas, a compra nova fica fora; senão o celular com envelope levaria o streaming
  const fora = e.linhas.filter(l => l.categoria === categoria && !l.budget).length
    + avulsasDo(e).filter(a => a.categoria === categoria && !a.budgetId).length;
  return eleito && votos[eleito] > fora ? eleito : undefined;
}

/**
 * O budget que o motor daria hoje à compra de `texto` (o do banco) na `categoria`: o da regra da loja,
 * quando ela diz a mesma categoria; senão o hábito da categoria. É o palpite da Classificação (DEC-O-0025).
 */
export function budgetDaLoja(e: EstadoOutliers, texto: string, categoria: string): string | undefined {
  const r = regraQueDecide(e, texto, "saida");
  return budgetDoBanco(e, categoria, r?.destino.categoria === categoria ? r : undefined);
}

/** O budget que o motor põe é sugestão, e o dono decide no mês (DEC-O-0024): vai sempre com a marca de classificado sozinho. */
function sugerido(e: EstadoOutliers, r: RegraDeClassificacao): Pick<Avulsa, "budgetId" | "classificadoSozinho"> {
  const budgetId = budgetDoBanco(e, r.destino.categoria, r);
  return budgetId ? { budgetId, classificadoSozinho: true } : {};
}

const mesma = (a: RegraDeClassificacao, b: RegraDeClassificacao) => a.padrao === b.padrao && a.direcao === b.direcao;
const comRegras = (estado: EstadoOutliers, regras: RegraDeClassificacao[]): EstadoOutliers =>
  ({ ...estado, doBanco: { ligacoes: [], ...estado.doBanco, regras } });

/**
 * Grava a regra (a tela de regras edita por aqui): o padrão entra normalizado e substitui a de
 * mesmo padrão e direção, e a `anterior` quando o dono trocou o padrão. O que o esquema do plano
 * recusaria (padrão que fica vazio, destino, direção, origem ou data tortos) não entra, e o MESMO
 * estado volta: a regra torta subiria para a nuvem e o plano não abriria mais. Não reescreve o
 * que já entrou.
 */
export function gravarRegra(estado: EstadoOutliers, regra: RegraDeClassificacao, anterior?: RegraDeClassificacao): EstadoOutliers {
  const nova = { ...regra, padrao: normalizarDescricao(regra.padrao) };
  if (erroDaRegra(nova)) return estado;
  return comRegras(estado, [...regrasDo(estado).filter(r => !mesma(r, nova) && !(anterior && mesma(r, anterior))), nova]);
}

/** Tira a regra de mesmo padrão e direção; sem ela no plano, o MESMO estado volta. */
export function apagarRegra(estado: EstadoOutliers, regra: RegraDeClassificacao): EstadoOutliers {
  const regras = regrasDo(estado).filter(r => !mesma(r, regra));
  return regras.length === regrasDo(estado).length ? estado : comRegras(estado, regras);
}

/** `texto`: o do banco, gravado na referência; o dono pode ter trocado a descrição do lançamento. */
interface Lancamento { id: string; categoria?: string; budget?: string; sozinho?: true; texto: string; direcao: Direcao; mes: number }

/**
 * O lançamento que a referência criada pelo banco aponta (a ignorada não tem nenhum). A avulsa
 * negativa é o crédito no cartão; a linha tem o tipo dela.
 */
function lancamentos(e: EstadoOutliers): (ref: ReferenciaExtrato) => Lancamento | undefined {
  const avulsas = new Map(avulsasDo(e).map(a => [a.id, a]));
  const linhas = new Map(e.linhas.map(l => [l.id, l]));
  return ref => {
    const v = ref.vinculos[0];
    const texto = ref.criado!.descricao ?? "";
    if (v?.tipo === "avulsa") {
      const a = avulsas.get(v.id);
      return a && { id: a.id, categoria: a.categoria, budget: a.budgetId, sozinho: a.classificadoSozinho, texto, direcao: a.valor < 0 ? "entrada" : "saida", mes: mesAlvoDaAvulsa(e, a) };
    }
    const l = v?.tipo === "linha" ? linhas.get(v.id) : undefined;
    return l && { id: l.id, categoria: l.categoria, budget: l.budget, texto, direcao: l.tipo === "Saida" ? "saida" : "entrada", mes: v!.mes! };
  };
}

/**
 * O que segue em A classificar e que uma das `novas` decidiria hoje ganha a categoria dela, pela
 * mesma conta do motor (a de padrão mais longo vence): o que já entrou e o que chega depois
 * batem, e por isso a compra à vista ganha também o budget, como `porRegra` daria. A regra antiga
 * não move nada aqui. Mês fechado não muda (DEC-O-0018).
 */
function resolverAClassificar(e: EstadoOutliers, novas: RegraDeClassificacao[]): { estado: EstadoOutliers; resolvidos: number } {
  const de = lancamentos(e);
  const categorias = categoriasDoEstado(e);
  const resolvidas = new Map<string, RegraDeClassificacao>();
  for (const ref of e.importacoesExtrato ?? []) {
    const l = ref.criado && de(ref);
    if (!l || l.categoria !== SEM_CATEGORIA || mesFechado(e, l.mes)) continue;
    const r = regraQueDecide(e, l.texto, l.direcao, categorias);
    if (r && novas.some(n => mesma(n, r))) resolvidas.set(l.id, r);
  }
  return { resolvidos: resolvidas.size, estado: { ...e,
    avulsas: avulsasDo(e).map(a => {
      const r = resolvidas.get(a.id);
      // a linha (a parcela, a entrada) e o estorno não ganham budget, e o que o dono já orçou fica como ele deixou
      return r ? { ...a, categoria: r.destino.categoria, ...(a.valor > 0 && !a.budgetId ? sugerido(e, r) : {}) } : a;
    }),
    linhas: e.linhas.map(l => (resolvidas.has(l.id) ? { ...l, categoria: resolvidas.get(l.id)!.destino.categoria } : l)) } };
}

/**
 * A CORREÇÃO VIRA REGRA (DEC-O-0019): o lançamento que o banco criou (`criado`) e que o dono
 * mudou de categoria ensina a regra pelo texto do banco, e não pela descrição que o dono deu;
 * corrigir de novo atualiza a regra. Pôr ou trocar o budget dele também ensina (F1): a regra fica
 * com o budget e a categoria que ele tem; tirar ensina o "sem budget" (DEC-O-0025). Na mesma
 * passada ela resolve os iguais de A classificar. Vínculo a lançamento à mão não tem `criado` e não
 * ensina nada. `semBudget` é a chave da referência a que o dono respondeu "Sem budget" na
 * Classificação: ensina mesmo sem budget antes, que é recusar o palpite. `concordou` é a chave em
 * que a resposta foi o próprio palpite: concordar não ensina budget (DEC-O-0025), só a categoria.
 * Nada aprendido, o MESMO `depois` volta.
 */
export function aprenderComACorrecao(antes: EstadoOutliers, depois: EstadoOutliers, agora: string,
  { semBudget, concordou }: { semBudget?: string; concordou?: string } = {}): EstadoOutliers {
  const [deAntes, deDepois] = [lancamentos(antes), lancamentos(depois)];
  let e = depois;
  const aprendidas: RegraDeClassificacao[] = [];
  for (const ref of depois.importacoesExtrato ?? []) {
    const de = ref.criado && deAntes(ref);
    const para = de && deDepois(ref);
    if (!de || !para?.categoria || para.categoria === SEM_CATEGORIA) continue;
    const { categoria } = para;
    // pôr ou trocar o budget ensina. O que o app sugeriu na edição e o dono não mexeu (a marca segue lá) não é escolha dele
    const ensina = ref.chave !== concordou;
    const budget = ensina && para.budget !== de.budget && !para.sozinho ? para.budget : undefined;
    // tirar ensina que a loja fica fora dos envelopes: a assinatura voltava para o envelope do celular a cada mês
    const fora = ensina && !para.budget && (!!de.budget || ref.chave === semBudget);
    if (categoria === de.categoria && !budget && !fora) continue;
    const padrao = normalizarDescricao(de.texto);
    const atual = regrasDo(e).find(r => r.padrao === padrao && r.direcao === de.direcao);
    // trocar só a categoria solta o budget e o "sem budget" da regra: a compra seguinte segue o histórico da categoria nova
    const ficou = atual?.destino.categoria === categoria ? atual.destino : undefined;
    const destino: RegraDeClassificacao["destino"] = budget ? { categoria, budget } : fora ? { categoria, semBudget: true } : { ...ficou, categoria };
    if (!padrao || (ficou && ficou.budget === destino.budget && ficou.semBudget === destino.semBudget)) continue;
    // sobre a regra do pente fino de MESMO padrão, a correção troca a categoria e fica com a
    // origem dela: virar aprendida faria a regra ampla casar só com a descrição inteira
    const regra: RegraDeClassificacao = { padrao, direcao: de.direcao, destino, origem: atual?.origem ?? "correcao", criadaEm: agora };
    e = gravarRegra(e, regra);
    aprendidas.push(regra);
  }
  return aprendidas.length ? resolverAClassificar(e, aprendidas).estado : depois;
}

/** A regra do arquivo ao lado da que o plano já tem com o mesmo padrão e direção. */
export interface RegraEmConflito { atual: RegraDeClassificacao; doArquivo: RegraDeClassificacao }

export interface PreviaDaImportacao {
  /** sem regra de mesmo padrão e direção no plano */
  novas: RegraDeClassificacao[];
  /** trocam a categoria de uma regra que veio do pente fino */
  trocadas: RegraEmConflito[];
  /** a correção do dono diz outra categoria e vence: ficam de fora */
  mantidas: RegraEmConflito[];
  /** quantos lançamentos de A classificar elas resolvem agora */
  resolvidos: number;
  /** o plano com elas; o MESMO quando nada entra */
  estado: EstadoOutliers;
}

/**
 * AS REGRAS DO PENTE FINO ENTRAM COM PRÉVIA (T28): a tela mostra isto e só grava ao confirmar,
 * pela mesma conta (`importarRegras`). A correção do dono vence a IA: a regra do arquivo que
 * diz outra categoria para o padrão que ele ensinou fica de fora. A igual não regrava, para não
 * trocar só a data e gerar revisão na nuvem. Na mesma passada, o que está em A classificar e a
 * regra nova decidiria ganha a categoria, como a correção faz.
 */
export function previaDaImportacao(estado: EstadoOutliers, regras: RegraDeClassificacao[]): PreviaDaImportacao {
  const novas: RegraDeClassificacao[] = [];
  const trocadas: RegraEmConflito[] = [];
  const mantidas: RegraEmConflito[] = [];
  for (const doArquivo of regras) {
    const atual = regrasDo(estado).find(r => mesma(r, doArquivo));
    if (!atual) novas.push(doArquivo);
    else if (atual.destino.categoria !== doArquivo.destino.categoria) (atual.origem === "correcao" ? mantidas : trocadas).push({ atual, doArquivo });
  }
  const entram = regras.filter(r => novas.includes(r) || trocadas.some(t => t.doArquivo === r));
  const { estado: depois, resolvidos } = entram.length
    ? resolverAClassificar(entram.reduce((e, r) => gravarRegra(e, r), estado), entram) : { estado, resolvidos: 0 };
  return { novas, trocadas, mantidas, resolvidos, estado: depois };
}

export const importarRegras = (estado: EstadoOutliers, regras: RegraDeClassificacao[]) => previaDaImportacao(estado, regras).estado;
