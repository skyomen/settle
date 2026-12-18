// Motor de cálculo do Settle: funções puras sobre o EstadoOutliers.
// Regras espelham a Planilha Financeira.xlsx: visão real (sem repasses), mesada-envelope,
// curva diária com vale do mês, exposição por terceiros.

import {
  EstadoOutliers, Familiar, Linha, Meta, NaturezaLinha, Parcelamento, Recebimento,
  REPASSES, CONTA_CORRENTE, LIMIAR_FIXA, RESERVA_BUDGET,
} from "@/types/outliers";
import { distribuirAvulsas, hojeISO, totalAvulsasCartaoNoMes } from "@/lib/avulsas";
// CICLO DE IMPORT, de olhos abertos: `outliers` já dependia de `ciclo` por dentro do
// `avulsas` (outliers -> avulsas -> ciclo -> outliers), e a aresta direta daqui não cria
// ciclo novo, só encurta o existente. Ela é segura porque tudo que atravessa a volta
// é `export function`, hoisted e chamada em tempo de execução: nenhum topo de módulo
// avalia nada do outro lado (o cache de `resumoMes` nasce aqui, o de `ciclo` não existe).
import { reservasDeBudgetsNoMes } from "@/lib/ciclo";
import {
  alvoDaMeta, deltaDoMovimento, ehPote, movimentosComCaixaNoMes, nomeDaMetaDoMovimento,
  tipoDoMovimento,
} from "@/lib/caixinhas";
// A volta outliers -> vivida -> fechamento/outliers é o mesmo ciclo consciente de sempre:
// só `export function` atravessa, em tempo de execução (a dica do fundo do mês lê a
// curva vivida no mês corrente). Nenhum topo de módulo avalia nada do outro lado.
import { curvaVivida } from "@/lib/vivida";
import { caixaTransferenciasNoMes, deltaDaTransferenciaNoCaixa, transferenciasNoMes } from "@/lib/transferencias";
// Mesma regra para a ida direta a fechamento: `chaveFatura` é `export function`, chamada
// dentro de `resumoMes`, e não toca em nada deste módulo. `faturaPrevista` seria o import
// natural ao lado dela e está fora de propósito: ela LÊ `resumoMes`, então importá-la aqui
// trocaria um ciclo inofensivo por recursão infinita.
import { chaveFatura, execucaoDoMes, fechamentoVigente } from "@/lib/fechamento";

// ---------- formatação ----------

export function fmtBRL(v: number, comSinal = false): string {
  const t = "R$ " + Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  if (v < -0.5) return "-" + t;
  if (comSinal && v > 0.5) return "+" + t;
  return t;
}

/**
 * Valor com centavos: SEMPRE com as duas casas, para a tabela-mãe de Lançamentos bater
 * no olho com a fatura do banco (o banco mostra centavos; o arredondado não confere).
 * O fmtBRL arredondado continua o certo nos heroes e chips do resto do app;
 * os limiares de sinal aqui são meio centavo, não meio real.
 */
export function fmtBRLcent(v: number, comSinal = false): string {
  const t = "R$ " + Math.abs(v).toLocaleString("pt-BR", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  if (v < -0.005) return "-" + t;
  if (comSinal && v > 0.005) return "+" + t;
  return t;
}

/** R$ 4,5k · R$ 950 · -R$ 12k: para a régua de meses e chips compactos. */
export function fmtCompact(v: number, comSinal = false): string {
  const a = Math.abs(v);
  const txt = a >= 1000
    ? (a / 1000).toLocaleString("pt-BR", { maximumFractionDigits: a >= 10000 ? 0 : 1 }) + "k"
    : String(Math.round(a));
  const t = "R$ " + txt;
  if (v < -0.5) return "-" + t;
  if (comSinal && v > 0.5) return "+" + t;
  return t;
}

const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const NOMES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function anoMes(estado: EstadoOutliers, mi: number): { ano: number; mes: number } {
  const { ano, mes } = estado.config.mesZero;
  const t = ano * 12 + (mes - 1) + mi;
  return { ano: Math.floor(t / 12), mes: (t % 12) + 1 };
}

export function mesLabel(estado: EstadoOutliers, mi: number, comAno = true): string {
  const { ano, mes } = anoMes(estado, mi);
  return NOMES[mes - 1] + (comAno ? "/" + String(ano).slice(2) : "");
}

export function mesLongo(estado: EstadoOutliers, mi: number): string {
  const { ano, mes } = anoMes(estado, mi);
  return `${NOMES_LONGOS[mes - 1]} de ${ano}`;
}

export function diasNoMes(estado: EstadoOutliers, mi: number): number {
  const { ano, mes } = anoMes(estado, mi);
  return new Date(ano, mes, 0).getDate();
}

/**
 * As três partes de uma data ISO yyyy-mm-dd, sem passar por `Date` (fuso não entra na
 * conta). É o portão de entrada da DATA DA COMPRA (spec 30/07): campo em branco,
 * meio digitado ou com mês/dia impossível devolve null, e null significa "o dono não
 * informou data", nunca uma data torta que a tela imprimiria como verdade.
 */
export function partesDaData(iso: string): { ano: number; mes: number; dia: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ano = Number(iso.slice(0, 4));
  const mes = Number(iso.slice(5, 7));
  const dia = Number(iso.slice(8, 10));
  if (mes < 1 || mes > 12 || dia < 1) return null;
  // O DIA É CONFERIDO CONTRA O MÊS, não contra 31 (achado de 09/08). O limite fixo
  // deixava passar 31/02, 31/04 e 30/02: `isoDeDataCompleta("31/02/2025")` devolvia
  // "2025-02-31", uma data que não existe, e este comentário já prometia recusar
  // "mês/dia impossível". Numa compra, o dia decide em qual FATURA ela cai, então
  // data impossível aqui vira dinheiro no mês errado lá na frente.
  //
  // `new Date(ano, mes, 0)` é o dia 0 do mês SEGUINTE, ou seja, o último do mês pedido;
  // é a mesma conta de `diasNoMes`. Fuso não entra: o que se lê é a contagem de dias,
  // nunca um instante.
  if (dia > new Date(ano, mes, 0).getDate()) return null;
  return { ano, mes, dia };
}

/** "2025-11-12" vira "12/11/2025": a data completa, como o dono lê na fatura. */
export function dataCompleta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** "12/11/2025" vira "2025-11-12", ou null se a data não fechar. */
export function isoDeDataCompleta(br: string): string | null {
  const m = br.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return partesDaData(iso) ? iso : null;
}

/** Máscara dd/mm/aaaa enquanto o dono digita só os números. */
export function mascaraDataBR(digitos: string): string {
  const d = digitos.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/**
 * O índice do horizonte em que uma data-calendário cai, contado do mesZero. Pode ser
 * NEGATIVO de propósito: a compra de set/25 num plano que abre em ago/26 vale -11, e é
 * assim que o parcelamento velho entra sem o app inventar mês nenhum (`mesLabel`
 * rotula mês negativo sem susto). Data que não é data devolve null.
 */
export function mesIndexDaData(estado: EstadoOutliers, iso: string): number | null {
  const p = partesDaData(iso);
  if (p === null) return null;
  const { mesZero } = estado.config;
  return p.ano * 12 + (p.mes - 1) - (mesZero.ano * 12 + (mesZero.mes - 1));
}

/**
 * Distância em meses entre HOJE e o mês zero do plano. Pode ser negativa (o plano
 * ainda vai começar) ou ≥ totalMeses (o plano já passou). É o eixo do tempo que a
 * engine de dicas usa para saber o que é fato e o que ainda é previsão.
 */
export function offsetMesHoje(estado: EstadoOutliers): number {
  const hoje = new Date();
  const { ano, mes } = estado.config.mesZero;
  return (hoje.getFullYear() * 12 + hoje.getMonth()) - (ano * 12 + (mes - 1));
}

/** Índice do mês atual no horizonte, ou null se fora dele. */
export function mesIndexHoje(estado: EstadoOutliers): number | null {
  const mi = offsetMesHoje(estado);
  return mi >= 0 && mi < estado.config.totalMeses ? mi : null;
}

// ---------- papéis de categoria ----------

/**
 * A categoria que exerce o PAPEL de repasse da família neste plano.
 *
 * Até 31/07 o motor casava com a string "Repasses Família" em quatro lugares, e a
 * auditoria mediu o preço disso no plano do dono: renomear a categoria pela tela
 * empurraria as saídas de repasse de `repSai` para `sai`, derrubando a sobra
 * nesse valor e zerando a família, o a receber e o P&L do grupo, tudo calado. Agora
 * quem manda é o PONTEIRO da config: a categoria pode se chamar o que o dono quiser,
 * e `renomearCategoria` (lib/categorias.ts) move as linhas e o ponteiro juntos.
 *
 * A constante `REPASSES` segue sendo o padrão de quem nunca configurou nada, e segue
 * literal em lib/migracaoV4.ts de propósito: aquilo é leitura de arquivo ANTIGO, que
 * foi gravado quando o nome era lei, e não pode obedecer a configuração de hoje.
 */
export function catRepasses(estado: EstadoOutliers): string {
  return estado.config.categoriaRepasses ?? REPASSES;
}

/** Um crédito comum no cartão reduz sua fatura; repasses continuam no modelo da família. */
export function ehEstornoEmCartao(estado: EstadoOutliers, linha: Linha): boolean {
  return linha.tipo === "Entrada" && linha.onde !== CONTA_CORRENTE
    && linha.categoria !== catRepasses(estado) && familiarDaLinha(estado, linha) === undefined;
}

// ---------- de quem é a linha ----------
//
// ONDE ISSO MORA, E POR QUÊ (spec 31/07): a identidade do familiar nasceu em
// lib/familia.ts, mas `resumoMes` passou a precisar dela (Entrada marcada com familiar
// não é renda do plano). Importar familia daqui fecharia o ciclo Settle -> familia ->
// outliers com uma aresta NOVA e apertada: `familia` chama `resumoMes` no topo do seu
// `plGrupoDoMes` e `outliers` chamaria `familiarDaLinha` dentro do `resumoMes`.
// Então o predicado MUDOU DE CASA em vez de virar import: ele é puro, só lê o estado, e
// lib/familia.ts reexporta os três nomes para nenhum lugar do app trocar de endereço.

/** Familiares cadastrados. Estado v3 (sem o campo) devolve lista vazia. */
export function familiaresDo(estado: EstadoOutliers): Familiar[] {
  return estado.familiares ?? [];
}

/** O nome vira "fam-" mais o nome em minúsculas: id estável, sem acento e sem espaço. */
export function idFamiliar(nome: string): string {
  const base = nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return "fam-" + (base || "familiar");
}

/**
 * De quem é a linha: o campo `familiar`, e só ele (vínculo explícito, 08/08).
 *
 * Já foi um casamento por NOME com a etiqueta, e o nome cobrava caro: um typo de uma
 * letra soltava a pessoa da própria conta. A migração (`fixarVinculos`) escreveu o
 * campo em toda linha cujo nome resolvia, e a etiqueta foi aposentada por inteiro.
 */
export function familiarDaLinha(estado: EstadoOutliers, l: Linha): string | undefined {
  // O parâmetro `estado` fica na assinatura de propósito: 18 chamadores, e a regra de
  // quem é da família pode voltar a precisar do cadastro sem reformar todo mundo.
  void estado;
  return l.familiar || undefined;
}

/**
 * O QUE AQUELA LINHA VALEU NAQUELE MÊS (spec 08/08).
 *
 * O plano enquanto ninguém tickou, porque o item ainda vai acontecer. O VALOR REAL a
 * partir do tique com valor, porque aí já aconteceu e o plano virou palpite vencido:
 * um item previsto e tickado por R$ 0 valeu zero, e uma entrada que caiu acima do
 * previsto valeu o que caiu.
 *
 * Regra única de propósito: `resumoMes` e a tabela de Lançamentos chamam esta mesma
 * função. Duas cópias da regra é como o app passa a mostrar dois números para o mesmo
 * fato, que é exatamente o problema que este spec veio resolver.
 *
 * Plano zerado devolve zero sem olhar tique: linha sem valor no mês não é item do mês, e
 * um tique órfão de edição posterior não pode ressuscitá-la.
 */
export function valorEfetivo(estado: EstadoOutliers, l: Linha, mi: number): number {
  const plano = l.valores[mi] ?? 0;
  if (!plano) return 0;
  return estado.execucoes?.[mi]?.ticks?.[l.id]?.valorReal ?? plano;
}

// ---------- o a-receber da família, no motor ----------
//
// DESCIDO DE lib/familia.ts NA FRENTE B (spec 08/08), pelo mesmo caminho que
// `familiarDaLinha` já tinha feito: `resumoMes` passou a computar os repasses pelo
// modelo da Família, e importar familia daqui fecharia o ciclo apertado (familia chama
// `resumoMes` no `plGrupoDoMes`). O núcleo então mora aqui e lib/familia.ts REEXPORTA
// os mesmos nomes: nenhuma tela, lib ou teste trocou de endereço.

export type OrigemAReceber = "espelho" | "direto";

export interface ItemAReceber {
  linhaId: string;
  descricao: string;
  valor: number;
  /** "Conta Corrente" ou o cartão em que o gasto foi feito */
  onde: string;
  origem: OrigemAReceber;
  /** presente quando a linha é parcelada: vira "33/48" no relatório de cobrança */
  parcela?: { atual: number; total: number };
}

export interface ContaFamiliar {
  familiar: Familiar;
  itens: ItemAReceber[];
  totalDevido: number;
}

/**
 * Entrada na categoria que exerce o PAPEL de repasse: pelo vocabulário da planilha,
 * é DEVOLUÇÃO. O papel, e não a string "Repasses Família", desde o spec de 31/07:
 * renomear a categoria não pode fazer as devoluções do dono desaparecerem do "volta".
 */
export function ehDevolucao(estado: EstadoOutliers, l: Linha): boolean {
  return l.tipo === "Entrada" && l.categoria === catRepasses(estado);
}

/**
 * O que cada familiar deve no mês `mi`: gastos espelhados (saídas marcadas com o
 * familiar, em cartão ou conta) mais os itens diretos (entradas marcadas e sem par de
 * saída). Familiar sem nenhum item no mês não aparece na lista.
 *
 * A DEVOLUÇÃO MANUAL NÃO SOMA POR CIMA DO ESPELHO (P0-3 da auditoria de 01/08). A
 * marca `espelhoDe` só existe nas devoluções que a migração v4 conheceu; a cadastrada
 * HOJE à mão nasce sem ela, e esta função contava a devolução E o espelho de novo: o
 * familiar com acerto aparecia devendo o dobro, e o Relatório de Cobrança
 * discordava da tela Família (`linhasQueVoltamNoMes` já excluía a manual). A regra
 * agora é a mesma que o `espelhoDe` encoda para o legado: devolução do familiar que
 * TEM espelho no mês é a soma das compras dele contada de novo (a linha de acerto
 * agregado é, ao pé da letra, os espelhos dele), então o espelho a absorve; sem
 * espelho nenhum no mês, ela é a única notícia do que volta e entra. O critério é o
 * papel da categoria (`ehDevolucao`): Entrada de Repasses é acerto por definição do
 * vocabulário da planilha; ganho REAL do familiar (uma venda a ele) mora em outra
 * categoria e continua somando como item direto, mesmo num mês com espelho.
 */
export function aReceberDoMes(estado: EstadoOutliers, mi: number): ContaFamiliar[] {
  interface Balde { itens: ItemAReceber[]; devolucoes: ItemAReceber[]; temEspelho: boolean }
  const porId = new Map<string, Balde>();
  const balde = (fid: string): Balde => {
    let b = porId.get(fid);
    if (!b) { b = { itens: [], devolucoes: [], temEspelho: false }; porId.set(fid, b); }
    return b;
  };
  for (const l of estado.linhas) {
    const fid = familiarDaLinha(estado, l);
    if (!fid) continue;
    const v = l.valores[mi] ?? 0;
    if (!v) continue;
    const p = naturezaDaLinha(l) === "parcelado" ? parcelaNoMes(l, mi) : undefined;
    const base: ItemAReceber = {
      linhaId: l.id, descricao: l.descricao, valor: v, onde: l.onde,
      origem: l.tipo === "Saida" ? "espelho" : "direto",
      ...(p ? { parcela: p } : {}),
    };
    // Entrada com `espelhoDe` é a devolução planejada do próprio gasto: já contada
    // pela saída espelhada, não é item novo.
    if (l.tipo === "Entrada" && l.espelhoDe) continue;
    const b = balde(fid);
    // devolução manual espera a varredura terminar: só o balde inteiro sabe se há espelho
    if (l.tipo === "Entrada" && ehDevolucao(estado, l)) { b.devolucoes.push(base); continue; }
    if (l.tipo === "Saida") b.temEspelho = true;
    b.itens.push(base);
  }
  const monta = (familiar: Familiar, b: Balde): ContaFamiliar => {
    const itens = b.temEspelho ? b.itens : [...b.itens, ...b.devolucoes];
    return { familiar, itens, totalDevido: itens.reduce((s, i) => s + i.valor, 0) };
  };
  const cadastrados = familiaresDo(estado);
  const out: ContaFamiliar[] = [];
  for (const f of cadastrados) {
    const b = porId.get(f.id);
    if (!b) continue;
    porId.delete(f.id);
    out.push(monta(f, b));
  }
  // linha apontando para um familiar que saiu do cadastro não some sem rastro
  for (const [id, b] of porId) out.push(monta({ id, nome: id }, b));
  return out;
}

/**
 * Os Pix registrados no mês, por familiar. `execucoes` só existe a partir da v3:
 * estado legado passa por aqui sem estourar.
 *
 * PÚBLICA PORQUE TRÊS LEITURAS PERCORREM A MESMA LISTA: o `totalRecebidoNoMes` (o que
 * o fechamento joga no caixa), a `repartirMes` (lib/contas.ts, manda cada Pix à conta
 * declarada) e, desde a frente B, o próprio `resumoMes`. Duas varreduras diferentes
 * sobre o mesmo dado é como a invariante da soma fura: uma delas ganharia um filtro
 * que a outra não tem, e a diferença apareceria sem nada para explicá-la.
 */
export function recebimentosDoMes(estado: EstadoOutliers, mi: number): Record<string, Recebimento[]> {
  return estado.execucoes?.[mi]?.recebimentos ?? {};
}

/**
 * A devolução ÓRFÃ: Entrada de Repasses sem familiar e sem `espelhoDe`. A migração não
 * soube de quem ela era, então ela só conta num mês SEM espelho nenhum, quando é a
 * única notícia do que volta (P0-3, 01/08). O predicado ganhou nome próprio em 09/08
 * porque a regra passou a ter TRÊS leitores: `repassesQueVoltamNoMes` decide se ela
 * conta, e as duas curvas decidem se ela DESENHA. Até então só o motor a aplicava e as
 * curvas desenhavam a órfã sempre; no plano real isso passava despercebido porque o
 * acerto agregado vale exatamente o espelho do familiar que o absorve, e um erro tapava o
 * outro. Coincidência de valores não é invariante: agora a regra é uma só.
 */
export function ehDevolucaoOrfa(estado: EstadoOutliers, l: Linha): boolean {
  return ehDevolucao(estado, l) && !l.espelhoDe && familiarDaLinha(estado, l) === undefined;
}

/** O devido e o recebido de um familiar no mês, lado a lado: a régua do que ainda falta. */
export interface ContaComRecebido {
  familiarId: string;
  devido: number;
  recebido: number;
  temEspelho: boolean;
}

/**
 * As contas da família com o recebido do mês junto (spec 09/08). É a MESMA leitura de
 * `aReceberDoMes` + `recebimentosDoMes` que o `repassesQueVoltamNoMes` consome, exposta
 * porque as curvas precisam da decomposição POR FAMILIAR: o esperado que não tem linha
 * nem dia sobe no degrau do fim do traçado, e o quanto é "esperado" tem que sair da
 * conta do motor. Uma função só para motor e desenho é o que impede a conta paralela
 * que os faria divergir de novo.
 */
export function contasComRecebidoNoMes(estado: EstadoOutliers, mi: number): ContaComRecebido[] {
  const rec = recebimentosDoMes(estado, mi);
  return aReceberDoMes(estado, mi).map(c => ({
    familiarId: c.familiar.id,
    devido: c.totalDevido,
    recebido: (rec[c.familiar.id] ?? []).reduce((s, r) => s + r.valor, 0),
    temEspelho: c.itens.some(i => i.origem === "espelho"),
  }));
}

/**
 * O "VOLTA" DA FAMÍLIA COM O REALIZADO MANDANDO POR FAMILIAR (frente B, spec 08/08).
 * É o `repEntra` do `resumoMes` e o `volta` do `plGrupoDoMes`: UMA conta só.
 *
 * O BUG REAL, medido em 08/08 no arquivo do dono: a tabela do Fluxo mostrava
 * "Repasses família (caixa)" em -1.003,26 em agosto enquanto a aba Família dizia
 * +277,50 no MESMO mês; setembro dava -2.011,38 contra +270,00. Causa: `repEntra`
 * somava as entradas cadastradas com familiar e os Pix reais, mas NUNCA os espelhos a
 * receber; mês futuro sem Pix ficava com repEntra perto de zero e repSai cheio, e o
 * esperado da família sumia da projeção, que foi exatamente a suspeita do dono.
 *
 * A regra, POR FAMILIAR (frente B, refinada em 09/08): o RECEBIDO conta nas datas
 * reais e o que AINDA FALTA (devido menos recebido, clampado no zero) continua
 * esperado. Na frente B o primeiro Pix fazia o mês valer só o recebido, e o resto em
 * aberto evaporava da projeção; a correção da curva expôs a incoerência, porque a
 * curva desenha exatamente esse resto (hoje no degrau do fim) e o fim dela tem que
 * bater com a escada. O
 * familiar que pagou metade segue "parcial" na aba Família com saldo em aberto, então
 * o aberto segue esperado até quitar ou o mês fechar. Quitado ou pago a mais, vale o
 * recebido, como sempre. O ganho direto não soma por cima do recebido: ele faz parte
 * do devido, e o clamp o cobre. Pix de quem nem devia no mês soma do mesmo jeito,
 * porque o dinheiro entrou na conta.
 *
 * A devolução órfã segue a regra da Família (`ehDevolucaoOrfa`): só conta num mês sem
 * espelho nenhum, quando ela é a única notícia do que volta. Ela entra pelo
 * `valorEfetivo` porque é tickável (o realizado dos ticks segue valendo, spec 08/08);
 * espelho e ganho direto entram pelo plano, que é a régua do devido.
 */
export function repassesQueVoltamNoMes(estado: EstadoOutliers, mi: number): number {
  const comConta = new Set<string>();
  let total = 0;
  let temEspelho = false;
  for (const conta of contasComRecebidoNoMes(estado, mi)) {
    comConta.add(conta.familiarId);
    if (conta.temEspelho) temEspelho = true;
    total += conta.recebido + Math.max(0, conta.devido - conta.recebido);
  }
  for (const [fid, lista] of Object.entries(recebimentosDoMes(estado, mi))) {
    if (comConta.has(fid)) continue;
    for (const r of lista) total += r.valor;
  }
  if (!temEspelho) {
    for (const l of estado.linhas) {
      if (ehDevolucaoOrfa(estado, l)) total += valorEfetivo(estado, l, mi);
    }
  }
  return total;
}

// ---------- resumo mensal (visão real) ----------

export interface ResumoMes {
  ent: number; sai: number; sobra: number;
  repEntra: number; repSai: number;
  porCategoria: Record<string, number>;
  porCartao: Record<string, number>;
  /**
   * Quanto o pagamento das faturas do mês diferiu do previsto delas (negativo quando
   * pagou menos). Já está DENTRO de `sai`, e existe como campo separado porque
   * `porCategoria` NÃO o contém, por um motivo de significado:
   *
   * fatura paga pela metade não reduz gasto, ADIA pagamento. As compras aconteceram e
   * continuam pesando em "em que o dinheiro foi"; o que mudou foi quanto saiu da conta.
   * Então a invariante da composição por categoria é
   *
   *     Σ porCategoria === sai - ajusteFatura
   *
   * e não `=== sai`. Linha de conta corrente é o oposto: item tickado por R$ 0 é
   * gasto que não existiu, então ele encolhe `sai` E `porCategoria` juntos.
   */
  ajusteFatura: number;
}

const cacheResumo = new WeakMap<EstadoOutliers, { dia: string; meses: Map<number, ResumoMes> }>();

export function resumoMes(estado: EstadoOutliers, mi: number): ResumoMes {
  const dia = hojeISO();
  let cache = cacheResumo.get(estado);
  if (!cache || cache.dia !== dia) {
    cache = { dia, meses: new Map() };
    cacheResumo.set(estado, cache);
  }
  const porEstado = cache.meses;
  const memo = porEstado.get(mi);
  if (memo) return memo;

  const r: ResumoMes = { ent: 0, sai: 0, sobra: 0, repEntra: 0, repSai: 0,
    // Rótulos humanos podem coincidir com nomes de Object.prototype.
    porCategoria: Object.create(null), porCartao: Object.create(null), ajusteFatura: 0 };
  // o papel lido UMA vez: dentro do laço seria a mesma resposta 136 vezes por mês
  const catRep = catRepasses(estado);
  /**
   * O REALIZADO MANDA NO MÊS (spec 08/08). Até aqui este resumo era plano puro: tickar
   * um item como pago por R$ 0 não mexia em `sai`, em `sobra` nem no saldo
   * acumulado, e o erro andava até o fim do horizonte porque `saldoAte` soma estas
   * sobras. O motor já obedecia o valor real em `consumoBudget`, em
   * `consumoBudgetCicloRealizado` e em `realizadoDoItem`: este resumo era o único que
   * ignorava.
   *
   * A correção é de TAMANHO, nunca de rota: o valor real entra no MESMO balde em que o
   * valor do plano cairia (`ent`, `sai`, `repEntra` ou `repSai`), decidido pelas mesmas
   * regras de sempre. Vale para os dois lados do caixa, e o outro lado não é detalhe:
   * o salário do dono é em dólar, então "recebi mais" e "não paguei" têm que empurrar a
   * sobra com a mesma força.
   *
   * Sem `valorReal` no estado, `v === plano` em toda linha e este resumo devolve exatamente
   * o que devolvia antes. É a rede que protege os 18 arquivos que leem daqui.
   */
  const ticks = estado.execucoes?.[mi]?.ticks ?? {};
  for (const l of estado.linhas) {
    const plano = l.valores[mi] ?? 0;
    // plano zerado não é item do mês: não é tickável, e um tique órfão de edição
    // posterior não pode ressuscitar a linha
    if (!plano) continue;
    const v = valorEfetivo(estado, l, mi);
    const rep = l.categoria === catRep;
    // O QUE A FAMÍLIA DEVE NÃO É RENDA DO PLANO ATÉ CHEGAR (spec 31/07): Entrada de
    // familiar ou de Repasses sai das entradas reais. E desde a FRENTE B (08/08) ela
    // também NÃO soma aqui linha a linha: quem responde pelo lado que volta é
    // `repassesQueVoltamNoMes`, depois do laço, com o modelo inteiro da Família
    // (espelhos, ganhos diretos, Pix substituindo o esperado do familiar). Era esta a
    // metade que faltava: as cadastradas e os Pix entravam, os espelhos a receber
    // nunca, e a tabela do Fluxo mostrava -1.003,26 em agosto contra +277,50 da aba
    // Família no mesmo mês. Só a ENTRADA corre por fora: a saída que o plano adianta
    // continua saída (`repSai`), porque o dinheiro sai da conta do mesmo jeito.
    const fam = l.tipo === "Entrada" ? familiarDaLinha(estado, l) : undefined;
    /**
     * ESTORNO EM CARTÃO É DESPESA NEGATIVA, NÃO RECEITA (decisão dele, 13/08, à pergunta
     * "despesa e estorno na mesma fatura se anulam?"). Uma Entrada lançada num cartão só
     * pode ser uma coisa: dinheiro voltando de uma compra que não valeu. Ela caía em
     * `r.ent` e inflava a renda do mês com algo que nunca foi renda, exatamente o erro
     * que o comentário de `categoriasPadrao.ts` já apontava ao escolher Finanças, e não
     * Renda, para «Estornos e descontos». O motor discordava da própria taxonomia.
     *
     * A linha de familiar e a de Repasses continuam correndo por fora, antes daqui: um
     * repasse não vira estorno por estar num cartão.
     */
    const estornoEmCartao = ehEstornoEmCartao(estado, l);
    if (l.tipo === "Entrada" && (rep || fam !== undefined)) {
      // nada a somar: a linha pertence ao modelo do a-receber, fora do laço
    } else if (rep) {
      r.repSai += v;
    } else if (estornoEmCartao) {
      // abate a saída e a própria categoria: a rosca do mês continua fechando com `sai`
      r.sai -= v;
      r.porCategoria[l.categoria] = (r.porCategoria[l.categoria] ?? 0) - v;
    } else if (l.tipo === "Entrada") {
      // NADA DE ENTRADA POR PESSOA (spec 31/07, item 1): a quebra por `dono` era
      // calculada e jogada fora, sem um único leitor no app inteiro, e mantinha o
      // motor amarrado aos nomes do casal. Renda é do plano, e quem responde
      // "de quem é" são o budget e o familiar. O campo `dono` segue GRAVADO na
      // linha: o rastro não se perde, só deixa de virar conta.
      r.ent += v;
    } else {
      r.sai += v;
      r.porCategoria[l.categoria] = (r.porCategoria[l.categoria] ?? 0) + v;
    }
    // PELO PLANO, sempre: `porCartao` é o que o cartão vai cobrar, e é a base de
    // `faturaPrevista`. Corrigi-lo pelo tique mudaria o previsto da fatura por causa do
    // pagamento dela, que é a cobra mordendo o rabo. Hoje isto é só documentação, porque
    // compra em cartão não é tickável (o checklist só ticka conta corrente e a fatura
    // consolidada), mas escrever `plano` deixa a intenção travada se isso mudar.
    if (l.tipo === "Saida" && l.onde !== CONTA_CORRENTE)
      r.porCartao[l.onde] = (r.porCartao[l.onde] ?? 0) + plano;
    // e o estorno DESCE a mesma conta: é ele que faz a fatura sair líquida na
    // `faturaPrevista`, no item de checklist e no wizard, todos leitores deste número
    if (estornoEmCartao) r.porCartao[l.onde] = (r.porCartao[l.onde] ?? 0) - plano;
  }
  // Avulsa pesa inteira no mês de caixa do próprio canal. O envelope a desconta
  // na janela de consumo, independentemente do canal; a reserva dessa janela só
  // permanece enquanto ela está aberta. Assim, caixa atual pode reduzir reserva
  // futura sem reabrir envelope encerrado. Estorno libera dinheiro sem repor verba.
  // Categoria vem do registro; ausência conserva a chave vazia (Sem categoria).
  for (const d of distribuirAvulsas(estado)) {
    if (d.mesAlvo !== mi || !d.avulsa.valor) continue;
    r.sai += d.avulsa.valor;
    const categoria = d.avulsa.categoria ?? "";
    r.porCategoria[categoria] = (r.porCategoria[categoria] ?? 0) + d.avulsa.valor;
  }
  // Ajuste de lançamento nasce realizado. Justificativa só explica conciliação,
  // sem entrada/saída e sem consumo de envelope.
  for (const a of execucaoDoMes(estado, mi).ajustes) {
    if (a.tipo !== "lancamento") continue;
    if (a.valor > 0) r.ent += a.valor;
    else if (a.valor < 0) {
      r.sai -= a.valor;
      const categoria = a.categoria ?? "";
      r.porCategoria[categoria] = (r.porCategoria[categoria] ?? 0) - a.valor;
    }
  }
  // RESERVA DE BUDGET (spec 30/07, item 3): budget não é linha e nunca mais vai ser,
  // mas o dinheiro do envelope também não pode aparecer como sobra. Cada budget entra
  // como SAÍDA SINTÉTICA de teto menos o que o plano já marcou no ciclo: o envelope do
  // mercado segura o teto inteiro mesmo sem lançamento repetido, e o futuro para de
  // mentir para cima. Nada disso vira linha: não tem id, não entra na tabela-mãe, não
  // é tickável, e a curva diária segue desenhando só o plano.
  for (const { budget, valor } of reservasDeBudgetsNoMes(estado, mi)) {
    r.sai += valor;
    const cat = `${RESERVA_BUDGET}: ${budget.nome}`;
    r.porCategoria[cat] = (r.porCategoria[cat] ?? 0) + valor;
  }
  /**
   * FATURA PAGA A MENOS OU A MAIS (spec 08/08). A fatura não é linha: ela é o consolidado
   * do cartão e o tique dela mora na chave `fatura:<nome>`, então a correção não cabe no
   * laço das linhas e entra aqui, uma vez por cartão.
   *
   * ELA CAI NO MÊS DO PAGAMENTO, não no das compras. As compras já foram contadas quando
   * foram lançadas; o que anda é só a diferença, e ela anda para onde o dinheiro de fato
   * saiu da conta.
   *
   * E ELA NÃO ENCOSTA EM `porCategoria`, de propósito: pagar meia fatura não desfaz
   * compra nenhuma, adia pagamento. O gasto continua pesando em "em que o dinheiro foi",
   * e quem encolhe é só o caixa. Por isso o campo `ajusteFatura` existe, e por isso a
   * invariante da composição é `Σ porCategoria === sai - ajusteFatura`.
   *
   * O previsto é remontado aqui em vez de chamar `faturaPrevista`, e não é preguiça:
   * `faturaPrevista` lê `resumoMes(...).porCartao`, então chamá-la daqui seria recursão
   * infinita. As duas contas são a MESMA soma, e o teste "o previsto local da fatura bate
   * com faturaPrevista" existe só para elas nunca saírem de sincronia.
   */
  for (const c of estado.cartoes) {
    const real = ticks[chaveFatura(c.nome)]?.valorReal;
    if (real === undefined) continue;
    const previsto = (r.porCartao[c.nome] ?? 0) + totalAvulsasCartaoNoMes(estado, mi, c.nome);
    // Pagamento explícito continua sendo fato mesmo se uma correção posterior zerou ou
    // removeu todas as compras da fatura. Ignorá-lo aqui faria dinheiro já pago reaparecer.
    r.ajusteFatura += real - previsto;
  }
  r.sai += r.ajusteFatura;
  // O REPASSE QUE VOLTA É O DA ABA FAMÍLIA (frente B, 08/08): recebido quando houve
  // Pix do familiar, esperado (espelhos e ganhos) quando não houve. Uma fonte só para
  // a tabela do Fluxo e para o `plGrupoDoMes`, que é o que impede as duas lentes de
  // divergirem de novo.
  r.repEntra = repassesQueVoltamNoMes(estado, mi);
  /**
   * A SOBRA É A DA PLANILHA (spec 08/08, "um número só"): repasse entra no saldo, porque
   * o dinheiro sai e volta DA CONTA de verdade. Até aqui `sobra = ent - sai` e os
   * repasses ficavam numa linha decorativa do detalhamento, fora do acumulado: os 2.420
   * que saem para a família não desciam o saldo, e os 2.690 que voltam não subiam. A
   * separação `repEntra`/`repSai` continua existindo para a NARRATIVA (entradas reais
   * versus repasses); o CAIXA soma tudo.
   */
  r.sobra = r.ent - r.sai + r.repEntra - r.repSai;
  porEstado.set(mi, r);
  return r;
}

const cacheEscada = new WeakMap<EstadoOutliers, { dia: string; saldos: number[] }>();

/**
 * A ESCADA ÚNICA DE SALDOS (spec 08/08, "um número só"): o saldo ao fim de cada mês do
 * horizonte, num array só, e TODO leitor de saldo lê daqui. Duas escadas paralelas (o
 * motor somando sobras e a página do Fluxo somando por conta própria) foi como o app
 * chegou a mostrar 7.260 e 8.293 para o mesmo fim de mês.
 *
 * Degrau a degrau:
 * - mês com fechamento VIGENTE vale o `saldoFinal` gravado, que é o número que o dono
 *   validou no wizard (informado, ou o esperado que ele confirmou). É a reancoragem que
 *   faltava: fechar agosto em 6.000 agora move setembro em diante, e a sobra de envelope
 *   que o fechamento devolveu (`reservasDeBudgetsNoMes` zera em mês fechado) chega ao
 *   saldo inicial do mês seguinte por este degrau.
 * - mês aberto anda pela `sobra` (que já inclui repasses e desconta reservas) MAIS o
 *   líquido das caixinhas com efeito de caixa: aporte saiu da conta, resgate voltou. A
 *   curva sempre desenhou esses movimentos; o acumulado os ignorava, e era mais um tijolo
 *   da diferença. Eles ficam fora de `sobra` de propósito: transferência não é sobra.
 */
export function escadaDeSaldos(estado: EstadoOutliers): number[] {
  const dia = hojeISO();
  const memo = cacheEscada.get(estado);
  if (memo?.dia === dia) return memo.saldos;
  const out: number[] = [];
  let s = estado.config.saldoInicial;
  for (let m = 0; m < estado.config.totalMeses; m++) {
    const f = estado.execucoes?.[m] ? fechamentoVigente(estado.execucoes[m]) : null;
    if (f) {
      s = f.saldoFinal;
    } else {
      s += resumoMes(estado, m).sobra;
      for (const mov of movimentosComCaixaNoMes(estado, m)) {
        s += tipoDoMovimento(mov) === "resgate" ? mov.valor : -mov.valor;
      }
      s += caixaTransferenciasNoMes(estado, m, true);
    }
    out.push(s);
  }
  cacheEscada.set(estado, { dia, saldos: out });
  return out;
}

export function saldoAte(estado: EstadoOutliers, mi: number): number {
  const escada = escadaDeSaldos(estado);
  if (escada.length === 0) return estado.config.saldoInicial;
  return escada[Math.min(mi, escada.length - 1)];
}

export function mediaSobra12(estado: EstadoOutliers, mi: number): number {
  const fim = Math.min(mi + 12, estado.config.totalMeses);
  let s = 0, n = 0;
  for (let i = mi; i < fim; i++) { s += resumoMes(estado, i).sobra; n++; }
  return n ? s / n : 0;
}

// ---------- curva diária / vale do mês ----------

export interface EventoDia { dia: number; label: string; valor: number }
export interface CurvaDiaria {
  pontos: number[];          // saldo ao fim de cada dia (índice 0 = início do mês)
  vale: number; diaVale: number;
  eventos: EventoDia[];
  /**
   * O total de saídas sem dia do mês: linha solta, fatura de cartão sem vencimento,
   * reserva de budget e avulsa de caixa/canal sem cadastro. Cartão conhecido pesa
   * no vencimento da fatura. O campo chamava-se `difuso` quando esse
   * dinheiro pingava `valor/nd` por dia na curva; desde a terceira rodada de 09/08
   * ("pra despesa sem data precisamos definir isso no app, não podemos deixar isso em
   * aberto, e nada de gotejo") ele pesa num degrau único no dia 1, e manter o nome
   * antigo seria descrever um desenho que não existe mais.
   */
  semDia: number;
  nd: number;
  /**
   * O esperado da família sem linha nem dia, entrando num DEGRAU único no último dia
   * do mês (spec 09/08, segunda rodada). A primeira rodada diluía este valor pelos
   * dias, e o dono pegou o efeito na tela em 09/08: o realizado batia com o banco ao
   * centavo (9.404,64) e dali em diante a curva subia ~18,25 POR DIA sem nada
   * acontecer (9.711 no dia 11, depois 9.729, 9.747, 9.765, 9.784). A régua dele: "a
   * curva deveria permanecer o mesmo valor até que ocorra a despesa efetivamente".
   * Campo separado de `semDia` de propósito: a tela conta o `semDia` como "gastos sem
   * dia", e misturar uma entrada esperada ali faria o rótulo mentir.
   */
  degrauDoEspelho: number;
}

/**
 * Familiares com pelo menos um Pix registrado no mês. A partir do primeiro recebimento
 * o mês daquela pessoa passa a valer pelo REAL: a curva troca a entrada prevista
 * (espelho ou item direto) pelo que de fato caiu, no dia em que caiu. Sem recebimento
 * nenhum a curva é exatamente a de antes, e é por isso que a migração v4 não move um
 * centavo do plano. Lê o `recebimentosDoMes` público, que desde a frente B mora na
 * seção do a-receber: era a única duplicata dele no app.
 */
function familiaresComRecebimento(estado: EstadoOutliers, mi: number): Set<string> {
  const s = new Set<string>();
  for (const [fid, lista] of Object.entries(recebimentosDoMes(estado, mi))) {
    if (lista.length) s.add(fid);
  }
  return s;
}

/** Dia do mês de um ISO yyyy-mm-dd, sem passar por Date (fuso não entra na conta). */
export function diaDaData(iso: string): number {
  const d = Number(iso.slice(8, 10));
  return Number.isFinite(d) && d >= 1 ? d : 1;
}

/** "2026-07-28" vira "28/07": a data no formato do extrato do banco, para conciliar linha a linha. */
export function dataCurta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Dia + mês (1..12) no mesmo formato do extrato: diaMes(5, 8) vira "05/08". */
export function diaMes(dia: number, mes: number): string {
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

export function curvaDiaria(estado: EstadoOutliers, mi: number): CurvaDiaria {
  const nd = diasNoMes(estado, mi);
  // Mês aberto projeta os valores registrados, incluindo substituições reais.
  // O regime histórico do mês selado permanece separado da âncora informada.
  const aberta = fechamentoVigente(execucaoDoMes(estado, mi)) === null;
  const eventos: EventoDia[] = [];
  const porDia: Record<number, number> = {};
  let semDia = 0;
  const fat: Record<string, number> = Object.create(null);
  const recebidos = familiaresComRecebimento(estado, mi);
  const contas = contasComRecebidoNoMes(estado, mi);
  const temEspelhoNoMes = contas.some(c => c.temEspelho);
  // o que a curva DESENHOU de cada familiar (Entrada com linha própria): é a parte do
  // devido que já tem endereço no traçado e por isso não pode diluir de novo
  const desenhadoPorFamiliar = new Map<string, number>();

  for (const l of estado.linhas) {
    const v = aberta ? valorEfetivo(estado, l, mi) : l.valores[mi] ?? 0;
    if (!v) continue;
    // pelo `familiarDaLinha` desde 08/08, o MESMO predicado do resto do motor: este
    // lugar resolvia o familiar por conta própria e, na divergência, uma entrada de
    // familiar já recebido desenhava em dobro na curva
    const famDaLinha = l.tipo === "Entrada" ? familiarDaLinha(estado, l) : undefined;
    if (famDaLinha !== undefined && recebidos.has(famDaLinha)) continue;
    // A ÓRFÃ ABSORVIDA NÃO DESENHA (spec 09/08), pela mesma regra que a tira do motor:
    // num mês com espelho, `repassesQueVoltamNoMes` conta o espelho e ignora a órfã, e
    // agora o espelho entra na curva (o degrau do fim); desenhar a órfã por cima
    // contaria o mesmo acerto duas vezes. No plano real os dois erros se cancelavam ao
    // centavo (o acerto agregado vale o espelho do familiar) e o furo ficava invisível.
    if (l.tipo === "Entrada" && temEspelhoNoMes && ehDevolucaoOrfa(estado, l)) continue;
    // Devolução órfã aceita pelo modelo é entrada de caixa, mesmo quando um
    // registro legado conserva o cartão como canal. Nunca abate sua fatura.
    const devolucaoOrfaEmCartao = aberta && ehDevolucaoOrfa(estado, l);
    if (l.onde !== CONTA_CORRENTE && !devolucaoOrfaEmCartao) {
      // O ESTORNO ABATE A FATURA (13/08). Antes esta linha dizia "estorno em cartão é
      // raro; ignora na curva" e jogava a Entrada fora: a curva desenhava a fatura CHEIA
      // no vencimento, enquanto o card ao lado já mostrava o líquido, e os dois números
      // discordavam sem ninguém contar por quê. Raro não é motivo para estar errado.
      if (!aberta || l.tipo === "Saida" || ehEstornoEmCartao(estado, l)) {
        fat[l.onde] = (fat[l.onde] ?? 0) + (l.tipo === "Saida" ? v : -v);
      }
      continue;
    }
    if (famDaLinha !== undefined) {
      desenhadoPorFamiliar.set(famDaLinha, (desenhadoPorFamiliar.get(famDaLinha) ?? 0) + v);
    }
    const delta = l.tipo === "Entrada" ? v : -v;
    if (l.dia && l.dia >= 1) {
      const d = Math.min(l.dia, nd);
      porDia[d] = (porDia[d] ?? 0) + delta;
      eventos.push({ dia: d, label: l.descricao, valor: delta });
    } else if (l.tipo === "Saida") {
      semDia += v;
    } else {
      const d = Math.min(28, nd); // entrada sem dia: fim do mês (conservador)
      porDia[d] = (porDia[d] ?? 0) + v;
      eventos.push({ dia: d, label: l.descricao + " (sem dia)", valor: v });
    }
  }
  const avulsas = distribuirAvulsas(estado);
  if (aberta) {
    for (const d of avulsas) {
      if (d.mesAlvo !== mi || !d.avulsa.valor) continue;
      const cartao = estado.cartoes.find(c => c.nome === d.avulsa.onde);
      if (cartao) fat[cartao.nome] = (fat[cartao.nome] ?? 0) + d.avulsa.valor;
      else semDia += d.avulsa.valor;
    }
    for (const a of execucaoDoMes(estado, mi).ajustes) {
      if (a.tipo !== "lancamento") continue;
      // Ajuste sem dia é fato do mês, não uma data bancária inferida.
      porDia[1] = (porDia[1] ?? 0) + a.valor;
    }
  }
  for (const c of estado.cartoes) {
    const real = aberta ? execucaoDoMes(estado, mi).ticks[chaveFatura(c.nome)]?.valorReal : undefined;
    const total = real ?? fat[c.nome];
    if (!total) continue;
    if (c.vence) {
      const d = Math.min(c.vence, nd);
      porDia[d] = (porDia[d] ?? 0) - total;
      eventos.push({ dia: d, label: `Fatura ${c.nome}`, valor: -total });
    } else semDia += total;
  }
  if (aberta) for (const [nome, total] of Object.entries(fat)) {
    // Canal antigo sem cadastro tem valor conhecido, mas nenhum vencimento inferível.
    if (!estado.cartoes.some(c => c.nome === nome)) semDia += total;
  }
  // O ENVELOPE E AS AVULSAS NA CURVA (spec 08/08, "um número só"; frente C). A reserva
  // de budget e as avulsas do mês-alvo sempre desceram o saldo acumulado e nunca
  // desceram a curva: era metade da diferença entre o card e o "terminando o mês como
  // planejado". Entram no peso sem dia (a frente C as diluía; desde a terceira rodada
  // de 09/08 o peso desce num degrau no dia 1, "nada de gotejo"), e o fim da curva
  // bate com a escada por construção: por isso a avulsa entra INTEIRA aqui desde a
  // frente C, em par com o `resumoMes` de cima (a reserva já veio líquida do que o mês
  // marcou). Mês fechado não reserva (`reservasDeBudgetsNoMes` devolve vazio), então a
  // curva dele também não pesa reserva nenhuma.
  for (const { valor } of reservasDeBudgetsNoMes(estado, mi)) semDia += valor;
  if (!aberta) for (const d of avulsas) {
    if (d.mesAlvo === mi && d.avulsa.valor) semDia += d.avulsa.valor;
  }
  for (const [fid, lista] of Object.entries(recebimentosDoMes(estado, mi))) {
    const nome = estado.familiares?.find(f => f.id === fid)?.nome ?? fid;
    for (const r of lista) {
      const d = Math.min(diaDaData(r.data), nd);
      porDia[d] = (porDia[d] ?? 0) + r.valor;
      eventos.push({ dia: d, label: `Recebido de ${nome}`, valor: r.valor });
    }
  }
  // A projeção inclui transferências agendadas na data escolhida. As duas pontas
  // correntes se anulam; só cruzar a fronteira do investimento muda a curva.
  for (const transferencia of transferenciasNoMes(estado, mi, "9999-12-31")) {
    const delta = deltaDaTransferenciaNoCaixa(estado, transferencia);
    if (!delta) continue;
    const veioDe = mesIndexDaData(estado, transferencia.data);
    const dia = veioDe !== null && veioDe < mi ? 1 : Math.min(diaDaData(transferencia.data), nd);
    porDia[dia] = (porDia[dia] ?? 0) + delta;
    eventos.push({ dia, label: transferencia.descricao || "Transferência entre contas", valor: delta });
  }
  // CAIXINHAS 2.0: movimento com efeito de caixa entra na curva no dia real, como
  // os recebimentos: aporte desce a linha (saída espontânea), resgate sobe. Registro
  // legado não tem a flag e não muda o desenho de nenhum mês passado. Movimento que
  // ROLOU de um mês selado (mês de caixa, 24/08) não tem dia neste mês: pesa no dia 1.
  for (const m of movimentosComCaixaNoMes(estado, mi)) {
    const resgate = tipoDoMovimento(m) === "resgate";
    const delta = resgate ? m.valor : -m.valor;
    const veioDe = mesIndexDaData(estado, m.data);
    const d = veioDe !== null && veioDe < mi ? 1 : Math.min(diaDaData(m.data), nd);
    porDia[d] = (porDia[d] ?? 0) + delta;
    // o rótulo resolve o nome pelo cadastro: movimento novo grava o ID da meta (P0-2)
    eventos.push({ dia: d, label: `${resgate ? "Resgate" : "Aporte"} ${nomeDaMetaDoMovimento(estado, m)}`, valor: delta });
  }

  // O ESPERADO DA FAMÍLIA SEM DESENHO ENTRA NUM DEGRAU NO ÚLTIMO DIA (spec 09/08,
  // segunda rodada). A primeira rodada o diluía pelos dias, e virou o bug seguinte na
  // tela do dono, em 09/08: o realizado batia com o banco ao centavo (9.404,64) e dali
  // em diante a curva subia ~18,25 POR DIA sem nada acontecer (9.711 no dia 11, depois
  // 9.729, 9.747, 9.765, 9.784) porque o espelho pingava gota a gota. A régua dele: "a
  // curva deveria permanecer o mesmo valor até que ocorra a despesa efetivamente". O
  // espelho não tem data própria, e o último dia é quando a conta do mês se liquida:
  // qualquer outro dia seria invenção. A CONTA continua a do motor, POR FAMILIAR:
  // devido menos recebido menos o que a curva JÁ desenhou daquela pessoa (o ganho direto
  // com dia, a devolução `espelhoDe` do legado), clampado no zero, porque desenhar o
  // que tem endereço de novo contaria em dobro. Pix real segue na data real. O gasto
  // sem dia era a régua que faltava: na terceira rodada de 09/08 o dono a fechou
  // também ("nada de gotejo"), e ele desce num degrau no dia 1, logo abaixo.
  let degrauDoEspelho = 0;
  for (const c of contas) {
    const resto = c.devido - c.recebido - (desenhadoPorFamiliar.get(c.familiarId) ?? 0);
    if (resto > 0) degrauDoEspelho += resto;
  }
  if (degrauDoEspelho > 0) porDia[nd] = (porDia[nd] ?? 0) + degrauDoEspelho;

  // A SAÍDA SEM DIA PESA NUM DEGRAU NO DIA 1 (ordem do dono, 09/08, terceira rodada).
  // Era o último gotejo do desenho: `difuso / nd` descendo a curva um pouquinho por
  // dia, a mesma mentira que ele já tinha vetado no espelho ("essa curva deveria
  // permanecer o mesmo valor até que ocorra a despesa efetivamente"). Para a despesa
  // ele fechou a questão: "pra despesa sem data precisamos definir isso no app, não
  // podemos deixar isso em aberto, e nada de gotejo". Sem data, o dia honesto é o
  // PRIMEIRO, por prudência de caixa: o dinheiro pode sair a qualquer momento e o app
  // nunca deixa o dono achar que tem mais dinheiro no meio do mês do que talvez tenha
  // (a entrada sem dia tem a régua oposta pelo mesmo motivo: cai no dia 28, tarde).
  // Sem evento próprio, como o degrau do espelho: a tela explica o peso pelo rótulo
  // de "gastos sem dia", não por um marcador inventado. O fim do mês não se move um
  // centavo: é o mesmo total da escada, só o desenho muda de lugar.
  porDia[1] = (porDia[1] ?? 0) - semDia;
  const inicio = mi > 0 ? saldoAte(estado, mi - 1) : estado.config.saldoInicial;
  const pontos = [inicio];
  for (let d = 1; d <= nd; d++) pontos.push(pontos[d - 1] + (porDia[d] ?? 0));
  let vale = Infinity, diaVale = 1;
  for (let d = 1; d <= nd; d++) if (pontos[d] < vale) { vale = pontos[d]; diaVale = d; }
  eventos.sort((a, b) => a.dia - b.dia);
  return { pontos, vale, diaVale, eventos, semDia, nd, degrauDoEspelho };
}

// ---------- parcelas / fixas / família ----------

export interface InfoParcela {
  linha: Linha; total: number; feitos: number; fimIdx: number; tipico: number;
  /**
   * A parcela EM QUE o mês está, na leitura do dono: "Vans 3/10" no mês da 3ª parcela.
   * É o X do "X/Y" das telas e o progresso da barra; `feitos` segue sendo as já pagas.
   * Sempre coerente com o término: 9/10 em agosto termina em setembro, 10/10 é o último mês.
   */
  atual: number;
  /** nº de parcelas declarado na descrição pelo padrão "Nx" (ex.: "Compra 48x" → 48). */
  totalDeclarado?: number;
}

/**
 * A planilha já carrega a flag do parcelamento na própria descrição: "Compra 10x",
 * "Compra 48X", "Compra 21×". Havendo o padrão, é parcelamento SEMPRE,
 * mesmo com 24 meses ou mais de vida, que a heurística sozinha leria como conta fixa.
 *
 * O lookahead faz o papel do `\b` sem a armadilha do "×": `×` não é caractere de
 * palavra, então `\b` exigiria uma letra logo depois e "Geladeira 12×" (fim da string)
 * escaparia da detecção.
 */
const PADRAO_PARCELAS = /(\d+)\s*[x×](?![\p{L}\p{N}])/iu;

export function parcelasDeclaradas(descricao: string): number | undefined {
  const m = PADRAO_PARCELAS.exec(descricao);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n > 0 ? n : undefined;
}

/** Índices de mês em que a linha tem valor diferente de zero, em ordem. */
export function mesesAtivos(l: Linha): number[] {
  return Object.keys(l.valores)
    .map(Number)
    .filter(k => (l.valores[k] ?? 0) !== 0)
    .sort((a, b) => a - b);
}

// ---------- natureza da linha ----------
//
// Até a v3 o motor ADIVINHAVA: "Nx" na descrição era parcela, muitos meses era conta
// fixa. Na v2 do spec a natureza é um campo da linha e o motor OBEDECE. A heurística
// não morreu: virou `sugerirNatureza`, que preenche a migração e a UI de revisão.

/**
 * O palpite do motor para uma linha que ainda não declarou natureza, na regra do spec:
 * "Nx" na descrição vira parcelado, LIMIAR_FIXA meses ativos ou mais vira recorrente,
 * o resto é pontual.
 */
export function sugerirNatureza(l: Linha): NaturezaLinha {
  if (parcelasDeclaradas(l.descricao) !== undefined) return "parcelado";
  return mesesAtivos(l).length >= LIMIAR_FIXA ? "recorrente" : "pontual";
}

/** A natureza declarada; sem ela, a sugerida. */
export function naturezaDaLinha(l: Linha): NaturezaLinha {
  return l.natureza ?? sugerirNatureza(l);
}

/**
 * Parcelamento é NATUREZA, não palpite de formato: a declarada quando existe, senão a
 * sugerida (o "Nx" da descrição). A linha curta sem "Nx" é pontual e fica fora da
 * lista de parcelas, de propósito: agora que a natureza é explícita, quem manda é ela.
 *
 * E PARCELAMENTO É COMPRA DIVIDIDA EM DUAS OU MAIS (régua do dono: parcela só existe
 * com mais de uma). Declarada parcelada em 1x é compra à
 * vista: fica fora da lista, do comprometido e das estreias. O total é o do contrato
 * declarado; sem ele, o "Nx" da descrição; sem os dois, os meses com valor, a mesma
 * régua de `parcelaNoMes`. Recorrente nunca chega aqui: a natureza já a separou.
 */
export function ehParcelamento(l: Linha): boolean {
  if (naturezaDaLinha(l) !== "parcelado") return false;
  const total = l.parcelamento?.total ?? parcelasDeclaradas(l.descricao) ?? mesesAtivos(l).length;
  return total >= 2;
}

/** Recorrente declarada; sem declaração, a mesma regra de conta fixa da v3. */
export function ehRecorrente(l: Linha): boolean {
  return naturezaDaLinha(l) === "recorrente";
}

/**
 * Linha da família: categoria Repasses Família ou familiar definido. O dinheiro sai da
 * conta do plano de verdade (o checklist de execução mantém tudo), mas nas leituras de
 * "nossas dívidas / nossas fixas / comprometido" ela não entra: o lugar dela é a tela
 * Família e o Relatório de Cobrança.
 */
export function ehDaFamilia(estado: EstadoOutliers, l: Linha): boolean {
  return l.categoria === catRepasses(estado) || l.familiar !== undefined;
}

/**
 * Materializa o calendário de um parcelamento declarado "pela metade": a parcela de
 * referência cai em `mesReferencia` e as restantes seguem uma por mês. "48 parcelas,
 * estou na 13ª, referência ago/26" gera ago/26 (a 13ª) e as 35 seguintes. O que cai
 * fora do horizonte é descartado, e parcela de referência além do total devolve vazio.
 */
export function gerarValoresParcelado(
  p: Parcelamento, valorParcela: number, totalMeses: number,
): Record<number, number> {
  const valores: Record<number, number> = {};
  const restantes = p.total - p.parcelaReferencia;
  for (let k = 0; k <= restantes; k++) {
    const mi = p.mesReferencia + k;
    if (mi < 0 || mi >= totalMeses) continue;
    valores[mi] = valorParcela;
  }
  return valores;
}

/**
 * Em que parcela a linha está no mês `mi`, quando ela é parcelada. Com `parcelamento`
 * declarado a conta é direta (referência mais os meses decorridos); sem ele, sai do
 * "Nx" da descrição ou do número de meses com valor.
 */
export function parcelaNoMes(l: Linha, mi: number): { atual: number; total: number } | undefined {
  if (!ehParcelamento(l)) return undefined;
  if (l.parcelamento) {
    const { total, parcelaReferencia, mesReferencia } = l.parcelamento;
    const atual = parcelaReferencia + (mi - mesReferencia);
    return atual >= 1 && atual <= total ? { atual, total } : undefined;
  }
  const meses = mesesAtivos(l);
  if (!meses.length) return undefined;
  const total = parcelasDeclaradas(l.descricao) ?? meses.length;
  const atual = total - meses.filter(k => k >= mi).length + 1;
  return atual >= 1 && atual <= total ? { atual, total } : undefined;
}

/**
 * Mês (índice do horizonte) da PRIMEIRA parcela, deduzido do parcelamento declarado:
 * a referência menos as parcelas que vieram antes dela. Pode ser negativo, e é esse o
 * ponto (item 8 do spec 29/07): compra de antes do mesZero não precisa de data
 * digitada. "Parcela 15/24 na referência do mês 0" começou 14 meses antes, e
 * `mesLabel`/`anoMes` rotulam mês negativo sem susto ("jun/25"). Sem parcelamento
 * declarado não há história para deduzir: null.
 */
export function inicioDoParcelamento(l: Linha): number | null {
  if (!l.parcelamento) return null;
  const { parcelaReferencia, mesReferencia } = l.parcelamento;
  return mesReferencia - (parcelaReferencia - 1);
}

/**
 * Mês (índice do horizonte) da ÚLTIMA parcela: a referência mais as que faltam.
 * "Parcela 5/10 na referência do mês 0" termina no mês 5. Sem parcelamento, null.
 */
export function fimDoParcelamento(l: Linha): number | null {
  if (!l.parcelamento) return null;
  const { total, parcelaReferencia, mesReferencia } = l.parcelamento;
  return mesReferencia + (total - parcelaReferencia);
}

export function parcelamentos(estado: EstadoOutliers, mi: number): InfoParcela[] {
  const out: InfoParcela[] = [];
  for (const l of estado.linhas) {
    if (l.tipo !== "Saida" || !ehParcelamento(l) || ehDaFamilia(estado, l)) continue;
    const meses = mesesAtivos(l);
    if (!meses.length) continue;
    const vals = meses.map(k => l.valores[k]).sort((a, b) => a - b);
    const tipico = vals[Math.floor(vals.length / 2)];
    const totalDeclarado = parcelasDeclaradas(l.descricao);
    const extra = totalDeclarado === undefined ? {} : { totalDeclarado };
    if (l.parcelamento) {
      // o dono declarou onde está: feitos = as anteriores à referência mais o decorrido.
      // O término também sai dos metadados (referência + restantes), não do último mês
      // com valor: "Vans 3/10" na referência do mês 0 termina no mês 7, sem off-by-one.
      const { total, parcelaReferencia, mesReferencia } = l.parcelamento;
      const fimIdx = mesReferencia + (total - parcelaReferencia);
      if (fimIdx < mi) continue;
      const feitos = parcelaReferencia - 1 + (mi - mesReferencia);
      out.push({
        linha: l, total, feitos: Math.min(Math.max(feitos, 0), total),
        atual: Math.min(Math.max(parcelaReferencia + (mi - mesReferencia), 0), total),
        fimIdx, tipico, ...extra,
      });
      continue;
    }
    const fimIdx = meses[meses.length - 1];
    if (fimIdx < mi) continue;
    // restantes conta o mês selecionado; com total declarado, o que já passou é o resto.
    const restantes = meses.filter(k => k >= mi).length;
    const total = totalDeclarado ?? meses.length;
    out.push({
      linha: l,
      total,
      feitos: totalDeclarado === undefined
        ? meses.filter(k => k <= mi).length
        : Math.max(totalDeclarado - restantes, 0),
      atual: Math.min(Math.max(total - restantes + 1, 0), total),
      fimIdx, tipico, ...extra,
    });
  }
  return out.sort((a, b) => a.fimIdx - b.fimIdx);
}

export function contasFixas(estado: EstadoOutliers, mi: number): Linha[] {
  return estado.linhas
    .filter(l => l.tipo === "Saida" && !!(l.valores[mi] ?? 0) && ehRecorrente(l) && !ehDaFamilia(estado, l))
    .sort((a, b) => (a.dia ?? 99) - (b.dia ?? 99));
}

/** Soma futura (mês ≥ mi) das saídas de Repasses Família: o que está emprestado no nome do plano. */
export function exposicaoRestante(estado: EstadoOutliers, mi: number): number {
  let s = 0;
  const catRep = catRepasses(estado);
  for (const l of estado.linhas) {
    if (l.categoria !== catRep || l.tipo !== "Saida") continue;
    for (const [k, v] of Object.entries(l.valores)) if (Number(k) >= mi) s += v;
  }
  return s;
}

/**
 * Saldo COMPOSTO por caixinha (Caixinhas 2.0): aportes + rendimentos - resgates,
 * agregados pela chave registrada no movimento (nome ou id da meta). É o "guardado"
 * que toda leitura de meta usa: progresso, barras, Home e Reunião.
 */
export function guardadoPorMeta(estado: EstadoOutliers): Record<string, number> {
  const r: Record<string, number> = Object.create(null);
  for (const a of estado.aportes) r[a.meta] = (r[a.meta] ?? 0) + deltaDoMovimento(a);
  return r;
}

// ---------- engine de dicas ----------
//
// SENTIDO TEMPORAL (regra do dono, 28/07): "repasses desequilibrados neste mês" num
// mês que ainda não aconteceu não faz sentido. Então a engine compara `mi` com o mês
// de hoje (offsetMesHoje) e só fala em FATO no passado e no mês corrente; para o
// futuro o tom é sempre de PLANEJAMENTO ("nesse ritmo", "está previsto").
//
// TOM: motivacional, divertido, zero cobrança. Família nunca é pauta de alerta:
// vira nota discreta, com a causa provável junto, e só no que já aconteceu.

export interface Dica {
  id: string;
  tone: "alerta" | "atencao" | "boa" | "info";
  /** frase principal, em negrito na UI */
  texto: string;
  /** complemento em cinza: responde ao "e daí?" da frase principal */
  detalhe?: string;
}

/** Teto padrão de dicas por mês, e o do Fluxo de Caixa. */
export const MAX_DICAS = 5;

/**
 * O teto da Visão Geral, maior de propósito (pedido dele, 01/08: "pode ser 7 na visão
 * geral e mantém 5 no fluxo, pra ficar bonitin na UI"). Lá o card é uma coluna alta que
 * acompanha a altura do checklist, então sobra espaço; no Fluxo o bloco é largo e cinco
 * já preenchem. Mesma lista, tetos diferentes porque o palco é diferente.
 */
export const MAX_DICAS_VISAO_GERAL = 7;

/**
 * Parcelamentos que ESTREIAM no mês: primeiro mês com valor de uma linha de natureza
 * parcelada. No mês 0 do horizonte tudo "começa" (o plano nasce ali), então ali nada
 * é novidade e a lista sai vazia. Família fica fora: dívida de familiar não é do plano.
 */
export function parcelamentosNovos(estado: EstadoOutliers, mi: number): Linha[] {
  if (mi <= 0) return [];
  const out: Linha[] = [];
  for (const l of estado.linhas) {
    // natureza declarada manda; sem ela, `sugerirNatureza` é o "Nx" da descrição
    if (l.tipo !== "Saida" || naturezaDaLinha(l) !== "parcelado" || ehDaFamilia(estado, l)) continue;
    const meses = mesesAtivos(l);
    if (meses.length && meses[0] === mi) out.push(l);
  }
  return out;
}

/**
 * A meta de maior alvo que tem prazo definido e ainda falta dinheiro para fechar.
 * Pote (sem alvo) fica de fora: patrimônio acumulando não tem "falta" nem prazo,
 * então as dicas de ritmo nunca falam dele.
 */
function metaDeReferencia(estado: EstadoOutliers): { meta: Meta; falta: number } | null {
  const guardado = guardadoPorMeta(estado);
  let melhor: { meta: Meta; falta: number } | null = null;
  for (const m of estado.metas) {
    if (m.concluirAte === undefined || ehPote(m)) continue;
    const falta = alvoDaMeta(m) - ((guardado[m.nome] ?? 0) + (guardado[m.id] ?? 0));
    if (falta <= 0) continue;
    if (!melhor || alvoDaMeta(m) > alvoDaMeta(melhor.meta)) melhor = { meta: m, falta };
  }
  return melhor;
}

/** O "e daí?" do fundo do mês, na régua de sempre: vermelho, colchão ou tranquilidade. */
function detalheDoVale(vale: number): string {
  return vale < 0
    ? "puxar vencimentos para os dias 3 a 6, logo depois das entradas, tira o caixa do vermelho"
    : vale < 1000
      ? "um colchão de R$ 1 mil a R$ 2 mil na conta dá tranquilidade"
      : "nenhum outro dia do mês desce abaixo disso";
}

export function dicas(estado: EstadoOutliers, mi: number, teto = MAX_DICAS): Dica[] {
  const out: Dica[] = [];
  const r = resumoMes(estado, mi);
  const md = mediaSobra12(estado, mi);
  const hoje = offsetMesHoje(estado);
  const futuro = mi > hoje;
  const rotulo = mesLabel(estado, mi);

  // 1. parcelamento que TERMINA no mês: a melhor notícia que o Settle tem pra dar
  for (const p of parcelamentos(estado, mi).filter(p => p.fimIdx === mi).slice(0, 2)) {
    out.push({
      id: "fim-" + p.linha.id,
      tone: "boa",
      texto: futuro
        ? `${p.linha.descricao} paga a última parcela em ${rotulo}`
        : `${p.linha.descricao} termina este mês`,
      detalhe: `libera ${fmtBRL(p.tipico)}/mês daqui pra frente`,
    });
  }

  // 2. parcelamento que ENTRA no mês
  const novos = parcelamentosNovos(estado, mi);
  if (novos.length === 1) {
    out.push({
      id: "novo-" + novos[0].id,
      tone: "info",
      texto: `Parcelamento novo: ${novos[0].descricao}`,
      // parcelamentosNovos só devolve linha cujo `mi` tem valor: nada a defender aqui
      detalhe: `${fmtBRL(novos[0].valores[mi])}/mês entram no orçamento a partir de ${rotulo}`,
    });
  } else if (novos.length > 1) {
    const soma = novos.reduce((s, l) => s + l.valores[mi], 0);
    out.push({
      id: "novos",
      tone: "info",
      texto: `${novos.length} parcelamentos novos começam em ${rotulo}`,
      detalhe: `${novos.map(l => l.descricao).join(", ")}: ${fmtBRL(soma)}/mês somados`,
    });
  }

  // 3. como o mês fecha (fato no passado, previsão no futuro)
  if (r.sobra < 0) {
    out.push({
      id: "verm",
      tone: futuro ? "atencao" : "alerta",
      texto: futuro
        ? `Nesse ritmo, ${rotulo} fecha no vermelho, em ${fmtBRL(r.sobra)}`
        : mi === hoje
          ? `Este mês está indo para o vermelho, em ${fmtBRL(r.sobra)}`
          : `${rotulo} fechou no vermelho, em ${fmtBRL(r.sobra)}`,
      detalhe: futuro
        ? "ainda dá tempo de empurrar alguma saída para o mês seguinte"
        : "vale ver o que dá pra empurrar pro mês seguinte",
    });
  } else if (md > 0 && r.sobra > md * 1.3) {
    out.push({
      id: "boa",
      tone: "boa",
      texto: `Sobra de ${fmtBRL(r.sobra)}, ${fmtBRL(r.sobra - md)} acima da média`,
      detalhe: "mês bom pra acelerar uma caixinha",
    });
  }

  // 4. o vale do mês: informativo por padrão, alerta só se fura E já é presente.
  //
  // NO MÊS CORRENTE a leitura vem da CURVA VIVIDA e o acionável é o fundo DA EMENDA
  // EM DIANTE (parecer FH-C, item 4): apontar um aperto que já ficou para trás
  // cobraria um gesto que não existe mais. Quando o mínimo global ficou de fato
  // atrás (o restante é mais alto que ele), a copy conta as duas coisas.
  if (mi === hoje) {
    const cv = curvaVivida(estado, mi);
    const passou = cv.valeRestante - cv.vale > 0.005;
    out.push({
      id: "vale",
      tone: cv.valeRestante < 0 ? "alerta" : "info",
      texto: passou
        ? `O fundo do mês já passou (dia ${cv.diaVale}, ${fmtBRL(cv.vale)}); daqui pra frente o aperto é o dia ${cv.diaValeRestante}, com ${fmtBRL(cv.valeRestante)}`
        : `O dia mais apertado é o ${cv.diaVale}, com ${fmtBRL(cv.vale)}`,
      detalhe: passou && cv.valeRestante >= 1000
        ? "daqui pra frente nenhum dia desce abaixo disso"
        : detalheDoVale(cv.valeRestante),
    });
  } else {
    const c = curvaDiaria(estado, mi);
    out.push({
      id: "vale",
      tone: c.vale < 0 && !futuro ? "alerta" : "info",
      texto: `O dia mais apertado é o ${c.diaVale}, com ${fmtBRL(c.vale)}`,
      detalhe: detalheDoVale(c.vale),
    });
  }

  // 5. projeção de ritmo até dezembro do ano do mês escolhido
  const { ano } = anoMes(estado, mi);
  for (let i = mi; i < estado.config.totalMeses; i++) {
    const am = anoMes(estado, i);
    if (am.ano === ano && am.mes === 12) {
      out.push({
        id: "dez",
        tone: "info",
        texto: `Nesse ritmo, você chega a ${fmtBRL(saldoAte(estado, i))} em dez/${ano}`,
        detalhe: "é o saldo que fica na conta se o plano seguir como está",
      });
      break;
    }
  }

  // 6. a caixinha grande: quando ela fecha no ritmo atual de sobra
  const alvo = metaDeReferencia(estado);
  if (alvo && md > 0) {
    out.push({
      id: "meta",
      tone: "boa",
      texto: `Mantendo a sobra média, a ${alvo.meta.nome} pode ser concluída por volta de ${mesLabel(estado, mi + Math.ceil(alvo.falta / md))}`,
      detalhe: `faltam ${fmtBRL(alvo.falta)} e a sobra média é de ${fmtBRL(md)} por mês`,
    });
  }

  // 7. repasses de família: nota discreta, com a causa provável, e nunca no futuro
  const dif = r.repEntra - r.repSai;
  if (!futuro && Math.abs(dif) > 500) {
    out.push({
      id: "rep",
      tone: "info",
      texto: `Os repasses da família não fecharam: ${fmtBRL(dif, true)} de diferença`,
      detalhe: "Confira a tela Família: pode haver lançamento duplicado ou devolução não cadastrada",
    });
  }

  return out.slice(0, teto);
}
