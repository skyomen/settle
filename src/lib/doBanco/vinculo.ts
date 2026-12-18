// CASAR COM O QUE O DONO LANÇOU À MÃO (Fase 4, nó T14; DEC-O-0019): o movimento do banco que
// já está no plano vira vínculo, não lançamento novo. O app casa sozinho só quando sobra UM
// candidato; com dois ou mais, devolve os candidatos para a pergunta do empate.

import type { EstadoOutliers, InstrumentoExtrato } from "@/types/outliers";
import { candidatosDeVinculo, chaveDoVinculo, TOLERANCIA_DO_BANCO, type CandidatoDeVinculo, type ItemImportacaoExtrato } from "@/lib/importacaoExtrato";

export { TOLERANCIA_DO_BANCO };

export type Casamento = { item: ItemImportacaoExtrato } | { candidatos: CandidatoDeVinculo[] };

/** As referências que o banco (`pluggy:`) gravou neste instrumento; as da importação manual ficam de fora. */
export const referenciasDoBancoNo = (estado: EstadoOutliers, instrumento: InstrumentoExtrato) => (estado.importacoesExtrato ?? [])
  .filter(r => r.chave.startsWith("pluggy:") && r.instrumento.tipo === instrumento.tipo && r.instrumento.id === instrumento.id);

/** As chaves (`chaveDoVinculo`) do que os movimentos do banco já confirmaram neste instrumento. */
export const vinculosDoBanco = (estado: EstadoOutliers, instrumento: InstrumentoExtrato) =>
  new Set(referenciasDoBancoNo(estado, instrumento).flatMap(r => r.vinculos.map(chaveDoVinculo)));

/**
 * Os candidatos do casamento exato: o que o dono lançou com o mesmo valor, na tolerância de dias.
 *
 * O lançamento que OUTRO MOVIMENTO DO BANCO, no mesmo instrumento, já vinculou não conta: duas
 * compras iguais no mesmo mercado, a poucos dias uma da outra, casariam as duas com a mesma
 * linha à mão, e uma das duas sumiria do plano. O vínculo da importação manual (OFX, CSV) não
 * tira o candidato: é o mesmo movimento chegando de novo, e sem casar ele entraria em dobro. A
 * transferência que uma perna vinculou segue candidata para a outra, que é de outra conta.
 */
export function candidatosDoBanco(estado: EstadoOutliers, instrumento: InstrumentoExtrato, item: ItemImportacaoExtrato): CandidatoDeVinculo[] {
  const usados = vinculosDoBanco(estado, instrumento);
  return candidatosDeVinculo(estado, instrumento, item, TOLERANCIA_DO_BANCO[instrumento.tipo]).filter(c => !usados.has(chaveDoVinculo(c.vinculo)));
}

/** O item pronto para `aplicarImportacaoExtrato`, com o vínculo e a tolerância que a aplicação confere de novo. */
export const comVinculo = (item: ItemImportacaoExtrato, instrumento: InstrumentoExtrato, c: CandidatoDeVinculo): ItemImportacaoExtrato =>
  ({ ...item, vinculoExistente: c.vinculo, toleranciaDias: TOLERANCIA_DO_BANCO[instrumento.tipo] });

/**
 * Um candidato só: o item volta pronto. Senão, os candidatos: vazio é "nada casou" (segue para o
 * próximo decisor), dois ou mais é a pergunta.
 */
export function casarComLancado(estado: EstadoOutliers, instrumento: InstrumentoExtrato, item: ItemImportacaoExtrato): Casamento {
  const candidatos = candidatosDoBanco(estado, instrumento, item);
  return candidatos.length === 1 ? { item: comVinculo(item, instrumento, candidatos[0]) } : { candidatos };
}
