import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Calculator, ChevronDown } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { useMemoriaNavegacao } from "@/contexts/memoriaNavegacao";
import { demonstrativoDoMes, type ParcelaDemonstrativo } from "@/lib/demonstrativo";
import { composicaoReservasNoMes } from "@/lib/ciclo";
import { fmtBRLcent, mesLongo } from "@/lib/outliers";
import { useAbrirRecorte } from "@/hooks/useAbrirRecorte";
import { cn } from "@/lib/utils";

export default function MemoriaDoMes({ id, mi, origem }: { id: string; mi: number; origem: string }) {
  const { estado } = useOutliers();
  const navigate = useNavigate();
  const memoria = useMemoriaNavegacao();
  const abrirRecorte = useAbrirRecorte(origem);
  const [aberta, setAberta] = useState(() => memoria.ler<boolean>(id) ?? false);
  const ref = useRef<HTMLDetailsElement>(null);
  const d = useMemo(() => demonstrativoDoMes(estado, mi), [estado, mi]);
  const reservas = useMemo(() => composicaoReservasNoMes(estado, mi), [estado, mi]);

  useEffect(() => { memoria.guardar(id, aberta); }, [aberta, memoria, id]);

  const investigar = (p: ParcelaDemonstrativo) => {
    if (p.destino === "lancamentos") abrirRecorte({ mi, titulo: p.rotulo,
      ...(p.id === "entradas" ? { receitas: true } : p.id === "despesas" ? { despesas: true } : { tipo: p.tipo }) });
    else if (p.destino) navigate("/" + p.destino);
  };
  const parcelas = (ps: ParcelaDemonstrativo[], grupo: string) => (
    <dl className="divide-y divide-border/60">
      {ps.filter(p => p.valor !== 0 || p.id === "reserva").map(p => (
        <div key={p.id} className="flex items-start justify-between gap-3 py-3">
          <dt className="min-w-0">
            {p.destino && p.id !== "entradas-restantes" && p.id !== "saidas-restantes" ? (
              <button type="button" id={`${id}-${grupo}-${p.id}`} onClick={() => investigar(p)}
                className="inline-flex min-h-11 items-center gap-1 text-left text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                {p.rotulo}<ArrowRight size={13} aria-hidden className="shrink-0" />
              </button>
            ) : <span className="text-sm font-medium">{p.rotulo}</span>}
            <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">{p.explicacao}</p>
          </dt>
          <dd className={cn("nums shrink-0 pt-3 text-sm font-semibold", p.valor < 0 ? "text-neg" : "text-foreground")}>
            {fmtBRLcent(p.valor)}
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <details ref={ref} id={id} open={aberta} onToggle={e => setAberta(e.currentTarget.open)}
      data-testid="memoria-do-mes" className="group rounded-xl border border-border bg-card scroll-mt-24">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl [&::-webkit-details-marker]:hidden">
        <Calculator size={17} aria-hidden />
        <span className="min-w-0 flex-1">De onde vêm os valores de {mesLongo(estado, mi)}</span>
        <ChevronDown size={16} aria-hidden className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      {aberta && <div className="space-y-6 border-t border-border px-4 py-4 sm:px-5">
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          A sobra mede o movimento do mês. O saldo final também inclui o dinheiro que veio antes.
          Valores confirmados substituem as previsões; a reserva é apenas o que o budget ainda pode comprometer neste mês de pagamento.
        </p>
        <div className="grid gap-6 xl:grid-cols-2">
          <section aria-label="Composição da sobra">
            <h3 className="font-display text-lg font-semibold">Sobra do mês</h3>
            {parcelas(d.fluxo, "fluxo")}
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3 font-semibold">
              <span>Sobra {d.fechado ? "do plano do mês" : "projetada"}</span>
              <span className="nums" data-testid="memoria-sobra">{fmtBRLcent(d.sobra)}</span>
            </div>
          </section>
          <section aria-label="Do realizado ao saldo final">
            <h3 className="font-display text-lg font-semibold">Do realizado ao fim do mês</h3>
            <div className="flex flex-wrap justify-between gap-2 py-3 text-sm">
              <span>Saldo calculado após o realizado</span>
              <strong className="nums">{fmtBRLcent(d.saldoRealizado)}</strong>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              No mês, já entraram {fmtBRLcent(d.entradasRealizadas)} e saíram {fmtBRLcent(d.saidasRealizadas)}.
              Esses fatos já estão no saldo acima.
            </p>
            {parcelas(d.ponte, "ponte")}
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3 font-semibold">
              <span>{d.fechado ? "Saldo validado no fechamento" : "Saldo projetado no fim"}</span>
              <span className="nums" data-testid="memoria-saldo-final">{fmtBRLcent(d.saldoProjetado)}</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              O realizado vem dos registros confirmados. Um saldo informado de conta confere a distribuição;
              o fechamento registra a base consolidada dos meses seguintes.
            </p>
          </section>
        </div>
        {Math.abs(d.ajusteFatura) > 0.005 && <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Os pagamentos confirmados de fatura diferem do previsto em <strong className="nums text-foreground">{fmtBRLcent(d.ajusteFatura)}</strong>.
          O caixa usa o valor confirmado; a composição das compras permanece com os valores lançados.
          {" "}<button type="button" className="min-h-11 underline underline-offset-4" onClick={() => navigate("/contas-cartoes")}>Conferir faturas</button>.
        </p>}
        {reservas.length > 0 && <section aria-label="Reservas por ciclo de pagamento">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold">Reserva por budget</h3>
            <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={() => navigate("/budgets")}>Ver ciclos e consumo</button>
          </div>
          <ul className="divide-y divide-border/60">
            {reservas.map(r => <li key={r.budget.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <button type="button" id={`${id}-budget-${r.budget.id}`} onClick={() => navigate("/budgets", { state: { budgetId: r.budget.id } })}
                  className="min-h-11 text-left text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-current">{r.budget.nome}</button>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Ciclo {r.janela.rotulo}. {r.status === "encerrado" || r.status === "mes-fechado" ? "Encerrado: não reserva novo gasto." : `Teto ${fmtBRLcent(r.teto)}; comprometido ${fmtBRLcent(r.comprometido)}.`}
                  {r.cadastroIncompleto && " Complete fechamento e vencimento do cartão para definir o mês da reserva."}
                </p>
              </div>
              <strong className="nums shrink-0 pt-3 text-sm">{fmtBRLcent(r.valor)}</strong>
            </li>)}
          </ul>
        </section>}
        {d.pendentes.length > 0 && <details className="border-t border-border pt-3">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Pendências do checklist ({d.pendentes.length})</summary>
          <ul className="divide-y divide-border/60">
            {d.pendentes.map(p => <li key={p.chave} className="flex items-center justify-between gap-3 py-2 text-sm">
              <button type="button" className="min-h-11 text-left underline decoration-border underline-offset-4" onClick={() => abrirRecorte({ mi, titulo: p.descricao,
                ...(p.cartao ? { ondes: [p.cartao] } : { ids: p.linhaId ? [p.linhaId] : undefined }) })}>{p.descricao}</button>
              <span className="nums shrink-0">{fmtBRLcent(p.previsto)}</span>
            </li>)}
          </ul>
        </details>}
        {d.ajustes.length > 0 && <section aria-label="Ajustes e notas do mês" className="border-t border-border pt-3">
          <h3 className="font-display text-lg font-semibold">Ajustes e notas do mês</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Ajustes financeiros já estão incluídos nos totais acima. Notas de conferência apenas explicam diferenças.</p>
          <dl className="mt-2 divide-y divide-border/60">
            {d.ajustes.map(a => <div key={a.id} className="flex items-start justify-between gap-3 py-3 text-sm">
              <dt className="min-w-0">{a.descricao}<span className="mt-1 block text-xs text-muted-foreground">{a.tipo === "justificativa" ? "Nota de conferência" : a.categoria || "Sem categoria"}</span></dt>
              <dd className="nums shrink-0 font-medium">{a.tipo === "justificativa" ? "Sem efeito no caixa" : fmtBRLcent(a.valor)}</dd>
            </div>)}
          </dl>
        </section>}
      </div>}
    </details>
  );
}
