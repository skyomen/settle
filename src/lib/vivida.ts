// A CURVA VIVIDA (FH-C, parecer da auditoria de 01/08).
//
// O pedido do dono, com todas as letras: "o gráfico da curva diária não reflete
// exatamente o saldo que eu tenho hoje, eu sei que é a projeção, mas seria legal ter
// as duas ne, pq eu também paguei algumas contas antes do vencimento". A escolha dele,
// entre três opções: UMA linha com dois trechos, SÓLIDA do dia 1 até hoje (o que de
// fato aconteceu, nas datas reais) e TRACEJADA de hoje ao fim (o que ainda falta),
// emendando no saldo esperado.
//
// A revisão adversarial descobriu que a curva antiga já era um híbrido sem querer:
// recebimentos da família e movimentos de caixinha entram NA DATA REAL (`curvaDiaria`),
// mas pagamento tickado continua desenhado no dia planejado, mesmo pago antes com valor
// diferente. Esta função não adiciona um modo: ela unifica a contradição.
//
// A EMENDA É INVARIANTE, e é o coração do desenho: no mês corrente,
// `pontos[emenda] === saldoEsperado(estado, mi)` ao centavo. O card do saldo e a curva
// passam a ter a MESMA fonte; se um dia divergirem, o desenho está errado, não o card.
// Por isso o trecho realizado parte da MESMA base do `saldoEsperado` (o saldo final do
// último mês fechado, senão o saldo inicial do plano, mais o realizado dos meses
// abertos no meio) e distribui por dia LOCAL exatamente os fatos que
// `totaisRealizados` soma: ticks no dia do `pagoEm`, ajustes de lançamento, Pix da
// família, avulsas realizadas e movimentos de caixinha nas datas deles.
//
// As regras do parecer, uma a uma:
// 1. base reancorada (nunca `saldoAte` puro: era o bug latente da curva antiga);
// 2. atrasado não volta no tempo: pendência vencida entra no PRIMEIRO dia do trecho
//    tracejado, marcada `atrasado`, e a tooltip conta;
// 3. a emenda é invariante testável (vivida.test.ts, com valores reais divergentes);
// 4. fundo do mês com semântica dupla: `vale` global segue informativo, o ACIONÁVEL é
//    `valeRestante`, o mínimo da emenda em diante;
// 5. saída sem dia não pinga (ordem do dono, 09/08, terceira rodada: "nada de
//    gotejo"): pendente sem dia é atrasada POR CONSTRUÇÃO (o dia dela é o 1, que já
//    ficou para trás) e entra pela régua dos atrasados, no primeiro dia do trecho
//    tracejado; o realizado só contém fatos.
//
// RAIO DE ALCANCE, de propósito: mês corrente vive; mês passado FECHADO é 100% sólido
// (tudo que o fechamento consolidou, nas datas reais); todo o resto (futuro, passado
// aberto) devolve a curva planejada de sempre, intocada exceto pela reancoragem no
// último fechamento, e sem fechamento nenhum os pontos são EXATAMENTE os da
// `curvaDiaria` (a equivalência é testada). A `curvaDiaria` continua existindo e
// continua sendo a leitura de plano puro de quem precisa dela.

import { CONTA_CORRENTE, EstadoOutliers } from "@/types/outliers";
// CICLO DE IMPORT, de olhos abertos, no mesmo espírito da aresta outliers -> ciclo:
// `dicas` (outliers.ts) chama `curvaVivida` no mês corrente, então existe a volta
// outliers -> vivida -> fechamento/outliers. É segura porque tudo que atravessa é
// `export function`, hoisted e chamada em tempo de execução: nenhum topo de módulo
// daqui avalia nada do outro lado.
import {
  EventoDia, contasComRecebidoNoMes, curvaDiaria, diaDaData, diasNoMes, ehDevolucaoOrfa,
  familiarDaLinha, familiaresDo, mesIndexDaData, valorEfetivo,
} from "@/lib/outliers";
import {
  execucaoDoMes, itensExecutaveis, mesDeCaixa, mesFechado, realizadoDoItem,
  totaisRealizados, ultimoFechamento,
} from "@/lib/fechamento";
import { avulsasDo, avulsaTickada, hojeISO, mesDaData } from "@/lib/avulsas";
// mesma volta consciente: `reservasDeBudgetsNoMes` é `export function` chamada em tempo
// de execução, e ciclo -> outliers -> vivida já se cruzavam por dentro do motor
import { reservasDeBudgetsNoMes } from "@/lib/ciclo";
import { movimentosComCaixaNoMes, nomeDaMetaDoMovimento, tipoDoMovimento } from "@/lib/caixinhas";
import { caixaTransferenciasNoMes, deltaDaTransferenciaNoCaixa, transferenciasNoMes } from "@/lib/transferencias";

/** Um evento da curva vivida: o fato (trecho sólido) ou o plano (trecho tracejado). */
export interface EventoVivido extends EventoDia {
  fase: "real" | "planejado";
  /** pendência cujo dia já passou: desenhada no primeiro dia restante, nunca no passado */
  atrasado?: boolean;
}

export interface CurvaVivida {
  /** saldo ao fim de cada dia; índice 0 = início do mês, como na `curvaDiaria` */
  pontos: number[];
  nd: number;
  /**
   * Onde o sólido termina e o tracejado começa (índice em `pontos`). `null` = mês sem
   * trecho vivido (futuro ou passado aberto): a curva é a planejada de sempre e as
   * telas a desenham como sempre desenharam.
   */
  emenda: number | null;
  /** o dia de hoje, só quando o mês olhado É o corrente: é o marcador "hoje" das telas */
  diaHoje: number | null;
  /** fundo do mês GLOBAL: informativo ("o fundo já passou (dia X)") */
  vale: number;
  diaVale: number;
  /** fundo do mês DA EMENDA EM DIANTE: o acionável ("daqui pra frente o aperto é dia Y") */
  valeRestante: number;
  diaValeRestante: number;
  eventos: EventoVivido[];
  /**
   * Saídas sem dia ainda pendentes (com o envelope de budget dentro). Chamava-se
   * `difusoRestante` quando pingava diluído pelos dias que faltam; desde a terceira
   * rodada de 09/08 ("nada de gotejo") esse dinheiro pesa no primeiro dia do trecho
   * tracejado, pela régua dos atrasados, e o nome antigo mentiria sobre o desenho.
   */
  semDiaRestante: number;
  /**
   * O esperado da família ainda sem Pix e sem linha desenhada, entrando num DEGRAU
   * único no último ponto do trecho tracejado (spec 09/08, segunda rodada). A diluição
   * da primeira rodada fazia a curva subir ~18,25 por dia sem nada acontecer na tela
   * do dono; a régua dele: "a curva deveria permanecer o mesmo valor até que ocorra a
   * despesa efetivamente". Fora de `semDiaRestante` pelo mesmo motivo da curva diária:
   * a tela rotula aquele número como gasto sem dia, e isto aqui é entrada esperada.
   */
  degrauDoEspelho: number;
}

/**
 * A base VIVIDA do mês, reancorada como o `saldoEsperado` ancora: saldo final do último
 * mês FECHADO (senão o saldo inicial do plano) mais o REALIZADO dos meses abertos até
 * `mi`, tique a tique. Só o trecho vivido usa esta base; a curva planejada parte da
 * escada, logo abaixo.
 */
function baseDoMes(estado: EstadoOutliers, mi: number): number {
  const f = ultimoFechamento(estado, mi);
  let s = f ? f.fechado.saldoFinal : estado.config.saldoInicial;
  for (let m = f ? f.mi + 1 : 0; m < mi; m++) {
    const t = totaisRealizados(estado, m);
    s += t.entradas - t.saidas + caixaTransferenciasNoMes(estado, m);
  }
  return s;
}

/**
 * O mês sem trecho vivido é a curva planejada COMO ELA É. Até 08/08 este embrulho
 * deslocava a curva em bloco quando um fechamento reancorava a base, porque o
 * `saldoAte` da época ignorava fechamento e alguém precisava corrigir por fora. A
 * reancoragem desceu para a escada de saldos ("um número só"): a `curvaDiaria` já
 * nasce do degrau certo, com fechamento, caixinha e tudo, e o delta que morava aqui
 * morreu de causa natural. Ressuscitá-lo seria contar a mesma correção duas vezes.
 */
function curvaPlanejada(estado: EstadoOutliers, mi: number): CurvaVivida {
  const c = curvaDiaria(estado, mi);
  return {
    pontos: c.pontos,
    nd: c.nd,
    emenda: null,
    diaHoje: null,
    vale: c.vale,
    diaVale: c.diaVale,
    valeRestante: c.vale,
    diaValeRestante: c.diaVale,
    eventos: c.eventos.map(e => ({ ...e, fase: "planejado" as const })),
    semDiaRestante: c.semDia,
    degrauDoEspelho: c.degrauDoEspelho,
  };
}

/**
 * Em que dia do mês `mi` um `pagoEm` cai: no dia local quando a data é do próprio mês,
 * no dia 1 quando veio de antes (pagamento adiantado noutro mês não volta no tempo
 * além do início) e no último dia quando veio de depois (tick de item antigo feito
 * meses depois). Data inválida cai no próprio mês por honestidade: melhor o dia 1 do
 * que sumir com um fato.
 */
function diaDoFato(estado: EstadoOutliers, mi: number, iso: string, nd: number): number {
  const m = mesIndexDaData(estado, iso);
  if (m === null) return 1;
  if (m === mi) return Math.min(diaDaData(iso), nd);
  return m < mi ? 1 : nd;
}

/**
 * `hoje` existe para leitura e teste, mas precisa ser o dia do relógio: os defaults
 * internos do fechamento (`saidasAvulsasRealizadas`) leem `hojeISO()` por conta
 * própria, então os testes congelam o relógio em vez de inventar um hoje avulso.
 */
export function curvaVivida(estado: EstadoOutliers, mi: number, hoje: string = hojeISO()): CurvaVivida {
  const hojeMi = mesIndexDaData(estado, hoje);
  const corrente = hojeMi !== null && mi === hojeMi;
  const fechado = mesFechado(estado, mi);
  // mês passado ABERTO fica na curva planejada: mostrar só os fatos de um mês que
  // ninguém conferiu desenharia um mês mais vazio do que ele foi. Fechou, virou fato.
  if (!corrente && !(hojeMi !== null && mi < hojeMi && fechado)) {
    return curvaPlanejada(estado, mi);
  }

  const nd = diasNoMes(estado, mi);
  // no mês corrente ABERTO a emenda é hoje; fechado (mesmo o corrente, fechado antes
  // do fim) o mês está selado e o vivido vai até o último dia, sem tracejado nenhum.
  // O marcador de hoje é outra coisa: ele segue no dia de hoje enquanto o mês for o
  // corrente, selado ou não.
  const diaDeHoje = corrente ? diaDaData(hoje) : null;
  const emenda = diaDeHoje !== null && !fechado ? diaDeHoje : nd;
  // execução gravada pela metade (mês só com recebimentos ou saldos de conta, sem
  // ticks nem ajustes) passa por aqui sem estourar, como no resto do motor
  const ex = execucaoDoMes(estado, mi);
  const ticks = ex.ticks ?? {};
  const porDia: Record<number, number> = {};
  const eventos: EventoVivido[] = [];
  let semDiaRestante = 0;
  // a família pela MESMA conta do motor (spec 09/08): o devido e o recebido por
  // familiar decidem o que ainda sobe no degrau do fim, e a órfã absorvida por
  // espelho sai do desenho
  const contas = contasComRecebidoNoMes(estado, mi);
  const orfasAbsorvidas = new Set<string>();
  if (contas.some(c => c.temEspelho)) {
    for (const l of estado.linhas) {
      if (ehDevolucaoOrfa(estado, l)) orfasAbsorvidas.add(l.id);
    }
  }
  // o que o tracejado desenhou de cada familiar: a parte do devido que já tem endereço
  const desenhadoPorFamiliar = new Map<string, number>();

  // FATO: entra no dia local, nunca depois da emenda. O clamp para dentro do sólido
  // não é estética: tick de item com vencimento à frente (a fatura tickada antes do
  // dia 20) já conta no `saldoEsperado` no ato do tick, então a curva o desenha até
  // hoje para contar a mesma história do card. É a invariante mandando no desenho.
  const real = (dia: number, label: string, valor: number) => {
    const d = Math.min(dia, emenda);
    porDia[d] = (porDia[d] ?? 0) + valor;
    eventos.push({ dia: d, label, valor, fase: "real" });
  };
  // PLANO: entra no dia dele quando ainda vem; pendência de dia passado entra no
  // primeiro dia restante (atrasados não voltam no tempo), marcada quando já venceu.
  const temTracejado = emenda < nd;
  const plano = (dia: number, label: string, valor: number, vencido: boolean) => {
    const d = dia > emenda ? dia : emenda + 1;
    porDia[d] = (porDia[d] ?? 0) + valor;
    const e: EventoVivido = { dia: d, label, valor, fase: "planejado" };
    if (vencido) e.atrasado = true;
    eventos.push(e);
  };

  // ---- o trecho sólido: exatamente os ingredientes de `totaisRealizados` ----

  for (const item of itensExecutaveis(estado, mi)) {
    const t = ticks[item.chave];
    if (t) {
      const v = realizadoDoItem(item, t);
      real(diaDoFato(estado, mi, t.pagoEm, nd), item.descricao, item.tipo === "Entrada" ? v : -v);
      continue;
    }
    // pendente: só desenha enquanto o mês tem dias restantes. No último dia do mês (e
    // no mês passado fechado) não há dia futuro para morar: a pendência é assunto do
    // fechamento (justificativa/ajuste), não da linha, e a emenda segue invariante.
    if (!temTracejado) continue;
    // órfã absorvida por espelho não desenha pendente (spec 09/08): o motor não a
    // conta nesses meses e o espelho que a absorve agora sobe no degrau do fim do
    // tracejado; desenhar os dois dobraria o acerto. TICADA ela continua fato lá em
    // cima: dinheiro que entrou não some do desenho.
    if (orfasAbsorvidas.has(item.chave)) continue;
    if (item.dia === undefined) {
      // SAÍDA SEM DIA NÃO PINGA MAIS (ordem do dono, 09/08, terceira rodada: "pra
      // despesa sem data precisamos definir isso no app, não podemos deixar isso em
      // aberto, e nada de gotejo"). O dia dela é o 1 (prudência de caixa, como na
      // curva planejada), e o dia 1 já ficou para trás: ela é atrasada POR
      // CONSTRUÇÃO e entra pela régua que os atrasados já têm, empilhada no início
      // do tracejado, sem mecanismo novo. No próprio dia 1 ainda não venceu, como a
      // conta datada que vence hoje. A entrada sem dia mantém a régua oposta (28).
      if (item.tipo === "Saida") {
        semDiaRestante += item.previsto;
        plano(1, item.descricao + " (sem dia)", -item.previsto, 1 < emenda);
      } else plano(Math.min(28, nd), item.descricao + " (sem dia)", item.previsto, false);
      continue;
    }
    const dPlan = Math.min(item.dia, nd);
    plano(dPlan, item.descricao, item.tipo === "Entrada" ? item.previsto : -item.previsto, dPlan < emenda);
  }

  // ajuste de lançamento não carrega data própria: ele nasce na conferência, que é o
  // gesto de hoje, então entra na emenda (no mês fechado, no último dia)
  for (const a of ex.ajustes ?? []) {
    if (a.tipo === "lancamento") real(emenda, a.descricao, a.valor);
  }

  const recs = ex.recebimentos ?? {};
  const recebidos = new Set<string>();
  for (const [fid, lista] of Object.entries(recs)) {
    if (!lista.length) continue;
    recebidos.add(fid);
    const nome = familiaresDo(estado).find(f => f.id === fid)?.nome ?? fid;
    for (const r of lista) real(Math.min(diaDaData(r.data), nd), `Recebido de ${nome}`, r.valor);
  }

  // pelo MÊS DE CAIXA (24/08): o gasto datado num mês já selado rola para cá, e como
  // a data dele não é um dia DESTE mês, pesa no dia 1, a mesma régua do `diaDoFato`
  // para pagamento que veio de antes
  for (const a of avulsasDo(estado)) {
    if (a.onde !== CONTA_CORRENTE || mesDeCaixa(estado, a.data) !== mi) continue;
    const dia = mesDaData(estado, a.data) < mi ? 1 : Math.min(diaDaData(a.data), nd);
    if (avulsaTickada(a, hoje)) {
      real(dia, a.descricao || "Gasto do dia", -a.valor);
    } else if (temTracejado) {
      // lançamento registrado com data à frente: ainda não saiu, mas vai sair
      plano(dia, a.descricao || "Gasto do dia", -a.valor, false);
    }
  }

  for (const m of movimentosComCaixaNoMes(estado, mi)) {
    const resgate = tipoDoMovimento(m) === "resgate";
    const dia = mesDaData(estado, m.data) < mi ? 1 : Math.min(diaDaData(m.data), nd);
    real(
      dia,
      `${resgate ? "Resgate" : "Aporte"} ${nomeDaMetaDoMovimento(estado, m)}`,
      resgate ? m.valor : -m.valor,
    );
  }

  for (const transferencia of transferenciasNoMes(estado, mi, "9999-12-31")) {
    const delta = deltaDaTransferenciaNoCaixa(estado, transferencia);
    if (!delta) continue;
    const dia = diaDoFato(estado, mi, transferencia.data, nd);
    const descricao = transferencia.descricao || "Transferência entre contas";
    if (transferencia.data <= hoje) real(dia, descricao, delta);
    else if (temTracejado) plano(dia, descricao, delta, false);
  }

  // ---- o trecho tracejado que a execução não enxerga: o resto do plano ----

  if (temTracejado) {
    for (const l of estado.linhas) {
      // Entrada órfã aceita pelo modelo da família não é compra nem estorno.
      // Não há item executável para seu canal legado de cartão: desenhar o
      // recebimento previsto uma vez, sem transformar previsão em fato.
      const orfaEmCartao = l.onde !== CONTA_CORRENTE && ehDevolucaoOrfa(estado, l);
      if (l.onde !== CONTA_CORRENTE && !orfaEmCartao) continue;
      if (orfaEmCartao && orfasAbsorvidas.has(l.id)) continue;
      const v = orfaEmCartao ? valorEfetivo(estado, l, mi) : l.valores[mi] ?? 0;
      if (!v) continue;
      const fam = l.tipo === "Entrada" ? familiarDaLinha(estado, l) : undefined;
      // valor positivo sem familiar é item executável: o laço dos itens já cuidou
      if (!orfaEmCartao && v > 0 && (l.tipo === "Saida" || fam === undefined)) continue;
      // a partir do primeiro Pix o mês do familiar vale pelo real, como na curva antiga
      if (fam !== undefined && recebidos.has(fam)) continue;
      // linha de familiar desenhada aqui é devido COM endereço: sai da conta do diluído
      if (fam !== undefined) {
        desenhadoPorFamiliar.set(fam, (desenhadoPorFamiliar.get(fam) ?? 0) + v);
      }
      const delta = l.tipo === "Entrada" ? v : -v;
      if (l.dia && l.dia >= 1) {
        const dPlan = Math.min(l.dia, nd);
        plano(dPlan, l.descricao, delta, dPlan < emenda);
      } else if (l.tipo === "Saida") {
        // estorno previsto sem dia é linha sem dia: a mesma régua dos atrasados do
        // bloco dos itens (nada de gotejo, 09/08), só que com o sinal para cima
        semDiaRestante += v;
        plano(1, l.descricao + " (sem dia)", delta, 1 < emenda);
      } else {
        plano(Math.min(28, nd), l.descricao + " (sem dia)", delta, false);
      }
    }
  }

  // O ENVELOPE NA VIVIDA (spec 08/08, "um número só"): a reserva de budget desce a
  // curva no primeiro dia do trecho que ainda falta, num degrau, porque é dinheiro
  // compromissado sem dia marcado (a régua do "nada de gotejo" de 09/08: sem data, o
  // dinheiro pode sair a qualquer momento e a curva não finge que ele espera). Sem
  // evento próprio, como o degrau do espelho: é agregado do envelope, não lançamento.
  // Aqui as avulsas são desenhadas POR INTEIRO (a da conta corrente uma a uma, a de
  // cartão dentro da fatura prevista), e até a frente C de 08/08 a parte absorvida
  // morava TAMBÉM dentro da reserva cheia, então este bloco a subtraía na mão para o
  // mesmo dinheiro não descer duas vezes. Desde a frente C quem desconta é a própria
  // `reservasDeBudgetsNoMes` (a avulsa marcada inteira sai do teto, ver
  // `reservaBudgetNoMes` em ciclo.ts): subtrair a absorvida de novo aqui descontaria
  // duas vezes e a curva terminaria ACIMA da escada. Mês sem tracejado não pesa nada:
  // pendência de mês selado é assunto do fechamento, e mês fechado nem reserva tem.
  if (temTracejado) {
    let envelope = 0;
    for (const { valor } of reservasDeBudgetsNoMes(estado, mi)) envelope += valor;
    if (envelope > 0) {
      semDiaRestante += envelope;
      porDia[emenda + 1] = (porDia[emenda + 1] ?? 0) - envelope;
    }
  }

  // O ESPELHO RESTANTE É UM DEGRAU NO ÚLTIMO PONTO DO TRACEJADO (spec 09/08, segunda
  // rodada). A primeira rodada o diluía pelos dias que faltam, e virou o bug seguinte
  // na tela do dono, em 09/08: o realizado batia com o banco ao centavo (9.404,64) e
  // dali em diante a curva subia ~18,25 POR DIA sem nada acontecer (9.711 no dia 11,
  // depois 9.729, 9.747, 9.765, 9.784). A régua dele: "a curva deveria permanecer o
  // mesmo valor até que ocorra a despesa efetivamente". O espelho não tem data
  // própria, e o último dia é quando a conta do mês se liquida: qualquer outro dia
  // seria invenção. A parte já recebida segue no realizado, nas datas reais; o resto
  // (devido menos recebido menos o que o tracejado já desenhou, clampado no zero, a
  // MESMA conta da curva diária) sobe inteiro no fim. Como o degrau mora depois da
  // emenda, a costura sólido/tracejado continua sendo o saldo esperado de hoje ao
  // centavo. Mês selado não tem degrau: pendência de mês fechado é assunto do
  // fechamento, como no envelope logo acima. O gasto sem dia obedece à régua irmã
  // desde a terceira rodada de 09/08 ("nada de gotejo"): pesa no início do tracejado,
  // pela régua dos atrasados, nunca mais diluído.
  let degrauDoEspelho = 0;
  if (temTracejado) {
    for (const c of contas) {
      const resto = c.devido - c.recebido - (desenhadoPorFamiliar.get(c.familiarId) ?? 0);
      if (resto > 0) degrauDoEspelho += resto;
    }
    if (degrauDoEspelho > 0) porDia[nd] = (porDia[nd] ?? 0) + degrauDoEspelho;
  }

  // ---- a linha: base reancorada, fatos até a emenda, plano depois dela. O drip
  // morreu em 09/08 ("nada de gotejo"): tudo que pingava aqui já mora em `porDia`,
  // no primeiro dia do tracejado, e entre eventos a curva fica reta ----

  const pontos = [baseDoMes(estado, mi)];
  for (let d = 1; d <= nd; d++) {
    pontos.push(pontos[d - 1] + (porDia[d] ?? 0));
  }

  let vale = Infinity, diaVale = 1;
  for (let d = 1; d <= nd; d++) {
    if (pontos[d] < vale) { vale = pontos[d]; diaVale = d; }
  }
  // o restante inclui a própria emenda: o fim do dia de hoje ainda é "daqui pra frente"
  let valeRestante = Infinity, diaValeRestante = emenda;
  for (let d = emenda; d <= nd; d++) {
    if (pontos[d] < valeRestante) { valeRestante = pontos[d]; diaValeRestante = d; }
  }

  eventos.sort((a, b) => a.dia - b.dia);
  return {
    pontos, nd, emenda,
    diaHoje: diaDeHoje,
    vale, diaVale, valeRestante, diaValeRestante,
    eventos, semDiaRestante, degrauDoEspelho,
  };
}
