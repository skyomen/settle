// HISTÓRICO DO MÊS FECHADO (spec 28/07, item 13): quando o mês tem fechamento
// vigente, a Visão Geral troca o checklist por este retrato.
//
// O selo diz quando fechou e oferece a reabertura (com aviso); os números vêm do
// snapshot imutável; as barras PAREADAS põem plano e real lado a lado por grupo;
// os ajustes registrados ficam à vista, e os budgets mostram o consumido no teto.
//
// Pele RV-F4B: dinheiro fala nos tokens novos (entradas mint, saídas coral), os
// rótulos de seção viram eyebrows e "bateu sem conserto" é celebrado em mint.

import { useMemo, useState } from "react";
import { Check, Lock, RotateCcw } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { execucaoDoMes, fechamentoVigente, itensExecutaveis } from "@/lib/fechamento";
import { fmtBRL, fmtCompact, mesLongo } from "@/lib/outliers";
import { Badge, IconChip } from "@/components/outliers/primitives";
import {
  dataCurta, ListaAjustes, NumerosDoSnapshot, tituloAjustes,
} from "@/components/outliers/fechamentoUI";
import { EIXO, GradeY } from "@/components/outliers/axis";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa } from "@/components/outliers/DialogoDaCasa";
import { cn } from "@/lib/utils";

interface Grupo { label: string; plano: number; real: number; cor: string }

/**
 * Barras PAREADAS: para cada grupo, a barra clara do plano e a barra cheia do real,
 * encostadas. É a leitura de "o que eu previa" contra "o que aconteceu" sem precisar
 * de duas telas.
 */
function BarrasPareadas({ grupos }: { grupos: Grupo[] }) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const W = 1200, H = 264, L = 64, R = 16, T = 28, B = 28;
  const vs = grupos.flatMap(g => [g.plano, g.real]);
  const lo = Math.min(0, ...vs), hi = Math.max(0, ...vs) || 1;
  const slot = (W - L - R) / Math.max(grupos.length, 1);
  const bw = Math.min(58, slot * 0.24);
  const vao = 14;
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  const centro = (i: number) => L + i * slot + slot / 2;
  const grade = [0, 1 / 3, 2 / 3, 1].map(f => lo + (hi - lo) * f);
  const CINZA = "hsl(var(--muted-foreground))";

  const barra = (x: number, valor: number, cor: string, opacidade: number) => {
    const y0 = py(Math.max(valor, 0));
    const y1 = py(Math.min(valor, 0));
    return (
      <g>
        <rect x={x} y={y0} width={bw} height={Math.max(y1 - y0, 1.5)} rx={4}
          style={{ fill: cor, opacity: opacidade }} />
        <text x={x + bw / 2} y={valor >= 0 ? y0 - 6 : y1 + 13} textAnchor="middle"
          style={{ fontSize: 10.5, fontWeight: 600, fill: "hsl(var(--foreground))" }}>
          {fmtCompact(valor)}
        </text>
      </g>
    );
  };

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
        aria-label="plano e real do mês fechado, lado a lado">
        <GradeY valores={grade} py={py} W={W} L={L} R={R} fmt={fmtCompact} />
        {lo < 0 && (
          <line x1={L} x2={W - R} y1={py(0)} y2={py(0)}
            stroke={CINZA} strokeWidth={1.2} opacity={0.55} />
        )}
        {grupos.map((g, i) => (
          <g key={g.label} style={{ opacity: indice != null && indice !== i ? 0.45 : 1 }}>
            {barra(centro(i) - vao / 2 - bw, g.plano, CINZA, 0.5)}
            {barra(centro(i) + vao / 2, g.real, g.cor, 1)}
            <text x={centro(i)} y={H - 6} textAnchor="middle"
              style={{ ...EIXO, fill: indice === i ? "hsl(var(--foreground))" : EIXO.fill }}>
              {g.label}
            </text>
          </g>
        ))}
        <FaixasHover
          indices={grupos.map((_, i) => i)} cx={centro} largura={slot} y={T} altura={H - T - B}
          aoMover={aoMover} aoSair={aoSair} />
      </svg>

      <div className="mt-1.5 flex flex-wrap items-center gap-3 txt-secundario text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm" style={{ background: CINZA, opacity: 0.5 }} aria-hidden />
          plano
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm" style={{ background: "hsl(var(--primary))" }} aria-hidden />
          real do fechamento
        </span>
      </div>

      <TooltipGrafico
        ponto={ponto}
        titulo={indice != null ? grupos[indice].label : ""}
        itens={indice != null ? [
          { rotulo: "plano", valor: fmtBRL(grupos[indice].plano, true), cor: CINZA },
          { rotulo: "real", valor: fmtBRL(grupos[indice].real, true), cor: grupos[indice].cor },
          {
            rotulo: "diferença",
            valor: fmtBRL(grupos[indice].real - grupos[indice].plano, true),
          },
        ] : []} />
    </>
  );
}

export default function HistoricoMes({ mi }: { mi: number }) {
  const { estado, reabrirMes } = useOutliers();
  const [reabrindo, setReabrindo] = useState(false);

  const ex = execucaoDoMes(estado, mi);
  const f = fechamentoVigente(ex);

  // o plano de CAIXA do mês: o previsto dos mesmos itens que o fechamento marcou
  const plano = useMemo(() => {
    let entradas = 0, saidas = 0;
    for (const i of itensExecutaveis(estado, mi)) {
      if (i.tipo === "Entrada") entradas += i.previsto; else saidas += i.previsto;
    }
    return { entradas, saidas, sobra: entradas - saidas };
  }, [estado, mi]);

  if (!f) return null;
  const snap = f.resumo;
  const rotulo = mesLongo(estado, mi);

  const grupos: Grupo[] = [
    { label: "entradas", plano: plano.entradas, real: snap.entradas, cor: "hsl(var(--positive))" },
    { label: "saídas", plano: plano.saidas, real: snap.saidas, cor: "hsl(var(--negative))" },
    { label: "sobra", plano: plano.sobra, real: snap.sobra, cor: "hsl(var(--primary))" },
  ];

  return (
    <section className="min-w-0 rounded-2xl bg-card p-4 hairline card-hover md:p-5">
      {/* selo do fechamento */}
      <div className="flex flex-wrap items-center gap-2.5">
        <IconChip Icone={Lock} cor="hsl(var(--positive))" tamanho={34} />
        <div className="min-w-0 grow basis-56">
          <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
            Mês fechado em {dataCurta(f.em)}
            <Badge tone="equilibrado">Fechado</Badge>
          </h2>
          <p className="mt-0.5 txt-corpo text-muted-foreground">
            o retrato de {rotulo} está gravado: abaixo, o que de fato aconteceu ao lado do que estava no plano
          </p>
        </div>
        <Button variant="ghost" size="sm" className="text-muted-foreground"
          onClick={() => setReabrindo(true)}>
          <RotateCcw size={14} className="mr-1.5" aria-hidden /> Reabrir
        </Button>
      </div>

      <div className="mt-3.5">
        <NumerosDoSnapshot snap={snap} tamanho={22} />
      </div>

      {/* o gráfico ocupa a largura toda: pareado só se lê bem quando as barras têm ar */}
      <div className="mt-4 min-w-0">
        <div className="eyebrow">Plano contra o real</div>
        <p className="mb-1.5 mt-0.5 txt-corpo text-muted-foreground">
          os itens executáveis pelo previsto, e do lado o que o fechamento gravou
        </p>
        <BarrasPareadas grupos={grupos} />
      </div>

      <div className="mt-4 grid gap-3.5 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="eyebrow">
            {tituloAjustes(ex.ajustes.length, "Nenhum ajuste no mês")}
          </div>
          {ex.ajustes.length === 0 ? (
            /* conta batida sem conserto: a frase ganha o banho mint da celebração */
            <p className="mt-1.5 inline-flex items-start gap-1.5 rounded-lg bg-positive/10 px-3 py-2 txt-corpo text-positive">
              <Check size={14} strokeWidth={3} className="mt-0.5 shrink-0" aria-hidden />
              o extrato bateu sem conserto: nada precisou ser lançado nem justificado.
            </p>
          ) : (
            <div className="mt-1.5"><ListaAjustes ajustes={ex.ajustes} /></div>
          )}
        </div>

        {estado.budgets.length > 0 && (
          <div className="min-w-0">
            <div className="eyebrow">Budgets no teto</div>
            <ul className="mt-1.5 space-y-2">
                {estado.budgets.map(b => {
                  const c = snap.budgetsConsumidos[b.id] ?? 0;
                  const teto = Math.max(b.teto, 0);
                  const passou = teto > 0 && c > teto;
                  const escala = Math.max(teto, c, 1);
                  return (
                    <li key={b.id}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex items-center gap-2 txt-corpo">
                          {/* a cor de identidade do budget identifica; o status fica com a barra */}
                          <i className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: b.cor ?? "hsl(var(--primary))" }} aria-hidden />
                          {b.nome}
                        </span>
                        <span className="nums txt-corpo">
                          <b className={cn("font-semibold", passou && "text-warning-fg")}>{fmtBRL(c)}</b>
                          <span className="text-muted-foreground"> de {fmtBRL(teto)}</span>
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full surface-2" role="presentation">
                        <div className="h-full rounded-full"
                          style={{
                            width: `${(Math.max(c, 0) / escala * 100).toFixed(1)}%`,
                            background: passou ? "hsl(var(--warning))" : "hsl(var(--primary))",
                          }} />
                      </div>
                    </li>
                  );
                })}
            </ul>
          </div>
        )}
      </div>

      <AlertDialog open={reabrindo} onOpenChange={setReabrindo}>
        <AlertaDaCasa marca="mês fechado">
          <AlertDialogHeader>
            <AlertDialogTitle>Reabrir {rotulo}?</AlertDialogTitle>
            <AlertDialogDescription>
              O mês volta a ser editável e deixa de servir de base para o saldo esperado dos meses
              seguintes, que serão recalculados. O fechamento de {dataCurta(f.em)} continua no
              registro, e dá para fechar de novo quando quiser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter fechado</AlertDialogCancel>
            <AlertDialogAction onClick={() => reabrirMes(mi)}>Reabrir o mês</AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>
    </section>
  );
}
