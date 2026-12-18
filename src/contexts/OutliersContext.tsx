// Estado global do Settle: dados persistidos pelo armazenamento (o navegador, por padrão;
// ver lib/armazenamento) + mês selecionado.
//
// A PARTIDA (spec 31/07, item 6): o provider decide, uma vez por sessão, se o app abre
// com o plano salvo, com o arquivo da ponte ou com o onboarding. O seed de demonstração
// morreu em 08/08, por decisão do dono: não há mais caminho que coloque exemplo na tela.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode, SetStateAction } from "react";
import {
  EstadoOutliers, ExecucaoMes, Linha, Meta, Cartao, Conta, Aporte, Ajuste, Avulsa, Budget,
  ConfigOutliers, DestinoDaLigacao, Familiar, Recebimento, RegraDeClassificacao, TipoMovimento, TransferenciaInterna,
} from "@/types/outliers";
import {
  estadoVazio, fecharMes as calcularSnapshot, mesVigente,
  novoAjuste, podeFechar, rolarPendencias, vencimentoDoItem, expandirHorizonteAteHoje,
} from "@/lib/fechamento";
import {
  adicionarCategoria as adicionarCategoriaNoEstado,
  adicionarGrupoCategoria as adicionarGrupoCategoriaNoEstado,
  adicionarSubcategoriaNoGrupo as adicionarSubcategoriaNoGrupoNoEstado,
  moverSubcategoria as moverSubcategoriaNoEstado,
  removerCategoria as removerCategoriaNoEstado,
  removerGrupoCategoria as removerGrupoCategoriaNoEstado,
  renomearCategoria as renomearCategoriaNoEstado,
  renomearGrupoCategoria as renomearGrupoCategoriaNoEstado,
} from "@/lib/categorias";
import { validarEstruturaDoPlano } from "@/lib/validacaoPlano";
import { ArmazenamentoLocal } from "@/lib/armazenamento/local";
import { Sincronizacao } from "@/lib/armazenamento/sincronizacao";
import type { Armazenamento, Carregado, ResultadoSalvar } from "@/lib/armazenamento/tipos";
import { validar } from "@/lib/armazenamento/validar";
import { baixarArquivo } from "@/lib/csv";
import { toast } from "@/components/ui/sonner";
import { gravarTransferencia, removerTransferenciaDoEstado, travaDeContaComTransferencias, travaDeExclusaoTransferencia } from "@/lib/transferencias";
import {
  capturarVinculoInvestimento, fixarVinculosDeInvestimento, snapshotDosInvestimentos, travaDeContaComInvestimentos,
} from "@/lib/investimentos";
import { aplicarImportacaoExtrato, type ResultadoImportacaoExtrato } from "@/lib/aplicarImportacaoExtrato";
import type { LoteImportacaoExtrato } from "@/lib/importacaoExtrato";
import {
  lerBackupPrePonte, recuperarExecucao, conflitoNaRecuperacaoDoExtrato,
} from "@/lib/ponte";
import { familiaresDo } from "@/lib/familia";
import { informarSaldoConta } from "@/lib/contas";
import { definirSaldoInicial, espelharSaldoInicialConfig } from "@/lib/saldoInicial";
import { adotarArquivo, erroDoBackup, HandleArquivo, pastaConfigurada, CHAVE_PASTA_OK, CHAVE_RESGATE_ARQUIVO } from "@/lib/backup";
import {
  avulsasDo, novaAvulsa, gravarLancamento, GravacaoLancamento, hojeISO, novoId,
} from "@/lib/avulsas";
import { idDaMetaRef, novoMovimento, removerOuArquivarMeta, validarAlteracaoDeMovimentos } from "@/lib/caixinhas";
import {
  preservarPagamentosAoAlterarCompras, valorRealAoTickar, alterarCadastroCartao,
} from "@/lib/pagamentosFatura";
import type { BrutoDoBanco, FonteDoBanco } from "@/lib/doBanco/tipos";
import { ligar, motorDoBanco, type RespostaDoBanco } from "@/lib/doBanco";
import {
  concordar as concordarNoPlano, corrigir as corrigirNoPlano, type RespostaDaConferencia, type TipoDaConferencia,
} from "@/lib/classificacaoDoBanco";
import { useLeituraDoBanco, type LeituraDoBancoNoApp } from "./leituraDoBanco";

/** Horizonte do plano que o onboarding ainda não criou: 5 anos, o padrão do rolante. */
const MESES_EM_BRANCO = 60;

/**
 * COMO O APP ENTROU NESTA SESSÃO (spec 31/07, item 6). O seed do plano deixou de ser
 * o chão de todo mundo: quem instala o app não herda o vocabulário de família nenhuma.
 *
 * - "precisaPasta": ainda não indicou onde o JSON será gravado em disco.
 * - "verificando": conferindo se a pasta já foi escolhida neste navegador.
 * - "pronto": achou estado salvo (o caso do dono, que abre exatamente como antes) ou
 *   o plano acabou de nascer aqui dentro. É o único momento em que se grava.
 * - "onboarding": não há nada salvo. É o primeiro plano de alguém: na nuvem, a
 *   porta oferece importar o JSON do plano direto (sem cadastro nem perguntas
 *   obrigatórias); no local, o onboarding de três perguntas. O
 *   `dados-outliers.json` de demonstração na pasta public/ não entra sozinho:
 *   quem clona o repo começa zerado.
 */
type Partida = "verificando" | "precisaPasta" | "pronto" | "onboarding";

export interface ResultadoMovimento { ok: boolean; erro?: string }

interface OutliersCtx {
  estado: EstadoOutliers;
  mesSel: number;
  setMesSel: (mi: number) => void;
  ehSeed: boolean;
  /** Pasta ou fallback de downloads já configurado neste navegador. */
  precisaPasta: boolean;
  confirmarPasta: () => void;
  /** Boot: conferindo pasta antes de decidir onboarding vs app. */
  partida: Partida;
  /**
   * Navegador limpo de verdade: nada salvo e a ponte calada. Quem lê é a porta de
   * entrada em App.tsx, que troca o app inteiro pelo onboarding.
   */
  precisaOnboarding: boolean;
  /** O plano mora neste navegador. Falso na nuvem, onde backup em arquivo não tem papel. */
  modoLocal: boolean;
  erroPersistencia: string | null;
  /** Diz se gravou. O navegador responde na hora; quem responde depois devolve a `Promise`. */
  tentarSalvarLocal: () => boolean | Promise<boolean>;
  expandirHorizonteAteHoje: () => void;
  // mutações (imutáveis: trocam a referência do estado p/ invalidar caches)
  setConfig: (c: Partial<ConfigOutliers>) => void;
  upsertLinha: (l: Linha) => void;
  removerLinha: (id: string) => void;
  setValor: (linhaId: string, mi: number, valor: number) => void;
  /** `nomeAnterior` só na edição com rename: reaponta linhas, avulsas, budgets e ticks. */
  upsertCartao: (c: Cartao, nomeAnterior?: string) => void;
  upsertMeta: (m: Meta) => void;
  removerMeta: (id: string) => void;
  restaurarMeta: (id: string) => void;
  addAporte: (a: Omit<Aporte, "id">) => ResultadoMovimento;
  removerAporte: (id: string) => ResultadoMovimento;
  addMovimentos: (movimentos: Omit<Aporte, "id">[]) => ResultadoMovimento;
  // Caixinhas 2.0: movimento com tipo; aporte/resgate novos mexem no caixa, rendimento nunca
  /**
   * `quem` é texto livre e opcional: sem ele, o movimento simplesmente não tem dono.
   * `conta` é a corrente de onde o aporte saiu (ou onde o resgate caiu), id de `Conta`:
   * fato declarado por ele no registro (23/08), nunca deduzido de nada.
   */
  addMovimento: (metaNome: string, tipo: TipoMovimento, valor: number, data: string, quem?: string, conta?: string) => ResultadoMovimento;
  removerMovimento: (id: string) => ResultadoMovimento;
  /** Desfazer de exclusão: devolve o movimento EXATAMENTE como era (flags incluídas). */
  restaurarMovimento: (m: Aporte) => ResultadoMovimento;
  /**
   * A CONTA DE UM MOVIMENTO JÁ GRAVADO, pelo mesmo motivo do `definirContaDoRecebimento`:
   * o registro de antes do campo existir ganha o selo "sem conta" na lista, e um clique
   * resolve sem apagar a data em que o dinheiro se moveu. `undefined` desmarca.
   */
  definirContaDoMovimento: (id: string, conta?: string) => ResultadoMovimento;
  // execução do mês (fechamento de caixa)
  tickar: (mi: number, chave: string, valorReal?: number) => void;
  destickar: (mi: number, chave: string) => void;
  setSaldoInformado: (mi: number, valor: number) => void;
  addAjuste: (mi: number, a: Omit<Ajuste, "id">) => void;
  removerAjuste: (mi: number, id: string) => void;
  fecharMes: (mi: number) => void;
  reabrirMes: (mi: number) => void;
  upsertBudget: (b: Budget) => void;
  removerBudget: (id: string) => void;
  // patrimônio em espécie: cadastro das contas e a movimentação de saldo delas, que
  // vive na execução do mês e não encosta na tabela de lançamentos
  upsertConta: (c: Conta) => ResultadoMovimento;
  removerConta: (id: string) => ResultadoMovimento;
  upsertTransferencia: (t: Omit<TransferenciaInterna, "id"> & { id?: string }, confirmacoes?: Record<string, boolean>, movimentoCaixinhaId?: string) => ResultadoMovimento;
  removerTransferencia: (id: string) => ResultadoMovimento;
  /** Rendimento em branco fica em branco: "não sei ainda" não é zero. */
  setSaldoConta: (mi: number, contaId: string, saldo: number, rendimento?: number, dataReferencia?: string,
    confirmacoesTransferencias?: Record<string, boolean>) => ResultadoMovimento;
  importarExtrato: (lote: LoteImportacaoExtrato, confirmarFaturasPagas?: boolean) => ResultadoImportacaoExtrato;
  /** A cotação do dia, digitada por ele: o app é offline e não busca cotação nenhuma. */
  setCotacaoDolar: (mi: number, valor: number) => void;
  // o saldo separado por conta corrente (spec 01/08). AS QUATRO SÃO DECLARAÇÃO DELE, e
  // nenhuma delas atribui conta a coisa nenhuma sozinha: sem estas chamadas, o estado
  // segue idêntico e o saldo segue consolidado como sempre foi.
  /** De qual conta corrente sai o dinheiro da linha; `undefined` desmarca. */
  setContaDaLinha: (linhaId: string, contaId?: string) => void;
  /** Qual conta corrente paga a fatura do cartão; `undefined` desmarca. */
  setContaDoCartao: (cartaoNome: string, contaId?: string) => void;
  /**
   * A REVISÃO EM LOTE das linhas de conta corrente, no espírito da revisão por dono que
   * a despersonalização inaugurou: ele marca o que é dele, aplica de uma vez, e nada vem
   * marcado de fábrica.
   */
  classificarLinhas: (ids: string[], contaId?: string) => void;
  /**
   * Quanto a conta corrente tinha no mês zero. Só mexe em conta CADASTRADA: a Conta
   * Principal implícita não é cadastro, e o saldo inicial dela é o `config.saldoInicial`
   * de sempre, que continua sendo o total.
   */
  setSaldoInicialConta: (contaId: string, saldoInicial?: number) => void;
  // execução do dia a dia: o lançamento que já aconteceu
  addAvulsa: (a: Omit<Avulsa, "id">) => void;
  editarAvulsa: (a: Avulsa) => void;
  removerAvulsa: (id: string) => void;
  /**
   * UM LANÇAMENTO SÓ: grava o lançamento na forma que a data escolheu (execução ou
   * linha do plano) e converte de uma para a outra em silêncio quando for o caso.
   */
  salvarLancamento: (g: GravacaoLancamento) => void;
  // família (contas a receber)
  upsertFamiliar: (f: Familiar) => void;
  removerFamiliar: (id: string) => void;
  addRecebimento: (mi: number, familiarId: string, r: Recebimento) => void;
  removerRecebimento: (mi: number, familiarId: string, indice: number) => void;
  /**
   * A CONTA DE UM PIX JÁ GRAVADO, e existe pelo legado (spec 03/08): o Pix registrado
   * antes de o campo existir ganha o selo "sem conta" na lista, e um clique dele resolve.
   * Apagar e relançar perderia a data em que o dinheiro caiu de verdade.
   */
  definirContaDoRecebimento: (mi: number, familiarId: string, indice: number, conta: string) => void;
  /**
   * NOME É CHAVE VIVA (auditoria de 31/07): a categoria não é só rótulo, o ponteiro de
   * repasses aponta para ela. Por isso renomear passa pelas funções do motor, que
   * atualizam linhas e ponteiro juntos, e nunca por um replace na mão aqui dentro.
   */
  adicionarCategoria: (nome: string) => void;
  adicionarGrupoCategoria: (nome: string) => void;
  adicionarSubcategoriaNoGrupo: (grupoId: string, nome: string) => void;
  renomearCategoria: (de: string, para: string) => void;
  renomearGrupoCategoria: (grupoId: string, nome: string) => void;
  removerCategoria: (nome: string) => void;
  /**
   * Manda os lançamentos de uma subcategoria para outra e tira a antiga da lista. É o
   * caminho de quem TEM lançamento em cima: `removerCategoria` sozinha devolveria a
   * subcategoria à tela, recolhida em «Outros» como órfã.
   */
  moverSubcategoria: (de: string, para: string) => void;
  removerGrupoCategoria: (grupoId: string) => void;
  /** Primeiro plano de quem acabou de instalar: nasce vazio, sem herdar nada de ninguém. */
  iniciarPlano: (config: ConfigOutliers) => void;
  importar: (raw: unknown, textoOriginal?: string) => { ok: boolean; resumo?: string; erro?: string };
  importarArquivo: (handle: HandleArquivo, texto: string) => Promise<{ ok: boolean; erro?: string }>;
  exportar: () => string;
  /** Resgate: devolve ticks, avulsas e movimentos do backup do último "Aplicar". */
  recuperarDoBackup: () => { ok: boolean; resumo?: string; erro?: string };
  /** Fase 4: o bruto do banco lido pela nuvem; null no modo local, onde nada da Fase 4 aparece. */
  doBanco: LeituraDoBancoNoApp | null;
  /** Grava de uma vez as ligações que o dono confirmou na folha. */
  ligarContas: (escolhas: { contaDoBanco: string; para: DestinoDaLigacao }[]) => void;
  /**
   * A resposta à pergunta do empate (ou "ignorar" num aviso), sobre o bruto lido agora. O
   * `desfazer` devolve o plano de antes dela; falso quando o plano mudou depois, e nada muda.
   */
  responderPergunta: (transacaoId: string, resposta: RespostaDoBanco) => { ok: boolean; erro?: string; desfazer?: () => boolean };
  /** "Visto": tira a marca do que entrou sozinho, pelas chaves; devolve o Desfazer, ou nada se não havia marca. */
  marcarVisto: (chaves: string[]) => (() => boolean) | undefined;
  /**
   * DEC-O-0025, "está certo": o que o app pôs fica, sem a marca de sozinho, o palpite vira o budget
   * (`tipos` deixa só o que a tela mostra) e as chaves ficam vistas. Nenhuma regra muda. O Desfazer
   * volta ao plano de antes; falso, sem mexer em nada, se o plano mudou depois.
   */
  concordar: (chaves: string[], tipos?: TipoDaConferencia[]) => () => boolean;
  /** DEC-O-0025, a troca: a resposta vale na compra, que fica vista, e a regra da loja aprende. O Desfazer desfaz as duas. */
  corrigir: (chave: string, resposta: RespostaDaConferencia) => () => boolean;
  /** DEC-O-0023: desfaz o que entrou sozinho na conta, pela chave; o movimento volta como pergunta. O `desfazer` volta ao que entrou. */
  desfazerDoBanco: (chave: string) => { ok: boolean; erro?: string; desfazer?: () => boolean };
  /** A tela de regras (T27): grava uma regra de classificação; com a `anterior`, edita. Ler é `estado.doBanco?.regras`. */
  gravarRegra: (regra: RegraDeClassificacao, anterior?: RegraDeClassificacao) => void;
  apagarRegra: (regra: RegraDeClassificacao) => void;
  /** O arquivo do pente fino (T28), já lido e confirmado na prévia: grava e resolve A classificar. */
  importarRegras: (regras: RegraDeClassificacao[]) => void;
}

const Ctx = createContext<OutliersCtx | null>(null);

/**
 * Partida inicial: no modo local, quando a pasta já foi indicada neste navegador (caminho
 * rápido); fora dele não há pasta a indicar, e a partida sai direto do que foi carregado.
 */
function partidaInicial(temSalvo: boolean, modoLocal: boolean): Partida {
  try {
    if (!modoLocal || localStorage.getItem(CHAVE_PASTA_OK) === "1") {
      return temSalvo ? "pronto" : "onboarding";
    }
  } catch { /* storage bloqueado */ }
  return "verificando";
}

/**
 * Carimbo de INSTANTE (saldo informado, fechamento, reabertura): ISO completo em
 * UTC, que é o papel dele. DIA-calendário é outra régua e nunca sai de um recorte
 * deste carimbo: à noite o recorte UTC já mora em amanhã, e foi assim que a
 * auditoria de 01/08 viu "pago em 02/08" num tick dado antes da meia-noite. O dia
 * vem de `hojeISO`, que lê o relógio local.
 */
const agora = () => new Date().toISOString();

/**
 * A CORREÇÃO VIRA REGRA (DEC-O-0019): editar a categoria do que o banco criou, por qualquer
 * caminho de edição do lançamento, ensina a regra. Sem motor (o build local) não há banco.
 */
const aprender = (antes: EstadoOutliers, depois: EstadoOutliers) =>
  (motorDoBanco ? motorDoBanco.aprenderComACorrecao(antes, depois, agora()) : depois);

/**
 * UMA RESPOSTA VALE NOS DOIS LUGARES (DEC-O-0025): responder na Classificação marca o Visto do que
 * chegou do banco. Sem motor só no build local, que nunca tem o que conferir (o mesmo ramo do `lerDoBanco`).
 */
/* v8 ignore next */
const comVisto = (estado: EstadoOutliers, chaves: string[]) => (motorDoBanco ? motorDoBanco.marcarVisto(estado, chaves) : estado);

/**
 * O PLANO DE NINGUÉM: o estado neutro que segura a tela enquanto a ponte responde e o
 * onboarding não terminou. Sai do `estadoVazio` da DD-A, que já nasce com `budgets` e
 * `execucoes` presentes: sem eles `ehV3` seria falso e a migração daria de presente os
 * sete budgets do plano. NUNCA é gravado (ver o efeito de persistência).
 */
function planoEmBranco(): EstadoOutliers {
  const d = new Date();
  return estadoVazio({
    saldoInicial: 0,
    mesZero: { ano: d.getFullYear(), mes: d.getMonth() + 1 },
    totalMeses: MESES_EM_BRANCO,
  });
}

/**
 * O que o armazenamento respondeu, no formato da partida: o plano dele, ou o plano de
 * ninguém quando não havia o que ler. Vazio e ilegível dão no mesmo, como sempre deram;
 * a diferença é que o ilegível continua guardado lá, intacto.
 */
function arranqueDe(c: Carregado) {
  return c.tipo === "plano"
    ? { estado: c.estado, temSalvo: true, revisao: c.revisao }
    : { estado: planoEmBranco(), temSalvo: false, revisao: 0 };
}

/** Ver `ehSeed`: sem plano salvo, ou com linha que veio do seed de demonstração. */
function ehExemplo({ estado, temSalvo }: { estado: EstadoOutliers; temSalvo: boolean }): boolean {
  return !temSalvo || estado.linhas.some(l => l.id.startsWith("seed-"));
}

/**
 * A TROCA DE ARQUIVO SÓ ANDA COM A GRAVAÇÃO ACEITA. O `adotarArquivo` desfaz a troca quando
 * a preparação lança, e mostra a mensagem do que foi lançado: por isso a exceção original do
 * navegador segue adiante, com a mesma mensagem que a troca mostrava antes da costura.
 *
 * O PENDENTE CONTA COMO GRAVADO (achado da revisão da costura): sem rede, o plano do arquivo
 * ficou na cópia deste aparelho, e a sincronização o sobe quando a rede voltar.
 */
function exigirSalvo(r: ResultadoSalvar): void {
  if (r.tipo === "salvo" || r.tipo === "pendente") return;
  if (r.tipo === "erro") throw r.causa ?? new Error(r.mensagem);
  throw new Error("O plano mudou em outro aparelho, e o arquivo não foi trocado.");
}

/**
 * As linhas de `ids` com a conta corrente declarada; as outras voltam intocadas.
 *
 * `contaId` indefinido DESMARCA, e o campo simplesmente deixa de existir no JSON salvo,
 * como já acontece com o budget e o familiar órfãos. Desmarcar tem que ser tão fácil
 * quanto marcar: é o que garante que uma classificação errada dele seja um clique, e não
 * um dado grudado no plano.
 */
function comContaNasLinhas(s: EstadoOutliers, ids: string[], contaId?: string): EstadoOutliers {
  const alvo = new Set(ids);
  return { ...s, linhas: s.linhas.map(l => (alvo.has(l.id) ? { ...l, conta: contaId } : l)) };
}

/** Aplica uma transformação na execução de um mês, criando a execução vazia se preciso. */
function comExecucao(
  s: EstadoOutliers, mi: number, fn: (ex: ExecucaoMes) => ExecucaoMes,
): EstadoOutliers {
  const atual = s.execucoes[mi] ?? { ticks: {}, ajustes: [] };
  return { ...s, execucoes: { ...s.execucoes, [mi]: fn(atual) } };
}

/**
 * O PIX PELO QUE ELE É, E NÃO PELO LUGAR: a ação reaplicada sobre a lista de outro aparelho
 * (sincronizacao.ts) acharia outro Pix na mesma posição. Na hora do toque guarda o Pix (data,
 * valor e conta) e quantos iguais a ele havia; devolve quem o acha numa lista, a começar pela
 * posição tocada. Pix iguais são intercambiáveis só se o número deles não mudou: se mudou (o
 * outro aparelho tirou uma duplicata, ou o próprio Pix), lança, e a sincronização cai no aviso.
 * Sem Pix naquela posição, undefined: a ação não muda nada.
 */
function pixTocado(s: EstadoOutliers, mi: number, familiarId: string, indice: number) {
  const doFamiliar = (ex?: ExecucaoMes) => ex?.recebimentos?.[familiarId] ?? [];
  const alvo = doFamiliar(s.execucoes[mi])[indice];
  if (!alvo) return undefined;
  const mesmo = (r?: Recebimento) => r?.data === alvo.data && r.valor === alvo.valor && r.conta === alvo.conta;
  const iguais = doFamiliar(s.execucoes[mi]).filter(mesmo).length;
  return (ex: ExecucaoMes): [Recebimento[], number] => {
    const lista = doFamiliar(ex);
    if (lista.filter(mesmo).length !== iguais) throw new Error("os Pix iguais a este mudaram na lista");
    return [lista, mesmo(lista[indice]) ? indice : lista.findIndex(mesmo)];
  };
}

export function OutliersProvider({ children, armazenamento: injetado, fonteDoBanco }: {
  children: ReactNode;
  /** Onde o plano mora. Sem ele, o navegador, como sempre foi; os testes injetam um falso. */
  armazenamento?: Armazenamento;
  /** Fase 4: de onde vem o bruto do banco. Só a nuvem tem; sem ela, nada é lido. */
  fonteDoBanco?: FonteDoBanco;
}) {
  // escolhido uma vez, na montagem: trocar de armazenamento no meio da sessão não existe
  const [armazenamento] = useState(() => injetado ?? new ArmazenamentoLocal());
  // O PORTÃO DA PASTA É DO MODO LOCAL: celular não tem File System Access API, e na nuvem
  // o backup diário é do servidor (desenho de 11/12, item 6).
  const modoLocal = armazenamento instanceof ArmazenamentoLocal;
  // UMA leitura só do armazenamento: o estado inicial e o "como entrou" saem juntos
  // daqui. O arquivo do dono tem centenas de linhas; parsear duas vezes seria pedágio
  // à toa em todo load.
  //
  // O navegador responde na hora, e o primeiro render já nasce com o plano, como sempre.
  // Quem responde depois deixa o plano de ninguém na tela e a partida em "verificando"
  // até a resposta chegar (o efeito da primeira leitura, mais abaixo).
  //
  // Quem ficou com a flag antiga do modo demonstração no localStorage (aba carregada
  // antes de 08/08) simplesmente volta ao plano real no F5: a demonstração nunca
  // escreveu por cima da CHAVE principal, então não há nada a restaurar nem a migrar.
  const [primeiraLeitura] = useState(() => armazenamento.carregar());
  const [lido, setLido] = useState(() => !(primeiraLeitura instanceof Promise));
  const [arranque] = useState(() => arranqueDe(primeiraLeitura instanceof Promise ? { tipo: "vazio" } : primeiraLeitura));
  const [estado, renderizarEstado] = useState<EstadoOutliers>(arranque.estado);
  const estadoAtual = useRef(arranque.estado);
  /** Põe um plano na tela sem contá-lo como mudança: o que veio do armazenamento já está lá. */
  const mostrar = useCallback((novo: EstadoOutliers) => {
    estadoAtual.current = novo;
    renderizarEstado(novo);
  }, []);
  const [erroPersistencia, setErroPersistencia] = useState<string | null>(null);
  const [partida, setPartida] = useState<Partida>(
    () => (primeiraLeitura instanceof Promise ? "verificando" : partidaInicial(arranque.temSalvo, modoLocal)),
  );
  const partidaAtual = useRef(partida);
  partidaAtual.current = partida;
  /**
   * "O que está na tela não é plano de verdade": vale para o exemplo do plano e para
   * quem ainda não criou nada. Um plano PRÓPRIO recém-nascido pelo onboarding não entra
   * aqui mesmo sem nenhum lançamento, senão o app chamaria de "dados de exemplo" o
   * plano que a pessoa acabou de montar na mão.
   */
  const [ehSeed, setEhSeed] = useState(() => ehExemplo(arranque));
  // abre no MÊS VIGENTE, não no calendário cru: agosto fechado no dia 23 abre em
  // setembro, que é onde o trabalho está (pedido dele, 23/08)
  const [mesSel, setMesSel] = useState(() => mesVigente(arranque.estado));
  /**
   * A SINCRONIZAÇÃO É DE QUEM GUARDA O PLANO LONGE DESTE APARELHO (Fase 2; desenho de 11/12,
   * itens 2 a 4). O navegador grava na hora, uma aba só escreve nele e nada muda no modo
   * local; com a nuvem, cada mudança entra na fila e a revisão confirmada mora lá dentro.
   */
  const [sinc] = useState(() => {
    if (modoLocal) return null;
    const s = new Sincronizacao(armazenamento, {
      trocarPlano: (novo) => {
        mostrar(novo);
        // o plano chegou de outro aparelho com este ainda no onboarding: a tela passa a ser
        // ele, e não o formulário que criaria outro plano por cima dele
        if (partidaAtual.current === "pronto") return;
        setEhSeed(ehExemplo({ estado: novo, temSalvo: true }));
        setMesSel(mesVigente(novo));
        setPartida("pronto");
      },
      erro: setErroPersistencia,
      planoMudouEmOutroAparelho: (desteAparelho, guardado, semConfirmar) => {
        const baixar = () => baixarArquivo(`outliers-deste-aparelho-${hojeISO()}.json`, JSON.stringify(desteAparelho, null, 2), "application/json");
        // fora de gesto o navegador pode bloquear o download, calado ou lançando: o Baixar do aviso é gesto
        try { baixar(); } catch { /* o Baixar do aviso tenta de novo */ }
        toast.warning("O plano mudou em outro aparelho", {
          description: (semConfirmar ? "Não deu para confirmar a sua última mudança na nuvem. " : "") + (guardado
            ? "O que você mudou aqui ficou guardado neste aparelho, e o plano da nuvem está aberto. Toque em Baixar para ter o arquivo."
            : "O plano da nuvem está aberto. Toque em Baixar para ter o que você mudou aqui antes de fechar o app."),
          action: { label: "Baixar", onClick: baixar },
          duration: Infinity,
        });
      },
    });
    if (!(primeiraLeitura instanceof Promise)) s.abriu(primeiraLeitura);
    return s;
  });
  // As mutações do mesmo evento consultam a versão mais recente. Isso também mantém
  // o export correto enquanto uma troca assíncrona de arquivo aguarda o navegador.
  const setEstado = useCallback((acao: SetStateAction<EstadoOutliers>) => {
    const novo = typeof acao === "function" ? acao(estadoAtual.current) : acao;
    // cada mudança entra na fila com o estado que produziu; a que não é função troca o plano inteiro
    sinc?.registrar(typeof acao === "function" ? acao : null, novo);
    mostrar(novo);
  }, [sinc, mostrar]);
  const tentarSalvarLocal = useCallback(() => {
    if (sinc) return sinc.subir();
    // sem sincronização é o navegador, que responde na hora e ignora a revisão: só esta aba escreve nele
    const r = armazenamento.salvar(estadoAtual.current, 0) as ResultadoSalvar;
    setErroPersistencia(r.tipo === "erro" ? r.mensagem : null);
    return r.tipo === "salvo";
  }, [armazenamento, sinc]);
  /**
   * O DESFAZER DO QUE O DONO RESPONDEU AO BANCO (PRODUCT.md, princípio 3): aplica a ação e
   * guarda o plano que ela recebeu e o que devolveu, de novo a cada vez que a fila da nuvem a
   * reaplica sobre o plano de outro aparelho. O Desfazer volta ao que ela recebeu se o plano é o
   * que ela devolveu, aqui ou na reaplicação; se o banco foi lido de novo no meio, responde falso.
   */
  const comDesfazer = useCallback((acao: (s: EstadoOutliers) => EstadoOutliers) => {
    let ultima = { antes: estadoAtual.current, depois: estadoAtual.current };
    setEstado(s => (ultima = { antes: s, depois: acao(s) }).depois);
    const desfazer = (s: EstadoOutliers) => (s === ultima.depois ? ultima.antes : s);
    return () => {
      if (desfazer(estadoAtual.current) === estadoAtual.current) return false;
      setEstado(desfazer);
      return true;
    };
  }, [setEstado]);
  const alterarMovimentos = useCallback((transformar: (s: EstadoOutliers) => Aporte[]): ResultadoMovimento => {
    const atual = estadoAtual.current;
    const aportes = transformar(atual).map(m => capturarVinculoInvestimento(atual, m));
    const erro = validarAlteracaoDeMovimentos(atual, aportes);
    if (erro) return { ok: false, erro };
    setEstado({ ...atual, aportes });
    return { ok: true };
  }, [setEstado]);

  useEffect(() => {
    if (!modoLocal || partida !== "verificando") return;
    pastaConfigurada().then(ok => {
      if (!ok) {
        setPartida("precisaPasta");
        return;
      }
      if (arranque.temSalvo) setPartida("pronto");
      else setPartida("onboarding");
    });
  }, [modoLocal, partida, arranque.temSalvo]);

  // A PRIMEIRA LEITURA DE QUEM RESPONDE DEPOIS: o plano entra e a partida sai do "verificando".
  useEffect(() => {
    if (!(primeiraLeitura instanceof Promise)) return;
    void primeiraLeitura.then(c => {
      const a = arranqueDe(c);
      sinc?.abriu(c);
      mostrar(a.estado);
      setEhSeed(ehExemplo(a));
      setMesSel(mesVigente(a.estado));
      setPartida(partidaInicial(a.temSalvo, modoLocal));
      setLido(true);
    });
  }, [primeiraLeitura, modoLocal, sinc, mostrar]);

  const doBanco = useLeituraDoBanco(fonteDoBanco, partida === "pronto", estadoAtual);
  const brutoDoBanco = doBanco?.bruto ?? null;

  // O BANCO ENTRA A CADA LEITURA (§1.7): ao abrir, na volta ao primeiro plano e no Atualizar,
  // que é quando o bruto chega novo. Só muda o plano o que o motor mudou: o mesmo objeto de
  // volta quer dizer nada a gravar, e abrir sem bruto novo não gera revisão. COM FUNÇÃO: num
  // conflito a sincronização reaplica o motor sobre o plano da nuvem, e a referência
  // `pluggy:<id>` torna a reaplicação inofensiva (dois aparelhos, uma cópia de cada lançamento).
  useEffect(() => {
    if (!motorDoBanco || !brutoDoBanco || partida !== "pronto") return;
    const { aplicarDoBanco } = motorDoBanco;
    const hoje = hojeISO();
    const base = estadoAtual.current;
    const aplicado = aplicarDoBanco(base, brutoDoBanco, hoje);
    if (aplicado === base) return;
    setEstado(s => (s === base ? aplicado : aplicarDoBanco(s, brutoDoBanco, hoje)));
  }, [brutoDoBanco, partida, setEstado]);

  /**
   * A AÇÃO DO DONO SOBRE O BRUTO LIDO AGORA (responder, desfazer o que entrou sozinho), com o
   * Desfazer dela. Reaplicada sobre o plano de outro aparelho, a que não cabe mais deixa o plano
   * como está.
   */
  const peloBanco = useCallback((fazer: (motor: NonNullable<typeof motorDoBanco>, s: EstadoOutliers, bruto: BrutoDoBanco) => { ok: boolean; estado: EstadoOutliers; erro?: string }) => {
    if (!motorDoBanco || !brutoDoBanco) return { ok: false, erro: "O banco ainda não foi lido." };
    const motor = motorDoBanco;
    const r = fazer(motor, estadoAtual.current, brutoDoBanco);
    if (!r.ok) return { ok: false, erro: r.erro };
    const base = estadoAtual.current;
    return { ok: true, desfazer: comDesfazer(s => (s === base ? r.estado : fazer(motor, s, brutoDoBanco).estado)) };
  }, [brutoDoBanco, comDesfazer]);

  // OUVE A NUVEM DEPOIS DA PRIMEIRA LEITURA: antes dela não há revisão de onde partir.
  useEffect(() => (sinc && lido ? sinc.ligar() : undefined), [sinc, lido]);

  useEffect(() => {
    // ENQUANTO NINGUÉM DECIDIU, NÃO SE GRAVA. Com a sincronização, quem grava é a fila.
    if (partida !== "pronto" || sinc) return;
    tentarSalvarLocal();
  }, [estado, partida, tentarSalvarLocal, sinc]);

  const api = useMemo<OutliersCtx>(() => ({
    estado, mesSel,
    setMesSel: (mi) => setMesSel(Math.max(0, Math.min(mi, estado.config.totalMeses - 1))),
    ehSeed,
    precisaPasta: partida === "precisaPasta",
    partida,
    confirmarPasta: () => {
      setPartida(p => {
        if (p !== "precisaPasta") return p;
        return arranque.temSalvo ? "pronto" : "onboarding";
      });
    },
    precisaOnboarding: partida === "onboarding",
    modoLocal,
    erroPersistencia,
    tentarSalvarLocal,
    expandirHorizonteAteHoje: () => setEstado(expandirHorizonteAteHoje),
    setConfig: (c) => setEstado(s => ({ ...s, config: { ...s.config, ...c } })),
    upsertLinha: (l) => setEstado(s => {
      const i = s.linhas.findIndex(x => x.id === l.id);
      const linhas = i >= 0 ? s.linhas.map(x => (x.id === l.id ? l : x)) : [...s.linhas, l];
      return aprender(s, preservarPagamentosAoAlterarCompras(s, { ...s, linhas }));
    }),
    removerLinha: (id) => setEstado(s => preservarPagamentosAoAlterarCompras(
      s, { ...s, linhas: s.linhas.filter(x => x.id !== id) },
    )),
    setValor: (linhaId, mi, valor) => setEstado(s => preservarPagamentosAoAlterarCompras(s, {
      ...s,
      linhas: s.linhas.map(l => l.id === linhaId
        ? { ...l, valores: { ...l.valores, [mi]: valor } }
        : l),
    })),
    upsertCartao: (c, nomeAnterior) => setEstado(s => alterarCadastroCartao(s, c, nomeAnterior)),
    // RENOMEAR REAPONTA OS MOVIMENTOS JUNTO (P0-2 da auditoria de 01/08): o registro
    // legado aponta pelo NOME, e trocar o nome da meta o deixava órfão: o saldo
    // composto da caixinha caía em silêncio. Na MESMA mutação, todo movimento que
    // apontava pelo nome antigo passa a apontar pelo ID (imune ao próximo rename).
    // Nenhum movimento é apagado nem duplicado: só o ponteiro `meta` muda de valor.
    // Quem já apontava por id não precisa de nada.
    upsertMeta: (m) => setEstado(s => {
      const i = s.metas.findIndex(x => x.id === m.id);
      const metas = i >= 0 ? s.metas.map(x => (x.id === m.id ? { ...x, ...m } : x)) : [...s.metas, m];
      const antiga = i >= 0 ? s.metas[i] : undefined;
      const aportes = antiga && antiga.nome !== m.nome
        ? s.aportes.map(a => (a.meta === antiga.nome ? { ...a, meta: m.id } : a))
        : s.aportes;
      return { ...s, metas, aportes };
    }),
    removerMeta: (id) => setEstado(s => removerOuArquivarMeta(s, id)),
    restaurarMeta: (id) => setEstado(s => ({
      ...s, metas: s.metas.map(m => m.id === id ? { ...m, arquivada: false } : m),
    })),
    addAporte: (a) => alterarMovimentos(s => [
      ...s.aportes, novoMovimento({ ...a, meta: idDaMetaRef(s, a.meta) }, "aporte"),
    ]),
    removerAporte: (id) => alterarMovimentos(s => s.aportes.filter(a => a.id !== id)),
    // O lote é atômico: uma divisão entre contas não pode gravar só metade do resgate.
    addMovimentos: (movimentos) => alterarMovimentos(s => [
      ...s.aportes, ...movimentos.map(m => novoMovimento({ ...m, meta: idDaMetaRef(s, m.meta) }, m.tipo)),
    ]),
    addMovimento: (metaNome, tipo, valor, data, quem, conta) => alterarMovimentos(s => [
      ...s.aportes,
      novoMovimento({
        data, meta: idDaMetaRef(s, metaNome), valor,
        ...(quem?.trim() ? { quem: quem.trim() } : {}),
        ...(conta ? { conta } : {}),
      }, tipo),
    ]),
    removerMovimento: (id) => alterarMovimentos(s => s.aportes.filter(a => a.id !== id)),
    restaurarMovimento: (m) => alterarMovimentos(s => [...s.aportes, m]),
    // só o movimento daquele id muda; conta indefinida desmarca e o campo some do JSON,
    // como nos outros ponteiros órfãos da casa
    definirContaDoMovimento: (id, conta) => alterarMovimentos(s =>
      s.aportes.map(a => (a.id === id ? { ...a, conta } : a)),
    ),

    // o tick carimba o VENCIMENTO do item, não o dia em que se confere: a fatura de
    // agosto sai no dia 1 de agosto mesmo tickada no dia 30 de julho
    tickar: (mi, chave, valorReal) => setEstado(s => {
      const confirmado = valorRealAoTickar(s, mi, chave, valorReal);
      return comExecucao(s, mi, ex => ({
        ...ex,
        ticks: {
          ...ex.ticks,
          [chave]: {
            pagoEm: vencimentoDoItem(s, mi, chave) ?? hojeISO(),
            ...(confirmado === undefined ? {} : { valorReal: confirmado }),
          },
        },
      }));
    }),
    destickar: (mi, chave) => setEstado(s => comExecucao(s, mi, ex => {
      const ticks = { ...ex.ticks };
      delete ticks[chave];
      return { ...ex, ticks };
    })),
    setSaldoInformado: (mi, valor) => setEstado(s => comExecucao(s, mi, ex => ({
      ...ex, saldoInformado: { valor, em: agora() },
    }))),
    addAjuste: (mi, a) => setEstado(s => comExecucao(s, mi, ex => ({
      ...ex, ajustes: [...ex.ajustes, novoAjuste(a)],
    }))),
    removerAjuste: (mi, id) => setEstado(s => comExecucao(s, mi, ex => ({
      ...ex, ajustes: ex.ajustes.filter(a => a.id !== id),
    }))),
    // fechar exige o mês completo (tudo tickado ou com justificativa registrada)
    fecharMes: (mi) => setEstado(s => {
      if (!podeFechar(s, mi)) return s;
      const resumo = calcularSnapshot(s, mi);
      const investimentos = snapshotDosInvestimentos(s, mi);
      // a pendência de conta liberada pela justificativa segue para o mês seguinte (F1)
      return rolarPendencias(comExecucao(s, mi, ex => ({
        ...ex, fechado: {
          em: agora(), saldoFinal: resumo.saldoFinal,
          resumo: Object.keys(investimentos).length ? { ...resumo, investimentos } : resumo,
        },
      })), mi);
    }),
    // reabrir não apaga o fechamento: marca a reabertura e devolve o mês para edição
    reabrirMes: (mi) => setEstado(s => comExecucao(s, mi, ex => (
      ex.fechado ? { ...ex, fechado: { ...ex.fechado, reabertoEm: agora() } } : ex
    ))),
    upsertBudget: (b) => setEstado(s => {
      const i = s.budgets.findIndex(x => x.id === b.id);
      const budgets = i >= 0 ? s.budgets.map(x => (x.id === b.id ? b : x)) : [...s.budgets, b];
      return { ...s, budgets };
    }),
    // some com o vínculo também das linhas: budget órfão não deixa rastro
    removerBudget: (id) => setEstado(s => ({
      ...s,
      budgets: s.budgets.filter(b => b.id !== id),
      linhas: s.linhas.map(l => (l.budget === id ? { ...l, budget: undefined } : l)),
    })),

    upsertTransferencia: (t, confirmacoes, movimentoCaixinhaId) => {
      const atual = estadoAtual.current;
      const resultado = gravarTransferencia(atual, { ...t, id: t.id ?? novoId("tr") }, confirmacoes, movimentoCaixinhaId);
      if (resultado.erro) return { ok: false, erro: resultado.erro };
      setEstado(resultado.estado);
      return { ok: true };
    },
    removerTransferencia: (id) => {
      const atual = estadoAtual.current;
      const erro = travaDeExclusaoTransferencia(atual, id);
      if (erro) return { ok: false, erro };
      setEstado(removerTransferenciaDoEstado(atual, id));
      return { ok: true };
    },
    upsertConta: (c) => {
      const s = estadoAtual.current;
      const erro = travaDeContaComTransferencias(s, c.id, c) ?? travaDeContaComInvestimentos(s, c.id, c);
      if (erro) return { ok: false, erro };
      const atuais = s.contas ?? [];
      const i = atuais.findIndex(x => x.id === c.id);
      const proximo = {
        ...s,
        contas: i >= 0 ? atuais.map(x => (x.id === c.id ? c : x)) : [...atuais, c],
      };
      setEstado(espelharSaldoInicialConfig(proximo));
      return { ok: true };
    },
    /**
     * Tira o ponteiro das caixinhas junto, como o budget e o familiar já faziam: meta
     * apontando para conta que não existe mais viraria recorte de coisa nenhuma.
     *
     * Os saldos já informados FICAM na execução de cada mês. Eles são registro dele, e
     * apagar histórico para limpar um cadastro é troca ruim; sem a conta na lista,
     * `totaisDoPatrimonio` não os lê, então eles não somam nada por acidente.
     */
    removerConta: (id) => {
      const s = estadoAtual.current;
      const erro = travaDeContaComTransferencias(s, id) ?? travaDeContaComInvestimentos(s, id);
      if (erro) return { ok: false, erro };
      setEstado(espelharSaldoInicialConfig({
        ...s,
        contas: (s.contas ?? []).filter(c => c.id !== id),
        metas: s.metas.map(m => (m.conta === id ? { ...m, conta: undefined } : m)),
      }));
      return { ok: true };
    },
    /**
     * INFORMAR É PONTO DE PARTIDA, e é a decisão dele de 01/08, pega pagando as contas de
     * agosto: "quando eu lanço os pagamentos, não está reduzindo automaticamente da conta,
     * está indo para 'a mais nas contas'". Informar quer dizer "a conta está nisto
     * AGORA", no modelo da conciliação bancária, então é AQUI, no instante da gravação,
     * que a diferença entre o extrato dele e o cálculo do app é medida e CONGELADA. Dali
     * para a frente cada pagamento marcado desce da conta.
     *
     * CONGELAR NA GRAVAÇÃO É O PONTO INTEIRO. Derivar a mesma diferença na hora de ler
     * devolveria de volta o número digitado, sempre, porque o cálculo já desceu junto com
     * os pagamentos: seria o congelamento que estamos consertando, escrito de outro jeito.
     * A conta da diferença mora no motor (`conciliacaoAoInformar`, lib/contas.ts), junto
     * de quem a aplica, e não aqui.
     */
    importarExtrato: (lote, confirmarFaturasPagas) => {
      const resultado = aplicarImportacaoExtrato(estadoAtual.current, lote, confirmarFaturasPagas);
      if (resultado.ok) setEstado(resultado.estado);
      return resultado;
    },
    setSaldoConta: (mi, contaId, saldo, rendimento, dataReferencia, confirmacoesTransferencias) => {
      const r = informarSaldoConta(estadoAtual.current, mi, contaId, saldo,
        { rendimento, dataReferencia, confirmacoesTransferencias, agora: agora() });
      if (!r.ok) return { ok: false, erro: r.erro };
      setEstado(r.estado);
      return { ok: true };
    },
    setCotacaoDolar: (mi, valor) => setEstado(s => comExecucao(s, mi, ex => ({
      ...ex, cotacaoDolar: valor,
    }))),

    // O CAMPO É FATO, NÃO OPINIÃO, e é por isso que estas quatro existem em vez de uma
    // heurística: "de qual conta o dinheiro sai" tem uma resposta certa e o extrato do
    // banco confirma. Nenhuma delas lê descrição ou categoria para deduzir
    // nada: quem sabe é ele, e adivinhar por nome quase estourou o budget dele uma vez.
    setContaDaLinha: (linhaId, contaId) => setEstado(s => comContaNasLinhas(s, [linhaId], contaId)),
    classificarLinhas: (ids, contaId) => setEstado(s => comContaNasLinhas(s, ids, contaId)),
    // nove escolhas, uma vez: com elas, 113 das 136 linhas dele ficam resolvidas, porque
    // linha em cartão herda a conta de quem paga a fatura
    setContaDoCartao: (cartaoNome, contaId) => setEstado(s => ({
      ...s, cartoes: s.cartoes.map(c => (c.nome === cartaoNome ? { ...c, conta: contaId } : c)),
    })),
    // não cria conta nenhuma: id que não está no cadastro não vira conta por gravar saldo.
    // A EXCEÇÃO É A CONTA PRINCIPAL, que não é cadastro e cujo saldo inicial é o próprio
    // `config.saldoInicial`: sem esse caminho, o gesto morria em silêncio e o número do
    // plano ficava sem tela capaz de mudá-lo (ver lib/saldoInicial.ts).
    setSaldoInicialConta: (contaId, saldoInicial) =>
      setEstado(s => definirSaldoInicial(s, contaId, saldoInicial)),

    adicionarCategoria: (nome) => setEstado(s => adicionarCategoriaNoEstado(s, nome)),
    adicionarGrupoCategoria: (nome) => setEstado(s => adicionarGrupoCategoriaNoEstado(s, nome)),
    adicionarSubcategoriaNoGrupo: (grupoId, nome) =>
      setEstado(s => adicionarSubcategoriaNoGrupoNoEstado(s, grupoId, nome)),
    renomearCategoria: (de, para) => setEstado(s => renomearCategoriaNoEstado(s, de, para)),
    renomearGrupoCategoria: (grupoId, nome) =>
      setEstado(s => renomearGrupoCategoriaNoEstado(s, grupoId, nome)),
    removerCategoria: (nome) => setEstado(s => removerCategoriaNoEstado(s, nome)),
    moverSubcategoria: (de, para) => setEstado(s => moverSubcategoriaNoEstado(s, de, para)),
    removerGrupoCategoria: (grupoId) => setEstado(s => removerGrupoCategoriaNoEstado(s, grupoId)),
    iniciarPlano: (config) => {
      const novo = estadoVazio(config);
      setEstado(novo);
      setEhSeed(false);
      setMesSel(mesVigente(novo));
      // a partir daqui existe plano: o onboarding sai da frente e a gravação liga
      setPartida("pronto");
    },

    addAvulsa: (a) => setEstado(s => preservarPagamentosAoAlterarCompras(
      s, { ...s, avulsas: [...avulsasDo(s), novaAvulsa(a)] },
    )),
    editarAvulsa: (a) => setEstado(s => aprender(s, preservarPagamentosAoAlterarCompras(s, {
      ...s, avulsas: avulsasDo(s).map(x => (x.id === a.id ? a : x)),
    }))),
    removerAvulsa: (id) => setEstado(s => preservarPagamentosAoAlterarCompras(
      s, { ...s, avulsas: avulsasDo(s).filter(x => x.id !== id) },
    )),
    salvarLancamento: (g) => setEstado(s => aprender(s, preservarPagamentosAoAlterarCompras(
      s, gravarLancamento(s, g),
    ))),

    upsertFamiliar: (f) => setEstado(s => {
      const atuais = familiaresDo(s);
      const i = atuais.findIndex(x => x.id === f.id);
      return { ...s, familiares: i >= 0 ? atuais.map(x => (x.id === f.id ? f : x)) : [...atuais, f] };
    }),
    // tira a marca das linhas junto: familiar órfão não deixa lançamento pendurado
    removerFamiliar: (id) => setEstado(s => ({
      ...s,
      familiares: familiaresDo(s).filter(f => f.id !== id),
      linhas: s.linhas.map(l => (l.familiar === id ? { ...l, familiar: undefined } : l)),
    })),
    addRecebimento: (mi, familiarId, r) => setEstado(s => comExecucao(s, mi, ex => ({
      ...ex,
      recebimentos: {
        ...(ex.recebimentos ?? {}),
        [familiarId]: [...(ex.recebimentos?.[familiarId] ?? []), r],
      },
    }))),
    removerRecebimento: (mi, familiarId, indice) => {
      const achar = pixTocado(estadoAtual.current, mi, familiarId, indice);
      setEstado(s => comExecucao(s, mi, ex => {
        if (!achar) return ex;
        const [lista, i] = achar(ex);
        const restante = lista.filter((_, j) => j !== i);
        const recebimentos = { ...ex.recebimentos };
        if (restante.length) recebimentos[familiarId] = restante;
        else delete recebimentos[familiarId];
        return { ...ex, recebimentos };
      }));
    },
    // só aquele Pix muda: nenhum outro Pix, nenhum outro familiar, nenhum outro mês
    definirContaDoRecebimento: (mi, familiarId, indice, conta) => {
      const achar = pixTocado(estadoAtual.current, mi, familiarId, indice);
      setEstado(s => comExecucao(s, mi, ex => {
        if (!achar) return ex;
        const [lista, i] = achar(ex);
        return {
          ...ex,
          recebimentos: {
            ...ex.recebimentos,
            [familiarId]: lista.map((r, j) => (j === i ? { ...r, conta } : r)),
          },
        };
      }));
    },
    importar: (raw, textoOriginal) => {
      const v = validar(raw);
      if (!v.ok) return { ok: false, erro: v.erro };
      setEstado(v.estado);
      setEhSeed(false);
      setMesSel(mesVigente(v.estado));
      setPartida("pronto");
      return {
        ok: true,
        resumo: `${v.estado.linhas.length} linhas · ${v.estado.config.totalMeses} meses · ${v.estado.metas.length} metas · ${v.estado.cartoes.length} cartões`,
      };
    },
    importarArquivo: async (handle, texto) => {
      let raw: unknown;
      try { raw = JSON.parse(texto); }
      catch { return { ok: false, erro: "Este arquivo não é um JSON válido." }; }
      const v = validar(raw);
      if (!v.ok) return { ok: false, erro: v.erro };
      let anterior: EstadoOutliers;
      // com a nuvem, pela mesma corrente da fila: uma gravação por vez, e a revisão fica lá
      const gravarInteiro = (e: EstadoOutliers) => (sinc ? sinc.trocarTudo(e, estadoAtual.current) : armazenamento.salvar(e, 0));
      const ok = await adotarArquivo(handle, { preparar: async () => {
        // Se o navegador não consegue preservar a recuperação e o estado novo,
        // a adoção volta ao destino anterior e a sessão conserva o plano aberto.
        anterior = estadoAtual.current;
        // O RESGATE FICA NO NAVEGADOR com qualquer armazenamento: é rede de segurança do
        // aparelho, não plano (desenho de 11/12, item 5).
        localStorage.setItem(CHAVE_RESGATE_ARQUIVO, JSON.stringify(anterior));
        exigirSalvo(await gravarInteiro(v.estado));
      }, reverter: async () => {
        // desfaz por cima da gravação do arquivo, com a revisão que ela ganhou: com a do
        // carregamento, a nuvem recusaria, e ficaria com o arquivo e a tela com o anterior
        exigirSalvo(await gravarInteiro(anterior));
      }, confirmar: () => {
        // já está no armazenamento: na tela, sem entrar na fila de novo
        mostrar(v.estado);
        setErroPersistencia(null);
        setEhSeed(false);
        setMesSel(mesVigente(v.estado));
        setPartida("pronto");
      } });
      return ok ? { ok: true } : { ok: false, erro: erroDoBackup() };
    },
    exportar: () => JSON.stringify(estadoAtual.current, null, 2),

    /**
     * RESGATE (29/07): antes da mesclagem existir, "Aplicar" trocava o estado inteiro e
     * levava a execução junto. O backup guardado naquele instante ainda tem tudo, e
     * este botão soma de volta o que sumiu, sem duplicar (une por id).
     */
    recuperarDoBackup: () => {
      const bruto = lerBackupPrePonte();
      if (!bruto) return { ok: false, erro: "não há backup de ponte neste navegador" };
      let v: { ok: boolean; estado?: EstadoOutliers; erro?: string };
      try {
        v = validar(JSON.parse(bruto));
      } catch {
        return { ok: false, erro: "o backup está ilegível" };
      }
      if (!v.ok || !v.estado) return { ok: false, erro: v.erro };
      const atual = estadoAtual.current;
      const antes = avulsasDo(atual).length;
      const conflito = conflitoNaRecuperacaoDoExtrato(atual, v.estado);
      if (conflito) return { ok: false, erro: conflito };
      const novo = fixarVinculosDeInvestimento(recuperarExecucao(atual, v.estado));
      const erro = validarEstruturaDoPlano(novo) ?? validarAlteracaoDeMovimentos(atual, novo.aportes);
      if (erro) return { ok: false, erro };
      setEstado(novo);
      const ganhou = avulsasDo(novo).length - antes;
      return {
        ok: true,
        resumo: `${ganhou} ${ganhou === 1 ? "lançamento devolvido" : "lançamentos devolvidos"}`
          + ", mais os ticks e movimentos guardados",
      };
    },
    doBanco,
    ligarContas: (escolhas) => {
      const agora = new Date().toISOString();
      // confirmar o que já estava ligado não vira revisão na nuvem
      if (ligar(estadoAtual.current, escolhas, agora) === estadoAtual.current) return;
      // COM FUNÇÃO (§1.7): num conflito a sincronização reaplica a escolha sobre o plano da nuvem
      setEstado(s => ligar(s, escolhas, agora));
    },
    responderPergunta: (transacaoId, resposta) => {
      const hoje = hojeISO();
      return peloBanco((motor, s, bruto) => motor.responderPergunta(s, bruto, transacaoId, resposta, hoje));
    },
    marcarVisto: (chaves) => {
      const motor = motorDoBanco;
      if (!motor || motor.marcarVisto(estadoAtual.current, chaves) === estadoAtual.current) return undefined;
      return comDesfazer(s => motor.marcarVisto(s, chaves));
    },
    // o Desfazer volta ao plano inteiro de antes: a regra que a troca ensinou sai junto com a resposta
    // (o ✓ antigo do Início devolvia só o lançamento, e a regra da loja ficava com o budget errado)
    concordar: (chaves, tipos) => comDesfazer(s => comVisto(concordarNoPlano(s, chaves, tipos), chaves)),
    corrigir: (chave, resposta) => {
      const em = agora();
      return comDesfazer(s => comVisto(corrigirNoPlano(s, chave, resposta, em), [chave]));
    },
    desfazerDoBanco: (chave) => peloBanco((motor, s, bruto) => motor.desfazerDoBanco(s, bruto, chave)),
    gravarRegra: (regra, anterior) => {
      const motor = motorDoBanco;
      if (motor) setEstado(s => motor.gravarRegra(s, regra, anterior));
    },
    apagarRegra: (regra) => {
      const motor = motorDoBanco;
      if (motor) setEstado(s => motor.apagarRegra(s, regra));
    },
    importarRegras: (regras) => {
      const motor = motorDoBanco;
      if (motor) setEstado(s => motor.importarRegras(s, regras));
    },
  }), [estado, mesSel, ehSeed, partida, arranque.temSalvo, armazenamento, modoLocal, sinc, mostrar, setEstado, alterarMovimentos, erroPersistencia, tentarSalvarLocal, doBanco, comDesfazer, peloBanco]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useOutliers(): OutliersCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOutliers fora do OutliersProvider");
  return v;
}
