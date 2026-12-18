// A COR DE CADA BANCO COMO VALOR, fora do CSS.
//
// Os tokens `--bank-*` moram no index.css e viram cor no navegador; só que duas
// pontas do app precisam da cor como NÚMERO: a régua de contraste dos selos
// (ContasCartoesPage, onde este espelho nasceu) e o export Excel v2. O Excel não
// resolve `var()` de coisa nenhuma, e a v1 saiu sem cor por isso; o dono devolveu o
// arquivo com "as cores, é literalmente uma planilha crua". Fonte única aqui, em vez
// de hex duplicado na mão: a page importa deste módulo, e o teste `cartoes.contraste`
// relê o index.css e falha se o espelho sair de sincronia com os tokens de verdade.

/**
 * Espelho, em TS, dos tokens `--bank-*` do index.css, que é onde eles moram de
 * verdade. `conta` é o tom neutro da casa: é nele que cai cartão de cor desconhecida.
 */
export const TINTAS_BANCO: Record<string, string> = {
  nubank: "#820AD1",
  "nubank-ultravioleta": "#4C087D",
  itau: "#FF6200",
  santander: "#EC0000",
  bradesco: "#CC092F",
  neon: "#00AEC7",
  mlivre: "#FFE600",
  amazon: "#FF9900",
  porto: "#0082CA",
  inter: "#FF7A00",
  btg: "#195AB4",
  conta: "#6B7484",
};

/** luminância do token `--tinta-escura` (hsl 240 10% 8%), e o hex correspondente */
export const LUM_TINTA_ESCURA = 0.0064;
export const TINTA_ESCURA_HEX = "#121216";

/**
 * Aceita `var(--bank-itau)`, `#rrggbb` ou `#rgb`; devolve o `#rrggbb` normalizado ou
 * null se não souber medir. O `#rgb` curto entrou junto com a extração para cá: antes
 * a cor curta caía calada no fallback de tela, e medir de verdade é sempre melhor
 * que chutar branco.
 */
export function hexDaCor(cor: string): string | null {
  // com hífen: sem ele, `--bank-nubank-ultravioleta` parava em "nubank" e pegava o roxo do comum
  const token = cor.match(/--bank-([a-z-]+)/i);
  if (token) return TINTAS_BANCO[token[1].toLowerCase()] ?? null;
  const solto = cor.trim();
  if (/^#[0-9a-f]{6}$/i.test(solto)) return solto.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(solto)) {
    return `#${solto[1]}${solto[1]}${solto[2]}${solto[2]}${solto[3]}${solto[3]}`.toUpperCase();
  }
  return null;
}

/** luminância relativa WCAG de um `#rrggbb` */
export function luminanciaRelativa(hex: string): number {
  const canal = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

/** razão de contraste WCAG entre duas luminâncias */
export function razaoDeContraste(a: number, b: number): number {
  return a > b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

/**
 * A tinta que enxerga em cima de um fundo chapado daquela cor: branco ou a tinta
 * escura da casa, o que der MAIS contraste. É a régua do Excel (texto plano, sem o
 * antialias de selo que faz a page exigir margem): roxo Nubank pede branco, amarelo
 * Mercado Livre pede escuro, e marca nova entra sozinha, sem lista de exceções.
 */
export function tintaSobre(hex: string): string {
  const fundo = luminanciaRelativa(hex);
  return razaoDeContraste(fundo, 1) >= razaoDeContraste(fundo, LUM_TINTA_ESCURA)
    ? "#FFFFFF"
    : TINTA_ESCURA_HEX;
}

const BRANCO = "#FFFFFF";
const TINTA_ESCURA_HSL = "hsl(var(--tinta-escura))";

/**
 * A tinta do glifo quando o selo está SOBRE a cor da marca (fundo externo já é roxo,
 * amarelo, etc.): branco ou tinta escura da casa.
 */
export function tintaSobreCor(cor: string): string {
  const hex = hexDaCor(cor);
  if (!hex) return BRANCO;
  return tintaSobre(hex) === "#FFFFFF" ? BRANCO : TINTA_ESCURA_HSL;
}

/**
 * Mistura a cor com branco (`quanto` = fração de branco, 0 a 1): é o tom suave das
 * linhas de dados do Excel, derivado da cor cheia do banco em vez de um pastel
 * inventado à parte, para a linha da fatura continuar sendo "a cor daquele cartão".
 */
export function clarear(hex: string, quanto: number): string {
  const canal = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(v + (255 - v) * quanto).toString(16).padStart(2, "0");
  };
  return `#${canal(0)}${canal(1)}${canal(2)}`.toUpperCase();
}
