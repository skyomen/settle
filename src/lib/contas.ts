// O SALDO SEPARADO POR CONTA CORRENTE (spec 01/08).
//
// O pedido dele: mostrar separado o que está em cada conta corrente, porque assim fica
// mais fácil gerenciar o próprio lado e conferir se está tudo certo ao pagar as contas.
// São DUAS CONTAS DE VERDADE, cada salário caindo na sua, e cada um pagando um conjunto.
//
// A REGRA QUE DECIDE TODO EMPATE DAQUI PARA BAIXO: a divisão é uma LENTE por cima do
// consolidado, NUNCA uma segunda fonte de verdade. `config.saldoInicial` continua sendo
// o total que o motor lê, `saldoEsperado` continua respondendo exatamente o que já
// respondia, e este arquivo só REPARTE aquele mesmo número. Daí a invariante que o gate
// mede: a soma dos grupos é `saldoEsperado(estado, mi)` ao centavo, em todos os meses do
// horizonte. Quando ela não fecha, quem está errado é este arquivo, nunca o motor.
//
// A INVARIANTE NÃO É CALCULADA POR SUBTRAÇÃO, e isso é decisão, não descuido: seria
// trivial definir o "não classificado" como `total menos a soma das contas` e a soma
// fecharia sempre, inclusive com a repartição errada. Aqui cada grupo é somado pelas
// próprias parcelas, e é por isso que a invariante ainda é um TESTE em vez de uma
// tautologia. Quando a conciliação entra por cima do cálculo (ver `conciliar`), o que muda
// de grupo é TRANSFERIDO, nunca recalculado: a soma continua sendo a mesma de antes, e a
// invariante continua tendo o que provar.
//
// NADA É ADIVINHADO. Não existe neste arquivo uma linha sequer que leia descrição,
// ou categoria para deduzir a conta: um salário com o nome dele na descrição fica sem
// conta até ELE marcar. Adivinhar pelo nome foi exatamente o que quase estourou o
// budget dele na despersonalização, e a spec proíbe com todas as letras.
//
// A SEMÂNTICA DO SALDO É A DO `saldoEsperado`, e nasceu de um erro: o comentário do
// `saldoDaContaNoMes` em lib/patrimonio.ts conta a história inteira, de quando ele pegou
// o app dizendo um saldo bem maior do que o da conta. Saldo é o que JÁ ACONTECEU (o inicial mais o que
// foi TICKADO), nunca a sobra que o mês ainda promete. O app não mente de novo, agora
// por conta.
//
// E FATO GANHA DE CÁLCULO EM QUALQUER MÊS, correção dele com print nas duas telas: o
// Patrimônio mostrava as duas contas com o saldo informado no fechamento do mês EM
// EXECUÇÃO, e a Visão Geral mostrava as duas em R$ 0,00 com o total inteiro no "não
// classificado". A pergunta dele foi a certa: "não era pra
// ter a conta no patrimônio e só refletir automaticamente para a visão geral?". Era. A
// reancoragem já existia, mas só valia em mês FECHADO, então o extrato que ele acabou de
// digitar era ignorado justo no mês que ele está vivendo.
//
// INFORMAR É PONTO DE PARTIDA, NÃO RETRATO DO FIM DO MÊS, e é a decisão dele de 01/08,
// escolhida entre três opções, depois de pegar o app pagando as contas de agosto: "quando
// eu lanço os pagamentos, não está reduzindo automaticamente da conta, está indo para
// 'a mais nas contas'". Ele tinha razão de novo, e a culpa era da correção anterior: fazer
// o extrato mandar em qualquer mês foi certo, mas ele era aplicado DEPOIS do que o mês
// moveu, como se fosse a foto do fim do mês. A conta congelava na foto e cada pagamento
// marcado dali para a frente vazava inteiro para o resto.
//
// O MODELO PASSA A SER O DA CONCILIAÇÃO BANCÁRIA: informar quer dizer "a conta está nisto
// AGORA". O app guarda a DIFERENÇA entre o que ele informou e o que ele mesmo calculava
// naquele instante, e segue dali. A conta vira, então, saldo inicial dela mais os
// movimentos classificados dela mais as conciliações dela até o mês lido. Ver `conciliar`,
// que também explica por que a diferença é congelada na gravação e nunca derivada na
// leitura.

import { Avulsa, Conta, EstadoOutliers, ExecucaoMes, Linha, CONTA_CORRENTE } from "@/types/outliers";
import {
  FechamentoAnterior, ItemExecutavel, execucaoDoMes, itensExecutaveis, mesDeCaixa,
  realizadoDoItem, saldoEsperado, ultimoFechamento,
} from "@/lib/fechamento";
import { avulsaTickada, avulsasDo } from "@/lib/avulsas";
import { movimentosComCaixaNoMes, tipoDoMovimento } from "@/lib/caixinhas";
import { aReceberDoMes, recebimentosDoMes } from "@/lib/familia";
import { ajusteDasTransferenciasAposInforme, referenciaDasTransferenciasNoSaldo, transferenciasNoMes } from "@/lib/transferencias";
import { dataPadraoDoSaldo, referenciaDoSaldoInvestimento, validarInformeDeSaldo } from "@/lib/investimentos";

/**
 * Arredonda ao centavo, pelo mesmo motivo do patrimônio e da `diferenca` do fechamento:
 * somar dezenas de valores em ponto flutuante deixa resíduo, e é justamente ao centavo
 * que a invariante é medida.
 */
function centavos(v: number): number {
  return Math.round(v * 100) / 100;
}

// ---------- de qual conta o dinheiro sai ----------

/**
 * As contas correntes CADASTRADAS, e a Conta Principal implícita não é uma delas.
 *
 * Ela nunca foi cadastro: é o nome do que o app já acompanhava desde sempre
 * (`contasDoEstado` em lib/patrimonio.ts). Promovê-la a grupo daria, para quem nunca
 * cadastrou nada, um card com "Conta Principal R$ 0,00" ao lado do saldo de verdade, e
 * a spec pede o contrário: sem cadastro nenhum, um grupo só, idêntico ao de hoje. O
 * papel dela aqui é o "não classificado", que é exatamente o resto do consolidado.
 *
 * Conta de investimento fica de fora porque a divisão é do CAIXA: as corretoras dele
 * não pagam boleto e não têm o que repartir.
 *
 * E O CAIXA É EM REAIS, então conta corrente em dólar também fica de fora: ela não é um
 * pedaço de um consolidado em real, e deixá-la entrar aqui poria um saldo em dólar dentro
 * de uma coluna que soma R$. A regra já estava escrita no patrimônio ("só recorta quem é
 * da moeda da Principal"); ela passa a morar aqui, que é de onde as duas telas leem.
 */
export function contasCorrentes(estado: EstadoOutliers): Conta[] {
  return (estado.contas ?? []).filter(c => c.tipo === "corrente" && c.moeda !== "USD");
}

/** A conta que paga a fatura do cartão de nome `onde`; indefinida se não há declaração. */
export function contaDoCartao(estado: EstadoOutliers, onde: string): string | undefined {
  return estado.cartoes.find(c => c.nome === onde)?.conta;
}

/**
 * De qual conta corrente sai o dinheiro da linha: a declarada NA LINHA e, quando a
 * linha é de cartão, a declarada NO CARTÃO que paga a fatura. Nenhuma das duas, nenhuma
 * conta, e a linha vai para o "não classificado".
 *
 * A DA LINHA GANHA da do cartão de propósito: o caso é o gasto de um familiar lançado no
 * cartão dele. Herdar é o atalho que resolve a maioria das linhas com poucas escolhas,
 * não uma lei.
 */
export function contaDaLinha(estado: EstadoOutliers, linha: Linha): string | undefined {
  return linha.conta ?? contaDoCartao(estado, linha.onde);
}

/** A mesma regra da linha, para o lançamento que já aconteceu. */
export function contaDaAvulsa(estado: EstadoOutliers, avulsa: Avulsa): string | undefined {
  return avulsa.conta ?? contaDoCartao(estado, avulsa.onde);
}

/** O palpite de onde o Pix do familiar caiu, com o aviso de quando ele é duvidoso. */
export interface SugestaoDeConta {
  /** a conta que responde pela MAIOR parte do devido do familiar no mês */
  conta?: string;
  /** o familiar deve por mais de uma conta neste mês: a tela avisa, discreta */
  ambiguo: boolean;
  /**
   * AS CONTAS EM QUE ELE DEVE NESTE MÊS, da maior devida para a menor. Viajam junto
   * porque a frase do aviso as CITA pelo nome ("<familiar> deve pela <conta> e pela
   * <conta> neste mês"), e refazer essa soma na tela seria a mesma conta escrita em dois
   * lugares: um dia só um dos dois mudaria.
   */
  contas: string[];
}

/**
 * DE QUAL CONTA SAIU O GASTO QUE ELE ESTÁ DEVOLVENDO (spec 03/08).
 *
 * O QUE ELE PEGOU: o recebimento de um familiar estava caindo como 'a classificar'. O
 * Pix do familiar entrava no caixa consolidado sem dizer em que conta
 * caiu, então o dinheiro voltava para o bolo e a conta que tinha pago o gasto continuava
 * baixa. A tela pergunta agora, e esta função é quem chega com a resposta pronta.
 *
 * ISTO NÃO É ADIVINHAR, e a diferença importa por causa da lei do cabeçalho: não se lê
 * aqui uma descrição nem uma categoria. Lê-se a conta que PAGOU o gasto do
 * familiar, que é um fato que ele mesmo declarou, e o número volta pelo caminho por onde
 * saiu. Além disso a função só SUGERE: ela pré-preenche um campo que ele confirma, e
 * nunca grava sozinha.
 *
 * CARTÃO VIRA A CONTA QUE PAGA A FATURA, NUNCA O CARTÃO, e este é o caso dele: o gasto do
 * familiar foi num cartão, mas quem pagou a fatura foi uma das contas correntes, então é
 * para essa conta que o Pix volta. É exatamente o `contaDaLinha` da ida, reusado na volta, e é por isso
 * que a sugestão mora neste arquivo e não em lib/familia.ts: aqui é a casa da regra, e a
 * volta do import fecharia um ciclo (`contas` já lê `familia`).
 *
 * OS ITENS SÃO OS DE `aReceberDoMes`, o MESMO conjunto que a tela Família desenha na
 * frente dele: a sugestão não pode discordar do que ele está vendo enquanto decide.
 *
 * O QUE A FUNÇÃO NÃO FAZ:
 * - não desempata no escuro: devido exatamente igual em duas contas devolve conta nenhuma
 * - não sugere conta que a divisão ignora (apagada, de investimento, em dólar): mandar o
 *   Pix para lá seria oferecer um destino de onde o dinheiro some da soma
 * - não confunde ausência com dúvida: familiar sem item no mês não é ambíguo, é vazio
 */
export function contaSugeridaDoRecebimento(
  estado: EstadoOutliers, mi: number, familiarId: string,
): SugestaoDeConta {
  const conta = aReceberDoMes(estado, mi).find(c => c.familiar.id === familiarId);
  if (!conta) return { ambiguo: false, contas: [] };

  const daLinha = new Map(estado.linhas.map(l => [l.id, contaDaLinha(estado, l)]));
  const grupos = new Set(contasCorrentes(estado).map(c => c.id));
  const devidoPorConta = new Map<string, number>();
  for (const item of conta.itens) {
    // uma resposta só para as duas ausências: linha sem conta resolvida e conta que não é
    // grupo da divisão não votam, em vez de votarem num destino que a tela não mostra
    const id = daLinha.get(item.linhaId);
    if (id === undefined || !grupos.has(id)) continue;
    devidoPorConta.set(id, (devidoPorConta.get(id) ?? 0) + item.valor);
  }

  const ordenado = [...devidoPorConta].sort((a, b) => b[1] - a[1]);
  if (ordenado.length === 0) return { ambiguo: false, contas: [] };
  const contas = ordenado.map(([id]) => id);
  const ambiguo = ordenado.length > 1;
  if (ambiguo && ordenado[1][1] === ordenado[0][1]) return { ambiguo, contas };
  return { conta: ordenado[0][0], ambiguo, contas };
}

// ---------- o saldo repartido ----------

export interface SaldoDeContaCorrente {
  conta: Conta;
  /** o que a tela mostra: o `calculado` mais as conciliações dela até este mês */
  saldo: number;
  /**
   * O CÁLCULO DO APP SOZINHO, sem a conciliação DESTE mês por cima: o saldo inicial dela
   * mais o que já foi TICKADO nela (mais as conciliações de meses anteriores, que já
   * viraram o ponto de partida). Viaja junto por dois motivos: é ele que o fechamento
   * mostra em "o Settle conta X aqui", e é dele que a conciliação é medida na hora de
   * gravar (ver `conciliacaoAoInformar`). Trocar aquele número pelo informado faria o
   * passo devolver de volta o que ele acabou de digitar, e ele confere justamente para
   * achar a diferença entre os dois.
   */
  calculado: number;
  /**
   * De que mês veio a conciliação que ancora este número; ausente é cálculo puro.
   * Mesma ideia do `mi` do `saldoDaContaNoMes` (lib/patrimonio.ts): quem lê tem direito
   * de saber se está olhando um número ancorado num extrato ou uma conta do app.
   */
  informadoEm?: number;
  /**
   * TEM EXTRATO GRAVADO SEM CONCILIAÇÃO, e é o caso legado: saldos informados antes de a
   * conciliação existir, no arquivo dele agora. A divisão não os usa (ver `conciliar`) e
   * a tela pede um informe novo, uma vez só. Ausente é o normal.
   */
  semConciliacao?: boolean;
}

export interface SaldoPorConta {
  /** um grupo por conta corrente cadastrada, na ordem do cadastro */
  contas: SaldoDeContaCorrente[];
  /**
   * O RESTO DO CONSOLIDADO, e é honestidade, não sobra técnica: a parte do saldo inicial
   * que ainda não foi atribuída (`config.saldoInicial` menos a soma das contas) mais tudo
   * que se moveu sem conta declarada. É melhor ele ver o que falta do que ver uma divisão
   * bonita e errada.
   *
   * PODE SER NEGATIVO, e negativo é informação, não erro: quer dizer que as contas somam
   * MAIS do que o consolidado, ou porque ele informou extratos maiores do que o app
   * calculou, ou porque os saldos iniciais por conta passam do `config.saldoInicial`.
   * Esconder isso (num `Math.max(0, ...)`, por exemplo) faria a soma da tela parar de
   * fechar no total, que é exatamente o que ele confere aqui. A tela diz o que o sinal
   * significa em vez de sumir com ele (ver `DivisaoDoSaldo` em pages/HomePage.tsx).
   */
  naoClassificado: number;
  /** `saldoEsperado(estado, mi)` ao centavo: a soma dos grupos acima é este número */
  total: number;
}

export interface RestoDoSaldo {
  /** há resto a mostrar: abaixo de meio centavo não há o que dizer */
  visivel: boolean;
  /** o app tem dinheiro que ainda não sabe de qual conta é */
  falta: boolean;
  /** as contas somam MAIS do que o total calculado */
  aMais: boolean;
  /** o nome da linha na tela */
  rotulo: string;
}

/**
 * COMO O RESTO SE CHAMA, e as duas telas que o mostram leem daqui.
 *
 * O MESMO NÚMERO TEM DOIS SENTIDOS, E CADA UM TEM O SEU NOME:
 *
 * - POSITIVO: o app tem dinheiro que ainda não sabe de qual conta é. Segue sendo "não
 *   classificado", a palavra da spec, e existe trabalho a fazer nos Lançamentos.
 * - NEGATIVO: as contas somam MAIS do que o total calculado, porque os extratos que ele
 *   informou passam do que o app contou. Chamar isso de "não classificado" cobraria um
 *   trabalho que não existe e esconderia o que a linha diz de verdade, então o rótulo
 *   vira "a mais nas contas".
 *
 * MEIO CENTAVO É O LIMIAR, o mesmo do `fmtBRLcent`: abaixo dele a linha sairia
 * "R$ 0,00" e cobraria um trabalho que já foi feito.
 *
 * MORA AQUI, E NÃO EM CADA TELA, porque agora são duas. A Visão Geral escreveu esta
 * gramática primeiro; desde que a Conta Principal fantasma saiu do Patrimônio, é o mesmo
 * resto do mesmo `saldoPorConta` aparecendo nas duas, e a regra escrita duas vezes é a
 * que um dia sai diferente numa delas.
 */
export function restoDoSaldo(naoClassificado: number): RestoDoSaldo {
  const falta = naoClassificado >= 0.005;
  const aMais = naoClassificado <= -0.005;
  return {
    visivel: falta || aMais,
    falta,
    aMais,
    rotulo: falta ? "não classificado" : "a mais nas contas",
  };
}

/** Grupo em construção: o `saldo` ainda vai sendo somado movimento a movimento. */
type Grupo = SaldoDeContaCorrente;

/** Joga `valor` na conta declarada; sem conta conhecida, no "não classificado". */
type Somar = (contaId: string | undefined, valor: number) => void;

/** A conta de cada linha do plano, resolvida uma vez para todos os meses da varredura. */
type ContaDeCadaLinha = Map<string, string | undefined>;

/**
 * DE ONDE CADA GRUPO PARTE.
 *
 * Sem fechamento nenhum antes de `mi`, do saldo inicial declarado no cadastro da conta,
 * como o consolidado parte de `config.saldoInicial`.
 *
 * DEPOIS DE UM FECHAMENTO, a divisão RECOMEÇA junto com o consolidado, e por isso ela se
 * lê a si mesma no mês fechado: o `saldoEsperado` volta a contar a partir do saldo final
 * daquele mês, e deixar cada conta ancorada no saldo inicial do mês zero faria a divisão
 * envelhecer sozinha a cada fechamento, com a defasagem inteira caindo no "não
 * classificado" sem nada para classificar.
 *
 * O EXTRATO DO MÊS FECHADO NÃO PRECISA SER LIDO AQUI, e não é esquecimento: a leitura do
 * mês fechado é a própria `saldoPorConta`, que já conciliou nele (ver `conciliar`).
 * Repetir a regra neste ponto seria escrevê-la em dois lugares, e um dia só um dos dois
 * mudaria.
 */
function gruposIniciais(estado: EstadoOutliers, base: FechamentoAnterior | null): Grupo[] {
  if (!base) {
    return contasCorrentes(estado).map(c => {
      const saldo = c.saldoInicial ?? 0;
      return { conta: c, saldo, calculado: saldo };
    });
  }
  // cópia rasa porque a varredura MUTA o grupo: o resultado da leitura do mês fechado é
  // de quem chamou, e mexer nele daqui seria estragar a resposta de outro mês.
  // FECHAR SELA A COBRANÇA (decisão dele, 24/08: "já tá batido"): a marca de saldo
  // legado sem conciliação não atravessa um fechamento. O que ficou para trás foi
  // aceito no ritual, e o mês novo parte do cálculo honesto sem pedir de novo um
  // informe que o dono deu por encerrado. O valor não muda um centavo: só a marca.
  return saldoPorConta(estado, base.mi).contas.map(g => ({ ...g, semConciliacao: undefined }));
}

/**
 * A CONCILIAÇÃO DO MÊS `mi` ENTRANDO NAS CONTAS, e é a decisão dele de 01/08.
 *
 * O QUE ELE PEGOU: depois de informar os dois extratos, ele marcou mais três pagamentos e
 * a conta não se mexeu. "Quando eu lanço os pagamentos, não está reduzindo
 * automaticamente da conta, está indo para 'a mais nas contas'. Tentei reaplicar o
 * pagamento, mesmo assim está classificando errado". O que ele acabara de pagar tinha
 * ido inteiro para o resto, com o sinal trocado.
 *
 * POR QUE ACONTECIA: a versão anterior fazia `g.saldo = informado.saldo` aqui, DEPOIS de o
 * mês inteiro ter sido repartido. Isso trata o extrato como retrato do FIM do mês, que é o
 * que ele é no fechamento, e não é o que ele é no meio de agosto. A conta ficava presa na
 * foto do momento em que ele digitou, e cada pagamento posterior escorria para o resto.
 *
 * O QUE PASSA A VALER: informar é PONTO DE PARTIDA, no modelo da conciliação bancária.
 * Informar quer dizer "a conta está nisto AGORA": no instante da gravação o app mede a
 * diferença entre o que ele informou e o que ele mesmo calculava, e CONGELA aquele número
 * (ver `conciliacaoAoInformar`, chamado pelo `setSaldoConta` em contexts/OutliersContext.tsx).
 * Aqui a conciliação só é SOMADA ao que a conta já tinha, então cada pagamento marcado
 * depois desce dela de verdade:
 *
 *     informa I · o app calculava C · conciliação congelada I - C
 *     paga P na conta → (C - P) + (I - C) = I - P, e o resto segue em 0,00
 *
 * DERIVAR A DIFERENÇA AQUI NÃO FUNCIONA, e isto é matemática, não gosto: `informado menos
 * calculado_agora`, somado ao calculado, devolve `informado` de novo, seja qual for o
 * calculado. Ou seja, reproduz EXATAMENTE o congelamento que estamos consertando, porque o
 * calculado já desceu junto com os pagamentos. Por isso a conciliação nasce gravada e não
 * lida, e por isso existe um teste que mede a igualdade das duas contas lado a lado.
 *
 * INFORMAR DE NOVO SUBSTITUI a conciliação daquele mês, e pousa a conta exatamente no novo
 * valor: o `calculado` do segundo informe já traz dentro dele as conciliações dos meses
 * anteriores, e a do próprio mês é a que está sendo trocada.
 *
 * O QUE ENTRA NA CONTA SAI DO RESTO, sempre: a conciliação é TRANSFERIDA do não
 * classificado, então a soma dos grupos não muda de uma linha para a outra e a invariante
 * segue tendo o que provar. O consolidado não sente nada: conciliar é da divisão, não do
 * caixa, e o saldo esperado do plano não pode se mexer porque ele digitou um extrato.
 *
 * SALDO GRAVADO SEM CONCILIAÇÃO É LEGADO, e não ancora nada. É o arquivo dele agora: os
 * extratos foram gravados antes desta regra existir e a diferença correta daquele instante
 * não dá mais para recuperar (é a mesma matemática de dois parágrafos acima). Inventar uma
 * conciliação retroativa seria congelar a conta de novo, com um número que ninguém mediu,
 * então a conta mostra o cálculo honesto do app, o grupo sai marcado com `semConciliacao`
 * e a tela pede um informe novo, uma vez só.
 *
 * CONTA QUE NÃO É GRUPO É IGNORADA (conta apagada, conta de investimento, id nenhum): o
 * valor dela nem entra, em vez de virar um saldo órfão.
 *
 * Devolve o quanto o resto tem que absorver.
 */
function conciliar(estado: EstadoOutliers, mi: number, grupos: Grupo[]): number {
  const informados = execucaoDoMes(estado, mi).saldosContas;
  if (!informados) return 0;
  let transferido = 0;
  for (const g of grupos) {
    const informado = informados[g.conta.id];
    if (!informado) continue;
    if (informado.conciliacao === undefined) {
      // o informe mais recente é que responde pelo aviso: assim que ele informar de novo,
      // a marca cai sozinha em vez de cobrar para sempre um trabalho já feito
      g.semConciliacao = true;
      continue;
    }
    g.saldo += informado.conciliacao;
    transferido -= informado.conciliacao;
    g.informadoEm = mi;
    g.semConciliacao = undefined;
  }
  return transferido;
}

/**
 * A DIFERENÇA A CONGELAR quando ele informa `informado` na conta `contaId`, no mês `mi`.
 *
 * Mora aqui, e não no contexto, porque é a outra metade da regra do `conciliar`: as duas
 * medem a mesma diferença contra o mesmo `calculado`, e escrever uma delas na camada de
 * cima é o jeito conhecido de um dia elas discordarem.
 *
 * INDEFINIDO PARA QUEM NÃO É GRUPO da divisão (corretora, conta em dólar):
 * elas não repartem o caixa em reais, não têm `calculado` nenhum aqui e continuam
 * gravando só o saldo que ele digitou, como sempre fizeram.
 */
export function conciliacaoAoInformar(
  estado: EstadoOutliers, mi: number, contaId: string, informado: number,
): number | undefined {
  const g = saldoPorConta(estado, mi).contas.find(x => x.conta.id === contaId);
  return g === undefined ? undefined : centavos(informado - g.calculado);
}

/** Como o `aplicarImportacaoExtrato`: com erro, o MESMO estado volta, intocado. */
export interface ResultadoDoInforme { ok: boolean; estado: EstadoOutliers; erro?: string }

/**
 * INFORMAR O SALDO DE UMA CONTA no mês `mi`: o que o dono faz ao digitar o extrato, e o que
 * o motor do banco faz com o saldo lido (Fase 4, §1.8). Morava no `setSaldoConta` do
 * contexto; desceu para cá para os dois caminhos serem um só, e o contexto passou a chamar
 * esta função.
 *
 * INFORMAR É PONTO DE PARTIDA (decisão dele de 01/08): a diferença contra o que o app
 * calcula é medida e CONGELADA aqui, no instante da gravação (`conciliacaoAoInformar`), e
 * dali para a frente cada pagamento marcado desce da conta. Medida contra o estado de agora,
 * que já inclui a conciliação anterior desta conta: é o que faz o segundo informe pousar
 * exatamente no novo valor em vez de somar duas.
 *
 * `agora` carimba o `saldoInformado` da Principal; o motor passa a hora da leitura do banco.
 */
export function informarSaldoConta(
  estado: EstadoOutliers, mi: number, contaId: string, saldo: number,
  { rendimento, dataReferencia, confirmacoesTransferencias, agora = new Date().toISOString() }: {
    /** em branco fica em branco: "não sei ainda" não é zero */
    rendimento?: number;
    dataReferencia?: string;
    confirmacoesTransferencias?: Record<string, boolean>;
    agora?: string;
  } = {},
): ResultadoDoInforme {
  const erro = validarInformeDeSaldo(estado, mi, contaId, saldo, rendimento, dataReferencia);
  if (erro) return { ok: false, estado, erro };
  // a execução do mês nasce aqui se ainda não existir, nova e não a vazia congelada
  const ex: ExecucaoMes = estado.execucoes[mi] ?? { ticks: {}, ajustes: [] };
  const comExecucao = (mudanca: Partial<ExecucaoMes>): EstadoOutliers =>
    ({ ...estado, execucoes: { ...estado.execucoes, [mi]: { ...ex, ...mudanca } } });
  // validada a conta, a ausência no cadastro só pode ser a Principal implícita
  const conta = estado.contas?.find(c => c.id === contaId);
  // A CONTA PRINCIPAL NÃO GANHA CAMPO PARALELO: o saldo dela é o `saldoInformado`
  // que o fechamento já pergunta desde sempre. Gravar o mesmo número em dois
  // lugares seria pedir duas vezes e ainda ter que escolher em qual acreditar.
  if (!conta || conta.principal) return { ok: true, estado: comExecucao({ saldoInformado: { valor: saldo, em: agora } }) };
  const data = dataReferencia ?? dataPadraoDoSaldo(estado, mi);
  const referencia = conta.moeda === "BRL"
    ? referenciaDasTransferenciasNoSaldo(estado, contaId, data, confirmacoesTransferencias) : undefined;
  if (referencia?.erro) return { ok: false, estado, erro: referencia.erro };
  const ajuste = referencia ? ajusteDasTransferenciasAposInforme(estado, contaId, mi, data, referencia.transferenciasIncorporadas) : 0;
  const conciliacao = conciliacaoAoInformar(estado, mi, contaId, saldo + ajuste);
  return { ok: true, estado: comExecucao({
    saldosContas: {
      ...(ex.saldosContas ?? {}),
      // rendimento ausente não vira zero: o campo simplesmente não nasce
      [contaId]: {
        saldo,
        ...(rendimento === undefined ? {} : { rendimento }),
        ...(conciliacao === undefined ? {} : { conciliacao }),
        ...(conta.tipo === "investimento" && conta.moeda === "BRL"
          ? referenciaDoSaldoInvestimento(estado, contaId, data) : referencia ? { data } : {}),
        ...(referencia?.transferenciasIncorporadas.length ? { transferenciasIncorporadas: referencia.transferenciasIncorporadas } : {}),
        ...(referencia?.transferenciasPosteriores.length ? { transferenciasPosteriores: referencia.transferenciasPosteriores } : {}),
      },
    },
  }) };
}

/**
 * Um mês inteiro repartido entre as contas.
 *
 * A LISTA DE PARCELAS É A MESMA DO `totaisRealizados` (lib/fechamento.ts), na mesma
 * ordem, e tem que continuar sendo: é a soma delas que o `saldoEsperado` devolve, então
 * parcela esquecida aqui vira diferença na invariante, e parcela contada duas vezes
 * também.
 *
 * O AJUSTE NÃO TEM CONTA, e não é esquecimento: ele é o conserto do consolidado, feito
 * no fechamento contra o extrato inteiro, e apontar uma conta para ele seria inventar
 * de onde veio a diferença. Ele vai para o "não classificado", que é onde o que não se
 * sabe deve aparecer.
 *
 * O MOVIMENTO DE CAIXINHA ERA O SEGUNDO SEM CONTA e deixou de ser (pedido dele, 23/08):
 * `Meta.conta` sempre disse para onde o dinheiro FOI, e agora `Aporte.conta` diz de
 * onde ele SAIU (ou em qual conta o resgate caiu), declarado no registro como na linha
 * e na avulsa. Movimento sem a declaração (todo o legado) continua no resto, como
 * sempre esteve: nada é adivinhado.
 *
 * O RECEBIMENTO ERA A TERCEIRA E SAIU DA LISTA (spec 03/08). Ele não tinha conta porque
 * o app nunca perguntou em qual conta o Pix caiu, e a queixa dele foi essa: o dinheiro
 * que o familiar devolvia caía no "a classificar" enquanto a conta que tinha pagado o gasto
 * seguia baixa. Agora a conta é DECLARADA no registro, com a do gasto já sugerida (ver
 * `contaSugeridaDoRecebimento`), e cada Pix entra onde ele disse que entrou. Pix legado,
 * sem conta, continua exatamente onde estava: no resto.
 *
 * A LISTA LIDA É A MESMA QUE O `totalRecebidoNoMes` SOMA (`recebimentosDoMes`, em
 * lib/familia.ts), e isto é a defesa da invariante: duas varreduras sobre o mesmo dado é
 * como o caixa e a divisão passam a discordar sem ninguém ter mexido em nada.
 */
function repartirMes(
  estado: EstadoOutliers, mi: number, daLinha: ContaDeCadaLinha, somar: Somar,
): void {
  const ex = execucaoDoMes(estado, mi);
  for (const item of itensExecutaveis(estado, mi)) {
    const t = ex.ticks[item.chave];
    // saldo é o que JÁ ACONTECEU: item sem tick não moveu dinheiro em conta nenhuma
    if (!t) continue;
    const r = realizadoDoItem(item, t);
    somar(contaDoItem(estado, item, daLinha), item.tipo === "Entrada" ? r : -r);
  }
  for (const a of ex.ajustes) {
    if (a.tipo === "lancamento") somar(undefined, a.valor);
  }
  for (const lista of Object.values(recebimentosDoMes(estado, mi))) {
    for (const r of lista) somar(r.conta, r.valor);
  }
  // as avulsas de cartão ficam de fora aqui pelo mesmo motivo do `totaisRealizados`:
  // quem realiza o gasto em cartão é o tick da fatura, que já as inclui no previsto.
  // O mês é o DE CAIXA (24/08), o mesmo que `saidasAvulsasRealizadas` soma: parcela
  // roteada diferente entre as duas seria a invariante furando num mês selado.
  for (const a of avulsasDo(estado)) {
    if (a.onde !== CONTA_CORRENTE || !avulsaTickada(a)) continue;
    if (mesDeCaixa(estado, a.data) === mi) somar(contaDaAvulsa(estado, a), -a.valor);
  }
  // um a um, para a conta que cada um declara; sem conta, o resto. A soma é a mesma de
  // `totaisRealizados` (caixaCaixinhasNoMes soma ESTES movimentos, pelos mesmos valores),
  // então a invariante não tem por onde escapar.
  for (const m of movimentosComCaixaNoMes(estado, mi)) {
    somar(m.conta, tipoDoMovimento(m) === "resgate" ? m.valor : -m.valor);
  }
  // Só a ponta corrente reparte o caixa. A contraparte de investimento pertence
  // ao patrimônio, e mandá-la para o resto esconderia a saída do caixa disponível.
  const correntes = new Set(contasCorrentes(estado).map(c => c.id));
  for (const t of transferenciasNoMes(estado, mi)) {
    if (correntes.has(t.contaOrigem)) somar(t.contaOrigem, -t.valor);
    if (correntes.has(t.contaDestino)) somar(t.contaDestino, t.valor);
  }
}

/** A conta do item do checklist: a do cartão quando é fatura, a da linha quando é linha. */
function contaDoItem(
  estado: EstadoOutliers, item: ItemExecutavel, daLinha: ContaDeCadaLinha,
): string | undefined {
  return item.cartao === undefined
    ? daLinha.get(item.linhaId)
    : contaDoCartao(estado, item.cartao);
}

/**
 * O SALDO DE CADA CONTA CORRENTE no fim do mês `mi`, mais o resto do consolidado.
 *
 * Cada conta parte de onde estava (ver `gruposIniciais`), recebe o que o mês moveu nela
 * (`repartirMes`) e, se ele informou o extrato daquele mês, soma a diferença que ficou
 * congelada na gravação (`conciliar`). NADA É ADIVINHADO no caminho: conta sem extrato
 * informado e sem movimento classificado continua exatamente em zero.
 *
 * Sem `hoje` por parâmetro de propósito: o `totaisRealizados` que alimenta o
 * `saldoEsperado` também não tem, e as avulsas da conta corrente perguntam ao relógio
 * se a data já chegou. Dois relógios diferentes furariam a invariante num dia qualquer,
 * no app dele, sem ninguém ter mexido em nada.
 *
 * CONTA DESCONHECIDA NÃO É CONTA: movimento apontando para conta apagada, para conta de
 * investimento ou para id nenhum cai no não classificado, em vez de sumir da soma.
 */
export function saldoPorConta(estado: EstadoOutliers, mi: number): SaldoPorConta {
  const base = ultimoFechamento(estado, mi);
  const grupos = gruposIniciais(estado, base);
  const porId = new Map(grupos.map(g => [g.conta.id, g]));

  // o que o consolidado tem de partida menos o que as contas já reivindicaram: é este
  // resto que o card mostra como "falta classificar" na parte do saldo inicial
  let resto = base ? base.fechado.saldoFinal : estado.config.saldoInicial;
  for (const g of grupos) resto -= g.saldo;

  const somar: Somar = (contaId, valor) => {
    const g = contaId === undefined ? undefined : porId.get(contaId);
    if (g) g.saldo += valor;
    else resto += valor;
  };
  const daLinha: ContaDeCadaLinha = new Map(
    estado.linhas.map(l => [l.id, contaDaLinha(estado, l)]),
  );
  for (let m = base ? base.mi + 1 : 0; m <= mi; m++) {
    repartirMes(estado, m, daLinha, somar);
    // o `calculado` é fotografado ANTES da conciliação do mês entrar, e a foto que vale é
    // a do mês pedido: é dela que a diferença é medida na gravação e é ela que o
    // fechamento mostra em "o Settle conta X aqui" (ver a interface)
    for (const g of grupos) g.calculado = g.saldo;
    resto += conciliar(estado, m, grupos);
  }

  return {
    contas: grupos.map(g => ({
      ...g, saldo: centavos(g.saldo), calculado: centavos(g.calculado),
    })),
    naoClassificado: centavos(resto),
    total: centavos(saldoEsperado(estado, mi)),
  };
}
