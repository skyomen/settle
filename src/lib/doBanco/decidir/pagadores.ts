// QUEM PAGA O QUÊ NA CONTA (DEC-O-0023, frente E1: nós M1, M2 e M3). Em 15/12 o motor criou cópia do
// salário de valor diferente, da conta paga 7 dias antes, do financiamento com centavos e do Pix da
// Família, porque só casava o mesmo valor na tolerância de dias e não sabia o que é recebimento.
// Agora a linha do mês da mesma conta e da mesma direção casa pelo pagador que o app aprendeu (o texto
// do banco, normalizado como o da regra), com qualquer valor e em qualquer dia; sem memória, casa a
// única linha livre perto do valor e do dia. O valor e a data do banco vencem. O Pix de um familiar
// conhecido, ou que bate com o recebimento que o dono registrou, vira o recebimento dele, e o de uma
// pessoa nova vira uma pergunta, uma vez.
//
// NÃO ERRAR SOZINHO (revisão de 15/12): o valor ao centavo vence o pagador lembrado; a linha fica com
// o movimento do pagador mais perto do valor dela; o texto que não diz quem é não ensina nada; na
// dúvida, a pergunta; e o que entrou sozinho tem Desfazer, que devolve a linha e esquece o pagador.

import { CONTA_CORRENTE, type EstadoOutliers, type Familiar, type InstrumentoExtrato, type Linha, type PagadorDoBanco, type ReferenciaExtrato } from "@/types/outliers";
import { anoMes, familiaresDo, fmtBRLcent, mesLabel } from "@/lib/outliers";
import { diaEfetivoNoMes } from "@/lib/ciclo";
import { execucaoDoMes, mesDeCaixa } from "@/lib/fechamento";
import { chaveDoVinculo, datasCasam, entradaDaFamilia, mesmoValor, pixDoRecebimento, type CandidatoDeVinculo, type ItemImportacaoExtrato } from "@/lib/importacaoExtrato";
import { descontoDoMes } from "../folha";
import type { BrutoDoBanco, TransacaoDoBanco } from "../tipos";
import { vinculosDoBanco } from "../vinculo";
import type { Contexto, Decisao, Decisor } from "./index";
import { itemDaTransacao } from "./item";
import { normalizarDescricao } from "./regras";

/** A primeira vez (DEC-O-0023): o valor previsto até 10% do valor do banco, e o vencimento até 10 dias da data dele. */
const PERTO_DO_VALOR = 0.1;
const PERTO_DO_DIA = 10;

type Direcao = PagadorDoBanco["direcao"];
type Vinculo = ReferenciaExtrato["vinculos"][number];
const direcaoDe = (t: TransacaoDoBanco): Direcao => (t.direcao === "entrada" ? "entrada" : "saida");

/**
 * As palavras que o banco põe em qualquer movimento e que não dizem quem é. O texto feito só delas
 * ("Transferência recebida pelo Pix", "Pagamento de boleto") não é pagador: aprender com ele ligaria
 * todo Pix ao primeiro familiar, ou todo boleto à primeira conta (revisão de 15/12).
 * shortcut: a lista vem dos textos de banco mais comuns; conferir com o texto real da Pluggy na simulação do plano antes de publicar.
 */
const SO_DO_BANCO = new Set(["PIX", "TRANSFERENCIA", "TRANSF", "TED", "DOC", "RECEBIDA", "RECEBIDO", "ENVIADA", "ENVIADO", "PAGAMENTO",
  "PAGTO", "PGTO", "BOLETO", "DEBITO", "CREDITO", "AUTOMATICO", "CONTA", "DE", "DO", "DA", "DOS", "DAS", "PELO", "PELA", "VIA", "PARA", "EM"]);

/** O pagador é o texto do banco como a regra o lê, quando ele diz quem é; senão, não há pagador. */
export function pagadorDe(t: TransacaoDoBanco): string {
  const padrao = normalizarDescricao(t.descricao ?? "");
  return padrao.split(/[^A-Z]+/).some(p => p.length > 1 && !SO_DO_BANCO.has(p)) ? padrao : "";
}

// por campo, nunca por JSON.stringify: o jsonb da nuvem devolve as chaves do destino em outra ordem
const chaveDoPagador = (p: PagadorDoBanco) => [p.padrao, p.direcao, p.para.tipo, "id" in p.para ? p.para.id : ""].join("\u0000");

export const pagadoresDo = (estado: EstadoOutliers) => estado.doBanco?.pagadores ?? [];

/** O que os decisores daqui leem do contexto: a resposta do dono também os chama. */
type Onde = Pick<Contexto, "estado" | "para">;

/** A conta corrente individual: a Principal só recebe o saldo, e a de investimento só transferência. */
const naCorrente = ({ estado, para }: Onde) => para.tipo === "conta" && !!estado.contas?.some(c => c.id === para.id && c.tipo === "corrente");

/**
 * A linha que a memória pode ligar a um pagador. A entrada da Família não: ela nunca casa (quem entra
 * é o recebimento), e lembrá-la calaria a pergunta do Pix (revisão de 15/12).
 */
const linhaDoPagador = (estado: EstadoOutliers, id: string) => estado.linhas.some(l => l.id === id && !entradaDaFamilia(estado, l));

/** O que a memória sabe deste pagador e ainda vale: a linha que pode ser dele, o familiar cadastrado, o lançamento novo. */
function lembrados(estado: EstadoOutliers, t: TransacaoDoBanco): PagadorDoBanco[] {
  const padrao = pagadorDe(t);
  const vale = ({ para }: PagadorDoBanco) => para.tipo === "novo"
    || (para.tipo === "linha" ? linhaDoPagador(estado, para.id) : familiaresDo(estado).some(f => f.id === para.id));
  return pagadoresDo(estado).filter(p => padrao && p.padrao === padrao && p.direcao === direcaoDe(t) && vale(p));
}

/** Junta à memória o que ainda não está nela; nada novo, o MESMO estado volta. */
function lembrar(e: EstadoOutliers, novo: PagadorDoBanco): EstadoOutliers {
  if (pagadoresDo(e).some(p => chaveDoPagador(p) === chaveDoPagador(novo))) return e;
  return { ...e, doBanco: { ligacoes: [], ...e.doBanco, pagadores: [...pagadoresDo(e), novo] } };
}

/**
 * O que a referência do movimento ensina: a linha da conta que ele confirmou. A que o banco criou
 * (`criado`) não ensina: é o lançamento novo, e não a linha do dono.
 */
export function aprenderDaReferencia(e: EstadoOutliers, t: TransacaoDoBanco, ref: ReferenciaExtrato): EstadoOutliers {
  const v = ref.vinculos[0];
  const padrao = pagadorDe(t);
  if (ref.criado || ref.instrumento.tipo !== "conta" || v?.tipo !== "linha" || !padrao || !linhaDoPagador(e, v.id)) return e;
  return lembrar(e, { padrao, direcao: direcaoDe(t), para: { tipo: "linha", id: v.id } });
}

/**
 * A RESPOSTA DO DONO ensina quem é o pagador (o familiar do Pix, ou o lançamento novo), e vence o que
 * a memória sabia dele. O movimento sem um texto que diga quem é não tem pagador a ensinar.
 */
export function ensinarQuemPaga(e: EstadoOutliers, t: TransacaoDoBanco, para: PagadorDoBanco["para"]): EstadoOutliers {
  const padrao = pagadorDe(t);
  if (!padrao) return e;
  const direcao = direcaoDe(t);
  const outros = pagadoresDo(e).filter(p => !(p.padrao === padrao && p.direcao === direcao && p.para.tipo !== "linha"));
  return { ...e, doBanco: { ligacoes: [], ...e.doBanco, pagadores: [...outros, { padrao, direcao, para }] } };
}

/**
 * O DESFAZER ESQUECE o que a memória sabia e levou o movimento até onde ele foi: a linha, o familiar,
 * ou o lançamento novo que o mandou para A classificar. Fevereiro não repete o erro de janeiro.
 */
export function esquecerPagador(e: EstadoOutliers, t: TransacaoDoBanco, ref: ReferenciaExtrato): EstadoOutliers {
  const v = ref.vinculos[0];
  const para: PagadorDoBanco["para"] = v.tipo === "recebimento" ? { tipo: "familiar", id: v.id } : ref.criado ? { tipo: "novo" } : { tipo: "linha", id: v.id };
  const esquecido = chaveDoPagador({ padrao: pagadorDe(t), direcao: direcaoDe(t), para });
  const pagadores = pagadoresDo(e).filter(p => chaveDoPagador(p) !== esquecido);
  return pagadores.length === pagadoresDo(e).length ? e : { ...e, doBanco: { ...e.doBanco!, pagadores } };
}

/** Os recebimentos registrados nesta conta, com o familiar e a execução em que moram. */
const recebimentosDaConta = (estado: EstadoOutliers, conta: string) => Object.entries(estado.execucoes).flatMap(([mes, ex]) =>
  Object.entries(ex.recebimentos ?? {}).flatMap(([familiar, lista]) => lista.filter(r => r.conta === conta).map(r => ({ familiar, mes: Number(mes), r }))));

/**
 * O recebimento que a referência do Pix aponta, na lista do familiar no mês dela: o que o motor
 * registrou tem a data e o valor que ele escreveu (`criado`); o que o dono registrou casa com o Pix
 * que o confirmou (`recebido`). O motor, a gêmea e o Desfazer acham o mesmo, sem o bruto: com dois
 * Pix do familiar no mês, cada referência fica com o seu (revisão de 15/12).
 * shortcut: dois Pix iguais do mesmo familiar no mesmo dia apontam o mesmo recebimento; separar se o dado real mostrar.
 */
export function recebimentoDaReferencia(e: EstadoOutliers, ref: ReferenciaExtrato) {
  const v = ref.vinculos[0];
  const lista = execucaoDoMes(e, v.mes!).recebimentos?.[v.id] ?? [];
  const { criado, recebido } = ref;
  return { lista, i: lista.findIndex(r => r.conta === ref.instrumento.id
    && (criado ? r.data === criado.data && mesmoValor(r.valor, criado.valor) : !!recebido && pixDoRecebimento(r, recebido))) };
}

type ParaDe = (conta: string) => InstrumentoExtrato | undefined;

/** As entradas do bruto nas contas do plano. */
const entradasDoBruto = (bruto: BrutoDoBanco, paraDe: ParaDe) => bruto.transacoes.flatMap(t => {
  const para = paraDe(t.conta_id);
  return t.direcao === "entrada" && !t.apagado_em && para?.tipo === "conta" ? [{ t, conta: para.id }] : [];
});

/** Os recebimentos que o dono registrou nesta conta, de familiar cadastrado, com que o Pix casa. */
function casadosCom(e: EstadoOutliers, conta: string, t: TransacaoDoBanco) {
  const familiares = new Set(familiaresDo(e).map(f => f.id));
  return recebimentosDaConta(e, conta).filter(x => familiares.has(x.familiar) && pixDoRecebimento(x.r, t));
}

/**
 * Os familiares que o bruto mostra com cada pagador: o do Pix que já é recebimento e o do recebimento
 * registrado com que ele casa. O texto que aparece com dois familiares é de mais de uma pessoa (o nome
 * do banco, e não o de quem mandou): não se semeia nem se ensina (revisão de 15/12).
 */
export function familiaresDosPagadores(e: EstadoOutliers, bruto: BrutoDoBanco, paraDe: ParaDe): Map<string, Set<string>> {
  const refs = new Map((e.importacoesExtrato ?? []).map(r => [r.chave, r]));
  const quem = new Map<string, Set<string>>();
  for (const { t, conta } of entradasDoBruto(bruto, paraDe)) {
    const v = refs.get(`pluggy:${t.id}`)?.vinculos[0];
    const deles = [...(v?.tipo === "recebimento" ? [v.id] : []), ...casadosCom(e, conta, t).map(x => x.familiar)];
    quem.set(pagadorDe(t), new Set([...(quem.get(pagadorDe(t)) ?? []), ...deles]));
  }
  return quem;
}

/**
 * A MEMÓRIA SE SEMEIA do que já existe: a referência do banco que aponta para uma linha (a conciliação
 * de 15/12 gravou as dela à mão), com o texto que o bruto traz pela chave; e o recebimento que o dono
 * registrou na Família e casa com uma só entrada do bruto, que só casa com ele. Dois Pix iguais na
 * mesma semana não dizem qual é o do familiar, o texto de mais de um familiar não é de nenhum, e o
 * pagador que a memória já conhece não muda por aqui.
 */
export function semearPagadores(e: EstadoOutliers, bruto: BrutoDoBanco, paraDe: ParaDe): EstadoOutliers {
  const porChave = new Map(bruto.transacoes.map(t => [`pluggy:${t.id}`, t]));
  for (const ref of e.importacoesExtrato ?? []) {
    const t = porChave.get(ref.chave);
    if (t) e = aprenderDaReferencia(e, t, ref);
  }
  const entradas = entradasDoBruto(bruto, paraDe);
  const quem = familiaresDosPagadores(e, bruto, paraDe);
  for (const { t, conta } of entradas) {
    const casados = casadosCom(e, conta, t);
    const outra = entradas.some(o => o.t !== t && o.conta === conta && casados.some(x => pixDoRecebimento(x.r, o.t)));
    const padrao = pagadorDe(t);
    if (casados.length === 1 && !outra && padrao && quem.get(padrao)!.size === 1 && !lembrados(e, t).length) {
      e = lembrar(e, { padrao, direcao: "entrada", para: { tipo: "familiar", id: casados[0].familiar } });
    }
  }
  return e;
}

/**
 * As linhas da conta que o movimento pode confirmar no mês de caixa dele, na direção dele, com valor
 * no mês e sem outro movimento do banco que já as confirmou: o pagador que já pagou a linha dele no
 * mês pagou outra coisa. A entrada da Família não: quem entra no caixa é o recebimento do familiar.
 */
function linhasLivres({ estado, para }: Onde, t: TransacaoDoBanco, mes: number): Linha[] {
  const tipo = t.direcao === "entrada" ? "Entrada" : "Saida";
  const usados = vinculosDoBanco(estado, para);
  return estado.linhas.filter(l => l.onde === CONTA_CORRENTE && l.conta === para.id && l.tipo === tipo && (l.valores[mes] ?? 0) > 0
    && !entradaDaFamilia(estado, l) && !l.descontadaDe && !usados.has(chaveDoVinculo({ tipo: "linha", id: l.id, mes })));
}

/**
 * Quão longe o banco está do plano. O salário com desconto em folha (DEC-O-0024) confere o previsto
 * ou o previsto menos o desconto: o banco só mostra o líquido, e o plano real guarda ora o bruto
 * (o tique de dezembro), ora um previsto perto do líquido (o de janeiro em diante). Conferir só uma
 * das duas fazia o salário de janeiro virar um lançamento novo. Sem desconto, as duas são uma.
 */
const longeDoPlano = (estado: EstadoOutliers, l: Linha, mes: number, doPlano: number, doBanco: number) =>
  Math.min(Math.abs(doPlano - doBanco), Math.abs(doPlano - descontoDoMes(estado, l.id, mes) - doBanco));

/** O valor que a linha confere no mês: o do tique que o dono marcou, ou o previsto; perto é até 10% do valor do banco. */
const pertoDoValor = (estado: EstadoOutliers, l: Linha, mes: number, t: TransacaoDoBanco) =>
  longeDoPlano(estado, l, mes, execucaoDoMes(estado, mes).ticks[l.id]?.valorReal ?? l.valores[mes], t.valor) <= t.valor * PERTO_DO_VALOR + 0.005;

/** As linhas livres do mês perto do valor do movimento, em qualquer dia. */
const linhasPerto = (ctx: Onde, t: TransacaoDoBanco, mes: number) => linhasLivres(ctx, t, mes).filter(l => pertoDoValor(ctx.estado, l, mes, t));

const candidatoDaLinha = (estado: EstadoOutliers, l: Linha, mes: number): CandidatoDeVinculo => {
  const vinculo = { tipo: "linha" as const, id: l.id, mes };
  return { chave: chaveDoVinculo(vinculo), nome: `${l.descricao} · ${mesLabel(estado, mes)} · ${fmtBRLcent(l.valores[mes])}`, vinculo };
};

/** O familiar como resposta do "De quem é este Pix?": o recebimento dele no mês de caixa do Pix. */
const candidatoDoFamiliar = (f: Familiar, mes: number): CandidatoDeVinculo => {
  const vinculo = { tipo: "recebimento" as const, id: f.id, mes };
  return { chave: chaveDoVinculo(vinculo), nome: f.nome, vinculo };
};

/** As linhas que a memória liga a este pagador. */
const linhasDoPagador = (estado: EstadoOutliers, t: TransacaoDoBanco) =>
  new Set(lembrados(estado, t).flatMap(({ para }) => (para.tipo === "linha" ? [para.id] : [])));

/**
 * A LINHA FICA COM O MOVIMENTO DO PAGADOR MAIS PERTO DO VALOR DELA: o Pix de 150 não leva o aluguel
 * lembrado quando o de 2.000 do mesmo pagador também chegou no mês (revisão de 15/12).
 * shortcut: o movimento que ainda não chegou não conta; o Desfazer devolve a linha que o primeiro levou.
 */
function outroMaisPerto(ctx: Contexto, t: TransacaoDoBanco, l: Linha, mes: number): boolean {
  // o salário com desconto em folha mede pelas duas leituras do previsto (o 13º não o leva)
  const longe = (x: TransacaoDoBanco) => longeDoPlano(ctx.estado, l, mes, l.valores[mes], x.valor);
  return outrosSemDestino(ctx, t).some(o => longe(o) < longe(t) && mesDeCaixa(ctx.estado, o.data) === mes && pagadorDe(o) === pagadorDe(t));
}

/** Os outros movimentos do bruto na mesma conta do banco e na mesma direção, já ocorridos e ainda sem destino no plano (o desfeito também não tem). */
function outrosSemDestino(ctx: Contexto, t: TransacaoDoBanco): TransacaoDoBanco[] {
  const comDestino = new Set((ctx.estado.importacoesExtrato ?? []).filter(r => !r.perguntar).map(r => r.chave));
  return ctx.bruto.transacoes.filter(o => o.id !== t.id && o.conta_id === t.conta_id && o.direcao === t.direcao && !o.apagado_em
    && o.data <= ctx.hoje && !comDestino.has(`pluggy:${o.id}`));
}

/** As linhas livres do mês que a memória liga a este pagador. */
const linhasLembradas = (ctx: Onde, t: TransacaoDoBanco, mes: number) => {
  const ids = linhasDoPagador(ctx.estado, t);
  return linhasLivres(ctx, t, mes).filter(l => ids.has(l.id));
};

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/**
 * As linhas da primeira vez: as livres perto do valor do banco, com a data perto da dele (o pagamento
 * que o dono marcou à mão, que cede ao banco como na memória, ou o vencimento), e que nenhum movimento
 * deste pagador no mês fica mais perto. A linha sem tique e sem dia de vencimento não tem data a
 * conferir, e fica de fora.
 */
function linhasDaPrimeiraVez(ctx: Contexto, t: TransacaoDoBanco, mes: number): Linha[] {
  const { ano, mes: m } = anoMes(ctx.estado, mes);
  const ticks = execucaoDoMes(ctx.estado, mes).ticks;
  const quando = (l: Linha) => ticks[l.id]?.pagoEm
    ?? (l.dia === undefined ? undefined : `${ano}-${doisDigitos(m)}-${doisDigitos(diaEfetivoNoMes(ctx.estado, mes, l.dia))}`);
  return linhasPerto(ctx, t, mes).filter(l => datasCasam(quando(l), t.data, PERTO_DO_DIA) && !outroMaisPerto(ctx, t, l, mes));
}

/** Os recebimentos desta conta que nenhuma referência do banco aponta. */
function recebimentosLivres({ estado, para }: Onde) {
  const apontados = new Set((estado.importacoesExtrato ?? []).flatMap(ref => {
    if (ref.vinculos[0]?.tipo !== "recebimento") return [];
    const { lista, i } = recebimentoDaReferencia(estado, ref);
    return i < 0 ? [] : [lista[i]];
  }));
  return recebimentosDaConta(estado, para.id).filter(x => !apontados.has(x.r));
}

/**
 * O que confirma o candidato: a linha do mês com o valor e a data do banco; o Pix do familiar confirma
 * o recebimento que o dono registrou e nenhum movimento levou, ou registra um novo (`criado`).
 */
export function itemDoPagador(ctx: Onde, t: TransacaoDoBanco, v: Vinculo): { item: ItemImportacaoExtrato; criado?: true } {
  const base = itemDaTransacao(t, ctx.para);
  if (v.tipo === "linha") return { item: { ...base, vinculoExistente: v, valorDoBanco: true } };
  const recebimento = { ...base, tipo: "recebimento" as const, familiar: v.id };
  const livre = recebimentosLivres(ctx).find(x => x.familiar === v.id && pixDoRecebimento(x.r, t));
  return livre ? { item: { ...recebimento, vinculoExistente: { tipo: "recebimento", id: v.id, mes: livre.mes } } } : { item: recebimento, criado: true };
}

/** Um candidato casa sozinho; dois ou mais são a pergunta do empate (DEC-O-0019); nenhum segue adiante. */
function umOuPergunta(ctx: Onde, t: TransacaoDoBanco, candidatos: CandidatoDeVinculo[], deQuem?: true): Decisao | undefined {
  if (candidatos.length === 1) return { tipo: "aplicar", ...itemDoPagador(ctx, t, candidatos[0].vinculo) };
  return candidatos.length ? { tipo: "pergunta", candidatos, ...(deQuem && { deQuem }) } : undefined;
}

/**
 * M3: o Pix de quem a memória sabe que é da Família, ou que bate com um recebimento que o dono
 * registrou e nenhum Pix confirmou, vira o recebimento do familiar, até com o texto genérico do
 * banco: sem isso ele entraria em A classificar ao lado do recebimento, e o caixa contaria dois. Vem
 * antes do casamento exato: a entrada da Família é o recebimento, e uma linha de entrada do mesmo
 * valor nos mesmos dias é coincidência. O recebimento com que outro Pix sem destino também casa não
 * diz qual dos dois é o do familiar: vira a pergunta.
 */
export const doFamiliar: Decisor = (ctx, t) => {
  if (!naCorrente(ctx) || t.direcao !== "entrada") return undefined;
  const lembrado = lembrados(ctx.estado, t).flatMap(({ para }) => (para.tipo === "familiar" ? [para.id] : []));
  const registrados = recebimentosLivres(ctx).filter(x => pixDoRecebimento(x.r, t));
  const outros = outrosSemDestino(ctx, t);
  const disputado = registrados.some(x => outros.some(o => pixDoRecebimento(x.r, o)));
  const ids = new Set([...lembrado, ...registrados.map(x => x.familiar)]);
  const mes = mesDeCaixa(ctx.estado, t.data);
  const candidatos = familiaresDo(ctx.estado).filter(f => ids.has(f.id)).map(f => candidatoDoFamiliar(f, mes));
  return disputado && candidatos.length ? { tipo: "pergunta", deQuem: true, candidatos } : umOuPergunta(ctx, t, candidatos, true);
};

/** O empate do casamento exato que a memória desfaz: o único candidato que é a linha deste pagador. */
export function lembradaNoEmpate(ctx: Onde, t: TransacaoDoBanco, candidatos: CandidatoDeVinculo[]): CandidatoDeVinculo | undefined {
  const ids = linhasDoPagador(ctx.estado, t);
  const lembradas = candidatos.filter(c => c.vinculo.tipo === "linha" && ids.has(c.vinculo.id));
  return lembradas.length === 1 ? lembradas[0] : undefined;
}

/**
 * M1 pela memória, quando o casamento exato não achou nada: a linha do mês que este pagador paga,
 * com qualquer valor e em qualquer dia. Com mais de uma (a internet e o celular da mesma operadora),
 * vale a perto do valor, e sem nenhuma perto, a pergunta. A única lembrada longe do valor também
 * pergunta quando outra linha livre e sem pagador está perto dele: pode ser a outra conta do pagador.
 */
export const pelaMemoria: Decisor = (ctx, t) => {
  if (!naCorrente(ctx)) return undefined;
  const mes = mesDeCaixa(ctx.estado, t.data);
  const lembradas = linhasLembradas(ctx, t, mes).filter(l => !outroMaisPerto(ctx, t, l, mes));
  const perto = lembradas.filter(l => pertoDoValor(ctx.estado, l, mes, t));
  const comPagador = new Set(pagadoresDo(ctx.estado).flatMap(({ para }) => (para.tipo === "linha" ? [para.id] : [])));
  const outras = lembradas.length === 1 && !perto.length ? linhasPerto(ctx, t, mes).filter(l => !comPagador.has(l.id)) : [];
  return umOuPergunta(ctx, t, [...(perto.length ? perto : lembradas), ...outras].map(l => candidatoDaLinha(ctx.estado, l, mes)));
};

/**
 * M1 na primeira vez, sem memória: a única linha livre do mês perto do valor e do dia. A linha que
 * tem OUTRO pagador lembrado não casa sozinha com um pagador novo: vira a pergunta, a não ser que o
 * dono já tenha dito que este pagador é lançamento novo (aí segue para A classificar, sem perguntar
 * todo mês).
 */
export const primeiraVez: Decisor = (ctx, t) => {
  if (!naCorrente(ctx)) return undefined;
  const mes = mesDeCaixa(ctx.estado, t.data);
  const candidatos = linhasDaPrimeiraVez(ctx, t, mes).map(l => candidatoDaLinha(ctx.estado, l, mes));
  const deOutro = candidatos.length === 1 && pagadoresDo(ctx.estado).some(p => p.para.tipo === "linha" && p.para.id === candidatos[0].vinculo.id);
  if (!deOutro) return umOuPergunta(ctx, t, candidatos);
  return lembrados(ctx.estado, t).some(p => p.para.tipo === "novo") ? undefined : { tipo: "pergunta", candidatos };
};

/**
 * M3: a entrada com Pix no texto que nem a memória, nem uma linha, nem uma regra reconhecem vira a
 * pergunta "De quem é este Pix?", com os familiares e "Não é da Família". A resposta ensina, e o
 * pagador não é perguntado de novo.
 */
export const deQuemEOPix: Decisor = (ctx, t) => {
  const familiares = familiaresDo(ctx.estado);
  if (!naCorrente(ctx) || t.direcao !== "entrada" || !familiares.length || !/\bPIX\b/.test(pagadorDe(t)) || lembrados(ctx.estado, t).length) return undefined;
  const mes = mesDeCaixa(ctx.estado, t.data);
  return { tipo: "pergunta", deQuem: true, candidatos: familiares.map(f => candidatoDoFamiliar(f, mes)) };
};

/** O que o dono pode responder pelo pagador além do casamento exato: as linhas dele e as de perto do valor, e o familiar do Pix. */
export function candidatosDoPagador(ctx: Onde, t: TransacaoDoBanco): CandidatoDeVinculo[] {
  if (!naCorrente(ctx)) return [];
  const mes = mesDeCaixa(ctx.estado, t.data);
  const familiares = t.direcao === "entrada" ? familiaresDo(ctx.estado) : [];
  return [...[...new Set([...linhasLembradas(ctx, t, mes), ...linhasPerto(ctx, t, mes)])].map(l => candidatoDaLinha(ctx.estado, l, mes)),
    ...familiares.map(f => candidatoDoFamiliar(f, mes))];
}
