// UM FORMULÁRIO SÓ, DOIS TAMANHOS (spec 30/07). Palavras do dono: "o + lateral é pra
// lançamento real, não tem plano, é algo fatual; a ideia é ambos fazerem a mesma coisa,
// criar uma linha na tela de lançamentos".
//
// Este é o formulário do LANÇAMENTO, e é o mesmo nos dois lugares:
// - o "+" (FAB do quick-add) abre COMPACTO: valor em display grande, onde bateu,
//   budget, quando (hoje) e descrição, com um "mais detalhes" que expande o resto;
// - o "Nova linha" de Lançamentos abre o MESMO formulário já expandido, com tipo,
//   categoria, natureza, aplicação e parcelamento à vista.
// "Lançar e novo" (Shift+Enter) vale nos dois.
//
// O DONO SAIU DO FORMULÁRIO (spec 31/07, item 1). Quem responde "de quem é este gasto"
// passa a ser o BUDGET e o FAMILIAR, que já respondiam isso de verdade: a
// mesada-envelope sempre mediu pelo envelope e quem devolve é o familiar. O campo dono
// não distinguia nada: as linhas marcadas com o nome de uma pessoa incluíam contas que
// são do plano inteiro, e muitas delas sem vínculo nenhum.
// O CAMPO SÓ SAIU DA TELA: `Rascunho.dono` continua existindo e continua sendo GRAVADO,
// para o rastro da planilha não se perder. Editar uma linha antiga devolve o dono dela
// intacto ao estado.
// E, desde a DD-F, LANÇAMENTO NOVO NASCE SEM DONO: enquanto `Linha.dono` era
// obrigatório no tipo, o formulário tinha que carimbar alguma coisa, e carimbava
// "Outros" em gasto que ninguém classificou. Campo opcional, herança encerrada.
//
// A DATA DECIDE a forma interna (`formaDoLancamento`, em lib/avulsas.ts): hoje ou
// passado é execução, futuro é compromisso do plano. O dono nunca escolhe tipo interno,
// nenhum texto aqui fala em "plano" na criação e a palavra "avulsa" não existe na tela.
// A única exceção é o EMPATE DE HOJE (P0-4, auditoria de 01/08): saída pontual de conta
// corrente datada de hoje pergunta, em uma linha, "já paguei" ou "ainda vou pagar",
// porque a conta que VENCE hoje e o gasto que FOI PAGO hoje chegam com a mesma data e
// só ele sabe qual é qual. O padrão "já paguei" mantém o fluxo do "+" intacto.
//
// QUAL CONTA CORRENTE, ESCOLHIDA NO PRÓPRIO SELETOR (spec 01/08, segunda parte). Ele
// reclamou do óbvio: "por que eu tenho que criar de qual conta sai POR LANÇAMENTO, sendo
// que é mais fácil aglomerar por cartão? Não faz sentido ficar alocando linha por linha".
// O lado do cartão já estava resolvido (`Cartao.conta`, e o motor atribui a fatura à
// conta do cartão). Faltava o outro lado, e é só isto: com duas contas correntes, o
// lançamento alocado numa delas bate naquela conta, e pronto. Não há o que inventar.
// Ver `opcoesDeOnde` para o que a escolha grava e o que ela NÃO mexe.

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  formaDoLancamento, GravacaoLancamento, hojeISO, mesAlvoDaAvulsa, novoId,
} from "@/lib/avulsas";
import { PistaSugestao, sugerirBudget } from "@/lib/sugestao";
import { aprenderDescricoes, classificacaoDaDescricao } from "@/lib/descricoes";
import { SeletorCategoria } from "@/components/outliers/SeletorCategoria";
import { categoriasAgrupadasDoEstado, categoriasDoEstado } from "@/lib/categorias";
import { familiaresDo } from "@/lib/familia";
import {
  aReceberDoMes, catRepasses, dataCompleta, fimDoParcelamento, fmtBRL, gerarValoresParcelado,
  inicioDoParcelamento, mesLabel, naturezaDaLinha, parcelaNoMes, partesDaData,
} from "@/lib/outliers";
import { contasCorrentes } from "@/lib/contas";
import { valoresAoEditarParcelamento } from "@/lib/plano";
import {
  Avulsa, Conta, CONTA_CORRENTE, Linha, NaturezaLinha,
  Parcelamento, TipoLinha,
} from "@/types/outliers";
import SeletorOndeBateu from "@/components/outliers/SeletorOndeBateu";
import SeletorTipoLancamento, { fundoValorPorTipo } from "@/components/outliers/SeletorTipoLancamento";
import InputDataBR from "@/components/outliers/InputDataBR";
import InputDescricaoInteligente from "@/components/outliers/InputDescricaoInteligente";
import {
  chaveDaConta, marcaEDono, opcoesDeOnde, rotuloOnde, type OpcaoOnde,
} from "@/components/outliers/ondeBateu";
export { marcaEDono, opcoesDeOnde, rotuloOnde, type OpcaoOnde };
import { Segmented } from "@/components/outliers/primitives";
import InputMoeda from "@/components/outliers/InputMoeda";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import ConfirmacaoFaturaPaga from "@/components/outliers/ConfirmacaoFaturaPaga";
import {
  faturasPagasAfetadas, type FaturaPagaAfetada,
} from "@/lib/protecaoFaturaPaga";

export const SEM_BUDGET = "__sem_budget__";
/** "Ninguém devolve": o valor do select quando a linha é do plano mesmo. */
export const SEM_FAMILIAR = "__sem_familiar__";

// ---------- memória do último "onde" (uma só, porque o formulário é um só) ----------

/** Memória entre aberturas: o onde e o budget do ÚLTIMO lançamento feito. */
export const CHAVE_MEMORIA = "outliers-quickadd-ultimo";

/**
 * `budgetId` null é ESCOLHA registrada ("lancei sem budget"), diferente de ausente,
 * que é "nunca lancei nada ainda". Sem essa diferença, quem lança sem budget recebia a
 * sugestão de volta na abertura seguinte e o campo parecia ter vida própria.
 */
export interface MemoriaLancamento {
  onde?: string;
  budgetId?: string | null;
  /**
   * A conta corrente do último lançamento, no MESMO contrato do budget: string é
   * "escolhi e é esta", null é "escolhi, e o último não foi de conta" (bateu num cartão)
   * e ausente é "nunca lancei nada". A memória é escolha DELE repetida, nunca chute do
   * app, e é o mesmo padrão que ele pediu para o budget: "quero que ele sempre persista
   * o último colocado".
   */
  conta?: string | null;
}

/** Lê a memória com cinto: ausência, lixo ou tipos errados viram objeto vazio. */
export function memoriaQuickAdd(): MemoriaLancamento {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_MEMORIA) ?? "{}") as MemoriaLancamento;
    const temBudget = "budgetId" in bruto;
    const temConta = "conta" in bruto;
    return {
      onde: typeof bruto.onde === "string" ? bruto.onde : undefined,
      budgetId: typeof bruto.budgetId === "string" ? bruto.budgetId
        : (temBudget ? null : undefined),
      conta: typeof bruto.conta === "string" ? bruto.conta : (temConta ? null : undefined),
    };
  } catch {
    return {};
  }
}

export function lembrarLancamento(onde: string, budgetId?: string, conta?: string): void {
  try {
    // os nulls entram de propósito: são o registro de que a escolha foi "sem budget" e
    // de que o último lançamento não saiu de conta corrente nenhuma
    localStorage.setItem(CHAVE_MEMORIA,
      JSON.stringify({ onde, budgetId: budgetId ?? null, conta: conta ?? null }));
  } catch { /* quota ou modo anônimo: a memória é conforto, não regra */ }
}

// ---------- o rascunho e as contas puras ----------

/**
 * Como o valor digitado se espalha pelos meses (naturezas não parceladas).
 * "Só este mês" é o PADRÃO: nunca mais um iFood reescrito até 2030; espalhar por
 * todos os meses continua possível, mas é escolha explícita.
 */
export type Aplicacao = "mes" | "sempre";

export interface Rascunho {
  /**
   * O dono que a linha JÁ TINHA gravado, carregado sem tela e devolvido intacto ao
   * salvar. Ele não é mais editável (spec 31/07): existe aqui só para o rastro da
   * planilha atravessar a edição sem se perder. AUSENTE em lançamento novo.
   */
  dono?: string;
  tipo: TipoLinha;
  categoria: string;
  /** id do familiar que devolve esse valor, ou SEM_FAMILIAR quando é do plano */
  familiar: string;
  descricao: string;
  onde: string;
  /**
   * DE QUAL CONTA CORRENTE O DINHEIRO SAI: id de uma `Conta`, o mesmo campo que a
   * `Linha` e a `Avulsa` já têm. Ausente é o normal e cai no "não classificado".
   */
  conta?: string;
  /** só na conta corrente: o DIA DO VENCIMENTO, o dia que sempre cai */
  dia: string;
  /** QUANDO, em ISO yyyy-mm-dd: a data que decide a forma do lançamento */
  data: string;
  budget: string;
  valor: number | null;
  natureza: NaturezaLinha;
  aplicacao: Aplicacao;
  inicio: number;
  /**
   * Parcelado declarado "pela metade": total, em qual parcela está e o mês dela. A
   * data SUGERE a 1ª parcela (regra de 26/11, `comPrimeiraParcelaDaData`); os três
   * seguem editáveis.
   */
  parcTotal: string;
  parcRef: string;
  parcMes: number;
}

/**
 * O rascunho depois de um "Lançar e novo": PRESERVA o contexto da rajada (onde, tipo,
 * categoria, budget, natureza, a forma de aplicar e a DATA, que numa
 * fatura muda pouco de linha para linha) e ZERA o que é de cada lançamento: descrição,
 * valor, dia e os campos de parcela, que voltam ao estado de formulário recém-aberto.
 */
export function rascunhoEmSerie(f: Rascunho, mesSel: number): Rascunho {
  return {
    ...f,
    descricao: "", valor: null, dia: "",
    parcTotal: "1", parcRef: "1", parcMes: mesSel,
  };
}

/**
 * Os valores por mês depois de salvar (naturezas não parceladas). "Só este mês"
 * preserva o resto do plano; "sempre" altera a partir do início escolhido.
 * Valores anteriores e o término explícito sobrevivem à edição (CON-001/Q2).
 */
export function valoresDaLinha(
  f: Pick<Rascunho, "aplicacao" | "inicio">,
  base: Record<number, number>, mesSel: number, totalMeses: number, valor: number,
  encerradaEm?: number,
): Record<number, number> {
  if (f.aplicacao === "mes") return (base[mesSel] ?? 0) === valor ? { ...base } : { ...base, [mesSel]: valor };
  const ini = Math.min(Math.max(f.inicio, 0), totalMeses - 1);
  const out = { ...base };
  const fim = Math.min(totalMeses - 1, encerradaEm ?? totalMeses - 1);
  for (let mi = ini; mi <= fim; mi++) out[mi] = valor;
  return out;
}

/** O parcelamento que o rascunho declara, com os números presos a limites sãos. */
export function parcelamentoDoRascunho(
  f: Pick<Rascunho, "parcTotal" | "parcRef" | "parcMes">, totalMeses: number,
): Parcelamento {
  const total = Math.max(Math.trunc(Number(f.parcTotal)) || 1, 1);
  const referencia = Math.min(Math.max(Math.trunc(Number(f.parcRef)) || 1, 1), total);
  const mesReferencia = Math.min(Math.max(f.parcMes, 0), totalMeses - 1);
  return { total, parcelaReferencia: referencia, mesReferencia };
}

/**
 * A frase embaixo do campo "Quando". Ela conta a CONSEQUÊNCIA da data, que é a regra
 * nova inteira: passado e hoje já aconteceram e entram no extrato do mês em que o
 * dinheiro bate; data futura fica esperando, e no dia do vencimento aparece para
 * tickar. Em cartão a frase diz em QUAL FATURA o valor entra, que é a re-mira de
 * sempre. Sem data, convida a informar; sem ela o lançamento fica no mês da régua.
 */
export function dicaDaData(p: {
  data: string;
  /** rótulo do mês em que o valor vai entrar */
  mesAlvo?: string;
  /** true quando o lançamento cai num cartão: aí o mês é o da fatura */
  emCartao: boolean;
  /** true quando a data ainda vai chegar */
  futura: boolean;
  /** true quando a data é hoje e ele respondeu "ainda vou pagar": vira plano, não fato */
  aindaVaiPagar?: boolean;
}): string {
  if (p.data === "" || p.mesAlvo === undefined) {
    return "Informe quando aconteceu (ou quando vai acontecer): é a data que ordena o extrato.";
  }
  const onde = p.emCartao ? `na fatura de ${p.mesAlvo}` : `em ${p.mesAlvo}`;
  const dia = dataCompleta(p.data);
  // vence hoje sem estar pago (P0-4): a frase não pode afirmar "já aconteceu"
  if (p.aindaVaiPagar) {
    return `${dia}: vence hoje, entra no checklist de ${p.mesAlvo} e espera o seu tique.`;
  }
  return p.futura
    ? `${dia}: ainda vai acontecer, entra ${onde} e espera o seu tique.`
    : `${dia}: já aconteceu, entra ${onde}.`;
}

/** O lançamento que está sendo editado; ausente é criação. */
export type LancamentoEmEdicao = { linha: Linha } | { avulsa: Avulsa };

const linhaDe = (i?: LancamentoEmEdicao) => (i && "linha" in i ? i.linha : null);
const avulsaDe = (i?: LancamentoEmEdicao) => (i && "avulsa" in i ? i.avulsa : null);

/**
 * O rascunho que abre o formulário. Na CRIAÇÃO a data nasce em HOJE (o "+" é para o
 * lançamento real, e um lançamento real acontece hoje); no lançamento já gravado ela
 * vem do registro. Linha antiga, que tem `dia` mas nunca teve data, abre com o campo
 * VAZIO e continua sendo plano: deduzir uma data seria inventar dado do dono.
 */
export function rascunhoDe(
  inicial: LancamentoEmEdicao | undefined, mesSel: number,
  ctx: { ondePadrao: string; budgetPadrao?: string; contaPadrao?: string },
): Rascunho {
  const linha = linhaDe(inicial);
  const avulsa = avulsaDe(inicial);
  const meses = linha ? Object.keys(linha.valores).map(Number).filter(mi => linha.valores[mi]) : [];
  const inicio = meses.length ? Math.min(...meses) : mesSel;
  const fim = meses.length ? Math.max(...meses) : mesSel;
  const p = linha?.parcelamento;
  return {
    // o dono GRAVADO volta intacto; lançamento novo nasce SEM dono (onda DD-F). Antes
    // ele nascia "Outros" só porque o tipo exigia um valor, e um campo obrigatório
    // fabricava dado que ninguém pediu. Agora ausência é resposta válida.
    dono: linha?.dono ?? avulsa?.dono,
    tipo: linha?.tipo ?? "Saida",
    categoria: linha?.categoria ?? avulsa?.categoria ?? "Outros",
    familiar: linha?.familiar ?? SEM_FAMILIAR,
    descricao: linha?.descricao ?? avulsa?.descricao ?? "",
    onde: linha?.onde ?? avulsa?.onde ?? ctx.ondePadrao,
    // A CONTA DO REGISTRO, e só dele, na edição: lançamento antigo sem conta CONTINUA
    // sem conta, porque a ausência é dado dele e não campo em branco esperando um
    // padrão. A memória do último só vale na criação, que é onde ele repete a escolha.
    conta: inicial === undefined ? ctx.contaPadrao : (linha?.conta ?? avulsa?.conta),
    dia: linha?.dia ? String(linha.dia) : "",
    data: avulsa?.data ?? linha?.compra ?? (inicial ? "" : hojeISO()),
    // Memória só inicia uma criação; ausência no registro editado continua ausência.
    budget: (inicial === undefined ? ctx.budgetPadrao : (linha?.budget ?? avulsa?.budgetId)) ?? SEM_BUDGET,
    valor: linha ? (linha.valores[mesSel] ?? 0) : (avulsa?.valor ?? null),
    natureza: linha ? naturezaDaLinha(linha) : "pontual",
    // padrão de sempre: "só este mês", pra ninguém reescrever o plano sem querer
    aplicacao: "mes",
    inicio: mesSel,
    parcTotal: String(p?.total ?? Math.max(fim - inicio + 1, 1)),
    parcRef: String(p?.parcelaReferencia ?? 1),
    parcMes: p?.mesReferencia ?? mesSel,
  };
}

// ---------- o formulário ----------

export default function FormLancamento({
  inicial, expandido = false, aoSalvar, aoSalvarENovo, aoCancelar, aoMudarTipo,
}: {
  /** o lançamento em edição; ausente é criação */
  inicial?: LancamentoEmEdicao;
  /** true abre com "mais detalhes" já aberto (o caminho do "Nova linha") */
  expandido?: boolean;
  aoSalvar: (g: GravacaoLancamento, criando: boolean) => void;
  /** o segundo gatilho: grava e SEGUE, sem fechar; devolve false para abortar */
  aoSalvarENovo?: (g: GravacaoLancamento) => boolean;
  /** quando existe, o rodapé ganha o "Cancelar" (o painel lateral tem, o popover não) */
  aoCancelar?: () => void;
  /** avisa a gaveta quando o tipo muda, para a borda vivo acompanhar entrada/saída */
  aoMudarTipo?: (tipo: TipoLinha) => void;
}) {
  const { estado, mesSel } = useOutliers();
  const { cartoes, budgets } = estado;
  const familiares = familiaresDo(estado);
  // a lista que o plano configurou (ou a sugestão inicial, quando ele nunca mexeu)
  const categorias = useMemo(() => categoriasDoEstado(estado), [estado]);
  const gruposDeCategoria = useMemo(() => categoriasAgrupadasDoEstado(estado), [estado]);
  /** o que o plano já sabe sobre cada descrição; é dele que sai o carry da classificação */
  const descricoesAprendidas = useMemo(() => aprenderDescricoes(estado), [estado]);
  const totalMeses = estado.config.totalMeses;
  const linhaInicial = linhaDe(inicial);
  const avulsaInicial = avulsaDe(inicial);
  const criando = inicial === undefined;
  /** as contas correntes cadastradas: com menos de duas não há divisão a oferecer */
  const correntes = useMemo(() => contasCorrentes(estado), [estado]);

  /**
   * O QUE FOI USADO POR ÚLTIMO MANDA (pedido do dono, 30/07: "quero que ele sempre
   * persista o último colocado"). A sugestão por categoria vira só o empurrão do
   * primeiro uso: quem já lançou alguma vez tem a própria escolha de volta, inclusive
   * quando essa escolha foi "sem budget", e nada mais reescreve o campo sozinho.
   */
  const padrao = useMemo(() => {
    const m = memoriaQuickAdd();
    const onde = m.onde !== undefined
      && (m.onde === CONTA_CORRENTE || cartoes.some(c => c.nome === m.onde))
      ? m.onde : (cartoes[0]?.nome ?? CONTA_CORRENTE);
    const lembrado = typeof m.budgetId === "string" && budgets.some(b => b.id === m.budgetId)
      ? m.budgetId : undefined;
    // a conta volta pelo mesmo caminho do budget: só quando ELE escolheu uma, e só
    // enquanto ela existir no cadastro. Conta apagada não vira chute na abertura seguinte
    const contaLembrada = typeof m.conta === "string" && correntes.some(c => c.id === m.conta)
      ? m.conta : undefined;
    return {
      ondePadrao: onde,
      budgetPadrao: lembrado,
      contaPadrao: contaLembrada,
      // já lançou alguma vez: a memória decide o budget, a sugestão fica quieta
      temMemoriaDeBudget: m.budgetId !== undefined,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * O BUDGET SUGERIDO JÁ ENTRA NA ABERTURA (frente D, 08/08). O selo "sugerido" já
   * existia, mas só acendia DEPOIS de trocar a categoria: quem abria, digitava
   * o valor e lançava saía com "Sem budget" sem nem olhar para o campo. A frente nasceu
   * da auditoria de um gasto no cartão (a sobra despencou por bug de motor, a
   * frente C): a camada de UX daqui garante que o vínculo de budget não dependa de
   * atenção, porque saída sem budget não tem reserva para absorvê-la e pesa direto na
   * sobra do mês. A precedência é a de sempre: escolha explícita > memória do quick-add
   * (inclusive o null de "lancei sem budget") > sugestão aprendida > vazio. Só na
   * CRIAÇÃO: registro gravado sem budget é dado do dono, como a conta em `rascunhoDe`,
   * e não campo em branco esperando chute.
   */
  const abertura = useMemo(() => {
    const base = rascunhoDe(inicial, mesSel, padrao);
    if (!criando || padrao.temMemoriaDeBudget || base.budget !== SEM_BUDGET) {
      return { rascunho: base, sugerido: false };
    }
    const s = sugerirBudget(estado, {
      categoria: base.categoria,
      descricao: base.descricao.trim() || undefined,
    });
    return s === undefined
      ? { rascunho: base, sugerido: false }
      : { rascunho: { ...base, budget: s }, sugerido: true };
    // uma vez só, na abertura: recalcular a cada render atropelaria o que ele digitou
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [f, setF] = useState<Rascunho>(abertura.rascunho);
  const [retomar, setRetomar] = useState(false);
  /** true enquanto o valor do campo budget for palpite do app, não escolha do dono */
  const [budgetSugerido, setBudgetSugerido] = useState(abertura.sugerido);
  /**
   * ELE MEXEU NO SELETOR DE BUDGET nesta edição. É diferente de `budgetSugerido`: o campo
   * também nasce preenchido pela memória do quick-add, e ali ninguém escolheu nada para
   * este lançamento. O carry da descrição passa por cima da memória (a classificação
   * daquela descrição é mais específica do que "o último budget que usei em qualquer
   * coisa") e nunca por cima de um clique dele.
   */
  const [budgetTocado, setBudgetTocado] = useState(false);
  /** true enquanto a categoria for palpite do app, não escolha do dono */
  const [categoriaSugerida, setCategoriaSugerida] = useState(false);
  /** ele já escolheu categoria nesta edição: daqui para frente o carry fica quieto */
  const [categoriaEscolhida, setCategoriaEscolhida] = useState(false);
  /** a classificação de ANTES do carry, enquanto ele estiver aplicado (P1, 26/11) */
  const [antesDoCarry, setAntesDoCarry] = useState<
    { categoria: string; budget: string; budgetSugerido: boolean } | null>(null);
  /** ele digitou a parcela à mão nesta edição: a data para de sugerir (B4, 26/11) */
  const [parcelaTocada, setParcelaTocada] = useState(false);
  /**
   * LIMPOU, LIMPO FICA (frente D): depois que ele esvaziou o campo, trocar a categoria
   * não devolve sugestão nenhuma nesta edição. Sem a trava virava cabo de
   * guerra: ele limpava, mexia na pista e o app preenchia de novo por cima da limpeza.
   */
  const [budgetLimpo, setBudgetLimpo] = useState(false);
  const [detalhes, setDetalhes] = useState(expandido);
  const [confirmacaoPendente, setConfirmacaoPendente] = useState<{
    gravacao: GravacaoLancamento;
    alteracoes: FaturaPagaAfetada[];
    emSerie: boolean;
  } | null>(null);
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setF(a => ({ ...a, [k]: v }));
  const raiz = useRef<HTMLFormElement>(null);

  useEffect(() => { aoMudarTipo?.(f.tipo); }, [f.tipo, aoMudarTipo]);

  const {
    contas: opContas, cartoes: opCartoes, dividindo,
  } = useMemo(() => opcoesDeOnde(cartoes, correntes), [cartoes, correntes]);

  /**
   * Qual chip está aceso. A conta só acende quando o lançamento é DA CONTA CORRENTE:
   * em cartão quem manda é o chip do cartão, mesmo quando o lançamento declara conta
   * própria (o gasto de um familiar no cartão dele, ver `contaDaLinha` em lib/contas.ts).
   * Conta que não está na lista não acende nada, e isso é o certo: sem chip aceso a
   * tela diz "este lançamento não tem conta", que é a verdade, em vez de inventar uma.
   */
  const chaveAtiva = f.onde === CONTA_CORRENTE && f.conta !== undefined
    && opContas.some(o => o.conta === f.conta)
    ? chaveDaConta(f.conta) : f.onde;

  /**
   * Escolher um chip grava o PAR: `onde` segue sendo CONTA_CORRENTE ou o nome do cartão,
   * e a conta escolhida vai no campo `conta`. Cartão limpa a conta de propósito, porque
   * quem paga a fatura é a conta declarada no cadastro daquele cartão. Sem divisão
   * (menos de duas contas) o clique só mexe no `onde`, exatamente como sempre fez, e a
   * conta que o lançamento já tinha atravessa a edição intacta.
   */
  const escolherOnde = (op: OpcaoOnde) => {
    setF(a => comPrimeiraParcelaDaData(dividindo ? { ...a, onde: op.onde, conta: op.conta } : { ...a, onde: op.onde }));
  };

  /**
   * A 1ª PARCELA SAI DA DATA (regra do dono, 26/11: "a data que for selecionada vai
   * sugerir o primeiro mês da parcela de acordo com o fechamento do cartão"). Antes os
   * três números eram só manuais e nasciam no mês da régua: compra de um mês lançada no
   * outro saía com parcelas a menos do que a data dizia. É
   * SUGESTÃO: trocar data, onde ou natureza recalcula, e a parcela digitada à mão vale
   * até a próxima troca. Compra anterior ao mês zero entra pela parcela que cai nele.
   */
  const comPrimeiraParcelaDaData = (r: Rascunho): Rascunho => {
    if (parcelaTocada || r.natureza !== "parcelado" || partesDaData(r.data) === null) return r;
    const mes = mesAlvoDaAvulsa(estado, { id: "previa", valor: 0, onde: r.onde, data: r.data });
    return mes >= 0 ? { ...r, parcRef: "1", parcMes: mes } : { ...r, parcRef: String(1 - mes), parcMes: 0 };
  };

  const meses = Array.from({ length: totalMeses }, (_, i) => i);
  const valorNum = f.valor ?? 0;
  const depoisDoTermino = linhaInicial?.encerradaEm !== undefined
    && mesSel > linhaInicial.encerradaEm && f.natureza === "recorrente" && !retomar;
  const podeSalvar = valorNum > 0 && !depoisDoTermino;
  /**
   * DATA OBRIGATÓRIA NA SAÍDA NOVA (ordem do dono, 09/08, terceira rodada): "pra
   * despesa sem data precisamos definir isso no app, não podemos deixar isso em
   * aberto, e nada de gotejo"; e, quando perguntado se a porta devia travar, "isso
   * tem que ser obrigatório". Saída sem data vira a linha que pesa no dia 1 da curva,
   * e criar uma NOVA assim seria deixar em aberto de novo o que ele mandou fechar.
   * SÓ NA CRIAÇÃO: linha antiga sem data é dado do dono, pelo mesmo racional da
   * guarda do campo conta em `rascunhoDe` (ausência gravada não é campo esperando
   * chute), então a edição continua salvando e o campo vazio só ganha o tom de aviso,
   * para ele datar o legado no ritmo dele. Entrada fica como está: a convenção do
   * dia 28 cobre a ausência e o dono nunca pediu trava para ela.
   */
  const semData = partesDaData(f.data) === null;
  const exigeData = criando && f.tipo === "Saida";
  /** true depois de um Lançar barrado: é o que acende a mensagem curta no campo */
  const [avisoSemData, setAvisoSemData] = useState(false);
  const dataBarrada = avisoSemData && exigeData && semData;
  const legadoSemData = !criando && f.tipo === "Saida" && semData;
  const naConta = f.onde === CONTA_CORRENTE;
  const parcelada = f.natureza === "parcelado";
  const diaDigitado = Number(f.dia);

  const pistaDaForma = { data: f.data, natureza: f.natureza, tipo: f.tipo, aplicacao: f.aplicacao };
  // o FATO CONSUMADO não depende de quem devolve: é ele que faz a pergunta do empate e
  // o tique da linha que ficou no plano por causa do familiar (B2, 26/11)
  const fatoConsumado = formaDoLancamento(pistaDaForma) === "execucao";
  const forma = formaDoLancamento({ ...pistaDaForma, familiar: f.familiar !== SEM_FAMILIAR });
  const hoje = hojeISO();
  const futura = f.data !== "" && f.data > hoje;

  /**
   * VENCE HOJE OU PAGUEI HOJE? (P0-4 da auditoria de 01/08.) A regra "a data decide"
   * tem um empate no dia de hoje: a conta fixa que VENCE hoje e o delivery que já
   * FOI PAGO hoje chegavam com a mesma data, e o app tratava os dois como fato
   * consumado: a conta a pagar sumia do checklist "como se paga". No empate, quem
   * responde é ele, numa pergunta de uma linha; o padrão "já paguei" preserva o fluxo
   * relâmpago do "+", que é gasto já pago na imensa maioria. A pergunta só existe na
   * CONTA CORRENTE (em cartão nada vence hoje: quem vence é a fatura, que já tem item
   * próprio) e só quando a data faria dele uma execução: passado segue fato e futuro
   * segue plano, sem pergunta nenhuma. A resposta "ainda vou pagar" não reescreve a
   * regra: só muda a forma DESTE lançamento para linha do plano de hoje, tickável.
   */
  const empateDeHoje = fatoConsumado && naConta && f.data === hoje;
  const [pagamento, setPagamento] = useState<"paguei" | "vouPagar">("paguei");
  const aindaVaiPagar = empateDeHoje && pagamento === "vouPagar";
  const formaFinal = aindaVaiPagar ? ("plano" as const) : forma;
  const nascePago = fatoConsumado && !aindaVaiPagar && naConta && formaFinal === "plano";

  /**
   * O MÊS EM QUE O DINHEIRO BATE: na conta corrente é o mês da data; no cartão é o
   * da fatura que paga a compra (a re-mira de sempre: fatura fechada dia 25, compra
   * de 27/07 entra na de setembro). Vale para lançamento novo e, desde o B4 da
   * auditoria de 26/11, também para a PONTUAL já gravada: "quando eu seleciono uma
   * data, o lançamento tem que ir para aquele mês", e a edição deixava o valor no mês
   * da régua. Recorrente gravada segue com o valor mês a mês do dono; no parcelado a
   * data entra pela sugestão da 1ª parcela (`comPrimeiraParcelaDaData`).
   */
  const mesDaData = useMemo(() => {
    if (partesDaData(f.data) === null) return null;
    return mesAlvoDaAvulsa(estado, { id: "previa", valor: 0, onde: f.onde, data: f.data });
  }, [estado, f.onde, f.data]);
  const reMirando = !parcelada && f.aplicacao === "mes"
    && (linhaInicial === null || f.natureza === "pontual");
  const mesDoValor = reMirando && mesDaData !== null ? mesDaData : mesSel;
  const faturaAlvo = reMirando && mesDaData !== null && mesDaData !== mesSel ? mesDaData : null;

  const dica = dicaDaData({
    data: f.data,
    mesAlvo: mesDaData === null ? undefined : mesLabel(estado, mesDoValor),
    emCartao: !naConta,
    futura,
    aindaVaiPagar,
  });

  /**
   * Budget SUGERIDO pela pista: quando a categoria muda e o campo está em
   * "Sem budget" (ou ainda segurando uma sugestão), `sugerirBudget` preenche e o selo
   * conta que foi o app. Escolha manual do dono NUNCA é sobrescrita.
   */
  const mudarCategoria = (valor: string) => {
    const prox = { ...f, categoria: valor };
    setCategoriaSugerida(false);
    setCategoriaEscolhida(true);
    // memória de budget existe, ou ele limpou o campo nesta edição: a escolha do dono
    // manda e a sugestão não opina
    if (!padrao.temMemoriaDeBudget && !budgetLimpo
      && (prox.budget === SEM_BUDGET || budgetSugerido)) {
      const pista: PistaSugestao = {
        categoria: prox.categoria,
        descricao: prox.descricao.trim() || undefined,
      };
      const s = sugerirBudget(estado, pista);
      if (s !== undefined) {
        prox.budget = s;
        setBudgetSugerido(true);
      }
    }
    setF(prox);
  };

  /**
   * O CARRY DA CLASSIFICAÇÃO (pedido do dono, 30/08): "é ruim ficar ajustando toda vez na
   * mão coisas que são padrões". Um estabelecimento que é sempre a mesma categoria e o
   * mesmo budget, e o app já tinha aprendido a completar o NOME sem nunca trazer junto as
   * duas escolhas que vêm sempre atrás dele.
   *
   * A FONTE É O ÚLTIMO LANÇAMENTO COM AQUELA DESCRIÇÃO, palavra dele ("sempre base do
   * último lançamento"), e não o voto da maioria: reclassificar um gasto tem que valer já
   * na próxima compra (ver `classificacaoDaDescricao`, lib/descricoes.ts).
   *
   * SÓ NA CRIAÇÃO, e nunca por cima de um clique dele, que é a precedência que o budget
   * já seguia: o que ele escolheu à mão nesta edição é escolha, e registro gravado é dado
   * do dono, não campo em branco esperando palpite.
   *
   * DESCRIÇÃO NOVA NÃO MEXE EM NADA: sem histórico daquele nome o campo fica exatamente
   * como estava, em vez de voltar para "Outros" no meio da digitação.
   */
  //
  // O CARRY VALE ENQUANTO A DESCRIÇÃO CASA (P1 da auditoria de 26/11). Ele rodava a cada
  // tecla e nunca desfazia: "Ifood - Pizza" passa por "Ifood" no meio da digitação e
  // ficava com a classificação do Ifood curto, com selo de repetido. Deixou de casar,
  // volta o que estava antes do carry, menos o que ele escolheu à mão nesta edição.
  const mudarDescricao = (valor: string) => {
    const prox = { ...f, descricao: valor };
    const aprendida = criando
      ? classificacaoDaDescricao(valor, descricoesAprendidas)
      : undefined;
    const antes = antesDoCarry ?? { categoria: f.categoria, budget: f.budget, budgetSugerido };
    let aplicou = false;
    if (aprendida?.categoria !== undefined && !categoriaEscolhida) {
      prox.categoria = aprendida.categoria;
      setCategoriaSugerida(true);
      aplicou = true;
    } else if (antesDoCarry && !categoriaEscolhida) {
      prox.categoria = antesDoCarry.categoria;
      setCategoriaSugerida(false);
    }
    // budget apagado do cadastro não vira palpite, pela mesma razão da conta lembrada
    if (aprendida?.budget !== undefined && !budgetTocado
      && (aprendida.budget === null || budgets.some(b => b.id === aprendida.budget))) {
      prox.budget = aprendida.budget ?? SEM_BUDGET;
      setBudgetSugerido(aprendida.budget !== null);
      aplicou = true;
    } else if (antesDoCarry && !budgetTocado) {
      prox.budget = antesDoCarry.budget;
      setBudgetSugerido(antesDoCarry.budgetSugerido);
    }
    setAntesDoCarry(aplicou ? antes : null);
    setF(prox);
  };

  const parc = parcelamentoDoRascunho(f, totalMeses);
  const rascunhoOriginal = rascunhoDe(inicial, mesSel, padrao);
  const parcOriginal = parcelamentoDoRascunho(rascunhoOriginal, totalMeses);
  const contratoAlterado = !!linhaInicial && (naturezaDaLinha(linhaInicial) !== "parcelado"
    || JSON.stringify(parc) !== JSON.stringify(parcOriginal));
  const parcelamentoGravado = linhaInicial && !contratoAlterado ? linhaInicial.parcelamento : parc;
  const valoresParc = valoresAoEditarParcelamento(linhaInicial,
    gerarValoresParcelado(parc, valorNum, totalMeses), mesSel, valorNum, contratoAlterado, f.aplicacao === "sempre");
  const encerradaEm = retomar ? undefined : linhaInicial?.encerradaEm;
  const valoresPrevistos = parcelada ? valoresParc
    : valoresDaLinha(f,
      // a pontual que muda de mês pela data sai do mês antigo: nunca o mesmo dinheiro em dois
      linhaInicial && mesDoValor !== mesSel ? { ...linhaInicial.valores, [mesSel]: 0 } : linhaInicial?.valores ?? {},
      mesDoValor, totalMeses, valorNum, encerradaEm);
  const mesesAlterados = linhaInicial ? [...new Set([
    ...Object.keys(linhaInicial.valores), ...Object.keys(valoresPrevistos),
  ])].map(Number).filter(mi => (linhaInicial.valores[mi] ?? 0) !== (valoresPrevistos[mi] ?? 0)).sort((a, b) => a - b) : [];
  const mesesParc = Object.keys(valoresParc).map(Number).sort((a, b) => a - b);
  const previaLinha: Linha = {
    id: "previa", dono: f.dono, tipo: f.tipo, categoria: f.categoria,
    descricao: f.descricao, onde: f.onde, natureza: "parcelado",
    parcelamento: parcelamentoGravado, valores: valoresParc,
  };
  const noMesSel = parcelaNoMes(previaLinha, mesSel);
  const inicioParc = inicioDoParcelamento(previaLinha);
  const fimParc = fimDoParcelamento(previaLinha);
  const historiaParc = inicioParc != null && fimParc != null
    ? ` (começou ~${mesLabel(estado, inicioParc)}, termina ${mesLabel(estado, fimParc)})`
    : "";

  /**
   * COMO A ENTRADA DO FAMILIAR VAI CONTAR, dito antes de salvar (B3 da auditoria de
   * 26/11). Na categoria de repasses ela é o ACERTO das compras marcadas para aquela
   * pessoa no mês e não soma por cima delas (P0-3, 01/08: somar cobrava em dobro). A
   * regra está certa; o defeito era ser invisível, e o dono só descobria na tela Família
   * que a entrada "não apareceu". Agora a frase conta a consequência na hora.
   */
  const familiarEscolhido = familiares.find(fa => fa.id === f.familiar);
  const comoContaNaFamilia = (() => {
    if (f.tipo !== "Entrada" || !familiarEscolhido) {
      return "Some na tela Família como conta a receber e entra no Relatório de Cobrança.";
    }
    const mes = mesLabel(estado, mesDoValor);
    const compras = (aReceberDoMes(estado, mesDoValor).find(c => c.familiar.id === familiarEscolhido.id)?.itens ?? [])
      .filter(i => i.origem === "espelho").reduce((s, i) => s + i.valor, 0);
    if (f.categoria === catRepasses(estado) && compras > 0) {
      return `Conta como acerto: ${familiarEscolhido.nome} já deve ${fmtBRL(compras)} em ${mes} pelas compras `
        + "marcadas com \"Alguém devolve?\", e esta entrada não soma de novo. Para cobrar um valor novo, use outra categoria.";
    }
    return `Soma ao que ${familiarEscolhido.nome} deve em ${mes}.`;
  })();

  const budgetId = f.budget === SEM_BUDGET ? undefined : f.budget;

  /** o lançamento que o rascunho descreve, na forma que a data (e o empate de hoje) escolheu */
  const montar = (): GravacaoLancamento => {
    const { conta: _contaLinha, ...metadadosLinha } = linhaInicial ?? {};
    const { conta: _contaAvulsa, classificadoSozinho: _sozinho, ...metadadosAvulsa } = avulsaInicial ?? {};
    // CLASSIFICADO SOZINHO (Fase 1b): o budget é palpite do app que ele deixou ficar, ou
    // a marca antiga de um registro em que ele não mexeu no budget. Tocar no seletor apaga.
    const sozinho = budgetId !== undefined
      && (budgetSugerido || (avulsaInicial?.classificadoSozinho === true && !budgetTocado));
    if (formaFinal === "execucao") {
      return {
        forma: "execucao",
        avulsa: {
          ...metadadosAvulsa,
          id: avulsaInicial?.id ?? novoId("av"),
          valor: valorNum,
          onde: f.onde,
          // A CONTA ESCOLHIDA NO SELETOR, e é aqui que o gasto do dia a dia passa a
          // nascer classificado. Sem escolha a chave nem existe no registro: o
          // lançamento cai no "não classificado" do `saldoPorConta`, como sempre.
          ...(f.conta ? { conta: f.conta } : {}),
          budgetId,
          data: f.data,
          descricao: f.descricao.trim() || undefined,
          // sem dono gravado, a chave nem existe no registro: nada de `dono: undefined`
          // engordando o JSON exportado
          ...(f.dono ? { dono: f.dono } : {}),
          categoria: f.categoria,
          ...(sozinho ? { classificadoSozinho: true as const } : {}),
        },
        substitui: linhaInicial?.id,
        // a ocorrência editada, e só ela, deixa o plano (B1)
        ...(linhaInicial ? { mes: mesSel } : {}),
      };
    }
    const partes = partesDaData(f.data);
    return {
      forma: "plano",
      linha: {
        ...metadadosLinha,
        // id sorteado, nunca derivado do relógio: dois lançamentos criados no mesmo
        // milissegundo (rajada, ou relógio congelado numa auditoria) colidiriam, e o
        // segundo comeria o primeiro no upsert
        id: linhaInicial?.id ?? novoId("li"),
        ...(f.dono ? { dono: f.dono } : {}),
        tipo: f.tipo,
        categoria: f.categoria,
        descricao: f.descricao.trim() || "Lançamento",
        onde: f.onde,
        // a mesma conta do lançamento executado, pelo mesmo motivo: quem decide de qual
        // extrato o dinheiro sai é o campo `conta`, nunca o `onde`
        ...(f.conta ? { conta: f.conta } : {}),
        // o DIA do ciclo: na conta corrente é o vencimento digitado (ou o dia da
        // data, quando ele não veio); no cartão é derivado da data, e sem data o
        // dia que a linha já tinha fica intacto
        dia: naConta
          ? (diaDigitado >= 1 && diaDigitado <= 31 ? diaDigitado : partes?.dia)
          : (partes?.dia ?? linhaInicial?.dia),
        compra: partes === null ? undefined : f.data,
        budget: budgetId,
        familiar: f.familiar === SEM_FAMILIAR ? undefined : f.familiar,
        natureza: f.natureza,
        // Confirmar uma mudança de natureza encerra a sugestão; salvar outros campos a preserva.
        naturezaSugerida: linhaInicial && f.natureza === naturezaDaLinha(linhaInicial)
          ? linhaInicial.naturezaSugerida : undefined,
        parcelamento: parcelada ? parcelamentoGravado : undefined,
        encerradaEm,
        valores: valoresPrevistos,
      },
      substitui: avulsaInicial?.id,
      ...(nascePago ? { pagoEm: f.data } : {}),
    };
  };

  const registrar = (): GravacaoLancamento => {
    if (criando) lembrarLancamento(f.onde, budgetId, f.conta);
    return montar();
  };

  /**
   * O AVISO DA SAÍDA SEM BUDGET (frente D, 08/08). Saída sem budget não tem reserva
   * para absorver o valor: ele pesa direto na sobra do mês, e depois do susto da sobra
   * despencando (frente C) salvar assim tem que ser ato consciente,
   * nunca descuido. O toast só fala quando o app TINHA sugestão para as pistas e mesmo
   * assim o campo saiu vazio; linha sem histórico de budget (a fixa de Moradia, por
   * exemplo) é sem budget por natureza e não pode virar chateação. Informativo e DEPOIS
   * de salvar: é aviso, não portão.
   */
  const avisarSaidaSemBudget = () => {
    if (f.tipo !== "Saida" || f.budget !== SEM_BUDGET) return;
    const s = sugerirBudget(estado, {
      categoria: f.categoria,
      descricao: f.descricao.trim() || undefined,
    });
    if (s === undefined) return;
    // id fixo: na rajada do "lançar e novo" o aviso se renova em vez de empilhar
    toast.info("Sem budget, esse valor pesa direto na sobra do mês.", { id: "aviso-sem-budget" });
  };

  /**
   * A validação no padrão da casa: mensagem curta e foco de volta no campo. Não é um
   * disabled no botão de propósito: botão mudo não conta O QUE falta, e o fluxo do
   * "+" é rápido demais para o dono ficar adivinhando.
   */
  const barrouSemData = (): boolean => {
    if (!(exigeData && semData)) return false;
    setAvisoSemData(true);
    raiz.current?.querySelector<HTMLInputElement>("#nl-data")?.focus();
    return true;
  };

  const concluirEnvio = (gravacao: GravacaoLancamento) => {
    aoSalvar(gravacao, criando);
    avisarSaidaSemBudget();
  };

  const concluirEnvioEmSerie = (gravacao: GravacaoLancamento) => {
    if (!aoSalvarENovo || !aoSalvarENovo(gravacao)) return;
    // só depois do salvar confirmado: tiro barrado pela guarda anti duplo-envio não avisa
    avisarSaidaSemBudget();
    setF(a => comPrimeiraParcelaDaData(rascunhoEmSerie(a, mesSel)));
    // A escolha manual protege só esta edição (DEC-O-0004). Na rajada, carregá-la
    // como trava fazia a próxima descrição conservar a classificação do gasto anterior.
    setCategoriaEscolhida(false);
    setAntesDoCarry(null);
    setParcelaTocada(false);
    setBudgetTocado(false);
    setBudgetLimpo(false);
    const alvo = expandido ? "#nl-descricao" : "#nl-valor";
    raiz.current?.querySelector<HTMLInputElement>(alvo)?.focus();
  };

  /**
   * Salvar já é a primeira confirmação. Quando o lançamento mudaria uma fatura paga,
   * a gravação fica parada até a segunda decisão no alerta; cancelar não toca no estado.
   */
  const confirmarSePrecisa = (gravacao: GravacaoLancamento, emSerie: boolean) => {
    const alteracoes = inicial
      ? faturasPagasAfetadas(estado, inicial, gravacao)
      : [];
    if (alteracoes.length > 0) {
      setConfirmacaoPendente({ gravacao, alteracoes, emSerie });
      return;
    }
    if (emSerie) concluirEnvioEmSerie(gravacao); else concluirEnvio(gravacao);
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!podeSalvar || barrouSemData()) return;
    confirmarSePrecisa(registrar(), false);
  };

  /**
   * LANÇAR E NOVO: grava e SEGUE. O formulário fica aberto com o contexto da rajada
   * intacto, o que muda de lançamento para lançamento zerado e o foco de volta no
   * campo que começa o próximo: a descrição no tamanho grande, o valor no compacto.
   */
  const enviarENovo = () => {
    if (!podeSalvar || barrouSemData() || !aoSalvarENovo) return;
    confirmarSePrecisa(registrar(), true);
  };

  /**
   * Enter salva, Shift+Enter salva e segue. Botão e combobox mandam no Enter deles
   * (o Select abre, o botão clica), então o atalho não pisa em cima de nenhum dos dois.
   */
  const teclado = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.defaultPrevented || !e.shiftKey || !aoSalvarENovo) return;
    if ((e.target as HTMLElement).closest("button, [role='combobox']")) return;
    e.preventDefault();
    enviarENovo();
  };

  const botaoPrincipal = (
    <Button type="submit" size="sm" disabled={!podeSalvar}
      aria-label={aoSalvarENovo ? "Lançar e fechar (Enter)" : undefined}
      variant={podeSalvar ? "default" : "secondary"}
      className={cn("rounded-full px-5 font-semibold transition-transform",
        podeSalvar && "text-primary-foreground shadow-glow-brand hover:scale-[1.03] active:scale-95")}
      style={podeSalvar ? { background: "var(--gradient-brand)" } : undefined}>
      {criando ? "Lançar" : "Salvar"}
    </Button>
  );

  return (
    <>
    <form ref={raiz} onSubmit={enviar} onKeyDown={teclado} className="grid gap-3">
      <div className="grid gap-1">
        <Label id="nl-tipo-rotulo" className="txt-micro text-muted-foreground">Tipo</Label>
        <SeletorTipoLancamento valor={f.tipo} aoMudar={(v) => set("tipo", v)}
          rotuloId="nl-tipo-rotulo" />
      </div>

      {/* valor gigante centrado, estilo teclado de Pix: focar seleciona o valor
          existente; digitar por cima SUBSTITUI, nunca concatena com a máscara */}
      <div className="-mx-4 border-y px-4 pb-4 pt-2 text-center" style={fundoValorPorTipo(f.tipo)}>
        <label htmlFor="nl-valor" className="eyebrow">
          {parcelada ? "Valor da parcela (R$)" : "Valor (R$)"}
        </label>
        <InputMoeda id="nl-valor" autoFocus={!expandido}
          className="nums h-auto w-full rounded-none border-0 bg-transparent p-0 text-center font-display text-5xl font-bold leading-none tracking-tight placeholder:text-muted-foreground/40 focus-visible:ring-0 focus-visible:ring-offset-0 md:text-5xl"
          valor={f.valor} aoMudar={(v) => set("valor", v)}
          onFocus={(e) => e.currentTarget.select()} />
      </div>

      <div className="grid gap-1.5">
        <span id="nl-onde-rotulo" className="eyebrow">Onde bateu</span>
        <SeletorOndeBateu opContas={opContas} opCartoes={opCartoes} dividindo={dividindo}
          chaveAtiva={chaveAtiva} cartoes={cartoes} aoEscolher={escolherOnde}
          rotuloId="nl-onde-rotulo" />
      </div>

      {/* budget como linha secundária: rótulo à esquerda, escolha discreta à direita */}
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="nl-budget" className="flex items-center gap-1.5 txt-secundario text-muted-foreground">
          Budget
          {budgetSugerido && f.budget !== SEM_BUDGET && (
            <span className="chip txt-micro text-primary"
              title="preenchido pelo app a partir da categoria e da descrição; troque à vontade">
              sugerido
            </span>
          )}
        </label>
        <Select value={f.budget}
          onValueChange={(v) => {
            setBudgetSugerido(false);
            setBudgetTocado(true);
            // esvaziar de propósito arma a trava anti re-sugestão desta edição
            setBudgetLimpo(v === SEM_BUDGET);
            set("budget", v);
          }}>
          <SelectTrigger id="nl-budget"
            className="h-7 w-auto gap-1 rounded-full border-0 bg-transparent px-2 py-0 txt-corpo font-medium shadow-none focus:ring-0 focus:ring-offset-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-[280px]">
            <SelectItem value={SEM_BUDGET}>Sem budget</SelectItem>
            {budgets.map(b => <SelectItem key={b.id} value={b.id}>{b.nome}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1">
        <label htmlFor="nl-descricao" className="txt-micro text-muted-foreground">
          Descrição
        </label>
        <InputDescricaoInteligente
          id="nl-descricao"
          valor={f.descricao}
          aoMudar={mudarDescricao}
          estado={estado}
          categoria={f.categoria}
          placeholder="iFood, farmácia"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <label htmlFor="nl-data" className="flex items-center gap-1 txt-micro text-muted-foreground">
            Quando
            {legadoSemData && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex cursor-help rounded-full"
                    aria-label="Sem dia: pesa no início do mês na curva.">
                    <Info size={12} aria-hidden />
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">
                  Sem dia: pesa no início do mês na curva.
                </TooltipContent>
              </Tooltip>
            )}
          </label>
          <InputDataBR id="nl-data"
            aria-invalid={dataBarrada || legadoSemData ? true : undefined}
            style={dataBarrada || legadoSemData ? { borderColor: "hsl(var(--warning))" } : undefined}
            valor={f.data}
            aoMudar={(v) => {
              setF(a => comPrimeiraParcelaDaData({ ...a, data: v }));
              if (v !== "") setAvisoSemData(false);
            }} />
          {dataBarrada && (
            <p role="alert" className="txt-micro font-medium text-warning-fg">
              Informe a data: saída nova não entra sem dia.
            </p>
          )}
        </div>
        <div className="grid gap-1">
          <Label htmlFor="nl-categoria"
            className="flex items-center gap-1.5 txt-micro text-muted-foreground">
            Categoria
            {categoriaSugerida && (
              <span className="chip txt-micro text-primary"
                title="repetido do último lançamento com esta descrição; troque à vontade">
                sugerido
              </span>
            )}
          </Label>
          <SeletorCategoria
            id="nl-categoria"
            valor={f.categoria}
            categorias={categorias}
            grupos={gruposDeCategoria}
            onValueChange={mudarCategoria}
            className="h-8 txt-corpo"
          />
        </div>
      </div>

      {/* o empate de hoje (P0-4): uma linha, resposta dele, padrão sem atrito */}
      {empateDeHoje && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="txt-secundario text-muted-foreground">Esse dinheiro já saiu?</span>
          <Segmented
            ariaLabel="esse dinheiro já saiu?"
            valor={pagamento}
            onChange={(v) => setPagamento(v)}
            opcoes={[
              { valor: "paguei" as const, rotulo: "já paguei" },
              { valor: "vouPagar" as const, rotulo: "ainda vou pagar" },
            ]}
          />
        </div>
      )}

      <p className={cn("nums txt-secundario",
        faturaAlvo !== null ? "font-medium text-warning-fg" : "text-muted-foreground")}>
        {dica}
      </p>

      {!detalhes ? (
        <button type="button" onClick={() => setDetalhes(true)}
          className="mx-auto inline-flex items-center gap-1 rounded-full px-3 py-1 txt-secundario text-muted-foreground transition-colors hover:text-foreground">
          mais detalhes
          <ChevronDown size={13} aria-hidden />
        </button>
      ) : (
        <div className="grid gap-3.5">
          {/* A ETIQUETA MORREU AQUI EM 08/08 (frente E). Ela já foi chave viva (o NOME
              apontava budget e familiar, e um typo de uma letra desligava as linhas de
              um deles) e depois virou rótulo redundante: quem agrupa é a CATEGORIA,
              quem envelopa é o BUDGET, quem devolve é o FAMILIAR, e o grupo livre tipo
              "Projeto PC" vive na própria descrição, onde a busca sempre achou. */}

          {/* DE QUEM É A CONTA (30/07): sem este campo, vincular uma linha a um familiar
              só acontecia na migração, e um ganho direto dele ficava fora da conta. */}
          {familiares.length > 0 && (
            <div className="grid gap-1.5">
              <Label htmlFor="nl-familiar">Alguém devolve? (contas a receber)</Label>
              <Select value={f.familiar} onValueChange={(v) => set("familiar", v)}>
                <SelectTrigger id="nl-familiar"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM_FAMILIAR}>Ninguém, é nossa mesmo</SelectItem>
                  {familiares.map(fa => (
                    <SelectItem key={fa.id} value={fa.id}>{fa.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="txt-secundario text-muted-foreground">{comoContaNaFamilia}</p>
            </div>
          )}

          {/* na conta corrente o vencimento é um dado da linha; no cartão ele vem
              prefixado no cadastro do cartão e não se digita aqui */}
          {naConta && (
            <div className="grid gap-1.5">
              <Label htmlFor="nl-dia">Dia do vencimento</Label>
              <Input id="nl-dia" type="number" min={1} max={31} className="nums"
                placeholder="10" value={f.dia}
                onChange={(e) => set("dia", e.target.value)} />
            </div>
          )}

          <div className="grid gap-3 rounded-xl px-3 py-3 hairline"
            style={{ background: "hsl(var(--secondary) / .55)" }}>
            <div className="grid gap-1.5">
              <Label htmlFor="nl-natureza">Natureza</Label>
              <Select value={f.natureza}
                onValueChange={(v) => {
                  const nat = v as NaturezaLinha;
                  // recorrente sem espalhar não existe: a troca já sugere "todo mês";
                  // pontual e parcelado voltam ao padrão "só este mês" e escondem o campo
                  setF(a => comPrimeiraParcelaDaData({
                    ...a,
                    natureza: nat,
                    aplicacao: nat === "recorrente" ? "sempre" : "mes",
                  }));
                }}>
                <SelectTrigger id="nl-natureza"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pontual">Pontual: impacta um mês</SelectItem>
                  <SelectItem value="recorrente">Recorrente: conta fixa</SelectItem>
                  <SelectItem value="parcelado">Parcelado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(f.natureza === "recorrente" || (parcelada && !!linhaInicial)) && (
              <div className="grid gap-1.5">
                <Label htmlFor="nl-aplicacao">Aplicar esse valor em</Label>
                <Select value={f.aplicacao} onValueChange={(v) => set("aplicacao", v as Aplicacao)}>
                  <SelectTrigger id="nl-aplicacao"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mes">Só {mesLabel(estado, mesSel)}</SelectItem>
                    <SelectItem value="sempre">{parcelada ? "Esta parcela e as seguintes" : "Todo mês a partir do início escolhido"}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {f.natureza === "recorrente" && f.aplicacao === "sempre" && (
              <div className="grid gap-1.5">
                <Label htmlFor="nl-inicio">{linhaInicial ? "Alterar a partir de" : "Mês de início"}</Label>
                <Select value={String(f.inicio)} onValueChange={(v) => set("inicio", Number(v))}>
                  <SelectTrigger id="nl-inicio"><SelectValue /></SelectTrigger>
                  <SelectContent className="max-h-[280px]">
                    {meses.map(mi => (
                      <SelectItem key={mi} value={String(mi)}>{mesLabel(estado, mi)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {parcelada && (
              <>
                {/* Os três números do parcelamento nascem da DATA (1ª parcela na fatura
                    que a data pede, regra de 26/11) e continuam editáveis, como o dono
                    lê na fatura. */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="nl-parc-total">Total de parcelas</Label>
                    <Input id="nl-parc-total" type="number" min={1} className="nums"
                      value={f.parcTotal} onChange={(e) => set("parcTotal", e.target.value)} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="nl-parc-ref">Parcela de referência</Label>
                    <Input id="nl-parc-ref" type="number" min={1} className="nums"
                      value={f.parcRef} onChange={(e) => {
                        // A PARCELA DIGITADA É LIDA NA FATURA DO MÊS DA RÉGUA, como sempre foi
                        // ("estou na 13, que cai em ..."): o primeiro toque devolve o mês a ela,
                        // e a data deixa de sugerir. O banco nem sempre começa onde o
                        // fechamento do cadastro diria, e quem manda é a fatura.
                        const v = e.target.value;
                        setF(a => ({ ...a, parcRef: v, parcMes: parcelaTocada ? a.parcMes : mesSel }));
                        setParcelaTocada(true);
                      }} />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="nl-parc-mes">Mês da parcela de referência</Label>
                  <Select value={String(f.parcMes)} onValueChange={(v) => { setParcelaTocada(true); set("parcMes", Number(v)); }}>
                    <SelectTrigger id="nl-parc-mes"><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-[280px]">
                      {meses.map(mi => (
                        <SelectItem key={mi} value={String(mi)}>{mesLabel(estado, mi)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="txt-secundario text-muted-foreground">
                    Dá para começar pela metade: "48 parcelas, estou na 13, que cai em {mesLabel(estado, mesSel)}".
                  </p>
                </div>
              </>
            )}

            <p className="nums txt-secundario text-muted-foreground">
              {parcelada
                ? mesesParc.length === 0
                  ? "Nenhuma parcela cai dentro do horizonte."
                  : linhaInicial
                    ? (parcelamentoGravado ? `Parcela ${parc.parcelaReferencia} de ${parc.total} em ${mesLabel(estado, parc.mesReferencia)}; ` : "")
                      + `${mesesParc.length} parcelas no horizonte${historiaParc}. Valores individuais preservados nos meses que não mudarão.`
                      + (noMesSel ? ` Em ${mesLabel(estado, mesSel)} cai a ${noMesSel.atual} de ${noMesSel.total}.` : "")
                    : `Parcela ${parc.parcelaReferencia} de ${parc.total} em ${mesLabel(estado, parc.mesReferencia)}${historiaParc}; ` +
                    `${mesesParc.length}x de ${fmtBRL(valorNum)} no horizonte, até ${mesLabel(estado, mesesParc[mesesParc.length - 1])}` +
                    `${noMesSel ? `. Em ${mesLabel(estado, mesSel)} cai a ${noMesSel.atual} de ${noMesSel.total}` : ""}.`
                : f.natureza === "pontual"
                  ? `Impacta só ${mesLabel(estado, mesDoValor)}.`
                  : f.aplicacao === "mes"
                    ? `Os outros meses ficam como estão: muda só ${mesLabel(estado, mesDoValor)}.`
                    : `${fmtBRL(valorNum)} todo mês, de ${mesLabel(estado, f.inicio)} até ${encerradaEm === undefined ? "o fim do horizonte" : mesLabel(estado, encerradaEm)}. Meses anteriores preservados.`}
            </p>
            {parcelada && (
              <p className="txt-secundario text-muted-foreground">
                Escreva o Nx também na descrição (ex.: “Sofá 12x”) para o Settle contar as parcelas nas
                outras telas.
              </p>
            )}
          </div>
        </div>
      )}

      {linhaInicial?.encerradaEm !== undefined && f.natureza === "recorrente" && (
        <div className="rounded-xl p-3 hairline surface-2">
          <p className="txt-corpo">
            {retomar ? "A recorrência será retomada ao salvar." : `Recorrência encerrada após ${mesLabel(estado, linhaInicial.encerradaEm)}.`}
          </p>
          {!retomar && (
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => {
              setRetomar(true);
              setF(a => ({ ...a, aplicacao: "sempre", inicio: Math.max(mesSel, linhaInicial.encerradaEm! + 1),
                valor: a.valor && a.valor > 0 ? a.valor : linhaInicial.valores[linhaInicial.encerradaEm!] ?? null }));
            }}>Retomar recorrência</Button>
          )}
        </div>
      )}
      {linhaInicial && mesesAlterados.length > 1 && (
        <div className="rounded-xl p-3 hairline surface-2" aria-label="prévia dos meses alterados">
          <p className="txt-corpo font-medium">Confira os {mesesAlterados.length} meses que mudarão ao salvar</p>
          <ul className="nums mt-2 max-h-40 overflow-y-auto txt-secundario">
            {mesesAlterados.map(mi => <li key={mi}>{mesLabel(estado, mi)}: {fmtBRL(linhaInicial.valores[mi] ?? 0)} → {fmtBRL(valoresPrevistos[mi] ?? 0)}</li>)}
          </ul>
        </div>
      )}

      {aoSalvarENovo ? (
        <div className="mt-0.5 grid gap-1.5">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {aoCancelar && (
              <Button type="button" size="sm" variant="ghost" onClick={aoCancelar}>Cancelar</Button>
            )}
            <Button type="button" size="sm" variant="secondary" disabled={!podeSalvar}
              aria-label="Lançar e continuar lançando (Shift+Enter)"
              onClick={enviarENovo}
              className="rounded-full px-3.5 font-semibold">
              Lançar e novo
            </Button>
            {botaoPrincipal}
          </div>
          <span className="text-center txt-micro text-muted-foreground">
            Enter lança · Shift+Enter lança e continua
          </span>
        </div>
      ) : (
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <span className="txt-secundario text-muted-foreground">Enter confirma</span>
          <div className="flex items-center gap-2">
            {aoCancelar && (
              <Button type="button" size="sm" variant="ghost" onClick={aoCancelar}>Cancelar</Button>
            )}
            {botaoPrincipal}
          </div>
        </div>
      )}
    </form>
    <ConfirmacaoFaturaPaga
      estado={estado}
      alteracoes={confirmacaoPendente?.alteracoes ?? []}
      aoCancelar={() => setConfirmacaoPendente(null)}
      aoConfirmar={() => {
        const pendente = confirmacaoPendente;
        if (!pendente) return;
        const atuais = inicial
          ? faturasPagasAfetadas(estado, inicial, pendente.gravacao)
          : [];
        if (JSON.stringify(atuais) !== JSON.stringify(pendente.alteracoes)) {
          setConfirmacaoPendente(atuais.length > 0
            ? { ...pendente, alteracoes: atuais }
            : null);
          if (atuais.length > 0) return;
        }
        setConfirmacaoPendente(null);
        if (pendente.emSerie) concluirEnvioEmSerie(pendente.gravacao);
        else concluirEnvio(pendente.gravacao);
      }}
    />
    </>
  );
}
