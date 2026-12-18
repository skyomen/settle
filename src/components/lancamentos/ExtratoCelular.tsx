// O EXTRATO DO CELULAR (Fase 1b). Em 390px a tabela-mãe virava meia tela por linha e
// empurrava o valor para fora da borda: no celular a leitura é a do extrato do banco,
// uma linha por registro com o valor sempre à vista, agrupada por dia quando a ordem é
// por data.
//
// Esta peça só DESENHA. Quem filtra, ordena, soma, abre o editor e exclui é a
// LancamentosPage, a mesma do desktop: o item chega pronto, com o texto e a ação.

import { useState } from "react";
import { ArrowLeftRight, ChevronDown, Landmark } from "lucide-react";
import { Valor } from "@/components/inicio/Privacidade";
import { SeloComDisco } from "@/components/outliers/logosBancos";
import { TRACO_NATUREZA } from "@/lib/naturezaUI";
import type { NaturezaLinha } from "@/types/outliers";
import { cn } from "@/lib/utils";

export interface ItemExtrato {
  chave: string;
  descricao: string;
  /** "Categoria · 7/10 · Budget": já montado pela página */
  sub: string;
  /** onde bateu, para o selo; transferência não tem selo de banco */
  onde?: string;
  cor?: string;
  transferencia?: boolean;
  natureza?: NaturezaLinha;
  /** o valor que a linha mostra, com o sinal já decidido */
  valor: string;
  entrada?: boolean;
  /** "plano R$ X" quando o efetivo difere do plano */
  nota?: string;
  /** o rótulo do dia, para o agrupamento; null sai sem cabeçalho */
  grupo: string | null;
  rotuloAcessivel: string;
  aoAbrir: () => void;
}

const PASSO = 40;

export function ExtratoCelular({ itens }: { itens: ItemExtrato[] }) {
  const [qtd, setQtd] = useState(PASSO);
  const visiveis = itens.slice(0, qtd);
  const resta = itens.length - visiveis.length;

  // grupos consecutivos: a ordem é a da página, o cabeçalho só aparece quando o dia muda
  const blocos: { grupo: string | null; itens: ItemExtrato[] }[] = [];
  for (const it of visiveis) {
    const ultimo = blocos[blocos.length - 1];
    if (ultimo && ultimo.grupo === it.grupo) ultimo.itens.push(it);
    else blocos.push({ grupo: it.grupo, itens: [it] });
  }

  return (
    <div data-testid="extrato-celular">
      {blocos.map((b, i) => (
        <section key={`${b.grupo ?? "sem"}-${i}`} aria-label={b.grupo ?? undefined} className={cn(i > 0 && "mt-4")}>
          {b.grupo && (
            <h2 className="mb-1.5 px-1 txt-micro font-medium text-muted-foreground">{b.grupo}</h2>
          )}
          <ul className="overflow-hidden rounded-[20px] border border-border bg-card">
            {b.itens.map((it, k) => (
              <li key={it.chave} className={cn(k > 0 && "border-t border-border")}>
                <button type="button" onClick={it.aoAbrir} aria-label={it.rotuloAcessivel}
                  className="pressionavel flex w-full items-center gap-3 px-3.5 py-3 text-left">
                  <Selo item={it} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] leading-snug">{it.descricao}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 txt-micro text-muted-foreground">
                      {it.natureza && (
                        <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", TRACO_NATUREZA[it.natureza])} />
                      )}
                      <span className="min-w-0 break-words">{it.sub}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cn("block text-[14px] font-semibold nums",
                      it.entrada ? "text-positive" : "text-foreground")}>
                      <Valor ordem={Math.min(k, 8)}>{it.valor}</Valor>
                    </span>
                    {it.nota && (
                      <span className="block txt-micro text-muted-foreground nums">
                        <Valor>{it.nota}</Valor>
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {resta > 0 && (
        <button type="button" onClick={() => setQtd(q => q + PASSO)}
          className="pressionavel mx-auto mt-4 flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 txt-corpo font-medium">
          Mostrar mais {Math.min(resta, PASSO)}
          <ChevronDown size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

function Selo({ item }: { item: ItemExtrato }) {
  // conta corrente não tem marca: ganha o prédio de banco, como no Início
  if (item.transferencia || !item.cor || !item.onde) {
    const Icone = item.transferencia ? ArrowLeftRight : Landmark;
    return (
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card-elevated text-muted-foreground">
        <Icone size={17} strokeWidth={1.75} />
      </span>
    );
  }
  return (
    <SeloComDisco nome={item.onde} tamanho={36} cor={item.cor} />
  );
}
