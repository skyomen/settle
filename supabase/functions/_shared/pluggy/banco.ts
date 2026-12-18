// A COSTURA `banco` (desenho §1.3): onde a leitura da Pluggy grava o bruto. Dois adaptadores: o
// supabase-js com a chave de serviço, aqui, para as Edge Functions; e o banco em memória dos
// testes de unidade (__tests__/bancoEmMemoria.ts).
import type { SupabaseClient } from "@supabase/supabase-js";

export type Tabela = "pluggy_contas" | "pluggy_saldos" | "pluggy_transacoes" | "pluggy_faturas";
export type Registro = "registrado" | "ja-registrado" | "de-outro-titular" | "titular-desconhecido";

export interface Banco {
  /** O dono, o cursor e a hora em que o item entrou (M9), ou null se nenhum login o registrou. */
  lerItem(itemId: string): Promise<{ dono: string; cursor_criado_em: string | null; banco: string | null; criado_em: string | null } | null>;
  atualizarItem(itemId: string, campos: Record<string, unknown>): Promise<void>;
  /** O item novo entra no titular (o clientUserId), uma vez só, venha pelo webhook ou pelo widget. */
  registrarItem(itemId: string, titular: string): Promise<Registro>;
  /** Upsert pela chave primária: rodar de novo com as mesmas linhas não muda nada. */
  gravar(tabela: Tabela, linhas: Record<string, unknown>[]): Promise<void>;
  /** O item já gravou alguma conta, do banco ou a dos investimentos: banco, e não tentativa (M9). */
  temConta(itemId: string): Promise<boolean>;
  /** item/deleted: o cascade leva contas, saldos, transações e faturas (DEC-O-0019). */
  apagarItem(itemId: string): Promise<void>;
  /** transactions/deleted: marca só as que ainda não estavam apagadas, para o primeiro instante ficar. */
  marcarApagadas(itemId: string, ids: string[], quando: string): Promise<void>;
  atualizarEvento(eventId: string, campos: Record<string, unknown>): Promise<void>;
}

// Do erro do PostgREST sai só o código: a mensagem e o detalhe podem trazer a linha inteira. Sem
// erro, o supabase-js sempre traz o data (null só no maybeSingle que não achou). As funções usam este.
export function conferir<T>({ data, error }: { data: T; error: { code?: string } | null }): NonNullable<T> {
  if (error) throw new Error(`banco ${error.code ?? "erro"}`);
  return data as NonNullable<T>;
}

export function criarBancoSupabase(cliente: SupabaseClient): Banco {
  return {
    async lerItem(itemId) {
      const resposta = await cliente.from("pluggy_itens").select("dono, cursor_criado_em, banco, criado_em").eq("item_id", itemId).maybeSingle();
      conferir(resposta);
      return resposta.data;
    },
    async atualizarItem(itemId, campos) {
      conferir(await cliente.from("pluggy_itens").update(campos).eq("item_id", itemId));
    },
    async registrarItem(itemId, titular) {
      const resposta = await cliente.rpc("pluggy_registrar_item", { item_id: itemId, titular });
      conferir(resposta);
      return resposta.data;
    },
    async gravar(tabela, linhas) {
      if (linhas.length) conferir(await cliente.from(tabela).upsert(linhas));
    },
    async temConta(itemId) {
      return conferir(await cliente.from("pluggy_contas").select("id").eq("item_id", itemId).limit(1)).length > 0;
    },
    async apagarItem(itemId) {
      conferir(await cliente.from("pluggy_itens").delete().eq("item_id", itemId));
    },
    async marcarApagadas(itemId, ids, quando) {
      if (ids.length) conferir(await cliente.from("pluggy_transacoes").update({ apagado_em: quando }).eq("item_id", itemId).in("id", ids).is("apagado_em", null));
    },
    async atualizarEvento(eventId, campos) {
      conferir(await cliente.from("pluggy_eventos").update(campos).eq("event_id", eventId));
    },
  };
}
