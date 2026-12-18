// PATRIMÔNIO EM ESPÉCIE (spec 31/07, item 1): o app passa a responder "quanto eu
// tenho", e não só "quanto vai sobrar".
//
// A FRONTEIRA, na voz dele: "aqui não estamos atrelando nada à tabela de lançamentos,
// apenas movimentação de saldo". Por isso este arquivo é LEITURA NOVA: nada aqui
// vira linha, entra no forecast, mexe na sobra, na fatura, no
// budget ou no P&L da família. Quem prova isso é a regra de ouro, que roda intocada.
//
// O gesto já existia: todo fechamento pergunta o saldo real da conta. Patrimônio é a
// mesma pergunta feita para as outras contas, e é por isso que o saldo mora na
// `ExecucaoMes`, junto dos ticks, e a Conta Principal continua sendo o `saldoInformado`
// de sempre, sem ninguém digitar o mesmo número duas vezes.
//
// A REGRA DE OURO DESTA SEÇÃO, que decide todo empate daqui para baixo: a mesma quantia
// nunca conta duas vezes, e nenhuma quantia desaparece. Caixinha com conta declarada é
// RECORTE do saldo dela; caixinha sem conta (ou cuja conta ainda não tem saldo
// informado) é LUGAR PRÓPRIO e entra pelo guardado, porque o dinheiro saiu da conta e
// está em algum lugar.

import { Conta, EstadoOutliers, Meta } from "@/types/outliers";
import { execucaoDoMes, saldoEsperado } from "@/lib/fechamento";
import { mesDaData } from "@/lib/avulsas";
import { deltaDoMovimento, movimentosDa, nomeDaMetaDoMovimento } from "@/lib/caixinhas";
import { SaldoDeContaCorrente, saldoPorConta } from "@/lib/contas";
import { contaInvestimentoDoMovimento, saldoDoInvestimento } from "@/lib/investimentos";
import { deltaDaTransferenciaNaConta, transferenciasNoMes } from "@/lib/transferencias";

/** Id da Conta Principal implícita: a conta que o fluxo de caixa já acompanha. */
export const ID_CONTA_PRINCIPAL = "principal";

/**
 * A Conta Principal de quem nunca abriu a tela de Patrimônio. Ela não é cadastro: é o
 * nome do que o app já acompanhava desde sempre, e existir implícita é o que garante
 * que ninguém precise cadastrar nada para o app continuar exatamente como era.
 */
const PRINCIPAL_IMPLICITA: Conta = Object.freeze({
  id: ID_CONTA_PRINCIPAL,
  nome: "Conta Principal",
  tipo: "corrente",
  moeda: "BRL",
  principal: true,
});

/**
 * Arredonda ao centavo, pelo mesmo motivo do `saldoAbertoFamiliar`: somar valores em
 * ponto flutuante deixa resíduo, e resíduo aqui faria o patrimônio fechar com uma
 * fila de noves depois da vírgula.
 */
function centavos(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * As contas do patrimônio. A Conta Principal entra na frente SEMPRE que nenhuma conta
 * cadastrada se declara a principal, e não só quando a lista está vazia: ele cadastra as
 * corretoras porque quer VER todas, e sumir com a conta que o fluxo acompanha
 * faria o patrimônio nascer menor do que ele é.
 */
export function contasDoEstado(estado: EstadoOutliers): Conta[] {
  const cadastradas = estado.contas ?? [];
  if (cadastradas.some(c => c.principal)) return cadastradas;
  return [PRINCIPAL_IMPLICITA, ...cadastradas];
}

/**
 * O CAIXA ESTÁ REPARTIDO quando ele cadastrou contas correntes de verdade e nenhuma delas
 * se declara a Principal.
 *
 * O PEDIDO DELE, com todas as letras (01/08): "a conta 'Conta Principal' está hardcoded e
 * não permite deletar para manter só as duas contas correntes segmentadas". Ele tem razão,
 * e a lixeira nunca existiu porque a Principal nunca foi cadastro: ela é o NOME do caixa
 * que o fluxo já acompanha. Só que, com as duas contas correntes cadastradas, esse caixa
 * já tem dois nomes DE VERDADE, e o terceiro só continuava na tela para o dinheiro não
 * sumir quando uma das duas está muda.
 *
 * O QUE ENTRA NO LUGAR DELA é o MESMO modelo da Visão Geral (`saldoPorConta`, lib/contas.ts):
 * as correntes cadastradas repartem o caixa e o que sobra aparece com NOME PRÓPRIO, em vez
 * de virar uma conta fantasma. Nada some e o total continua fechando, e isso não é
 * promessa: a soma dos grupos daquela lib É o consolidado, ao centavo, e é invariante
 * medida em teste. Quando as contas dele cobrem tudo, só elas ficam na tela, que é o que
 * ele pediu.
 *
 * QUEM NUNCA CADASTROU CONTA CORRENTE CONTINUA VENDO A PRINCIPAL, e isso é requisito:
 * sem contas para repartir o caixa, apagá-la deixaria a tela sem o dinheiro que o app já
 * acompanha. Quem cadastrou só contas de investimento está nesse caso, e para ele nada muda.
 *
 * CONTA CADASTRADA QUE SE DECLARA PRINCIPAL manda a leitura de volta para o modelo antigo,
 * com o recorte: ali existe uma conta que responde pelo caixa INTEIRO ao lado das que o
 * repartem, e é justamente aí que o recorte impede a mesma quantia de contar duas vezes.
 */
function caixaRepartido(estado: EstadoOutliers): boolean {
  const cadastradas = estado.contas ?? [];
  return !cadastradas.some(c => c.principal)
    && cadastradas.some(c => c.tipo === "corrente" && c.moeda !== "USD");
}

/**
 * DE ONDE VEIO O NÚMERO, e a tela é obrigada a dizer qual dos dois é:
 *
 * - `informado`: ele abriu o banco e digitou. É FATO, e fato ganha de cálculo sempre.
 * - `esperado`: a conta do próprio app (saldo inicial mais o realizado no caixa, ou
 *   âncora do investimento mais movimentos posteriores). É CÁLCULO, e cálculo com
 *   cara de extrato seria mentira.
 *
 * Misturar os dois sem rótulo é o único jeito de esta leitura enganar alguém, e é por
 * isso que a origem viaja junto do valor em vez de ficar na cabeça de quem desenha.
 */
export type OrigemDoSaldo = "informado" | "esperado";

export interface SaldoDeConta {
  saldo: number;
  /** o rendimento informado junto; AUSENTE é "não sei ainda", nunca zero */
  rendimento?: number;
  /** o mês de onde este saldo veio: é o que a tela escreve em "saldo de agosto" */
  mi: number;
  /** false quando o saldo é herdado de um mês anterior */
  doMes: boolean;
  /** fato do extrato ou projeção do plano: ver `OrigemDoSaldo` */
  origem: OrigemDoSaldo;
  /** Memória da leitura de investimento: a âncora permanece intacta no estado. */
  investimento?: { saldoBase: number; movimentacao: number; data?: string; fechamento: boolean };
}

/** O saldo informado NAQUELE mês, sem herança nenhuma. */
function saldoInformadoNoMes(
  estado: EstadoOutliers, conta: Conta, mi: number,
): { saldo: number; rendimento?: number } | undefined {
  const ex = execucaoDoMes(estado, mi);
  // A Principal tem um dono só para o saldo dela, e é o campo que o fechamento já
  // pergunta. Ler `saldosContas` aqui criaria a segunda versão do mesmo número e a
  // dúvida de em qual acreditar.
  if (conta.principal) {
    return ex.saldoInformado ? { saldo: ex.saldoInformado.valor } : undefined;
  }
  const r = ex.saldosContas?.[conta.id];
  if (!r) return undefined;
  return { saldo: r.saldo, ...(r.rendimento === undefined ? {} : { rendimento: r.rendimento }) };
}

/**
 * O saldo da conta no mês `mi`: o informado nele ou, na falta, o último informado
 * ANTES dele, dizendo de que mês veio. NUNCA EXTRAPOLA para a frente: saldo de setembro
 * não responde por agosto.
 *
 * A CONTA PRINCIPAL NUNCA APARECE VAZIA (buraco que ele achou usando a tela: "não tá
 * puxando automaticamente o saldo da conta principal, deveria trazer automaticamente,
 * não? pq a gente já preenche nas config o saldo inicial, e conforme for recebendo e
 * tals, ele vai alterando na tela de visão geral"). Sem nenhuma leitura informada, ela
 * responde com o número do próprio app, marcado como `esperado`.
 *
 * E O NÚMERO É O `saldoEsperado`, NÃO O `saldoAte` (correção dele, 01/08, com o caso na
 * mão: "conta principal tá trazendo dado falso, o saldo inicial é 2.854,60... como as
 * movimentações de pagamento/recebimento não ocorreram, esse é o valor que precisa ser
 * refletido, não 6K, que é o valor final no mês"). Ele está certo e a diferença é de
 * significado, não de arredondamento: `saldoAte` é saldo inicial mais a sobra INTEIRA do
 * mês, ou seja, conta salário que ainda não caiu e aluguel que ainda não foi pago;
 * `saldoEsperado` parte do último fechamento e soma só o que foi TICKADO. Patrimônio
 * responde "quanto eu TENHO", e o que eu tenho é o que já aconteceu. No arquivo dele,
 * com zero ticks, a diferença medida foi 3.457,12 contra 0,00.
 *
 * FATO GANHA DE CÁLCULO, e é por isso que o `esperado` só entra depois que a varredura
 * para trás não achou nada: o saldo informado no fechamento é medido no extrato, e
 * deixar o cálculo passar por cima dele seria trocar medida por conta de cabeça.
 *
 * AS OUTRAS CONTAS CONTINUAM SEM RESPOSTA quando ninguém informou nada. Investimento
 * BRL com referência conhecida soma os movimentos posteriores, sem reescrever o
 * informe. USD continua manual: sem câmbio transacional não há valor a converter.
 */
export function saldoDaContaNoMes(
  estado: EstadoOutliers, contaId: string, mi: number,
): SaldoDeConta | undefined {
  const conta = contasDoEstado(estado).find(c => c.id === contaId);
  if (!conta) return undefined;
  const investimento = saldoDoInvestimento(estado, conta, mi);
  if (investimento) {
    const { ancora, miAncora, variacao, deFechamento } = investimento;
    const calculado = deFechamento || variacao.movimentos.length > 0 || (variacao.transferencias?.length ?? 0) > 0;
    return {
      saldo: investimento.saldo, mi: miAncora, doMes: miAncora === mi,
      origem: calculado ? "esperado" : "informado",
      ...(ancora.rendimento === undefined ? {} : { rendimento: ancora.rendimento }),
      ...(calculado || ancora.data !== undefined ? { investimento: {
        saldoBase: ancora.saldo, movimentacao: variacao.valor, fechamento: deFechamento,
        ...(ancora.data === undefined ? {} : { data: ancora.data }),
      } } : {}),
    };
  }
  for (let m = mi; m >= 0; m--) {
    const informado = saldoInformadoNoMes(estado, conta, m);
    if (informado) return { ...informado, mi: m, doMes: m === mi, origem: "informado" };
  }
  if (!conta.principal) return undefined;
  return { saldo: centavos(saldoEsperado(estado, mi)), mi, doMes: true, origem: "esperado" };
}

export interface AporteLiquido {
  /** saldo menos saldo anterior: o quanto a conta subiu (ou desceu) desde a última leitura */
  variacao: number;
  /** o rendimento informado; ausente é "não sei ainda" */
  rendimento?: number;
  /** variacao menos rendimento: o que entrou DE FORA. Indefinido sem rendimento. */
  aporte?: number;
  /** de que mês veio o saldo anterior, que pode não ser o mês imediatamente atrás */
  miAnterior: number;
}

/**
 * A CONTA QUE ELE NÃO FAZ: "subiu tanto, dos quais uma parte rendeu e o resto entrou
 * de fora". O aporte líquido é `saldo - saldoAnterior - rendimento`, e é uma
 * informação que ele hoje não tem em lugar nenhum.
 *
 * RENDIMENTO AUSENTE É AUSENTE, NÃO ZERO: sem ele a variação existe mas o aporte não é
 * calculável, e a função devolve `aporte` indefinido em vez de mentir que tudo o que
 * subiu entrou de fora. Devolve nada quando não há notícia nova no mês (saldo herdado)
 * ou quando não há leitura anterior para comparar: sem as duas pontas não há variação.
 *
 * AS DUAS PONTAS PRECISAM SER FATO. Projeção contra projeção dá a sobra planejada do
 * mês, que o app já mostra em outro lugar e que ninguém aportou; fato contra projeção dá
 * a diferença entre o extrato e o plano, que é outra conta e já tem nome no fechamento.
 * Chamar qualquer uma das duas de "entrou de fora" seria inventar um movimento.
 */
export function aporteLiquido(
  estado: EstadoOutliers, contaId: string, mi: number,
): AporteLiquido | undefined {
  const atual = saldoDaContaNoMes(estado, contaId, mi);
  if (!atual?.doMes || atual.origem !== "informado") return undefined;
  const anterior = saldoDaContaNoMes(estado, contaId, mi - 1);
  if (!anterior || anterior.origem !== "informado") return undefined;
  const variacao = centavos(atual.saldo - anterior.saldo);
  const r = atual.rendimento;
  return {
    variacao,
    miAnterior: anterior.mi,
    ...(r === undefined ? {} : { rendimento: r, aporte: centavos(variacao - r) }),
  };
}

export interface CaixinhaAlocada {
  meta: Meta;
  /** o saldo composto da caixinha até o fim do mês lido */
  guardado: number;
}

/**
 * O guardado da caixinha ATÉ o fim do mês `mi`, pelos movimentos que o motor de
 * caixinhas já sabe somar (aportes mais rendimentos menos resgates). O recorte por mês
 * é o que mantém o patrimônio coerente consigo mesmo: os saldos das contas são do mês,
 * e misturá-los com um guardado de outra data faria a leitura de agosto responder com
 * dinheiro de setembro.
 */
function guardadoPorEndereco(estado: EstadoOutliers, meta: Meta, mi: number): Map<string | null, number> {
  const porEndereco = new Map<string | null, number>();
  for (const m of movimentosDa(estado, meta)) {
    if (mesDaData(estado, m.data) > mi) continue;
    const endereco = contaInvestimentoDoMovimento(estado, m);
    porEndereco.set(endereco, (porEndereco.get(endereco) ?? 0) + deltaDoMovimento(m));
  }
  return porEndereco;
}

export interface AlocacaoDeConta {
  contaId: string;
  caixinhas: CaixinhaAlocada[];
  /** quanto do saldo informado dessa conta já é caixinha */
  total: number;
}

/** Parcela dos registros cujo cadastro já foi removido; não cria uma nova meta. */
export interface CaixinhaSemCadastro {
  /** Referência original para agrupar o histórico, nunca um nome adivinhado. */
  referencia: string;
  nome: string;
  guardado: number;
  /** Endereço factual recuperável, somente quando o saldo dele já contém a parcela. */
  contaId?: string;
}

export interface AlocacaoDeCaixinhas {
  /** o RECORTE por conta: "dos R$ X da conta, R$ Y são a Reserva" */
  porConta: AlocacaoDeConta[];
  /** as caixinhas que entram no patrimônio por si, cada uma como o lugar que ela é */
  lugarProprio: CaixinhaAlocada[];
  /** soma de `lugarProprio`, sem a parcela histórica de `semCadastro` */
  totalLugarProprio: number;
  /** Histórico sem cadastro, mantido à parte; contaId identifica recorte já incluído. */
  semCadastro: CaixinhaSemCadastro[];
  totalSemCadastro: number;
  /** tudo que está guardado, recorte incluído: o "total caixinhas" que ele pediu */
  total: number;
}

/**
 * Onde mora cada caixinha, no mês `mi`.
 *
 * Duas leituras, e o que decide entre elas é se existe um saldo informado que JÁ contém
 * aquele dinheiro:
 *
 * 1. conta declarada COM saldo conhecido: RECORTE. O saldo da XP já contém a Reserva,
 *    então somá-la por fora contaria a mesma quantia duas vezes.
 * 2. sem conta declarada, ou com conta que ainda não tem saldo nenhum informado: LUGAR
 *    PRÓPRIO. Recorte precisa de saldo para recortar; sem ele, tratar a caixinha como
 *    alocação faria o dinheiro dela sumir do patrimônio. É por isso que declarar a
 *    conta depois NÃO mexe no total: enquanto aquela conta não tiver saldo informado, a
 *    caixinha continua entrando pelo guardado, exatamente como entrava. O endereço é
 *    o de cada movimento: editar a meta só direciona movimentos novos.
 *
 * A CONTA PRINCIPAL NÃO É LUGAR DE CAIXINHA (decisão dele, 31/07: o dinheiro sempre
 * sai). Meta apontando para ela, ou para uma conta que não existe mais, cai no lugar
 * próprio: dizer que a caixinha mora na Principal seria dizer que o dinheiro não saiu,
 * e o saldo informado da Principal já saiu sem ele.
 */
export function alocacaoDeCaixinhas(estado: EstadoOutliers, mi: number): AlocacaoDeCaixinhas {
  const contas = contasDoEstado(estado);
  const porConta = new Map<string, CaixinhaAlocada[]>();
  const lugarProprio: CaixinhaAlocada[] = [];
  let total = 0;
  for (const meta of estado.metas) {
    let fora = 0;
    for (const [endereco, bruto] of guardadoPorEndereco(estado, meta, mi)) {
      const guardado = centavos(bruto);
      // Negativo é diagnóstico, nunca uma parcela que pode desaparecer da soma.
      if (guardado === 0) continue;
      total += guardado;
      const conta = contas.find(c => c.id === endereco && !c.principal);
      if (!conta || !saldoDaContaNoMes(estado, conta.id, mi)) {
        fora += guardado;
        continue;
      }
      const alocada: CaixinhaAlocada = { meta, guardado };
      const atual = porConta.get(conta.id);
      if (atual) atual.push(alocada); else porConta.set(conta.id, [alocada]);
    }
    if (centavos(fora) !== 0) lugarProprio.push({ meta, guardado: centavos(fora) });
  }
  // A exclusão antiga preservava movimentos, mas retirava a meta. O dinheiro desses
  // registros continua existindo, inclusive quando o saldo é negativo. Sem cadastro
  // não há endereço de investimento a inferir: `movimento.conta` é a ORIGEM do aporte
  // ou DESTINO do resgate, e usá-la como endereço contaria outra história financeira.
  const referenciasCadastradas = new Set(estado.metas.flatMap(meta => [meta.id, meta.nome]));
  const historico = new Map<string, CaixinhaSemCadastro>();
  for (const movimento of estado.aportes) {
    if (referenciasCadastradas.has(movimento.meta) || mesDaData(estado, movimento.data) > mi) continue;
    const endereco = contaInvestimentoDoMovimento(estado, movimento);
    const conta = contas.find(c => c.id === endereco && !c.principal);
    const contaId = conta && saldoDaContaNoMes(estado, conta.id, mi) ? conta.id : undefined;
    // A referência e o endereço podem variar independentemente. Agrupar pelo par
    // preserva duas parcelas históricas sem fabricar uma meta para nenhuma delas.
    const chave = JSON.stringify([movimento.meta, contaId]);
    const parcela = historico.get(chave);
    if (parcela) parcela.guardado += deltaDoMovimento(movimento);
    else historico.set(chave, {
      referencia: movimento.meta,
      nome: nomeDaMetaDoMovimento(estado, movimento),
      guardado: deltaDoMovimento(movimento),
      ...(contaId === undefined ? {} : { contaId }),
    });
  }
  const semCadastro = [...historico.values()]
    .map(parcela => ({ ...parcela, guardado: centavos(parcela.guardado) }))
    .filter(parcela => parcela.guardado !== 0);
  const totalSemCadastro = centavos(semCadastro.reduce((s, parcela) => s + (parcela.contaId ? 0 : parcela.guardado), 0));
  for (const parcela of semCadastro) {
    if (parcela.contaId && !porConta.has(parcela.contaId)) porConta.set(parcela.contaId, []);
  }
  return {
    porConta: [...porConta].map(([contaId, caixinhas]) => ({
      contaId, caixinhas, total: centavos(caixinhas.reduce((s, c) => s + c.guardado, 0)
        + semCadastro.filter(p => p.contaId === contaId).reduce((s, p) => s + p.guardado, 0)),
    })),
    lugarProprio,
    totalLugarProprio: centavos(lugarProprio.reduce((s, c) => s + c.guardado, 0)),
    semCadastro,
    totalSemCadastro,
    total: centavos(total + semCadastro.reduce((s, p) => s + p.guardado, 0)),
  };
}

export interface ContaNoPatrimonio {
  conta: Conta;
  /** ausente quando a conta nunca teve saldo informado até `mi` */
  saldo?: SaldoDeConta;
  /** o recorte de caixinhas que já está dentro do saldo dela */
  caixinhas: CaixinhaAlocada[];
  /** soma do recorte */
  emCaixinhas: number;
  /** Movimentação registrada sem inventar o saldo absoluto da conta. */
  movimentacaoSemSaldo?: number;
}

export interface TotaisPatrimonio {
  contas: ContaNoPatrimonio[];
  /** soma dos saldos das contas em reais, JÁ SEM o recorte das correntes cadastradas */
  totalBRL: number;
  /** soma dos saldos das contas em dólar, EM DÓLAR */
  totalUSD: number;
  /** quanto das correntes cadastradas já está dentro da Principal (ver a função abaixo) */
  recorteDasCorrentes: number;
  /**
   * O RESTO DO CAIXA quando as contas correntes dele o repartem: o mesmo
   * `naoClassificado` que a Visão Geral mostra, lido do mesmo `saldoPorConta`, e por isso
   * com a mesma gramática (`restoDoSaldo` em lib/contas.ts). Pode ser negativo, e negativo
   * é informação: quer dizer que os extratos informados passam do que o app calculou.
   *
   * AUSENTE quando a Conta Principal ainda está na lista, porque aí não há divisão
   * nenhuma para sobrar resto: ela responde pelo caixa inteiro sozinha (ver `caixaRepartido`).
   */
  restoDoCaixa?: number;
  /** guardado de lugar próprio mais histórico sem cadastro (ver `alocacaoDeCaixinhas`) */
  caixinhasForaDasContas: number;
  /** todo o guardado, recorte incluído */
  totalCaixinhas: number;
  /** a cotação digitada NESTE mês; ausente, não há convertido */
  cotacao?: number;
  /** reais + dólar convertido + caixinhas de lugar próprio */
  convertido?: number;
}

/**
 * O RECORTE DAS CONTAS CORRENTES DENTRO DA PRINCIPAL, e a regra é a mesma que já vale
 * para as caixinhas: a mesma quantia nunca conta duas vezes, e nenhuma quantia
 * desaparece.
 *
 * NASCEU DE UM NÚMERO ERRADO NA TELA DELE (print de 01/08). Ele cadastrou as duas
 * contas correntes, informou as duas no fechamento, e o Patrimônio mostrou a Conta
 * Principal, as duas contas e um total que era o dobro do que ele tem, porque a soma
 * das duas contas É a Principal, ao centavo. A Principal É o caixa consolidado do plano (`saldoDaContaNoMes` devolve o
 * `saldoInformado` do mês para ela), então as contas que a repartem já estão dentro
 * dela, e somar as três é contar a mesma quantia duas vezes justo na tela em que ele
 * confere contra o banco.
 *
 * QUEM SAI DA SOMA É O RECORTE, NUNCA A PRINCIPAL, e a escolha não é simétrica. Apagar a
 * Principal e somar só as duas fecharia o mesmo total quando as duas estão informadas,
 * mas com só uma delas informada o dinheiro da outra sumiria da soma, e fazer dinheiro
 * desaparecer é pior do que a duplicata que estamos consertando. A Principal responde
 * pelo caixa inteiro em qualquer estado de preenchimento, então ela é a parcela que fica
 * de pé e o recorte é o que se retira.
 *
 * SÓ RECORTA QUEM É DA MOEDA DA PRINCIPAL: conta corrente em dólar não está dentro do
 * caixa em reais, e subtraí-la daqui misturaria as duas moedas justamente na tela que
 * existe para não misturá-las. Conta de investimento também não recorta: as corretoras
 * são dinheiro À PARTE do caixa, e não um pedaço dele.
 *
 * NÃO PRECISA PERGUNTAR SE A PRINCIPAL ESTÁ LÁ, e isso é garantia do `contasDoEstado`
 * com o `saldoDaContaNoMes`: a Principal entra sempre, implícita ou cadastrada, e sempre
 * responde com um saldo (o informado, ou o esperado do plano). Uma guarda para o caso de
 * ela faltar seria uma linha que nunca roda.
 *
 * Sem conta corrente cadastrada isto devolve zero e as duas telas mostram exatamente o
 * que mostravam, que é a promessa de sempre para quem não usa a divisão.
 *
 * MORA AQUI, E NÃO NA PÁGINA, e é o gate CC-D quem decidiu: a tela de Patrimônio e o
 * último slide da Reunião leem `totaisDoPatrimonio`, e a regra escrita em só uma delas
 * deixava a outra contando o dinheiro dele em dobro na frente da TV.
 *
 * SÓ RODA COM A PRINCIPAL NA LISTA (ver `caixaRepartido`). No caso dele a Principal saiu
 * e não há mais o que recortar: as correntes não estão DENTRO de outra linha, elas SÃO as
 * linhas, e o resto do caixa aparece com nome ao lado delas. O recorte continua de pé para
 * quem tem uma conta cadastrada que se declara a Principal, que é o único arranjo em que
 * uma linha ainda responde pelo caixa inteiro ao lado das que o repartem.
 */
function recorteDasCorrentes(contas: ContaNoPatrimonio[]): number {
  return centavos(contas.reduce(
    (s, c) => (c.conta.tipo === "corrente" && !c.conta.principal
      && c.conta.moeda !== "USD" && c.saldo
      ? s + c.saldo.saldo
      : s),
    0,
  ));
}

/**
 * O SALDO DA CONTA CORRENTE COMO O PATRIMÔNIO O ESCREVE, lido do MESMO grupo que a Visão
 * Geral mostra (`saldoPorConta`, lib/contas.ts). Duas telas, um número: era isso que ele
 * cobrou em 01/08 ("não era pra ter a conta no patrimônio e só refletir automaticamente
 * para a visão geral?").
 *
 * A ORIGEM CONTINUA SENDO DITA, e quem decide é o `informadoEm`:
 *
 * - informado NESTE mês: é o extrato, e a tela pode chamar de `informado`;
 * - informado ANTES: o número não é mais o extrato daquele mês, é ele MAIS o que foi
 *   tickado desde então. Isso é cálculo ancorado num fato, então é `esperado`, e o `mi`
 *   guarda de onde veio a âncora para a tela poder dizer;
 * - nunca informado: cálculo puro, como a Principal sem fechamento.
 *
 * Chamar o segundo caso de `informado` daria cara de extrato para uma conta do app, que é
 * exatamente o que este arquivo existe para nunca fazer.
 */
function saldoDoGrupo(grupo: SaldoDeContaCorrente, mi: number): SaldoDeConta {
  const de = grupo.informadoEm ?? mi;
  return {
    saldo: grupo.saldo,
    mi: de,
    doMes: de === mi,
    origem: grupo.informadoEm === mi ? "informado" : "esperado",
  };
}

/**
 * OS NÚMEROS DA TELA DE PATRIMÔNIO E DO ÚLTIMO SLIDE DA REUNIÃO, os dois lendo daqui
 * para não existirem duas versões da mesma conta.
 *
 * Três números que NÃO SE MISTURAM, como ele pediu: total em dólar, total em reais e o
 * patrimônio convertido. O convertido só existe com a cotação digitada NESTE mês: o app
 * é offline e não vai fingir que busca cotação, e chutar com a de outro mês seria
 * inventar o total. Cotação zero também não é cotação: converter por ela apagaria o
 * dólar dele da soma.
 *
 * O TOTAL EM REAIS TEM DUAS PARCELAS E NENHUMA SE SOBREPÕE: o CAIXA (uma vez só, seja
 * pela Conta Principal, seja pelo `saldoPorConta` que as contas dele repartem) mais os
 * INVESTIMENTOS em real, que são dinheiro à parte do caixa. É por isso que a conta
 * corrente cadastrada não entra na soma pelo saldo dela: o saldo dela já está dentro do
 * caixa, e somá-lo por fora é o print do total em dobro que abriu a CC-D.
 */
export function totaisDoPatrimonio(estado: EstadoOutliers, mi: number): TotaisPatrimonio {
  const alocacao = alocacaoDeCaixinhas(estado, mi);
  const emCaixinhas = new Map(alocacao.porConta.map(a => [a.contaId, a]));
  // o caixa repartido nas contas dele; nulo quando a Conta Principal ainda responde por
  // ele sozinha, e aí tudo segue exatamente como era (ver `caixaRepartido`)
  const caixa = caixaRepartido(estado) ? saldoPorConta(estado, mi) : null;
  const doCaixa = new Map((caixa?.contas ?? []).map(g => [g.conta.id, g]));
  const contas: ContaNoPatrimonio[] = [];
  let brutoBRL = 0, totalUSD = 0;
  for (const conta of contasDoEstado(estado)) {
    // a Principal implícita sai da lista assim que as contas dele repartem o caixa: era
    // ela a "Conta Principal" sem lixeira do print dele
    if (caixa && conta.principal) continue;
    const grupo = doCaixa.get(conta.id);
    const saldo = grupo ? saldoDoGrupo(grupo, mi) : saldoDaContaNoMes(estado, conta.id, mi);
    const r = emCaixinhas.get(conta.id);
    const conhecidas = !saldo && conta.tipo === "investimento" && conta.moeda === "BRL"
      ? Array.from({ length: mi + 1 }, (_, m) => transferenciasNoMes(estado, m))
        .flat().filter(t => t.contaOrigem === conta.id || t.contaDestino === conta.id) : [];
    contas.push({
      conta,
      caixinhas: r?.caixinhas ?? [],
      emCaixinhas: r?.total ?? 0,
      ...(saldo ? { saldo } : {}),
      ...(conhecidas.length ? { movimentacaoSemSaldo: centavos(conhecidas.reduce((s, t) => s + deltaDaTransferenciaNaConta(t, conta.id), 0)) } : {}),
    });
    // a corrente que reparte o caixa não soma por fora: o saldo dela já está no `total`
    if (!saldo || grupo) continue;
    if (conta.moeda === "USD") totalUSD += saldo.saldo; else brutoBRL += saldo.saldo;
  }
  // as correntes cadastradas já estão dentro da Principal: elas saem daqui como RECORTE,
  // e é isto que impede o caixa dele de ser contado duas vezes nas DUAS telas que leem
  // esta função (ver `recorteDasCorrentes`)
  const recorte = caixa ? 0 : recorteDasCorrentes(contas);
  const totais: TotaisPatrimonio = {
    contas,
    totalBRL: centavos(brutoBRL + (caixa ? caixa.total : -recorte)),
    totalUSD: centavos(totalUSD),
    recorteDasCorrentes: recorte,
    caixinhasForaDasContas: centavos(alocacao.totalLugarProprio + alocacao.totalSemCadastro),
    totalCaixinhas: alocacao.total,
    ...(caixa ? { restoDoCaixa: caixa.naoClassificado } : {}),
  };
  const cotacao = execucaoDoMes(estado, mi).cotacaoDolar;
  if (!cotacao) return totais;
  return {
    ...totais,
    cotacao,
    convertido: centavos(
      totais.totalBRL + totais.totalUSD * cotacao + totais.caixinhasForaDasContas,
    ),
  };
}

// ---------- o dinheiro da tela inicial do celular (Fase 1b, 11/12) ----------

/** Uma conta corrente no chip da tela inicial: o saldo dela sem o que está em caixinha. */
export interface ContaLivre {
  conta: Conta;
  /** o saldo da conta no caixa repartido, menos as caixinhas guardadas nela */
  livre: number;
  emCaixinhas: number;
}

export interface DinheiroNoInicio {
  /**
   * O DINHEIRO LIVRE (decisão dele, 11/12: caixinha só aparece em investimentos). É o
   * caixa do motor tal como ele é: o aporte numa caixinha já SAIU do caixa no dia em que
   * foi feito, então não há nada a descontar aqui. Descontar de novo seria tirar a mesma
   * caixinha duas vezes.
   */
  disponivel: number;
  contas: ContaLivre[];
  /**
   * O resto do caixa que nenhuma conta corrente explica, já sem a caixinha que mora nas
   * correntes. O extrato de uma corrente INCLUI a caixinha guardada nela, e o
   * `saldoPorConta` mostra isso como "a mais nas contas"; aqui a caixinha sai do chip
   * da conta e vai para `investimentos`, então ela sai do resto também. Invariante:
   * a soma dos `livre` mais este resto é o `disponivel`, ao centavo.
   */
  naoClassificado: number;
  /**
   * Investimentos e caixinhas em reais: contas de investimento pelo saldo delas (a
   * caixinha que mora numa delas já está dentro desse saldo), mais as caixinhas das
   * correntes, mais as guardadas fora de qualquer conta.
   */
  investimentos: number;
  /** contas de investimento em dólar, em dólar; nunca somado ao real */
  investimentosUSD: number;
  /**
   * Quanto os investimentos em reais andaram no mês, pela diferença dos saldos
   * informados (`aporteLiquido`). Só existe quando TODA conta de investimento em reais
   * tem leitura neste mês e numa anterior: com uma faltando, a soma seria parcial e
   * pareceria inteira. Hoje o saldo é digitado; na Fase 4 ele chega pelo Pluggy e esta
   * mesma leitura passa a existir todo mês.
   */
  variacaoInvestimentos?: number;
}

export function dinheiroNoInicio(estado: EstadoOutliers, mi: number): DinheiroNoInicio {
  const caixa = saldoPorConta(estado, mi);
  const totais = totaisDoPatrimonio(estado, mi);
  // a mesma alocação que o patrimônio usa; conta sem caixinha simplesmente não está nela
  const guardado = new Map(alocacaoDeCaixinhas(estado, mi).porConta.map(a => [a.contaId, a.total]));

  let nasCorrentes = 0;
  const contas: ContaLivre[] = caixa.contas.map(g => {
    const emCaixinhas = guardado.get(g.conta.id) ?? 0;
    nasCorrentes += emCaixinhas;
    return { conta: g.conta, livre: centavos(g.saldo - emCaixinhas), emCaixinhas };
  });

  let investidoBRL = 0, investidoUSD = 0, variacao = 0, comLeitura = 0;
  let variacaoCompleta = true;
  for (const c of totais.contas) {
    if (c.conta.tipo !== "investimento" || !c.saldo) continue;
    if (c.conta.moeda === "USD") {
      investidoUSD += c.saldo.saldo;
      continue;
    }
    investidoBRL += c.saldo.saldo;
    comLeitura++;
    const v = aporteLiquido(estado, c.conta.id, mi);
    if (v) variacao += v.variacao;
    else variacaoCompleta = false;
  }

  return {
    disponivel: caixa.total,
    contas,
    naoClassificado: centavos(caixa.naoClassificado + nasCorrentes),
    investimentos: centavos(investidoBRL + nasCorrentes + totais.caixinhasForaDasContas),
    investimentosUSD: centavos(investidoUSD),
    ...(comLeitura > 0 && variacaoCompleta ? { variacaoInvestimentos: centavos(variacao) } : {}),
  };
}
