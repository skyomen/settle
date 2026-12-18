// Máscara contábil do app inteiro (AJ-F2): o dono digita DÍGITOS e eles viram
// centavos ("2590" -> "25,90"), o padrão que a simulação consagrou no registro de
// recebimentos. Aqui mora só a matemática pura; o componente é o InputMoeda.

/** Número -> texto da máscara ("1.234,56"). Nulo/indefinido é campo vazio. */
export function textoDeMoeda(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "";
  const abs = Math.abs(valor).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (valor < 0 ? "-" : "") + abs;
}

/**
 * O que o teclado produziu -> valor em reais. Só os dígitos contam (viram
 * centavos); com `permitirNegativo`, cada "-" digitado alterna o sinal (um "-"
 * nega, apagar/digitar de novo volta). Sem dígito nenhum o campo está vazio (null).
 */
export function moedaDoTexto(raw: string, permitirNegativo = false): number | null {
  const digitos = raw.replace(/\D/g, "").slice(0, 12);
  if (!digitos) return null;
  const tracos = (raw.match(/-/g) ?? []).length;
  const sinal = permitirNegativo && tracos % 2 === 1 ? -1 : 1;
  return (sinal * Number(digitos)) / 100;
}

// ---------- dólar na tela ----------
//
// FH-E: o app formatava US$ de três jeitos (helpers locais em Patrimônio e Reunião,
// um `.replace` no FormSaldoDaConta). A régua agora é uma só, espelhando o par
// fmtBRL/fmtBRLcent de `lib/outliers.ts`: sem câmbio automático, só o símbolo certo.

/** US$ 1.234 arredondado, na régua do fmtBRL: heroes, chips e o palco da TV. */
export function fmtUSD(v: number): string {
  const t = "US$ " + Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  return v < -0.5 ? "-" + t : t;
}

/**
 * US$ 2.854,60 sempre com as duas casas, na régua do fmtBRLcent: saldo de conta é
 * número que se CONFERE contra o banco, e centavo comido é conferência errada.
 */
export function fmtUSDcent(v: number): string {
  const t = "US$ " + Math.abs(v).toLocaleString("pt-BR", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return v < -0.005 ? "-" + t : t;
}
