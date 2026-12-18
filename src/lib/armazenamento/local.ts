// O PLANO NO NAVEGADOR: o comportamento de antes da costura de armazenamento, movido do
// OutliersContext sem mudar nada (desenho de 11/12). Mesmas chaves, mesma cadeia de
// leitura, mesma mensagem quando a gravação falha.

import type { EstadoOutliers } from "@/types/outliers";
import type { Armazenamento, Carregado, ResultadoSalvar, Revisao } from "@/lib/armazenamento/tipos";
import { validar } from "@/lib/armazenamento/validar";

const CHAVE = "outliers-v4";
/** Chaves antigas: lidas uma única vez, migradas e reescritas na v4. */
const CHAVE_V3 = "outliers-v3";
const CHAVE_V2 = "outliers-v2";

/**
 * AS CHAVES DE ANTES DO RENAME "Visor -> Settle" (07/08), e elas NÃO são detalhe.
 *
 * O que mora no localStorage é a EXECUÇÃO, e a execução é insubstituível: ticks, avulsas,
 * Pix de familiar, saldos informados e conciliações só existem aqui. O plano volta do
 * arquivo da ponte a qualquer momento; a execução não volta de lugar nenhum. Trocar o
 * nome da chave sem ler a antiga não apaga nada do disco, mas some com metade do dado da
 * vista, que na prática é a mesma coisa para quem abre o app e vê o mês em branco.
 *
 * Lidas em ordem, uma vez só: assim que o estado é carregado, o efeito de persistência
 * reescreve tudo na chave nova. A chave velha FICA no disco de propósito, intacta, pelo
 * mesmo motivo do `carregar` não apagar nada: se algo der errado, o resgate manual
 * ainda é possível.
 */
const CHAVES_ANTES_DO_RENAME = ["outliers-visor-v4", "outliers-visor-v3", "outliers-visor-v2"];

/** O primeiro estado guardado sob uma chave de antes do rename; `null` se não houver. */
function primeiroSalvoAntesDoRename(): string | null {
  for (const chave of CHAVES_ANTES_DO_RENAME) {
    const bruto = localStorage.getItem(chave);
    if (bruto) return bruto;
  }
  return null;
}

export class ArmazenamentoLocal implements Armazenamento {
  /** Só esta aba escreve: a revisão é contagem em memória, começa em 0 e nunca vai para o disco. */
  private revisao: Revisao = 0;

  /**
   * O que este navegador já tinha guardado, validado e migrado. Nada é APAGADO aqui: um
   * estado ilegível volta como `ilegivel` e o app segue para a ponte, mas a chave
   * continua no disco intacta para um resgate manual.
   */
  carregar(): Carregado {
    try {
      const salvo = localStorage.getItem(CHAVE)
        ?? localStorage.getItem(CHAVE_V3)
        ?? localStorage.getItem(CHAVE_V2)
        ?? primeiroSalvoAntesDoRename();
      if (!salvo) return { tipo: "vazio" };
      const v = validar(JSON.parse(salvo));
      return v.ok ? { tipo: "plano", estado: v.estado, revisao: this.revisao } : { tipo: "ilegivel", motivo: v.erro };
    } catch {
      // ilegível: trata como navegador limpo, sem escrever por cima
      return { tipo: "ilegivel", motivo: "O plano guardado neste navegador não pôde ser lido." };
    }
  }

  /** Ignora a revisão esperada: com um escritor só, esta aba, não há com quem conflitar. */
  salvar(estado: EstadoOutliers): ResultadoSalvar {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(estado));
      return { tipo: "salvo", revisao: ++this.revisao };
    } catch (causa) {
      return {
        tipo: "erro",
        mensagem: "As últimas alterações estão abertas nesta aba, mas não foram salvas no navegador. Tente salvar novamente ou baixe uma cópia antes de sair.",
        causa,
      };
    }
  }

  /** Não faz nada: hoje o app não ouve outras abas, e "intacto" quer dizer intacto. */
  observar(): () => void {
    return () => {};
  }
}
