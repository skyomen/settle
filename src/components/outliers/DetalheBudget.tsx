import { useEffect, useRef } from "react";
import { ArrowRight, X } from "lucide-react";
import type { Budget, EstadoOutliers } from "@/types/outliers";
import { composicaoReservaDoCiclo, composicaoReservasNoMes, consumoBudgetCicloRealizado } from "@/lib/ciclo";
import { fmtBRLcent, mesLongo } from "@/lib/outliers";
import { useAbrirRecorte } from "@/hooks/useAbrirRecorte";

export default function DetalheBudget({ estado, budget, mi, aoFechar }: {
  estado: EstadoOutliers; budget: Budget; mi: number; aoFechar: () => void;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const abrirRecorte = useAbrirRecorte("Budgets");
  const ciclo = composicaoReservaDoCiclo(estado, budget, mi);
  const nesteMes = composicaoReservasNoMes(estado, mi).find(r => r.budget.id === budget.id);
  const realizado = consumoBudgetCicloRealizado(estado, budget, mi);
  const encerrado = ciclo.status === "encerrado" || ciclo.status === "mes-fechado";
  useEffect(() => { titulo.current?.focus({ preventScroll: true }); }, [budget.id]);

  return <section id="detalhe-budget" aria-labelledby="titulo-detalhe-budget" className="rounded-xl border border-border bg-card p-4 sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 ref={titulo} id="titulo-detalhe-budget" tabIndex={-1} className="font-display text-xl font-semibold focus-visible:outline-none">{budget.nome}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Ciclo de consumo: {ciclo.janela.rotulo}.</p>
        <p className="mt-1 text-xs text-muted-foreground">{budget.ciclo?.tipo === "cartao" ? `Segue o ciclo de ${budget.ciclo.cartao}.` : "Configurado por mês-calendário."}</p>
      </div>
      <button type="button" aria-label="Fechar detalhe do budget" onClick={aoFechar} className="flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X size={18} aria-hidden /></button>
    </div>
    <dl className="mt-4 divide-y divide-border/60 text-sm">
      {[
        ["Teto do ciclo", ciclo.teto],
        ["Consumo realizado no ciclo", realizado],
        ["Compromissos de todo o ciclo", ciclo.comprometido],
        [`Reserva no caixa de ${mesLongo(estado, ciclo.mesCaixa)}`, ciclo.valor],
      ].map(([rotulo, valor]) => <div key={String(rotulo)} className="flex items-baseline justify-between gap-3 py-3">
        <dt>{rotulo}</dt><dd className="nums shrink-0 font-semibold">{fmtBRLcent(Number(valor))}</dd>
      </div>)}
    </dl>
    <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">
      {encerrado ? "Este ciclo está encerrado. O teto que não foi consumido deixou de reservar dinheiro."
        : "A reserva é o que falta para o teto após os compromissos do ciclo. Quando um gasto entra, ele ocupa essa parte do budget."}
      {" "}O cartão ou a conta de cada lançamento define quando o dinheiro sai. Um pagamento em caixa já consome o envelope, mesmo que ele siga um ciclo de cartão.
    </p>
    {ciclo.cadastroIncompleto && <p className="mt-3 text-sm text-warn">Complete fechamento e vencimento do cartão. Enquanto isso, a reserva usa o mês-calendário.</p>}
    {nesteMes && nesteMes.cicloMi !== ciclo.cicloMi && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
      No caixa de {mesLongo(estado, mi)}, a reserva deste budget é <strong className="nums text-foreground">{fmtBRLcent(nesteMes.valor)}</strong>, referente ao ciclo {nesteMes.janela.rotulo}.
      {(nesteMes.status === "encerrado" || nesteMes.status === "mes-fechado") && " Esse ciclo já encerrou; os lançamentos continuam compondo as respectivas faturas."}
    </p>}
    <button type="button" id={`lancamentos-budget-${budget.id}`} onClick={() => abrirRecorte({ mi, budgetId: budget.id, titulo: `Lançamentos de ${budget.nome}` })}
      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded text-left text-sm font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      Ver lançamentos no caixa de {mesLongo(estado, mi)}<ArrowRight size={16} aria-hidden className="shrink-0" />
    </button>
  </section>;
}
