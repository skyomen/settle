// Lançamentos: a tabela-mãe do mês, tudo que tem valor no mês selecionado,
// com filtros, edição do valor no lugar, edição COMPLETA da linha e criação.
//
// AJ-F2: cabeçalho da tabela fixo ao rolar (a linha de totais já vive fora da área
// que rola, sempre à vista), revisão EM MASSA das naturezas sugeridas pela migração
// e editor por natureza no painel: Parcelado declara total + parcela de referência +
// mês da referência ("estou na 7 de 12") e o motor materializa o calendário.
//
// RV-F2B: a PELE da referência por cima das mesmas features. Linhas com friso +
// tinta pelos tokens nature-* da fundação, chip de banco na coluna Onde, toolbar
// única de busca/filtros/ordem, barra de revisão em massa FLUTUANTE e totais na
// gramática nova. Nada de comportamento mudou: só a roupa.
//
// FIM DA DISTINÇÃO NA TABELA (spec 30/07): a tabela é o EXTRATO e mostra TUDO, sempre.
// A lente que ligava e desligava os gastos do dia a dia morreu, junto com o chip "gasto
// do dia", o friso tracejado e o botão "Promover a plano": uma linha é uma linha. O
// rodapé soma o que está na tela, então filtrando um cartão no mês ele BATE com
// `faturaPrevista` (plano do cartão mais o que já aconteceu no ciclo), que era a única
// razão de a lente existir. A única distinção de cor continua sendo a NATUREZA
// (recorrente ciano, parcelado violeta, pontual neutro), e o clique na linha abre o
// editor certo sem o dono perceber diferença nenhuma.
//
// LANÇAMENTO EM SÉRIE (spec 29/07): o dono popula os cartões na mão, lendo a fatura
// linha a linha, e o painel abria e fechava a cada uma. Agora ele tem o "Lançar e
// novo" (Shift+Enter): grava, PRESERVA o contexto da rajada (onde, dono, categoria,
// budget, natureza, aplicação e a data), zera o que muda de lançamento para lançamento
// e devolve o foco na descrição, lembrando o último "onde" para a próxima abertura.
//
// AS DUAS DATAS (spec 30/07, correção pedida com print). O modelo do dono, textual:
// "são duas datas, data de compra que é opcional e a data de vencimento que é
// prefixada ao cartão, exceto quando é conta corrente"; e sobre a data da compra: "a
// finalidade dela é apenas para fins de ordenar a tabela da despesa mais antiga para a
// mais nova, não precisa fazer cálculo matemático em cima disso". Daí três coisas:
// 1. UM ÚNICO CAMPO DE DATA no cartão, "Data da compra (opcional)", data completa. O
//    "Dia da compra" numérico e a "Compra original" do bloco parcelado eram a MESMA
//    informação em dois lugares ("por que eu tenho que ter 2? não faz sentido") e
//    saíram: o dia que a linha usa no ciclo é DERIVADO da data. Na conta corrente
//    seguem dois campos, porque são coisas diferentes: o "Dia do vencimento" (o dia
//    que sempre cai) e a data da compra, para o débito automático parcelado.
// 2. A data NÃO deriva parcela nenhuma. Total, parcela de referência e mês da
//    referência seguem 100% MANUAIS, como o dono lê na fatura: o número que ele
//    digitou é o que fica, sem preenchimento automático e sem aviso de conflito.
// 3. A TABELA COMO EXTRATO: a coluna DATA é a ocorrência (a data da compra quando ela
//    existe, com o ano visível quando for de outro ano; senão a postagem no ciclo,
//    como o banco lista) e a coluna VENCE, nova, é o vencimento (dia do cartão no mês,
//    ou o dia da linha na conta corrente). As duas ordenam pelo cabeçalho.
//
// FIM DO AJUSTE MÊS A MÊS (spec 30/07, itens 1 e 2). A dor literal do dono: "não
// herdou porque eu deletei, irmão, olha mês a mês que tu vai ver a merda". Ele apagou
// linha por linha, mês a mês, porque a lixeira só sabia apagar a linha INTEIRA e a
// edição de valor só mexia num mês. Duas ações resolvem isso, e as duas SEMPRE
// perguntam antes, com o impacto escrito em números (decisão dele: "sempre perguntar
// com preview"):
// 1. A LIXEIRA COM ESCOPO: três saídas ("só neste mês", "deste mês em diante", que é o
//    padrão, e "em todos os meses"), cada uma dizendo quantos meses zera e quanto
//    dinheiro isso é antes do clique. O Desfazer do aviso repõe a linha EXATAMENTE
//    como ela era, inclusive quando ela tinha saído do plano inteira.
// 2. O MÊS BASE ("propaga e limpa tudo"): o mês que o dono acabou de acertar vira a
//    verdade do futuro. Recorrente com valor nele passa a valer esse valor até o fim,
//    parcelado fica intocado e o que tem futuro mas não tem valor nele é zerado dali
//    para a frente. A confirmação mostra quantas linhas ganham futuro, quantas perdem
//    e o efeito na sobra média dos próximos 12 meses; o Desfazer restaura o plano
//    anterior inteiro. Toda a conta mora em lib/plano.ts, pura e testada sozinha.
//
// O DONO SAIU DA TELA (spec 31/07, itens 1 e 5). A coluna, o campo do formulário e o
// filtro "Todos os donos" acabaram. Quem responde "de quem é este gasto" passa a ser o
// BUDGET e o FAMILIAR, e quem agrupa é a CATEGORIA. O dono não distinguia nada (as
// linhas marcadas com o nome de uma pessoa incluíam contas que são do plano inteiro e
// só ficaram assim porque vieram da aba daquela pessoa na planilha). Nenhum total da tabela muda: `dono` nunca entrou em soma
// nenhuma, e `Linha.dono` segue GRAVADO no estado, intocado.
//
// E A FERRAMENTA QUE NASCEU DESSE RASTRO SAIU (01/08). A "revisão por dono antigo" (o
// painel do item 5 da spec) filtrava as linhas pelo dono que tinha ficado no dado e
// classificava em lote as que ele marcasse. Ele nunca usou: com o campo fora da
// coluna, do filtro e do formulário, ninguém mais pensa esta tela por dono, e quem
// sobrou por classificar ele acha pela busca e pelos filtros que ficaram. O botão só
// ocupava a barra.
//
// A ETIQUETA SAIU POR COMPLETO (frente E, 08/08): a coluna de chip, o filtro e o campo
// morreram junto com o sistema. O grupo livre que morava nela (um projeto, por exemplo)
// vive na própria descrição desde a migração, e a busca textual continua achando.
//
// O DADO CONTINUA: `Linha.dono` segue no tipo e segue GRAVADO, sem migração e sem
// apagamento, como a spec da despersonalização mandou. O rastro da planilha não se perde,
// ele só deixou de ter tela.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMemoriaNavegacao } from "@/contexts/memoriaNavegacao";
import { lerRecorte, type RecorteLancamentos } from "@/lib/recortes";
import { catRepasses, ehEstornoEmCartao, familiarDaLinha } from "@/lib/outliers";
import {
  ArrowLeftRight, ArrowRight, Check, ChevronDown, Landmark, ListOrdered, Pencil, Plus,
  Search, SearchX, Sparkles, Trash2, X,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  anoMes, dataCompleta, diaDaData, diaMes, diasNoMes, fmtBRLcent, inicioDoParcelamento,
  mesIndexDaData, mesLabel, mesLongo, naturezaDaLinha, parcelaNoMes, valorEfetivo,
} from "@/lib/outliers";
import {
  aplicarExclusao, EscopoExclusao, previaDaExclusao,
  PreviaExclusao,
} from "@/lib/plano";
import { avulsasDo, GravacaoLancamento, hojeISO, mesAlvoDaAvulsa } from "@/lib/avulsas";
import { transferenciasDo } from "@/lib/transferencias";
import { dataCurtaComAno, dataDaCompraNaLinha, DataPostagem } from "@/lib/ciclo";
import { SeletorCategoriasMultiplas } from "@/components/outliers/SeletorCategoria";
import { ModalConferencia } from "@/components/outliers/ModalConferencia";
import { ThOrdenavel } from "@/components/outliers/ThOrdenavel";
import { proximaOrdem, type DirecaoOrdem, type Ordem } from "@/lib/ordenacao";
import { categoriasAgrupadasDoEstado, categoriasDoEstado } from "@/lib/categorias";
import { casaComABusca, resumoDaConferencia } from "@/lib/conferencia";
import { contasCorrentes } from "@/lib/contas";
import {
  fatiaPagina, leuPorPaginaLanc, paginaValida, PorPagina, POR_PAGINA_PADRAO,
} from "@/lib/paginacao";
import {
  Avulsa, Budget, Conta, CONTA_CORRENTE, Linha, NaturezaLinha, TipoLinha, TransferenciaInterna,
} from "@/types/outliers";
import { mesDeCaixa } from "@/lib/fechamento";
import {
  Conferencia, PortaDaConferencia, useConferencia,
} from "@/components/outliers/Conferencia";
import { EstadoVazio, TelaHeader } from "@/components/outliers/primitives";
import { ChipMesFechado } from "@/components/outliers/fechamentoUI";
import { useItensQueSurgem } from "@/components/outliers/useDesenhoDeEntrada";
import FormLancamento, { LancamentoEmEdicao } from "@/components/outliers/FormLancamento";
import ConfirmacaoFaturaPaga from "@/components/outliers/ConfirmacaoFaturaPaga";
import { FormTransferencia } from "@/components/outliers/FormTransferencia";
import { SeletorTipoRegistro, type TipoRegistro } from "@/components/outliers/SeletorTipoRegistro";
import {
  faturasPagasAfetadas, type FaturaPagaAfetada,
} from "@/lib/protecaoFaturaPaga";
import InputMoeda from "@/components/outliers/InputMoeda";
import { ChipOnde } from "@/components/outliers/ChipOnde";
import { LegendaNatureza } from "@/components/outliers/LegendaNatureza";
import {
  FRISO_NATUREZA, NOME_NATUREZA, TINTA_NATUREZA,
} from "@/lib/naturezaUI";
import PaginacaoTabela from "@/components/outliers/PaginacaoTabela";
import {
  SeletorOndesMultiplos, type OpcaoDeFiltroOnde,
} from "@/components/outliers/SeletorOndes";
import {
  casaComAChaveDeOnde, chaveDaConta, opcoesDeOnde, SEM_CONTA_DEFINIDA, type OndeDaLinha,
} from "@/components/outliers/ondeBateu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa, GavetaDaCasa } from "@/components/outliers/DialogoDaCasa";
import { toast } from "@/components/ui/sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import { ExtratoCelular, type ItemExtrato } from "@/components/lancamentos/ExtratoCelular";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { cn } from "@/lib/utils";

/**
 * As contas puras do formulário moram nele desde o formulário único; a tabela-mãe
 * segue reexportando para quem já as conhecia por aqui.
 */
export type { Aplicacao, Rascunho } from "@/components/outliers/FormLancamento";
export {
  dicaDaData, parcelamentoDoRascunho, rascunhoDe, rascunhoEmSerie, valoresDaLinha,
} from "@/components/outliers/FormLancamento";

const TODOS = "__todos__";

/**
 * De qual conta corrente saiu a linha da tabela. A avulsa guarda a dela dentro de si, e
 * não no topo, porque `linhaDaAvulsa` a veste de linha só com o que a tabela desenha.
 *
 * É a única parte do casamento que é DESTA tela: quem sabe ler a chave do filtro é o
 * `casaComAChaveDeOnde`, no `ondeBateu.ts`, que também é quem monta a chave. Esta função
 * só traduz uma `LinhaTabela` para o par que ele espera.
 */
function contaDaLinhaDaTabela(l: LinhaTabela): OndeDaLinha {
  return { onde: l.onde, conta: l.avulsa ? l.avulsa.conta : l.conta };
}

// ---------- a linha da tabela: o extrato não distingue espécie ----------

/**
 * A linha da tabela: ou uma linha do PLANO, ou um registro de EXECUÇÃO vestido de
 * linha, para atravessar filtro, ordem e render sem duplicar nada. Só a execução
 * carrega o campo `avulsa`.
 *
 * O `dono` foi TIRADO DAQUI (spec 31/07): a tabela não lê mais o campo, então ele não
 * entra no vocabulário dela. O registro por trás continua com o dono gravado, e
 * `planoDe` devolve a `Linha` inteira, com ele junto: quem precisar do campo lê do
 * estado, nunca desta projeção.
 */
export type LinhaTabela = Omit<Linha, "dono"> & { avulsa?: Avulsa };

type LancamentoTabela = LinhaTabela & { tipoRegistro: "lancamento" };
type TransferenciaTabela = {
  tipoRegistro: "transferencia";
  id: string;
  descricao: string;
  onde: string;
  origem: string;
  destino: string;
  transferencia: TransferenciaInterna;
};
type RegistroTabela = LancamentoTabela | TransferenciaTabela;
const ehLancamento = (registro: RegistroTabela): registro is LancamentoTabela => registro.tipoRegistro === "lancamento";
const chaveDoRegistro = (registro: RegistroTabela) => `${registro.tipoRegistro}:${registro.id}`;

/** Transferência participa da apresentação, sem adquirir tipo, categoria ou valores de uma Linha financeira. */
function compararRegistros(
  ordem: OrdemLancamentos, mes: number, chaveDeData: (l: LinhaTabela, coluna: ColunaDeData) => number | undefined,
): (a: RegistroTabela, b: RegistroTabela) => number {
  const compararLinhas = compararLancamentos(ordem, mes, chaveDeData);
  const sinal = ordem.direcao === "desc" ? -1 : 1;
  const valor = (r: RegistroTabela) => ehLancamento(r) ? r.valores[mes] ?? 0 : r.transferencia.valor;
  const data = (r: RegistroTabela) => ehLancamento(r)
    ? chaveDeData(r, ordem.coluna as ColunaDeData)
    : ordem.coluna === "data" ? Number(r.transferencia.data.replace(/-/g, "")) : undefined;
  return (a, b) => {
    const desempate = a.descricao.localeCompare(b.descricao, "pt-BR") || chaveDoRegistro(a).localeCompare(chaveDoRegistro(b));
    if (ehLancamento(a) && ehLancamento(b)) return compararLinhas(a, b) || a.id.localeCompare(b.id);
    if (ordem.coluna === "descricao") return sinal * a.descricao.localeCompare(b.descricao, "pt-BR") || chaveDoRegistro(a).localeCompare(chaveDoRegistro(b));
    if (ordem.coluna === "valor") {
      if (ordem.direcao === "desc") {
        const entradaA = ehLancamento(a) && a.tipo === "Entrada";
        const entradaB = ehLancamento(b) && b.tipo === "Entrada";
        if (entradaA !== entradaB) return entradaA ? -1 : 1;
      }
      return sinal * (valor(a) - valor(b)) || desempate;
    }
    if (ordem.coluna === "data" || ordem.coluna === "vence") {
      const da = data(a), db = data(b);
      if (da === undefined || db === undefined) return da === db ? desempate : da === undefined ? 1 : -1;
      return sinal * (da - db) || desempate;
    }
    const texto = (r: RegistroTabela) => ordem.coluna === "onde" ? r.onde : ehLancamento(r) ? r.categoria : "Não se aplica";
    return sinal * texto(a).localeCompare(texto(b), "pt-BR") || desempate;
  };
}

/** A linha de PLANO por trás da linha da tabela; na execução devolve null. */
function planoDe(l: LinhaTabela): Linha | null {
  if (l.avulsa) return null;
  // O discriminador pertence à apresentação; editar ou desfazer nunca o grava no plano.
  const { tipoRegistro: _tipoRegistro, ...linha } = l as LancamentoTabela;
  return linha;
}

/**
 * O lançamento de execução vestido de linha da tabela. "Onde" é o cartão/conta dele;
 * a categoria é a dele quando existe e, sem ela, o nome do budget (registro antigo);
 * o dia é o da compra REAL, para a ordem por data ler junto com o plano, na ordem do
 * extrato. O valor mora no mês-alvo, que é onde o dinheiro bate.
 */
export function linhaDaAvulsa(a: Avulsa, mi: number, nomeBudget?: string): LinhaTabela {
  return {
    id: a.id,
    tipo: "Saida",
    categoria: a.categoria ?? nomeBudget ?? "",
    descricao: a.descricao?.trim() || "Gasto do dia a dia",
    onde: a.onde,
    // a conta sobe junto desde 12/08: sem ela o filtro por conta corrente enxergaria o
    // plano e seria cego para o que já aconteceu, escondendo gasto do mês do próprio total
    conta: a.conta,
    dia: diaDaData(a.data),
    budget: a.budgetId,
    valores: { [mi]: a.valor },
    avulsa: a,
  };
}

// ---------- ordenação da tabela-mãe: clique no cabeçalho, padrão clássico ----------

/**
 * Desde a onda de 29/07 o CABEÇALHO é o mecanismo de ordenação (o Segmented
 * Data|Valor|A a Z do balcão saiu): clicar num título escolhe a coluna, clicar de
 * novo inverte a direção. "Data" crescente segue sendo o default: conferindo
 * fatura contra lançamentos cartão a cartão, a tabela lê na MESMA ordem do
 * extrato do banco, do dia 1 ao 31.
 */
export const COLUNAS_ORDENAVEIS = [
  "data", "vence", "descricao", "categoria", "onde", "valor",
] as const;
export type ColunaOrdem = (typeof COLUNAS_ORDENAVEIS)[number];
/** as duas colunas de calendário do extrato: a ocorrência e o vencimento */
export type ColunaDeData = "data" | "vence";
/* a direção e o par {coluna, direcao} são do cabeçalho compartilhado: reexportados aqui
   porque a chave persistida e a suíte desta tela falam nesses nomes desde 29/07 */
export type { DirecaoOrdem };
export type OrdemLancamentos = Ordem<ColunaOrdem>;

const CHAVE_ORDEM_LANC = "outliers-ordem-lancamentos";
const CHAVE_POR_PAGINA_LANC = "outliers-lanc-por-pagina";
const ORDEM_PADRAO: OrdemLancamentos = { coluna: "data", direcao: "asc" };

/** primeira direção de cada coluna: texto e data nascem em asc; valor nasce no modo clássico desc */
const DIRECAO_INICIAL: Record<ColunaOrdem, DirecaoOrdem> = {
  data: "asc", vence: "asc", descricao: "asc", categoria: "asc",
  onde: "asc", valor: "desc",
};

/**
 * Migração retrocompatível da chave persistida: os valores planos "data" |
 * "valor" | "az" do Segmented aposentado viram {coluna, direcao} preservando o
 * que cada um significava (data asc, valor desc no agrupamento clássico,
 * descrição A a Z). JSON novo passa validado; qualquer outra coisa cai no padrão
 * sem quebrar.
 *
 * É essa validação que aposenta sozinha a ordem por DONO: quem deixou a tabela ordenada
 * por dono antes de 31/07 tem a chave gravada no navegador, e ela simplesmente não está
 * mais em COLUNAS_ORDENAVEIS, então cai no padrão em vez de quebrar a tela.
 */
export function migrarOrdemLanc(bruto: string | null): OrdemLancamentos {
  if (bruto === "data") return { coluna: "data", direcao: "asc" };
  if (bruto === "valor") return { coluna: "valor", direcao: "desc" };
  if (bruto === "az") return { coluna: "descricao", direcao: "asc" };
  if (bruto) {
    try {
      const o = JSON.parse(bruto) as Partial<OrdemLancamentos>;
      if (o && COLUNAS_ORDENAVEIS.includes(o.coluna as ColunaOrdem)
        && (o.direcao === "asc" || o.direcao === "desc")) {
        return { coluna: o.coluna as ColunaOrdem, direcao: o.direcao };
      }
    } catch { /* chave corrompida: padrão */ }
  }
  return ORDEM_PADRAO;
}

function leuOrdemLanc(): OrdemLancamentos {
  try {
    return migrarOrdemLanc(localStorage.getItem(CHAVE_ORDEM_LANC));
  } catch {
    return ORDEM_PADRAO;
  }
}

/**
 * O comparador de cada coluna, puro para a suíte apertar sozinho. Nas DUAS colunas de
 * calendário (DATA, a ocorrência, e VENCE, o vencimento) a chave vem resolvida da
 * tela como ano*10000 + mes*100 + dia: uma compra de 26/07 vem antes da de 02/08
 * mesmo as duas morando na fatura de setembro, e a compra de 12/11/2025 vem antes de
 * tudo que é de 2026; linha sem chave (sem data nem dia, próprio ou herdado) vai para
 * o FIM nas duas direções. Valor desc preserva o agrupamento clássico (entradas
 * primeiro, maiores em cima) e valor asc é só o número; as colunas de texto ordenam
 * em pt-BR. Todo empate desempata pela descrição, para a lista não dançar entre
 * renders.
 */
export function compararLancamentos(
  ordem: OrdemLancamentos, mesSel: number,
  diaDe: (l: LinhaTabela, coluna: ColunaDeData) => number | undefined,
): (a: LinhaTabela, b: LinhaTabela) => number {
  const { coluna, direcao } = ordem;
  const sinal = direcao === "desc" ? -1 : 1;
  const az = (a: LinhaTabela, b: LinhaTabela) => a.descricao.localeCompare(b.descricao, "pt-BR");
  if (coluna === "descricao") return (a, b) => sinal * az(a, b);
  if (coluna === "valor") {
    if (direcao === "desc") {
      return (a, b) => {
        if (a.tipo !== b.tipo) return a.tipo === "Entrada" ? -1 : 1;
        return ((b.valores[mesSel] ?? 0) - (a.valores[mesSel] ?? 0)) || az(a, b);
      };
    }
    return (a, b) => ((a.valores[mesSel] ?? 0) - (b.valores[mesSel] ?? 0)) || az(a, b);
  }
  if (coluna !== "data" && coluna !== "vence") {
    return (a, b) => sinal * a[coluna].localeCompare(b[coluna], "pt-BR") || az(a, b);
  }
  return (a, b) => {
    const da = diaDe(a, coluna);
    const db = diaDe(b, coluna);
    if (da === undefined || db === undefined) {
      if (da === db) return az(a, b);
      return da === undefined ? 1 : -1;
    }
    return sinal * (da - db) || az(a, b);
  };
}

/* `dataCurtaComAno` mudou de casa em 14/08: foi para `lib/ciclo.ts`, junto do
   `DataPostagem` que ela formata, quando a janela de conferir fatura ganhou a mesma
   coluna. Duas telas na mesma tarefa, um formatador só. */

/* A GRAMÁTICA DA NATUREZA MUDOU DE CASA em 14/08, para `lib/naturezaUI.ts`, e a legenda
   para `LegendaNatureza.tsx`. A janela de conferir fatura ganhou a mesma leitura ("preciso
   diferenciar em conferir IGUAL na tabela de baixo"), e duas telas que pintam a mesma
   linha na mesma tarefa não podem ter duas paletas. */

/* O `ChipOnde` mudou de casa em 12/08 (`components/outliers/ChipOnde.tsx`): a janela de
   conferir fatura tem a MESMA coluna, e ela tinha ficado com um desenho próprio, pintando
   o nome do cartão com a cor da marca. Uma coluna, um chip. */

/* O `ThOrdenavel` mudou de casa em 13/08 (`components/outliers/ThOrdenavel.tsx`): a janela
   de conferir fatura passou a ordenar pelo mesmo gesto, e duas cópias do cabeçalho
   divergiriam no primeiro ajuste feito de um lado só. Uma tabela, um cabeçalho. */

// ---------- revisão por conta corrente: de qual conta o dinheiro sai ----------

/** true enquanto a linha não aponta para uma conta corrente que existe no cadastro. */
function semConta(l: Linha, ids: Set<string>): boolean {
  return !l.conta || !ids.has(l.conta);
}

/**
 * AS LINHAS QUE DECLARAM CONTA, e são só as de CONTA CORRENTE (spec 01/08, item 3).
 *
 * Linha em cartão fica de fora porque ela já tem resposta: herda a conta do cartão que
 * paga a fatura, e poucas escolhas resolvem a maioria das linhas do plano. Perguntar de
 * novo aqui seria pedir a mesma coisa duas vezes, com o risco de as duas discordarem.
 *
 * `todas` vem com as SEM CONTA na frente, e a ordem é a mensagem: sobe o que falta, e o
 * que já foi declarado continua à vista para ele conferir que a conta é mesmo a que ele
 * quis.
 */
export function linhasDaContaCorrente(linhas: Linha[], contas: Conta[]): {
  todas: Linha[];
  faltam: Linha[];
} {
  const ids = new Set(contas.map(c => c.id));
  const dela = linhas.filter(l => l.onde === CONTA_CORRENTE);
  const faltam = dela.filter(l => semConta(l, ids));
  return { todas: [...faltam, ...dela.filter(l => !semConta(l, ids))], faltam };
}

/**
 * O PAINEL DA REVISÃO POR CONTA, a única gaveta de revisão em lote que sobrou nesta
 * tela: lista o que falta, ele marca, aplica. Três regras o desenham:
 *
 * 1. NADA VEM MARCADO E NADA VEM SUGERIDO, nem o óbvio. Um salário com o nome dele vai
 *    para a conta dele porque ELE marcou, nunca porque o app leu o nome: adivinhar pelo
 *    texto foi exatamente o que quase estourou o budget dele na despersonalização, e a spec
 *    proíbe com todas as letras.
 * 2. ISTO NÃO É O DONO, QUE JÁ SAIU DAQUI. "De quem é este gasto" era opinião, ele
 *    nunca usou a ferramenta que perguntava isso e ela foi embora; "de qual conta o
 *    dinheiro sai" é fato, tem uma resposta certa e o extrato confirma. São perguntas
 *    diferentes, e só esta tem como estar errada.
 * 3. NENHUM NÚMERO MUDA. Marcar a conta não move valor, sobra, fatura nem budget: muda
 *    só em qual dos grupos do saldo aquele dinheiro aparece.
 */
function RevisaoPorConta({ linhas, contas, aoAplicar, aoFechar }: {
  linhas: Linha[];
  /** as contas correntes cadastradas: sem elas o painel nem existe */
  contas: Conta[];
  aoAplicar: (contaId: string, ids: Set<string>) => void;
  aoFechar: () => void;
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [conta, setConta] = useState("");

  const { todas, faltam } = linhasDaContaCorrente(linhas, contas);
  const nomeDaConta = new Map(contas.map(c => [c.id, c.nome]));
  const podeAplicar = conta !== "" && marcadas.size > 0;

  const alternar = (id: string, marcar: boolean) => {
    setMarcadas(prev => {
      const nova = new Set(prev);
      if (marcar) nova.add(id); else nova.delete(id);
      return nova;
    });
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <GavetaDaCasa tamanho="largo" marca="revisão">
        <SheetHeader>
          <SheetTitle>Dizer de qual conta sai cada linha</SheetTitle>
          <SheetDescription>
            {todas.length} {todas.length === 1 ? "linha bate" : "linhas batem"} direto na conta
            corrente, e {faltam.length} {faltam.length === 1 ? "ainda não diz" : "ainda não dizem"}
            {" "}de qual delas. Marque as que saem da mesma conta e aponte a conta: o app não
            adivinha nem a mais óbvia, porque aqui existe resposta certa e o extrato confirma.
            Nenhum valor muda com isso.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 grid gap-2">
          <span className="txt-corpo font-medium">Conta a aplicar</span>
          <div role="radiogroup" aria-label="conta corrente a aplicar" className="flex flex-wrap gap-1.5">
            {contas.map(c => (
              <button
                key={c.id} type="button" role="radio" aria-checked={c.id === conta}
                onClick={() => setConta(c.id)}
                className={cn(
                  "rounded-full px-2.5 py-1 txt-corpo transition-colors surface-2 hover:opacity-80",
                  c.id === conta ? "text-foreground ring-1 ring-primary" : "text-muted-foreground",
                )}>
                {c.nome}
              </button>
            ))}
          </div>
        </div>

        {faltam.length > 0 && (
          <div className="mt-3">
            <Button
              type="button" size="sm" variant="outline"
              onClick={() => setMarcadas(new Set(faltam.map(l => l.id)))}>
              Marcar as {faltam.length} sem conta
            </Button>
          </div>
        )}

        <ul className="scrollbar-thin mt-3 min-h-0 flex-1 divide-y divide-border overflow-y-auto pr-1">
          {todas.map(l => {
            const declarada = l.conta ? nomeDaConta.get(l.conta) : undefined;
            return (
              <li key={l.id} className="flex items-start gap-2.5 py-2">
                <Checkbox
                  className="mt-0.5"
                  aria-label={`Marcar ${l.descricao} para receber a conta`}
                  checked={marcadas.has(l.id)}
                  onCheckedChange={(m) => alternar(l.id, m === true)}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate txt-corpo">{l.descricao}</div>
                  <div className="flex flex-wrap items-center gap-1.5 txt-secundario text-muted-foreground">
                    <span className="truncate">{l.categoria} · {l.tipo === "Entrada" ? "entrada" : "saída"}</span>
                    {declarada
                      ? <span className="rounded-full px-1.5 surface-2">{declarada}</span>
                      : (
                        <span className="rounded-full px-1.5 font-medium"
                          style={{ background: "hsl(var(--warning) / .14)", color: "hsl(var(--warning))" }}>
                          sem conta
                        </span>
                      )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <span className="txt-corpo text-muted-foreground">
            <b className="nums text-foreground">{marcadas.size}</b>
            {marcadas.size === 1 ? " linha marcada" : " linhas marcadas"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={aoFechar}>Fechar</Button>
            <Button
              type="button" size="sm" disabled={!podeAplicar}
              onClick={() => aoAplicar(conta, marcadas)}>
              Aplicar conta
            </Button>
          </div>
        </div>
      </GavetaDaCasa>
    </Sheet>
  );
}

// ---------- a lixeira com escopo: as três saídas e o que cada uma custa ----------

/** As três saídas do diálogo, na ordem em que ele as oferece; `adiante` é o padrão. */
const ESCOPOS: { escopo: EscopoExclusao; rotulo: (mes: string) => string }[] = [
  { escopo: "mes", rotulo: (mes) => `Só em ${mes}` },
  { escopo: "adiante", rotulo: (mes) => `De ${mes} em diante` },
  { escopo: "tudo", rotulo: () => "Em todos os meses" },
];

/**
 * O impacto de um escopo escrito em números, o que o dono lê ANTES de confirmar:
 * quantos meses vão zerar e quanto dinheiro some junto, somado do plano dele na
 * hora. Quando o escopo não alcança mês nenhum com valor, ela diz isso em vez de
 * inventar um número redondo.
 */
export function textoDoImpacto(p: PreviaExclusao): string {
  if (p.meses === 0) return "não há valor para zerar por aqui";
  const meses = `${p.meses} ${p.meses === 1 ? "mês" : "meses"}`;
  return `vai zerar ${meses}, ${fmtBRLcent(p.total)} no total`
    + (p.saiDoPlano ? "; a linha sai do plano" : "");
}

/** O aviso depois do fato, no mesmo vocabulário do diálogo: o que foi e quanto foi. */
export function avisoDaExclusao(escopo: EscopoExclusao, mes: string, p: PreviaExclusao) {
  const meses = `${p.meses} ${p.meses === 1 ? "mês" : "meses"}`;
  return {
    onde: escopo === "tudo"
      ? "excluída de todos os meses"
      : escopo === "mes" ? `zerada em ${mes}` : `zerada de ${mes} em diante`,
    detalhe: `${meses}, ${fmtBRLcent(p.total)}`
      + (p.saiDoPlano && escopo !== "tudo" ? "; a linha saiu do plano" : ""),
  };
}

/**
 * Uma saída do diálogo: rádio de verdade (teclado e leitor de tela de graça, o nome
 * acessível já vem com o impacto junto) vestido de cartão selecionável.
 */
function OpcaoEscopo({ marcada, rotulo, impacto, aoEscolher }: {
  marcada: boolean;
  rotulo: string;
  impacto: string;
  aoEscolher: () => void;
}) {
  return (
    <label className={cn(
      "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors",
      marcada ? "border-primary bg-primary/[0.07]" : "border-border hover:bg-card-elevated",
    )}>
      <input
        type="radio" name="escopo-da-exclusao" className="sr-only"
        checked={marcada} onChange={aoEscolher}
      />
      <span aria-hidden className={cn(
        "mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 transition-colors",
        marcada
          ? "border-primary bg-primary shadow-[inset_0_0_0_2.5px_hsl(var(--card))]"
          : "border-[hsl(var(--muted-foreground)/0.45)]",
      )} />
      <span className="min-w-0">
        <span className="block txt-corpo font-medium text-foreground">{rotulo}</span>
        <span className="nums block txt-corpo text-muted-foreground">{impacto}</span>
      </span>
    </label>
  );
}

interface MemoriaLancamentos {
  mi: number;
  cats: string[];
  ondesSel: string[];
  busca: string;
  ordem: OrdemLancamentos;
  pagina: number;
  porPagina: PorPagina;
  recorte: RecorteLancamentos | null;
}

const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** o cabeçalho de dia do extrato do celular: "Qua, 3 dez", com o ano só quando é outro */
function rotuloDoDia(d: DataPostagem | undefined, anoDaRegua: number): string {
  if (!d) return "Sem data";
  const semana = SEMANA[new Date(d.ano, d.mes - 1, d.dia).getDay()];
  return `${semana}, ${d.dia} ${MES_CURTO[d.mes - 1]}${d.ano !== anoDaRegua ? ` de ${d.ano}` : ""}`;
}

/** as ordens que o celular oferece, sem cabeçalho de tabela para clicar */
const ORDENS_DO_CELULAR: { coluna: ColunaOrdem; rotulo: string }[] = [
  { coluna: "data", rotulo: "Por data" },
  { coluna: "vence", rotulo: "Por vencimento" },
  { coluna: "valor", rotulo: "Maior valor" },
  { coluna: "descricao", rotulo: "De A a Z" },
];

export default function LancamentosPage() {
  const location = useLocation();
  // Uma nova entrada na mesma rota é outra investigação; POP reencontra sua memória.
  return <ConteudoLancamentos key={location.key} />;
}

function ConteudoLancamentos() {
  const {
    estado, mesSel: mesGlobal, setMesSel, setValor, upsertLinha, removerLinha, classificarLinhas,
    addAvulsa, editarAvulsa, removerAvulsa, salvarLancamento, removerTransferencia,
  } = useOutliers();
  const location = useLocation();
  const navigate = useNavigate();
  const memoria = useMemoriaNavegacao();
  // no celular a tabela vira extrato (Fase 1b); filtros, editor e exclusão são os mesmos
  const celular = useIsMobile();
  const [inicial] = useState(() => {
    const salva = memoria.ler<MemoriaLancamentos>("lancamentos");
    const recorte = salva ? salva.recorte : lerRecorte(location.state?.recorte, estado);
    return { salva, recorte, mi: salva?.mi ?? recorte?.mi ?? mesGlobal };
  });
  const [recorte, setRecorte] = useState(inicial.recorte);
  const [mesSincronizado, setMesSincronizado] = useState(false);
  const sincronizarMes = useRef(setMesSel);
  sincronizarMes.current = setMesSel;
  // A primeira tabela já usa o mês da investigação, antes de sincronizar a régua.
  const mesSel = mesSincronizado ? mesGlobal : inicial.mi;
  useLayoutEffect(() => {
    sincronizarMes.current(inicial.mi);
    setMesSincronizado(true);
  }, [inicial.mi]);

  /**
   * FILTRO DE CATEGORIA VIROU MÚLTIPLO (pedido dele, 11/08). Lista vazia é "todas", e
   * não "nenhuma": é a leitura que o filtro já tinha com o sentinela `TODOS`, e a única
   * que não obriga a marcar 104 caixas para voltar ao estado normal da tela.
   */
  const [cats, setCats] = useState<string[]>(inicial.salva?.cats ?? recorte?.categorias ?? []);
  /**
   * O FILTRO DE ONDE BATEU TAMBÉM VIROU MÚLTIPLO (pedido dele, 12/08). Mesma leitura da
   * categoria: lista vazia é "todos". A pergunta que ele não conseguia fazer era "quanto
   * saiu nos DOIS cartões dela neste mês", e o rodapé já soma o recorte.
   */
  const [ondesSel, setOndesSel] = useState<string[]>(inicial.salva?.ondesSel ?? recorte?.ondes ?? []);
  const [busca, setBusca] = useState(inicial.salva?.busca ?? "");
  const buscaRef = useRef<HTMLInputElement>(null);
  const [ordem, setOrdem] = useState<OrdemLancamentos>(inicial.salva?.ordem ?? leuOrdemLanc);
  const [pagina, setPagina] = useState(inicial.salva?.pagina ?? 1);
  const [porPagina, setPorPagina] = useState<PorPagina>(() => {
    if (inicial.salva) return inicial.salva.porPagina;
    try { return leuPorPaginaLanc(localStorage.getItem(CHAVE_POR_PAGINA_LANC)); }
    catch { return POR_PAGINA_PADRAO; }
  });

  useEffect(() => {
    try { localStorage.setItem(CHAVE_POR_PAGINA_LANC, String(porPagina)); } catch { /* modo anônimo */ }
  }, [porPagina]);

  const filtrosAnteriores = useRef({ cats, ondesSel, busca, mesSel, ordem, recorte });
  useEffect(() => {
    const anterior = filtrosAnteriores.current;
    filtrosAnteriores.current = { cats, ondesSel, busca, mesSel, ordem, recorte };
    // A montagem (inclusive a repetição do StrictMode) preserva a página restaurada.
    if (anterior.cats !== cats || anterior.ondesSel !== ondesSel || anterior.busca !== busca
      || anterior.mesSel !== mesSel || anterior.ordem !== ordem || anterior.recorte !== recorte) setPagina(1);
  }, [cats, ondesSel, busca, mesSel, ordem, recorte]);

  useEffect(() => {
    memoria.guardar("lancamentos", { mi: mesSel, cats, ondesSel, busca, ordem, pagina, porPagina, recorte });
  }, [memoria, mesSel, cats, ondesSel, busca, ordem, pagina, porPagina, recorte]);
  const refRolagem = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const posicao = memoria.ler<{ top: number; left: number }>("rolagem-lancamentos");
    if (posicao && refRolagem.current) {
      refRolagem.current.scrollTop = posicao.top;
      refRolagem.current.scrollLeft = posicao.left;
    }
  }, [memoria]);

  useEffect(() => {
    try { localStorage.setItem(CHAVE_ORDEM_LANC, JSON.stringify(ordem)); } catch { /* modo anônimo: só não persiste */ }
  }, [ordem]);

  /** clique no cabeçalho: coluna nova entra na direção natural dela; a mesma coluna inverte */
  const ordenarPor = useCallback((coluna: ColunaOrdem) => {
    setOrdem(o => proximaOrdem(o, coluna, DIRECAO_INICIAL));
  }, []);

  /**
   * O card ocupa a altura útil da janela; o rodapé (totais + paginação) fica colado
   * embaixo e só o miolo da tabela rola.
   */
  const refCard = useRef<HTMLDivElement>(null);
  const [maxAltura, setMaxAltura] = useState<number | null>(null);
  useEffect(() => {
    const medir = () => {
      const el = refCard.current;
      if (!el) return;
      const topo = el.getBoundingClientRect().top + window.scrollY;
      const shell = el.closest("main")?.parentElement;
      const lido = shell ? Number.parseFloat(getComputedStyle(shell).paddingBottom) : NaN;
      const pb = Number.isFinite(lido) ? lido : 112;
      const alvo = Math.max(Math.round(window.innerHeight - pb - topo), 320);
      if (Number.isFinite(alvo)) setMaxAltura(alvo);
    };
    medir();
    window.addEventListener("resize", medir);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    ro?.observe(document.body);
    return () => {
      window.removeEventListener("resize", medir);
      ro?.disconnect();
    };
  }, []);

  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<number | null>(null);
  /** correção inline parada entre o primeiro salvar e a confirmação da fatura paga */
  const [confirmacaoDeValor, setConfirmacaoDeValor] = useState<{
    id: string;
    valor: number;
    alteracoes: FaturaPagaAfetada[];
  } | null>(null);
  /**
   * O EDITOR ÚNICO: `alvo` ausente é criação; `seq` força um rascunho limpo a cada
   * abertura. Ele é o mesmo formulário do "+", só que já expandido.
   */
  const [editor, setEditor] = useState<{
    alvo?: LancamentoEmEdicao;
    transferencia?: TransferenciaInterna;
    tipoRegistro: TipoRegistro;
    visitados: TipoRegistro[];
    seq: number;
  } | null>(null);
  /** cor do feixe vivo na gaveta: acompanha entrada/saída do formulário */
  const [tipoEditor, setTipoEditor] = useState<TipoLinha>("Saida");
  /** a linha na mira da lixeira e até onde a exclusão vai (padrão: deste mês em diante) */
  const [aRemover, setARemover] = useState<Linha | null>(null);
  const [transferenciaARemover, setTransferenciaARemover] = useState<TransferenciaTabela | null>(null);
  const [erroExclusaoTransferencia, setErroExclusaoTransferencia] = useState<string>();
  const [escopo, setEscopo] = useState<EscopoExclusao>("adiante");
  /** ids marcados para a revisão em massa das naturezas sugeridas */
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  /** o painel da revisão por conta corrente está aberto */
  const [contasAberto, setContasAberto] = useState(false);

  /**
   * O ESCOPO DA CONFERÊNCIA SEGUE O FILTRO, que agora carrega mais de um lugar. A chave é
   * a seleção em ordem ALFABÉTICA, e não a ordem do clique: marcar Nubank e depois Inter
   * tem que cair no mesmo quadro de quem marcou Inter e depois Nubank, senão a ordem do
   * clique viraria dois quadros diferentes e as marcas sumiriam sem explicação.
   *
   * Com um lugar só, a chave é o nome dele byte a byte, como sempre foi: quem estava
   * conferindo o Nubank quando esta versão subiu não perde marca nenhuma. Vazio é o
   * sentinela de antes, pela mesma razão.
   */
  const escopoDaConferencia = useMemo(
    () => (ondesSel.length === 0 ? TODOS : [...ondesSel].sort().join("+")),
    [ondesSel],
  );

  /**
   * O marca-página da conferência de fatura (spec 02/08). É LENTE, não dado: vive em
   * `sessionStorage`, por cartão e por mês, e não encosta em `EstadoOutliers`.
   */
  const conferencia: Conferencia = useConferencia(escopoDaConferencia, mesSel);
  /**
   * As duas revisões querem a mesma primeira coluna, e duas colunas de checkbox lado a
   * lado seriam o "grotesco" que ele vetou (spec §6). Ligar a conferência SUSPENDE a
   * revisão em massa e zera as marcas dela, para não deixar lote pendurado fora da vista.
   */
  /**
   * A CONFERÊNCIA VIVE INTEIRA DENTRO DA JANELA (12/08), e isto REVERTE a decisão de
   * 11/08, que dava estado próprio ao modal para o X fechar sem desligar o modo. Ele foi
   * direto: "quando fecho o modal no X, na tabela da página ainda fica «sair da
   * conferência», «mostrar conferidas», isso não deve existir".
   *
   * Sem presença na tela de trás, o modo e a janela viraram a MESMA coisa: não há por que
   * manter ligado um modo cuja única interface está fechada, e um botão de sair sobrando
   * na tabela é a promessa de um estado que o dono não consegue mais ver.
   *
   * As marcas não morrem no fechamento: o quadro segue no `sessionStorage`, por escopo e
   * por mês. Fechar sem querer no meio de 86 linhas não pode custar a caçada.
   */
  /**
   * O envelope que zerava a revisão em massa ao ligar o modo morreu junto com a coluna de
   * conferência da tabela: sem duas colunas de checkbox possíveis, não há mais o conflito
   * que a spec §6 mandava resolver, e apagar a seleção de lote de quem só quis abrir uma
   * janela seria destruir trabalho por precaução vazia.
   */

  const categorias = useMemo(() => categoriasDoEstado(estado), [estado]);
  // os grupos que o dono montou (ou os de fábrica), e não a adivinhação por regex
  const gruposDeCategoria = useMemo(() => categoriasAgrupadasDoEstado(estado), [estado]);
  /** as contas correntes cadastradas: sem cadastro não há de onde escolher, e a ferramenta some */
  const correntes = useMemo(() => contasCorrentes(estado), [estado]);
  const semContaNoPlano = useMemo(
    () => linhasDaContaCorrente(estado.linhas, correntes).faltam.length,
    [estado, correntes],
  );
  const nomeDoBudget = useMemo(() => {
    const m = new Map<string, Budget>();
    for (const b of estado.budgets) m.set(b.id, b);
    return m;
  }, [estado]);

  /**
   * DIA HERDADO DO CARTÃO (pedido do dono, 28/07): linha de cartão não tem dia
   * próprio, o dia dela é o VENCIMENTO da fatura. Mostrar "s/d" numa compra de
   * cartão escondia um dado que o app já sabe, então a coluna passa a exibir o
   * vencimento do cartão em tom discreto, com o title explicando a herança. O editor
   * segue sem campo de dia para essas linhas: o dado é do cartão, não da linha.
   */
  const vencimentoDoCartao = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of estado.cartoes) if (c.vence) m.set(c.nome, c.vence);
    return m;
  }, [estado]);

  /** a cor de marca de cada cartão tinge o chip da coluna Onde */
  const corDoCartao = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of estado.cartoes) if (c.cor) m.set(c.nome, c.cor);
    return m;
  }, [estado]);


  const doMes = useMemo(
    () => estado.linhas.filter(l => (l.valores[mesSel] ?? 0) !== 0),
    [estado, mesSel],
  );

  /**
   * As avulsas cujo MÊS-ALVO é o mês da régua: na conta corrente é o mês da própria
   * data, no cartão é o mês da fatura que paga a compra. É exatamente o recorte que
   * `faturaPrevista` soma, então a lente e a fatura contam a mesma história.
   */
  const avulsasDoMes = useMemo(
    () => avulsasDo(estado).filter(a => mesAlvoDaAvulsa(estado, a) === mesSel),
    [estado, mesSel],
  );
  const linhasDeAvulsa = useMemo(
    () => avulsasDoMes.map(a => linhaDaAvulsa(a, mesSel,
      a.budgetId ? nomeDoBudget.get(a.budgetId)?.nome : undefined)),
    [avulsasDoMes, mesSel, nomeDoBudget],
  );

  /**
   * A coluna DATA, a OCORRÊNCIA de cada linha do mês. A data da compra digitada manda
   * (spec 30/07) e vem inteira, com o ano, de `dataDaCompraNaLinha`; sem ela, tudo
   * como sempre: linha com dia em cartão com fechamento resolve pela janela da fatura
   * (na fatura de setembro do Nubank, o dia 26 vira 26/07), conta corrente fica no mês
   * da coluna e linha de cartão sem dia herda o VENCIMENTO no mês da coluna.
   */
  const dataResolvida = useMemo(() => {
    const m = new Map<string, DataPostagem>();
    for (const l of doMes) {
      const d = dataDaCompraNaLinha(estado, l, mesSel);
      if (d) {
        m.set(l.id, d);
        continue;
      }
      const herdado = l.onde === CONTA_CORRENTE ? undefined : vencimentoDoCartao.get(l.onde);
      if (herdado !== undefined) m.set(l.id, { dia: herdado, ...anoMes(estado, mesSel) });
    }
    // a avulsa não herda nem resolve nada: a data dela é a data REAL da compra
    for (const a of avulsasDoMes) {
      m.set(a.id, {
        dia: Number(a.data.slice(8, 10)),
        mes: Number(a.data.slice(5, 7)),
        ano: Number(a.data.slice(0, 4)),
      });
    }
    return m;
  }, [doMes, avulsasDoMes, estado, mesSel, vencimentoDoCartao]);

  /**
   * A coluna VENCE, o VENCIMENTO: quando o dinheiro sai, sempre dentro do mês da
   * régua. No cartão é o dia prefixado no cadastro dele (nunca se digita por linha);
   * na conta corrente é o dia da própria linha; no gasto do dia a dia, o vencimento do
   * cartão que pagou ou o dia da compra quando saiu direto da conta. Dia que o mês não
   * tem encurta (vencimento 31 em fevereiro imprime 28), para a tela não inventar data.
   */
  const vencimentoResolvido = useMemo(() => {
    const m = new Map<string, DataPostagem>();
    const doMesDaRegua = anoMes(estado, mesSel);
    const ultimo = diasNoMes(estado, mesSel);
    const guardar = (id: string, dia: number | undefined) => {
      if (dia !== undefined) m.set(id, { dia: Math.min(dia, ultimo), ...doMesDaRegua });
    };
    for (const l of doMes) {
      guardar(l.id, l.onde === CONTA_CORRENTE ? l.dia : vencimentoDoCartao.get(l.onde));
    }
    for (const a of avulsasDoMes) {
      guardar(a.id, a.onde === CONTA_CORRENTE ? diaDaData(a.data) : vencimentoDoCartao.get(a.onde));
    }
    return m;
  }, [doMes, avulsasDoMes, estado, mesSel, vencimentoDoCartao]);

  /** chave das duas ordens de calendário: cruza meses e anos de verdade */
  const chaveDeData = useMemo(
    () => (l: LinhaTabela, coluna: ColunaDeData) => {
      const d = (coluna === "data" ? dataResolvida : vencimentoResolvido).get(l.id);
      return d ? d.ano * 10000 + d.mes * 100 + d.dia : undefined;
    },
    [dataResolvida, vencimentoResolvido],
  );

  /** o ano da régua: a coluna DATA só imprime o ano quando a ocorrência sai dele */
  const anoDaRegua = anoMes(estado, mesSel).ano;

  /**
   * HOVER com as duas histórias (pedido do dono, 29/07): na linha PARCELADA o
   * title da célula Data conta, além da data de postagem, QUANDO a compra
   * original aconteceu ("compra original ~nov/25"), deduzida por
   * inicioDoParcelamento, que aguenta começo antes do horizonte. Linha sem
   * parcelamento declarado mantém o title de sempre.
   */
  const origemDaCompra = useCallback((l: Linha): string => {
    if (naturezaDaLinha(l) !== "parcelado") return "";
    const ini = inicioDoParcelamento(l);
    return ini === null ? "" : ` · compra original ~${mesLabel(estado, ini)}`;
  }, [estado]);

  /**
   * A ORIGEM do chip de parcela ("desde nov/25"), e só quando o dono DIGITOU a data:
   * o mês da compra que ele informou, nunca uma dedução da tela. Linha sem `compra`
   * não ganha origem nenhuma no chip.
   */
  const desdeQuando = useCallback((l: Linha): string | null => {
    const mi = l.compra === undefined ? null : mesIndexDaData(estado, l.compra);
    return mi === null ? null : mesLabel(estado, mi);
  }, [estado]);

  /**
   * Os filtros da toolbar, um só predicado, para um extrato só: plano e execução
   * passam pelos MESMOS crivos, porque na tela eles são a mesma coisa.
   *
   * O quarto casamento é por VALOR (spec 02/08, §7): quando a fatura escreve
   * "PAG*IFD BR" e ele escreveu "iFood", o valor é a única coisa que os dois lados
   * têm em comum. Termo que não é número devolve `null` e a busca segue como sempre.
   */
  const passaNosFiltros = useCallback((l: LinhaTabela) => {
    if (recorte?.receitas && (l.avulsa || l.tipo !== "Entrada" || l.categoria === catRepasses(estado)
      || familiarDaLinha(estado, l) !== undefined || ehEstornoEmCartao(estado, l))) return false;
    if (recorte?.despesas && !l.avulsa
      && (l.categoria === catRepasses(estado) || (l.tipo !== "Saida" && !ehEstornoEmCartao(estado, l)))) return false;
    if (recorte?.tipo !== undefined && l.tipo !== recorte.tipo) return false;
    if (recorte?.budgetId !== undefined && l.budget !== recorte.budgetId) return false;
    if (recorte?.ids !== undefined && !recorte.ids.includes(l.id)) return false;
    // A composição agrupa vazio e espaços sob "Sem categoria"; a investigação
    // precisa reconhecer a mesma chave, inclusive em históricos sem classificação.
    const categoria = l.categoria.trim() || "Sem categoria";
    if (cats.length > 0 && !cats.some(c => (c.trim() || "Sem categoria") === categoria)) return false;
    if (ondesSel.length > 0) {
      const alvo = contaDaLinhaDaTabela(l);
      if (!ondesSel.some(chave => casaComAChaveDeOnde(alvo, chave))) return false;
    }
    // O PREDICADO DESCEU PARA `src/lib/conferencia.ts` (12/08), inteiro e sem mudar de
    // comportamento, porque a janela de conferência passou a buscar por dentro e as duas
    // telas não podem discordar sobre o que "buscar 63" quer dizer.
    // A busca por descrição alcança também as tags aposentadas: a migração dobrou o
    // rótulo órfão na própria descrição ("Projeto PC *Monitor 21x").
    return casaComABusca(l, busca, mesSel);
  }, [cats, ondesSel, busca, mesSel, recorte, estado]);

  /** TUDO do mês, sempre: a tabela é o extrato e não esconde espécie nenhuma */
  const tudoDoMes = useMemo<LinhaTabela[]>(
    () => [...doMes, ...linhasDeAvulsa], [doMes, linhasDeAvulsa],
  );

  const registrosDoMes = useMemo<RegistroTabela[]>(() => {
    const nomeDaConta = (id: string) => estado.contas?.find(c => c.id === id)?.nome ?? "Conta sem cadastro";
    const transferencias: TransferenciaTabela[] = transferenciasDo(estado)
      // A tabela inclui a agenda. O corte pelo dia de hoje pertence somente ao saldo realizado.
      .filter(t => mesDeCaixa(estado, t.data) === mesSel)
      .map(transferencia => {
        const origem = nomeDaConta(transferencia.contaOrigem), destino = nomeDaConta(transferencia.contaDestino);
        return { tipoRegistro: "transferencia", id: transferencia.id, transferencia,
          descricao: transferencia.descricao?.trim() || "Transferência entre contas",
          origem, destino, onde: `${origem} → ${destino}` };
      });
    return [...tudoDoMes.map(l => ({ ...l, tipoRegistro: "lancamento" as const })), ...transferencias];
  }, [estado, mesSel, tudoDoMes]);

  const filtradas = useMemo(
    () => registrosDoMes.filter(r => {
      if (ehLancamento(r)) return passaNosFiltros(r);
      if (recorte?.receitas || recorte?.despesas || recorte?.tipo !== undefined || recorte?.budgetId !== undefined || recorte?.ids !== undefined) return false;
      if (cats.length > 0) return false;
      if (ondesSel.length > 0 && !ondesSel.some(chave =>
        [r.transferencia.contaOrigem, r.transferencia.contaDestino]
          .some(conta => casaComAChaveDeOnde({ onde: CONTA_CORRENTE, conta }, chave)))) return false;
      return r.onde.toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR"))
        || casaComABusca({ descricao: r.descricao, categoria: "", valores: { [mesSel]: r.transferencia.valor } }, busca, mesSel);
    }).sort(compararRegistros(ordem, mesSel, chaveDeData)),
    [registrosDoMes, passaNosFiltros, cats, ondesSel, busca, mesSel, ordem, chaveDeData, recorte],
  );
  const lancamentosFiltrados = useMemo(() => filtradas.filter(ehLancamento), [filtradas]);

  /**
   * A LISTA DO FILTRO É A MESMA DO FORMULÁRIO, e passou a ser em 12/08 porque ele viu que
   * não era: "não está trazendo todos os bancos/cartões cadastrados". Era
   * `[CONTA_CORRENTE, ...cartões]`, e assim TODA conta corrente dele virava uma opção só,
   * a palavra «Conta Corrente», enquanto o formulário já mostrava as contas uma a uma.
   * Lançar por uma conta e não poder filtrar por ela é a mesma tela falando duas
   * línguas. Quem monta as duas agora é o mesmo `opcoesDeOnde`.
   */
  const opcoesDoFiltro = useMemo<OpcaoDeFiltroOnde[]>(() => {
    const { contas, cartoes, dividindo } = opcoesDeOnde(estado.cartoes, correntes);
    const porId = new Map(correntes.map(c => [c.id, c]));
    const daConta: OpcaoDeFiltroOnde[] = contas.map(op => ({
      chave: op.chave,
      // COM UMA CONTA SÓ O RÓTULO CONTINUA «Conta Corrente», e não o «Conta» curto do
      // formulário: lá o chip é colorido e largo, aqui a frase divide espaço com «Conta e
      // todos os cartões» logo acima, e a palavra solta não diria de que conta se fala.
      rotulo: op.conta === undefined ? CONTA_CORRENTE : op.rotulo,
      grupo: "conta",
      instituicao: op.conta === undefined ? undefined : porId.get(op.conta)?.instituicao,
    }));
    const investimentos = (estado.contas ?? []).filter(c => c.tipo === "investimento" && c.moeda === "BRL" && !c.principal);
    const individuais = [...(investimentos.length && correntes.length === 1 ? correntes : []), ...investimentos];
    daConta.push(...individuais.map(c => ({ chave: chaveDaConta(c.id), rotulo: c.nome,
      grupo: "conta" as const, instituicao: c.instituicao })));
    /**
     * O «sem banco definido» existe para as PARTES SOMAREM O TODO. Linha de conta sem
     * `conta` declarada é o normal em plano antigo, e sem esta opção ela não teria filtro
     * nenhum que a alcançasse: ele somaria as contas uma a uma e não bateria com a lista
     * cheia, que é a pior coisa que um filtro de dinheiro pode fazer.
     *
     * ELA SÓ APARECE QUANDO HÁ ÓRFÃ NO MÊS (correção de 12/08: "entrou uma opção no filtro
     * que eu não entendi"). Estava sempre lá, mesmo com tudo classificado, e opção parada
     * numa lista curta não é completude, é enigma. Agora ela é também um aviso: se apareceu,
     * há linha de conta esperando classificação, e a dica embaixo diz isso com todas as
     * letras. Marcada, ela FICA na lista mesmo se a última órfã for classificada, senão o
     * filtro sumiria debaixo do dedo dele e a tabela ficaria vazia sem explicação.
     */
    // «é órfã?» é a MESMA pergunta que o filtro faz, então quem responde é o mesmo
    // predicado: duas definições de órfã divergiriam e a opção apareceria sem trazer nada
    const temOrfa = tudoDoMes.some(
      l => casaComAChaveDeOnde(contaDaLinhaDaTabela(l), SEM_CONTA_DEFINIDA),
    );
    if (dividindo && (temOrfa || ondesSel.includes(SEM_CONTA_DEFINIDA))) {
      daConta.push({
        chave: SEM_CONTA_DEFINIDA,
        rotulo: "Sem banco definido",
        grupo: "conta",
        dica: "lançamentos de conta que ainda não foram classificados",
      });
    }
    return [
      ...daConta,
      ...cartoes.map(op => ({
        chave: op.chave,
        rotulo: op.rotulo,
        grupo: "cartao" as const,
        cor: corDoCartao.get(op.onde),
      })),
    ];
  }, [estado, correntes, corDoCartao, tudoDoMes, ondesSel]);

  /** O recorte por extenso, para a janela de conferência dizer no alto o que ela está vendo. */
  const rotuloDoRecorte = useMemo(
    () => (ondesSel.length === 0
      ? "Conta e todos os cartões"
      : opcoesDoFiltro.filter(o => ondesSel.includes(o.chave)).map(o => o.rotulo).join(", ")),
    [ondesSel, opcoesDoFiltro],
  );

  // linha recém-criada nasce animada: o extrato responde na hora ao lançamento
  const linhasQueSurgem = useItensQueSurgem(filtradas.map(chaveDoRegistro));

  /**
   * Os totais do rodapé somam o que está na tela, e é isso que faz o rodapé BATER com
   * a fatura: filtrando um cartão no mês, saídas vale exatamente
   * `faturaPrevista(estado, mesSel, cartao)` (o plano do cartão, que é o `porCartao`
   * do resumo, mais o que já aconteceu no ciclo). Era a única razão da lente.
   */
  const totais = useMemo(() => {
    let ent = 0, sai = 0;
    for (const l of lancamentosFiltrados) {
      // PELO EFETIVO, como as células (spec 08/08): total que soma o plano embaixo de
      // células que mostram o realizado é a tela se contradizendo na mesma dobra.
      // A lente do cartão continua batendo com `faturaPrevista` porque compra em cartão
      // não é tickável: para ela, efetivo e plano são o mesmo número.
      const v = valorEfetivo(estado, l, mesSel);
      if (l.tipo === "Entrada") ent += v; else sai += v;
    }
    return { ent, sai, liquido: ent - sai };
  }, [estado, lancamentosFiltrados, mesSel]);

  // revisão em massa: só existe enquanto a migração deixou naturezas por confirmar
  const temSugerida = useMemo(() => doMes.some(l => l.naturezaSugerida), [doMes]);
  const sugeridasVisiveis = useMemo(
    () => lancamentosFiltrados.filter(l => l.naturezaSugerida),
    [lancamentosFiltrados],
  );
  /**
   * A TABELA DE TRÁS NÃO ESCONDE MAIS NADA, e por isso não existe aqui um segundo nome
   * para a mesma lista. «Esconder conferidas» era um recorte DESTA tabela enquanto a
   * conferência acontecia nela; desde 12/08 a tarefa mora na janela, e é a lista de lá que
   * encolhe (o `naLista` do `ModalConferencia`). Um filtro invisível mexendo na tabela do
   * plano por causa de marcas feitas noutro lugar seria a tela mudando sozinha.
   *
   * Ficou um `visiveis = filtradas` de herança, apagado na revisão de 12/08: enquanto as
   * duas listas eram diferentes o nome ensinava a distinção, mas depois que viraram a
   * mesma ele só ensinava que havia uma distinção que não há. A regra que continua de pé
   * é a da spec 02/08 §4.4, e agora ela vale DENTRO do modal: as KPIs leem o recorte
   * inteiro, só o `<tbody>` de lá encolhe.
   */

  const paginaAtual = useMemo(
    () => paginaValida(pagina, filtradas.length, porPagina),
    [pagina, filtradas.length, porPagina],
  );
  useEffect(() => {
    if (paginaAtual !== pagina) setPagina(paginaAtual);
  }, [pagina, paginaAtual]);

  const visiveisPagina = useMemo(
    () => fatiaPagina(filtradas, paginaAtual, porPagina),
    [filtradas, paginaAtual, porPagina],
  );
  /**
   * SÓ SAÍDA VAI PARA A CONFERÊNCIA (decisão dele, 12/08). No print que ele mandou, o
   * salário do mês estava na lista para ser conferido contra uma fatura, enquanto o KPI ao
   * lado dizia que o total a bater era menor, porque só contava saída: o contador contava
   * as entradas e o dinheiro não, então o progresso nunca fecharia em 100%.
   *
   * O corte é aqui, e não no `resumoDaConferencia`: a função é pura e serve a quem
   * chamar, e o que estava errado era a POPULAÇÃO que esta tela mandava para ela. Uma
   * lista só alimenta a janela e o resumo, e é isso que faz `conferido + falta` bater com
   * a contagem de itens.
   */
  /**
   * O ESTORNO DE CARTÃO ENTRA JUNTO (13/08). O corte de 12/08 era `tipo === "Saida"` e
   * seco, e ele escondia a devolução: uma fatura com compra de 500 e estorno de 200 listava
   * só os 500, o dono marcava e o KPI seguia cobrando 500 de um banco que ia cobrar 300.
   *
   * ENTRADA DE CONTA CORRENTE SEGUE FORA, e é ela que motivou o corte original: o salário
   * do mês na lista de conferir fatura era o print que ele mandou. A diferença é o `onde`:
   * entrada em CARTÃO só pode ser dinheiro voltando de uma compra, e é da fatura.
   */
  /**
   * A JANELA GANHOU NATUREZA, PARCELA E DATA (pedidos dele, 14/08), e quem as resolve é
   * ESTA página, não o modal.
   *
   * As três saem de funções que precisam do estado inteiro: `naturezaDaLinha` lê a
   * declaração ou a sugere pelo histórico, `parcelaNoMes` cruza o parcelamento com o mês
   * da coluna, e a data é a MESMA `dataResolvida` da tabela de trás, que já sabe resolver
   * ciclo de cartão e herança de vencimento. Recalcular qualquer uma delas lá dentro daria
   * à janela uma segunda resposta para uma pergunta que esta tela já responde, e as duas
   * ficam lado a lado na mesma tarefa: ele confere a fatura olhando as duas.
   *
   * A avulsa não tem natureza declarada nem parcelamento: ela é execução, o que já
   * aconteceu, e o que já aconteceu é PONTUAL por definição. É a mesma leitura que a
   * tabela-mãe faz na linha dela.
   */
  const paraConferir = useMemo(
    () => lancamentosFiltrados
      .filter(l => l.tipo === "Saida" || l.onde !== CONTA_CORRENTE)
      .map(l => {
        const plano = planoDe(l);
        return {
          ...l,
          natureza: plano ? naturezaDaLinha(plano) : ("pontual" as NaturezaLinha),
          parcela: plano ? parcelaNoMes(plano, mesSel) : undefined,
          data: dataResolvida.get(l.id),
        };
      }),
    [lancamentosFiltrados, mesSel, dataResolvida],
  );
  const resumoConf = useMemo(
    () => resumoDaConferencia(paraConferir, conferencia.marcadas, mesSel),
    [paraConferir, conferencia.marcadas, mesSel],
  );

  /**
   * A coluna de checkbox desta tabela voltou a ter um dono só, a revisão em massa. A da
   * conferência saiu em 12/08 com o resto dela: com a janela sempre aberta enquanto o modo
   * vale, aquela coluna só existia debaixo de um modal, onde ninguém alcança.
   */
  const revisaoEmMassa = temSugerida;
  const mostraColunaMarca = revisaoEmMassa;
  const colunas = mostraColunaMarca ? 8 : 7;
  const todasMarcadas = sugeridasVisiveis.length > 0
    && sugeridasVisiveis.every(l => marcadas.has(l.id));

  const alternarMarcada = (id: string, marcar: boolean) => {
    setMarcadas(prev => {
      const nova = new Set(prev);
      if (marcar) nova.add(id); else nova.delete(id);
      return nova;
    });
  };

  const confirmarEmMassa = (natureza: NaturezaLinha) => {
    let n = 0;
    for (const l of doMes) {
      if (!marcadas.has(l.id)) continue;
      upsertLinha({ ...l, natureza, naturezaSugerida: undefined });
      n += 1;
    }
    setMarcadas(new Set());
    toast.success(`${n} ${n === 1 ? "linha confirmada" : "linhas confirmadas"} como ${NOME_NATUREZA[natureza]}`);
  };

  const temFiltro = cats.length > 0 || ondesSel.length > 0 || busca.trim() !== "";
  const limparFiltros = () => { setCats([]); setOndesSel([]); setBusca(""); };

  /**
   * A REVISÃO POR CONTA CORRENTE (spec 01/08, item 3). Ela grava a conta escolhida SÓ
   * nas linhas marcadas, pela ação que a CC-A criou para o lote, e não encosta em mais
   * nada: valores, budget e dono ficam onde estão. Nenhum número muda; o que
   * muda é em qual grupo do saldo aquele dinheiro passa a aparecer.
   *
   * O Desfazer repõe a conta anterior de cada linha, inclusive a AUSÊNCIA dela, e é por
   * isso que ele agrupa antes de chamar: um lote sem volta seria pedir coragem demais
   * por clique, e desmarcar é tão legítimo quanto marcar.
   */
  const aplicarContaEmLote = (contaId: string, ids: Set<string>) => {
    const antes = estado.linhas.filter(l => ids.has(l.id));
    classificarLinhas([...ids], contaId);
    setContasAberto(false);
    const nome = correntes.find(c => c.id === contaId)?.nome ?? contaId;
    toast.success(
      `${antes.length} ${antes.length === 1 ? "linha passa" : "linhas passam"} a sair da ${nome}`,
      {
        description: "nenhum valor muda: muda só de qual conta o app conta que o dinheiro sai",
        action: {
          label: "Desfazer",
          onClick: () => {
            const grupos = new Map<string | undefined, string[]>();
            for (const l of antes) {
              const atual = grupos.get(l.conta);
              if (atual) atual.push(l.id); else grupos.set(l.conta, [l.id]);
            }
            for (const [antiga, deles] of grupos) classificarLinhas(deles, antiga);
          },
        },
      },
    );
  };

  /**
   * A EDIÇÃO DO VALOR NO LUGAR vale para os dois tipos de registro: na linha de plano
   * o valor mora no mês da coluna, no lançamento já executado ele é o valor do próprio
   * registro. Quem clica não precisa saber a diferença.
   */
  const comecarEdicao = (l: LinhaTabela) => {
    setEditando(l.id);
    setRascunho(l.valores[mesSel] ?? 0);
  };

  /**
   * ONDE O VALOR CORRIGIDO É GRAVADO, e é o único lugar que sabe disso. Na linha de plano
   * ele mora no mês da coluna; no lançamento já executado é o valor do próprio registro.
   *
   * Virou função com nome próprio em 14/08, quando a janela de conferir fatura ganhou a
   * mesma correção no lugar ("para não sair da tela e perder a conferência"). A janela
   * manda id e número; esta distinção continua morando aqui, porque é a página que tem a
   * lista com as duas espécies dentro.
   */
  const gravacaoDoValor = useCallback((l: LinhaTabela, valor: number): GravacaoLancamento => (
    l.avulsa
      ? { forma: "execucao", avulsa: { ...l.avulsa, valor } }
      : {
          forma: "plano",
          linha: { ...(planoDe(l) as Linha), valores: { ...l.valores, [mesSel]: valor } },
        }
  ), [mesSel]);

  const gravarValorAgora = useCallback((l: LinhaTabela, valor: number) => {
    if (l.avulsa) editarAvulsa({ ...l.avulsa, valor });
    else setValor(l.id, mesSel, valor);
  }, [editarAvulsa, setValor, mesSel]);

  const gravarValorDaLinha = useCallback((id: string, valor: number) => {
    // `tudoDoMes` e não `filtradas`: a janela pode estar com outro recorte de `onde` que o
    // desta tela, e o que ela pede para gravar tem que existir mesmo assim
    const l = tudoDoMes.find(x => x.id === id);
    if (!l) return;
    const original: LancamentoEmEdicao = l.avulsa
      ? { avulsa: l.avulsa }
      : { linha: planoDe(l) as Linha };
    const alteracoes = faturasPagasAfetadas(estado, original, gravacaoDoValor(l, valor));
    if (alteracoes.length > 0) {
      setConfirmacaoDeValor({ id, valor, alteracoes });
      return;
    }
    gravarValorAgora(l, valor);
  }, [tudoDoMes, estado, gravacaoDoValor, gravarValorAgora]);

  const confirmarEdicao = (l: LinhaTabela) => {
    const atual = l.valores[mesSel] ?? 0;
    if (rascunho !== null && rascunho !== atual) gravarValorDaLinha(l.id, rascunho);
    setEditando(null);
  };

  /** o editor único, o mesmo formulário do "+": sem alvo é criação */
  const abrirEditor = (alvo?: LancamentoEmEdicao) =>
    setEditor(a => ({ alvo, tipoRegistro: "lancamento", visitados: ["lancamento"], seq: (a?.seq ?? 0) + 1 }));

  const abrirTransferencia = (transferencia: TransferenciaInterna) =>
    setEditor(a => ({ transferencia, tipoRegistro: "transferencia", visitados: ["transferencia"], seq: (a?.seq ?? 0) + 1 }));

  const mudarTipoRegistro = (tipoRegistro: TipoRegistro) => setEditor(a => {
    if (!a || a.alvo || a.transferencia) return a;
    return { ...a, tipoRegistro, visitados: a.visitados.includes(tipoRegistro) ? a.visitados : [...a.visitados, tipoRegistro] };
  });

  /**
   * O aviso do lançamento que entrou. Em série ele vai CURTO (só o título): o painel
   * continua aberto logo abaixo, e o toast não pode atrapalhar a sequência.
   */
  const avisarLancamento = (g: GravacaoLancamento, criado: boolean, curto: boolean) => {
    const dados = g.forma === "plano"
      ? { descricao: g.linha.descricao, sub: `${g.linha.categoria} · ${g.linha.onde}` }
      : { descricao: g.avulsa.descricao ?? "Gasto do dia a dia", sub: g.avulsa.onde };
    toast.success(`“${dados.descricao}” ${criado ? "criado" : "salvo"}`,
      curto ? undefined : { description: dados.sub });
  };

  /** clique na linha: o editor é um só, e ele já sabe o que abriu */
  const abrirLinha = (l: LinhaTabela) => {
    abrirEditor(l.avulsa ? { avulsa: l.avulsa } : { linha: planoDe(l) as Linha });
  };

  /**
   * A lixeira do lançamento já executado remove na hora, com Desfazer no padrão da
   * casa: ele não vive em todos os meses, então não precisa do diálogo do plano.
   */
  const excluirAvulsa = (a: Avulsa, rotulo: string) => {
    const { id: _id, ...dados } = a;
    removerAvulsa(a.id);
    toast(`“${rotulo}” excluído`, {
      action: { label: "Desfazer", onClick: () => addAvulsa(dados) },
    });
  };

  /** a lixeira do PLANO nunca apaga no escuro: ela abre o escopo, sempre no padrão */
  const abrirExclusao = (l: Linha) => {
    setEscopo("adiante");
    setARemover(l);
  };

  /**
   * A exclusão com escopo. A linha original vai INTEIRA para o Desfazer (é o
   * `upsertLinha` dela que devolve o estado exato, tenha ela sido zerada num mês, do
   * mês em diante ou removida do plano de vez).
   */
  const confirmarExclusao = () => {
    const alvo = aRemover;
    const esc = escopo;
    setARemover(null);
    if (!alvo) return;
    const previa = previaDaExclusao(alvo, mesSel, esc);
    const nova = aplicarExclusao(alvo, mesSel, esc);
    if (nova === null) removerLinha(alvo.id); else upsertLinha(nova);
    const aviso = avisoDaExclusao(esc, mesLabel(estado, mesSel), previa);
    toast(`“${alvo.descricao}” ${aviso.onde}`, {
      description: aviso.detalhe,
      action: { label: "Desfazer", onClick: () => upsertLinha(alvo) },
    });
  };

  const excluirTransferencia = () => {
    if (!transferenciaARemover) return;
    const resultado = removerTransferencia(transferenciaARemover.id);
    if (!resultado.ok) {
      setErroExclusaoTransferencia(resultado.erro ?? "Não foi possível excluir a transferência.");
      return;
    }
    setTransferenciaARemover(null);
    setErroExclusaoTransferencia(undefined);
    toast.success("Transferência excluída");
  };

  /**
   * O EXTRATO DO CELULAR recebe cada registro já pronto para desenhar: os mesmos
   * números da tabela (o efetivo, o plano quando difere), o dia do agrupamento pela
   * ordem escolhida e a ação de abrir o editor único.
   */
  const porDia = ordem.coluna === "data" || ordem.coluna === "vence";
  const anoMesDaRegua = anoMes(estado, mesSel);
  const itensExtrato: ItemExtrato[] = !celular ? [] : filtradas.map(r => {
    if (r.tipoRegistro === "transferencia") {
      const t = r.transferencia;
      const d = { ano: Number(t.data.slice(0, 4)), mes: Number(t.data.slice(5, 7)), dia: Number(t.data.slice(8, 10)) };
      return {
        chave: chaveDoRegistro(r), descricao: r.descricao, transferencia: true,
        sub: `${r.origem} → ${r.destino}${t.data > hojeISO() ? " · agendada" : ""}`,
        valor: fmtBRLcent(t.valor),
        grupo: porDia ? rotuloDoDia(d, anoDaRegua) : null,
        rotuloAcessivel: `Transferência ${r.descricao}, ${fmtBRLcent(t.valor)}, de ${r.origem} para ${r.destino}`,
        aoAbrir: () => abrirTransferencia(t),
      };
    }
    const l = r;
    const plano = planoDe(l);
    const v = l.valores[mesSel] ?? 0;
    const efetivo = valorEfetivo(estado, l, mesSel);
    const entrada = l.tipo === "Entrada";
    const parcela = plano ? parcelaNoMes(plano, mesSel) : undefined;
    const budget = l.budget ? nomeDoBudget.get(l.budget) : undefined;
    const natureza: NaturezaLinha = plano ? naturezaDaLinha(plano) : "pontual";
    const semDia = plano !== null && l.tipo === "Saida" && l.dia === undefined && l.onde === CONTA_CORRENTE;
    const sub = [
      l.categoria.trim() || "Sem categoria",
      parcela ? `${parcela.atual}/${parcela.total}` : null,
      budget?.nome,
      semDia ? "sem dia" : null,
    ].filter(Boolean).join(" · ");
    const valor = entrada ? fmtBRLcent(efetivo, true) : fmtBRLcent(efetivo);
    const d = (ordem.coluna === "vence" ? vencimentoResolvido : dataResolvida).get(l.id);
    // a parcela de uma compra antiga carrega a data da COMPRA (de meses ou anos atrás):
    // no extrato elas se juntam num grupo só, em vez de um cabeçalho de dia por linha
    const antiga = ordem.coluna === "data" && d !== undefined
      && d.ano * 12 + d.mes < anoMesDaRegua.ano * 12 + anoMesDaRegua.mes - 1;
    return {
      chave: chaveDoRegistro(l), descricao: l.descricao, sub, natureza, valor, entrada,
      onde: l.onde,
      cor: corDoCartao.get(l.onde) ?? (l.onde === CONTA_CORRENTE ? undefined : "hsl(var(--muted-foreground))"),
      nota: Math.abs(efetivo - v) > 0.005 ? `plano ${fmtBRLcent(v)}` : undefined,
      grupo: !porDia ? null : antiga ? "Compras de meses anteriores"
        : `${ordem.coluna === "vence" ? "Vence " : ""}${rotuloDoDia(d, anoDaRegua)}`,
      rotuloAcessivel: `${l.descricao}, ${valor}, ${l.onde}, ${sub}`,
      aoAbrir: () => abrirLinha(l),
    };
  });

  /** no celular a lixeira mora dentro do editor: fecha a gaveta e abre a mesma exclusão */
  const excluirDoEditor = () => {
    const ed = editor;
    setEditor(null);
    if (!ed) return;
    if (ed.transferencia) {
      const alvo = registrosDoMes.find((r): r is TransferenciaTabela =>
        r.tipoRegistro === "transferencia" && r.id === ed.transferencia?.id);
      if (alvo) { setErroExclusaoTransferencia(undefined); setTransferenciaARemover(alvo); }
      return;
    }
    const alvo = ed.alvo;
    if (!alvo) return;
    if ("linha" in alvo) abrirExclusao(alvo.linha);
    else excluirAvulsa(alvo.avulsa, alvo.avulsa.descricao || "Gasto do dia a dia");
  };

  return (
    // flex-1 herdado do MainLayout (item 1): a página cresce até a altura útil da
    // janela e o card da tabela absorve a sobra, sem vão inferior.
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {celular ? (
        <header>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[24px] font-semibold tracking-tight">Lançamentos</h1>
            <div className="flex items-center gap-1.5">
              <ChipMesFechado estado={estado} mi={mesSel} />
              <BotaoOlho />
            </div>
          </div>
          <div data-testid="resumo-lancamentos" className="mt-3 rounded-[20px] border border-border bg-card p-4">
            <p className="txt-micro text-muted-foreground">Saídas em {mesLongo(estado, mesSel)}</p>
            <p className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.03em] nums">
              <Valor>{fmtBRLcent(totais.sai)}</Valor>
            </p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 txt-micro text-muted-foreground nums">
              <span>entradas <b className="font-semibold text-positive"><Valor ordem={1}>{fmtBRLcent(totais.ent)}</Valor></b></span>
              <span>líquido <b className={cn("font-semibold", totais.liquido >= 0 ? "text-positive" : "text-negative")}>
                <Valor ordem={2}>{fmtBRLcent(totais.liquido)}</Valor></b></span>
              <span>{filtradas.length} {filtradas.length === 1 ? "registro" : "registros"}{temFiltro && ` de ${registrosDoMes.length}`}</span>
            </p>
          </div>
        </header>
      ) : (
      <div>
        <p className="eyebrow mb-1">Agir</p>
        <TelaHeader
          titulo="Lançamentos"
          sub="a tabela-mãe do mês: clique num valor pra corrigir, no lápis pra editar a linha inteira"
          acao={
            <div className="flex flex-wrap items-center gap-2">
              <ChipMesFechado estado={estado} mi={mesSel} />
              {/* A REVISÃO POR CONTA CORRENTE (spec 01/08, item 3): só existe com conta
                  cadastrada, porque sem cadastro não há de onde escolher, e só enquanto
                  sobrar linha sem conta. Declarada a última, o botão some sozinho. */}
              {correntes.length > 0 && semContaNoPlano > 0 && (
                <Button
                  size="sm" variant="outline"
                  title="linhas que batem direto na conta corrente e ainda não dizem de qual delas o dinheiro sai"
                  onClick={() => setContasAberto(true)}>
                  <Landmark size={16} aria-hidden />
                  Dizer de qual conta sai ({semContaNoPlano})
                </Button>
              )}
              <Button size="sm" onClick={() => abrirEditor()}>
                <Plus size={16} aria-hidden />
                Novo lançamento
              </Button>
            </div>
          }
        />
      </div>
      )}

      {recorte && (
        <div role="region" aria-label="Recorte investigado" className="surface flex flex-wrap items-center justify-between gap-3 p-3">
          <div>
            <p className="txt-corpo font-medium">{recorte.titulo}</p>
            <p className="txt-secundario text-muted-foreground">
              Mês de pagamento: {mesLabel(estado, mesSel)}.
              {recorte.origem && <> Aberto de {recorte.origem.rotulo}.</>}
            </p>
            {recorte.despesas && <p className="txt-secundario text-muted-foreground">
              Despesas e créditos registrados no mês. Ajustes financeiros aparecem na memória do mês na Visão Geral ou no Fluxo de Caixa.
            </p>}
            {recorte.observacao && <p className="txt-secundario text-muted-foreground">{recorte.observacao}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {recorte.origem && <Button variant="outline" size="sm" onClick={() => {
              setMesSel(recorte.origem!.mi);
              navigate(-1);
            }}>Voltar para {recorte.origem.rotulo}</Button>}
            <Button variant="ghost" size="sm" onClick={() => {
              setRecorte(null); setCats([]); setOndesSel([]); setBusca("");
            }}>Limpar recorte</Button>
          </div>
        </div>
      )}

      {/* toolbar única da referência: busca, filtros e ordem num só balcão */}
      <div className={celular ? undefined : "surface p-3 md:p-3.5"}>
        <div className={celular ? "grid grid-cols-2 gap-2" : "flex flex-wrap items-center gap-2"}>
          <div className={cn("relative", celular ? "col-span-2" : "min-w-[200px] flex-1")}>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="busca-lancamentos"
              ref={buscaRef}
              className={cn("pl-9", busca && "pr-9")}
              placeholder={celular ? "Buscar" : "Buscar por descrição, categoria ou valor…"}
              aria-label="Buscar lançamentos"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            {busca && (
              <button
                type="button"
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => {
                  setBusca("");
                  buscaRef.current?.focus();
                }}
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </div>

          <SeletorCategoriasMultiplas
            selecionadas={cats}
            categorias={categorias}
            grupos={gruposDeCategoria}
            onChange={setCats}
            rotuloAcessivel="Filtrar por categoria"
            className="h-10 w-full txt-corpo sm:w-[200px]"
          />

          <SeletorOndesMultiplos
            selecionadas={ondesSel}
            opcoes={opcoesDoFiltro}
            onChange={setOndesSel}
            textoDeTodos={celular ? "Contas e cartões" : undefined}
            className="h-10 w-full txt-corpo sm:w-[200px]"
          />

        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 txt-corpo text-muted-foreground">
          {/* as frases longas se recolhiam com a conferência ligada, para a tela não
              carregar duas gramáticas ao mesmo tempo (spec §4.1). Desde 12/08 não há duas:
              a conferência não fala mais nesta tela, ela fala na janela dela. */}
          {celular ? (
            /* sem cabeçalho de tabela no celular: a ordem vira um seletor nativo, que no
               telefone abre a roda do sistema */
            <label className="relative inline-flex min-h-9 items-center rounded-full border border-border bg-card pl-3 pr-7 txt-micro font-medium text-foreground">
              <span className="sr-only">Ordem do extrato</span>
              <select
                aria-label="Ordem do extrato"
                className="appearance-none bg-transparent outline-none"
                value={ORDENS_DO_CELULAR.some(o => o.coluna === ordem.coluna) ? ordem.coluna : "data"}
                onChange={e => {
                  const coluna = e.target.value as ColunaOrdem;
                  setOrdem({ coluna, direcao: DIRECAO_INICIAL[coluna] });
                }}>
                {ORDENS_DO_CELULAR.map(o => <option key={o.coluna} value={o.coluna}>{o.rotulo}</option>)}
              </select>
              <ChevronDown size={13} aria-hidden className="pointer-events-none absolute right-2.5 text-muted-foreground" />
            </label>
          ) : (<>
          <span>Mostrando o valor de <b className="text-foreground">{mesLongo(estado, mesSel)}</b>. Clique num valor para editar; a ordem se escolhe no cabeçalho da tabela.</span>
          <span>
            Aqui aparece TUDO que tem valor no mês: o que você já pagou e o que ainda vai
            pagar, na mesma lista e no mesmo total, para conferir a fatura de uma vez só.
          </span>
          {ordem.coluna === "data" && ordem.direcao === "asc" && (
            <span>do dia 1 ao 31, como no extrato do banco; linha sem dia vai para o fim</span>
          )}
          </>)}
          {/* A PORTA, e só ela: as ferramentas da conferência (esconder, limpar, sair)
              moraram aqui até 12/08 e voltaram para dentro da janela, que é a casa da
              tarefa. O que sobra na tela de trás é o convite para entrar. */}
          <PortaDaConferencia conf={conferencia} />
          <ModalConferencia
            aberto={conferencia.ativo}
            /* fechar É sair: X, Esc e o botão de dentro caem todos aqui */
            aoFechar={() => { if (conferencia.ativo) conferencia.alternarModo(); }}
            conf={conferencia}
            linhas={paraConferir}
            resumo={resumoConf}
            mi={mesSel}
            rotuloDoRecorte={rotuloDoRecorte}
            rotuloDoMes={mesLongo(estado, mesSel)}
            opcoesDeFiltro={opcoesDoFiltro}
            ondesSelecionadas={ondesSel}
            aoFiltrarOndes={setOndesSel}
            corDoOnde={corDoCartao}
            /* A MESMA GRAVAÇÃO DA TABELA-MÃE, e não uma cópia: `gravarValorDaLinha` é a
               função que a célula de valor daqui já usa, e ela é quem conhece a diferença
               entre corrigir uma linha de PLANO e uma avulsa. A janela sabe o id e o
               número; quem sabe o que fazer com eles é esta página. */
            aoEditarValor={gravarValorDaLinha}
          />
          {temFiltro && (
            <button type="button" onClick={limparFiltros}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-foreground surface-2 hover:opacity-80">
              <X size={12} aria-hidden /> limpar filtros
            </button>
          )}
          {celular && correntes.length > 0 && semContaNoPlano > 0 && (
            <button type="button" onClick={() => setContasAberto(true)}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border px-3 txt-micro font-medium text-foreground">
              <Landmark size={13} aria-hidden /> de qual conta sai ({semContaNoPlano})
            </button>
          )}
        </div>
      </div>

      {/* barra da revisão em massa: FLUTUA sobre a tela com a primeira linha marcada */}
      {revisaoEmMassa && marcadas.size > 0 && (
        <div className="fixed bottom-24 left-1/2 z-40 w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 animate-in fade-in slide-in-from-bottom-4 duration-200 md:bottom-8">
          <div role="toolbar" aria-label="revisão em massa das naturezas sugeridas"
            className="surface-elevated shadow-glow-brand flex flex-wrap items-center justify-center gap-2 rounded-2xl px-4 py-2.5 sm:rounded-full">
            <Sparkles size={15} className="text-primary" aria-hidden />
            <span className="txt-corpo">
              <b className="nums">{marcadas.size}</b> {marcadas.size === 1 ? "sugerida marcada" : "sugeridas marcadas"}. Confirmar como:
            </span>
            <Button size="sm" variant="secondary" onClick={() => confirmarEmMassa("recorrente")}>Recorrente</Button>
            <Button size="sm" variant="secondary" onClick={() => confirmarEmMassa("pontual")}>Pontual</Button>
            <Button size="sm" variant="secondary" onClick={() => confirmarEmMassa("parcelado")}>Parcelado</Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground"
              onClick={() => setMarcadas(new Set())}>
              Desmarcar tudo
            </Button>
          </div>
        </div>
      )}

      {celular && (filtradas.length > 0
        ? <ExtratoCelular key={`${mesSel}|${busca}|${cats.join()}|${ondesSel.join()}|${ordem.coluna}`} itens={itensExtrato} />
        : temFiltro
          ? <EstadoVazio Icone={SearchX} titulo="Nada com esses filtros neste mês."
              acao={<Button variant="outline" size="sm" onClick={limparFiltros}><X size={14} aria-hidden /> Limpar filtros</Button>} />
          : <EstadoVazio Icone={ListOrdered} titulo="Nenhum lançamento neste mês." dica="Lance pelo botão + aqui embaixo." />)}

      {/* Em telas maiores o miolo rola dentro do card; no celular quem mostra é o extrato. */}
      {!celular && (
      <div ref={refCard} style={{ maxHeight: maxAltura ?? undefined }}
        className="surface flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden max-md:!max-h-none">
        <div ref={refRolagem} data-testid="rolagem-lancamentos" onScroll={e => {
          memoria.guardar("rolagem-lancamentos", { top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft });
        }} className="scrollbar-thin min-h-0 flex-1 overflow-x-auto overflow-y-auto [contain:paint]">
          {/* uma coluna a menos desde que o dono saiu: o min-w encolheu junto, senão a
              tabela esticaria as sobrantes e pediria rolagem lateral à toa em 390px */}
          <table data-testid="tabela-lancamentos" className="w-full min-w-[880px] border-collapse txt-corpo">
            <thead className="sticky top-0 z-10 bg-card/95 shadow-[0_1px_0_hsl(var(--foreground)/0.09)] backdrop-blur">
              <tr className="text-left txt-secundario text-muted-foreground">
                {revisaoEmMassa && (
                  <th scope="col" className="w-[38px] px-3 py-2.5">
                    <Checkbox
                      aria-label="Marcar todas as naturezas sugeridas visíveis"
                      checked={todasMarcadas}
                      disabled={sugeridasVisiveis.length === 0}
                      onCheckedChange={(v) => {
                        setMarcadas(v === true ? new Set(sugeridasVisiveis.map(l => l.id)) : new Set());
                      }}
                    />
                  </th>
                )}
                <ThOrdenavel coluna="descricao" rotulo="Descrição" ordem={ordem} aoOrdenar={ordenarPor} className="px-4" />
                <ThOrdenavel coluna="categoria" rotulo="Categoria" ordem={ordem} aoOrdenar={ordenarPor} className="px-3" />
                <ThOrdenavel coluna="onde" rotulo="Onde" ordem={ordem} aoOrdenar={ordenarPor} className="px-3" />
                <ThOrdenavel coluna="data" rotulo="Data" ordem={ordem} aoOrdenar={ordenarPor} className="px-3 text-right" />
                <ThOrdenavel coluna="vence" rotulo="Vence" ordem={ordem} aoOrdenar={ordenarPor} className="px-3 text-right" />
                <ThOrdenavel coluna="valor" rotulo={`Valor de ${mesLabel(estado, mesSel)}`} ordem={ordem}
                  aoOrdenar={ordenarPor} className="px-3 text-right" />
                <th scope="col" className="px-3 py-2.5 text-right font-medium"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {visiveisPagina.map(l => {
                if (l.tipoRegistro === "transferencia") {
                  const t = l.transferencia;
                  return (
                    <tr key={chaveDoRegistro(l)} data-transferencia-id={l.id} data-tipo-registro="transferencia"
                      onClick={e => {
                        if ((e.target as HTMLElement).closest("button, input, a")) return;
                        abrirTransferencia(t);
                      }}
                      className={cn("cursor-pointer border-b border-[hsl(var(--foreground)/0.05)] bg-sky-500/5 transition-colors last:border-b-0 hover:bg-card-elevated",
                        linhasQueSurgem.has(chaveDoRegistro(l)) && "linha-surgindo")}>
                      {revisaoEmMassa && <td className="px-3 py-2" />}
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{l.descricao}</span>
                          <span data-testid="badge-transferencia" className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/5 px-2 py-0.5 txt-micro font-normal text-foreground/80">
                            <ArrowLeftRight size={12} className="text-sky-500" aria-hidden />Transferência
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">Não se aplica</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <ChipOnde nome={l.origem} />
                          <ArrowRight size={14} className="shrink-0 text-muted-foreground" aria-label="para" />
                          <ChipOnde nome={l.destino} />
                        </div>
                      </td>
                      <td className="nums px-3 py-2 text-right txt-secundario text-muted-foreground">
                        <span title={`transferência em ${dataCompleta(t.data)}`}>{dataCurtaComAno({ ano: Number(t.data.slice(0, 4)), mes: Number(t.data.slice(5, 7)), dia: Number(t.data.slice(8, 10)) })}</span>
                        {t.data > hojeISO() && <span className="block txt-micro">agendada</span>}
                      </td>
                      <td className="px-3 py-2 text-right txt-secundario text-muted-foreground">Não se aplica</td>
                      <td className="nums px-3 py-2 text-right font-semibold text-foreground">
                        <span title="Movimenta as duas contas sem alterar entradas, saídas ou líquido">{fmtBRLcent(t.valor)}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          aria-label={`Editar transferência ${l.descricao}`} onClick={() => abrirTransferencia(t)}><Pencil size={15} aria-hidden /></Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          aria-label={`Excluir transferência ${l.descricao}`} onClick={() => {
                            setErroExclusaoTransferencia(undefined); setTransferenciaARemover(l);
                          }}><Trash2 size={15} aria-hidden /></Button>
                      </td>
                    </tr>
                  );
                }
                const v = l.valores[mesSel] ?? 0;
                // o que a linha VALEU no mês, que é o plano até alguém tickar com valor
                const efetivo = valorEfetivo(estado, l, mesSel);
                const resolvida = Math.abs(efetivo - v) > 0.005;
                const entrada = l.tipo === "Entrada";
                const budget = l.budget ? nomeDoBudget.get(l.budget) : undefined;
                const dataDaLinha = dataResolvida.get(l.id);
                const venceDaLinha = vencimentoResolvido.get(l.id);
                const plano = planoDe(l);
                const av = l.avulsa;
                // com naturezaSugerida a linha mantém o badge e ganha o friso + tinta da
                // sugestão; o que já aconteceu é pontual por definição, e pontual é neutro
                const natureza: NaturezaLinha = plano ? naturezaDaLinha(plano) : "pontual";
                // o chip de parcela e a origem discreta dele, que só existe se o dono
                // digitou a data da compra (a tela não inventa derivação nenhuma)
                const parcela = plano ? parcelaNoMes(plano, mesSel) : undefined;
                const desde = plano ? desdeQuando(plano) : null;
                // dd/mm/aa SEMPRE, do ano vigente ou de anos atrás: coluna com uma
                // largura só, o olho corre reto e a leitura não muda de formato no meio
                const textoData = dataDaLinha === undefined ? "" : dataCurtaComAno(dataDaLinha);
                return (
                  <tr key={chaveDoRegistro(l)} data-tipo-registro="lancamento" data-lancamento-id={l.id}
                    /* A LINHA INTEIRA ABRE O EDITOR (pedido do dono, 29/07): clicar em
                       qualquer lugar dela é o caminho natural, e os controles próprios
                       (valor no lugar, lápis, lixeira, checkbox) continuam mandando no
                       clique deles porque param a propagação. O teclado tem o lápis, que
                       já é botão de verdade, então a linha não vira alvo focável fantasma.
                       O editor é UM SÓ e já sabe o que abriu.

                       O DESVIO DA CONFERÊNCIA saiu daqui em 12/08: marcar acontece na
                       janela, e nesta tabela o clique volta a ser sempre editar. */
                    onClick={(e) => {
                      const alvo = e.target as HTMLElement;
                      if (alvo.closest("button, input, a, [role='checkbox']")) return;
                      abrirLinha(l);
                    }}
                    className={cn(
                      "cursor-pointer border-b border-[hsl(var(--foreground)/0.05)] transition-colors last:border-b-0 hover:bg-card-elevated",
                      FRISO_NATUREZA[natureza],
                      TINTA_NATUREZA[natureza],
                      linhasQueSurgem.has(chaveDoRegistro(l)) && "linha-surgindo",
                    )}>
                    {revisaoEmMassa && (
                      <td className="px-3 py-2">
                        {l.naturezaSugerida && (
                          <Checkbox
                            aria-label={`Marcar ${l.descricao} para a revisão em massa`}
                            checked={marcadas.has(l.id)}
                            onCheckedChange={(m) => alternarMarcada(l.id, m === true)}
                          />
                        )}
                      </td>
                    )}
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{l.descricao}</span>
                        {/* O CHIP DE PARCELA com a ORIGEM (spec 30/07): "9/12" e, em
                            tom discreto, "desde nov/25" quando o dono informou a data
                            da compra. Sem a data, o chip só conta a parcela. */}
                        {parcela && (
                          <span
                            title={`parcela ${parcela.atual} de ${parcela.total}`
                              + (plano?.compra ? `, compra de ${dataCompleta(plano.compra)}` : "")}
                            className="rounded-full px-1.5 py-0.5 txt-micro font-medium text-muted-foreground surface-2">
                            <span className="nums">{parcela.atual}/{parcela.total}</span>
                            {desde !== null && <span className="opacity-70"> desde {desde}</span>}
                          </span>
                        )}
                        {l.naturezaSugerida && natureza && (
                          <span
                            title="natureza sugerida pela migração: confirme aqui ou pela linha inteira"
                            className="rounded-full px-1.5 py-0.5 txt-micro font-medium"
                            style={{ background: "hsl(var(--warning) / .14)", color: "hsl(var(--warning-ink))" }}>
                            sugerida: {NOME_NATUREZA[natureza]}
                          </span>
                        )}
                        {budget && (
                          <span
                            title="budget de acompanhamento: entra na barra de consumo do mês"
                            className="rounded-full px-1.5 py-0.5 txt-micro font-medium"
                            style={{
                              background: `color-mix(in srgb, ${budget.cor ?? "hsl(var(--primary))"} 15%, transparent)`,
                              color: "hsl(var(--foreground))",
                            }}
                          >
                            {budget.nome}
                          </span>
                        )}
                        {/* O CHIP DO LEGADO SEM DIA (ordem do dono, 09/08, terceira
                            rodada: "pra despesa sem data precisamos definir isso no
                            app, não podemos deixar isso em aberto, e nada de gotejo"),
                            agora SÓ NA CONTA CORRENTE. No dia seguinte ele vetou o
                            chip em cartão: "cobrança em cartão deveria herdar um
                            padrão do próprio cartão dentro do ciclo de fechamento
                            normal; fica só para lançamento em conta corrente sem
                            data, que aí é informação incompleta de verdade" (10/08).
                            E é isso mesmo: em cartão o CAIXA nunca fica indefinido,
                            a fatura paga no vencimento, e o dia da compra só refina o
                            ciclo, que a coluna Data já resolve exibindo o dia herdado
                            do vencimento (feature de 29/07). Na conta, sem dia é
                            informação incompleta de verdade, e o chip fica. O resto
                            não mudou: tom do chip de parcela, nenhum fluxo novo (a
                            linha inteira já abre o editor, o chip vai junto no mesmo
                            clique) e só em Saída de plano, porque entrada sem dia tem
                            a convenção própria do dia 28 e avulsa sempre tem data. */}
                        {plano !== null && l.tipo === "Saida" && l.dia === undefined
                          && l.onde === CONTA_CORRENTE && (
                          <span
                            title="sem dia, pesa no início do mês na curva"
                            className="rounded-full px-1.5 py-0.5 txt-micro font-medium text-muted-foreground surface-2">
                            sem dia
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{l.categoria}</td>
                    <td className="px-3 py-2"><ChipOnde nome={l.onde} cor={corDoCartao.get(l.onde)} /></td>
                    {/* DATA, a OCORRÊNCIA: a data da compra que o dono digitou (com o
                        ano quando ela é de outro ano) ou, sem ela, a postagem no ciclo,
                        que na fatura de setembro imprime o dia 26 do Nubank como 26/07 */}
                    <td className="nums px-3 py-2 text-right txt-secundario text-muted-foreground">
                      {dataDaLinha === undefined ? (
                        <span title="sem data definida">s/d</span>
                      ) : plano === null ? (
                        <span title={`gasto do dia a dia feito em ${diaMes(dataDaLinha.dia, dataDaLinha.mes)}/${dataDaLinha.ano}`}>
                          {textoData}
                        </span>
                      ) : plano.compra !== undefined ? (
                        <span title={`compra de ${dataCompleta(plano.compra)}; o vencimento fica na coluna Vence`}>
                          {textoData}
                        </span>
                      ) : l.dia === undefined ? (
                        <span className="opacity-60" title={`herdado do vencimento do cartão${origemDaCompra(plano)}`}>
                          {textoData}
                        </span>
                      ) : (
                        <span title={`dia da compra: ${l.dia}, postada em ${diaMes(dataDaLinha.dia, dataDaLinha.mes)}/${dataDaLinha.ano}${origemDaCompra(plano)}`}>
                          {textoData}
                        </span>
                      )}
                    </td>
                    {/* VENCE, o VENCIMENTO: quando o dinheiro sai. No cartão vem
                        prefixado do cadastro dele; na conta corrente é o dia da linha */}
                    <td className="nums px-3 py-2 text-right txt-secundario text-muted-foreground">
                      {venceDaLinha === undefined ? (
                        <span title="sem vencimento definido">s/d</span>
                      ) : (
                        <span title={l.onde === CONTA_CORRENTE
                          ? "o dia em que sai da conta"
                          : `vencimento do cartão ${l.onde}, igual em toda linha dele`}>
                          {dataCurtaComAno(venceDaLinha)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {editando === l.id ? (
                        <InputMoeda
                          autoFocus
                          aria-label={`Valor de ${l.descricao} em ${mesLabel(estado, mesSel)}`}
                          className="ml-auto h-8 w-[120px] text-right"
                          valor={rascunho}
                          // clicou pra corrigir → digitar substitui, como numa planilha
                          onFocus={(e) => e.currentTarget.select()}
                          aoMudar={setRascunho}
                          onBlur={() => confirmarEdicao(l)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") { e.preventDefault(); confirmarEdicao(l); }
                            if (e.key === "Escape") { e.preventDefault(); setEditando(null); }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => comecarEdicao(l)}
                          aria-label={resolvida
                            ? `Editar valor de ${l.descricao}. Resolvida por ${fmtBRLcent(efetivo)}, o plano do mês é ${fmtBRLcent(v)}`
                            : `Editar valor de ${l.descricao}`}
                          className={cn(
                            "nums rounded-md px-2 py-1 font-semibold decoration-dotted transition-colors hover:bg-card-elevated hover:underline",
                            entrada ? "text-positive" : "text-foreground",
                          )}
                        >
                          {/* SEMPRE com os centavos: a tabela confere com a fatura do banco no olho */}
                          {entrada ? fmtBRLcent(efetivo, true) : fmtBRLcent(efetivo)}
                          {/* A ARMADILHA DESARMADA (spec 08/08). A célula mostra o EFETIVO, que
                              foi a escolha do dono, e clicar nela edita o PLANO. Sem dizer o
                              plano aqui embaixo, ele abriria um editor com 500 numa linha que
                              mostra 0 e não entenderia de onde veio. Agora a célula conta a
                              história inteira antes do clique. */}
                          {resolvida && (
                            <span className="block txt-micro font-normal text-muted-foreground">
                              plano {fmtBRLcent(v)}
                            </span>
                          )}
                        </button>
                      )}
                    </td>
                    {/* 44px no celular, pela mesma razão da lixeira do GerenciadorCategorias:
                        lápis e lixeira colados dividiam a área de toque (Fase 1). */}
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <Button
                        variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground hover:text-foreground sm:h-8 sm:w-8"
                        aria-label={av ? `Editar o gasto ${l.descricao}` : `Editar a linha ${l.descricao}`}
                        onClick={() => abrirLinha(l)}
                      >
                        <Pencil size={15} aria-hidden />
                      </Button>
                      <Button
                        variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground hover:text-foreground sm:h-8 sm:w-8"
                        aria-label={`Excluir ${l.descricao}`}
                        onClick={() => (av ? excluirAvulsa(av, l.descricao) : abrirExclusao(plano as Linha))}
                      >
                        <Trash2 size={15} aria-hidden />
                      </Button>
                    </td>
                  </tr>
                );
              })}


              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={colunas} className="px-4">
                    {temFiltro ? (
                      <EstadoVazio Icone={SearchX}
                        titulo="Nenhum lançamento com esses filtros neste mês."
                        dica="Ajuste a busca ou volte a ver o mês inteiro."
                        acao={
                          <Button variant="outline" size="sm" onClick={limparFiltros}>
                            <X size={14} aria-hidden /> Limpar filtros
                          </Button>
                        } />
                    ) : (
                      <EstadoVazio Icone={ListOrdered}
                        titulo="Nenhum lançamento com valor neste mês."
                        dica="Lance um pelo botão brilhante do canto ou pelo Novo lançamento aqui em cima." />
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-auto shrink-0 border-t border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5 txt-corpo text-muted-foreground">
            {/* uma linha é uma linha: o contador conta lançamentos, sem separar espécie.
                O par "conferidas · falta" saiu daqui em 12/08 junto com o resto da
                conferência: os números dela agora são as KPIs do alto da janela, e
                mantê-los também no rodapé de trás era a mesma conta em dois lugares. */}
            <span className="nums">
              {filtradas.length} {filtradas.length === 1 ? "registro" : "registros"}
              {temFiltro && ` de ${registrosDoMes.length} no mês`}
            </span>
            <LegendaNatureza />
            <span data-testid="totais-lancamentos" className="nums flex flex-wrap items-center gap-x-3">
              <span>entradas <b className="font-semibold text-positive">{fmtBRLcent(totais.ent)}</b></span>
              <span>saídas <b className="font-semibold text-negative">{fmtBRLcent(totais.sai)}</b></span>
              <span>líquido <b className={cn("font-semibold", totais.liquido >= 0 ? "text-positive" : "text-negative")}>{fmtBRLcent(totais.liquido)}</b></span>
            </span>
          </div>
          {filtradas.some(r => r.tipoRegistro === "transferencia") && (
            <p className="px-4 pb-2 text-right txt-secundario text-muted-foreground">
              Transferências movimentam as contas e não alteram o resultado.
            </p>
          )}
          {filtradas.length > 0 && (
            <div className="border-t border-border/60 px-4 py-2">
              <PaginacaoTabela
                totalItens={filtradas.length}
                pagina={paginaAtual}
                porPagina={porPagina}
                aoMudarPagina={setPagina}
                aoMudarPorPagina={(n) => { setPorPagina(n); setPagina(1); }}
                idPorPagina="lanc-por-pagina"
              />
            </div>
          )}
        </div>
      </div>
      )}

      {/* O EDITOR ÚNICO: o MESMO formulário do "+", aqui já expandido. Ele abre igual
          para os dois tipos de registro, e é a data que decide onde o lançamento vai
          morar quando o dono salvar. Nenhum texto daqui fala em "plano" nem em espécie. */}
      {editor && (
        <Sheet open onOpenChange={(o) => { if (!o) setEditor(null); }}>
          {/* o formulário inteiro rola dentro do miolo, e não do painel: assim a faixa
              com o wordmark fica parada no topo em vez de subir junto */}
          <GavetaDaCasa
            tamanho="padrao"
            marca="lançamento"
            classeDoMiolo="overflow-y-auto"
            vivo={editor.tipoRegistro === "transferencia" ? undefined : tipoEditor === "Entrada" ? "entrada" : "saida"}
          >
            <SheetHeader>
              <SheetTitle>{editor.transferencia ? "Editar transferência" : editor.alvo ? "Editar lançamento" : "Novo lançamento"}</SheetTitle>
              <SheetDescription>
                {editor.transferencia
                  ? "Escolha origem, destino, valor e data. Veja o efeito nas contas e no caixa, com saldos conhecidos antes e depois. Transferências em dólar ainda não são suportadas."
                  : editor.alvo
                  ? "Todos os campos do lançamento, inclusive o budget e como o valor se espalha pelos meses."
                  : "Escolha lançamento ou transferência. A data diz se já aconteceu ou se ainda vai acontecer."}
              </SheetDescription>
            </SheetHeader>
            <div className="mt-5">
              <SeletorTipoRegistro valor={editor.tipoRegistro} aoMudar={mudarTipoRegistro}
                bloqueado={!!editor.alvo || !!editor.transferencia} />
            </div>
            {editor.visitados.includes("lancamento") && <div className="mt-5" hidden={editor.tipoRegistro !== "lancamento"}>
              <FormLancamento
                key={editor.seq}
                inicial={editor.alvo}
                expandido
                aoMudarTipo={setTipoEditor}
                aoCancelar={() => setEditor(null)}
                aoSalvar={(g, criando) => {
                  salvarLancamento(g);
                  setEditor(null);
                  avisarLancamento(g, criando, false);
                }}
                // em série o painel continua aberto: aviso CURTO, que não cobre o
                // próximo. Rajada é coisa de lançamento novo: editando, ele não existe.
                aoSalvarENovo={editor.alvo ? undefined : (g) => {
                  salvarLancamento(g);
                  avisarLancamento(g, true, true);
                  return true;
                }}
              />
            </div>}
            {editor.visitados.includes("transferencia") && <div className="mt-5" hidden={editor.tipoRegistro !== "transferencia"}>
              <FormTransferencia inicial={editor.transferencia} focarValor={false}
                aoConcluir={() => setEditor(null)} aoCancelar={() => setEditor(null)} />
            </div>}
            {celular && (editor.alvo || editor.transferencia) && (
              <Button type="button" variant="ghost" onClick={excluirDoEditor}
                className="mt-6 min-h-11 w-full text-destructive hover:text-destructive">
                <Trash2 size={16} aria-hidden />
                {editor.transferencia ? "Excluir transferência" : "Excluir lançamento"}
              </Button>
            )}
          </GavetaDaCasa>
        </Sheet>
      )}

      {/* A REVISÃO POR CONTA CORRENTE: o fato que o extrato confirma, em lote e no ritmo
          dele. Só monta com conta cadastrada, que é o que garante que o painel sempre
          abre com uma conta possível para apontar. */}
      {contasAberto && correntes.length > 0 && (
        <RevisaoPorConta
          linhas={estado.linhas}
          contas={correntes}
          aoAplicar={aplicarContaEmLote}
          aoFechar={() => setContasAberto(false)}
        />
      )}

      {/* A LIXEIRA COM ESCOPO E PREVIEW: nunca mais apagar no escuro. Cada saída diz,
          em número, quantos meses ela zera e quanto dinheiro isso é; o padrão é
          preservar o passado e limpar daqui para a frente. */}
      <AlertDialog open={!!aRemover} onOpenChange={(o) => !o && setARemover(null)}>
        <AlertaDaCasa marca="lançamentos">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{aRemover?.descricao}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Escolha até onde a exclusão vai. Dá para desfazer logo depois pelo aviso que aparece
              no canto da tela, e a linha volta exatamente como estava.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {aRemover && (
            <div role="radiogroup" aria-label="até onde a exclusão vai" className="grid gap-2">
              {ESCOPOS.map(({ escopo: e, rotulo }) => (
                <OpcaoEscopo
                  key={e}
                  marcada={escopo === e}
                  rotulo={rotulo(mesLabel(estado, mesSel))}
                  impacto={textoDoImpacto(previaDaExclusao(aRemover, mesSel, e))}
                  aoEscolher={() => setEscopo(e)}
                />
              ))}
            </div>
          )}
          {aRemover && escopo === "adiante" && naturezaDaLinha(aRemover) === "recorrente" && (
            <p className="txt-corpo text-muted-foreground">
              A recorrência será encerrada. O histórico anterior permanece e ampliar o horizonte não volta a lançá-la.
              Para voltar a projetar, use Retomar recorrência no editor.
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarExclusao}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>

      <AlertDialog open={!!transferenciaARemover} onOpenChange={aberto => {
        if (!aberto) { setTransferenciaARemover(null); setErroExclusaoTransferencia(undefined); }
      }}>
        <AlertaDaCasa marca="lançamentos">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta transferência?</AlertDialogTitle>
            <AlertDialogDescription>
              {transferenciaARemover && `${transferenciaARemover.descricao}: ${fmtBRLcent(transferenciaARemover.transferencia.valor)} de ${transferenciaARemover.origem} para ${transferenciaARemover.destino}. `}
              A exclusão desfaz as duas pontas como uma única operação. O saldo total permanece igual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {erroExclusaoTransferencia && <p role="alert" className="txt-corpo text-destructive">{erroExclusaoTransferencia}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={e => { e.preventDefault(); excluirTransferencia(); }}>Excluir transferência</AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>

      <ConfirmacaoFaturaPaga
        estado={estado}
        alteracoes={confirmacaoDeValor?.alteracoes ?? []}
        aoCancelar={() => setConfirmacaoDeValor(null)}
        aoConfirmar={() => {
          if (!confirmacaoDeValor) return;
          const l = tudoDoMes.find(x => x.id === confirmacaoDeValor.id);
          if (!l) {
            setConfirmacaoDeValor(null);
            return;
          }
          const original: LancamentoEmEdicao = l.avulsa
            ? { avulsa: l.avulsa }
            : { linha: planoDe(l) as Linha };
          const atuais = faturasPagasAfetadas(
            estado, original, gravacaoDoValor(l, confirmacaoDeValor.valor),
          );
          if (JSON.stringify(atuais) !== JSON.stringify(confirmacaoDeValor.alteracoes)) {
            setConfirmacaoDeValor(atuais.length > 0
              ? { ...confirmacaoDeValor, alteracoes: atuais }
              : null);
            if (atuais.length > 0) return;
          }
          gravarValorAgora(l, confirmacaoDeValor.valor);
          setConfirmacaoDeValor(null);
        }}
      />

    </div>
  );
}
