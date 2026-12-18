// O ADAPTADOR do export Excel: a estrutura pura de lib/excel.ts vira um workbook
// exceljs COM ESTILO, e o download dispara pelo mesmo caminho do CSV.
//
// POR QUE EXCELJS, E NÃO MAIS SHEETJS (v2, 09/08): a v1 saiu na edição community do
// SheetJS, que grava fórmula, largura e máscara numérica mas IGNORA estilo de célula,
// e o dono devolveu o arquivo com "as cores, é literalmente uma planilha crua". O
// estilo em si vem DECLARADO da montagem (EstiloLinha): aqui só se transcreve, célula
// a célula, sem decidir cor nenhuma. No acabamento 1:1 (v4) a transcrição ganhou o
// que o comparador openpyxl cobrou: gridlines escondidas, bordas, alturas, autofiltro,
// máscara em célula VAZIA e fonte SEMPRE completa (nome + tamanho), porque gravar só a
// cor apaga o nome e o tamanho no arquivo (medido na sonda de ida e volta).
//
// O import continua DINÂMICO (Rota B do spec): o exceljs desce num chunk próprio só
// quando o dono clica em Exportar Excel. Os imports de cima são só de TIPO e não
// desfazem o corte.

import type * as ExcelJS from "exceljs";
import {
  AbaExcel, CelulaExcel, COL_MES0, CondicionalExcel, EstiloLinha, FormatoNumero, PastaExcel,
} from "@/lib/excel";
import { baixarArquivo } from "@/lib/csv";

type ModuloExcelJS = typeof ExcelJS;

/**
 * A máscara do Consolidado, CLONADA da referência ao byte, escape incluído (o
 * comparador openpyxl compara a string gravada): R$ sem centavos, vermelho entre
 * parênteses no negativo e traço no zero. O traço é o U+2013 da própria Caixa Casal;
 * ele vive na máscara do arquivo, nunca no DOM do app (o gate de travessão lê a tela).
 */
export const FORMATO_REAIS = '\\R\\$\\ #,##0;[Red]\\(\\R\\$\\ #,##0\\);"–"';
/** R$ COM centavos: o Patrimônio, onde o dono confere saldo de conta na vírgula. */
export const FORMATO_REAIS_CENTAVOS = '"R$" #,##0.00;[Red]("R$" #,##0.00);"–"';
/** A grade de Contas: centavos sem o R$, com o escape da referência (é onde a vírgula se valida). */
export const FORMATO_GRADE = '#,##0.00;[Red]\\(#,##0.00\\);"–"';
/** Dia do mês: número seco, traço quando zero (a coluna Dia/Vence da referência). */
export const FORMATO_DIA = '0;;"–"';
/** O cabeçalho de meses é DATA com cara de mmm/aa pt-BR, como a referência gravava. */
export const FORMATO_MES = "[$-416]mmm/yy";
/** Percentual do teto no bloco por ciclo, uma casa, como a barra do app arredonda. */
export const FORMATO_PCT = "0.0%";

export const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const MASCARAS: Record<FormatoNumero, string> = {
  reais: FORMATO_REAIS,
  reaisCentavos: FORMATO_REAIS_CENTAVOS,
  grade: FORMATO_GRADE,
  dia: FORMATO_DIA,
  pct: FORMATO_PCT,
};

/** `#RRGGBB` no dialeto do exceljs: ARGB opaco. */
const argb = (hex: string) => ({ argb: `FF${hex.slice(1).toUpperCase()}` });
const solido = (hex: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: argb(hex) });

/**
 * Uma célula da grade: o valor primeiro (fórmula SEM resultado cacheado: o Excel
 * calcula ao abrir, que é o ponto das fórmulas vivas), depois a máscara e a nota.
 * A data de mês nasce de {ano, mes} POR PARTES (new Date(ano, mes-1, 1)): parsear a
 * string ISO daria meia-noite UTC, que em fuso negativo vira o dia 31 do mês anterior.
 */
function aplicarValor(cel: ExcelJS.Cell, c: CelulaExcel): void {
  if (c.t === "s") {
    cel.value = c.v;
    if (c.nota) cel.note = c.nota;
  } else if (c.t === "d") {
    cel.value = new Date(c.v.ano, c.v.mes - 1, 1);
    cel.numFmt = FORMATO_MES;
  } else if (c.t === "n") {
    cel.value = c.v;
    if (c.fmt) cel.numFmt = MASCARAS[c.fmt];
    if (c.nota) cel.note = c.nota;
  } else {
    cel.value = { formula: c.f } as ExcelJS.CellFormulaValue;
    if (c.fmt) cel.numFmt = MASCARAS[c.fmt];
  }
}

/** As bordas da linha viram o par top/bottom do exceljs, calculado uma vez por linha. */
function bordaDe(estilo: EstiloLinha | null): Partial<ExcelJS.Borders> | undefined {
  if (!estilo || (!estilo.bordaCima && !estilo.bordaBaixo)) return undefined;
  const borda: Partial<ExcelJS.Borders> = {};
  if (estilo.bordaCima) borda.top = { style: estilo.bordaCima.estilo, color: argb(estilo.bordaCima.cor) };
  if (estilo.bordaBaixo) borda.bottom = { style: estilo.bordaBaixo.estilo, color: argb(estilo.bordaBaixo.cor) };
  return borda;
}

/**
 * A máscara que a LINHA impõe à célula: a referência grava a máscara até em célula
 * vazia (o traço da máscara é o vazio dela). Célula com máscara própria manda; a data
 * do cabeçalho de meses guarda a dela (mmm/aa).
 */
function mascaraDaLinha(c: CelulaExcel | null, ci: number, estilo: EstiloLinha | null): FormatoNumero | undefined {
  if (!estilo || c?.t === "d") return undefined;
  if ((c?.t === "n" || c?.t === "f") && c.fmt) return undefined;
  return estilo.fmtCols?.[ci] ?? (ci >= COL_MES0 ? estilo.fmtMeses : undefined);
}

/**
 * A fonte da célula: a declaração da CÉLULA (título Cambria, subtítulo, rótulo de
 * seção) vence a da LINHA (corpo grafite, cabeçalho branco, azul de dado nos meses da
 * grade). Quando qualquer atributo existe, o nome e o tamanho saem SEMPRE (Calibri 11
 * por padrão): gravar cor sozinha apagaria os dois no arquivo, medido na sonda. Sem
 * atributo nenhum, a célula fica na fonte do tema, como as células cruas da referência.
 */
function fonteDe(
  c: CelulaExcel | null, ci: number, estilo: EstiloLinha | null, chip: boolean,
): Partial<ExcelJS.Font> | undefined {
  const s = c?.t === "s" ? c : undefined;
  const negrito = s?.negrito === true || estilo?.negrito === true || chip;
  const cor = s?.cor
    ?? (chip ? estilo?.chipTexto : undefined)
    ?? (ci >= COL_MES0 ? estilo?.textoMeses ?? estilo?.texto : estilo?.texto);
  const nome = s?.fonte ?? estilo?.fonte;
  const tamanho = s?.tamanho ?? estilo?.tamanho;
  if (!negrito && cor === undefined && nome === undefined && tamanho === undefined) return undefined;
  const fonte: Partial<ExcelJS.Font> = { name: nome ?? "Calibri", size: tamanho ?? 11 };
  if (negrito) fonte.bold = true;
  if (cor !== undefined) fonte.color = argb(cor);
  return fonte;
}

/**
 * O .d.ts do exceljs 4.4.0 esquece a `color` da dataBar, mas o xform grava
 * `model.color` no `<color>` clássico (lib/xlsx/xform/sheet/cf/databar-xform.js): o
 * tipo local repõe o campo em vez de um `as any` calado.
 */
type RegraBarra = ExcelJS.DataBarRuleType & { color: { argb: string } };

/** O dxf da condicional na forma MEDIDA na referência: fill sólido com a cor no
 * fgColor (é assim que o Excel gravou os dxf dela) e fonte com cor e negrito. */
function estiloCondicional(c: { fundo?: string; texto?: string; negrito?: boolean }): Partial<ExcelJS.Style> {
  const estilo: Partial<ExcelJS.Style> = {};
  if (c.fundo) estilo.fill = solido(c.fundo);
  if (c.texto) estilo.font = { color: argb(c.texto), ...(c.negrito ? { bold: true } : {}) };
  return estilo;
}

/**
 * Uma regra condicional declarada vira a regra do exceljs: `expressao` e `celula`
 * carregam o dxf; `barra` é a dataBar clássica da referência, sempre ancorada no zero
 * (os DOIS formatos medidos no arquivo dela: faturas com max do range, Metas com max
 * numérico, que é o que as barras de reserva usam para o teto do budget). O limite do
 * `celula` sai como TEXTO de fórmula porque é assim que a referência grava ('0').
 */
function regraCondicional(c: CondicionalExcel, prioridade: number): ExcelJS.ConditionalFormattingRule {
  if (c.tipo === "expressao") {
    return { type: "expression", priority: prioridade, formulae: [c.formula], style: estiloCondicional(c) };
  }
  if (c.tipo === "celula") {
    return {
      // só `lessThan`: o `lessThanOrEqual` que a v5 usava no traço da reserva morreu
      // com aquelas linhas, e ele nem era operador válido no exceljs (o tsc da raiz é
      // vácuo e escondia isso; o check real, com -p tsconfig.app.json, acusa)
      type: "cellIs", priority: prioridade, operator: "lessThan",
      formulae: [String(c.limite)], style: estiloCondicional(c),
    };
  }
  // `gradient: true` NÃO é estética: é o interruptor que mantém a barra fora do
  // gravador x14 do exceljs (DatabarExtXform.isExt é `!rule.gradient`). Sem ele, o
  // worksheet ganha um <extLst> x14 gravado ANTES do <legacyDrawing> das notas de
  // célula, ordem que o schema CT_Worksheet proíbe: o Excel do dono recusava o
  // sheet1 inteiro ("Replaced Part: ... XML error") e o Consolidado voltava vazio.
  // O openpyxl lê essa ordem sem reclamar, por isso a v5 passou verde corrompida.
  // A própria referência grava as barras SÓ no formato clássico, sem x14 nenhum
  // (medido no arquivo: nenhum extLst nas 9 sheets), então o clássico É o 1:1.
  const barra: RegraBarra = {
    type: "dataBar", priority: prioridade, gradient: true,
    cfvo: [{ type: "num", value: 0 }, c.teto === undefined ? { type: "max" } : { type: "num", value: c.teto }],
    color: argb(c.cor),
  };
  return barra;
}

/**
 * A pintura declarada da linha, de ponta a ponta: fundo, bordas e máscara varrem a
 * linha INTEIRA (na referência até a célula vazia carrega o fio e a máscara), altura
 * quando declarada, e o caso `cartao`, em que a célula de rótulo veste a cor cheia do
 * banco (`chip`) e o resto fica no tom suave.
 */
function pintarLinha(
  ws: ExcelJS.Worksheet, li: number, linha: (CelulaExcel | null)[],
  estilo: EstiloLinha | null, totalColunas: number,
): void {
  if (estilo?.altura !== undefined) ws.getRow(li).height = estilo.altura;
  const borda = bordaDe(estilo);
  const colunas = estilo ? totalColunas : linha.length;
  for (let ci = 0; ci < colunas; ci++) {
    const c = linha[ci] ?? null;
    const cel = ws.getCell(li, ci + 1);
    if (c) aplicarValor(cel, c);

    // o chip do cartão fica na coluna do RÓTULO (B no Consolidado; a A é o Tipo oculto)
    const chip = estilo?.tipo === "cartao" && ci === 1;
    const fundo = chip ? estilo.chip : estilo?.fundo;
    if (fundo) cel.fill = solido(fundo);
    if (borda) cel.border = borda;

    const mascara = mascaraDaLinha(c, ci, estilo);
    if (mascara) cel.numFmt = MASCARAS[mascara];

    const fonte = fonteDe(c, ci, estilo, chip);
    if (fonte) cel.font = fonte;
  }
}

/**
 * Uma aba da estrutura pura vira uma worksheet: larguras (só as declaradas; `null`
 * fica na padrão, como a referência), colunas ocultas, gridlines ESCONDIDAS em toda
 * aba (a planilha inteira dela é assim), freeze, autofiltro e as linhas.
 */
export function paraPlanilha(ws: ExcelJS.Worksheet, aba: AbaExcel): void {
  // largura 9 EXATA some do arquivo: o exceljs trata 9 como DEFAULT_COLUMN_WIDTH e
  // `isCustomWidth` devolve false (lib/doc/column.js), descartando o <col> inteiro.
  // A coluna H da referência mede exatamente 9, então grava-se 9,0001: invisível na
  // tela e no openpyxl (que arredonda), mas presente no XML.
  aba.larguras.forEach((wch, i) => {
    if (wch !== null) ws.getColumn(i + 1).width = wch === 9 ? 9.0001 : wch;
  });
  for (const i of aba.ocultas ?? []) ws.getColumn(i + 1).hidden = true;
  ws.views = aba.congelar
    ? [{ state: "frozen", xSplit: aba.congelar.colunas, ySplit: aba.congelar.linhas, showGridLines: false }]
    : [{ showGridLines: false }];
  if (aba.autofiltro) ws.autoFilter = aba.autofiltro;
  aba.linhas.forEach((linha, i) => {
    pintarLinha(ws, i + 1, linha, aba.estilos[i] ?? null, aba.larguras.length);
  });
  // a prioridade é a ORDEM de declaração (menor número ganha o conflito), como a
  // referência numera por aba; cada regra sai no próprio sqref, inclusive o duplo
  // do vermelho de negativo ("I20:AF21 I26:AF26" passa inteiro para o arquivo)
  (aba.condicionais ?? []).forEach((c, i) => {
    ws.addConditionalFormatting({ ref: c.ref, rules: [regraCondicional(c, i + 1)] });
  });
}

export function paraWorkbook(Excel: ModuloExcelJS, pasta: PastaExcel): ExcelJS.Workbook {
  const wb = new Excel.Workbook();
  // as fórmulas saem sem valor cacheado; isto manda o Excel recalcular tudo ao abrir,
  // para nenhum leitor preguiçoso mostrar zero onde a conta é viva
  wb.calcProperties.fullCalcOnLoad = true;
  for (const aba of pasta.abas) {
    paraPlanilha(wb.addWorksheet(aba.nome), aba);
  }
  return wb;
}

/**
 * O import dinâmico com o interop resolvido num lugar só: o build de navegador do
 * exceljs é UMD e, dependendo de quem resolve (vite no app, node nos testes), o
 * módulo chega no topo ou dentro de `default`.
 */
export async function carregarExcelJS(): Promise<ModuloExcelJS> {
  const m = await import("exceljs");
  return ((m as { default?: ModuloExcelJS }).default ?? m) as ModuloExcelJS;
}

/** Importa o exceljs na hora, monta o workbook e baixa pelo mesmo caminho do CSV. */
export async function baixarExcelValidacao(pasta: PastaExcel): Promise<void> {
  const Excel = await carregarExcelJS();
  const conteudo = await paraWorkbook(Excel, pasta).xlsx.writeBuffer();
  baixarArquivo(pasta.arquivo, conteudo as ArrayBuffer, MIME_XLSX);
}
