// CICLO DO BUDGET: a virada do dia 25.
//
// Um budget pode medir o mês-calendário (padrão) ou seguir o fechamento de um cartão.
// Num cartão que fecha dia 25, o ciclo de agosto vai de 25 de julho a 24 de agosto, e é
// essa janela que a barra de consumo mede.
//
// DOIS CALENDÁRIOS, de propósito (decisão de 28/07): o CICLO de budget mede CONSUMO
// e segue só o fechamento (`cicloParaGastoEmCartao`); o MÊS-ALVO da fatura mede
// DINHEIRO e segue o VENCIMENTO (`mesAlvoParaGastoEmCartao`). Num cartão em que o
// vencimento vira o mês (fecha 25, vence 01), a compra de 28/07 pertence
// ao ciclo de agosto, mas a fatura dela fecha em 25/08 e é paga em 01/09: o dinheiro
// sai em setembro.

import { Budget, Cartao, EstadoOutliers, Linha } from "@/types/outliers";
// `valorEfetivo` alonga o ciclo consciente ciclo -> outliers -> ciclo que já existia via
// `avulsas`: é `export function`, chamada em tempo de execução, nenhum topo de módulo
// avalia nada do outro lado.
import { anoMes, diaMes, diasNoMes, mesIndexDaData, mesLabel, partesDaData, valorEfetivo } from "@/lib/outliers";
import { execucaoDoMes, mesFechado } from "@/lib/fechamento";
import {
  avulsasDo, hojeISO, totalAvulsasBudgetNoCiclo, totalAvulsasBudgetNoCicloAteHoje,
  totalAvulsasBudgetRealizadasNoCiclo,
} from "@/lib/avulsas";

export interface PontoJanela {
  /** índice de mês (0 = mesZero) */
  mi: number;
  dia: number;
}

export interface JanelaCiclo {
  inicio: PontoJanela;
  fim: PontoJanela;
  /** "25 jul a 24 ago" ou "1 a 31 de ago" */
  rotulo: string;
}

function rotulo(estado: EstadoOutliers, inicio: PontoJanela, fim: PontoJanela): string {
  const mesFim = mesLabel(estado, fim.mi, false);
  if (inicio.mi === fim.mi) return `${inicio.dia} a ${fim.dia} de ${mesFim}`;
  return `${inicio.dia} ${mesLabel(estado, inicio.mi, false)} a ${fim.dia} ${mesFim}`;
}

function janelaCalendario(estado: EstadoOutliers, mi: number): JanelaCiclo {
  const inicio = { mi, dia: 1 };
  const fim = { mi, dia: diasNoMes(estado, mi) };
  return { inicio, fim, rotulo: rotulo(estado, inicio, fim) };
}

/** Q8 (10/09): um dia nominal inexistente usa o último dia civil, sem regra bancária de dia útil. */
export function diaEfetivoNoMes(estado: EstadoOutliers, mi: number, dia: number): number {
  return Math.min(Math.max(dia, 1), diasNoMes(estado, mi));
}

/** Q4/Q5 (10/09): crédito devolve dinheiro, mas não devolve verba para gastar no budget. */
export function consumoDaLinhaNoBudget(linha: Pick<Linha, "tipo">, valor: number): number {
  return Math.max(linha.tipo === "Saida" ? valor : -valor, 0);
}

function janelaEntreFechamentos(estado: EstadoOutliers, fecha: number, fechamento: number): JanelaCiclo {
  const anterior = fechamento - 1;
  const inicio = { mi: anterior, dia: diaEfetivoNoMes(estado, anterior, fecha) };
  // A véspera vem DEPOIS de resolver o fechamento: fevereiro termina no dia 27/28,
  // e o próprio fechamento 28/29 abre só a janela seguinte (MAT-001, Q8).
  const diaFim = diaEfetivoNoMes(estado, fechamento, fecha) - 1;
  const fim = diaFim < 1
    ? { mi: anterior, dia: diasNoMes(estado, anterior) }
    : { mi: fechamento, dia: diaFim };
  return { inicio, fim, rotulo: rotulo(estado, inicio, fim) };
}

/**
 * A janela que o budget mede no mês `mi`.
 *
 * Calendário: o mês inteiro. Cartão: do dia do fechamento do mês anterior à véspera do
 * fechamento deste (fecha 25 → 25/jul a 24/ago). Duas defesas: cartão sem `fecha`
 * cadastrado ou fora da carteira cai no calendário; `fecha` no dia 1 não deixa véspera,
 * então o ciclo é o mês anterior inteiro. No mês 0 o início vive num mês VIRTUAL
 * anterior ao horizonte (mi -1): lá não existem linhas nem execução, mas a janela é a
 * verdadeira do cartão (mesZero ago, fecha 25 → "25 jul a 24 ago"), e avulsas datadas
 * de antes do mesZero entram pelo próprio dia. Sem isso, o mês 0 media o calendário e
 * a compra pós-fechamento contava em DOIS ciclos.
 */
export function janelaDoCiclo(estado: EstadoOutliers, budget: Budget, mi: number): JanelaCiclo {
  const c = budget.ciclo;
  if (!c || c.tipo === "calendario") return janelaCalendario(estado, mi);
  const cartao: Cartao | undefined = estado.cartoes.find(x => x.nome === c.cartao);
  if (!cartao?.fecha) return janelaCalendario(estado, mi);
  /**
   * QUAL CICLO O MÊS VISTO MOSTRA (08/08). A regra do dono: o budget do mês reflete a
   * fatura QUE VAI VENCER NO MÊS SEGUINTE. Num cartão que fecha 25 e vence 1, a fatura
   * que fecha em setembro vence em outubro, então a janela vista em setembro é a que
   * fecha em setembro (25/ago a 24/set), como sempre foi. Num cartão que fecha 1 e
   * vence 7, a fatura que fecha em setembro vence NO PRÓPRIO setembro: a janela vista em
   * setembro precisa ser a que fecha em OUTUBRO (1 a 30 de setembro). Sem este avanço,
   * um budget nesse cartão mostrava em setembro as compras de agosto, e as compras de
   * setembro não apareciam em lugar nenhum do mês. Vale para todo cartão com vencimento
   * no mesmo mês do fechamento; cartão sem `vence` cadastrado fica no comportamento de
   * sempre.
   */
  const cicloVisto = cartao.vence !== undefined && cartao.vence >= cartao.fecha ? mi + 1 : mi;
  return janelaEntreFechamentos(estado, cartao.fecha, cicloVisto);
}

/**
 * O ponto (mês, dia) cai dentro da janela?
 *
 * Quem chama já resolveu a POSTAGEM de compra em cartão com fechamento (real pelo
 * dia, assumida no meio da janela da fatura sem ele): aqui chega o ponto pronto.
 * Ponto sem dia sobra da conta corrente sem dia declarado e do cartão sem fechamento
 * cadastrado, e pertence ao mês de encerramento: no mês de abertura da janela conta
 * apenas o que tem dia a partir do fechamento, e no de encerramento conta o que tem
 * dia até a véspera mais tudo que não declara dia.
 */
export function dentroDaJanela(j: JanelaCiclo, mi: number, dia?: number): boolean {
  if (j.inicio.mi === j.fim.mi) {
    if (mi !== j.fim.mi) return false;
    return dia === undefined || (dia >= j.inicio.dia && dia <= j.fim.dia);
  }
  if (mi === j.inicio.mi) return dia !== undefined && dia >= j.inicio.dia;
  if (mi === j.fim.mi) return dia === undefined || dia <= j.fim.dia;
  return mi > j.inicio.mi && mi < j.fim.mi;
}

/** O mês em que a fatura da coluna `mi` FECHOU: vencimento que vira o mês recua um. */
export function mesDoFechamentoDaFatura(fecha: number, vence: number | undefined, mi: number): number {
  return vence !== undefined && vence < fecha ? mi - 1 : mi;
}

/**
 * O ponto (mês, dia) da POSTAGEM de uma compra em cartão com fechamento. A coluna
 * `mi` da linha é a fatura que paga a compra, e a janela dela é a matemática de
 * `mesAlvoParaGastoEmCartao` invertida: vencimento que vira o mês (`vence` menor que
 * `fecha`) recua um, porque a fatura paga em setembro fechou em agosto; dia no
 * fechamento ou depois pertence ao mês de abertura da janela, antes dele ao mês do
 * próprio fechamento. Q8: em mês curto, só inferimos a data quando há um único
 * candidato civil dentro dessa janela. Dia 28 pode ocorrer duas vezes na janela
 * 28/fev a 30/mar, ou nenhuma na janela 31/jan a 27/fev. Não inventamos data nem
 * movemos a coluna da fatura para resolver essa ambiguidade histórica.
 */
function postagemNoCartao(
  estado: EstadoOutliers, fecha: number, vence: number | undefined, mi: number, dia: number,
): PontoJanela | null {
  const fechamento = mesDoFechamentoDaFatura(fecha, vence, mi);
  const janela = janelaEntreFechamentos(estado, fecha, fechamento);
  const candidatos = [fechamento - 1, fechamento]
    .map(m => ({ mi: m, dia: diaEfetivoNoMes(estado, m, dia) }))
    .filter(p => dentroDaJanela(janela, p.mi, p.dia));
  return candidatos.length === 1 ? candidatos[0] : null;
}

/**
 * A postagem ASSUMIDA de uma compra em cartão SEM dia declarado: o PONTO MÉDIO da
 * janela da fatura que a coluna `mi` paga. Sem o dia, o palpite honesto e
 * determinístico é o meio; o dono preenche o dia quando quiser precisão.
 *
 * O caso que pediu isto (02/08): uma linha de um cartão que fecha 1 e vence 7, sem
 * dia, na fatura de agosto. Essa fatura fecha
 * em 01/08 e carrega compras de 01 a 31/07: a janela INTEIRA mora em julho, o meio
 * (16/07) nem é palpite, e ainda assim a linha caía no fallback antigo, o mês da
 * coluna, somando no ciclo de agosto. Num cartão que fecha 25, a fatura de agosto cobre
 * 25/06 a 24/07 e o meio (10/07) também devolve a compra ao ciclo de julho.
 */
function postagemAssumidaNaFatura(
  estado: EstadoOutliers, fecha: number, vence: number | undefined, mi: number,
): PontoJanela {
  const fechamento = mesDoFechamentoDaFatura(fecha, vence, mi);
  const abertura = fechamento - 1;
  const dias = diasNoMes(estado, abertura);
  const inicio = diaEfetivoNoMes(estado, abertura, fecha);
  const fimExclusivo = diaEfetivoNoMes(estado, fechamento, fecha);
  // Meses curtos mudam a duração da janela; o meio precisa continuar dentro dela.
  const alvo = inicio + Math.floor((dias - inicio + fimExclusivo) / 2);
  return alvo > dias
    ? { mi: fechamento, dia: Math.min(alvo - dias, diasNoMes(estado, fechamento)) }
    : { mi: abertura, dia: alvo };
}

/**
 * A varredura comum dos dois consumos. Linhas do budget cuja POSTAGEM cai dentro da
 * janela (tick com valor real manda; créditos não recompõem budget, Q4/Q5) e ajustes de
 * lançamento do mês em que o ciclo fecha. Com `soTickadas`, linha sem tick fica de
 * fora: é o modo REALIZADO (ajuste entra sempre, ele já nasce real no wizard).
 *
 * POSTAGEM (item 8 do spec 29/07; estendida a TODO ciclo em 02/08): compra em cartão
 * COM fechamento e COM dia resolve pela data real da postagem (`postagemNoCartao`),
 * seja o ciclo de fatura ou de calendário. Antes o budget de calendário lia as
 * colunas do mês, e coluna de cartão é FATURA, dinheiro de compras do ciclo passado:
 * a fatura de agosto de um cartão que fecha 25 e vence 01 carrega compras de 25/06 a
 * 24/07, e o envelope somava essa fatura velha com as compras novas do próprio agosto.
 * O dono viu na barra um consumo bem acima do teto tendo marcado bem menos no mês:
 * duas épocas no mesmo envelope, o erro conceitual do relato de 01/08. São DUAS
 * perguntas, e cada uma tem seu calendário: o CONSUMO daqui anda pelo ciclo (a compra
 * conta no mês em que foi feita). Desde04/10/2026 a RESERVA também desconta esse
 * consumo da janela e guarda seu residual no mês de pagamento, enquanto a janela
 * está aberta; `planoDoBudgetNoMes` conserva apenas a leitura histórica da coluna. O caso
 * decisivo contra deslocar a fatura inteira um mês para trás é o cartão que fecha 1 e
 * vence 7: vencimento que não vira o mês não deslocaria nada, e as compras de
 * julho dele seguiriam em agosto; a postagem resolve dia a dia e acerta qualquer
 * fechamento.
 *
 * LINHA DE CARTÃO SEM DIA (a ordem do dono, 02/08): "não quero critério diferente". A frase é UMA, para qualquer desenho de budget: fatura velha
 * não é consumo do mês, com ou sem dia. A fatura onde o valor vive determina a
 * janela em que a compra aconteceu; sem o dia exato, vale a postagem ASSUMIDA no
 * meio dessa janela (`postagemAssumidaNaFatura`). O primeiro conserto poupou o
 * budget que segue fatura ("a coluna já é a resposta"), e um print mostrou o engano:
 * as linhas sem dia do cartão que fecha 1, compras de julho, inflavam o
 * marcado do ciclo 25/07 a 24/08 num plano que COMEÇA em agosto. Para o cartão que o
 * próprio budget segue, o meio nem é palpite: a fatura F carrega exatamente as
 * compras do ciclo cujo `mesAlvo` é F, o meio da janela pertence a ela, e o
 * mapeamento fatura para ciclo sai determinístico por construção.
 */
function somaLinhasEAjustes(
  estado: EstadoOutliers, budget: Budget, j: JanelaCiclo, soTickadas: boolean,
  // CORTE DO "ATÉ HOJE" (08/08, pedido do dono): com o corte, a postagem futura não
  // conta. "Marcado no ciclo" tinha virado ruído nos meses à frente: a assinatura de
  // setembro aparecia como marcado em setembro, e ele leu, com razão, como gasto que
  // não fez ("não gastei nada ainda lá"). Compromisso futuro é papel da RESERVA.
  ate?: PontoJanela,
): number {
  let s = 0;
  for (const l of estado.linhas) {
    // O MESMO OLHO DA RESERVA (P1-5 da auditoria de 01/08): na era da etiqueta este
    // consumo casava por um critério e a reserva por outro, e a linha ligada só por
    // um deles descontava da reserva sem aparecer na barra: 0/1500 com o mercado de
    // 400 lançado ao lado. O predicado é UM só, o `ehDoBudget` do campo explícito,
    // sem voltar a ligar lançamentos por nome ou rótulo.
    if (!ehDoBudget(l, budget)) continue;
    // morta por construção desde 08/08: `ehDoBudget` só passa com o campo, então
    // entrada sem campo nem chega aqui. Fica como cinto de segurança da regra do
    // salário, para o caso de algum casamento por nome renascer um dia.
    /* v8 ignore next */
    if (l.tipo !== "Saida" && !l.budget) continue;
    const cartao = estado.cartoes.find(x => x.nome === l.onde);
    // as colunas são sempre reais (m >= 0); só a POSTAGEM pode recuar ao mês virtual
    for (const chave of Object.keys(l.valores)) {
      // a chave vem do próprio objeto: o valor sempre existe, sem caso "faltando"
      const m = Number(chave);
      const v = l.valores[m];
      if (!v) continue;
      let pMi = m;
      let pDia = l.dia === undefined ? undefined : diaEfetivoNoMes(estado, m, l.dia);
      if (cartao?.fecha !== undefined) {
        const inferida = l.dia !== undefined
          ? postagemNoCartao(estado, cartao.fecha, cartao.vence, m, l.dia)
          : null;
        // Sem data única, a coluna da fatura continua soberana. O ponto de referência
        // já usado para linha sem dia mede seu ciclo; não é uma data factual de compra.
        const p = inferida ?? postagemAssumidaNaFatura(estado, cartao.fecha, cartao.vence, m);
        pMi = p.mi;
        pDia = p.dia;
      }
      if (!dentroDaJanela(j, pMi, pDia)) continue;
      // a execução mora na coluna da linha, nunca no mês resolvido da postagem
      const tick = execucaoDoMes(estado, m).ticks[l.id];
      if (soTickadas && !tick) continue;
      // o corte poupa o TICADO: o que foi pago é fato, com a data que for. Postagem
      // datada além de hoje fica de fora; postagem SEM dia só conta quando a janela
      // inteira já passou, porque antes disso ninguém sabe se o gasto já aconteceu.
      if (ate && !tick) {
        const futura = pDia !== undefined
          ? pMi > ate.mi || (pMi === ate.mi && pDia > ate.dia)
          : j.fim.mi > ate.mi || (j.fim.mi === ate.mi && j.fim.dia > ate.dia);
        if (futura) continue;
      }
      const r = tick?.valorReal ?? v;
      s += consumoDaLinhaNoBudget(l, r);
    }
  }
  // ajuste não tem dia: pertence ao mês em que o ciclo fecha, que é o mês que o nomeia
  // (fecha dia 1 no mês 0 encerra dentro do mês virtual, que não tem execução)
  if (j.fim.mi >= 0) {
    for (const a of execucaoDoMes(estado, j.fim.mi).ajustes) {
      if (a.tipo === "lancamento" && a.budget === budget.id) s += Math.max(-a.valor, 0);
    }
  }
  return s;
}

/**
 * Consumo do PLANO na JANELA DO CICLO, a variante por ciclo do `consumoBudget`.
 * Mesmas regras de valor (tick com valor real manda; só débitos consomem verba;
 * ajuste de saída entra), varrendo as linhas pela POSTAGEM de cada valor. Budget de
 * ciclo calendário sem linha alguma em cartão com fechamento devolve exatamente o
 * mesmo número do `consumoBudget`; linha em cartão com fechamento conta no mês da
 * POSTAGEM (real pelo dia, assumida no meio da janela sem ele), e nunca no mês da
 * fatura que a paga (02/08). NÃO conta avulsas: é a base da RESERVA do ciclo
 * (`reservaBudgetNoCiclo`) e, por isso mesmo, do bolso que a absorção de avulsa gasta.
 */
export function consumoBudgetCicloPlano(estado: EstadoOutliers, budget: Budget, mi: number): number {
  return somaLinhasEAjustes(estado, budget, janelaDoCiclo(estado, budget, mi), false);
}

/**
 * Consumo TOTAL do ciclo: o plano mais as avulsas do budget que pertencem ao ciclo
 * (spec 29/07). É o número da barra de consumo. Sem dupla contagem: avulsa não é
 * linha nem ajuste, então nada dela aparece no `consumoBudgetCicloPlano`.
 */
export function consumoBudgetCiclo(estado: EstadoOutliers, budget: Budget, mi: number): number {
  return consumoBudgetCicloPlano(estado, budget, mi)
    + totalAvulsasBudgetNoCiclo(estado, budget, mi);
}

/**
 * O MARCADO ATÉ HOJE (08/08, o conceito do dono por inteiro): o que já foi lançado na
 * janela do ciclo COM DATA ATÉ HOJE, mais as avulsas já acontecidas. É o número da
 * linha "marcado até hoje" da barra: setembro fica em ZERO enquanto ele não gastar
 * nada na janela de setembro, mesmo com a assinatura recorrente agendada para o dia 7,
 * porque agendado é compromisso, e compromisso é papel da reserva, não do marcado. O
 * `consumoBudgetCiclo` cheio continua existindo para quem pergunta pelo plano inteiro
 * da janela (e para o golden, que não pode depender do relógio).
 */
export function consumoBudgetCicloAteHoje(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: string = hojeISO(),
): number {
  const p = partesDaData(hoje);
  /* v8 ignore next */
  if (!p) return consumoBudgetCiclo(estado, budget, mi);
  const { mesZero } = estado.config;
  const ate: PontoJanela = {
    mi: p.ano * 12 + (p.mes - 1) - (mesZero.ano * 12 + (mesZero.mes - 1)),
    dia: p.dia,
  };
  return somaLinhasEAjustes(estado, budget, janelaDoCiclo(estado, budget, mi), false, ate)
    + totalAvulsasBudgetNoCicloAteHoje(estado, budget, mi, hoje);
}

/**
 * A RESERVA do budget no ciclo `mi`: o que o envelope ainda guarda depois do que o
 * PLANO já marcou lá dentro (spec 30/07, item 3: "budget não é linha, nunca mais").
 * Um teto com parte já planejada reserva só a diferença; plano batendo ou passando do
 * teto, e budget sem teto, reservam ZERO: reserva nunca é negativa e nunca vira
 * crédito de sobra, o vício que as duas linhas de "Gasto livre" tinham.
 *
 * O TETO É TETO NOS DOIS SENTIDOS (01/08), e esta é a INVARIANTE da função: a reserva
 * também nunca passa por cima dele. Um envelope nunca guarda mais que o próprio teto,
 * venha o número de onde vier. O dono marcou no salário a etiqueta com o nome do dono
 * do envelope, e o plano do envelope ficou muito negativo na regra antiga de abater
 * entradas: a reserva inchou para quase dez vezes o teto, virou
 * saída sintética no `resumoMes` e afundou a linha do tempo inteira de uma vez. A
 * semântica da entrada foi consertada logo abaixo, mas a trava fica aqui de vez,
 * porque ela vale contra QUALQUER conta que ainda venha a errar para cima.
 *
 * É o MESMO número que `distribuirAvulsas` usa como bolso de absorção. Por isso a
 * base é o plano do CICLO, nunca o consumo total: a distribuição já desconta cada
 * avulsa, e descontá-la aqui gastaria essa verba duas vezes. A reserva financeira
 * do mês de pagamento é calculada separadamente em `reservaBudgetNoMes` (MAT-004-A).
 */
export function reservaBudgetNoCiclo(estado: EstadoOutliers, budget: Budget, mi: number): number {
  const teto = Math.max(budget.teto, 0);
  return Math.min(Math.max(teto - consumoBudgetCicloPlano(estado, budget, mi), 0), teto);
}

/**
 * O que o PLANO já reserva daquele budget NO MÊS, para a reserva não contar em dobro.
 *
 * Aqui a conta é por MÊS, e não pela janela do ciclo, de propósito: a reserva existe
 * para o forecast do mês, e a janela do budget que segue cartão (25 a 24) não é a
 * mesma da fatura daquele mês. Usar a janela fazia o mês pagar as compras do ciclo
 * anterior (que estão nas linhas) E reservar o teto inteiro por cima. Em 02/08 o
 * CONSUMO passou a andar pelo ciclo também no budget de calendário (ver
 * `somaLinhasEAjustes`), e esta função ficou onde estava de propósito: consumo mede
 * disciplina no ciclo, reserva mede dinheiro no mês, e a decisão de 30/07 vale para
 * a segunda pergunta.
 *
 * O vínculo é o CAMPO `budget`, via `ehDoBudget` (vínculo explícito, 08/08; a
 * migração materializou o campo em toda linha cujo casamento por nome funcionava).
 *
 * Q4/Q5 (10/09) substituem a reposição por reembolso: crédito volta ao caixa pelo
 * canal real, sem recompor budget. Esta conta desconsidera créditos para que a
 * reserva mensal não capture de novo o dinheiro devolvido. `resumoMes` e a fatura
 * continuam líquidos; o campo `budget` preserva o vínculo sem mudar essa regra.
 */
export function planoDoBudgetNoMes(estado: EstadoOutliers, budget: Budget, mi: number): number {
  // Leitura da coluna de pagamento mantida para compatibilidade e recibos legados.
  // A reserva temporal atual usa a janela de consumo, não este SUMIF (04/10/2026).
  let s = 0;
  for (const l of estado.linhas) {
    if (!ehDoBudget(l, budget)) continue;
    // PELO EFETIVO desde 08/08 (spec "um número só"): o tick com valor real manda, e é
    // isso que faz o envelope AMORTECER. A linha de 500 do envelope de 500 tickada por
    // 300 deixa o consumo em 300 e a reserva sobe para 200: saída total 500, saldo
    // parado, como o dono pediu ("entrei com a despesa atrelada, previsto continua
    // 1000"). Tickada por 600, a reserva esbarra no clamp de zero e o excesso de 100
    // vaza para o saldo na hora. Sem tick, efetivo = plano e nada muda.
    const v = valorEfetivo(estado, l, mi);
    if (!v) continue;
    s += consumoDaLinhaNoBudget(l, v);
  }
  return s;
}

/**
 * A linha carrega este budget SÓ pelo campo (spec 08/08, vínculo explícito). A etiqueta
 * vinculava pelo nome e cobrava caro: um typo de uma letra entre dois nomes parecidos
 * desligava as linhas de um deles, um salário etiquetado com o nome do dono do budget
 * quase abateu a mesada inteira, e as duas despesas do relato não
 * ligavam a nada porque nenhum dos três mecanismos concorrentes tinha sido preenchido.
 * Agora o vínculo é o seletor do editor, e `fixarVinculos` (migração) escreveu o campo
 * em toda linha cujo nome funcionava até ontem.
 */
export function ehDoBudget(l: Linha, budget: Budget): boolean {
  return l.budget === budget.id;
}

/** A reserva de um budget num mês, do jeito que o resumo do mês precisa ler. */
export interface ReservaDeBudget {
  budget: Budget;
  valor: number;
}

/**
 * Reserva temporal (regra confirmada em 04/10/2026): o residual pertence a uma
 * janela de consumo e ao pagamento futuro dessa janela. Janela já encerrada não
 * completa a fatura conhecida até o teto; compras e pagamentos conhecidos seguem
 * nas próprias datas, mesmo com a reserva liberada. Consumo em qualquer canal,
 * inclusive caixa, reduz o envelope da janela ativa, sem reabrir a janela antiga.
 * Créditos liberam caixa, mas não recompõem verba (Q4/Q5). Não há migração de cadastro.
 */
export interface ComposicaoReserva extends ReservaDeBudget {
  cicloMi: number;
  mesCaixa: number;
  janela: JanelaCiclo;
  status: "encerrado" | "ativo" | "futuro" | "mes-fechado";
  /** Valores monetários em reais, arredondados a centavos. */
  teto: number;
  comprometido: number;
  cadastroIncompleto: boolean;
}

function pagamentoNoMesSeguinte(estado: EstadoOutliers, budget: Budget): boolean {
  const nomeCartao = budget.ciclo?.tipo === "cartao" ? budget.ciclo.cartao : undefined;
  const cartao = nomeCartao === undefined ? undefined
    : estado.cartoes.find(c => c.nome === nomeCartao);
  return cartao?.fecha !== undefined && cartao.vence !== undefined;
}

function composicaoReserva(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: string,
): ComposicaoReserva {
  const completo = pagamentoNoMesSeguinte(estado, budget);
  // O ciclo visto em M alimenta a fatura de M+1 (janelaDoCiclo já resolve ambos
  // os desenhos de vencimento). Cadastro incompleto não autoriza inventar atraso.
  const cicloMi = completo ? mi - 1 : mi;
  const janela = janelaDoCiclo(estado, budget, cicloMi);
  const tetoCentavos = Math.max(Math.round(budget.teto * 100), 0);
  let consumoCentavos = Math.round(somaLinhasEAjustes(estado, budget, janela, false) * 100);
  // A data da compra é a autoridade do envelope, inclusive para caixa e outro
  // cartão. Não usar cicloDaAvulsa: seu clamp perderia o ciclo virtual anterior a 0.
  for (const a of avulsasDo(estado)) {
    if (a.budgetId !== budget.id || a.valor <= 0) continue;
    const p = partesDaData(a.data);
    const m = mesIndexDaData(estado, a.data);
    if (p && m !== null && dentroDaJanela(janela, m, p.dia)) {
      consumoCentavos += Math.round(a.valor * 100);
    }
  }
  const hojeMi = mesIndexDaData(estado, hoje);
  const hojeDia = partesDaData(hoje)?.dia;
  const depois = (p: PontoJanela) => hojeMi !== null && hojeDia !== undefined
    && (hojeMi > p.mi || (hojeMi === p.mi && hojeDia > p.dia));
  const antes = hojeMi !== null && hojeDia !== undefined
    && (hojeMi < janela.inicio.mi || (hojeMi === janela.inicio.mi && hojeDia < janela.inicio.dia));
  const status = mesFechado(estado, mi) ? "mes-fechado"
    : depois(janela.fim) ? "encerrado" : antes ? "futuro" : "ativo";
  const residual = Math.min(Math.max(tetoCentavos - consumoCentavos, 0), tetoCentavos);
  return {
    budget, cicloMi, mesCaixa: mi, janela, status, teto: tetoCentavos / 100,
    comprometido: consumoCentavos / 100,
    valor: status === "encerrado" || status === "mes-fechado" ? 0 : residual / 100,
    cadastroIncompleto: budget.ciclo?.tipo === "cartao" && !completo,
  };
}

/** Composição auditável da reserva; inclui envelopes sem residual para explicar a liberação. */
export function composicaoReservasNoMes(
  estado: EstadoOutliers, mi: number, hoje: string = hojeISO(),
): ComposicaoReserva[] {
  return estado.budgets.map(b => composicaoReserva(estado, b, mi, hoje));
}

/** Consulta pelo ciclo de consumo, inclusive pagamento além do último mês do plano. */
export function composicaoReservaDoCiclo(
  estado: EstadoOutliers, budget: Budget, cicloMi: number, hoje: string = hojeISO(),
): ComposicaoReserva {
  const mesCaixa = cicloMi + (pagamentoNoMesSeguinte(estado, budget) ? 1 : 0);
  return composicaoReserva(estado, budget, mesCaixa, hoje);
}

export function reservaBudgetNoMes(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: string = hojeISO(),
): number {
  return composicaoReserva(estado, budget, mi, hoje).valor;
}

/**
 * As reservas de TODOS os budgets no mês `mi`: a saída sintética que `resumoMes`
 * soma para que o dinheiro reservado não apareça como sobra. Budget que reserva zero
 * fica de fora da lista: linha de zero não é informação.
 */
export function reservasDeBudgetsNoMes(estado: EstadoOutliers, mi: number, hoje: string = hojeISO()): ReservaDeBudget[] {
  // A SOBRA DO ENVELOPE REVERTE NO FECHAMENTO (spec 08/08, "um número só"). Mês com
  // fechamento vigente não gera reserva: ele virou fato, e o que não foi consumido do
  // envelope é caixa, aparecendo no saldo inicial do mês seguinte pela reancoragem da
  // escada. Nas palavras do dono: "sobrou 300, volta trezentos para composição de saldo
  // inicial do próximo mês". Reaberto só reserva se a janela de consumo ainda vive.
  // A absorção de avulsas usa `reservaBudgetNoCiclo` direto e segue intacta: o bolso
  // histórico de um ciclo já fechado continua explicando as avulsas daquele ciclo.
  if (mesFechado(estado, mi)) return [];
  return composicaoReservasNoMes(estado, mi, hoje)
    .filter(r => r.valor > 0).map(({ budget, valor }) => ({ budget, valor }));
}

/**
 * Consumo REALIZADO do ciclo: só o que ACONTECEU, o preenchimento da barra do budget
 * (o planejado vira marcador). Linha da janela conta apenas quando TICKADA (valor
 * real manda; entrada tickada não recompõe); ajuste de saída do mês que fecha o ciclo
 * entra sempre (nasceu real, no wizard); avulsa entra quando tickada, cartão sempre e
 * conta corrente só com a data até `hoje` (parâmetro para os testes segurarem o relógio).
 */
export function consumoBudgetCicloRealizado(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: string = hojeISO(),
): number {
  return somaLinhasEAjustes(estado, budget, janelaDoCiclo(estado, budget, mi), true)
    + totalAvulsasBudgetRealizadasNoCiclo(estado, budget, mi, hoje);
}

/** A régua comum das duas funções de mês: fechamento sempre, vencimento quando pedido. */
function mesDoGastoEmCartao(
  estado: EstadoOutliers, cartao: string, dataDaCompra: string | Date, comVencimento: boolean,
): number {
  // Date entra pelo relógio LOCAL (getFullYear/getMonth/getDate): ler o dia pelo
  // toISOString empurraria a compra da noite para o dia seguinte em UTC, e perto
  // do fechamento isso muda a fatura inteira de ciclo.
  const [ano, mes, dia] = typeof dataDaCompra === "string"
    ? [Number(dataDaCompra.slice(0, 4)), Number(dataDaCompra.slice(5, 7)), Number(dataDaCompra.slice(8, 10))]
    : [dataDaCompra.getFullYear(), dataDaCompra.getMonth() + 1, dataDaCompra.getDate()];
  const c = estado.cartoes.find(x => x.nome === cartao);
  let absoluto = ano * 12 + (mes - 1);
  if (c?.fecha !== undefined) {
    const miDaCompra = absoluto - (estado.config.mesZero.ano * 12 + estado.config.mesZero.mes - 1);
    if (dia >= diaEfetivoNoMes(estado, miDaCompra, c.fecha)) absoluto += 1;
    if (comVencimento && c.vence !== undefined && c.vence < c.fecha) absoluto += 1;
  }
  const { mesZero } = estado.config;
  return absoluto - (mesZero.ano * 12 + (mesZero.mes - 1));
}

function limitarMesAoHorizonte(estado: EstadoOutliers, mi: number): number {
  return Math.min(Math.max(mi, 0), estado.config.totalMeses - 1);
}

/**
 * CICLO de budget a que uma compra em cartão pertence: a régua é só o FECHAMENTO.
 * Compra no dia do fechamento ou depois é do ciclo seguinte (num cartão que fecha 25,
 * a compra de 28/07 pertence ao ciclo de agosto, a janela de 25/07 a 24/08). O
 * vencimento do DINHEIRO não entra aqui; ele entra só para NUMERAR o ciclo, abaixo.
 * Cartão sem `fecha` cadastrado fica no mês da própria compra. Preso ao horizonte.
 *
 * A NUMERAÇÃO ACOMPANHA `janelaDoCiclo` (08/08): num cartão que vence no MESMO mês do
 * fechamento, o mês visto M mostra a janela que fecha em M+1, então o gasto daquela
 * janela recua um número para cair no mês visto certo. Num cartão que fecha 1 e vence
 * 7, a compra de 15/09 fecha em 01/10, e pertence ao ciclo VISTO de setembro, que é
 * onde a janela de 1 a 30/09 aparece na tela. Sem o recuo, a compra consumia um mês e
 * a janela mostrava outro, e era assim que um budget nesse cartão somava as compras de
 * agosto no mês de setembro. É esta função que o `cicloDaAvulsa` usa, e
 * o bolso de absorção (`distribuirAvulsas`) herda a mesma numeração por dentro.
 */
export function cicloParaGastoEmCartao(
  estado: EstadoOutliers, cartao: string, dataDaCompra: string | Date,
): number {
  let bruto = mesDoGastoEmCartao(estado, cartao, dataDaCompra, false);
  const c = estado.cartoes.find(x => x.nome === cartao);
  if (c?.fecha !== undefined && c.vence !== undefined && c.vence >= c.fecha) {
    bruto -= 1;
  }
  // MAT-002: limitar antes do recuo fazia a última compra mudar de ciclo ao expandir o plano.
  return limitarMesAoHorizonte(estado, bruto);
}

/**
 * Em que mês do plano o DINHEIRO de uma compra em cartão bate: o mês do VENCIMENTO da
 * fatura que a contém. Alvo = mês da compra, mais um se o dia chegou ao fechamento
 * (a compra já é da fatura seguinte), mais um se o vencimento vira o mês (`vence` <
 * `fecha`): a fatura fechada num mês só é paga no seguinte. Num cartão que fecha 25 e
 * vence 01, a compra de 28/07 entra na fatura que fecha em 25/08 e vence em 01/09, o
 * mês-alvo é setembro. Num que fecha 12 e vence 18 no mesmo mês, a compra de 14/08
 * cai direto em setembro, sem o segundo empurrão. Cartão sem `fecha` cadastrado fica
 * no mês da própria compra. Preso ao horizonte: o app não cria mês que o plano não tem.
 */
export function mesAlvoParaGastoEmCartao(
  estado: EstadoOutliers, cartao: string, dataDaCompra: string | Date,
): number {
  return limitarMesAoHorizonte(estado, mesDoGastoEmCartao(estado, cartao, dataDaCompra, true));
}

/** Data-calendário resolvida de uma postagem: o que a coluna DATA imprime. */
export interface DataPostagem {
  dia: number;
  /** 1 a 12 */
  mes: number;
  ano: number;
}

/**
 * dd/mm/aa das colunas DATA e VENCE. Sempre com o ano, mesmo no ano vigente: a coluna tem
 * uma largura só e o olho não precisa reaprender o formato quando aparece um parcelamento
 * velho no meio (pedido do dono, 30/07).
 *
 * MORA AQUI, JUNTO DO TIPO, desde 14/08. Ela nasceu privada na tabela de Lançamentos, e aí
 * a janela de conferir fatura ganhou a MESMA coluna (pedido dele: "coloque a coluna de data
 * também"). Duas telas que imprimem a mesma data lado a lado, na mesma tarefa, não podem ter
 * dois formatadores: é assim que uma passa a dizer 10/09/26 e a outra 10/09/2026 no dia em
 * que alguém mexer numa só.
 */
export function dataCurtaComAno(d: DataPostagem): string {
  return `${diaMes(d.dia, d.mes)}/${String(d.ano).slice(2)}`;
}

/** AAAA-MM-DD da postagem: a data civil que o extrato e o banco comparam. */
export function isoDaPostagem(d: DataPostagem): string {
  return `${d.ano}-${String(d.mes).padStart(2, "0")}-${String(d.dia).padStart(2, "0")}`;
}

/**
 * A data REAL da compra que a linha registra na coluna `mi` (item 8 do spec 29/07).
 *
 * A DATA DA COMPRA DIGITADA MANDA (spec 30/07): quando a linha carrega `compra`, é ela
 * que a coluna DATA imprime e por ela que o extrato ordena, igual à fatura do banco,
 * que repete a data da compra em toda parcela (e é por isso que ela pode ser de outro
 * ano). Nenhuma conta em cima disso: o vencimento continua vindo do cartão.
 *
 * Sem `compra`, tudo como sempre: linha sem dia declarado não tem data para contar
 * (null); conta corrente e cartão sem fechamento cadastrado postam no próprio mês da
 * coluna; cartão com fechamento resolve pela janela da fatura que a coluna paga (na
 * fatura de setembro de um cartão que fecha 25 e vence 01, cobrindo 25/07 a 24/08, o dia
 * 26 é 26/07 e o dia 20 é 20/08). Janela pré-horizonte funciona: `anoMes` aceita mês
 * negativo sem susto.
 */
export function dataDaCompraNaLinha(
  estado: EstadoOutliers, linha: Linha, mi: number,
): DataPostagem | null {
  if (linha.compra !== undefined) {
    const p = partesDaData(linha.compra);
    if (p !== null) return p;
  }
  if (linha.dia === undefined) return null;
  const cartao = estado.cartoes.find(x => x.nome === linha.onde);
  const p = cartao?.fecha !== undefined
    ? postagemNoCartao(estado, cartao.fecha, cartao.vence, mi, linha.dia)
    : { mi, dia: diaEfetivoNoMes(estado, mi, linha.dia) };
  if (p === null) return null;
  return { dia: p.dia, ...anoMes(estado, p.mi) };
}
