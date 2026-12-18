// A FAIXA DE DICAS DO CELULAR (Fase 1b, 12/12): a zona separada do dinheiro. Nasceu no
// Fluxo de caixa ("o que é dinheiro e dicas", pedido de 11/12) e serve a toda tela do
// celular que tem conselho a dar: carrossel de cartões tingidos pelo tom, cada um com a
// frase em negrito e o "e daí?" em cinza. Quem escreve a dica é o motor ou a tela que
// já tem os números; aqui só se desenha.

import { Sparkles } from "lucide-react";
import type { Dica } from "@/lib/outliers";

const TOM_DA_DICA: Record<Dica["tone"], { cor: string; nome: string }> = {
  alerta: { cor: "hsl(var(--negative))", nome: "Alerta" },
  atencao: { cor: "hsl(var(--warning))", nome: "Atenção" },
  boa: { cor: "hsl(var(--positive))", nome: "Boa notícia" },
  info: { cor: "hsl(var(--primary))", nome: "Para saber" },
};

export function FaixaDeDicas({ dicas }: { dicas: Dica[] }) {
  const varias = dicas.length > 1;
  return (
    <section aria-label="Dicas do Settle" className="mt-10 border-t border-border pt-6">
      <div className="flex items-center gap-2">
        <Sparkles size={16} className="text-primary" aria-hidden />
        <h2 className="text-[17px] font-semibold tracking-tight">Dicas do Settle</h2>
        <span className="ml-auto txt-micro text-muted-foreground nums">{dicas.length} {dicas.length === 1 ? "dica" : "dicas"}</span>
      </div>
      {varias && <p className="txt-micro text-muted-foreground">deslize para o lado</p>}
      <ul className="-mx-4 mt-3 flex items-start snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 scrollbar-none">
        {dicas.map(d => {
          const tom = TOM_DA_DICA[d.tone];
          return (
            <li key={d.id} className={`relative shrink-0 snap-start overflow-hidden rounded-[20px] border p-4 ${varias ? "w-[80%]" : "w-full"}`}
              style={{
                borderColor: `color-mix(in srgb, ${tom.cor} 28%, transparent)`,
                background: `linear-gradient(160deg, color-mix(in srgb, ${tom.cor} 13%, transparent), transparent 62%), hsl(var(--card))`,
              }}>
              <p className="flex items-center gap-1.5 txt-micro font-medium" style={{ color: tom.cor }}>
                <i className="h-1.5 w-1.5 rounded-full" style={{ background: tom.cor, boxShadow: `0 0 8px ${tom.cor}` }} aria-hidden />
                {tom.nome}
              </p>
              <p className="mt-2 text-[15px] font-semibold leading-snug">{d.texto}</p>
              {d.detalhe && <p className="mt-1 txt-corpo leading-snug text-muted-foreground">{d.detalhe}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
