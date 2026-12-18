// Domínio do Settle (espelha a Planilha Financeira.xlsx)

export type TipoLinha = "Entrada" | "Saida";

/**
 * A premissa da planilha de fluxo de caixa (spec v2): toda linha declara COMO ela se
 * repete, e o forecast obedece em vez de adivinhar.
 * - `recorrente`: repete até o fim do horizonte (assinaturas, mensalidades).
 * - `pontual`: impacta um único mês.
 * - `parcelado`: total de parcelas + parcela de referência + mês de referência.
 */
export type NaturezaLinha = "recorrente" | "pontual" | "parcelado";

/**
 * Parcelamento declarado "pela metade": o dono informa o total, em que parcela está
 * hoje e em que mês essa parcela cai. O resto do calendário sai de
 * `gerarValoresParcelado` (lib/outliers.ts).
 */
export interface Parcelamento {
  /** número total de parcelas do contrato */
  total: number;
  /** qual parcela cai em `mesReferencia` (1 = a primeira) */
  parcelaReferencia: number;
  /** índice de mês (0 = mesZero) da parcela de referência */
  mesReferencia: number;
}

/** Quem deve para o plano: os familiares. Cadastro do módulo Família. */
export interface Familiar {
  id: string;
  nome: string;
}

/** Um Pix recebido de um familiar, no dia real em que caiu na conta. */
export interface Recebimento {
  /** ISO yyyy-mm-dd */
  data: string;
  valor: number;
  /** id da conta corrente em que o Pix caiu; ausente é legado (anterior a 03/08) */
  conta?: string;
}

/** Uma conta/lançamento projetado: valores POSITIVOS por índice de mês (0 = mesZero). */
export interface Linha {
  id: string;
  /**
   * O RASTRO DA PLANILHA, e nada além disso (spec 31/07, item 1; onda DD-F). Era um
   * `Pessoa` obrigatório, com três nomes fixos no sistema de tipos, e por ser
   * obrigatório contaminava o presente: lançamento novo tinha que nascer carimbado
   * com algum deles. Agora é TEXTO LIVRE e OPCIONAL: lançamento novo nasce sem dono,
   * e o que veio da planilha continua GRAVADO exatamente como veio, para a revisão em
   * massa de Lançamentos poder trabalhar em cima dele. Nenhum cálculo do motor lê
   * este campo; quem responde "de quem é" são o budget e o familiar.
   */
  dono?: string;
  tipo: TipoLinha;
  categoria: string;
  descricao: string;
  /** "Conta Corrente" ou o nome de um cartão */
  onde: string;
  /**
   * DE QUAL CONTA CORRENTE O DINHEIRO SAI (spec 01/08): id de uma `Conta`, opcional.
   *
   * ISTO NÃO É O `dono`. Aquele campo era OPINIÃO ("de quem é este gasto") e por isso
   * não distinguia nada: as linhas marcadas com o nome de uma pessoa incluíam contas que
   * são do plano inteiro. "De qual conta o dinheiro sai" é FATO, tem uma resposta certa
   * e o extrato do banco confirma.
   *
   * NADA É ADIVINHADO, NEM O ÓBVIO: um salário com o nome dele na descrição só vai para
   * a conta dele porque ELE marcou, nunca porque o app leu o nome. Adivinhar foi
   * exatamente o que quase estourou o budget dele na despersonalização.
   *
   * Ausente é o normal: a linha entra no grupo "não classificado" do `saldoPorConta`
   * (lib/contas.ts) e o consolidado segue idêntico. Linha em cartão não precisa deste
   * campo, porque quem paga a fatura é o cartão e ela herda a conta dele.
   */
  conta?: string;
  /** dia do mês em que a linha ocupa no ciclo (vencimento na conta, dia da compra no cartão) */
  dia?: number;
  /**
   * DATA DA COMPRA em ISO yyyy-mm-dd (spec 30/07, o modelo das DUAS DATAS do dono).
   * OPCIONAL e sem nenhuma conta em cima: ela existe para ORDENAR e VISUALIZAR o
   * extrato da despesa mais antiga para a mais nova e para bater com a fatura do
   * banco, que repete a data da compra em toda parcela. Não deriva parcela, não
   * mexe em vencimento (esse vem do cartão, ou do `dia` na conta corrente) e não
   * entra em nenhum cálculo do motor: quem manda no ciclo segue sendo o `dia`,
   * derivado dela no cartão. Linha gravada antes deste campo não tem `compra` e se
   * comporta exatamente como sempre: nada de migração, nada de dado inventado.
   */
  compra?: string;
  /** id de um Budget: a linha consome o envelope daquele budget no ciclo dela */
  budget?: string;
  /** soberana sobre o forecast; ausente, o motor cai na heurística legada */
  natureza?: NaturezaLinha;
  /** a natureza veio da migração, não do dono: a UI marca e pede confirmação */
  naturezaSugerida?: boolean;
  /** Último mês ativo da recorrência, inclusivo. Expandir o horizonte respeita este término. */
  encerradaEm?: number;
  /** só faz sentido com natureza === "parcelado" */
  parcelamento?: Parcelamento;
  /** id de um Familiar: marca o lançamento como repasse daquela pessoa */
  familiar?: string;
  /**
   * Só em linha de Entrada: id da linha de SAÍDA que esta entrada espelha (a velha
   * "devolução" cadastrada à mão). Espelho não é item novo a receber e não vai para o
   * checklist: quem entra no caixa é o recebimento registrado pelo dono.
   */
  espelhoDe?: string;
  /**
   * DESCONTO EM FOLHA (DEC-O-0024, FCT-0001): só em linha de Saída, o id da linha de Entrada (o
   * salário) de cuja folha a empresa desconta esta conta. O banco só mostra o líquido: quando um
   * movimento do banco confirma o salário no mês, esta linha fica paga no dia dele e o salário fica
   * com o líquido mais ela. Ela nunca casa com movimento do banco, porque não passa pela conta.
   */
  descontadaDe?: string;
  valores: Record<number, number>;
}

/**
 * O registro de EXECUÇÃO: o lançamento que JÁ ACONTECEU (iFood, farmácia, a compra
 * de ontem). Nasce tickado quando a data já chegou (em cartão sempre: quem paga é a
 * fatura), pode consumir a reserva de um budget, só o transbordo toca o forecast
 * agregado e ele nunca vira item de checklist. O motor mora em lib/avulsas.ts.
 *
 * UM LANÇAMENTO SÓ (spec 30/07): na tela não existem duas espécies, existe o
 * LANÇAMENTO, e é a DATA que escolhe a forma interna (`formaDoLancamento`). Por isso
 * dono e categoria moram aqui também, opcionais: sem eles a conversão silenciosa
 * entre execução e plano perderia dado do dono no caminho.
 */
export interface Avulsa {
  id: string;
  /** valor POSITIVO do gasto, como nas linhas */
  valor: number;
  /** "Conta Corrente" ou o nome de um cartão */
  onde: string;
  /**
   * De qual conta corrente o dinheiro saiu, igual ao campo da `Linha` e pelo mesmo
   * motivo: o lançamento que já aconteceu também bate no extrato de UMA conta. Ausente é
   * o normal e cai no "não classificado"; em cartão ele nem é preciso, porque a avulsa
   * herda a conta do cartão que paga a fatura.
   */
  conta?: string;
  /** id de um Budget: habilita a absorção pela reserva do ciclo */
  budgetId?: string;
  /** ISO yyyy-mm-dd da compra */
  data: string;
  descricao?: string;
  /** de quem é o gasto, texto livre; ausente é o normal desde a DD-F */
  dono?: string;
  /** categoria do lançamento, a mesma lista das linhas */
  categoria?: string;
  /**
   * O budget veio da sugestão do app e foi salvo sem o dono mexer (Fase 1b). Some quando
   * ele troca o budget numa edição, ou quando responde na Classificação automática do Início, que
   * pede para conferir o que tem a marca (DEC-O-0025).
   */
  classificadoSozinho?: true;
}

/**
 * A janela que o budget mede. `calendario` é o mês cheio; `cartao` segue o
 * fechamento do cartão (num cartão que fecha dia 25, o ciclo de agosto vai de 25 de
 * julho a 24 de agosto).
 */
export type CicloBudget =
  | { tipo: "calendario" }
  | { tipo: "cartao"; cartao: string };

/**
 * O ENVELOPE de acompanhamento (realizado vs teto) que também RESERVA no forecast.
 * Nenhuma linha nasce dele: o mês separa teto menos o consumo do ciclo como saída
 * sintética (`reservaBudgetNoCiclo`), então o dinheiro do envelope não aparece como
 * sobra e a barra segue medindo o realizado contra o teto.
 */
export interface Budget {
  id: string;
  nome: string;
  teto: number;
  /** var(--...) ou hex; opcional, a UI cai numa cor padrão */
  cor?: string;
  /** ausente = mês-calendário */
  ciclo?: CicloBudget;
}

/**
 * Um item executável confirmado. Sem `valorReal`, linha comum e registro legado seguem
 * o previsto; faturas novas sempre materializam o valor pago.
 */
export interface Tick {
  /** ISO yyyy-mm-dd */
  pagoEm: string;
  valorReal?: number;
}

export type TipoAjuste = "justificativa" | "lancamento";

/**
 * Conserto da diferença do mês. `lancamento` vira movimento no realizado (valor
 * COM SINAL: positivo entrou na conta, negativo saiu); `justificativa` é só nota,
 * não entra em caixa nem em budget.
 */
export interface Ajuste {
  id: string;
  descricao: string;
  valor: number;
  tipo: TipoAjuste;
  categoria?: string;
  budget?: string;
}

/** O retrato imutável de um mês fechado. Valores de CAIXA (conta corrente + faturas). */
export interface SnapshotFechamento {
  /** Eventos de transferência selados no caixa, separados das caixinhas. */
  transferenciasIncorporadas?: string[];
  /** IDs de caixinhas já descontados/devolvidos no caixa deste fechamento. */
  movimentosCaixinhasIncorporados?: string[];
  entradas: number;
  saidas: number;
  sobra: number;
  saldoFinal: number;
  /**
   * total pago por cartão no mês (valorReal ?? fatura prevista); sem leitor na UI de
   * propósito: é rastro gravado no fechamento para conferência futura, como o `dono`
   */
  faturasReais: Record<string, number>;
  /** consumo por id de budget */
  budgetsConsumidos: Record<string, number>;
  /** Saldo derivado do investimento no fechamento, preservado como fato do mês. */
  investimentos?: Record<string, { saldo: number; movimentosIncorporados: string[]; transferenciasIncorporadas?: string[]; transferenciasPosteriores?: string[] }>;
}

export interface FechamentoMes {
  /** ISO do momento em que o mês foi fechado */
  em: string;
  saldoFinal: number;
  resumo: SnapshotFechamento;
  /** ISO da última reabertura: o fechamento fica no histórico, não some sem rastro */
  reabertoEm?: string;
}

/** Execução real de um mês do horizonte. Chave dos ticks: id da linha ou "fatura:<cartão>". */
export interface ExecucaoMes {
  ticks: Record<string, Tick>;
  saldoInformado?: { valor: number; em: string };
  ajustes: Ajuste[];
  fechado?: FechamentoMes;
  /** Pix recebidos no mês, por id de familiar. Entram no caixa no dia informado. */
  recebimentos?: Record<string, Recebimento[]>;
  /**
   * PATRIMÔNIO EM ESPÉCIE (spec 31/07, item 1): o saldo real de cada conta cadastrada
   * no fim do mês, por id de conta. Mora AQUI, e nunca em `linhas`, porque a fronteira
   * é do dono: "não estamos atrelando nada à tabela de lançamentos, apenas movimentação
   * de saldo". Nada disto vira linha, entra no forecast ou mexe na sobra. De brinde,
   * herda tudo que a execução já sabe fazer: pertence ao mês, entra no fechamento e
   * some quando o mês reabre.
   *
   * O saldo da Conta Principal NÃO vem por aqui: ele é o `saldoInformado` acima, que o
   * fechamento já pergunta. Dois lugares para o mesmo número seria pedir duas vezes e
   * ainda escolher em qual acreditar.
   *
   * `rendimento` é PERGUNTADO, nunca derivado, e ausente significa "não sei ainda", que
   * é diferente de zero: quem lê é `aporteLiquido` (lib/patrimonio.ts), que prefere não
   * responder a inventar um aporte.
   *
   * `conciliacao` é a DIFERENÇA congelada no instante em que ele informou: o extrato
   * menos o que o app calculava naquele segundo. Informar é um PONTO DE PARTIDA, e não
   * um retrato do fim do mês, então o que ele marcar depois desce da conta a partir dali
   * (ver `conciliar` em lib/contas.ts, que conta a história inteira e explica por que
   * derivar esta diferença na leitura não funciona). AUSENTE é saldo gravado antes desta
   * regra existir: a divisão não o usa como âncora, e a tela pede um novo informe.
   */
  saldosContas?: Record<string, SaldoContaInformado>;
  /**
   * A cotação do dólar DIGITADA por ele no fechamento deste mês. O app é offline e não
   * finge que busca cotação: sem este número o patrimônio convertido simplesmente não
   * aparece, porque chutar com a cotação de outro mês seria inventar o total.
   */
  cotacaoDolar?: number;
}

/** Referência factual; novos movimentos alteram somente a leitura derivada. */
export interface SaldoContaInformado {
  /** Inclusão confirmada pelo usuário, por conta, nunca inferida só pela data. */
  transferenciasIncorporadas?: string[];
  /** Evento anterior ao informe que o usuário confirmou ainda não estar no saldo. */
  transferenciasPosteriores?: string[];
  saldo: number;
  rendimento?: number;
  conciliacao?: number;
  /** Data civil a que o saldo informado se refere; ausente no legado mensal. */
  data?: string;
  /** Movimentos já presentes no informe, para não contar o mesmo dia duas vezes. */
  movimentosIncorporados?: string[];
}

export interface Cartao {
  nome: string;
  /**
   * A MARCA ESCOLHIDA no cadastro (12/08), pelo nome de exibição: "Nubank", "Itaú".
   *
   * Ela existe porque antes a marca era ADIVINHADA por regex sobre `nome`, e a
   * adivinhação só acerta para quem batiza o cartão com o nome do banco: "Roxinho" ficava
   * sem logo e sem cor, calado. Opcional, e ausente NÃO significa "sem marca": significa
   * cartão cadastrado antes da lista existir, e aí o nome volta a valer como recuo.
   *
   * O nome de exibição é a chave de propósito: ele casa com o regex da própria marca, e um
   * id à parte seria um segundo vocabulário para dizer a mesma coisa.
   */
  marca?: string;
  /** var(--bank-*) ou hex; com `marca` escolhida, deriva dela */
  cor: string;
  fecha?: number;
  vence?: number;
  /** limite total do cartão (opcional, habilita a barra usado/limite) */
  limite?: number;
  /**
   * A CONTA CORRENTE QUE PAGA A FATURA (spec 01/08): id de uma `Conta`, opcional.
   *
   * É a escolha de melhor retorno do cadastro inteiro: são NOVE cartões, nove escolhas
   * factuais feitas uma vez, e com elas 113 das 136 linhas do plano dele ficam resolvidas
   * sozinhas, porque linha em cartão herda a conta de quem paga.
   *
   * Ausente, as linhas daquele cartão seguem sem conta e caem no "não classificado": o
   * app não escolhe um cartão por ninguém.
   */
  conta?: string;
}

/** Conta corrente ou conta de investimento (uma corretora, por exemplo). */
export type TipoConta = "corrente" | "investimento";

/** As duas moedas que o patrimônio conhece. Sem câmbio automático: ver `cotacaoDolar`. */
export type MoedaConta = "BRL" | "USD";

/**
 * UMA CONTA DO PATRIMÔNIO EM ESPÉCIE (spec 31/07, item 1). O app respondia "quanto vai
 * sobrar"; com o cadastro dela passa a responder também "quanto eu tenho".
 *
 * O campo mora em `estado.contas?`, OPCIONAL: quem nunca abriu a tela de Patrimônio
 * segue com o app exatamente como era, sem cadastro obrigatório e sem migração nenhuma
 * rodando por cima do plano dele.
 */
export interface Conta {
  id: string;
  nome: string;
  tipo: TipoConta;
  moeda: MoedaConta;
  /** o nome do banco, para o logo do acervo que a casa já tem */
  instituicao?: string;
  /**
   * A CONTA QUE O FLUXO DE CAIXA JÁ ACOMPANHA. O saldo dela é o `saldoInformado` do
   * mês, e é por isso que ela existe mesmo sem ninguém cadastrar nada
   * (`contasDoEstado` em lib/patrimonio.ts a serve implícita).
   */
  principal?: boolean;
  /**
   * QUANTO ESTA CONTA CORRENTE TINHA NO MÊS ZERO (spec 01/08), opcional e só com sentido
   * em `tipo: "corrente"`.
   *
   * A DIVISÃO É UMA LENTE, NUNCA UMA SEGUNDA FONTE DE VERDADE, e é este campo que mais
   * arrisca virar uma: `config.saldoInicial` CONTINUA sendo o total do plano e continua
   * sendo o único número que o motor lê (`saldoEsperado`). O que mora aqui é só o RECORTE
   * declarado de cada conta, e o que sobrar (`config.saldoInicial` menos a soma das
   * contas) fica à mostra no grupo "não classificado" em vez de ser distribuído no chute.
   *
   * Por isso ele não precisa fechar com o total, e o app não obriga: enquanto não fechar,
   * a diferença aparece na tela, que é melhor do que uma divisão bonita e errada.
   */
  saldoInicial?: number;
}

export interface Meta {
  id: string;
  emoji: string;
  nome: string;
  /** Sai da lista ativa, mas conserva capital e movimentos no patrimônio. */
  arquivada?: boolean;
  /**
   * OPCIONAL desde Caixinhas 2.0: sem alvo a caixinha é um POTE de patrimônio
   * (Reserva investida, CDB): saldo acumulado e histórico, sem barra nem projeção.
   */
  alvo?: number;
  /** índice de mês-alvo para concluir */
  concluirAte?: number;
  fonte?: string;
  /**
   * ONDE O DINHEIRO DA CAIXINHA FOI PARAR: id de uma `Conta`, opcional.
   *
   * Vem da decisão dele de 31/07, perguntado se aportar tira o dinheiro da conta ou só
   * reserva: SAI DE VERDADE, todo aporte é transferência para outro lugar (é o que o
   * motor de caixinhas já fazia com `caixa: true`). Logo, a Conta Principal NÃO é
   * oferecida aqui: dizer que a caixinha mora nela seria dizer que o dinheiro não saiu.
   *
   * Declarada, a caixinha vira RECORTE do saldo daquela conta ("dos R$ X da conta,
   * R$ Y são a Reserva"), nunca parcela somada por fora. Em branco, ela vale como
   * lugar próprio e entra no total pelo guardado, porque o dinheiro saiu e está em
   * algum lugar. Nas duas leituras a mesma quantia conta uma vez só.
   */
  conta?: string;
}

/**
 * Caixinhas 2.0: o movimento de uma caixinha.
 * - aporte: caixinha sobe, caixa desce na data real (decisão do momento, nunca plano)
 * - rendimento: caixinha sobe, caixa intacto (o investimento crescendo lá dentro)
 * - resgate: caixinha desce, caixa sobe na data real (dinheiro voltou pra conta)
 */
export type TipoMovimento = "aporte" | "rendimento" | "resgate";

/**
 * Um movimento de caixinha. O nome `Aporte` ficou pela compatibilidade: até a
 * Caixinhas 2.0 só existia o aporte, e todo registro antigo segue válido como veio.
 */
export interface Aporte {
  /** Mesmo evento econômico de uma transferência direta; nunca duplica as pernas. */
  transferenciaId?: string;
  id: string;
  /** ISO yyyy-mm-dd */
  data: string;
  /**
   * QUEM GUARDOU, texto livre e OPCIONAL (onda DD-F). Eram dois nomes próprios no
   * sistema de tipos, e o formulário só oferecia esses dois: num app que serve para
   * qualquer pessoa, "quem" ou é o nome que ELA escrever ou não é nada. Movimento
   * antigo mantém o valor gravado; movimento novo pode simplesmente não ter dono, que
   * é o normal de quem guarda sozinho.
   */
  quem?: string;
  meta: string;
  valor: number;
  /**
   * DE QUAL CONTA CORRENTE o dinheiro saiu (aporte) ou em qual ele caiu (resgate): id de
   * uma `Conta`, opcional, na MESMA gramática de `Linha.conta`, `Avulsa.conta` e
   * `Recebimento.conta` (pedido dele, 23/08: "caixinha saindo de conta errada, precisa
   * ter a opção de selecionar quanto saiu da conta de cada um"). É FATO declarado no
   * registro, nunca adivinhado: sem ele o movimento continua caindo no "não
   * classificado" da divisão, exatamente onde o legado sempre caiu. NÃO confundir com
   * `Meta.conta`, que diz onde a caixinha MORA (o destino); este campo é a origem.
   * Rendimento nunca carrega conta: ele não toca o caixa de ninguém.
   */
  conta?: string;
  /** Endereço capturado no movimento. null significa sem vínculo; undefined é legado. */
  contaInvestimento?: string | null;
  /** ausente = "aporte": os registros pré-Caixinhas 2.0 não mudam de leitura */
  tipo?: TipoMovimento;
  /**
   * O movimento mexe no caixa realizado do mês (aporte tira, resgate devolve).
   * AUSENTE = false: aporte legado nunca ganha efeito de caixa retroativo; só
   * movimento NOVO nasce com a flag (aporte/resgate true, rendimento sempre false).
   */
  caixa?: boolean;
}

/**
 * Horizonte rolante (spec 29/07): o plano deixa de ter fim fixo e o app garante
 * sempre `anos` anos de meses à frente de hoje, esticando `totalMeses` no load e
 * materializando os meses novos pela natureza de cada linha (lib/fechamento.ts,
 * `extenderHorizonte`). AUSENTE = LIGADO com 5 anos: o dono não precisa configurar
 * nada para o plano nunca mais "acabar". `rolante: false` volta ao fim fixo de
 * sempre, sem encolher o que já foi esticado.
 */
export interface HorizonteConfig {
  rolante: boolean;
  /** anos garantidos à frente de hoje; ausente = 5 */
  anos?: number;
}

export interface ConfigOutliers {
  /** Migração de encerramentos legados já aplicada; não reinterpretar recorrências retomadas. */
  versaoRecorrencias?: 1;
  /**
   * COMO O DONO CHAMA O PRÓPRIO PLANO (spec 31/07, item 6). O onboarding pergunta isso
   * na primeira tela: um app que serve para qualquer pessoa não pode assumir que o
   * plano é de um casal específico. Opcional para todo estado gravado antes disso
   * continuar carregando igual.
   */
  nome?: string;
  saldoInicial: number;
  /**
   * OS DADOS DE QUEM RECEBE A COBRANÇA DA FAMÍLIA (pedido dele, 14/08): a chave Pix, o
   * nome e a cidade que entram no código que o familiar paga.
   *
   * MORA NO PLANO, e por isso NÃO SOBE PARA O GIT (§1 das regras): chave Pix é dado
   * pessoal, e o arquivo do plano é justamente o que fica de fora. Nenhum teste usa a
   * chave de verdade; os vetores são inventados.
   *
   * Os três andam juntos de propósito: o padrão do Banco Central exige nome e cidade no
   * mesmo código, e uma chave sem eles gera um Pix que o banco recusa. Opcional inteiro,
   * porque quem não cobra ninguém não precisa preencher nada.
   */
  cobranca?: { chave: string; nome: string; cidade: string };
  /**
   * AS MESADAS SÃO SÓ MEMÓRIA DE JSON ANTIGO (spec 31/07, item 2). O arquivo v2 gravava
   * uma por pessoa, com o nome da pessoa no campo (`mesada<Nome>`), e nenhuma manda em
   * nada depois da migração v2 para v3: o teto mora no budget. Seguem declaradas pelo
   * padrão, sem nome de ninguém no schema, só para o arquivo antigo continuar válido.
   */
  [mesadaLegada: `mesada${string}`]: number | undefined;
  mesZero: { ano: number; mes: number };
  totalMeses: number;
  /** ausente = rolante ligado, 5 anos (ver HorizonteConfig) */
  horizonte?: HorizonteConfig;
  /**
   * REPASSE É PAPEL, NÃO NOME (spec 31/07, item 8). O motor decidia o lado do dinheiro
   * comparando a categoria com a string "Repasses Família": renomear a categoria na
   * tela jogaria as saídas de repasse do plano do dono para dentro de `sai`,
   * derrubando a sobra e zerando família, a receber e o P&L do grupo de uma vez. Agora
   * o motor lê este PONTEIRO (`catRepasses` em lib/outliers.ts) e renomear a categoria
   * atualiza as linhas E o ponteiro, junto. Ausente = o padrão `REPASSES`.
   */
  categoriaRepasses?: string;
  /**
   * A lista de categorias do plano (spec 31/07, item 3). Ausente = `CATEGORIAS`, que
   * deixa de ser lei e vira SUGESTÃO INICIAL: quem chega de fora não tem por que
   * conviver com categorias que levam o nome de outra pessoa. Quem lê usa `categoriasDoEstado`
   * (lib/categorias.ts), nunca a constante direto.
   *
   * Cada string aqui é uma SUBCATEGORIA: o rótulo que o lançamento grava. Quando
   * `gruposCategorias` existe, esta lista é espelho flat dela, na mesma ordem.
   */
  categorias?: string[];
  /**
   * Categorias pai com subcategorias dentro (spec 08/2026). Opcional: plano antigo só
   * tem a lista flat e o gerenciador monta grupos de leitura até a primeira edição.
   */
  gruposCategorias?: GrupoCategoriaPlano[];
  /**
   * QUAL TAXONOMIA DE FÁBRICA este plano já adotou (11/08). Carimbo de migração, e não
   * preferência: enquanto ele não bate com `TAXONOMIA_ATUAL`, `adotarTaxonomiaDeFabrica`
   * troca a lista do plano pela de fábrica UMA vez e carimba aqui.
   *
   * Sem esse carimbo não havia como a lista nova chegar em quem já usa o app: o plano
   * grava um RETRATO COMPLETO das categorias, e retrato gravado sempre venceu a fábrica.
   * Era o preço declarado do arquivo autossuficiente, e o carimbo é o jeito de pagar
   * esse preço uma vez só, sem passar por cima das categorias que ele criar DEPOIS.
   */
  taxonomia?: string;
}

/** Categoria pai na configuração: agrupa subcategorias que vão para o lançamento. */
export interface GrupoCategoriaPlano {
  id: string;
  nome: string;
  subcategorias: string[];
}

export interface EstadoOutliers {
  config: ConfigOutliers;
  linhas: Linha[];
  cartoes: Cartao[];
  metas: Meta[];
  aportes: Aporte[];
  budgets: Budget[];
  /**
   * OPCIONAL DE PROPÓSITO: a ausência do campo é o que marca um estado v3 e dispara a
   * migração v4 (`ehV4` em lib/migracaoV4.ts). Depois da migração ele existe sempre,
   * nem que seja vazio. Quem lê usa `familiaresDo(estado)` de lib/familia.ts.
   */
  familiares?: Familiar[];
  /**
   * OPCIONAL como `familiares`: estado v4 gravado antes das avulsas carrega sem o
   * campo e `avulsasDo` (lib/avulsas.ts) devolve lista vazia. Mutações criam o campo.
   */
  avulsas?: Avulsa[];
  /**
   * As contas do PATRIMÔNIO, opcional pelo mesmo motivo de `avulsas`: plano gravado
   * antes da tela existir carrega sem o campo e `contasDoEstado` (lib/patrimonio.ts)
   * devolve a Conta Principal sozinha. Nenhuma migração toca neste campo.
   */
  contas?: Conta[];
  /** Um registro move as duas pontas; não é receita, despesa ou consumo de budget. */
  transferencias?: TransferenciaInterna[];
  /** Referências de extrato já tratadas; exportação e reload conservam a deduplicação. */
  importacoesExtrato?: ReferenciaExtrato[];
  /**
   * FASE 4 (desenho de 14/12, §2.4): o que o dono decidiu sobre o bruto do banco. Mora no
   * plano, e não no servidor, porque é decisão dele e ganha de graça a revisão, o
   * histórico e a cópia diária. Opcional: plano sem conexão carrega igual.
   */
  doBanco?: { ligacoes: LigacaoDoBanco[]; regras?: RegraDeClassificacao[]; pagadores?: PagadorDoBanco[] };
  /** chave: índice de mês (0 = mesZero) */
  execucoes: Record<number, ExecucaoMes>;
}

export interface TransferenciaInterna {
  id: string;
  data: string;
  valor: number;
  contaOrigem: string;
  contaDestino: string;
  descricao?: string;
}

export interface InstrumentoExtrato {
  tipo: "conta" | "cartao";
  id: string;
}

/**
 * Para onde vai uma conta do banco: uma conta ou um cartão do plano; só o saldo, somado numa
 * conta de investimento, sem as transações (M8: o dinheiro parado da corretora); ou acompanhar não.
 */
export type DestinoDaLigacao = InstrumentoExtrato | { tipo: "saldo"; id: string } | { tipo: "ignorar" };

/** "Esta conta do banco é a Conta Ana": confirmada pelo dono, uma vez. */
export interface LigacaoDoBanco {
  /** o id da conta no bruto (`pluggy_contas.id`) */
  contaDoBanco: string;
  /** cartão pelo nome, como `importacoesExtrato`: renomear o cartão leva a ligação */
  para: DestinoDaLigacao;
  /** instante ISO da confirmação: o aviso de mês fechado vale só para o que chegou depois */
  desde: string;
}

/**
 * "IFOOD vai para Delivery" (desenho de 14/12, §2.3; DEC-O-0019): nasce quando o dono corrige a
 * categoria de um lançamento que o banco criou, e o motor a aplica ao que chega depois. Uma
 * regra por padrão e direção; vence a de padrão mais longo contido na descrição.
 */
export interface RegraDeClassificacao {
  /**
   * a descrição normalizada (`normalizarDescricao`): maiúsculas, sem acento, sem dígitos. A de
   * `correcao` casa com a descrição inteira; a de `pente-fino`, com palavras inteiras contidas nela
   */
  padrao: string;
  direcao: "entrada" | "saida";
  /**
   * `budget`: id de um Budget (F1, DEC-O-0022). A compra à vista que a regra cria vai para ele; sem
   * ele, ou se ele saiu do plano, para o budget que o dono mais usa na categoria. `semBudget`: o dono
   * disse que a loja fica fora dos envelopes (DEC-O-0025), e a compra entra sem budget e sem pergunta.
   * Os dois juntos o esquema recusa
   */
  destino: { categoria: string; budget?: string; semBudget?: true };
  /** `correcao`: o dono corrigiu a categoria; `pente-fino`: veio da importação (T28) */
  origem: "correcao" | "pente-fino";
  /** instante ISO */
  criadaEm: string;
}

/**
 * QUEM PAGA O QUÊ NA CONTA (DEC-O-0023): o texto do banco (`normalizarDescricao`) de um movimento
 * que ficou ligado a uma linha da conta ou que é o Pix de um familiar. O motor casa por ele no mês
 * seguinte, com qualquer valor e em qualquer dia. `novo` é a resposta do dono que manda o movimento
 * para A classificar ("Não é da Família", "É um lançamento novo"): o pagador não é perguntado de novo.
 */
export interface PagadorDoBanco {
  padrao: string;
  direcao: "entrada" | "saida";
  para: { tipo: "linha" | "familiar"; id: string } | { tipo: "novo" };
}

export interface ReferenciaExtrato {
  instrumento: InstrumentoExtrato;
  chave: string;
  /** `recebimento`: o Pix da Família; `id` é o familiar e `mes`, a execução em que o recebimento mora */
  vinculos: { tipo: "avulsa" | "linha" | "transferencia" | "fatura" | "recebimento"; id: string; mes?: number }[];
  /** DEC-O-0023: o Pix (data e valor) que confirmou o recebimento que o dono registrou */
  recebido?: { data: string; valor: number };
  /** DEC-O-0023: o tique que a linha tinha antes do banco ficar com ela; o Desfazer o devolve */
  antes?: Tick;
  /**
   * DEC-O-0024: o salário que o banco confirmou levou junto o desconto em folha: `soma` é o que ele
   * somou ao líquido, e `marcadas`, as linhas descontadas que ele marcou como pagas, com o valor do
   * tique. O Desfazer e o banco apagando o movimento as devolvem.
   */
  folha?: { soma: number; marcadas: { id: string; valor: number }[] };
  /** DEC-O-0023: o dono desfez o que entrou sozinho; sem vínculo, o movimento volta como pergunta */
  perguntar?: true;
  /** Fase 4: entrou sozinho pelo banco e o dono ainda não viu; "Visto" tira a marca */
  novoDoBanco?: true;
  /** Fase 4: compra pendente no cartão; a marca sai quando o banco confirma */
  pendente?: true;
  /**
   * Fase 4: o lançamento que o motor do banco CRIOU, com a data e o valor que ele escreveu.
   * Ausente quando o movimento casou com um lançamento à mão. É a comparação com isto que
   * diz se o dono mexeu: o que ele não mexeu o banco ajusta ou tira sozinho (DEC-O-0019).
   * `descricao` é o texto do banco ao criar ("" quando veio sem), de onde a correção tira o
   * padrão da regra (T26); falta na referência gravada antes dele, que então não ensina.
   */
  criado?: { data: string; valor: number; descricao?: string };
}

export const REPASSES = "Repasses Família";
export const CONTA_CORRENTE = "Conta Corrente";
/** Categoria sintética do transbordo das avulsas no `resumoMes`. */
export const AVULSAS = "Avulsas";
/**
 * Prefixo da categoria sintética da RESERVA de budget no `resumoMes`
 * ("Reserva de budget: Alimentação"). Não colide com `CATEGORIAS`: nenhuma categoria
 * real começa assim, e reserva nunca é linha, então ninguém a digita.
 */
export const RESERVA_BUDGET = "Reserva de budget";

/*
 * A SUGESTÃO INICIAL DE CATEGORIAS MUDOU DE CASA (11/08). Eram 19 nomes aqui, herdados
 * do plano de uma família específica ("Mercado", "Carro", "Gasto Livre"); viraram a
 * taxonomia de 16 grupos e 104 subcategorias de `lib/categoriasPadrao.ts`, que é onde
 * `GRUPOS_PADRAO` guarda também a hierarquia, o emoji de cada grupo e um id estável por
 * item. Uma lista flat de constantes não tinha onde pendurar nada disso.
 *
 * Quem lê continua usando `categoriasDoEstado` (lib/categorias.ts), nunca a constante
 * direto, e por isso a troca não tirou categoria de ninguém: a função une a lista de
 * fábrica às categorias realmente usadas nas linhas.
 */

/** Linhas com ≥ este nº de meses ativos são "contas fixas"; abaixo, parcelamentos. */
export const LIMIAR_FIXA = 24;
