// O QUE CADA EVENTO DO WEBHOOK FAZ (desenho §1.3 e §1.4). O webhook chama na hora, depois de
// responder; a varredura das 23h chama de novo o que ficou pendente. O evento só traz ids
// (pesquisa §5): o dado vem da Pluggy pelo núcleo da leitura, nunca do corpo do webhook.
import type { Banco } from "./banco.ts";
import { ErroDaPluggy, type Pluggy } from "./cliente.ts";
import { codigoDoErro, sincronizarItem } from "./sincronizar.ts";
import { linhaTransacao } from "./traduzir.ts";

/** A linha de pluggy_eventos que o processamento lê. */
export interface EventoGravado {
  event_id: string;
  evento: string;
  item_id: string | null;
  conta_id: string | null;
  transacao_ids: string[] | null;
  /** O clientUserId que só os item/* trazem: no item/created, é o titular do item novo. */
  client_user_id: string | null;
  tentativas: number;
}

type Contexto = { pluggy: Pluggy; banco: Banco; agora: Date };

// Os códigos que a leitura grava quando NÃO leu (sincronizar.ts). O código que a Pluggy dá ao item
// (USER_AUTHORIZATION_EXPIRED...) é o estado do banco, lido com sucesso: o evento conclui.
const naoLeu = (erro: string | null) => erro === "item-sem-dono" || erro === "credencial" || !!erro?.startsWith("pluggy-");

/** Faz o que o evento pede; devolve o código do erro, ou null quando concluiu. */
async function executar({ pluggy, banco, agora }: Contexto, e: EventoGravado & { item_id: string }): Promise<string | null> {
  if (e.evento === "item/deleted") {
    await banco.apagarItem(e.item_id);
    return null;
  }
  if (e.evento === "transactions/deleted") {
    await banco.marcarApagadas(e.item_id, e.transacao_ids ?? [], agora.toISOString());
    return null;
  }
  // A leitura por cursor só pega transação criada; a mudança numa antiga (pendente que confirma,
  // valor que muda) só chega por aqui (DEC-O-0019).
  if (e.evento === "transactions/updated" && e.conta_id && e.transacao_ids?.length) {
    const gravado = await banco.lerItem(e.item_id);
    if (!gravado) return "item-sem-dono";
    const transacoes = await pluggy.transacoes(e.conta_id, { ids: e.transacao_ids.join(",") });
    await banco.gravar("pluggy_transacoes", transacoes.map(t => linhaTransacao(gravado.dono, e.item_id, t)));
    return null;
  }
  // O item novo do widget chega aqui pelo clientUserId do connect token; se o widget o registrou
  // antes, o registro só confirma. Titular desconhecido segue para a leitura e fica item-sem-dono.
  // Já registrado em outro titular contradiz o clientUserId assinado: fica o código, sem ler.
  if (e.evento === "item/created" && e.client_user_id
    && await banco.registrarItem(e.item_id, e.client_user_id) === "de-outro-titular") return "item-de-outro-titular";
  const { erro } = await sincronizarItem({ pluggy, banco, agora }, e.item_id);
  return naoLeu(erro) ? erro : null;
}

/**
 * Processa o evento e anota a tentativa: concluído ganha processado_em; o que falhou fica pendente
 * com o código, para a varredura tentar de novo. Só lança se nem a anotação gravou.
 */
export async function processarEvento(contexto: Contexto, e: EventoGravado) {
  let erro: string | null = null;
  try {
    // evento sem item (connector/status_updated): nada a buscar
    if (e.item_id) erro = await executar(contexto, { ...e, item_id: e.item_id });
  } catch (falha) {
    erro = falha instanceof ErroDaPluggy ? codigoDoErro(falha) : "falha";
  }
  await contexto.banco.atualizarEvento(e.event_id, {
    tentativas: e.tentativas + 1, erro, processado_em: erro ? null : contexto.agora.toISOString(),
  });
}
