// CATEGORIAS EDITÁVEIS (spec 31/07, item 3), e a trava que elas obrigam.
//
// A lista de `CATEGORIAS` era lei: vinte nomes fixos no código, com nomes de pessoas no
// meio. Agora ela é SUGESTÃO INICIAL, e o plano carrega a sua própria
// lista em `config.categorias`. Quem chega de fora renomeia, acrescenta e remove.
//
// O QUE NÃO PODE ACONTECER: uma categoria exerce um PAPEL no motor, o de repasse da
// família, e até 31/07 esse papel era a própria string "Repasses Família". Renomear a
// categoria pela tela teria empurrado as saídas de repasse do plano do dono de
// `repSai` para `sai`, derrubando a sobra e zerando família, a receber e o P&L do grupo
// de uma vez. Por isso renomear a categoria de repasse move as linhas E o ponteiro
// `config.categoriaRepasses` no MESMO passo, e remover essa categoria é bloqueado
// enquanto existir linha usando.
//
// NADA AQUI APAGA REGISTRO DO DONO. Remover uma categoria a tira da LISTA, e só: as
// linhas que a usam continuam exatamente como estão, com o nome que ele digitou. A
// prévia diz quantas são, para ele decidir de olho aberto.

import { Ajuste, EstadoOutliers, ExecucaoMes, GrupoCategoriaPlano, Linha, REPASSES } from "@/types/outliers";
import { CATEGORIAS_PADRAO, GRUPOS_PADRAO } from "@/lib/categoriasPadrao";
import { catRepasses } from "@/lib/outliers";
import { avulsasDo, novoId } from "@/lib/avulsas";

/** A hierarquia de fábrica no formato que o plano grava (rótulos, sem os ids de fábrica). */
function gruposDeFabrica(): GrupoCategoriaPlano[] {
  return GRUPOS_PADRAO.map(g => ({
    id: g.id,
    nome: g.nome,
    subcategorias: g.subcategorias.map(s => s.nome),
  }));
}

/**
 * A TAXONOMIA QUE ESTE CÓDIGO ENTREGA. Subir esta string faz todo plano ACRESCENTAR o que
 * faltar da lista de fábrica, preservando o que ele já tem (ver `adotarTaxonomiaDeFabrica`).
 *
 * O sufixo conta o que mudou, e não o número de grupos: continuam sendo 16 grupos.
 *
 *   -estornos       12/08  entrou «Estornos e descontos», em FINANÇAS (a versão anterior
 *                          dizia Renda, resquício da primeira tentativa: o comentário de
 *                          `categoriasPadrao.ts` conta por que Renda estava errado)
 *   -estorno-unico  13/08  saiu «Estorno» de Outros, a casa antiga da mesma pergunta, e
 *                          quem já usava o nome velho é MOVIDO para o novo
 *   -outros-vazio   13/08  Outros passou a nascer SEM subcategoria nenhuma, e a
 *                          aposentadoria passou a mudar de GRUPO além de mudar de nome
 *
 * SUBIR O CARIMBO NÃO É FORMALIDADE, e este último caso mostra por quê: o dono JÁ tinha
 * aberto o app com a versão anterior, então o plano dele já estava carimbado e a migração
 * não rodaria de novo. Sem a string nova, o conserto do «Estornos e descontos aparecendo
 * em dois grupos» nunca chegaria na tela dele. Toda mudança de fábrica precisa do seu
 * carimbo, mesmo que a anterior tenha vivido poucas horas.
 */
export const TAXONOMIA_ATUAL = "2026-08-fabrica-16-outros-vazio";

/**
 * SUBCATEGORIA APOSENTADA E PARA ONDE ELA VAI. Cada par aqui é uma casa que fechou, com o
 * destino de quem morava nela: a adoção da taxonomia renomeia antes de mesclar, então
 * nenhum lançamento fica apontando para um rótulo que a lista não oferece mais.
 *
 * Aposentar por renomeação, e não por remoção, é o que separa "arrumar a lista" de
 * "sumir com o registro dele". A categoria mora nas linhas por NOME.
 */
const APOSENTADAS: readonly (readonly [de: string, para: string])[] = [
  ["Estorno", "Estornos e descontos"],
];

/** o grupo de fábrica que reclama esse nome, quando existe algum */
function grupoDeFabricaDe(nome: string): string | undefined {
  return GRUPOS_PADRAO.find(g => g.subcategorias.some(s => s.nome === nome))?.id;
}

/**
 * APOSENTAR É MUDAR DE ENDEREÇO, e não só de nome. Foi o defeito que ele viu na tela em
 * 13/08: "Estornos e descontos mostra em Outros e em Finanças".
 *
 * `renomearCategoria` troca o nome DENTRO do grupo onde ele estava, que é o certo quando o
 * dono renomeia à mão (ele quis outro rótulo, não outra gaveta). Na aposentadoria isso vira
 * defeito: o «Estorno» que morava em Outros virou «Estornos e descontos» ainda em Outros, e
 * a mescla acrescentou o mesmo nome em Finanças logo depois. Duas gavetas, um nome.
 *
 * A limpeza tira o nome de todo grupo que NÃO é a casa dele na fábrica. A mescla, que roda
 * em seguida, o devolve na casa certa; e nome que a fábrica não conhece fica onde está,
 * porque aí não existe casa certa para reclamar.
 */
function soNaCasaDeFabrica(
  grupos: GrupoCategoriaPlano[], nome: string,
): GrupoCategoriaPlano[] {
  const casa = grupoDeFabricaDe(nome);
  if (!casa) return grupos;
  return grupos.map(g => (g.id === casa
    ? g
    : { ...g, subcategorias: g.subcategorias.filter(c => c !== nome) }));
}

/**
 * FAZ UM PLANO QUE JÁ EXISTE ADOTAR A TAXONOMIA DE FÁBRICA (pedido dele, 11/08).
 *
 * A troca da lista de fábrica não chegava em quem já usava o app, e ele viu na hora:
 * "a página de configurações não reflete ainda as novas categorias?". Não refletia
 * mesmo. O plano dele tem `config.categorias` gravada, e a regra de sempre é que a lista
 * do plano vence a de fábrica, senão trocar a constante mexeria na tela de quem nunca
 * pediu. O carimbo `config.taxonomia` é o que separa "nunca adotou esta versão" de
 * "adotou e depois editou": a migração roda UMA vez por versão de taxonomia e nunca mais.
 *
 * O QUE ELA APAGA é a lista escolhida, com autorização dele ("se tiver as minhas pode
 * apagar"). O QUE ELA NÃO APAGA é lançamento: nenhuma linha é tocada aqui, e as
 * categorias em uso que não existem na fábrica seguem oferecidas por
 * `categoriasDoEstado` e aparecem em «Outros».
 *
 * A EXCEÇÃO É O PAPEL DE REPASSE. Se o ponteiro `config.categoriaRepasses` apontar para
 * um nome que a fábrica não tem (alguém renomeou a categoria de repasse um dia), ele
 * entra no grupo «Família e repasses» em vez de ficar apontando para fora da lista. Sem
 * isso, esta migração seria mais um jeito de deixar o ponteiro órfão, que é o defeito
 * que este arquivo inteiro existe para impedir.
 */
export function adotarTaxonomiaDeFabrica(entrada: EstadoOutliers): EstadoOutliers {
  if (entrada.config.taxonomia === TAXONOMIA_ATUAL) return entrada;

  /* AS CASAS QUE FECHARAM MUDAM DE ENDEREÇO ANTES DA MESCLA. `renomearCategoria` já leva
     junto linha, avulsa, ajuste de fechamento, lista e grupo, que é exatamente o conjunto
     que precisa andar para ninguém ficar apontando para um rótulo aposentado. Vem antes
     do delta de propósito: depois, a mescla acrescentaria o nome novo por fora e o plano
     terminaria com os dois. */
  const renomeado = APOSENTADAS.reduce(
    (e, [de, para]) => renomearCategoria(e, de, para), entrada,
  );
  /* E DEPOIS ELAS SAEM DA GAVETA VELHA. Renomear sozinho deixava o nome novo onde o velho
     morava, e a mescla o acrescentava também na casa de fábrica: era o «Estornos e
     descontos em Outros E em Finanças» que ele viu na tela. */
  const estado = APOSENTADAS.reduce((e, [, para]) => (
    e.config.gruposCategorias?.length
      ? { ...e, config: { ...e.config, gruposCategorias: soNaCasaDeFabrica(e.config.gruposCategorias, para) } }
      : e
  ), renomeado);

  const papel = catRepasses(estado);
  const grupos = gruposDeFabrica();
  const temPapel = grupos.some(g => g.subcategorias.includes(papel));
  const comPapel = temPapel
    ? grupos
    : grupos.map(g => (g.id === "familia"
      ? { ...g, subcategorias: [...g.subcategorias, papel] }
      : g));

  /**
   * ADOTAR PASSOU A ACRESCENTAR, NÃO A SUBSTITUIR (decisão dele, 12/08: "pode só
   * acrescentar ele às categorias de fábrica, pode mesclar").
   *
   * Até aqui esta função devolvia a lista de fábrica CRUA, por cima da do plano. Isso
   * servia enquanto subir a versão era gesto raro de migração, mas cobrava um preço que
   * ninguém tinha escolhido: qualquer categoria que o dono tivesse criado à mão sumia
   * junto, calada, no primeiro boot depois da atualização. Numa lista de 104 nomes que
   * ele mesmo arrumou, isso é destruir trabalho para entregar uma linha nova.
   *
   * Agora o que chega é o DELTA: o que o plano já tem fica exatamente onde está, na ordem
   * dele, e só entra o de fábrica que faltava. Acrescentar é reversível (basta apagar a
   * categoria nova); substituir não era.
   */
  const categoriasExistentes = listaEscolhida(estado);
  const jaTem = new Set(categoriasExistentes);
  const grupoDoPlano = new Map(
    (estado.config.gruposCategorias ?? []).map(g => [g.id, g]),
  );
  const mesclados = comPapel.map(fab => {
    const meu = grupoDoPlano.get(fab.id);
    if (!meu) return fab;
    const faltando = fab.subcategorias.filter(s => !meu.subcategorias.includes(s));
    return { ...meu, subcategorias: [...meu.subcategorias, ...faltando] };
  });
  // grupo que só existe no plano (criado por ele) não pode evaporar por não estar na fábrica
  const soDoPlano = (estado.config.gruposCategorias ?? [])
    .filter(g => !comPapel.some(f => f.id === g.id));
  const gruposFinais = [...mesclados, ...soDoPlano];

  /* A APOSENTADORIA PODE CRIAR NOME REPETIDO, e este é o caso real: quem rodou a adoção
     de 12/08 ficou com «Estornos e descontos» na lista E com «Estorno» do lado. Renomear
     um no outro deixa o mesmo nome duas vezes, e o gerenciador mostraria a categoria em
     dobro. A limpeza é aqui, no fim, e não dentro do `renomearCategoria`: lá o dono está
     renomeando uma categoria de cada vez, à mão, e colidir com um nome existente é coisa
     que a tela dele já trata. */
  const semRepetir = (nomes: string[]) => [...new Set(nomes)];

  return {
    ...estado,
    config: {
      ...estado.config,
      taxonomia: TAXONOMIA_ATUAL,
      gruposCategorias: gruposFinais.map(
        g => ({ ...g, subcategorias: semRepetir(g.subcategorias) }),
      ),
      categorias: semRepetir([
        ...categoriasExistentes,
        ...gruposFinais.flatMap(g => g.subcategorias).filter(s => !jaTem.has(s)),
      ]),
    },
  };
}

/**
 * A LISTA ESCOLHIDA: a do plano ou, na ausência dela, a sugestão de fábrica. É esta que
 * adicionar, renomear e remover editam, porque é esta que fica GRAVADA em
 * `config.categorias`. Estado gravado antes deste campo se comporta como sempre se
 * comportou, sem migração nenhuma no caminho.
 */
function listaEscolhida(estado: EstadoOutliers): string[] {
  if (estado.config.gruposCategorias?.length) {
    return estado.config.gruposCategorias.flatMap(g => g.subcategorias);
  }
  return estado.config.categorias ?? [...CATEGORIAS_PADRAO];
}

/** Grava grupos e mantém `config.categorias` espelhada, na ordem das subcategorias. */
function persistirGrupos(estado: EstadoOutliers, grupos: GrupoCategoriaPlano[]): EstadoOutliers {
  return {
    ...estado,
    config: {
      ...estado.config,
      gruposCategorias: grupos,
      categorias: grupos.flatMap(g => g.subcategorias),
    },
  };
}

/**
 * Na primeira edição estrutural, materializa a hierarquia a partir da lista flat ou da
 * sugestão de fábrica. Quem só lê continua sem gravar nada até mexer.
 */
function garantirGruposPersistidos(estado: EstadoOutliers): EstadoOutliers {
  if (estado.config.gruposCategorias?.length) return estado;
  const flat = estado.config.categorias;
  // Sem lista própria, o plano recebe a HIERARQUIA DE FÁBRICA inteira, com os ids de
  // grupo dela. Passar a lista de fábrica pela heurística de `categoriasAgrupadas`
  // devolveria os sete grupos genéricos ("Casa e moradia", "Saúde, lazer e pessoal") e
  // jogaria metade das 104 subcategorias em «Só no seu plano», porque a heurística é de
  // regex e nasceu para adivinhar rótulo inventado, não para reagrupar a taxonomia.
  const grupos = flat
    ? categoriasAgrupadas(flat).map(g => ({
        id: g.id,
        nome: g.rotulo,
        subcategorias: [...g.categorias],
      }))
    : gruposDeFabrica();
  return persistirGrupos(estado, grupos);
}

/** Sincroniza subcategorias nos grupos quando renomear ou remover pela lista flat. */
function gruposAposRenomearSub(
  grupos: GrupoCategoriaPlano[], de: string, para: string,
): GrupoCategoriaPlano[] {
  return grupos.map(g => ({
    ...g,
    subcategorias: g.subcategorias.map(c => (c === de ? para : c)),
  }));
}

function gruposAposRemoverSub(grupos: GrupoCategoriaPlano[], alvo: string): GrupoCategoriaPlano[] {
  return grupos.map(g => ({
    ...g,
    subcategorias: g.subcategorias.filter(c => c !== alvo),
  }));
}

/**
 * As categorias que a tela OFERECE: a lista escolhida UNIDA às categorias que as linhas
 * do plano realmente usam.
 *
 * A união é a rede de segurança da onda DD-F, e ela é de LEITURA: nada aqui é gravado,
 * e as três mutações continuam mexendo só na lista escolhida. Sem essa rede, mexer na
 * constante apagava categoria de gente: o plano do dono não tem `config.categorias`,
 * então ele cai na sugestão, e ele tem linhas em categorias que eram nomes de pessoas.
 * Trocar os nomes da constante teria sumido com elas do dropdown, deixando essas
 * linhas apontando para uma categoria que a lista não oferece mais. E o problema já
 * existia antes de qualquer renomeação: o arquivo dele usa "Outras Entradas" e
 * "Alimentação", que NUNCA estiveram na constante e por isso não apareciam na hora de
 * escolher, mesmo com lançamento em cima.
 *
 * A ordem é intencional: primeiro a lista escolhida, na ordem dela, e só depois as
 * herdadas do dado (plano e execução), para o dropdown não embaralhar do dia para a noite.
 *
 * Consequência declarada em `removerCategoria`: tirar da lista uma categoria que ainda
 * tem lançamento não a esconde; ela sai sozinha quando o último lançamento sair dela.
 */
export function categoriasDoEstado(estado: EstadoOutliers): string[] {
  const lista = listaEscolhida(estado);
  const vistas = new Set(lista);
  const emUso: string[] = [];
  for (const l of estado.linhas) {
    const c = nomeDaCategoria(l.categoria);
    if (!c || vistas.has(c)) continue;
    vistas.add(c);
    emUso.push(c);
  }
  // O "+" grava uma execução, não uma linha. A forma interna não pode decidir se a
  // categoria escolhida continua disponível no próximo lançamento, nos filtros e na
  // hierarquia; registro antigo sem categoria segue sem inventar nome nenhum.
  for (const a of avulsasDo(estado)) {
    const c = nomeDaCategoria(a.categoria ?? "");
    if (!c || vistas.has(c)) continue;
    vistas.add(c);
    emUso.push(c);
  }
  return emUso.length ? [...lista, ...emUso] : lista;
}

/** O nome útil de uma categoria: sem espaço nas pontas, e vazio não é categoria. */
function nomeDaCategoria(nome: string): string {
  return nome.trim();
}

/** O que remover ou renomear uma categoria vai encostar, medido ANTES de acontecer. */
export interface PreviaDaCategoria {
  /** linhas do plano que usam a categoria hoje */
  linhas: number;
  /** avulsas que a usam (elas dividem a mesma lista desde o formulário único) */
  avulsas: number;
  /** a categoria exerce o papel de repasse da família neste plano */
  ehPapelDeRepasse: boolean;
  /**
   * Remover é PROIBIDO: é o papel de repasse e existe registro usando. Tirar o nome da
   * lista deixaria o ponteiro do motor apontando para uma categoria que a tela não
   * mostra mais, e o dono não teria como devolver aquelas linhas para o lugar.
   */
  removerBloqueado: boolean;
}

export function previaDaCategoria(estado: EstadoOutliers, nome: string): PreviaDaCategoria {
  const alvo = nomeDaCategoria(nome);
  const linhas = estado.linhas.filter(l => l.categoria === alvo).length;
  const avulsas = avulsasDo(estado).filter(a => a.categoria === alvo).length;
  const ehPapelDeRepasse = alvo !== "" && alvo === catRepasses(estado);
  return {
    linhas,
    avulsas,
    ehPapelDeRepasse,
    removerBloqueado: ehPapelDeRepasse && linhas + avulsas > 0,
  };
}

/** Os ajustes do mês com a categoria trocada, ou o MESMO mês quando nenhum casa. */
/**
 * O `?.` NÃO É PARANOIA, é o preço de esta função ter mudado de vizinhança em 13/08.
 * Enquanto `renomearCategoria` só rodava quando o dono renomeava uma categoria na tela, a
 * entrada era sempre um estado inteiro, montado pelo app. Agora ela também roda na ADOÇÃO
 * DA TAXONOMIA, que recebe o que estiver gravado no disco: mês antigo salvo antes de
 * `ajustes` existir, arquivo de outra versão, execução escrita à mão. `ajustes` é
 * obrigatório no TIPO e opcional na REALIDADE, e migração que confia no tipo quebra a
 * abertura do app de quem tem histórico, que é exatamente quem mais tem a perder.
 */
function execucaoRenomeada(ex: ExecucaoMes, de: string, para: string): ExecucaoMes {
  if (!ex.ajustes?.some(a => a.categoria === de)) return ex;
  const ajustes: Ajuste[] = ex.ajustes.map(a => (a.categoria === de ? { ...a, categoria: para } : a));
  return { ...ex, ajustes };
}

/**
 * Renomear a categoria em TODO lugar onde ela é um nome: as linhas, as avulsas e os
 * ajustes de fechamento e as regras do banco. O valor de cada registro segue intocado; o que muda é o rótulo.
 *
 * E, quando `de` é o papel de repasse, o PONTEIRO vai junto no mesmo passo. É a trava
 * inteira do item 8 do spec: o motor lê o papel (`catRepasses`), o papel passa a apontar
 * para o nome novo, e a família continua vendo exatamente as mesmas linhas de antes.
 * Fazer as duas coisas em passos separados abriria uma janela em que o plano do dono
 * ficaria sem repasse nenhum, e é justamente essa janela que derruba a sobra do mês.
 *
 * Nome em branco, dos dois lados, ou destino igual à origem devolvem o MESMO estado, na
 * mesma referência: nenhum cache por WeakMap esfria à toa.
 */
export function renomearCategoria(estado: EstadoOutliers, de: string, para: string): EstadoOutliers {
  const origem = nomeDaCategoria(de);
  const destino = nomeDaCategoria(para);
  if (!origem || !destino || origem === destino) return estado;

  const linhas: Linha[] = estado.linhas.map(
    l => (l.categoria === origem ? { ...l, categoria: destino } : l),
  );
  const avulsas = avulsasDo(estado);
  const execucoes: Record<number, ExecucaoMes> = {};
  for (const chave of Object.keys(estado.execucoes)) {
    const mi = Number(chave);
    execucoes[mi] = execucaoRenomeada(estado.execucoes[mi], origem, destino);
  }
  const lista = listaEscolhida(estado);
  const categorias = lista.includes(origem)
    ? lista.map(c => (c === origem ? destino : c))
    // categoria que nunca esteve na lista (veio de arquivo antigo) entra agora com o
    // nome novo: renomear não pode ser o jeito de sumir com ela do gerenciador
    : [...lista, destino];

  return {
    ...estado,
    config: {
      ...estado.config,
      categorias,
      ...(origem === catRepasses(estado) ? { categoriaRepasses: destino } : {}),
      ...(estado.config.gruposCategorias?.length
        ? { gruposCategorias: gruposAposRenomearSub(estado.config.gruposCategorias, origem, destino) }
        : {}),
    },
    linhas,
    ...(avulsas.length
      ? { avulsas: avulsas.map(a => (a.categoria === origem ? { ...a, categoria: destino } : a)) }
      : {}),
    // a regra do banco aponta a categoria pelo nome (§2.4): sem isto ela pararia em silêncio. O
    // budget dela (F1) vai junto
    ...(estado.doBanco?.regras?.length
      ? { doBanco: { ...estado.doBanco, regras: estado.doBanco.regras.map(r => (r.destino.categoria === origem ? { ...r, destino: { ...r.destino, categoria: destino } } : r)) } }
      : {}),
    execucoes,
  };
}

/** Acrescenta subcategoria à lista. Nome repetido ou em branco não faz nada. */
export function adicionarCategoria(estado: EstadoOutliers, nome: string): EstadoOutliers {
  const novo = nomeDaCategoria(nome);
  const lista = listaEscolhida(estado);
  if (!novo || lista.includes(novo)) return estado;

  const e = garantirGruposPersistidos(estado);
  const grupos = e.config.gruposCategorias!;
  const alvo = grupos.find(g => g.id === "outros") ?? grupos[grupos.length - 1];
  if (!alvo) return e;
  return adicionarSubcategoriaNoGrupo(e, alvo.id, novo);
}

/**
 * Tira a categoria da LISTA, e só isso: nenhuma linha do dono é reescrita nem apagada.
 * Uma linha que continue com aquele nome segue somando no lugar de sempre, e o
 * gerenciador da DD-B avisa a contagem (`previaDaCategoria`) antes de o dono confirmar.
 *
 * Desde a DD-F, com a união de `categoriasDoEstado`, sair da lista escolhida não é o
 * mesmo que sair do dropdown: enquanto houver lançamento usando o nome, ele continua
 * sendo oferecido, e some sozinho quando o último lançamento deixar de usá-lo. É a
 * troca consciente: uma categoria em uso que a tela não oferecesse mais seria uma
 * gaveta invisível, impossível de reabrir sem editar JSON na mão.
 *
 * Devolve o MESMO estado quando a remoção é bloqueada (papel de repasse com registro
 * usando) ou quando o nome nem está na lista: a decisão de bloquear mora aqui, no
 * motor, e não na tela, para nenhuma tela futura conseguir contorná-la.
 */
export function removerCategoria(estado: EstadoOutliers, nome: string): EstadoOutliers {
  const alvo = nomeDaCategoria(nome);
  const lista = listaEscolhida(estado);
  if (!alvo || !lista.includes(alvo)) return estado;
  if (previaDaCategoria(estado, alvo).removerBloqueado) return estado;
  const novaLista = lista.filter(c => c !== alvo);
  return {
    ...estado,
    config: {
      ...estado.config,
      categorias: novaLista,
      ...(estado.config.gruposCategorias?.length
        ? { gruposCategorias: gruposAposRemoverSub(estado.config.gruposCategorias, alvo) }
        : {}),
    },
  };
}

/**
 * MOVE OS LANÇAMENTOS PARA OUTRA SUBCATEGORIA E TIRA A ANTIGA DA LISTA, num passo só.
 *
 * Nasceu do defeito que ele viu em 14/08: "na categoria Outros tem subcategorias que eu
 * não consigo excluir, ele mostra a mensagem de exclusão porém não exclui". «Outros» é
 * onde `gruposCategoriasDoEstado` recolhe a subcategoria ÓRFÃ, a que tem lançamento em
 * cima e não mora em grupo nenhum, e era exatamente ela que não saía: órfã não está na
 * lista escolhida, então `removerCategoria` desistia na primeira linha e devolvia o estado
 * idêntico. A irmã do mesmo defeito é a subcategoria que ESTÁ na lista e tem lançamento:
 * essa saía da lista de verdade e voltava na hora, recolhida como órfã.
 *
 * `removerCategoria` continua existindo e continua certa para o caso dela: subcategoria
 * SEM lançamento sai da lista e pronto, sem perguntar nada a ninguém. O que faltava era o
 * caminho de quem tem lançamento em cima, e ele não podia ser "some da lista mesmo assim":
 * isso deixaria a linha apontando para um rótulo que a tela não oferece mais, a gaveta
 * invisível que este arquivo combate desde a DD-F. Mover primeiro fecha a porta: quando o
 * nome antigo sai, ninguém está mais apontando para ele.
 *
 * A MECÂNICA É `renomearCategoria`, e de propósito. Ela já leva linha, avulsa e ajuste de
 * fechamento no mesmo passo, que é o conjunto inteiro do que guarda o nome de uma
 * categoria; reescrever isso aqui criaria a segunda verdade que a §4 das regras proíbe. A
 * diferença é que ali o destino é um nome NOVO e aqui é um nome que já existe, e é essa
 * diferença que o resto da função trata: o destino não pode terminar em dobro.
 *
 * O PAPEL DE REPASSE NÃO ENTRA, nem de origem nem de destino, e a trava mora aqui e não na
 * tela. `resumoMes` decide o lado do dinheiro comparando a categoria da linha com o papel:
 * mover o papel para uma subcategoria que já tem linhas próprias faria as saídas dela
 * pularem de `sai` para `repSai`, e mover linhas PARA o papel faz o mesmo pelo outro lado.
 * Renomear o papel continua permitido, porque lá o nome de chegada é novo e só as linhas
 * que já eram repasse respondem por ele.
 */
export function moverSubcategoria(
  estado: EstadoOutliers, de: string, para: string,
): EstadoOutliers {
  const origem = nomeDaCategoria(de);
  const destino = nomeDaCategoria(para);
  if (!origem || !destino || origem === destino) return estado;
  const papel = catRepasses(estado);
  if (origem === papel || destino === papel) return estado;
  // destino tem que ser uma subcategoria que a tela realmente oferece: mover para um nome
  // digitado à toa criaria a órfã que este caminho existe para acabar
  if (!categoriasDoEstado(estado).includes(destino)) return estado;

  /* A LISTA É RECONSTRUÍDA A PARTIR DE ANTES, e não deduplicada depois. `renomearCategoria`
     troca origem por destino no lugar onde a ORIGEM estava, o que é certo quando o destino
     é um nome novo e errado aqui: com «Moradia» na frente e «Pets» no fim, mover uma para
     a outra arrastava «Pets» para a primeira posição. Reordenar a lista do dono não é
     efeito colateral aceitável de tirar uma subcategoria dela.

     A regra é uma só, e vale para a lista e para os grupos: quem JÁ existe fica exatamente
     onde estava, e só a origem sai. Quando o destino ainda não está em lugar nenhum (ele
     também era órfão), aí sim ele ocupa a gaveta e a posição que eram da origem, porque é
     uma casa a mais do que ele tinha e nunca uma a menos. */
  const movido = renomearCategoria(estado, origem, destino);
  const listaAntes = listaEscolhida(estado);
  const destinoJaMorava = listaAntes.includes(destino);
  const grupos = estado.config.gruposCategorias;

  if (!grupos?.length) {
    const categorias = destinoJaMorava
      ? listaAntes.filter(c => c !== origem)
      : listaAntes.includes(origem)
        ? listaAntes.map(c => (c === origem ? destino : c))
        // origem órfã e destino órfão: o destino entra na lista agora, no fim, porque
        // daqui para a frente é ele que tem os lançamentos
        : [...listaAntes, destino];
    return { ...movido, config: { ...movido.config, categorias } };
  }
  return persistirGrupos(movido, destinoJaMorava
    ? gruposAposRemoverSub(grupos, origem)
    : gruposAposRenomearSub(grupos, origem, destino));
}

/** Cria categoria pai (grupo) vazia. Nome repetido ou em branco não faz nada. */
export function adicionarGrupoCategoria(estado: EstadoOutliers, nome: string): EstadoOutliers {
  const novo = nomeDaCategoria(nome);
  if (!novo) return estado;
  const e = garantirGruposPersistidos(estado);
  const grupos = e.config.gruposCategorias!;
  if (grupos.some(g => g.nome.toLowerCase() === novo.toLowerCase())) return e;
  return persistirGrupos(e, [...grupos, { id: novoId("gc"), nome: novo, subcategorias: [] }]);
}

/** Acrescenta subcategoria dentro de um grupo. Nome repetido ou em branco não faz nada. */
export function adicionarSubcategoriaNoGrupo(
  estado: EstadoOutliers, grupoId: string, nome: string,
): EstadoOutliers {
  const sub = nomeDaCategoria(nome);
  if (!sub) return estado;
  const e = garantirGruposPersistidos(estado);
  const grupos = e.config.gruposCategorias!;
  if (grupos.some(g => g.subcategorias.includes(sub))) return e;
  const idx = grupos.findIndex(g => g.id === grupoId);
  if (idx < 0) return e;
  const novos = grupos.map((g, i) => (i === idx ? { ...g, subcategorias: [...g.subcategorias, sub] } : g));
  return persistirGrupos(e, novos);
}

/** Renomeia só o rótulo da categoria pai; as subcategorias e lançamentos não se mexem. */
export function renomearGrupoCategoria(
  estado: EstadoOutliers, grupoId: string, nome: string,
): EstadoOutliers {
  const novo = nomeDaCategoria(nome);
  if (!novo || !estado.config.gruposCategorias?.length) return estado;
  const grupos = estado.config.gruposCategorias;
  const alvo = grupos.find(g => g.id === grupoId);
  if (!alvo || alvo.nome === novo) return estado;
  if (grupos.some(g => g.id !== grupoId && g.nome.toLowerCase() === novo.toLowerCase())) return estado;
  return persistirGrupos(
    estado,
    grupos.map(g => (g.id === grupoId ? { ...g, nome: novo } : g)),
  );
}

/**
 * Tira categoria pai vazia da configuração. Grupo com subcategoria, mesmo sem
 * lançamento, fica: tirar o grupo apagaria gavetas que o dono criou de propósito.
 */
export function removerGrupoCategoria(estado: EstadoOutliers, grupoId: string): EstadoOutliers {
  if (!estado.config.gruposCategorias?.length) return estado;
  const g = estado.config.gruposCategorias.find(x => x.id === grupoId);
  if (!g || g.subcategorias.length > 0) return estado;
  return persistirGrupos(
    estado,
    estado.config.gruposCategorias.filter(x => x.id !== grupoId),
  );
}

/**
 * Grupos para a tela de configurações: persistidos ou inferidos da lista flat, com as
 * subcategorias órfãs (as que só existem nas linhas) recolhidas em «Outros».
 *
 * «SÓ NO SEU PLANO» ACABOU (pedido dele, 11/08): "o usuário pode cadastrar um item em uma
 * categoria, então não faz sentido isso". Ele tem razão. Aquele grupo nasceu como
 * vitrine do que a heurística de agrupamento não sabia classificar, e virou obsoleto no
 * dia em que a hierarquia passou a ser editável: com grupos de verdade na tela, uma
 * gaveta chamada "as que eu não soube guardar" só expõe uma limitação interna.
 *
 * ELAS NÃO SOMEM, VÃO PARA «OUTROS», e a diferença importa. Órfã aqui é categoria COM
 * lançamento em cima e fora de todo grupo, que é exatamente o caso das antigas dele
 * depois da migração de taxonomia ("Mercado", "Carro", "Pet"). Some-las da tela deixaria
 * lançamento apontando para um nome que o gerenciador não mostra, sem jeito de renomear
 * nem de mover, que é a definição de gaveta invisível que este arquivo combate desde a
 * DD-F. Em «Outros» elas continuam à mão.
 */
export function gruposCategoriasDoEstado(estado: EstadoOutliers): GrupoCategoriaPlano[] {
  const base: GrupoCategoriaPlano[] = estado.config.gruposCategorias?.length
    ? estado.config.gruposCategorias.map(g => ({ ...g, subcategorias: [...g.subcategorias] }))
    // mesma regra do `garantirGruposPersistidos`: quem nunca escolheu lista vê a
    // hierarquia de fábrica, e só quem tem lista flat própria passa pela heurística
    : estado.config.categorias
      ? categoriasAgrupadas(estado.config.categorias).map(g => ({
          id: g.id,
          nome: g.rotulo,
          subcategorias: [...g.categorias],
        }))
      : gruposDeFabrica();

  const oferecidas = categoriasDoEstado(estado);
  const nosGrupos = new Set(base.flatMap(g => g.subcategorias));
  const orfaos = oferecidas.filter(c => !nosGrupos.has(c));
  if (!orfaos.length) return base;

  const idx = base.findIndex(g => g.id === "outros");
  if (idx >= 0) {
    return base.map((g, i) => (i === idx
      ? { ...g, subcategorias: [...g.subcategorias, ...orfaos.filter(o => !g.subcategorias.includes(o))] }
      : g));
  }
  // plano sem «Outros» nenhum (lista flat própria que não gerou o bucket): ele nasce aqui,
  // no fim, que é onde `adicionarCategoria` também procura por ele
  return [...base, { id: "outros", nome: ROTULO_GRUPO.outros, subcategorias: orfaos }];
}

// ---------------------------------------------------------------- agrupamento (UI)

/** Identificadores estáveis dos grupos exibidos no dropdown e no gerenciador. */
export type IdGrupoCategoria =
  | "entradas"
  | "casa"
  | "transporte"
  | "pessoal"
  | "financas"
  | "familia"
  | "outros";

export interface GrupoCategorias {
  id: string;
  rotulo: string;
  categorias: string[];
}

/** Ordem fixa na tela: entradas primeiro, «Outros» por último, que é onde a categoria
 * nova e a órfã caem. */
export const ORDEM_GRUPOS_CATEGORIA: readonly IdGrupoCategoria[] = [
  "entradas",
  "casa",
  "transporte",
  "pessoal",
  "financas",
  "familia",
  "outros",
] as const;

const ROTULO_GRUPO: Record<IdGrupoCategoria, string> = {
  entradas: "Entradas",
  casa: "Casa e moradia",
  transporte: "Transporte",
  pessoal: "Saúde, lazer e pessoal",
  financas: "Metas e compromissos",
  familia: "Família e repasses",
  outros: "Outros",
};

/**
 * Mapa explícito das sugestões de fábrica e de nomes herdados comuns. Nome de pessoa
 * não entra: a heurística abaixo já agrupa "Entradas ..." e "Livre ...". Heurística só entra quando o dono inventa um rótulo novo: adivinhar demais
 * agruparia errado e pioraria o dropdown.
 */
const GRUPO_EXPLICITO: Record<string, IdGrupoCategoria> = {
  "Salário": "entradas",
  "Outras Entradas": "entradas",
  "Moradia": "casa",
  "Mercado": "casa",
  "Alimentação": "casa",
  "Assinaturas": "casa",
  "Transporte": "transporte",
  "Carro": "transporte",
  "Saúde": "pessoal",
  "Pet": "pessoal",
  "Lazer": "pessoal",
  "Viagens": "pessoal",
  "Casamento": "pessoal",
  "Gasto Livre": "pessoal",
  [REPASSES]: "familia",
  "Dívidas/Parcelas": "financas",
  "Investimentos/Metas": "financas",
  "Doações": "financas",
  "Outros": "outros",
};

/**
 * Em qual grupo uma categoria cai na UI.
 *
 * O QUE A HEURÍSTICA NÃO RECONHECE VAI PARA «OUTROS», e não mais para um grupo próprio:
 * «Só no seu plano» era o nome de um balde que só existia para confessar o limite deste
 * regex, e não é assunto do dono.
 */
export function grupoDaCategoria(nome: string): IdGrupoCategoria {
  const limpo = nomeDaCategoria(nome);
  if (!limpo) return "outros";
  if (GRUPO_EXPLICITO[limpo]) return GRUPO_EXPLICITO[limpo];

  const n = limpo.toLowerCase();
  if (/entrada|sal[aá]rio|freela|renda/.test(n)) return "entradas";
  if (/moradia|mercado|aluguel|condom|assinatura|aliment|feira|super/.test(n)) return "casa";
  if (/transporte|carro|combust|uber|posto|ped[aá]gio|estacion/.test(n)) return "transporte";
  if (/sa[uú]de|pet|lazer|viagem|casamento|livre|restaurante|ifood|rol[eê]/.test(n)) return "pessoal";
  if (/d[ií]vida|parcela|invest|meta|doa[cç]/.test(n)) return "financas";
  if (/repasse|fam[ií]lia/.test(n)) return "familia";
  return "outros";
}

/**
 * Particiona a lista flat em grupos, preservando a ordem original dentro de cada
 * bucket. Grupos vazios não aparecem.
 */
export function categoriasAgrupadas(categorias: readonly string[]): GrupoCategorias[] {
  const buckets = new Map<IdGrupoCategoria, string[]>();
  for (const c of categorias) {
    const g = grupoDaCategoria(c);
    const lista = buckets.get(g);
    if (lista) lista.push(c);
    else buckets.set(g, [c]);
  }
  return ORDEM_GRUPOS_CATEGORIA
    .filter(id => (buckets.get(id)?.length ?? 0) > 0)
    .map(id => ({
      id,
      rotulo: ROTULO_GRUPO[id],
      categorias: buckets.get(id)!,
    }));
}

/** Atalho: agrupa exatamente o que `categoriasDoEstado` oferece hoje. */
export function categoriasAgrupadasDoEstado(estado: EstadoOutliers): GrupoCategorias[] {
  const oferecidas = new Set(categoriasDoEstado(estado));
  return gruposCategoriasDoEstado(estado)
    .map(g => ({
      id: g.id,
      rotulo: g.nome,
      categorias: g.subcategorias.filter(c => oferecidas.has(c)),
    }))
    .filter(g => g.categorias.length > 0);
}
