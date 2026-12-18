// O MOVIMENTO DO BANCO COMO ITEM E COMO TEXTO, fora da costura: os decisores desta pasta importam
// daqui, e não de ".", para nenhum deles depender de quem os lista (o ciclo deixava `DECISORES`
// com um buraco quando um decisor era o primeiro módulo a carregar).

import type { InstrumentoExtrato } from "@/types/outliers";
import type { ItemImportacaoExtrato } from "@/lib/importacaoExtrato";
import type { TransacaoDoBanco } from "../tipos";

/** Maiúsculas, sem acento, espaços colapsados: a comparação de descrições do motor. */
export const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** O movimento do banco como item da importação de extrato: o caminho que o dono já usa. */
export function itemDaTransacao(t: TransacaoDoBanco, para: InstrumentoExtrato): ItemImportacaoExtrato {
  const direcao = t.direcao === "entrada" ? "entrada" : "saida";
  // a coluna `descricao` aceita nulo, e a importação exige uma
  return { referencia: { chave: `pluggy:${t.id}` }, data: t.data, descricao: t.descricao ?? "Movimento do banco", valor: t.valor, direcao,
    tipo: direcao === "saida" ? "saida" : para.tipo === "cartao" ? "estorno" : "entrada" };
}
