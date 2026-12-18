// AS CATEGORIAS DE FÁBRICA (pedido dele, 11/08): "quero criar categorias padrões já
// dentro do sistema para que qualquer usuário já tenha categorias cadastradas".
//
// A lista que existia antes tinha 19 nomes herdados do plano de uma família específica
// ("Mercado", "Carro", "Gasto Livre"). Ela virou esta taxonomia de 16 grupos, do
// vocabulário que os bancos usam no open finance, e a decisão dele foi substituir tudo:
// "refatore, substitua todas, se tiver as minhas pode apagar, aí a partir desta
// implementação, tudo o que for novo entra na regra".
//
// APAGAR DA LISTA NÃO APAGA LANÇAMENTO. Quem já tem "Mercado" em 40 linhas continua
// vendo "Mercado" no dropdown, porque `categoriasDoEstado` une a lista escolhida às
// categorias realmente em uso, e elas aparecem no grupo «Só no seu plano». O que muda é
// só o que o app OFERECE para quem chega agora.
//
// ⚠️ `Repasses Família` está aqui e não pode sair. Ela não é uma categoria comum: é para
// onde `config.categoriaRepasses` aponta, e o motor decide o LADO do dinheiro por esse
// ponteiro (`catRepasses` em lib/outliers.ts). Sem ela na lista de fábrica, um plano novo
// nasceria com o papel de repasse apontando para um nome que a tela não oferece.
//
// ── por que cada item tem `id` ──────────────────────────────────────────────────
//
// Hoje o lançamento grava o RÓTULO da categoria, não o id: `linha.categoria` é a string
// "Supermercado". Isso é a exceção da casa, porque `linha.budget` e `linha.familiar` já
// guardam id. Enquanto for assim, renomear só é seguro por causa de `renomearCategoria`,
// que reescreve linhas, avulsas, execuções, a lista e o ponteiro num movimento só: é
// disciplina, não estrutura, e é a mesma classe de risco que já custou os repasses do
// mês inteiro no caso do `categoriaRepasses`.
//
// Os ids abaixo NÃO SÃO USADOS PELO MOTOR AINDA. Eles existem para que o dia da
// amarração (trocar `categoria: string` por `categoriaId`) chegue com o mapa
// rótulo → id pronto, em vez de ter que adivinhá-lo em cima de dados reais. Mexer num
// id daqui depois disso quebra esse mapa; mexer num `nome` é renomear categoria.

/** Uma subcategoria de fábrica: o `nome` é o que o lançamento grava hoje. */
export interface SubcategoriaPadrao {
  id: string;
  nome: string;
}

/** Um grupo de fábrica, com o emoji que a tela mostra na frente do nome. */
export interface GrupoPadrao {
  id: string;
  nome: string;
  icone: string;
  subcategorias: SubcategoriaPadrao[];
}

/**
 * A taxonomia de fábrica, na ordem em que aparece na tela.
 *
 * PENDENTE (11/08): o grupo Finanças foi pedido com 40 itens e chegou com 11. Os 29 que
 * faltam entram aqui quando ele mandar a lista; até lá o grupo vale com o que veio.
 */
export const GRUPOS_PADRAO: readonly GrupoPadrao[] = [
  {
    id: "alimentacao",
    nome: "Alimentação",
    icone: "🍽️",
    subcategorias: [
      { id: "alimentacao.alimentos-e-bebidas", nome: "Alimentos e bebidas" },
      { id: "alimentacao.delivery-de-alimentos", nome: "Delivery de alimentos" },
      { id: "alimentacao.restaurantes-bares-e-lanchonetes", nome: "Restaurantes, bares e lanchonetes" },
      { id: "alimentacao.supermercado", nome: "Supermercado" },
    ],
  },
  {
    id: "compras",
    nome: "Compras",
    icone: "🛍️",
    subcategorias: [
      { id: "compras.artigos-esportivos", nome: "Artigos esportivos" },
      { id: "compras.artigos-infantis", nome: "Artigos infantis" },
      { id: "compras.cashback", nome: "Cashback" },
      { id: "compras.compras", nome: "Compras" },
      { id: "compras.compras-online", nome: "Compras online" },
      { id: "compras.eletronicos", nome: "Eletrônicos" },
      { id: "compras.livraria", nome: "Livraria" },
      { id: "compras.papelaria", nome: "Papelaria" },
      { id: "compras.pet-shops-e-veterinarios", nome: "Pet Shops e veterinários" },
      { id: "compras.vestuario", nome: "Vestuário" },
    ],
  },
  {
    id: "saude",
    nome: "Saúde e bem-estar",
    icone: "💊",
    subcategorias: [
      { id: "saude.academia-e-centros-de-lazer", nome: "Academia e centros de lazer" },
      { id: "saude.bem-estar", nome: "Bem-estar" },
      { id: "saude.dentista", nome: "Dentista" },
      { id: "saude.farmacia", nome: "Farmácia" },
      { id: "saude.hospitais-clinicas-e-laboratorios", nome: "Hospitais, clínicas e laboratórios" },
      { id: "saude.otica", nome: "Ótica" },
      { id: "saude.pratica-de-esportes", nome: "Prática de esportes" },
      { id: "saude.saude", nome: "Saúde" },
      { id: "saude.saude-e-bem-estar", nome: "Saúde e bem-estar" },
    ],
  },
  {
    id: "digitais",
    nome: "Serviços digitais",
    icone: "💻",
    subcategorias: [
      { id: "digitais.jogos-e-videogames", nome: "Jogos e videogames" },
      { id: "digitais.servicos-digitais", nome: "Serviços digitais" },
      { id: "digitais.streaming-de-musica", nome: "Streaming de música" },
      { id: "digitais.streaming-de-video", nome: "Streaming de vídeo" },
    ],
  },
  {
    id: "transporte",
    nome: "Transporte",
    icone: "🚗",
    subcategorias: [
      { id: "transporte.aluguel-de-bicicletas", nome: "Aluguel de bicicletas" },
      { id: "transporte.aluguel-de-veiculos", nome: "Aluguel de veículos" },
      { id: "transporte.estacionamentos", nome: "Estacionamentos" },
      { id: "transporte.manutencao-de-veiculos", nome: "Manutenção de veículos" },
      { id: "transporte.multas-de-transito", nome: "Multas de trânsito" },
      { id: "transporte.pedagios-e-pagamentos-no-veiculo", nome: "Pedágios e pagamentos no veículo" },
      { id: "transporte.postos-de-gasolina", nome: "Postos de gasolina" },
      { id: "transporte.servicos-automotivos", nome: "Serviços automotivos" },
      { id: "transporte.taxas-e-impostos-sobre-veiculos", nome: "Taxas e impostos sobre veículos" },
      { id: "transporte.taxi-e-transporte-privado-urbano", nome: "Táxi e transporte privado urbano" },
      { id: "transporte.transporte", nome: "Transporte" },
      { id: "transporte.transporte-publico", nome: "Transporte público" },
    ],
  },
  {
    id: "moradia",
    nome: "Moradia",
    icone: "🏠",
    subcategorias: [
      { id: "moradia.agua", nome: "Água" },
      { id: "moradia.aluguel", nome: "Aluguel" },
      { id: "moradia.celular", nome: "Celular" },
      { id: "moradia.eletricidade", nome: "Eletricidade" },
      { id: "moradia.gas", nome: "Gás" },
      { id: "moradia.impostos-sobre-moradia", nome: "Impostos sobre moradia" },
      { id: "moradia.internet", nome: "Internet" },
      { id: "moradia.moradia", nome: "Moradia" },
      { id: "moradia.servicos-de-utilidade-publica", nome: "Serviços de utilidade pública" },
      { id: "moradia.telecomunicacao", nome: "Telecomunicação" },
      { id: "moradia.tv", nome: "TV" },
      { id: "moradia.utensilios-para-casa", nome: "Utensílios para casa" },
    ],
  },
  {
    id: "lazer",
    nome: "Lazer e entretenimento",
    icone: "🎬",
    subcategorias: [
      { id: "lazer.aeroportos-e-cias-aereas", nome: "Aeroportos e cias. aéreas" },
      { id: "lazer.bilhetes", nome: "Bilhetes" },
      { id: "lazer.cinema-teatro-e-concertos", nome: "Cinema, Teatro e Concertos" },
      { id: "lazer.estadios-e-arenas", nome: "Estádios e arenas" },
      { id: "lazer.hospedagem", nome: "Hospedagem" },
      { id: "lazer.lazer", nome: "Lazer" },
      { id: "lazer.museus-e-pontos-turisticos", nome: "Museus e pontos turísticos" },
      { id: "lazer.passagem-de-onibus", nome: "Passagem de ônibus" },
      { id: "lazer.programas-de-milhagem", nome: "Programas de milhagem" },
      { id: "lazer.viagens", nome: "Viagens" },
    ],
  },
  {
    id: "financas",
    nome: "Finanças",
    icone: "💰",
    subcategorias: [
      { id: "financas.ajuste-de-margem", nome: "Ajuste de margem" },
      { id: "financas.emprestimo-estudantil", nome: "Empréstimo estudantil" },
      { id: "financas.emprestimos", nome: "Empréstimos" },
      /**
       * ESTORNOS E DESCONTOS (pedido dele, 12/08), e o grupo é FINANÇAS, não Renda.
       *
       * A primeira tentativa foi Renda, e estava errada: Renda responde "quanto eu
       * ganho?", e estorno não é ganho. É dinheiro voltando de uma compra que não valeu,
       * então pendurá-lo ali infla a receita do mês com algo que nunca foi receita, e o
       * relatório passa a mentir para cima.
       *
       * Finanças é a casa das movimentações que não são nem receita nem despesa:
       * transferência, pagamento de fatura e, principalmente, «Ajuste de margem», que é a
       * irmã mais próxima. Estorno é uma CORREÇÃO, e correção mora junto de correção.
       *
       * OS DOIS NOMES NUMA SUBCATEGORIA SÓ: "estorno" e "desconto" respondem à mesma
       * pergunta de relatório, "quanto voltou?". Separar em duas só criaria a dúvida de
       * onde lançar cashback, que é as duas coisas ao mesmo tempo.
       */
      { id: "financas.estornos-e-descontos", nome: "Estornos e descontos" },
      { id: "financas.financiamento-de-veiculos", nome: "Financiamento de veículos" },
      { id: "financas.financiamento-imobiliario", nome: "Financiamento imobiliário" },
      { id: "financas.investimentos", nome: "Investimentos" },
      { id: "financas.pagamento-de-cartao-de-credito", nome: "Pagamento de cartão de crédito" },
      { id: "financas.renda-fixa", nome: "Renda fixa" },
      { id: "financas.renda-variavel", nome: "Renda variável" },
      { id: "financas.transferencia-pix", nome: "Transferência - PIX" },
      { id: "financas.transferencias", nome: "Transferências" },
    ],
  },
  {
    id: "renda",
    nome: "Renda",
    icone: "💵",
    subcategorias: [
      { id: "renda.aposentadoria", nome: "Aposentadoria" },
      { id: "renda.atividades-de-empreendedorismo", nome: "Atividades de empreendedorismo" },
      { id: "renda.auxilio-do-governo", nome: "Auxílio do governo" },
      { id: "renda.renda", nome: "Renda" },
      { id: "renda.renda-nao-recorrente", nome: "Renda não-recorrente" },
      { id: "renda.salario", nome: "Salário" },
    ],
  },
  {
    id: "educacao",
    nome: "Educação",
    icone: "📚",
    subcategorias: [
      { id: "educacao.creche", nome: "Creche" },
      { id: "educacao.cursos-online", nome: "Cursos online" },
      { id: "educacao.educacao", nome: "Educação" },
      { id: "educacao.escola", nome: "Escola" },
      { id: "educacao.universidade", nome: "Universidade" },
    ],
  },
  {
    id: "impostos",
    nome: "Impostos e taxas",
    icone: "📋",
    subcategorias: [
      { id: "impostos.imposto-de-renda", nome: "Imposto de renda" },
      { id: "impostos.imposto-sobre-investimentos", nome: "Imposto sobre investimentos" },
      { id: "impostos.impostos", nome: "Impostos" },
      { id: "impostos.impostos-sobre-operacoes-financeiras", nome: "Impostos sobre operações financeiras" },
      { id: "impostos.taxas-bancarias", nome: "Taxas bancárias" },
      { id: "impostos.taxas-de-cartao-de-credito", nome: "Taxas de cartão de crédito" },
      { id: "impostos.taxas-de-conta-corrente", nome: "Taxas de conta corrente" },
      { id: "impostos.taxas-sobre-transferencias-e-caixa-eletronico", nome: "Taxas sobre transferências e caixa eletrônico" },
    ],
  },
  {
    id: "seguros",
    nome: "Seguros",
    icone: "🛡️",
    subcategorias: [
      { id: "seguros.seguro-de-veiculos", nome: "Seguro de veículos" },
      { id: "seguros.seguro-de-vida", nome: "Seguro de vida" },
      { id: "seguros.seguro-residencial", nome: "Seguro residencial" },
      { id: "seguros.seguro-saude", nome: "Seguro saúde" },
      { id: "seguros.seguros", nome: "Seguros" },
    ],
  },
  {
    id: "apostas",
    nome: "Apostas e jogos",
    icone: "🎰",
    subcategorias: [
      { id: "apostas.apostas", nome: "Apostas" },
      { id: "apostas.apostas-online", nome: "Apostas online" },
      { id: "apostas.loteria", nome: "Loteria" },
    ],
  },
  {
    id: "doacoes",
    nome: "Doações",
    icone: "🎁",
    subcategorias: [
      { id: "doacoes.doacoes", nome: "Doações" },
    ],
  },
  {
    id: "familia",
    nome: "Família e repasses",
    icone: "👪",
    subcategorias: [
      { id: "familia.repasses-familia", nome: "Repasses Família" },
    ],
  },
  {
    id: "outros",
    nome: "Outros",
    icone: "📦",
    /**
     * OUTROS NASCE VAZIO (decisão dele, 13/08), e o grupo continua existindo porque
     * EXISTIR é o papel dele: é o pouso das órfãs. `categoriasAgrupadasDoEstado` deixa
     * aqui toda categoria em uso que nenhum grupo reclama, e `adicionarCategoria` põe
     * aqui a que o dono cria à mão. Grupo vazio na fábrica, cheio em uso.
     *
     * O QUE SAIU e por quê:
     *
     * «Estorno» era a casa antiga do estorno. Desde 12/08 havia uma segunda em Finanças
     * («Estornos e descontos») respondendo a mesma pergunta de relatório, quanto voltou, e
     * duas casas partem o relatório em dois sem ninguém ganhar precisão: categoria nenhuma
     * manda no cálculo do estorno, quem manda é o tipo da linha e o sinal do valor.
     *
     * «Outros» e «Serviços» saíram na mesma passada. Um grupo chamado Outros com uma
     * subcategoria chamada Outros não classifica nada, só empurra a pergunta para a
     * frente, e «Serviços» é largo demais para dizer em que o dinheiro foi gasto quando
     * existem 104 nomes ao lado que dizem.
     *
     * Ninguém perde lançamento: a categoria mora nas linhas por NOME, e quem já usava
     * qualquer um destes nomes segue com ele, agora pousado aqui como órfã.
     */
    subcategorias: [],
  },] as const;

/**
 * A lista flat de fábrica, na mesma ordem dos grupos. É o que `config.categorias` guarda
 * e o que o dropdown oferece a quem nunca editou nada.
 */
export const CATEGORIAS_PADRAO: readonly string[] =
  GRUPOS_PADRAO.flatMap(g => g.subcategorias.map(s => s.nome));

/**
 * O emoji de cada grupo, por id. A tela lê daqui em vez de guardar o emoji no plano de
 * cada um: ícone é decisão de produto, e gravá-lo no JSON congelaria a escolha de hoje
 * dentro do arquivo de quem usa o app.
 */
export const ICONE_DO_GRUPO: Readonly<Record<string, string>> =
  Object.fromEntries(GRUPOS_PADRAO.map(g => [g.id, g.icone]));

/** O id de fábrica de uma subcategoria pelo rótulo, ou nada se o nome não é de fábrica. */
export function idDaSubcategoria(nome: string): string | null {
  for (const g of GRUPOS_PADRAO) {
    const s = g.subcategorias.find(x => x.nome === nome);
    if (s) return s.id;
  }
  return null;
}
