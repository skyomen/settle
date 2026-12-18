// BUDGETS COM BARRAS: a peça inteira anda por UMA régua, o COMPROMETIDO do ciclo, o
// maior entre o CONSUMIDO (consumoBudgetCicloRealizado: ticks, ajustes e avulsas
// tickadas) e o MARCADO ATÉ HOJE (consumoBudgetCicloAteHoje). Barra e "% do teto"
// passaram para ela na Frente A (spec de 08/08), pelo caso de um budget em que a barra
// dizia só o realizado, uma fração pequena do teto, com a linha de baixo falando
// "marcado no ciclo" e "ainda cabem" na outra medida, e o dono esperava a barra no
// comprometido. O NÚMERO FORTE ("R$ X de R$ Y") veio por último (print do dono, 10/08):
// a Frente A o deixou de fora por decisão de margem ("o número forte segue o realizado,
// o spec só mudou barra e %") e a MESMA linha voltou a falar duas línguas, barra no
// comprometido com a manchete no realizado. Nos budgets em
// que realizado e marcado andam juntos a contradição nem aparece; ali ela gritava.
// O gasto real não some da peça: desce para a linha de baixo quando divergir do
// marcado até hoje. Só o ALARME segue lendo o REALIZADO: cor de atenção e frase de
// saída apenas quando o gasto real passa o teto (regra de 30/07: alarme é gasto
// real; plano acima do teto é compromisso, não estouro). Comprometido passando o
// teto sem gasto estourado é barra cheia no tom quieto, com frase informativa no
// muted, nunca de bronca.
//
// A PALAVRA "PLANEJADO" SAIU DO RÓTULO (pedido de 01/08): com a barra enxergando as
// linhas ligadas só pelo nome (era da etiqueta), um "planejado" acima do teto lia como
// bug, como se o planejado fosse o teto. O número está certo, a palavra que confundia: virou
// "marcado no ciclo" e, na Frente A, "marcado até hoje", porque o valor já cortava no
// relógio desde o conserto do marcado-até-hoje (08/08) e era o rótulo que mentia o
// recorte, prometendo a janela inteira para um número que para em hoje.
//
// O "ainda cabem" ganhou peso desde o spec de 30/07: é exatamente o que o mês RESERVA
// no forecast quando nada mais for gasto, e é por isso que ele nunca mente para cima.
//
// AJ-F4, item 1 da auditoria: cor de identidade do budget nunca vira cor de status.
// O preenchimento é sempre neutro (primary) ou semântico (warning no estouro); a cor
// de identidade vive só no ponto ao lado do nome.

import { EstadoOutliers, Budget } from "@/types/outliers";
import { janelaDoCiclo } from "@/lib/ciclo";
import { leituraDoBudget } from "@/lib/leituraBudget";
import { anoMes, fmtBRL, mesIndexHoje } from "@/lib/outliers";
import { corDoBudget } from "@/components/outliers/paletaBudgets";
import { cn } from "@/lib/utils";
import { BarraLava } from "@/components/outliers/BarraLava";

/**
 * Quantos dias faltam para a janela do ciclo virar, contando de hoje. Só faz
 * sentido no mês corrente do plano; fora dele devolve null e a UI fica quieta.
 */
export function diasParaVirada(
  estado: EstadoOutliers, budget: Budget, mi: number, hoje: Date,
): number | null {
  if (mesIndexHoje(estado) !== mi) return null;
  const j = janelaDoCiclo(estado, budget, mi);
  const { ano, mes } = anoMes(estado, j.fim.mi);
  const fim = new Date(ano, mes - 1, j.fim.dia);
  const umDia = 24 * 60 * 60 * 1000;
  const hoje0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const dias = Math.round((fim.getTime() - hoje0.getTime()) / umDia) + 1;
  return dias > 0 ? dias : null;
}

export default function BudgetBars({ estado, mi, aoAbrir }: { estado: EstadoOutliers; mi: number; aoAbrir?: (budget: Budget) => void }) {
  if (estado.budgets.length === 0) return null;
  const hoje = new Date();

  return (
    // respiro entre budgets: cada barra é um bloco de leitura, não uma pilha apertada
    <div className="space-y-5">
      {estado.budgets.map((b, i) => {
        // a regra da leitura mora em lib/leituraBudget (extraída daqui em 11/12, para a
        // tela do celular ler o mesmo número): comprometido = maior entre gasto e marcado
        const {
          consumido, planejado, teto, comprometido, cabem, estourou, pctTeto, sobra,
        } = leituraDoBudget(estado, b, mi);
        // preenchimento: neutro da marca, ou atenção quando estourou. Nunca a cor de identidade do budget.
        const segueCartao = b.ciclo?.tipo === "cartao";
        const janela = segueCartao ? janelaDoCiclo(estado, b, mi) : null;
        const virada = segueCartao ? diasParaVirada(estado, b, mi, hoje) : null;

        return (
          <div key={b.id}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="flex flex-wrap items-center gap-2 txt-corpo font-medium">
                {/* identidade do budget: só aqui, nunca no preenchimento da barra */}
                <i className="h-2.5 w-2.5 shrink-0 rounded-full" data-cor={corDoBudget(b, i)}
                  style={{ background: corDoBudget(b, i) }} aria-hidden />
                {aoAbrir ? <button type="button" id={`abrir-budget-${b.id}`} onClick={() => aoAbrir(b)}
                  className="min-h-11 rounded text-left underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Ver ciclo e reserva de ${b.nome}`}>{b.nome}</button> : b.nome}
                {/* a janela do ciclo e a virada como chips discretos, na gramática da casa */}
                {janela && (
                  <span className="chip nums px-2 py-[2px] txt-micro font-normal text-muted-foreground">
                    ciclo de {janela.rotulo}
                  </span>
                )}
                {virada != null && (
                  <span className="chip nums px-2 py-[2px] txt-micro font-normal text-muted-foreground">
                    {virada === 1 ? "vira amanhã" : `vira em ${virada} dias`}
                  </span>
                )}
              </span>
              <span className="nums txt-corpo">
                {/* O NÚMERO FORTE mostra o COMPROMETIDO, a mesma medida da barra e do
                    %. Era o realizado (decisão de margem da Frente A) e um print
                    (10/08) cobrou o preço: a barra no comprometido e a manchete no
                    realizado, cada uma dizendo um número diferente.
                    O gasto real desce para a linha de baixo quando divergir. */}
                <b className={cn("font-display font-semibold tracking-tight", estourou && "text-warning-fg")}>{fmtBRL(comprometido)}</b>
                <span className="text-muted-foreground"> de {fmtBRL(teto)}</span>
              </span>
            </div>

            {/* A LAVA (11/12): o tubo com o limite tracejado. Passou do teto, a escala
                cresce e a lava atravessa o tracejado, à vista; o fim da barra nunca finge
                "no limite" quando já passou, o receio que tirou os traços em 31/07. */}
            <BarraLava className="mt-1.5" altura="h-2.5" valor={comprometido} limite={teto}
              tom={estourou ? "passou" : "marca"} />

            <div className="nums mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 txt-secundario text-muted-foreground">
              {teto > 0 && <span className={cn(estourou && "text-warning-fg")}>{pctTeto}% do teto</span>}
              {/* "marcado até hoje", nunca "planejado" (01/08) nem "no ciclo" (Frente A:
                  o valor corta no relógio e o rótulo antigo prometia a janela inteira).
                  Só aparece enquanto passa do consumido: alcançado, sai de cena. */}
              {planejado > consumido && <span>marcado até hoje {fmtBRL(planejado)}</span>}
              {/* O GASTO REAL dito com todas as letras sempre que divergir do marcado
                  até hoje (print de 10/08): com a manchete no comprometido, o
                  realizado sumiria da peça sem esta linha, e o zero de
                  quem só marcou também é informação ("gasto real R$ 0"). Quando as
                  duas medidas coincidem, a manchete já disse tudo e repetir é ruído. */}
              {consumido !== planejado && <span>gasto real {fmtBRL(consumido)}</span>}
              {/* UMA frase de fecho por barra. Alarme é só gasto real (30/07); o
                  comprometido passando o teto vira informação no tom quieto, nunca
                  bronca, e ela toma o lugar do "ainda cabem R$ 0", que naquele estado
                  não teria nada a dizer. */}
              {estourou
                ? <span className="text-warning-fg">passou {fmtBRL(-sobra)}, cabe rever no próximo mês</span>
                : teto > 0 && comprometido > teto
                  ? <span>comprometido passa o teto em {fmtBRL(comprometido - teto)}</span>
                  : teto > 0 && <span>ainda cabem {fmtBRL(cabem)}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
