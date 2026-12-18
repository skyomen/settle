// OS SALDOS LADO A LADO (Fase 4, corte 1; DEC-O-0018): por conta ligada, o que o banco diz
// contra o que o plano calcula. O saldo do banco é a verdade; a diferença é o que o plano
// ainda não explica, e fica à mostra em vez de ser escondida ou distribuída no chute.

import type { EstadoOutliers, InstrumentoExtrato } from "@/types/outliers";
import { avulsasDo, mesDaData } from "@/lib/avulsas";
import { dataDaCompraNaLinha, isoDaPostagem, mesAlvoParaGastoEmCartao } from "@/lib/ciclo";
import { contasCorrentes, informarSaldoConta, saldoPorConta } from "@/lib/contas";
import { chaveFatura, diferenca, execucaoDoMes, faturaPrevista, mesFechado, saldoEsperado } from "@/lib/fechamento";
import { mesIndexDaData, parcelaNoMes } from "@/lib/outliers";
import { contasDoEstado, saldoDaContaNoMes } from "@/lib/patrimonio";
import { transferenciasDo } from "@/lib/transferencias";
import { destinoDoSaldo, ligacaoValida, origensDoBruto, type OrigemDaConta } from "./ligacoes";
import type { BrutoDoBanco, SaldoDoBanco } from "./tipos";

/** Uma conta do banco dentro da linha do destino: o último saldo que ela informou. */
export interface SaldoDaOrigem {
  origem: OrigemDaConta;
  /** o último saldo lido; ausente enquanto o banco não entregou nenhum */
  banco?: number;
  /** o dia (de Brasília) desse saldo */
  dia?: string;
  /** o saldo é de antes da leitura mais nova: a linha diz de quando ele é */
  velho: boolean;
}

/**
 * UMA LINHA POR DESTINO DO PLANO (DEC-O-0020): duas ou mais contas do banco ligadas à mesma
 * conta ou ao mesmo cartão SOMAM, e é a soma que se compara com o plano.
 */
export interface ComparacaoDeSaldo {
  para: InstrumentoExtrato;
  /** o nome da conta ou do cartão no plano */
  nome: string;
  /** de quais contas do banco vem o saldo, na ordem do bruto */
  origens: SaldoDaOrigem[];
  /** a soma dos bancos; ausente enquanto algum deles não tem leitura do mesmo dia que os outros */
  banco?: number;
  /** o dia mais novo entre as leituras: é nele que o plano é medido */
  dia?: string;
  /** ausente quando o plano não acompanha o saldo desta conta (investimento sem informe) */
  plano?: number;
  /** banco menos plano, ao centavo; só existe com os dois números */
  diferenca?: number;
}

export const centavos = (v: number) => Math.round(v * 100) / 100;

/**
 * A FATURA ABERTA ATÉ O DIA (DEC-O-0020): no meio do ciclo o banco informa no cartão o saldo
 * da fatura aberta, que só tem o que já passou nele. Comparar com a fatura prevista inteira
 * diria "a menos no banco" todo dia até o fechamento, por compra que ainda nem aconteceu.
 *
 * A conta é a da própria `faturaPrevista`, sobre um recorte do plano: sem as compras deste
 * cartão datadas depois do dia. Recortar, e não somar de novo, deixa uma regra só para
 * estorno, parcela e avulsa, a mesma que o wizard e o checklist usam.
 * - A data de cada linha é a de `dataDaCompraNaLinha`, a que a tela de Lançamentos imprime.
 * - Parcela 2 em diante já está na fatura desde que ela abriu, qualquer que seja o dia.
 * - Linha sem data fica fora: sem o dia, ninguém sabe se ela já passou, e é a mesma regra
 *   do "marcado até hoje" do budget (`consumoBudgetCicloAteHoje`).
 * A prevista inteira volta quando a fatura fecha: é ela que o total da fatura fechada do
 * banco confere (nó T23).
 */
function faturaAteODia(estado: EstadoOutliers, cartao: string, dia: string): number {
  const mi = mesAlvoParaGastoEmCartao(estado, cartao, dia);
  const jaPassou = (l: EstadoOutliers["linhas"][number]) => {
    if ((parcelaNoMes(l, mi)?.atual ?? 1) > 1) return true;
    const d = dataDaCompraNaLinha(estado, l, mi);
    return d !== null && isoDaPostagem(d) <= dia;
  };
  const recorte: EstadoOutliers = { ...estado,
    linhas: estado.linhas.filter(l => l.onde !== cartao || jaPassou(l)),
    avulsas: avulsasDo(estado).filter(a => a.onde !== cartao || a.data <= dia) };
  return faturaPrevista(recorte, mi, cartao);
}

/**
 * O TOTAL DA FATURA FECHADA QUE O BANCO INFORMA (T23): o da fatura do cartão que vence no mês
 * `mi`, somando os bancos ligados a ele (DEC-O-0020). Fatura aberta o banco não entrega, e o
 * Meu Pluggy pode não repassar nenhuma (pesquisa §4): sem ela não há total, e a tela fica só
 * com a prevista.
 */
export function faturaFechadaDoBanco(estado: EstadoOutliers, bruto: BrutoDoBanco, cartao: string, mi: number): number | undefined {
  const doMes = bruto.faturas.filter(f => {
    const para = ligacaoValida(estado, f.conta_id)?.para;
    return para?.tipo === "cartao" && para.id === cartao && mesIndexDaData(estado, f.vencimento) === mi;
  });
  return doMes.length ? centavos(doMes.reduce((s, f) => s + f.total, 0)) : undefined;
}

/**
 * A FATURA FECHADA É A DO BANCO (M5, DEC-O-0023): o tique da fatura de um cartão ligado fica
 * com o total que o banco informa, e não com o que o pagamento casado pagou ou somou. A
 * diferença de centavos do pagamento fica na conta, que segue o saldo do banco pelo informe, e
 * o cartão nunca mostra "a mais" nem "a menos". Mês fechado não muda; fatura sem tique segue
 * sem tique (a tela mostra o total do banco no lugar da prevista). O tique sem valor, ou com a
 * prevista (o Paguei da fatura inteira antes de ela chegar), também fica com o total. Fora isso,
 * só o centavo: a diferença de R$ 1 ou mais é o pagamento parcial de verdade, ou o valor que o
 * dono escreveu, e fica (revisão de 15/12; a pergunta do dono foi sobre a diferença de centavos).
 */
export function informarFaturasDoBanco(estado: EstadoOutliers, bruto: BrutoDoBanco): EstadoOutliers {
  let e = estado;
  for (const f of bruto.faturas) {
    const para = ligacaoValida(estado, f.conta_id)?.para;
    if (para?.tipo !== "cartao") continue;
    const mi = mesIndexDaData(estado, f.vencimento);
    const chave = chaveFatura(para.id);
    const ex = execucaoDoMes(e, mi);
    const total = faturaFechadaDoBanco(estado, bruto, para.id, mi)!;
    const pago = ex.ticks[chave]?.valorReal;
    const doCentavo = pago === undefined || Math.abs(Math.round(pago * 100) - Math.round(total * 100)) < 100
      || Math.round(pago * 100) === Math.round(faturaPrevista(e, mi, para.id) * 100);
    if (!ex.ticks[chave] || pago === total || !doCentavo || mesFechado(e, mi)) continue;
    e = { ...e, execucoes: { ...e.execucoes, [mi]: { ...ex, ticks: { ...ex.ticks, [chave]: { ...ex.ticks[chave], valorReal: total } } } } };
  }
  return e;
}

/**
 * O SALDO DO PLANO no mês `mi`, pela mesma conta que as telas já mostram:
 * - Principal: o `saldoEsperado`, que é o caixa inteiro;
 * - outra corrente em real: o `calculado` do `saldoPorConta`, a foto ANTES da conciliação do
 *   mês: comparar com o já conciliado daria "bate" por construção depois de informar;
 * - investimento e conta em dólar: o saldo que o patrimônio conhece, se conhece;
 * - cartão: a fatura ABERTA no dia da leitura, só com o que já passou nela (`faturaAteODia`).
 *   O lado do banco é o `saldo` (o balance), não o limite usado da §1.8; o T09 mede se o
 *   balance é só a fatura aberta ou soma a fechada ainda não paga.
 */
function saldoDoPlano(estado: EstadoOutliers, para: InstrumentoExtrato, dia: string): number | undefined {
  const mi = mesDaData(estado, dia);
  if (para.tipo === "cartao") return centavos(faturaAteODia(estado, para.id, dia));
  const conta = contasDoEstado(estado).find(c => c.id === para.id);
  if (conta?.principal) return centavos(saldoEsperado(estado, mi));
  const corrente = saldoPorConta(estado, mi).contas.find(g => g.conta.id === para.id);
  return corrente ? corrente.calculado : saldoDaContaNoMes(estado, para.id, mi)?.saldo;
}

/** A última leitura até hoje (e dentro do mês AAAA-MM, se dado); um saldo com dia adiante (fuso de outro aparelho) espera. */
function ultimaLeitura(bruto: BrutoDoBanco, contaId: string, hoje: string, mes = "") {
  return bruto.saldos
    .filter(s => s.conta_id === contaId && s.dia <= hoje && s.dia.startsWith(mes))
    .reduce<SaldoDoBanco | undefined>((a, s) => (!a || s.dia > a.dia || (s.dia === a.dia && s.lido_em > a.lido_em) ? s : a), undefined);
}

/**
 * A SOMA DOS BANCOS DE UM DESTINO, só com todos lidos no MESMO dia: pela metade, ou com
 * parte de outro dia, ela diria uma diferença que não existe.
 */
function somaDoMesmoDia(leituras: (SaldoDoBanco | undefined)[]): { saldo: number; dia: string; lido_em: string } | undefined {
  const dia = leituras[0]?.dia;
  if (!dia || leituras.some(l => l?.dia !== dia)) return undefined;
  return { saldo: centavos(leituras.reduce((s, l) => s + l!.saldo, 0)), dia, lido_em: leituras.map(l => l!.lido_em).sort().at(-1)! };
}

/**
 * Antes de qual dia o saldo de uma conta é velho: o dia da leitura mais nova que chegou, e
 * nunca antes de ontem (a varredura é às 23h, então o saldo de ontem é o normal de manhã).
 * O saldo velho diz de quando é, para o "Atualizado hoje" do topo não vestir um saldo antigo.
 */
function diaDoSaldoNovo(bruto: BrutoDoBanco, hoje: string): string {
  const ontem = new Date(`${hoje}T12:00:00Z`);
  ontem.setUTCDate(ontem.getUTCDate() - 1);
  const maisNovo = bruto.saldos.map(s => s.dia).filter(d => d <= hoje).sort().at(-1) ?? "";
  const o = ontem.toISOString().slice(0, 10);
  return maisNovo > o ? maisNovo : o;
}

export function compararSaldos(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string) {
  // por tipo e id, nunca pela ordem das chaves: o jsonb da nuvem devolve {"id", "tipo"}
  const porDestino = new Map<string, { para: InstrumentoExtrato; origens: SaldoDaOrigem[]; leituras: (SaldoDoBanco | undefined)[] }>();
  const semLigacao: OrigemDaConta[] = [];
  const novoDesde = diaDoSaldoNovo(bruto, hoje);
  for (const origem of origensDoBruto(bruto)) {
    const ligacao = ligacaoValida(estado, origem.conta.id);
    if (!ligacao) {
      semLigacao.push(origem);
      continue;
    }
    const para = destinoDoSaldo(ligacao.para);
    if (!para) continue;
    const chave = `${para.tipo}:${para.id}`;
    const leitura = ultimaLeitura(bruto, origem.conta.id, hoje);
    const linha = porDestino.get(chave) ?? { para, origens: [], leituras: [] };
    linha.leituras.push(leitura);
    linha.origens.push({ origem, velho: !!leitura && leitura.dia < novoDesde,
      ...(leitura ? { banco: leitura.saldo, dia: leitura.dia } : {}) });
    porDestino.set(chave, linha);
  }

  const saldos = [...porDestino.values()].map(({ para, origens, leituras }): ComparacaoDeSaldo => {
    const dia = origens.map(o => o.dia).filter(Boolean).sort().at(-1);
    const banco = somaDoMesmoDia(leituras)?.saldo;
    const plano = saldoDoPlano(estado, para, dia ?? hoje);
    const nome = para.tipo === "cartao" ? para.id : contasDoEstado(estado).find(c => c.id === para.id)!.nome;
    return {
      para, nome, origens, plano,
      ...(banco !== undefined ? { banco } : {}),
      ...(dia ? { dia } : {}),
      ...(banco !== undefined && plano !== undefined ? { diferenca: diferenca(banco, plano) } : {}),
    };
  });
  return { saldos, semLigacao };
}

// canônico: o jsonb da nuvem devolve as chaves em outra ordem, e isso não é mudança
const canonico = (v: unknown) => JSON.stringify(v, (_k, x: unknown) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x);

/**
 * O SALDO DO BANCO É O FATO (§1.8; DEC-O-0018): vira saldo informado pelo MESMO caminho que o
 * dono usa ao digitar (`informarSaldoConta`), depois das transações do lote, para a
 * conciliação ser medida sobre o plano já com elas. Cada mês aberto até hoje fica com a última
 * leitura do bruto dentro dele: o 30/11 fica em novembro mesmo depois da virada. Cartão não
 * tem saldo informado no modelo, e mês fechado não muda.
 *
 * Só regrava se o saldo, o dia ou a conciliação recalculada mudaram (na Principal, o valor):
 * abrir o app sem leitura nova não gera revisão. O banco leu no dia D com tudo o que passou
 * até D, então as transferências até lá entram como já incluídas no saldo, e o rendimento
 * que o dono informou à mão fica onde estava.
 *
 * A conta só do saldo (M8) soma com as outras ligadas ao mesmo destino: na corretora, o
 * investimento mais o dinheiro parado na conta corrente.
 */
export function informarSaldosDoBanco(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): EstadoOutliers {
  const { ano, mes } = estado.config.mesZero;
  let e = estado;
  for (const [contaId, origens] of origensPorConta(estado, bruto)) {
    const meses = new Set(bruto.saldos.filter(s => origens.includes(s.conta_id) && s.dia <= hoje).map(s => s.dia.slice(0, 7)));
    for (const doMes of meses) {
      const mi = Number(doMes.slice(0, 4)) * 12 + Number(doMes.slice(5, 7)) - (ano * 12 + mes);
      if (mi < 0 || mi >= e.config.totalMeses || mesFechado(e, mi)) continue;
      const soma = somaDoMesmoDia(origens.map(id => ultimaLeitura(bruto, id, hoje, doMes)));
      if (!soma) continue;
      const ex = execucaoDoMes(e, mi);
      const atual = ex.saldosContas?.[contaId];
      if (contasDoEstado(e).find(c => c.id === contaId)!.principal && ex.saldoInformado?.valor === soma.saldo) continue;
      const confirmacoesTransferencias = Object.fromEntries(transferenciasDo(e)
        .filter(t => t.data <= soma.dia && (t.contaOrigem === contaId || t.contaDestino === contaId)).map(t => [t.id, true]));
      const r = informarSaldoConta(e, mi, contaId, soma.saldo,
        { dataReferencia: soma.dia, agora: soma.lido_em, confirmacoesTransferencias, rendimento: atual?.rendimento });
      // recusado, o mesmo estado volta
      if (atual && canonico(atual) === canonico(r.estado.execucoes[mi].saldosContas?.[contaId])) continue;
      e = r.estado;
    }
  }
  return e;
}

/** As contas do banco que somam no saldo de cada conta do plano (DEC-O-0020), pelas ligações válidas. */
function origensPorConta(estado: EstadoOutliers, bruto: BrutoDoBanco): Map<string, string[]> {
  const porDestino = new Map<string, string[]>();
  for (const c of bruto.contas) {
    const l = ligacaoValida(estado, c.id);
    const para = l && destinoDoSaldo(l.para);
    if (para?.tipo === "conta") porDestino.set(para.id, [...(porDestino.get(para.id) ?? []), c.id]);
  }
  return porDestino;
}

/** O id do ajuste que o motor mantém: o dono lança os dele com `aj-` (`novoAjuste`), e esses ficam como estão. */
const PONTO = "ponto-dos-bancos";

/**
 * O PONTO BATIDO COM OS BANCOS (DEC-O-0023): "não pode sobrar diferença na tela". Em 15/12 o
 * ponto foi batido à mão, com um ajuste de lançamento; este passo faz o mesmo sozinho, a cada leitura.
 *
 * SÓ COM TODAS AS CONTAS CORRENTES NO BANCO: aí cada uma já é o saldo do banco (a conciliação do
 * informe) e o "não classificado" do quadro é só o que o plano não explica contra os bancos. Com
 * uma conta ainda no cálculo do plano, o resto é dinheiro que ninguém disse onde está, e zerá-lo
 * esconderia trabalho de verdade; sem conta corrente, o resto é o caixa inteiro. Mês fechado é selado.
 *
 * O AJUSTE NÃO TEM CONTA, e é isso que zera o resto: o `repartirMes` o põe no "não classificado" e
 * o `totaisRealizados` no total, sem mexer em conta nenhuma, e a conciliação de cada conta, medida
 * contra o `calculado`, não o vê. Um por mês, com id fixo: a leitura nova muda o valor dele em vez de
 * somar outro, ele sai quando zera, e sem sobra o MESMO plano volta (abrir o app não gera revisão).
 * Do mês mais velho ao mais novo, porque o ajuste de um mês entra no total dos seguintes.
 *
 * SÓ O CENTAVO (revisão de 16/12): "o centavo que o plano não explicar vira ajuste", como na fatura
 * fechada. R$ 1 ou mais é dinheiro que o plano não tem (um Pix que não entrou, uma pergunta sem
 * resposta), e fica à mostra para o dono ver, em vez de sumir num ajuste. E o ajuste só vale com as
 * contas no banco: a conta que deixa de seguir o banco, no mês ou na ligação, tira o ajuste velho.
 * shortcut: a Principal cadastrada guarda o saldo no `saldoInformado`, e o plano com ela não bate o ponto; tratar se o dono a ligar ao banco.
 */
export function baterOPontoComOsBancos(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): EstadoOutliers {
  const origens = origensPorConta(estado, bruto);
  const correntes = contasCorrentes(estado);
  let e = estado;
  if (!correntes.length || correntes.some(c => !origens.has(c.id))) {
    for (const mi of Object.keys(e.execucoes).map(Number)) if (!mesFechado(e, mi) && e.execucoes[mi].ajustes.some(a => a.id === PONTO)) e = comPonto(e, mi, 0);
    return e;
  }
  const { ano, mes } = e.config.mesZero;
  for (const doMes of [...new Set(bruto.saldos.map(s => s.dia.slice(0, 7)))].sort()) {
    const mi = Number(doMes.slice(0, 4)) * 12 + Number(doMes.slice(5, 7)) - (ano * 12 + mes);
    if (mi < 0 || mi >= e.config.totalMeses || mesFechado(e, mi)) continue;
    const ex = execucaoDoMes(e, mi);
    const doBanco = correntes.every(c => {
      const soma = somaDoMesmoDia(origens.get(c.id)!.map(id => ultimaLeitura(bruto, id, hoje, doMes)));
      return soma !== undefined && soma.saldo === ex.saldosContas?.[c.id]?.saldo;
    });
    const antes = ex.ajustes.find(a => a.id === PONTO)?.valor ?? 0;
    const sobra = doBanco ? saldoPorConta(e, mi).naoClassificado : 0;
    const valor = !doBanco ? 0 : Math.abs(sobra) < SO_O_CENTAVO ? centavos(antes - sobra) : antes;
    if (valor !== antes) e = comPonto(e, mi, valor);
  }
  return e;
}

/** Até onde a sobra é centavo (o mesmo R$ 1 da fatura fechada em `informarFaturasDoBanco`). */
const SO_O_CENTAVO = 1;

/** O mês com o ajuste do motor neste valor; zero, sem ele. */
function comPonto(e: EstadoOutliers, mi: number, valor: number): EstadoOutliers {
  const ex = execucaoDoMes(e, mi);
  const outros = ex.ajustes.filter(a => a.id !== PONTO);
  return { ...e, execucoes: { ...e.execucoes, [mi]: { ...ex,
    ajustes: valor ? [...outros, { id: PONTO, descricao: "Ponto batido com os bancos", valor, tipo: "lancamento" }] : outros } } };
}
