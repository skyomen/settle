// A PÁGINA BUDGETS DO CELULAR (Fase 1b, 11/12). Uma pergunta por tela: "quanto ainda
// posso gastar, e em quê?". O número que responde fica no topo (o que cabe, e quanto
// isso dá por dia até a virada); cada envelope vira uma linha com o que ainda cabe à
// direita e uma barra com a marquinha de HOJE, para o olho ver na hora se o gasto está
// à frente do calendário.
//
// A cor de cada budget continua sendo IDENTIDADE (o ponto ao lado do nome, como no
// desktop); a cor da barra é a SITUAÇÃO. Só o gasto real passando o teto acende o
// coral (regra de 30/07). Todas as contas vêm do motor: leituraDoBudget, ritmoDoCiclo,
// situacaoDoBudget, cabePorDia. O desktop segue na BudgetsPage de sempre.

import { useMemo, useState } from "react";
import { ChevronRight, SlidersHorizontal } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { consumoBudgetCicloRealizado, janelaDoCiclo } from "@/lib/ciclo";
import { composicaoPorCategoria } from "@/lib/composicao";
import { fmtBRLcent } from "@/lib/outliers";
import { BarraLava } from "@/components/outliers/BarraLava";
import { cicloDeReferencia, EnvelopeDoMes, envelopesDoMes, rotuloVirada } from "./envelopes";
import { ritmoDoCiclo } from "@/lib/leituraBudget";
import { corDoBudget } from "@/components/outliers/paletaBudgets";
import { Segmented } from "@/components/outliers/primitives";
import { Donut, FatiaDonut } from "@/components/outliers/charts";
import BudgetsManager from "@/components/outliers/BudgetsManager";
import ComposicaoPorCategoria from "@/components/outliers/ComposicaoPorCategoria";
import DetalheBudget from "@/components/outliers/DetalheBudget";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { cn } from "@/lib/utils";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";

/** a situação em poucas palavras; a conta inteira fica no aria-label e no detalhe */
function frase(e: EnvelopeDoMes): string {
  const l = e.leitura;
  switch (e.situacao) {
    case "passou": return "estourou";
    case "comprometido": return `marcado passa ${fmtBRLcent(l.excedenteComprometido)}`;
    case "acima": return "acima do ritmo";
    default: return "no ritmo";
  }
}

/**
 * UMA LINHA DE ENVELOPE, a mesma no Início e na página. Compacta e sem reticências:
 * nome e o que ainda cabe numa linha, a lava com o limite tracejado e a marquinha de
 * hoje, e embaixo o "de quanto" com a situação em duas palavras. Nada trunca: um nome
 * longo quebra de linha em vez de virar "...".
 */
export function LinhaDoBudget({ e, ordem = 10, aoAbrir, cicloDiferente }: {
  e: EnvelopeDoMes; ordem?: number; aoAbrir?: () => void; cicloDiferente?: boolean;
}) {
  const l = e.leitura;
  const passou = e.situacao === "passou";
  const Raiz = aoAbrir ? "button" : "div";
  return (
    <Raiz {...(aoAbrir ? { type: "button" as const, onClick: aoAbrir } : {})}
      className={cn("block w-full px-4 py-3 text-left", aoAbrir && "pressionavel")}
      aria-label={aoAbrir ? `${e.budget.nome}: ${passou
        ? `estourou ${fmtBRLcent(-l.sobra)} acima do teto`
        : `cabem ${fmtBRLcent(l.cabem)}, ${frase(e)}`}` : undefined}>
      <div className="flex items-baseline gap-2.5">
        <span aria-hidden className="ponto-lava h-2.5 w-2.5 shrink-0 translate-y-[-1px]" style={{ "--lava-cor": e.cor } as import("react").CSSProperties} />
        <p className="min-w-0 flex-1 break-words text-[14px] font-medium leading-snug">{e.budget.nome}</p>
        <p className={cn("shrink-0 text-[14px] font-semibold nums", passou && "text-destructive")}>
          <Valor ordem={ordem}>{passou ? `+${fmtBRLcent(-l.sobra)}` : fmtBRLcent(l.cabem)}</Valor>
        </p>
        {aoAbrir && <ChevronRight size={15} className="-mr-1 shrink-0 self-center text-muted-foreground" aria-hidden />}
      </div>
      <BarraLava className="mt-2" altura="h-2.5" valor={l.comprometido} limite={l.teto}
        hoje={e.ritmo.decorrido} tom={passou ? "passou" : "marca"} />
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 txt-micro text-muted-foreground nums">
        <span><Valor ordem={ordem}>{fmtBRLcent(l.comprometido)}</Valor> de <Valor ordem={ordem}>{fmtBRLcent(l.teto)}</Valor>
          {cicloDiferente ? ` · ${e.rotuloCiclo}` : ""}</span>
        <span className={cn(passou && "text-destructive")}>{frase(e)}</span>
      </p>
    </Raiz>
  );
}

// ---------- a página ----------

type Aba = "budget" | "categoria";

export default function BudgetsCelular() {
  const { estado, mesSel: mi } = useOutliers();
  const [aba, setAba] = useState<Aba>("budget");
  const [aberto, setAberto] = useState<string | null>(null);
  const [gerenciar, setGerenciar] = useState(false);

  const envelopes = useMemo(() => envelopesDoMes(estado, mi, new Date()), [estado, mi]);
  const semTeto = estado.budgets.filter(b => !(b.teto > 0));
  const ref = cicloDeReferencia(estado);
  const janela = ref ? janelaDoCiclo(estado, ref, mi) : null;
  const ritmoRef = ref ? ritmoDoCiclo(estado, ref, mi, new Date()) : null;
  const cabe = envelopes.reduce((s, e) => s + e.leitura.cabem, 0);
  const porDia = envelopes.reduce((s, e) => s + e.porDia, 0);
  const tetos = envelopes.reduce((s, e) => s + e.leitura.teto, 0);
  const comprometido = envelopes.reduce((s, e) => s + e.leitura.comprometido, 0);
  const passaram = envelopes.filter(e => e.situacao === "passou").length;

  const composicao = useMemo(() => composicaoPorCategoria(estado, mi), [estado, mi]);
  const temSaidas = composicao.totalPositivo > 0 || composicao.abatimentos.length > 0;
  const fatias = useMemo<FatiaDonut[]>(() => estado.budgets
    .map((b, i) => ({ label: b.nome, valor: consumoBudgetCicloRealizado(estado, b, mi), cor: corDoBudget(b, i) }))
    .filter(f => f.valor > 0)
    .sort((a, b) => b.valor - a.valor), [estado, mi]);
  const consumido = fatias.reduce((s, f) => s + f.valor, 0);
  const selecionado = estado.budgets.find(b => b.id === aberto);
  const temBudgets = estado.budgets.length > 0;
  const mostrando: Aba = temBudgets && temSaidas ? aba : temBudgets ? "budget" : "categoria";

  return (
    <div className="budgets-celular -mt-1 pb-4" data-testid="budgets-celular">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
        <h1 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.03em]">Budgets</h1>
        {janela && (
          <p className="mt-0.5 txt-micro text-muted-foreground nums">
            {janela.rotulo}
            {ritmoRef && ritmoRef.diasRestantes > 0 && ritmoRef.decorrido > 0 ? ` · ${rotuloVirada(ritmoRef.diasRestantes)}` : ""}
          </p>
        )}
        </div>
        <BotaoOlho />
      </header>

      {temBudgets && temSaidas && (
        <div className="mt-5">
          <Segmented ariaLabel="o que a página mostra" valor={mostrando} onChange={v => setAba(v as Aba)}
            opcoes={[{ valor: "budget", rotulo: "Por budget" }, { valor: "categoria", rotulo: "Por categoria" }]} />
        </div>
      )}

      {mostrando === "categoria" && <div className="mt-5"><ComposicaoPorCategoria estado={estado} mi={mi} /></div>}

      {mostrando === "budget" && (
        <>
          {envelopes.length > 0 && (
            <section aria-label="Quanto ainda dá para gastar" className="mt-5">
              <p className="txt-micro text-muted-foreground">Ainda dá para gastar</p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3">
                <p className="font-display text-[30px] font-semibold leading-tight tracking-[-0.03em] nums">
                  <Valor><NumeroQueConta valor={cabe} formatar={fmtBRLcent} /></Valor>
                </p>
                {porDia > 0 && (
                  <p className="txt-micro font-semibold text-[hsl(var(--primary-ink))] nums">
                    <Valor ordem={1}>{fmtBRLcent(porDia)}</Valor>/dia
                  </p>
                )}
              </div>
              <BarraLava className="mt-3" altura="h-3.5" valor={comprometido} limite={tetos}
                hoje={ritmoRef?.decorrido} tom={comprometido > tetos ? "passou" : "marca"} />
              <p className="mt-1.5 flex justify-between gap-3 txt-micro text-muted-foreground nums">
                <span><Valor ordem={2}>{fmtBRLcent(comprometido)}</Valor> marcados</span>
                <span>teto <Valor ordem={2}>{fmtBRLcent(tetos)}</Valor></span>
              </p>
            </section>
          )}

          <section aria-label="Envelopes" className="mt-7">
            <div className="mb-2.5 flex items-baseline justify-between gap-3">
              <h2 className="text-[15px] font-semibold tracking-tight">
                {passaram === 0 ? "Seus envelopes" : passaram === 1 ? "1 passou do teto" : `${passaram} passaram do teto`}
              </h2>
              <span className="flex items-center gap-1.5 txt-micro text-muted-foreground">
                <span aria-hidden className="h-3 w-0.5 rounded-full bg-foreground/70" />hoje
                <span aria-hidden className="lava-limite-legenda ml-2 h-3 w-0.5" />teto
              </span>
            </div>
            {envelopes.length > 0 ? (
              <div className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
                {envelopes.map((e, i) => (
                  <LinhaDoBudget key={e.budget.id} e={e} ordem={3 + Math.min(i, 5)}
                    cicloDiferente={!!janela && e.rotuloCiclo !== janela.rotulo}
                    aoAbrir={() => setAberto(e.budget.id)} />
                ))}
              </div>
            ) : (
              <div className="rounded-[20px] border border-dashed border-border px-4 py-5">
                <p className="text-[15px] font-medium">Nenhum budget com teto ainda</p>
                <p className="mt-1 txt-micro text-muted-foreground">Diga quanto quer gastar num tipo de coisa; o Settle avisa antes do teto.</p>
                <button type="button" onClick={() => setGerenciar(true)}
                  className="pressionavel mt-3 inline-flex min-h-11 items-center rounded-full bg-[hsl(var(--acao-mais))] px-4 txt-corpo font-semibold text-[hsl(var(--acao-mais-ink))]">
                  Criar o primeiro budget
                </button>
              </div>
            )}
            {semTeto.length > 0 && (
              <p className="mt-2 px-1 txt-micro text-muted-foreground">
                Sem teto: {semTeto.map(b => b.nome).join(", ")}.
              </p>
            )}
          </section>

          {fatias.length > 0 && (
            <section aria-label="Para onde foi" className="mt-7">
              <h2 className="mb-2.5 text-[15px] font-semibold tracking-tight">
                Para onde foi <span className="font-normal text-muted-foreground">· gasto real</span>
              </h2>
              <div className="rounded-[20px] border border-border bg-card p-4">
                <Donut contar anelEstavel fatias={fatias} total={consumido} rotuloCentro="realizado" rotuloTooltip="consumido no ciclo"
                  vazio="Nada consumido ainda." />
              </div>
            </section>
          )}
        </>
      )}

      {temBudgets && (
        <button type="button" onClick={() => setGerenciar(true)}
          className="pressionavel mt-7 flex min-h-[52px] w-full items-center gap-3 rounded-[20px] border border-border bg-card px-4 text-left">
          <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
          <span className="flex-1 text-[15px] font-medium">Editar budgets</span>
          <span className="txt-micro text-muted-foreground">nome, teto e cor</span>
          <ChevronRight size={18} aria-hidden className="shrink-0 text-muted-foreground" />
        </button>
      )}

      <Sheet open={!!selecionado} onOpenChange={v => { if (!v) setAberto(null); }}>
        <SheetContent side="bottom"
          className="max-h-[88dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))] [&>button.absolute]:hidden [&_#detalhe-budget]:border-0 [&_#detalhe-budget]:bg-transparent [&_#detalhe-budget]:p-0">
          <SheetTitle className="sr-only">Detalhe do budget</SheetTitle>
          <SheetDescription className="sr-only">Detalhe do ciclo deste budget</SheetDescription>
          {selecionado && <DetalheBudget estado={estado} budget={selecionado} mi={mi} aoFechar={() => setAberto(null)} />}
        </SheetContent>
      </Sheet>

      <Sheet open={gerenciar} onOpenChange={setGerenciar}>
        <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <SheetTitle className="mb-1">Editar budgets</SheetTitle>
          <SheetDescription className="mb-4">Nome, teto e cor de cada envelope.</SheetDescription>
          <BudgetsManager />
        </SheetContent>
      </Sheet>
    </div>
  );
}
