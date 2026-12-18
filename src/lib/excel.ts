// EXPORT EXCEL v3 (decisão final do dono, 09/08): o CLONE da planilha de referência.
// A ordem, nas palavras dele: "o padrão de planilha que eu quero é esse, de forma
// resumida: Consolidado nesse mesmo layout e o Contas consolidado, 2 abas, depois uma
// de patrimônio só mostrando valores por conta e caixinhas, cabo".
//
// Três abas, então: Consolidado (fórmulas vivas SUMIFS lendo a aba Contas, no layout
// da planilha dele: Tipo oculto na A, Categoria na B, Vence na C, meses da coluna I em
// diante), Contas (a grade consolidada: uma linha por linha do plano E por avulsa, sem
// a coluna Tag, que a frente E aposentou, e com a coluna Dono) e Patrimônio (só
// valores: contas e caixinhas). As abas da v2 (Banco na vírgula, Conferência,
// Projeção) saíram; a conferência virou TESTE, não aba: a suíte recalcula TOTAL
// ENTRADAS - TOTAL SAÍDAS da própria estrutura e cobra o `resumoMes.sobra` ao centavo.
//
// Este módulo NÃO conhece a lib de planilha de propósito: ele devolve células,
// fórmulas, larguras E ESTILOS como dados, e quem converte em workbook é o adaptador
// (lib/excelWorkbook.ts), que importa o exceljs só na hora do download. Separar assim
// é o que permite testar endereçamento de fórmula ao caractere sem carregar parser.
//
// A REGRA DAS FÓRMULAS VIVAS continua a da v2: fato do motor sai como LITERAL; número
// DERIVADO sai como FÓRMULA referenciando as células que o compõem. Na v3 os derivados
// são os SUMIFS por Tipo+Categoria (e por Onde, nas faturas), os totais, o RESULTADO e
// o SALDO ACUMULADO encadeado. Entram como LITERAIS do motor, com comentário de célula
// explicando a conta, as três coisas que a grade sozinha não tem como derivar: o volta
// dos repasses (regra do realizado por familiar), a reserva de cada budget e o ajuste
// de fatura. Sem elas o RESULTADO não bateria com o app, e bater é o ponto do export.
//
// Fórmulas em nome canônico en-US com vírgula (SUM, SUMIFS, COUNTIF): o Excel pt-BR
// exibe SOMA/SOMASES/CONT.SE sozinho ao abrir o arquivo.
//
// ACABAMENTO 1:1 (v4, 09/08): o dono pôs o export do lado da planilha real e cobrou o
// que faltava. Tudo abaixo foi MEDIDO na referência com openpyxl, célula a célula, e
// declarado aqui como dado (ESTILOS): gridlines escondidas, horizonte COMPLETO (as
// colunas vão até totalMeses, não 12), Cambria no título, corpo grafite, bordas em
// três fios, alturas de linha, colunas A e D ocultas, autofiltro na grade, Consolidado
// em R$ SEM centavos (a máscara dela, com o escape dela) e a grade de Contas ordenada
// para o olho: plano por Tipo/Categoria/descrição e as avulsas num bloco próprio, com
// separador, por mês-alvo. O critério de aceite foi um comparador openpyxl referência
// x export: as diferenças que sobram são as decididas (nome do plano nos títulos,
// linhas extras de reserva/ajuste, Dono no lugar de Tag, 3 abas em vez de 9, chips de
// cartão coloridos).
//
// FORMATAÇÃO CONDICIONAL (v5, 10/08): o dono pôs o export do lado da planilha de novo
// e cobrou "as barras de progressão". Eram as regras CONDICIONAIS, que o comparador de
// estilo da v4 não media. As seis regras da referência foram extraídas com openpyxl
// (sqref, fórmula e dxf) e entram aqui como DADO (`condicionais` da aba), com os
// ranges adaptados às linhas reais de cada montagem: mês corrente aceso via TODAY()
// nos dois cabeçalhos, negativo em vermelho no RESULTADO/SALDO e na Sobra real,
// dataBar no bloco de faturas, zebra condicional das colunas fixas da grade e
// Entradas em verde.
//
// AS DUAS LENTES DO BUDGET (v6, 10/08), e é a razão de este cabeçalho existir. O dono
// comparou a planilha com a tela e perguntou por que setembro já aparecia com envelope
// consumido se ainda estamos em agosto. Ninguém estava errado: são DUAS JANELAS do
// mesmo evento, e o export vestia uma delas com o nome da outra.
//
//   Lente de CAIXA (mês de PAGAMENTO): sobra, saldo, curva, escada, faturas por cartão
//   e a RESERVA de envelope. A reserva de setembro é o "ainda cabem" do ciclo de
//   agosto, porque setembro é quem paga aquele ciclo.
//   Lente de ACOMPANHAMENTO (CICLO de uso): a barra e a manchete da tela de Budgets, o
//   donut de consumido e o bloco BUDGETS POR CICLO desta planilha.
//
// O caso que provou a régua, medido no arquivo dele: nos budgets de janela de cartão
// as duas lentes coincidem deslocadas de um mês (bateram ao centavo); num budget de
// janela CALENDÁRIO não coincidem, porque o mesmo ciclo se espalha por mais de um mês
// de fatura.
//
// A correção estrutural: as sete linhas "Reserva de budget: X" viraram UMA linha de
// caixa ("Reservas de budget"), com a decomposição por budget na nota da célula, e
// nasceu o bloco BUDGETS POR CICLO, que é a tela no papel: comprometido por fórmula
// MAX sobre gasto real e marcado, % do teto, barra travada no teto e o rodapé do
// "total consumido". Nenhuma conta de motor mudou: o RESULTADO segue batendo com o
// `resumoMes.sobra` ao centavo, e o teste de conferência é quem cobra isso.

import { Ajuste, AVULSAS, Budget, CONTA_CORRENTE, EstadoOutliers, Linha, TransferenciaInterna } from "@/types/outliers";
import {
  anoMes, catRepasses, diaDaData, ehEstornoEmCartao, escadaDeSaldos, familiarDaLinha, fmtBRL, mesLabel,
  resumoMes, valorEfetivo,
} from "@/lib/outliers";
import {
  consumoBudgetCicloAteHoje, consumoBudgetCicloPlano, consumoBudgetCicloRealizado,
  janelaDoCiclo, ReservaDeBudget, reservasDeBudgetsNoMes,
} from "@/lib/ciclo";
import { mesFechado } from "@/lib/fechamento";
import { avulsasDo, mesAlvoDaAvulsa } from "@/lib/avulsas";
import { saldoDaCaixinha } from "@/lib/caixinhas";
import { totaisDoPatrimonio } from "@/lib/patrimonio";
import { categoriasDoEstado } from "@/lib/categorias";
import { clarear, hexDaCor, TINTAS_BANCO, tintaSobre } from "@/lib/coresBancos";
import { deltaDaTransferenciaNoCaixa, transferenciasDo } from "@/lib/transferencias";

// ---------- a estrutura que o adaptador consome ----------

/**
 * A máscara de um número, por papel: `reais` é a DA REFERÊNCIA, R$ sem centavos com
 * vermelho no negativo e traço no zero (o Consolidado dela era assim, e o acabamento
 * 1:1 clona até o escape da máscara); `reaisCentavos` é a mesma com centavos, para o
 * Patrimônio, onde o dono confere saldo de conta na vírgula; `grade` é a sem R$ e COM
 * centavos das colunas de mês da aba Contas (onde a vírgula é validada, como na
 * referência); `dia` é o dia do mês sem zero à esquerda.
 */
export type FormatoNumero = "reais" | "reaisCentavos" | "grade" | "dia" | "pct";

export type CelulaExcel =
  | {
    t: "s"; v: string; negrito?: boolean; nota?: string;
    /** fonte própria da célula (o título é Cambria; o resto herda da linha/Calibri) */
    fonte?: string;
    tamanho?: number;
    /** tinta própria, `#RRGGBB`: título branco, subtítulo cinza, rótulo de seção azul */
    cor?: string;
  }
  | { t: "n"; v: number; fmt?: FormatoNumero; nota?: string }
  /** primeiro dia do mês, exibido mmm/aa: o cabeçalho de meses da referência é DATA */
  | { t: "d"; v: { ano: number; mes: number } }
  | { t: "f"; f: string; fmt?: FormatoNumero };

export type LinhaExcel = (CelulaExcel | null)[];

/** Um fio de borda horizontal, como medido na referência: estilo + cor. */
export interface EstiloBorda {
  estilo: "thin" | "medium" | "double";
  cor: string;
}

/**
 * O estilo de UMA linha, declarado por quem monta o conteúdo (é dado, não enfeite):
 * o adaptador pinta a linha inteira com `fundo`, escreve com `texto`/`fonte`/
 * `tamanho`, engrossa com `negrito`, traça `bordaCima`/`bordaBaixo` de ponta a ponta
 * e mede `altura`. Tudo veio MEDIDO da referência com openpyxl; nada aqui é gosto.
 *
 * `textoMeses` existe porque a referência escreve os VALORES da grade de Contas no
 * azul de dado (FF0000CC) enquanto os rótulos ficam no grafite; `fmtMeses` e
 * `fmtCols` existem porque a referência carrega a máscara na célula MESMO VAZIA (o
 * traço da máscara é o vazio dela), e célula sem máscara denunciaria o clone.
 *
 * No caso `cartao`, a célula de rótulo vira um chip com a COR CHEIA do banco
 * (`chip` + `chipTexto`) enquanto o resto da linha fica no tom suave derivado dela:
 * é a linha de fatura com a cara do cartão, mantida da v2 por ordem do dono (a
 * referência pintava essas linhas como zebra comum; a diferença é assumida).
 */
export interface EstiloLinha {
  tipo: "titulo" | "cabecalho" | "secao" | "dados" | "rodape" | "cartao";
  /** fundo da linha inteira, `#RRGGBB`; na zebra, só a linha pintada o declara */
  fundo?: string;
  /** tinta do texto da linha, `#RRGGBB`; ausente = a tinta padrão da planilha */
  texto?: string;
  /** tinta própria das colunas de mês (o azul de dado da grade de Contas) */
  textoMeses?: string;
  /** nome da fonte da linha; ausente = Calibri, o padrão da referência */
  fonte?: string;
  /** tamanho da fonte da linha; ausente = 11, o corpo da referência */
  tamanho?: number;
  negrito?: boolean;
  /** altura da linha em pontos; ausente = a altura padrão da planilha */
  altura?: number;
  bordaCima?: EstiloBorda;
  bordaBaixo?: EstiloBorda;
  /** máscara das colunas de mês da linha, aplicada MESMO na célula vazia */
  fmtMeses?: FormatoNumero;
  /** máscara por coluna (índice 0-based), aplicada mesmo na célula vazia */
  fmtCols?: Record<number, FormatoNumero>;
  /** só `cartao`: a cor cheia do banco na célula de rótulo... */
  chip?: string;
  /** ...e a tinta que enxerga em cima dela (branco no roxo Nubank, escuro no amarelo ML) */
  chipTexto?: string;
}

/**
 * AS TINTAS DA FORMATAÇÃO CONDICIONAL, medidas nos dxf da referência com openpyxl
 * (fill sólido carregando a cor no fgColor; fonte com cor e negrito): o amarelo do
 * mês corrente, o par vermelho do negativo, a zebra azulada das colunas fixas da
 * grade, o par verde das Entradas e o azul das barras de progressão. O azul da barra
 * é o MESMO nas faturas e nas barras de Metas do arquivo dela: é a cor de barra da
 * casa, e por isso as barras de reserva da extensão v5 também vestem ela (um roxo do
 * app seria uma cor que o arquivo de referência nunca teve).
 */
export const CORES_CONDICIONAL = {
  mesAtual: "#FFE699",
  negativoFundo: "#FDE4E4",
  negativoTexto: "#C00000",
  zebraFixas: "#F4F1EA",
  entradaFundo: "#DFF2E8",
  entradaTexto: "#0A6E51",
  barra: "#105369",
} as const;

/**
 * Uma regra de formatação condicional, declarada como DADO (o adaptador só
 * transcreve): `expressao` pinta quando a fórmula, relativa ao canto do range como o
 * Excel lê, dá verdadeiro; `celula` compara o valor da própria célula com `limite`;
 * `barra` é a barra de progressão (dataBar) da referência, sempre ancorada no ZERO,
 * como as duas famílias de barra do arquivo dela. Em `barra`, `teto` presente trava o
 * fim da escala naquele número (a barra da reserva vira "quanto do envelope resta");
 * ausente, manda o máximo do próprio intervalo, como no bloco de faturas. `ref`
 * aceita mais de um range separado por espaço: é o sqref do arquivo, e o vermelho de
 * negativo da referência usa exatamente essa forma dupla.
 */
export type CondicionalExcel =
  | { tipo: "expressao"; ref: string; formula: string; fundo: string; texto?: string; negrito?: boolean }
  | {
    tipo: "celula"; ref: string; operador: "menorQue"; limite: number;
    fundo?: string; texto?: string; negrito?: boolean;
  }
  | { tipo: "barra"; ref: string; cor: string; teto?: number };

export interface AbaExcel {
  nome: string;
  /**
   * Largura de cada coluna em caracteres; `null` = NÃO declarar largura (fica a
   * padrão do Excel). A referência só grava largura onde mexeu (A..D e I no
   * Consolidado; A..I nas Contas), e declarar o resto denunciaria o clone.
   */
  larguras: (number | null)[];
  /** índices 0-based das colunas OCULTAS (Tipo e a espaçadora D, como na referência) */
  ocultas?: number[];
  linhas: LinhaExcel[];
  /** paralelo a `linhas`, mantido em sincronia pelo `add` de `novaAba` */
  estilos: (EstiloLinha | null)[];
  /** painel congelado: quantas linhas de cima e colunas de rótulo ficam presas */
  congelar?: { linhas: number; colunas: number };
  /** range do autofiltro ("A4:H111" na referência de Contas); ausente = sem filtro */
  autofiltro?: string;
  /** regras condicionais na ordem de prioridade do Excel (a primeira é a mais forte) */
  condicionais?: CondicionalExcel[];
}

export interface PastaExcel {
  arquivo: string;
  abas: AbaExcel[];
}

/**
 * A PALETA DA REFERÊNCIA, medida no arquivo real com openpyxl: título azul-escuro,
 * cabeçalho azul, zebra quase branca, totais em cinza, o SALDO ACUMULADO no azul
 * claro, o corpo em grafite, os valores da grade no azul de dado e os dois fios
 * (o fino das linhas e o cinza dos totais). A v2 tinha uma paleta própria por bloco;
 * a v3+ veste a da planilha porque a ordem foi clonar o layout REAL. Só as faturas
 * continuam na cor do próprio cartão.
 */
export const CORES_EXPORT = {
  titulo: "#0B3C4D",
  cabecalho: "#105369",
  zebra: "#F7F7F5",
  total: "#F2F2F2",
  saldo: "#D9E8E2",
  /** o grafite do corpo (a referência escreve tudo nele, nunca no preto puro) */
  tinta: "#3F3F3F",
  /** o azul de dado dos valores da grade de Contas */
  tintaMeses: "#0000CC",
  /** o cinza dos subtítulos da linha 2 */
  subtitulo: "#8A8A8A",
  /** o fio fino sob cabeçalho de seção e cada linha de dados */
  fioDados: "#D6D5CE",
  /** o fio dos rodapés (fino em cima, duplo embaixo nos totais) */
  fioTotal: "#9A9A94",
} as const;

/** quanto de branco entra no tom suave da linha de fatura (a cor do banco, clareada) */
const BRANCO_NO_TOM_DO_BANCO = 0.88;

// Os FIOS medidos: o grosso azul abre seção e fecha cabeçalho; o fino acompanha cada
// linha de dados; o par fino-em-cima/duplo-embaixo fecha os totais, e o RESULTADO e o
// SALDO trocam o duplo por fino (é assim no arquivo dela, traço a traço).
const FIO_DADOS: EstiloBorda = { estilo: "thin", cor: CORES_EXPORT.fioDados };
const FIO_SECAO: EstiloBorda = { estilo: "medium", cor: CORES_EXPORT.titulo };
const FIO_TOTAL: EstiloBorda = { estilo: "thin", cor: CORES_EXPORT.fioTotal };
const FIO_FECHO: EstiloBorda = { estilo: "double", cor: CORES_EXPORT.fioTotal };

/**
 * OS ESTILOS DA REFERÊNCIA, um por papel de linha, todos medidos com openpyxl no
 * arquivo real (fill, fonte, tamanho, tinta, bordas, altura, máscara). Exportados
 * para a suíte cobrar o clone campo a campo sem manter uma segunda cópia dos números.
 *
 * Nos tipos `titulo` e `secao` a fonte especial mora na CÉLULA do rótulo (TIT/SEC), e
 * não na linha: na referência, B1 é Cambria branca mas A1/C1 seguem na fonte padrão,
 * e o rótulo de seção é o único texto azul da linha dele.
 */
export const ESTILOS = {
  titulo: { tipo: "titulo", fundo: CORES_EXPORT.titulo, altura: 30 },
  cabecalho: {
    tipo: "cabecalho", fundo: CORES_EXPORT.cabecalho, texto: "#FFFFFF", tamanho: 10.5,
    negrito: true, altura: 21.95, bordaBaixo: FIO_SECAO,
  },
  secao: { tipo: "secao", altura: 21, bordaCima: FIO_SECAO, bordaBaixo: FIO_DADOS },
  /** a seção da Visão real: só o fio de cima, sem altura própria (medido assim) */
  secaoAberta: { tipo: "secao", bordaCima: FIO_SECAO },
  dados: {
    tipo: "dados", texto: CORES_EXPORT.tinta, altura: 17.1, bordaBaixo: FIO_DADOS,
    fmtMeses: "reais", fmtCols: { 2: "dia" },
  },
  total: {
    tipo: "rodape", fundo: CORES_EXPORT.total, texto: "#000000", negrito: true,
    altura: 18.95, bordaCima: FIO_TOTAL, bordaBaixo: FIO_FECHO, fmtMeses: "reais",
  },
  resultado: {
    tipo: "rodape", fundo: CORES_EXPORT.total, texto: CORES_EXPORT.titulo,
    tamanho: 11.5, negrito: true, altura: 21.95, bordaCima: FIO_TOTAL,
    bordaBaixo: FIO_TOTAL, fmtMeses: "reais",
  },
  saldo: {
    tipo: "rodape", fundo: CORES_EXPORT.saldo, texto: CORES_EXPORT.titulo,
    tamanho: 11.5, negrito: true, altura: 21.95, bordaCima: FIO_TOTAL,
    bordaBaixo: FIO_TOTAL, fmtMeses: "reais",
  },
  /** a Sobra real: linha de dados com peso de total (azul, negrito, fecho duplo) */
  sobraReal: {
    tipo: "dados", texto: CORES_EXPORT.titulo, negrito: true, altura: 17.1,
    bordaCima: FIO_TOTAL, bordaBaixo: FIO_FECHO, fmtMeses: "reais", fmtCols: { 2: "dia" },
  },
  /** a grade de Contas: corpo 10,5 grafite, valores no azul de dado, Dia mascarado */
  dadosContas: {
    tipo: "dados", texto: CORES_EXPORT.tinta, textoMeses: CORES_EXPORT.tintaMeses,
    tamanho: 10.5, altura: 16.5, bordaBaixo: FIO_DADOS, fmtMeses: "grade",
    fmtCols: { 6: "dia" },
  },
  /** o Patrimônio herda o corpo das Contas, sem colunas de mês */
  dadosPatrimonio: {
    tipo: "dados", texto: CORES_EXPORT.tinta, tamanho: 10.5, altura: 16.5,
    bordaBaixo: FIO_DADOS,
  },
} as const satisfies Record<string, EstiloLinha>;

/** A linha de fatura com a cara do cartão: chip na cor cheia, dados no tom clareado. */
function estiloDoCartao(cor: string): EstiloLinha {
  // cartão com cor que ninguém sabe medir cai no tom neutro da casa (--bank-conta),
  // nunca numa cor inventada: regra de ouro das marcas (logosBancos) aplicada à tinta
  const hex = hexDaCor(cor) ?? TINTAS_BANCO.conta;
  return {
    ...ESTILOS.dados,
    tipo: "cartao",
    chip: hex,
    chipTexto: tintaSobre(hex),
    fundo: clarear(hex, BRANCO_NO_TOM_DO_BANCO),
  };
}

const T = (v: string, negrito = false): CelulaExcel => (negrito ? { t: "s", v, negrito: true } : { t: "s", v });
/** Rótulo com comentário de célula: é onde a linha literal explica a própria conta. */
const TN = (v: string, nota: string, negrito = false): CelulaExcel =>
  (negrito ? { t: "s", v, nota, negrito: true } : { t: "s", v, nota });
/** O título: Cambria 14 branca em negrito, SÓ na célula que carrega o texto (B1). */
const TIT = (v: string): CelulaExcel =>
  ({ t: "s", v, negrito: true, fonte: "Cambria", tamanho: 14, cor: "#FFFFFF" });
/** O subtítulo da linha 2: Calibri 9,5 no cinza da referência. */
const SUB = (v: string): CelulaExcel =>
  ({ t: "s", v, tamanho: 9.5, cor: CORES_EXPORT.subtitulo });
/** O rótulo de seção (ENTRADAS/SAÍDAS): Calibri 10 em negrito, no azul do título. */
const SEC = (v: string): CelulaExcel =>
  ({ t: "s", v, negrito: true, tamanho: 10, cor: CORES_EXPORT.titulo });
/** Dinheiro no formato da referência (R$ sem centavos, vermelho negativo, traço no zero). */
const R = (v: number): CelulaExcel => ({ t: "n", v, fmt: "reais" });
/** Dinheiro com centavos (o Patrimônio, onde o dono confere saldo na vírgula). */
const RC = (v: number): CelulaExcel => ({ t: "n", v, fmt: "reaisCentavos" });
/** Dinheiro da grade de Contas: com centavos e sem o R$ (como a referência fazia). */
const G = (v: number): CelulaExcel => ({ t: "n", v, fmt: "grade" });
const DIA = (v: number): CelulaExcel => ({ t: "n", v, fmt: "dia" });
const F = (f: string): CelulaExcel => ({ t: "f", f, fmt: "reais" });

/** Dinheiro com nota na própria célula (a decomposição que não cabe no rótulo). */
const RN = (v: number, nota: string): CelulaExcel => ({ t: "n", v, fmt: "reais", nota });

/** Percentual por fórmula: o Excel guarda fração e a máscara `0.0%` mostra o teto comido. */
const FP = (f: string): CelulaExcel => ({ t: "f", f, fmt: "pct" });
/** Fórmula com centavos: o SUM das caixinhas do Patrimônio. */
const FC = (f: string): CelulaExcel => ({ t: "f", f, fmt: "reaisCentavos" });
/** Fórmula que NÃO é dinheiro (o COUNTIF de parcelas restantes): sem máscara. */
const FN = (f: string): CelulaExcel => ({ t: "f", f });
const MES = (v: { ano: number; mes: number }): CelulaExcel => ({ t: "d", v });
/** Grade imprime vazio no lugar do zero, como as células vazias da planilha. */
const reaisOuVazio = (v: number): CelulaExcel | null => (v ? R(v) : null);
const gradeOuVazio = (v: number): CelulaExcel | null => (v ? G(v) : null);

/** 0 vira "A", 25 vira "Z", 26 vira "AA": a coluna no endereço de célula do Excel. */
export function colunaExcel(i: number): string {
  let s = "";
  for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
  return s;
}

/**
 * A primeira coluna de mês é a I (índice 8) nas DUAS grades, porque era assim na
 * referência: com as colunas alinhadas, o SUMIFS do Consolidado lê `Contas!I:I` para
 * o mesmo mês que a própria coluna I dele mostra, e a fórmula fica auditável a olho.
 */
export const COL_MES0 = 8;

/**
 * Número embutido em fórmula (o saldo que entra no SALDO ACUMULADO): arredondado ao
 * centavo antes de virar texto, para ruído de float não vazar para dentro do Excel.
 */
const numExcel = (v: number): string => String(Math.round(v * 100) / 100);

/**
 * Uma aba em construção: `add` empurra a linha COM o estilo dela e devolve o NÚMERO
 * DE LINHA DO EXCEL (1-based), que é o que as fórmulas referenciam. Guardar esse
 * número na hora do push é o que impede o off-by-one clássico de montar fórmula
 * contando linhas de cabeça; empurrar linha e estilo no mesmo gesto é o que impede
 * os dois arrays paralelos de saírem de fase.
 *
 * `dado(base)` veste a linha de dados que está PRESTES a entrar: linha PAR do Excel
 * ganha a zebra, ímpar fica lisa. A regra é por PARIDADE GLOBAL, não por posição no
 * bloco: medido na referência (r8, r14 e r16 pintadas; r7 e r13 lisas; e o bloco de
 * faturas ABRE pintado em r42, o que enterra a hipótese de "alterna dentro do bloco").
 */
function novaAba(nome: string, larguras: (number | null)[], congelar?: { linhas: number; colunas: number }) {
  const aba: AbaExcel = { nome, larguras, linhas: [], estilos: [], ...(congelar ? { congelar } : {}) };
  const add = (l: LinhaExcel, e: EstiloLinha | null = null): number => {
    aba.estilos.push(e);
    return aba.linhas.push(l);
  };
  const dado = (base: EstiloLinha): EstiloLinha =>
    ((aba.linhas.length + 1) % 2 === 0 ? { ...base, fundo: CORES_EXPORT.zebra } : base);
  return { aba, add, dado };
}

/** Uma linha do Consolidado: rótulos à esquerda, vazio até a coluna I, meses depois. */
function lin(rotulos: (CelulaExcel | null)[], porMes: (CelulaExcel | null)[]): LinhaExcel {
  const l = [...rotulos];
  while (l.length < COL_MES0) l.push(null);
  return [...l, ...porMes];
}

// ---------- nome do plano, slug e janela ----------

/** O mesmo fallback da barra lateral (MainLayout): plano sem nome não vira "outliers". */
export const NOME_PADRAO_DO_PLANO = "Plano sem nome";

export function nomeDoPlano(estado: EstadoOutliers): string {
  return (estado.config.nome ?? "").trim() || NOME_PADRAO_DO_PLANO;
}

/** "Orçamento São João" vira "orcamento-sao-joao": minúsculas, sem acento, hífens. */
export function slugDoPlano(nome: string): string {
  const s = nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "plano";
}

/** `<slug-do-plano>-validacao-AAAA-MM.xlsx`, com AAAA-MM do dia da geração. */
export function nomeDoArquivoExcel(estado: EstadoOutliers, hoje: Date): string {
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  return `${slugDoPlano(nomeDoPlano(estado))}-validacao-${hoje.getFullYear()}-${mes}.xlsx`;
}

export interface JanelaExport {
  /** índice do primeiro mês exportado (o mês de hoje, preso ao horizonte) */
  ini: number;
  /** quantos meses saem: até o FIM do horizonte do plano, como a referência */
  n: number;
}

/**
 * A janela das grades: do mês corrente até o FIM do horizonte (a referência ia até a
 * última coluna do plano dela, e cortar em 12 escondia o resto da projeção). É a
 * MESMA conta de `offsetMesHoje` (lib/outliers), com o relógio INJETADO: o motor lê
 * a parede, e um export precisa ser determinístico nos testes.
 */
export function janelaDoExport(estado: EstadoOutliers, hoje: Date): JanelaExport {
  const { mesZero, totalMeses } = estado.config;
  const off = hoje.getFullYear() * 12 + hoje.getMonth() - (mesZero.ano * 12 + mesZero.mes - 1);
  const ini = Math.min(Math.max(off, 0), totalMeses - 1);
  return { ini, n: totalMeses - ini };
}

/**
 * O mês que CONTÉM o relógio, ou null quando ele está fora do horizonte (plano que
 * ainda vai começar, ou já vencido). É a conta de `janelaDoExport` SEM o clamp, e a
 * diferença importa: só o ciclo corrente tem "marcado até hoje" e gasto real; nos
 * demais, o que existe é plano. Com o clamp, um plano futuro mostraria o primeiro mês
 * como se ele estivesse em curso.
 */
export function mesCorrenteDoExport(estado: EstadoOutliers, hoje: Date): number | null {
  const { mesZero, totalMeses } = estado.config;
  const off = hoje.getFullYear() * 12 + hoje.getMonth() - (mesZero.ano * 12 + mesZero.mes - 1);
  return off >= 0 && off < totalMeses ? off : null;
}

/** O relógio do export em ISO local: o motor do ciclo cobra a data como string. */
function isoDoDia(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------- pedaços compartilhados ----------

function categoriaDoAjuste(estado: EstadoOutliers, ajuste: Ajuste): string {
  // Ajuste financeiro é caixa próprio, mesmo quando a nota usa a categoria de
  // repasse. A classificação auxiliar evita que a Visão real o subtraia como dívida
  // da família; a categoria original permanece na nota da linha exportada.
  return ajuste.categoria === catRepasses(estado)
    ? "Ajustes de lançamento (repasses)" : ajuste.categoria ?? "";
}

/** Saldo que entra no primeiro mês da janela: o degrau anterior da escada, ou o inicial do plano. */
function saldoQueEntra(estado: EstadoOutliers, ini: number): number {
  return ini > 0 ? escadaDeSaldos(estado)[ini - 1] : estado.config.saldoInicial;
}

/**
 * As categorias do bloco ENTRADAS: as das linhas que o motor conta em `ent` (Entrada
 * sem papel de repasse e sem familiar; essas duas correm no bloco da família, como no
 * `resumoMes`). A linha da categoria de repasse NÃO sai daqui: no Consolidado ela é
 * LITERAL com o volta do motor, porque SUMIFS nenhum sabe a regra do realizado.
 */
function categoriasDeEntrada(estado: EstadoOutliers, catRep: string): string[] {
  const usadas = new Set<string>();
  for (const l of estado.linhas) {
    if (l.tipo !== "Entrada" || l.categoria === catRep || ehEstornoEmCartao(estado, l)) continue;
    if (familiarDaLinha(estado, l) !== undefined) continue;
    usadas.add(l.categoria);
  }
  for (const ex of Object.values(estado.execucoes)) for (const a of ex.ajustes) {
    if (a.tipo === "lancamento" && a.valor > 0) usadas.add(categoriaDoAjuste(estado, a));
  }
  return emOrdemDaLista(estado, usadas);
}

/**
 * As categorias do bloco SAÍDAS: a de repasse PRIMEIRO e sempre (a referência abria o
 * bloco com ela, e a Visão real referencia essa linha por endereço), depois as usadas
 * por linha de saída ou por avulsa. Avulsa sem categoria pesa em "Avulsas", a mesma
 * régua do `resumoMes`.
 */
function categoriasDeSaida(estado: EstadoOutliers, catRep: string): string[] {
  const usadas = new Set<string>();
  for (const l of estado.linhas) {
    if (l.tipo === "Saida" || ehEstornoEmCartao(estado, l)) usadas.add(l.categoria);
  }
  for (const a of avulsasDo(estado)) usadas.add(a.categoria ?? AVULSAS);
  for (const ex of Object.values(estado.execucoes)) for (const a of ex.ajustes) {
    if (a.tipo === "lancamento" && a.valor < 0) usadas.add(categoriaDoAjuste(estado, a));
  }
  usadas.delete(catRep);
  return [catRep, ...emOrdemDaLista(estado, usadas)];
}

/**
 * Ordena pelo mesmo dropdown que o dono vê (`categoriasDoEstado`): a lista escolhida
 * primeiro, na ordem dela, e as categorias fora da lista (a "Avulsas" sintética, por
 * exemplo) depois, na ordem em que apareceram.
 */
function emOrdemDaLista(estado: EstadoOutliers, usadas: Set<string>): string[] {
  const ordenadas: string[] = [];
  for (const c of categoriasDoEstado(estado)) if (usadas.delete(c)) ordenadas.push(c);
  return [...ordenadas, ...usadas];
}

/**
 * O MÊS CORRENTE ACESO no cabeçalho, vivo via TODAY(): a regra da referência compara
 * ano e mês da DATA da linha 4 com o dia em que o arquivo for ABERTO, então a coluna
 * acesa acompanha o calendário sozinha, sem regerar o export. O `I$4` é relativo à
 * primeira célula do range (o Excel desloca a coluna ao varrer), e vale nas duas
 * grades porque ambas põem o cabeçalho na linha 4 com meses a partir da coluna I.
 */
const FORMULA_MES_CORRENTE = "AND(YEAR(I$4)=YEAR(TODAY()),MONTH(I$4)=MONTH(TODAY()))";

// ---------- aba 1: Consolidado (o layout da referência, com as fórmulas vivas) ----------

const NOTA_REPASSES_VOLTAM =
  "Literal do motor (repassesQueVoltamNoMes): por familiar vale recebido + MAX(0, devido - recebido), "
  + "com o Pix real substituindo o esperado; devolução órfã vale só em mês sem espelho. "
  + "É literal porque SUMIFS nenhum sabe essa regra, e é ela que faz o RESULTADO bater com o app.";

const NOTA_AJUSTE =
  "Literal do motor (resumoMes.ajusteFatura): fatura paga com valor real diferente da prevista. "
  + "A diferença pesa nas saídas do mês do pagamento, como o app cobra.";

const NOTA_SEM_ONDE =
  "Reserva de envelope e ajuste de fatura não têm 'Onde': entram aqui para o TOTAL do bloco "
  + "conferir com TOTAL SAÍDAS, como na planilha de referência.";

/**
 * A DECOMPOSIÇÃO DA LINHA ÚNICA DE RESERVAS (spec de 10/08, opção A do dono). Sete
 * linhas "Reserva de budget: X" no bloco de SAÍDAS faziam ele ler CAIXA achando que
 * era acompanhamento de envelope, e as duas coisas medem janelas diferentes: o caixa
 * pergunta QUANDO O DINHEIRO SAI, a tela de Budgets pergunta QUANDO VOCÊ CONSUMIU.
 * O caixa fica numa linha só, a conta por budget mora nesta nota, e o acompanhamento
 * ganhou bloco próprio (BUDGETS POR CICLO), com a mesma régua da tela.
 */
function notaDasReservas(itens: ReservaDeBudget[], rotuloDoMes: string): string {
  const porBudget = itens.map(x => `  ${x.budget.nome}: ${fmtBRL(x.valor)}`).join("\n");
  return `Reservas de ${rotuloDoMes}, por budget:\n${porBudget}\n\n`
    + "Literal do motor (reservasDeBudgetsNoMes): residual do teto menos compromissos "
    + "da mesma janela de consumo, inclusive caixa, cartão e ajustes de saída. "
    + "LENTE DE CAIXA: reserva no mês de pagamento dessa janela. "
    + "Ciclo de cartão completo reserva o pagamento no mês seguinte; calendário reserva o próprio mês. "
    + "Janela encerrada libera o residual, mantendo compras e pagamentos conhecidos. "
    + "Créditos não recompõem budget nem aumentam a reserva. Para acompanhar envelope, "
    + "olhe o bloco BUDGETS POR CICLO, abaixo. "
    + "O traço é envelope esgotado ou estourado em mês vivo; mês fechado fica VAZIO, sem "
    + "reserva (a sobra do envelope reverte no fechamento).";
}

/**
 * A nota do bloco por ciclo: a régua da tela, dita por extenso na primeira célula de
 * cada budget, com a janela que aquele budget mede (calendário ou a do cartão).
 */
function notaDoCiclo(b: Budget, rotuloDaJanela: string): string {
  return `${b.nome}: janela ${rotuloDaJanela}, teto ${fmtBRL(b.teto)}.\n\n`
    + "LENTE DE ACOMPANHAMENTO, a mesma da tela de Budgets: comprometido = MAX(gasto real, "
    + "marcado no ciclo). No mês do ciclo corrente vale o marcado ATÉ HOJE; nos ciclos "
    + "futuros vale só o plano recorrente já vinculado ao budget, porque despesa pontual "
    + "de um mês que não chegou não existe. O alarme do app continua sendo o gasto real.";
}

function abaConsolidado(estado: EstadoOutliers, j: JanelaExport, hoje: Date): AbaExcel {
  const meses = Array.from({ length: j.n }, (_, k) => j.ini + k);
  const col = (k: number) => colunaExcel(COL_MES0 + k);
  // freeze em I6, colunas A (Tipo) e D (espaçadora de 2) ocultas, largura só onde a
  // referência declarou (A..D, I): exatamente como o arquivo real veio no openpyxl
  const { aba, add, dado } = novaAba("Consolidado",
    [8, 30, 8, 2, null, null, null, null, ...meses.map((_, k) => (k === 0 ? 12.43 : null))],
    { linhas: 5, colunas: COL_MES0 });
  aba.ocultas = [0, 3];
  const catRep = catRepasses(estado);
  const resumos = meses.map(mi => resumoMes(estado, mi));
  const reservas = meses.map(mi => reservasDeBudgetsNoMes(estado, mi));

  add([null, TIT(`${nomeDoPlano(estado)}: fluxo mensal, 100% fórmulas`)], ESTILOS.titulo);
  add([null, SUB("100% fórmulas, não digite aqui. Fonte: aba Contas. Gerado do app, fotografia somente leitura.")]);
  add([]);
  // a coluna A (Tipo) fica oculta e a referência nem a rotula: o cabeçalho dela é vazio
  add(lin([null, T("Categoria", true), T("Vence", true)],
    meses.map(mi => MES(anoMes(estado, mi)))), ESTILOS.cabecalho);
  add([]);

  // o SUMIFS da referência, célula a célula: critérios são o Tipo (coluna B da aba
  // Contas) e a Categoria (coluna C), lidos da PRÓPRIA linha ($A e $B), para o dono
  // auditar trocando o rótulo e vendo a soma acompanhar
  const sumifs = (r: number) => meses.map((_, k) => {
    const c = col(k);
    return F(`SUMIFS(Contas!${c}:${c},Contas!$B:$B,$A${r},Contas!$C:$C,$B${r})`);
  });

  add([null, SEC("ENTRADAS")], ESTILOS.secao);
  const rEnt0 = aba.linhas.length + 1;
  for (const cat of categoriasDeEntrada(estado, catRep)) {
    const r = aba.linhas.length + 1;
    add(lin([T("Entrada"), T(cat)], sumifs(r)), dado(ESTILOS.dados));
  }
  const rRepEntra = add(lin([T("Entrada"), TN(catRep, NOTA_REPASSES_VOLTAM)],
    meses.map((_, k) => reaisOuVazio(resumos[k].repEntra))), dado(ESTILOS.dados));
  const rTotEnt = add(lin([null, T("TOTAL ENTRADAS", true)],
    meses.map((_, k) => F(`SUM(${col(k)}${rEnt0}:${col(k)}${rRepEntra})`))), ESTILOS.total);
  add([]);

  // SAÍDAS: as categorias por SUMIFS (grade cobre plano E avulsas, que são linhas da
  // aba Contas) e, coladas no fim do bloco, as linhas LITERAIS que fazem o RESULTADO
  // fechar com o motor: reserva por budget e ajuste de fatura
  add([null, SEC("SAÍDAS")], ESTILOS.secao);
  const rSai0 = aba.linhas.length + 1;
  for (const cat of categoriasDeSaida(estado, catRep)) {
    const r = aba.linhas.length + 1;
    add(lin([T("Saída"), T(cat)], sumifs(r)), dado(ESTILOS.dados));
  }
  // A LINHA ÚNICA DE CAIXA RESERVADO (spec de 10/08). Vazio e traço contam histórias
  // DIFERENTES: mês fechado fica em branco, não há reserva (a sobra reverteu no
  // fechamento); mês vivo com todos os envelopes esgotados escreve o ZERO, para a
  // máscara imprimir o traço. A decomposição por budget vai na nota de cada mês.
  const fechado = meses.map(mi => mesFechado(estado, mi));
  const rRes0 = add(lin([T("Saída"), T("Reservas de budget (o caixa guarda dos tetos)")],
    meses.map((_, k) => {
      const total = reservas[k].reduce((s, x) => s + x.valor, 0);
      if (!total && fechado[k]) return null;
      return RN(total, notaDasReservas(reservas[k], mesLabel(estado, meses[k])));
    })),
  dado(ESTILOS.dados));
  const rAjuste = add(lin([T("Saída"), TN("Ajuste de fatura (pago vs previsto)", NOTA_AJUSTE)],
    meses.map((_, k) => reaisOuVazio(resumos[k].ajusteFatura))), dado(ESTILOS.dados));
  const rTotSai = add(lin([null, T("TOTAL SAÍDAS", true)],
    meses.map((_, k) => F(`SUM(${col(k)}${rSai0}:${col(k)}${rAjuste})`))), ESTILOS.total);
  add([]);

  const rResultado = add(lin([null, T("RESULTADO DO MÊS", true)],
    meses.map((_, k) => F(`${col(k)}${rTotEnt}-${col(k)}${rTotSai}`))), ESTILOS.resultado);
  // o SALDO ACUMULADO da referência: primeiro mês = saldo que entra + resultado, os
  // demais encadeiam no anterior. Movimento de caixinha fica de fora de propósito (a
  // planilha não tinha o conceito); a régua de caixa com caixinhas vive no app.
  const entra = saldoQueEntra(estado, j.ini);
  const notaSaldo = "Encadeado como a planilha: primeiro mês = "
    + `${j.ini > 0 ? "o fim do mês anterior na escada do app" : "o saldo inicial do plano"} `
    + `(${fmtBRL(entra)}) + RESULTADO; depois, saldo anterior + RESULTADO. `
    + "Movimento de caixinha não entra nesta linha.";
  const rSaldo = aba.linhas.length + 1;
  add(lin([null, TN("SALDO ACUMULADO", notaSaldo, true)],
    meses.map((_, k) => (k === 0
      ? F(`${numExcel(entra)}+${col(0)}${rResultado}`)
      : F(`${col(k - 1)}${rSaldo}+${col(k)}${rResultado}`)))), ESTILOS.saldo);
  add([]);

  add([null, SEC("Visão real (sem repasses de família):")], ESTILOS.secaoAberta);
  const rEntReais = add(lin([null, T("Entradas reais")],
    meses.map((_, k) => F(`${col(k)}${rTotEnt}-${col(k)}${rRepEntra}`))), dado(ESTILOS.dados));
  const rSaiReais = add(lin([null, T("Saídas reais")],
    meses.map((_, k) => F(`${col(k)}${rTotSai}-${col(k)}${rSai0}`))), dado(ESTILOS.dados));
  const rSobraReal = add(lin([null, T("Sobra real")],
    meses.map((_, k) => F(`${col(k)}${rEntReais}-${col(k)}${rSaiReais}`))), ESTILOS.sobraReal);
  add([]);

  // FATURAS POR CARTÃO: o SUMIFS por 'Onde' da referência, com o segundo critério
  // Tipo = Saída, incluindo estorno com valor negativo na base. O Vence é o do cadastro do cartão,
  // literal: a referência buscava numa aba Config que a nossa pasta não tem. O 💳 do
  // rótulo é conteúdo de arquivo clonado da referência, nunca DOM do app.
  add([null, SEC("💳 FATURAS POR CARTÃO (por 'Onde')")], ESTILOS.secao);
  const rFat0 = aba.linhas.length + 1;
  for (const c of estado.cartoes) {
    const r = aba.linhas.length + 1;
    add(lin([null, T(c.nome), c.vence === undefined ? null : DIA(c.vence)],
      meses.map((_, k) => {
        const cM = col(k);
        return F(`SUMIFS(Contas!${cM}:${cM},Contas!$F:$F,$B${r},Contas!$B:$B,"Saída")`);
      })), estiloDoCartao(c.cor));
  }
  add(lin([null, T("Conta Corrente (avulsas)")],
    meses.map((_, k) => {
      const cM = col(k);
      return F(`SUMIFS(Contas!${cM}:${cM},Contas!$F:$F,"${CONTA_CORRENTE}",Contas!$B:$B,"Saída")`);
    })), dado(ESTILOS.dados));
  const rFatExtras = add(lin([null, TN("Reservas de budget e ajuste (sem 'Onde')", NOTA_SEM_ONDE)],
    meses.map((_, k) => F(`SUM(${col(k)}${rRes0}:${col(k)}${rAjuste})`))), dado(ESTILOS.dados));
  // o rótulo abreviado ("c/") é o da referência, ao caractere
  add(lin([null, T("TOTAL (confere c/ TOTAL SAÍDAS)", true)],
    meses.map((_, k) => F(`SUM(${col(k)}${rFat0}:${col(k)}${rFatExtras})`))), ESTILOS.total);
  add([]);

  // BUDGETS POR CICLO: a lente que faltava no papel (spec de 10/08, depois de o dono
  // comparar a planilha com a tela e perguntar por que setembro já aparecia consumida).
  // Aqui a coluna é o MÊS DO CICLO, não o mês de pagamento: é a régua da tela de
  // Budgets, e por isso a coluna do ciclo corrente bate com ela AO CENTAVO. Ciclo
  // futuro mostra só o plano recorrente já vinculado ao budget: pontual de um mês que
  // não chegou não existe, e fingir que existe encheria envelope com adivinhação.
  const miCorrente = mesCorrenteDoExport(estado, hoje);
  const hojeIso = isoDoDia(hoje);
  add([null, SEC("BUDGETS POR CICLO (a régua da tela de Budgets)")], ESTILOS.secao);
  const barrasDoCiclo: CondicionalExcel[] = [];
  const linhasDeGastoReal: number[] = [];
  for (const b of estado.budgets) {
    const rComp = aba.linhas.length + 1;
    const rGasto = rComp + 1;
    const rMarcado = rComp + 2;
    linhasDeGastoReal.push(rGasto);
    const corrente = (k: number) => meses[k] === miCorrente;
    // comprometido por FÓRMULA, referindo as duas linhas de baixo: é o MAX da tela,
    // auditável na própria planilha, e não um número que o dono tem que acreditar
    add(lin([null, TN(b.nome, notaDoCiclo(b, janelaDoCiclo(estado, b, meses[0]).rotulo), true)],
      meses.map((_, k) => F(`MAX(${col(k)}${rGasto},${col(k)}${rMarcado})`))), dado(ESTILOS.dados));
    add(lin([null, T("gasto real")],
      meses.map((_, k) => (corrente(k)
        ? reaisOuVazio(consumoBudgetCicloRealizado(estado, b, meses[k], hojeIso))
        : null))), dado(ESTILOS.dados));
    add(lin([null, T("marcado no ciclo")],
      meses.map((_, k) => reaisOuVazio(corrente(k)
        ? consumoBudgetCicloAteHoje(estado, b, meses[k], hojeIso)
        : consumoBudgetCicloPlano(estado, b, meses[k])))), dado(ESTILOS.dados));
    add(lin([null, T(`% do teto (${fmtBRL(b.teto)})`)],
      meses.map((_, k) => (b.teto > 0
        ? FP(`IF(${col(k)}${rComp}=0,0,${col(k)}${rComp}/${numExcel(b.teto)})`)
        : null))), dado(ESTILOS.dados));
    // a barra mede contra o TETO daquele budget, nunca contra o maior mês da linha:
    // é o mesmo fim de régua da barra do app (gradient no adaptador, senão o Excel
    // recusa a sheet, bug caçado em 10/08)
    barrasDoCiclo.push({
      tipo: "barra", ref: `I${rComp}:${colunaExcel(COL_MES0 + j.n - 1)}${rComp}`,
      cor: CORES_CONDICIONAL.barra, teto: Math.max(b.teto, 0),
    });
  }
  // o rodapé da tela de Budgets, com as mesmas palavras dela: só o que de fato aconteceu
  add(lin([null, T("Total consumido no ciclo (só o que de fato aconteceu)", true)],
    meses.map((_, k) => (linhasDeGastoReal.length
      ? F(`SUM(${linhasDeGastoReal.map(r => `${col(k)}${r}`).join(",")})`)
      : null))), ESTILOS.total);

  // A CONDICIONAL da referência com os ranges nas linhas REAIS desta montagem: o mês
  // corrente no cabeçalho, o vermelho de negativo no par RESULTADO/SALDO e na Sobra
  // real (o sqref DUPLO dela, "I33:BI34 I39:BI39" no arquivo) e a barra de progressão
  // no bloco de faturas inteiro MENOS o TOTAL, que é o que o I42:BI51 dela cobre
  // (cartões e Conta Corrente; a nossa linha de reservas/ajuste entra porque é linha
  // de dados do bloco, e barra em cima de total compararia soma com parcela).
  const colFim = col(j.n - 1);
  // As barras que a v5 pendurava nas sete linhas de reserva MORRERAM com elas: reserva
  // é caixa, e barra de progressão ali convidava a ler envelope na régua errada. A
  // leitura por envelope agora vive no bloco por ciclo, com uma barra por budget.
  aba.condicionais = [
    { tipo: "expressao", ref: `I4:${colFim}4`, formula: FORMULA_MES_CORRENTE,
      fundo: CORES_CONDICIONAL.mesAtual },
    { tipo: "celula", operador: "menorQue", limite: 0,
      ref: `I${rResultado}:${colFim}${rSaldo} I${rSobraReal}:${colFim}${rSobraReal}`,
      fundo: CORES_CONDICIONAL.negativoFundo, texto: CORES_CONDICIONAL.negativoTexto,
      negrito: true },
    { tipo: "barra", ref: `I${rFat0}:${colFim}${rFatExtras}`, cor: CORES_CONDICIONAL.barra },
    ...barrasDoCiclo,
  ];
  return aba;
}

// ---------- aba 2: Contas (a grade consolidada que alimenta os SUMIFS) ----------

/**
 * A ordem de leitura da grade (punch list 09/08, item do dono que não achava a
 * Panetteria de setembro): Entrada antes de Saída, depois a categoria NA ORDEM DO
 * DROPDOWN (a mesma do bloco de SAÍDAS do Consolidado, para as duas abas contarem a
 * mesma história), e o desempate pela descrição. A ordem crua do estado é ordem de
 * digitação, que ninguém consulta. Sort estável: empate total preserva o estado.
 */
function linhasEmOrdemDeLeitura(estado: EstadoOutliers): Linha[] {
  const ordem = new Map(categoriasDoEstado(estado).map((c, i) => [c, i]));
  const posicao = (cat: string) => ordem.get(cat) ?? Number.MAX_SAFE_INTEGER;
  return [...estado.linhas].sort((a, b) =>
    (a.tipo === "Entrada" ? 0 : 1) - (b.tipo === "Entrada" ? 0 : 1)
    || posicao(a.categoria) - posicao(b.categoria)
    || a.descricao.localeCompare(b.descricao, "pt-BR"));
}

function abaContas(estado: EstadoOutliers, j: JanelaExport): AbaExcel {
  const meses = Array.from({ length: j.n }, (_, k) => j.ini + k);
  // freeze em I5 e as larguras MEDIDAS da referência (A..I; dos meses, só a I é
  // declarada, o resto fica na largura padrão, como no arquivo dela)
  const { aba, add, dado } = novaAba("Contas",
    [4.43, 10, 18.43, 14, 44, 15.43, 6, 9, ...meses.map((_, k) => (k === 0 ? 11.43 : null))],
    { linhas: 4, colunas: COL_MES0 });
  add([null, TIT(`${nomeDoPlano(estado)}: Contas (valores em R$; créditos no cartão reduzem as saídas)`)], ESTILOS.titulo);
  // a referência dizia "digite à vontade"; a nossa é fotografia, e avisa. O subtítulo
  // desta aba é Arial 9 no cinza dela; o A2 vazio com a fonte do Consolidado clona um
  // resíduo de formatação do arquivo real (o comparador openpyxl lê célula a célula)
  add([{ t: "s", v: "", tamanho: 9.5, cor: CORES_EXPORT.subtitulo },
    { t: "s", v: "Gerado do app, fotografia somente leitura. Cada valor pesa no mês da coluna (cartão = mês-fatura).",
      fonte: "Arial", tamanho: 9, cor: "#808080" }]);
  add([]);
  // o cabeçalho da referência (com o glifo ⚠ da flag) SEM a coluna Tag, aposentada
  // na frente E, e COM a Dono no lugar; ⚠ é conteúdo de arquivo, nunca DOM do app
  add([T("⚠", true), T("Tipo", true), T("Categoria", true), T("Dono", true), T("Descrição", true),
    T("Onde", true), T("Dia", true), T("Parc. rest.", true),
    ...meses.map(mi => MES(anoMes(estado, mi)))], ESTILOS.cabecalho);

  const colFim = colunaExcel(COL_MES0 + j.n - 1);
  // o "Parc. rest." VIVO da referência, com o range cobrindo o horizonte exportado
  const parcRest = (r: number) => FN(`COUNTIF(I${r}:${colFim}${r},">0")`);

  // o valor de cada mês é o EFETIVO do motor (tick com valor real manda sobre o
  // plano): a grade é a fonte dos SUMIFS, e qualquer outra régua aqui faria o
  // RESULTADO do Consolidado descolar do `resumoMes`
  for (const l of linhasEmOrdemDeLeitura(estado)) {
    const r = aba.linhas.length + 1;
    const estorno = ehEstornoEmCartao(estado, l);
    // CON-009: excluir apenas a categoria do bloco não basta quando a renda própria
    // compartilha essa categoria. O tipo da BASE separa o repasse, sem apagar seu rastro.
    const familiar = l.tipo === "Entrada"
      && (l.categoria === catRepasses(estado) || familiarDaLinha(estado, l) !== undefined);
    const tipo = familiar
      ? TN("Repasse", "Entrada de origem. O Consolidado conta esta devolução somente no modelo da família, sem duplicar renda própria.")
      : estorno
        ? TN("Saída", "Entrada de origem no cartão: crédito representado como saída negativa para abater a fatura, sem receita adicional.")
        : T(l.tipo === "Entrada" ? "Entrada" : "Saída");
    add([null, tipo, T(l.categoria), T(l.dono ?? ""),
      T(l.descricao), T(l.onde), l.dia === undefined ? null : DIA(l.dia), parcRest(r),
      ...meses.map(mi => gradeOuVazio(valorEfetivo(estado, l, mi) * (estorno ? -1 : 1)))], dado(ESTILOS.dadosContas));
  }
  // avulsa vira linha rotulada, no mês-alvo da fatura: é a régua da planilha, e é o
  // que deixa o SUMIFS por categoria e por 'Onde' cobrir plano E execução de uma vez.
  // O bloco abre com um separador de seção e sai ORDENADO por mês-alvo, 'Onde' e
  // descrição (punch item 11): antes as avulsas ficavam soltas depois de ~130 linhas
  // de plano e o dono não achou os lançamentos de setembro no arquivo real.
  const avulsas = avulsasDo(estado)
    .map(a => ({ a, alvo: mesAlvoDaAvulsa(estado, a) }))
    .filter(x => x.alvo >= j.ini && x.alvo < j.ini + j.n)
    .sort((x, y) => x.alvo - y.alvo
      || x.a.onde.localeCompare(y.a.onde, "pt-BR")
      || (x.a.descricao ?? "").localeCompare(y.a.descricao ?? "", "pt-BR"));
  if (avulsas.length) add([SEC("AVULSAS (gastos do dia)")], ESTILOS.secao);
  for (const { a, alvo } of avulsas) {
    const r = aba.linhas.length + 1;
    add([T("avulsa"), T("Saída"), T(a.categoria ?? AVULSAS), T(a.dono ?? ""),
      T(a.descricao ?? "Lançamento avulso"), T(a.onde), DIA(diaDaData(a.data)), parcRest(r),
      ...meses.map(mi => (mi === alvo ? gradeOuVazio(a.valor) : null))], dado(ESTILOS.dadosContas));
  }
  const ajustes = meses.flatMap(mi => (estado.execucoes?.[mi]?.ajustes ?? [])
    .filter(a => a.tipo === "lancamento" && a.valor !== 0).map(a => ({ mi, a })));
  if (ajustes.length) add([SEC("AJUSTES DE LANÇAMENTO (caixa registrado)")], ESTILOS.secao);
  for (const { mi, a } of ajustes) {
    const entrada = a.valor > 0;
    add([T("ajuste"), T(entrada ? "Entrada" : "Saída"), T(categoriaDoAjuste(estado, a)), null,
      TN(a.descricao, `Ajuste de lançamento ${a.id}. Sem dia informado. Categoria original: ${a.categoria ?? "Sem categoria"}.`),
      T(CONTA_CORRENTE), null, null,
      ...meses.map(m => m === mi ? gradeOuVazio(Math.abs(a.valor)) : null)], dado(ESTILOS.dadosContas));
  }
  // o autofiltro da referência (A4:H111 no arquivo dela): do cabeçalho à última
  // linha REAL da grade, avulsas incluídas
  aba.autofiltro = `A4:H${aba.linhas.length}`;
  // A CONDICIONAL da grade, ranges até a última linha real (avulsas incluídas), na
  // ordem de prioridade da referência: mês corrente, zebra condicional AZULADA das
  // colunas fixas, Entradas em verde. A zebra ESTÁTICA da linha inteira FICA como
  // está: medido no arquivo dela, r6 carrega o sólido F7F7F5 de A até os meses POR
  // BAIXO do sqref A5:H111 (as duas camadas convivem, e nas colunas fixas das linhas
  // pares quem aparece é a condicional). Tirar a estática descolaria o clone célula a
  // célula que a v4 mediu com openpyxl.
  const fim = aba.linhas.length;
  aba.condicionais = [
    { tipo: "expressao", ref: `I4:${colFim}4`, formula: FORMULA_MES_CORRENTE,
      fundo: CORES_CONDICIONAL.mesAtual },
    { tipo: "expressao", ref: `A5:H${fim}`, formula: "MOD(ROW(),2)=0",
      fundo: CORES_CONDICIONAL.zebraFixas },
    { tipo: "expressao", ref: `B5:B${fim}`, formula: '$B5="Entrada"',
      fundo: CORES_CONDICIONAL.entradaFundo, texto: CORES_CONDICIONAL.entradaTexto,
      negrito: true },
  ];
  return aba;
}

// ---------- aba 3: Patrimônio (só valores: contas e caixinhas) ----------

const NOTA_TOTAL_CONTAS =
  "totalBRL do motor (totaisDoPatrimonio): o caixa conta uma vez só (conta corrente que "
  + "reparte o caixa não soma por fora) e o recorte de caixinhas dentro de conta não "
  + "duplica. Por isso é literal, e não um SUM das linhas de cima.";

function abaPatrimonio(estado: EstadoOutliers, j: JanelaExport): AbaExcel {
  const mi = j.ini;
  const { aba, add, dado } = novaAba("Patrimônio", [40, 16]);
  add([TIT(`${nomeDoPlano(estado)}: Patrimônio`)], ESTILOS.titulo);
  add([SUB(`Saldos de ${mesLabel(estado, mi)}, gerados do app, fotografia somente leitura.`)]);
  add([]);

  add([T("CONTAS", true), T("saldo", true)], ESTILOS.cabecalho);
  const tot = totaisDoPatrimonio(estado, mi);
  for (const g of tot.contas) {
    const usd = g.conta.moeda === "USD";
    add([T(usd ? `${g.conta.nome} (US$)` : g.conta.nome),
      // conta sem saldo até aqui fica SEM número: ausente é "não sei ainda", nunca
      // zero. Aqui o dinheiro leva CENTAVOS de propósito: é a folha de conferir
      // saldo na vírgula, não o Consolidado sem centavos da referência.
      g.saldo ? (usd ? G(g.saldo.saldo) : RC(g.saldo.saldo)) : T("sem saldo informado")],
    dado(ESTILOS.dadosPatrimonio));
  }
  add([TN("TOTAL (R$)", NOTA_TOTAL_CONTAS, true), RC(tot.totalBRL)], ESTILOS.total);
  // dólar não se mistura com real: só existe a linha quando existe o número
  if (tot.totalUSD !== 0) add([T("TOTAL (US$)", true), G(tot.totalUSD)], ESTILOS.total);
  add([]);

  add([T("CAIXINHAS", true), T("guardado", true)], ESTILOS.cabecalho);
  const rCx0 = aba.linhas.length + 1;
  for (const m of estado.metas) {
    add([T(`${m.emoji} ${m.nome}`), RC(saldoDaCaixinha(estado, m))], dado(ESTILOS.dadosPatrimonio));
  }
  const rCxFim = aba.linhas.length;
  add([T("TOTAL guardado", true),
    estado.metas.length ? FC(`SUM(B${rCx0}:B${rCxFim})`) : RC(0)], ESTILOS.total);
  return aba;
}

function abaTransferencias(estado: EstadoOutliers): AbaExcel {
  const { aba, add, dado } = novaAba("Transferências", [20, 14, 28, 28, 40, 16, 18], { linhas: 4, colunas: 2 });
  const nomeConta = (id: string) => estado.contas?.find(c => c.id === id)?.nome ?? id;
  add([TIT(`${nomeDoPlano(estado)}: Transferências`)], ESTILOS.titulo);
  add([SUB("Eventos neutros de movimentação. O valor é positivo; o delta do caixa fica em coluna própria.")]);
  add([]);
  add([T("ID", true), T("Data", true), T("Origem", true), T("Destino", true), T("Descrição", true),
    T("Valor", true), T("Delta do caixa", true)], ESTILOS.cabecalho);
  const eventos: TransferenciaInterna[] = transferenciasDo(estado).slice().sort((a, b) =>
    a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
  for (const t of eventos) {
    add([T(t.id), T(t.data), T(nomeConta(t.contaOrigem)), T(nomeConta(t.contaDestino)), T(t.descricao ?? ""),
      RC(t.valor), RC(deltaDaTransferenciaNoCaixa(estado, t))], dado(ESTILOS.dadosPatrimonio));
  }
  if (eventos.length) aba.autofiltro = `A4:G${aba.linhas.length}`;
  return aba;
}

// ---------- a pasta inteira ----------

/**
 * Monta a fotografia v3: Consolidado (fórmulas vivas sobre a aba Contas), Contas (a
 * grade consolidada) e Patrimônio (só valores). `hoje` é injetável para os testes
 * segurarem o relógio.
 */
export function montarExcelValidacao(estado: EstadoOutliers, hoje: Date = new Date()): PastaExcel {
  const j = janelaDoExport(estado, hoje);
  const abas: AbaExcel[] = [abaConsolidado(estado, j, hoje), abaContas(estado, j), abaPatrimonio(estado, j)];
  if (transferenciasDo(estado).length) abas.push(abaTransferencias(estado));
  return {
    arquivo: nomeDoArquivoExcel(estado, hoje),
    abas,
  };
}
