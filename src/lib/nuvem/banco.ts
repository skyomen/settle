// O BRUTO DO BANCO NA NUVEM (Fase 4, desenho de 14/12, §1.7): o adaptador real da
// `FonteDoBanco`. Lê as tabelas `pluggy_*` com o JWT do login, e a RLS só devolve as linhas
// dele. Mora no pedaço da nuvem, como o `ArmazenamentoNuvem`: o build padrão não o carrega.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BrutoDoBanco, FonteDoBanco, JanelaDoBanco } from "@/lib/doBanco/tipos";

/** Só o que o banco usa do cliente da nuvem. */
export type ClienteDoBanco = Pick<SupabaseClient, "from" | "functions">;

/** O `max_rows` do PostgREST (supabase/config.jsonc): pedir mais não traz mais. */
const PAGINA = 1000;

type Consulta = ReturnType<ReturnType<ClienteDoBanco["from"]>["select"]>;

export class BancoDaNuvem implements FonteDoBanco {
  constructor(private readonly cliente: ClienteDoBanco) {}

  async ler({ transacoesDesde, recentesDesde }: JanelaDoBanco): Promise<BrutoDoBanco> {
    const [titulares, itens, contas, saldos, transacoes, faturas] = await Promise.all([
      this.tudo("pluggy_titulares", ["id"]),
      this.tudo("pluggy_itens", ["item_id"]),
      this.tudo("pluggy_contas", ["id"]),
      this.tudo("pluggy_saldos", ["conta_id", "dia"], q => q.gte("dia", recentesDesde)),
      this.tudo("pluggy_transacoes", ["id"], q => q.or(`data.gte.${transacoesDesde},criado_pluggy.gte.${recentesDesde}`)),
      this.tudo("pluggy_faturas", ["id"]),
    ]);
    return { titulares, itens, contas, saldos, transacoes, faturas } as BrutoDoBanco;
  }

  /**
   * A tabela inteira dentro do filtro, de página em página, numa ordem estável. Para só na
   * página vazia, e não na menor que `PAGINA`: um servidor com `max_rows` menor não pode
   * fazer a leitura parar no meio calada.
   */
  private async tudo(tabela: string, ordem: string[], filtrar = (q: Consulta) => q): Promise<unknown[]> {
    const linhas: unknown[] = [];
    for (;;) {
      let q = filtrar(this.cliente.from(tabela).select("*"));
      for (const coluna of ordem) q = q.order(coluna);
      const { data, error } = await q.range(linhas.length, linhas.length + PAGINA - 1);
      // a mensagem do servidor não vai para a tela nem para o log: pode citar o dado
      if (error) throw new Error(`Não deu para ler ${tabela} agora.`);
      if (!data?.length) return linhas;
      linhas.push(...data);
    }
  }

  async atualizar(): Promise<void> {
    const { error } = await this.cliente.functions.invoke("pluggy-sincronizar", { method: "POST" });
    if (error) throw new Error("Não deu para pedir a leitura nova do banco agora.");
  }
}
