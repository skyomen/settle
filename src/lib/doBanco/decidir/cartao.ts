// A LINHA DO CARTÃO QUE O BANCO COBRA (M4 do plano de 15/12; DEC-O-0023): a assinatura e o IOF
// que o dono tem como linha do cartão casam com ela no mês da fatura (`mesAlvoParaGastoEmCartao`),
// mesmo com o valor ou o dia diferentes do previsto, e o valor do banco vence. Em 15/12 o
// casamento de sempre (valor ao centavo, data a 1 dia) não os achou, e o motor criou a cópia.
// A parcela segue em `parcelas`, antes daqui. SOZINHO, SÓ COM UMA LINHA: a do mesmo cartão, no
// mês da fatura, pela loja já ligada ou pela primeira vez de uma cobrança; o empate e a metade
// do mês de uma linha sem memória viram pergunta, porque um casamento errado ensinaria a memória.

import type { Linha, ReferenciaExtrato } from "@/types/outliers";
import { mesAlvoParaGastoEmCartao } from "@/lib/ciclo";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { chaveFatura, execucaoDoMes } from "@/lib/fechamento";
import { chaveDoVinculo, mesmoValor, type CandidatoDeVinculo } from "@/lib/importacaoExtrato";
import { ehDaFamilia, ehParcelamento, fmtBRLcent, mesLabel } from "@/lib/outliers";
import { centavos } from "../saldos";
import type { TransacaoDoBanco } from "../tipos";
import { casarComLancado, referenciasDoBancoNo } from "../vinculo";
import type { Contexto, Decisao, Decisor } from "./index";
import { itemDaTransacao } from "./item";
import { itemDaParcela } from "./parcelas";
import { normalizarDescricao } from "./regras";

type Ctx = Pick<Contexto, "estado" | "bruto" | "para">;

/** As linhas do cartão que o banco pode cobrar no mês: nem parcelado, nem da família. */
const doMes = ({ estado, para }: Ctx, mi: number) => estado.linhas.filter((l: Linha) => l.onde === para.id && l.tipo === "Saida"
  && !ehParcelamento(l) && !ehDaFamilia(estado, l) && (l.valores[mi] ?? 0) > 0);

/** As referências do banco neste cartão, com o movimento do bruto de cada uma, se ele ainda está lá. */
type Ligadas = { r: ReferenciaExtrato; t: TransacaoDoBanco | undefined }[];

function doBancoNoCartao({ estado, bruto, para }: Ctx): Ligadas {
  const porChave = new Map(bruto.transacoes.map(t => [`pluggy:${t.id}`, t]));
  return referenciasDoBancoNo(estado, para).map(r => ({ r, t: porChave.get(r.chave) }));
}

/**
 * A MEMÓRIA DO CARTÃO: o padrão (a descrição normalizada, a régua das regras) de cada movimento
 * do banco já ligado a uma linha deste cartão, com o texto do bruto. O que chega com o mesmo
 * padrão volta para a mesma linha. Sem o texto no bruto (saiu da janela lida), a ligação não
 * ensina nada. O IOF não é loja: o texto é o mesmo em toda compra no exterior, e a memória
 * levaria o IOF de uma compra para a linha de IOF de outra, com qualquer valor.
 */
function memoria(refs: Ligadas): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const { r, t } of refs) {
    if (!t?.descricao || ehIof(t.descricao)) continue;
    const padrao = normalizarDescricao(t.descricao);
    for (const v of r.vinculos) if (v.tipo === "linha") m.set(padrao, (m.get(padrao) ?? new Set()).add(v.id));
  }
  return m;
}

/**
 * CABE, E COM QUE VALOR (M4c): a linha espera no mês tantas cobranças quantas o previsto
 * comporta desta (um previsto que é o dobro da cobrança espera duas). A cobrança casa enquanto falta ao menos
 * metade dela; a que completa o mês deixa nele a soma das cobranças (o valor do banco vence),
 * e a de antes deixa o previsto, à espera da outra. A ligada que saiu do bruto conta como o
 * mês inteiro: sem o valor dela, casar outra poderia contar a mesma cobrança duas vezes. Na
 * fatura já paga o pago é o fato: a cobrança só liga, e o previsto fica.
 * shortcut: a cobrança com mais de um terço de desconto parece a primeira de duas e deixa o previsto; rever se acontecer.
 */
function cabe(ctx: Ctx, refs: Ligadas, l: Linha, mi: number, t: TransacaoDoBanco): number | undefined {
  const previsto = l.valores[mi];
  const ligado = centavos(refs.filter(({ r }) => r.vinculos.some(v => v.tipo === "linha" && v.id === l.id && v.mes === mi))
    .reduce((s, x) => s + (x.t?.valor ?? previsto), 0));
  if (ligado > 0 && centavos(previsto - ligado) < t.valor / 2) return undefined;
  const soma = centavos(ligado + t.valor);
  const paga = !!execucaoDoMes(ctx.estado, mi).ticks[chaveFatura(ctx.para.id)];
  return !paga && previsto - soma < t.valor / 2 ? soma : previsto;
}

type Escolha = (t: TransacaoDoBanco) => (refs: Ligadas, mi: number) => (l: Linha) => boolean;

/** Uma linha do mês da fatura em que a compra cabe, com o valor que o mês fica (`valorDoMes`). */
interface Vaga { vinculo: { tipo: "linha"; id: string; mes: number }; valorDoMes: number; candidato: CandidatoDeVinculo }

/** A compra no cartão que vai a uma linha (não a parcela, que é de `parcelas`): as linhas do mês da fatura que a escolhem e onde ela cabe. */
function vagas(ctx: Ctx, t: TransacaoDoBanco, escolha: Escolha): Vaga[] {
  if (ctx.para.tipo !== "cartao" || t.direcao !== "saida" || itemDaParcela(t, ctx.para)) return [];
  const refs = doBancoNoCartao(ctx);
  const mi = mesAlvoParaGastoEmCartao(ctx.estado, ctx.para.id, t.data);
  return doMes(ctx, mi).filter(escolha(t)(refs, mi)).flatMap(l => {
    const valorDoMes = cabe(ctx, refs, l, mi, t);
    const vinculo = { tipo: "linha" as const, id: l.id, mes: mi };
    return valorDoMes === undefined ? [] : [{ valorDoMes, vinculo,
      candidato: { chave: chaveDoVinculo(vinculo), nome: `${l.descricao} · ${mesLabel(ctx.estado, mi)} · ${fmtBRLcent(l.valores[mi])}`, vinculo } }];
  });
}

const casar = (ctx: Ctx, t: TransacaoDoBanco, v: Vaga): Decisao =>
  ({ tipo: "aplicar", item: { ...itemDaTransacao(t, ctx.para), vinculoExistente: v.vinculo, valorDoMes: v.valorDoMes } });

const perguntar = (vs: Vaga[]): Decisao => ({ tipo: "pergunta", candidatos: vs.map(v => v.candidato) });

/** Uma linha casa; duas ou mais são a pergunta do empate de sempre (DEC-O-0019): o centavo não escolhe sozinho. */
const decidirEntre = (ctx: Ctx, t: TransacaoDoBanco, todas: Vaga[]): Decisao | undefined =>
  (todas.length > 1 ? perguntar(todas) : todas[0] && casar(ctx, t, todas[0]));

const pelaMemoria: Escolha = t => refs => {
  const linhas = memoria(refs).get(normalizarDescricao(t.descricao ?? ""));
  return l => !!linhas?.has(l.id);
};

/**
 * Antes do casamento de sempre: a compra do mesmo padrão de uma que já foi ligada casa com a
 * linha dela no mês da fatura, com o valor e o dia que vierem. Antes, e não depois, porque duas
 * assinaturas de mesmo preço no mesmo dia empatam no casamento, e o estabelecimento desempata.
 * Com candidato no casamento, a memória só escolhe entre eles: o lançamento à mão de mesmo
 * valor e dia é o fato, e a linha da loja levaria a compra em dobro.
 */
export const memoriaDoCartao: Decisor = (ctx, t) => {
  const todas = vagas(ctx, t, pelaMemoria);
  if (!todas.length) return undefined;
  const r = casarComLancado(ctx.estado, ctx.para, itemDaTransacao(t, ctx.para));
  const doCasamento = new Set(("item" in r ? [r.item.vinculoExistente!] : r.candidatos.map(c => c.vinculo)).map(chaveDoVinculo));
  if (!doCasamento.size) return decidirEntre(ctx, t, todas);
  const entre = todas.filter(v => doCasamento.has(v.candidato.chave));
  return entre.length === 1 ? casar(ctx, t, entre[0]) : undefined;
};

/** As palavras de uma descrição: só as letras, sem acento, em maiúsculas. */
const palavras = (d: string) => normalizarDescricao(d).split(/[^A-Z]+/).filter(Boolean);

/**
 * As palavras que dizem a operação, e não quem cobra: sem elas, "Compra online" casaria com
 * toda compra online do banco.
 * shortcut: a lista é a que se viu nos bancos até 15/12; acrescentar quando uma palavra genérica casar errado.
 */
const OPERACAO = new Set(["COMPRA", "COMPRAS", "PAGAMENTO", "PAGTO", "PGTO", "DEBITO", "CREDITO", "ESTORNO", "PARCELA",
  "PARCELADO", "PARCELADA", "ASSINATURA", "MENSALIDADE", "ANUIDADE", "TARIFA", "SAQUE", "TRANSFERENCIA", "TRANSF",
  "ENVIADO", "ENVIADA", "RECEBIDO", "RECEBIDA", "INTERNACIONAL", "NACIONAL", "ONLINE", "CARTAO", "FATURA", "BOLETO"]);

/**
 * O IOF da compra no exterior, ou a volta dele: o IOF é a primeira palavra que diz algo ("ESTORNO
 * DE IOF" é). O estorno da compra que só cita o IOF no fim é da compra, com o valor dela.
 */
const ehIof = (d: string) => palavras(d).find(p => p.length >= 3 && !OPERACAO.has(p)) === "IOF";

/**
 * Depois do casamento de sempre, a PRIMEIRA VEZ de uma linha sem memória: a do mês da fatura
 * com uma palavra em comum com o banco (de 4 letras ou mais, fora as de operação) e valor até
 * 15% do banco em `ate` cobranças (2: a metade do mês da linha de duas cobranças). A linha que
 * já tem memória é de outro estabelecimento: a assinatura da loja não pega a compra na loja.
 */
const pelaPrimeiraVez = (ate: 1 | 2): Escolha => t => (refs, mi) => {
  // o IOF não diz de que compra é: casa com a linha de IOF de mesmo valor no mês
  if (ehIof(t.descricao ?? "")) return l => palavras(l.descricao).includes("IOF") && mesmoValor(l.valores[mi], t.valor);
  const conhecidas = new Set([...memoria(refs).values()].flatMap(s => [...s]));
  const marcas = new Set(palavras(t.descricao ?? "").filter(p => p.length >= 4 && !OPERACAO.has(p)));
  // uma ou duas cobranças, nunca mais: em quatro, os 15% sobre um quarto do mês já aceitam qualquer compra pequena na loja
  return l => !conhecidas.has(l.id) && palavras(l.descricao).some(p => marcas.has(p))
    && [1, 2].slice(0, ate).some(n => Math.abs(l.valores[mi] / n - t.valor) <= t.valor * 0.15 + 0.005);
};

/**
 * O IOF DE VOLTA (M4d): o crédito no cartão que é IOF (`ehIof`) devolve o IOF de uma compra.
 * Entra como estorno na categoria das linhas de IOF do plano (a mais usada), sem pergunta; o
 * estorno lançado à mão casou antes, no casamento de sempre, e só dois iguais à mão viram a
 * pergunta do empate. Sem linha de IOF no plano, fica em A classificar, como todo estorno.
 */
function iofDeVolta({ estado, para }: Ctx, t: TransacaoDoBanco): Decisao | undefined {
  if (para.tipo !== "cartao" || t.direcao !== "entrada" || !ehIof(t.descricao ?? "")) return undefined;
  const usos = new Map<string, number>();
  for (const l of estado.linhas) if (l.tipo === "Saida" && palavras(l.descricao).includes("IOF")) usos.set(l.categoria, (usos.get(l.categoria) ?? 0) + 1);
  const [categoria = SEM_CATEGORIA] = [...usos].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return { tipo: "aplicar", item: { ...itemDaTransacao(t, para), categoria }, criado: true };
}

/**
 * A cobrança que só cabe como a metade do mês de uma linha sem memória pode ser outra compra
 * na mesma loja, e casada ensinaria a memória errada, que se repete todo mês: vira a pergunta,
 * e a resposta do dono ensina.
 */
const sugerir = (vs: Vaga[]): Decisao | undefined => (vs.length ? perguntar(vs) : undefined);

export const primeiraVezNoCartao: Decisor = (ctx, t) => iofDeVolta(ctx, t)
  ?? decidirEntre(ctx, t, vagas(ctx, t, pelaPrimeiraVez(1))) ?? sugerir(vagas(ctx, t, pelaPrimeiraVez(2)));

/** As linhas que a pergunta pode ter oferecido: a resposta casa com o valor do mês de cada uma. */
export const vagasNoCartao = (ctx: Ctx, t: TransacaoDoBanco) => [...vagas(ctx, t, pelaMemoria), ...vagas(ctx, t, pelaPrimeiraVez(2))];
