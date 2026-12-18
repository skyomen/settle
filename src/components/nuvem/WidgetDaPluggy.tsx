// O WIDGET DA PLUGGY (Fase 4, desenho §1.5, nó T33; o T34 o usa no modo JWT): o
// react-pluggy-connect com o que a casa sempre passa (português, o tema do app, direto no
// MeuPluggy quando a função sabe o conector) e o item avisado assim que aparece.

import { useRef } from "react";
import { PluggyConnect } from "react-pluggy-connect";
import type { Conexao } from "@/lib/nuvem/link";

export function WidgetDaPluggy({ conexao, atualizar, aoVerItem, aoConectar, aoFechar, aoFalharAoAbrir }: {
  conexao: Conexao;
  /** reconectar: o banco que o widget atualiza, com o connect token que a função pediu para ele (pesquisa §3) */
  atualizar?: string;
  /** o primeiro evento que traz o item, antes do OAuth: no celular o OAuth leva a aba embora e o onSuccess pode nunca vir */
  aoVerItem: (itemId: string) => void;
  aoConectar: (itemId: string) => void;
  aoFechar: () => void;
  /** o widget nem carregou (rede, bloqueador de anúncio); o erro de conexão ele mesmo mostra, com o tentar dele */
  aoFalharAoAbrir: () => void;
}) {
  const visto = useRef<string | null>(null);
  return (
    // a chave remonta o widget a cada token: ele lê as props só ao montar
    <PluggyConnect key={conexao.connectToken}
      connectToken={conexao.connectToken}
      selectedConnectorId={conexao.conectorId}
      updateItem={atualizar}
      language="pt"
      theme={document.documentElement.dataset.theme === "light" ? "light" : "dark"}
      onEvent={(e) => {
        const id = "item" in e ? e.item?.id : undefined;
        if (typeof id === "string" && id !== visto.current) {
          visto.current = id;
          aoVerItem(id);
        }
      }}
      onSuccess={({ item }) => aoConectar(item.id)}
      onClose={aoFechar}
      onLoadError={aoFalharAoAbrir}
    />
  );
}
