// Visão Geral: a tela-mãe do Settle (padrão de craft para as demais).
// Pele RV-F2A: eyebrow + mês em display no topo, atos com "Ato N" + título
// display e link de saída à direita, heroes em surface com número display,
// SONHAR num halo magenta. Nenhum bloco funcional mudou por dentro.

import { CSSProperties, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, BarChart3,
  CalendarClock, ChevronRight, CreditCard, Gauge, Landmark, ListChecks, Lock, PartyPopper,
  TrendingDown,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  anoMes, diaMes, dicas, fmtBRL, fmtBRLcent, fmtCompact, guardadoPorMeta,
  MAX_DICAS_VISAO_GERAL, mediaSobra12,
  mesIndexHoje, mesLabel, mesLongo, resumoMes, saldoAte,
} from "@/lib/outliers";
import { curvaVivida } from "@/lib/vivida";
import { execucaoDoMes, itensExecutaveis, mesFechado, mesVigente, saldoEsperado } from "@/lib/fechamento";
import CurvaDoCaixa, { fundoAcionavel } from "@/components/outliers/CurvaDoCaixa";
import { restoDoSaldo, saldoPorConta } from "@/lib/contas";
import { alvoDaMeta, ehPote } from "@/lib/caixinhas";
import { agruparEventos } from "@/lib/agrupar";
import {
  Badge, Bloco, DeltaPill, DicasDoOutliers, EmojiChip, IconChip, StatCard,
} from "@/components/outliers/primitives";
import ChecklistMes from "@/components/outliers/ChecklistMes";
import BudgetBars from "@/components/outliers/BudgetBars";
import GastosDoDia from "@/components/outliers/GastosDoDia";
import InputMoeda from "@/components/outliers/InputMoeda";
import HistoricoMes from "@/components/outliers/HistoricoMes";
import WizardFechamento from "@/components/outliers/WizardFechamento";
import {
  dataCurta, mesesAbertosAtras, prontoParaFechar,
} from "@/components/outliers/fechamentoUI";
import { EIXO, GradeY } from "@/components/outliers/axis";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import {
  estiloBarra, estiloFade, useDesenhoDeEntrada, useEntradaLateral,
} from "@/components/outliers/useDesenhoDeEntrada";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import MemoriaDoMes from "@/components/outliers/MemoriaDoMes";
import { BotaoMemoria } from "@/components/outliers/BotaoMemoria";
import { ValoresGrafico } from "@/components/outliers/charts";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import InicioCelular from "@/components/inicio/InicioCelular";
import { BlocoDoBanco } from "@/components/inicio/BlocoDoBanco";
import { LembreteDasConexoes } from "@/components/inicio/LembreteDasConexoes";

const MEMORIA_HOME = "memoria-visao-geral";

/*
 * O `useContagem` local MORREU aqui (revisão de 10/08). Ele era um count-up próprio
 * desta tela, de antes do `NumeroQueConta`: 400ms e curva cúbica, enquanto o resto do
 * app conta em 900ms com `easeOutExpo`. O herói da Home animava, sim, mas DIFERENTE de
 * todos os outros números do app, e ainda era uma segunda cópia da mesma regra (§4 do
 * AGENTS). A peça da casa faz o mesmo trabalho, com o formatador da tela.
 */

/** Setinha + valor tabular, no traço mínimo da referência (o rótulo vai no title). */
function ChipFluxo({ tipo, valor }: { tipo: "ent" | "sai"; valor: number }) {
  const ent = tipo === "ent";
  const Seta = ent ? ArrowUpRight : ArrowDownRight;
  return (
    <BotaoMemoria alvo={MEMORIA_HOME} rotulo={ent ? "Detalhar entradas do mês" : "Detalhar saídas do mês"}
      className="inline-flex min-h-11 items-center gap-1 text-muted-foreground">
      <Seta className={cn("h-3.5 w-3.5", ent ? "text-pos" : "text-neg")} aria-hidden />
      <span className="sr-only">{ent ? "entradas" : "saídas"}</span>
      <span className="nums txt-corpo font-semibold text-foreground">{fmtBRL(valor)}</span>
    </BotaoMemoria>
  );
}

/** Barras da sobra 12m: rótulo no topo das 3 maiores, tooltip vivo em todas. */
function BarrasSobra({ dados }: { dados: { label: string; valor: number }[] }) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  // gráficos vivos (item 2): as barras crescem da base com stagger na troca de mês
  const anim = useDesenhoDeEntrada(dados.map(d => d.label + d.valor).join("|"));
  const W = 980, H = 214, L = 54, R = 12, T = 24, B = 22;
  const vs = dados.map(d => d.valor);
  const lo = Math.min(0, ...vs), hi = Math.max(0, ...vs) || 1;
  const slot = (W - L - R) / Math.max(dados.length, 1);
  const bw = Math.min(30, slot * 0.54);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);

  const destaque = new Set(
    dados.map((d, i) => ({ i, m: Math.abs(d.valor) }))
      .sort((a, b) => b.m - a.m).slice(0, 3).map(x => x.i),
  );
  const linhas = [0, 1 / 3, 2 / 3, 1].map(f => lo + (hi - lo) * f);

  const centro = (i: number) => L + i * slot + slot / 2;

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group"
        aria-label="sobra dos próximos 12 meses">
        <GradeY valores={linhas} py={py} W={W} L={L} R={R} fmt={fmtCompact} />
        {lo < 0 && (
          <line x1={L} x2={W - R} y1={py(0)} y2={py(0)}
            stroke="hsl(var(--muted-foreground))" strokeWidth={1.2} opacity={0.55} />
        )}
        {dados.map((d, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          const y0 = py(Math.max(d.valor, 0));
          const y1 = py(Math.min(d.valor, 0));
          const pos = d.valor >= 0;
          // dinheiro na gramática nova: entra = mint (positive), sai = coral (negative)
          const cor = pos ? "hsl(var(--positive))" : "hsl(var(--negative))";
          // barra sob o ponteiro fica cheia; as outras recuam. Sem hover, todas cheias.
          const apagada = indice != null && indice !== i;
          return (
            <g key={i}>
              <rect x={x} y={y0} width={bw} height={Math.max(y1 - y0, 1.5)} rx={4}
                style={{ fill: cor, opacity: apagada ? 0.42 : 1, ...estiloBarra(anim, x + bw / 2, py(0), i) }} />
              {destaque.has(i) && (
                <text x={x + bw / 2} y={pos ? y0 - 7 : y1 + 13} textAnchor="middle"
                  style={{ fontSize: 11, fontWeight: 600, fill: "hsl(var(--foreground))", ...estiloFade(anim, 1, 340) }}>
                  {fmtCompact(d.valor)}
                </text>
              )}
              <text x={x + bw / 2} y={H - 6} textAnchor="middle"
                style={{ ...EIXO, fill: indice === i ? "hsl(var(--foreground))" : EIXO.fill }}>
                {d.label}
              </text>
            </g>
          );
        })}
        <FaixasHover
          indices={dados.map((_, i) => i)} cx={centro} largura={slot} y={T} altura={H - T - B}
          aoMover={aoMover} aoSair={aoSair}
          rotuloPonto={i => `${dados[i].label}: sobra ${fmtBRLcent(dados[i].valor)}`} />
      </svg>
      <TooltipGrafico
        ponto={ponto}
        titulo={indice != null ? dados[indice].label : ""}
        itens={indice != null ? [{ rotulo: "sobra do mês", valor: fmtBRL(dados[indice].valor, true) }] : []} />
      <ValoresGrafico itens={dados.map(d => ({ rotulo: d.label, valor: fmtBRLcent(d.valor) }))} rotuloValor="Sobra do mês" />
    </>
  );
}

/**
 * A conferência com o banco, que saiu da tela do dia a dia (pedido do dono, 30/07):
 * "não quero ter que informar valor ali em cima, acho que fica confuso". O saldo do
 * dia a dia é o ESPERADO, calculado; bater com o extrato virou um desvio opcional,
 * atrás de um clique, para quem quiser conferir.
 *
 * Nada de motor mudou: o saldo informado segue no schema e o wizard de fechamento
 * segue pedindo o dele, onde a pergunta faz sentido.
 */
function DialogoConferirBanco({ mi, esperado, aoFechar }: {
  mi: number; esperado: number; aoFechar: () => void;
}) {
  const { setSaldoInformado } = useOutliers();
  const [rascunho, setRascunho] = useState<number | null>(esperado);

  const gravar = () => {
    if (rascunho === null) return;
    setSaldoInformado(mi, rascunho);
    aoFechar();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="estreito" marca="conferir com o banco">
        <DialogHeader>
          <DialogTitle>Conferir com o banco</DialogTitle>
          <DialogDescription>
            O Settle espera {fmtBRLcent(esperado)} na conta corrente. Se quiser bater agora, informe
            o que o extrato mostra; o fechamento do mês pergunta de novo, sem pressa.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-1.5">
          <label htmlFor="saldo-extrato" className="eyebrow">saldo no extrato hoje (R$)</label>
          <InputMoeda id="saldo-extrato"
            className="nums h-11 text-right font-display text-xl font-semibold"
            permitirNegativo autoFocus
            aria-label="Saldo do extrato hoje"
            valor={rascunho} aoMudar={setRascunho}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); gravar(); } }}
          />
        </div>

        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={aoFechar}>Cancelar</Button>
          <Button disabled={rascunho === null} onClick={gravar}>Informar</Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

/** Uma parcela da divisão: o rótulo à esquerda, o valor com centavos à direita. */
function ItemDaDivisao({ rotulo, valor, tom, className }: {
  rotulo: string; valor: number; tom?: string; className?: string;
}) {
  return (
    <li className={cn("flex items-baseline justify-between gap-3", className)}>
      <span className="min-w-0 truncate text-muted-foreground">{rotulo}</span>
      <span className={cn("nums shrink-0 font-semibold", tom)}>{fmtBRLcent(valor)}</span>
    </li>
  );
}

/**
 * ONDE ESTE SALDO ESTÁ: a divisão por conta corrente (spec 01/08).
 *
 * A dor dele: ver separado o que está em cada conta corrente, porque assim fica mais
 * fácil gerenciar o próprio lado e conferir se está tudo certo ao pagar as contas. A divisão
 * fica SÓ no saldo, escolha dele: sobra, curva, fechamento e o resto seguem consolidados.
 *
 * ESTA TELA NÃO SOMA NADA. Quem reparte é o `saldoPorConta` (lib/contas.ts), e é lá que
 * mora a invariante provada nos 60 meses do arquivo real: a soma dos grupos é exatamente
 * o saldo consolidado, ao centavo. Refazer a conta aqui criaria uma segunda fonte de
 * verdade justamente onde a spec proíbe, e um dia as duas discordariam na cara dele.
 *
 * SEM CONTA CADASTRADA NÃO NASCE NADA, e isto é requisito, não detalhe de acabamento:
 * quem nunca cadastrou conta nenhuma segue com a Conta Principal implícita e vê o card
 * exatamente como era antes, sem bloco vazio nem rótulo novo para decifrar.
 *
 * O RESTO TEM DOIS SENTIDOS, E CADA UM TEM O SEU NOME (correção dele, com print). Desde
 * que a divisão passou a obedecer o saldo informado de cada conta em qualquer mês, o
 * `naoClassificado` deixou de ser só "o que falta marcar":
 *
 * - POSITIVO: o app tem dinheiro que ainda não sabe de qual conta é. Segue sendo "não
 *   classificado", a palavra da spec, com o convite para os Lançamentos.
 * - NEGATIVO: as contas somam MAIS do que o total calculado, porque os extratos que ele
 *   informou passam do que o app contou. Chamar isso de "não classificado" cobraria um
 *   trabalho que não existe e esconderia o que a linha está dizendo de verdade, então o
 *   rótulo vira "a mais nas contas" e uma frase explica o sinal.
 *
 * O NÚMERO CONTINUA COM SINAL nos dois casos, e é decisão: é vendo a coluna FECHAR no
 * total que ele para de ficar "confuso se tá certinho ou não". Mostrar o negativo em
 * módulo deixaria a soma da tela sem bater na frente dele.
 *
 * E O EXTRATO ANTIGO SE ANUNCIA, em vez de fingir que nada mudou. Desde que informar virou
 * PONTO DE PARTIDA (ver `conciliar` em lib/contas.ts), o saldo que ele gravou ANTES dessa
 * regra não tem a diferença congelada junto, e ela não dá para recuperar depois. A conta
 * mostra o cálculo honesto do app e a tela diz o que aconteceu, com o gesto que resolve:
 * informar de novo, uma vez. Ficar calado deixaria o número cair sem explicação, e é
 * exatamente o tipo de silêncio que já custou a confiança dele uma vez.
 */
function DivisaoDoSaldo({ mi }: { mi: number }) {
  const { estado } = useOutliers();
  const divisao = useMemo(() => saldoPorConta(estado, mi), [estado, mi]);

  if (divisao.contas.length === 0) return null;

  // a gramática do resto mora no motor, e é a MESMA que o Patrimônio escreve desde que a
  // Conta Principal fantasma saiu de lá (`restoDoSaldo` em lib/contas.ts)
  const { falta, aMais, rotulo } = restoDoSaldo(divisao.naoClassificado);
  const legado = divisao.contas.filter(g => g.semConciliacao);

  return (
    <div data-testid="saldo-por-conta" className="mt-3 border-t border-border/70 pt-3">
      <div className="eyebrow mb-1.5">Onde este saldo está</div>
      <ul className="space-y-1 txt-corpo">
        {divisao.contas.map(g => (
          <ItemDaDivisao key={g.conta.id} rotulo={g.conta.nome} valor={g.saldo}
            tom={g.saldo < 0 ? "text-neg" : "text-foreground"} />
        ))}
        {/* a honestidade da spec: enquanto sobrar resto, o valor fica à mostra.
            É melhor ele ver o que falta do que ver uma divisão bonita e errada. */}
        {(falta || aMais) && (
          <ItemDaDivisao rotulo={rotulo} valor={divisao.naoClassificado} />
        )}
        {/* o total repete o número grande de propósito: é vendo as parcelas fecharem
            nele que ele para de ficar "confuso se tá certinho ou não" */}
        <ItemDaDivisao rotulo="total" valor={divisao.total}
          className="mt-1 border-t border-border/70 pt-1"
          tom={divisao.total < 0 ? "text-neg" : "text-foreground"} />
      </ul>
      {falta && (
        <Link to="/lancamentos"
          className="mt-2 inline-flex items-center gap-1 txt-secundario font-medium text-muted-foreground transition-colors hover:text-foreground">
          dizer de qual conta sai <ChevronRight size={13} aria-hidden />
        </Link>
      )}
      {/* nada de link aqui: não há o que classificar, e o que ele precisa é entender o
          sinal. Quem confere isso é o fechamento, com o extrato na mão. */}
      {aMais && (
        <p className="nums mt-2 txt-secundario leading-relaxed text-muted-foreground">
          o saldo informado das contas passa em {fmtBRLcent(-divisao.naoClassificado)} o
          total que o Settle calculou.
        </p>
      )}
      {/* o aviso do legado vem por último de propósito: primeiro os números, depois o
          recado sobre eles. Ele nomeia as contas e pede um gesto só, que já é o botão de
          sempre no fechamento e na tela de Patrimônio. */}
      {legado.length > 0 && (
        <p data-testid="conciliacao-pendente"
          className="mt-2 txt-secundario leading-relaxed text-muted-foreground">
          {legado.map(g => g.conta.nome).join(" e ")}{" "}
          {legado.length > 1 ? "têm" : "tem"} saldo informado de antes de o Settle passar
          a conciliar, então o valor acima é o cálculo dele, e não o do banco. Informe o
          saldo de novo, uma vez: a partir dali cada pagamento marcado desce da conta.
        </p>
      )}
    </div>
  );
}

/**
 * Hero do ato AGIR: o saldo esperado do motor em display grande. Nada a preencher no
 * dia a dia (o saldo inicial já está na configuração e o motor segue dali); quem
 * quiser bater com o extrato abre a conferência pela ação discreta embaixo.
 */
function CardSaldoEsperado({ mi, rotuloMes }: { mi: number; rotuloMes: string }) {
  const { estado } = useOutliers();
  const [conferindo, setConferindo] = useState(false);

  const esperado = saldoEsperado(estado, mi);
  const informado = execucaoDoMes(estado, mi).saldoInformado;
  const dif = informado ? informado.valor - esperado : 0;

  return (
    // O RESPIRO DO FAB (achado da auditoria de 01/08): em 390px o "+" flutua colado à
    // direita e cobria o fim do texto deste card. Abaixo de lg o conteúdo reserva a
    // faixa do botão, então o texto nunca mora embaixo dele, em nenhum scroll. O
    // conserto é do palco (esta tela), nunca do QuickAdd: o botão está onde deve.
    <div className="surface card-hover-glow p-5 max-lg:pr-14 md:p-6">
      <div className="text-sm font-medium text-muted-foreground">Saldo calculado após o realizado</div>
      <BotaoMemoria alvo={MEMORIA_HOME} rotulo="Entender o saldo realizado">
      <NumeroQueConta
        valor={esperado}
        formatar={fmtBRLcent}
        className={cn("mt-2 block font-display text-4xl font-bold leading-none tracking-tight",
          esperado >= 0 ? "text-foreground" : "text-neg")}
      />
      </BotaoMemoria>
      <div className="mt-2 txt-corpo text-muted-foreground">
        Parte da última base de saldo e dos movimentos confirmados. Abra o valor para
        separar o que já aconteceu do que ainda está previsto.
      </div>

      {/* a divisão vem colada no número que ela reparte, antes da conferência com o
          banco: primeiro quanto é, depois onde está, e só então bater com o extrato */}
      <DivisaoDoSaldo mi={mi} />

      <div className="mt-2 txt-corpo text-muted-foreground">
        {informado ? (
          <span className="nums">
            extrato informado <b className="text-foreground">{fmtBRLcent(informado.valor)}</b> em {dataCurta(informado.em)}
          </span>
        ) : (
          <span>nada conferido com o banco em {rotuloMes}</span>
        )}
      </div>

      {informado && (
        <div className="mt-1.5">
          {/* fechamento perfeito comemora em verde: zero nunca sai com seta nem tom de erro */}
          {Math.abs(dif) < 0.5 ? (
            <Badge tone="equilibrado">bate com o extrato</Badge>
          ) : (
            <DeltaPill valor={dif}>{`${fmtBRLcent(Math.abs(dif))} de diferença`}</DeltaPill>
          )}
        </div>
      )}

      <button type="button" onClick={() => setConferindo(true)}
        className="mt-3 inline-flex items-center gap-1 rounded-md txt-secundario font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Landmark size={12} aria-hidden /> conferir com o banco
      </button>

      {conferindo && (
        <DialogoConferirBanco mi={mi} esperado={esperado} aoFechar={() => setConferindo(false)} />
      )}
    </div>
  );
}

/**
 * Cabeçalho de ato da narrativa em 3 tempos: eyebrow "Ato N" + título em display,
 * com o link de saída da seção à direita (gramática da referência). AGIR responde
 * "o que preciso fazer agora", ACOMPANHAR mostra o mês andando, SONHAR aponta pra
 * onde tudo isso leva.
 */
function AtoHeader({ ato, titulo, acao }: { ato: string; titulo: string; acao?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex items-baseline gap-2">
        <span className="eyebrow">{ato}</span>
        <h2 className="font-display text-2xl font-bold">{titulo}</h2>
      </div>
      {acao}
    </div>
  );
}

/** Link de saída de um ato, no traço da referência: texto primary + setinha. */
function LinkAto({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to}
      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
      {children} <ArrowRight className="h-3 w-3" aria-hidden />
    </Link>
  );
}

/** ATO 3, SONHAR: as caixinhas em miniatura num halo magenta e o ritmo que as empurra. */
function CaixinhasDoSonho() {
  const { estado, mesSel } = useOutliers();
  const md = useMemo(() => mediaSobra12(estado, mesSel), [estado, mesSel]);
  const guardado = useMemo(() => guardadoPorMeta(estado), [estado]);
  const metas = useMemo(
    () => estado.metas
      .filter(m => !m.arquivada)
      .map(m => {
        // saldo COMPOSTO (aportes + rendimentos - resgates); pote não tem alvo nem barra
        const g = (guardado[m.nome] ?? 0) + (guardado[m.id] ?? 0);
        const alvo = alvoDaMeta(m);
        return { m, g, pote: ehPote(m), pct: alvo > 0 ? Math.min(g / alvo, 1) : 0 };
      })
      .sort((a, b) => (a.m.concluirAte ?? Infinity) - (b.m.concluirAte ?? Infinity))
      .slice(0, 3),
    [estado, guardado],
  );
  const fimIdx = estado.config.totalMeses - 1;

  return (
    <div className="surface tint-halo relative p-5 md:p-6"
      style={{ "--tint": "var(--tint-magenta)" } as CSSProperties}>
      <div className="eyebrow mb-1.5">Caixinhas do plano</div>
      {metas.length > 0 ? (
        <>
          <p className="mb-4 text-[14px] leading-relaxed">
            {md > 0 ? (
              <>
                Nesse ritmo, guardando a sobra média de{" "}
                <b className="nums font-display font-semibold text-foreground">{fmtBRL(md)}</b> por mês, você chega a{" "}
                <b className="nums font-display font-semibold text-accent2">{fmtBRL(saldoAte(estado, fimIdx))}</b> em{" "}
                {mesLabel(estado, fimIdx)}.
              </>
            ) : (
              <>
                A sobra média ainda não empurra as caixinhas. O Fluxo de Caixa mostra onde abrir
                espaço, um mês de cada vez.
              </>
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {metas.map(({ m, g, pote, pct }, i) => {
              const tints = ["magenta", "cyan", "violet"];
              const tint = tints[i % tints.length];
              return (
                <div key={m.id}
                  className="card-hover animate-fade-in min-w-0 rounded-xl border border-border bg-card p-4"
                  style={{ animationDelay: `${i * 40}ms`, animationFillMode: "backwards" }}>
                  <div className="flex items-center gap-2.5">
                    <EmojiChip emoji={m.emoji} tamanho={30} />
                    <div className="min-w-0 flex-1 truncate txt-corpo font-medium">{m.nome}</div>
                    {pote ? (
                      <span className="shrink-0 rounded-full px-2 py-0.5 txt-micro font-medium"
                        style={{ background: "hsl(var(--positive) / .15)", color: "hsl(var(--positive))" }}>
                        pote
                      </span>
                    ) : (
                      <span className="nums shrink-0 txt-corpo font-semibold text-muted-foreground">
                        {Math.round(pct * 100)}%
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="nums font-display text-lg font-semibold">{fmtBRL(g)}</span>
                    <span className="text-xs text-muted-foreground">
                      {pote ? "no pote" : `de ${fmtBRL(alvoDaMeta(m))}`}
                    </span>
                  </div>
                  {/* pote não tem % nem barra: patrimônio acumulando, sem frase de ritmo */}
                  {!pote && (
                    <div className="relative mt-2.5 h-1.5 overflow-hidden rounded-full surface-2" role="presentation">
                      <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500"
                        style={{
                          width: `${(pct * 100).toFixed(1)}%`,
                          background: `linear-gradient(90deg, hsl(var(--tint-${tint})), hsl(var(--primary)))`,
                        }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-2.5 py-1">
          <p className="txt-corpo leading-relaxed text-muted-foreground">
            Nenhuma caixinha ainda. Uma caixinha é um sonho com nome, alvo e prazo; a sobra de
            cada mês faz o resto.
          </p>
          <Button size="sm" variant="secondary" asChild>
            <Link to="/metas">Criar a primeira caixinha</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * CONVITE DE FECHAMENTO (spec 29/07): o mês está tickado até o fim e o extrato
 * bate com o esperado, então a próxima ação óbvia vira um bloco em destaque. O
 * clique continua sendo do dono: nada fecha sozinho.
 */
function ConviteDeFechamento({ rotuloMes, aoFechar }: {
  rotuloMes: string; aoFechar: () => void;
}) {
  return (
    <div data-testid="convite-fechar"
      className="surface convite-fechar flex flex-wrap items-center gap-3 p-4">
      <IconChip Icone={PartyPopper} cor="hsl(var(--positive))" tamanho={34} />
      <div className="min-w-0 grow basis-64">
        <p className="text-[14px] font-semibold">O mês está pronto para fechar</p>
        <p className="mt-0.5 txt-corpo leading-relaxed text-muted-foreground">
          tudo tickado e o extrato batendo com o esperado. O ritual é seu: nada fecha sozinho.
        </p>
      </div>
      <Button size="sm" onClick={aoFechar}>
        <Lock size={14} className="mr-1.5" aria-hidden /> Fechar {rotuloMes}
      </Button>
    </div>
  );
}

/** Mês que ficou para trás com o ritual pela metade, com o atalho para resolver. */
function AvisoMesAberto({ rotuloMes, atalho, aoFechar }: {
  rotuloMes: string; atalho: string; aoFechar: () => void;
}) {
  return (
    <div data-testid="aviso-mes-aberto"
      className="flex flex-wrap items-center gap-2.5 rounded-xl px-3.5 py-2.5 hairline"
      style={{ background: "hsl(var(--warning) / .10)" }}>
      <AlertTriangle size={15} className="shrink-0" style={{ color: "hsl(var(--warning))" }} aria-hidden />
      <span className="min-w-0 grow basis-56 txt-corpo">
        {rotuloMes} ficou aberto, quer fechar agora?
      </span>
      <Button size="sm" variant="secondary" onClick={aoFechar}>
        Fechar {atalho}
      </Button>
    </div>
  );
}

/**
 * Quantas dicas cabem numa tela de telefone antes do Checklist. Só vale abaixo de `lg`:
 * no desktop a lista vai inteira, porque lá o card estica e é justamente o quadro vazio
 * que ele reclamou (ver `DicasDoOutliers` em components/outliers/primitives.tsx).
 */
const DICAS_NO_MOBILE = 3;

function VisaoGeral() {
  const { estado, mesSel, setMesSel } = useOutliers();
  const navigate = useNavigate();

  const r = useMemo(() => resumoMes(estado, mesSel), [estado, mesSel]);
  // FH-C: a curva do mês corrente é a VIVIDA (sólido até hoje, tracejado dali em
  // diante); mês sem trecho vivido volta sozinho à planejada de sempre.
  const curva = useMemo(() => curvaVivida(estado, mesSel), [estado, mesSel]);
  const fundo = fundoAcionavel(curva);
  const md = useMemo(() => mediaSobra12(estado, mesSel), [estado, mesSel]);
  const listaDicas = useMemo(() => dicas(estado, mesSel, MAX_DICAS_VISAO_GERAL), [estado, mesSel]);
  const delta = r.sobra - md;

  const proximos12 = useMemo(() =>
    Array.from({ length: Math.min(12, estado.config.totalMeses - mesSel) }, (_, k) => ({
      label: mesLabel(estado, mesSel + k, false),
      valor: resumoMes(estado, mesSel + k).sobra,
    })), [estado, mesSel]);

  // SOMASE: mesmo dia + mesma descrição em abas diferentes = uma linha só, valor somado.
  const eventos = useMemo(() => agruparEventos(curva.eventos).slice(0, 7), [curva.eventos]);

  // O checklist só existe onde há execução a marcar: até o MÊS VIGENTE (o primeiro mês
  // aberto a partir de hoje) e nos passados que ficaram abertos. Fechou agosto no dia
  // 23, setembro assume na hora (pedido dele, 23/08); além do vigente, a Visão Geral
  // segue sendo plano, não cobrança.
  const hojeReal = mesIndexHoje(estado);
  // Hoje antes do inicio do plano (ex.: 28/07 com plano comecando em ago/26):
  // o primeiro mes do horizonte ja e operavel, senao o checklist nunca aparece.
  const hojeIdx = hojeReal ?? 0;
  const vigente = mesVigente(estado);
  const fechado = mesFechado(estado, mesSel);
  const modoChecklist = mesSel <= vigente && !fechado;
  // o "passou do dia" continua sendo do CALENDÁRIO: setembro operado em agosto não tem
  // item atrasado, porque nenhum dia dele chegou ainda
  const diaHoje = hojeReal === mesSel ? new Date().getDate() : null;

  // O ritual só é oferecido onde faz sentido fechar. Ele fica sempre acessível, mas
  // ganha destaque quando o checklist já andou: aí o convite é a próxima ação óbvia.
  const [wizardAberto, setWizardAberto] = useState(false);
  const progresso = useMemo(() => {
    const itens = itensExecutaveis(estado, mesSel);
    const ex = execucaoDoMes(estado, mesSel);
    return { total: itens.length, pagos: itens.filter(i => ex.ticks[i.chave]).length };
  }, [estado, mesSel]);
  const avancado = progresso.total > 0 && progresso.pagos / progresso.total >= 0.6;

  // O convite só existe onde o ritual cabe, e o aviso só fala de OUTRO mês: estar
  // dentro do mês aberto já é o convite, repetir a cobrança ali seria eco.
  const convida = modoChecklist && prontoParaFechar(estado, mesSel);
  const mesAberto = useMemo(() => {
    const atras = mesesAbertosAtras(estado, hojeIdx).filter(mi => mi !== mesSel);
    return atras.length ? atras[0] : null;
  }, [estado, hojeIdx, mesSel]);

  // Uma ação primária por tela: com o convite aceso, o botão do checklist recua
  // para fantasma em vez de duplicar o mesmo verbo em dois botões cheios.
  const destacado = avancado && !convida;
  const botaoFechar = modoChecklist && (
    <Button size="sm" variant={destacado ? "default" : "ghost"}
      className={cn(!destacado && "text-muted-foreground")}
      onClick={() => setWizardAberto(true)}>
      <Lock size={14} className="mr-1.5" aria-hidden /> Fechar o mês
    </Button>
  );

  // As dicas moram num nó só e trocam de palco conforme o modo: no mês em execução
  // elas são avisos acionáveis do ato AGIR; fora dele acompanham o hero.
  //
  // A LISTA VAI INTEIRA (pedido dele, com print do quadro meio vazio). Quem decide o que
  // cabe é o CSS, e o corte sobrevive só onde ele serve: ver `DicasDoOutliers`.
  const dicasJSX = listaDicas.length > 0 && (
    <div>
      <p className="mb-2 txt-secundario text-muted-foreground">
        Estimativas para planejar. Confira o saldo da conta antes de agir.
      </p>
      <DicasDoOutliers dicas={listaDicas} titulo limiteNoMobile={DICAS_NO_MOBILE} />
      {/* O LINK PAROU DE CONTAR (01/08). Ele pediu 7 dicas aqui e 5 no Fluxo, porque o
          palco é outro: aqui o card é coluna alta e lá o bloco é largo. Com isso a Visão
          Geral passou a ser a lista MAIOR, e um "ver todas as 7" levando a uma tela de 5
          seria promessa falsa, exatamente o que este link sempre evitou. Ele agora só
          diz para onde vai, e a legenda de cada dica é o que se ganha lá. */}
      <Link to="/fluxo-caixa"
        className="mt-2 inline-flex items-center gap-1 txt-corpo font-medium text-muted-foreground transition-colors hover:text-foreground">
        ver as dicas no Fluxo de Caixa
        <ChevronRight size={13} aria-hidden />
      </Link>
    </div>
  );

  // para onde o tempo andou: a tela entra pelo lado de onde o mês veio
  const entradaDoMes = useEntradaLateral(mesSel);

  // o mês vira o título da página, com a inicial maiúscula do display
  const rotuloMes = mesLongo(estado, mesSel);
  const tituloMes = rotuloMes.charAt(0).toUpperCase() + rotuloMes.slice(1);

  return (
    // A TROCA DE MÊS DEIXOU DE REMONTAR A TELA (spec 08/08). Havia um `key={mesSel}` aqui,
    // e ele custava duas coisas: o estado local das peças de dentro se perdia a cada mês, e
    // o `NumeroQueConta` do card de saldo voltava a contar do ZERO em vez de contar a
    // partir do mês que saiu, que é justamente a informação que a contagem carrega. Agora
    // a entrada é reiniciada na mão pelo `useEntradaLateral`, com a direção do tempo, e
    // nada desmonta. O `animate-in` continua, só que valendo uma vez, na abertura da tela.
    <div ref={entradaDoMes} className="animate-in fade-in space-y-8 duration-150">
      <div>
        <div className="eyebrow mb-1">Visão geral</div>
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{tituloMes}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {fechado
            ? "mês fechado: o retrato do que aconteceu, ao lado do que estava no plano"
            : modoChecklist
              ? "o mês em execução: marque o que já saiu e as contas se refazem na hora"
              : "um resumo honesto do mês para acompanhar com clareza: agir, acompanhar, sonhar"}
        </p>
      </div>

      {/* Fase 4: o banco a renovar, em qualquer mês (DEC-O-0020); some sem nada a renovar */}
      <LembreteDasConexoes />

      {/* Mês fechado: o retrato imutável vem primeiro, porque ele é a verdade do mês.
          O plano continua embaixo, como referência. */}
      {fechado && <HistoricoMes mi={mesSel} />}

      {/* ATO 1, AGIR: só existe onde há execução a marcar. Mês futuro não cobra nada
          de ninguém e mês fechado já virou retrato lá em cima. */}
      {modoChecklist && (
        <section aria-label="Agir" className="space-y-4">
          <AtoHeader ato="Ato 1" titulo="Agir"
            acao={<LinkAto to="/lancamentos">ir para lançamentos</LinkAto>} />

          {convida && (
            <ConviteDeFechamento rotuloMes={rotuloMes} aoFechar={() => setWizardAberto(true)} />
          )}
          {mesAberto !== null && (
            <AvisoMesAberto
              rotuloMes={mesLongo(estado, mesAberto)}
              atalho={mesLabel(estado, mesAberto)}
              aoFechar={() => { setMesSel(mesAberto); setWizardAberto(true); }} />
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-1">
              <CardSaldoEsperado mi={mesSel} rotuloMes={rotuloMes} />
              {/* Fase 4: o banco ao lado do saldo calculado; some no modo local */}
              <BlocoDoBanco className="mt-0" />
              {dicasJSX && (
                <div className="surface card-hover flex-1 p-4">{dicasJSX}</div>
              )}
            </div>
            <Bloco Icone={ListChecks} corIcone="hsl(var(--positive))"
              className="min-w-0 lg:col-span-2"
              titulo={`Checklist de ${rotuloMes}`}
              desc="um toque marca como feito; o lápis registra o valor que de fato saiu; gasto fora do plano entra pelo botão brilhante"
              acao={botaoFechar}>
              <ChecklistMes mi={mesSel} diaHoje={diaHoje} />
            </Bloco>
          </div>
        </section>
      )}

      {/* ATO 2, ACOMPANHAR: o mês andando. Duas colunas CONTÍNUAS: cada uma é um
          flex-col e o último elemento cresce (flex-1), então elas fecham na mesma
          altura. min-w-0 nas duas: item de grid não encolhe sozinho, e sem isso o
          mobile de 390 ganhava 200px de vazamento horizontal (auditoria AJ). */}
      <section aria-label="Acompanhar" className="space-y-4">
        <AtoHeader ato="Ato 2" titulo="Acompanhar"
          acao={<LinkAto to="/fluxo-caixa">fluxo completo</LinkAto>} />
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* hero: profundidade no hover (ring primário suave), 150ms, micro */}
            <div className="surface card-hover-glow p-5 md:p-6">
              <div className="eyebrow">Sobra projetada de {rotuloMes}</div>
              <div className={cn("nums mt-2 font-display text-4xl font-bold leading-none tracking-tight md:text-5xl",
                r.sobra >= 0 ? "text-pos" : "text-neg")}>
                <BotaoMemoria alvo={MEMORIA_HOME} rotulo="Entender a sobra projetada">
                <NumeroQueConta valor={r.sobra} formatar={fmtBRLcent} />
                </BotaoMemoria>
              </div>
              <div className="mt-2 txt-corpo text-muted-foreground">
                Entradas menos despesas, repasses e reservas do mês de pagamento. Toque no valor para ver a conta.
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <ChipFluxo tipo="ent" valor={r.ent} />
                <ChipFluxo tipo="sai" valor={r.sai} />
                <DeltaPill valor={delta}>{fmtBRLcent(Math.abs(delta))} vs média 12m</DeltaPill>
                <span className="nums txt-secundario text-muted-foreground">
                  (média {fmtBRLcent(md)}/mês)
                </span>
              </div>

              {!modoChecklist && dicasJSX && <div className="mt-4">{dicasJSX}</div>}
            </div>

            {modoChecklist && estado.budgets.length > 0 && (
              <Bloco Icone={Gauge} corIcone="hsl(var(--warning))"
                titulo={`Budgets de ${rotuloMes}`}
                desc="a barra enche com o comprometido do ciclo, o maior entre o gasto real e o marcado até hoje; a cor de identidade do budget fica no ponto ao lado do nome">
                <BudgetBars estado={estado} mi={mesSel} aoAbrir={b => navigate("/budgets", { state: { budgetId: b.id } })} />
              </Bloco>
            )}

            <Bloco Icone={BarChart3} corIcone="hsl(var(--primary))" className="flex-1"
              titulo="Sobra projetada dos próximos 12 meses"
              desc="entradas menos saídas previstas, mês a mês, para planejar os próximos aportes">
              <BarrasSobra dados={proximos12} />
            </Bloco>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <StatCard
              Icone={Banknote} corIcone="hsl(var(--primary))"
              rotulo={`Saldo acumulado até ${mesLabel(estado, mesSel)}`}
              valor={<BotaoMemoria alvo={MEMORIA_HOME} rotulo="Entender o saldo projetado no fim do mês"><NumeroQueConta valor={saldoAte(estado, mesSel)} formatar={fmtBRLcent} /></BotaoMemoria>}
              sub={<>partindo de <span className="nums">{fmtBRLcent(estado.config.saldoInicial)}</span> em {mesLabel(estado, 0)}</>}
            />
            {/* No mês corrente o número é o ACIONÁVEL: o fundo do trecho restante da
                curva vivida. O aperto que já ficou para trás vira memória no sub. */}
            <StatCard
              Icone={TrendingDown}
              corIcone={fundo.valor < 0 ? "hsl(var(--negative))" : fundo.valor < 1000 ? "hsl(var(--warning))" : "hsl(var(--positive))"}
              rotulo={curva.diaHoje != null ? "Fundo do mês (daqui pra frente)" : "Fundo do mês (ponto mais baixo)"}
              valor={<NumeroQueConta valor={fundo.valor} formatar={fmtBRLcent} />}
              tone={fundo.valor < 0 ? "neg" : fundo.valor < 1000 ? "warn" : "pos"}
              badge={
                fundo.valor < 0
                  ? <Badge tone="estourou">Fura o caixa</Badge>
                  : fundo.valor < 1000
                    ? <Badge tone="apertado">Apertado</Badge>
                    : <Badge tone="no-ritmo">Folgado</Badge>
              }
              sub={fundo.passou
                ? `o fundo já passou (dia ${curva.diaVale}); daqui pra frente o aperto é o dia ${fundo.dia}`
                : `dia ${fundo.dia}, depois disso o caixa respira`}
            />

            {/* AJ-F2: as avulsas do mês em evidência, com o comprometido travado em 100% */}
            <GastosDoDia mi={mesSel} />

            {!modoChecklist && (
              <Bloco Icone={CalendarClock} corIcone="hsl(var(--warning))" className="flex-1"
                titulo="Próximos eventos do mês" desc="o que bate na conta, em ordem de dia">
                <ul className="space-y-1.5">
                  {eventos.map((e, k) => {
                    const fatura = e.label.startsWith("Fatura ");
                    const cor = fatura
                      ? (estado.cartoes.find(c => `Fatura ${c.nome}` === e.label)?.cor ?? "hsl(var(--primary))")
                      : e.valor >= 0 ? "hsl(var(--positive))" : "hsl(var(--muted-foreground))";
                    const Icone = fatura ? CreditCard : e.valor >= 0 ? Banknote : CalendarClock;
                    return (
                      <li key={k}
                        className="flex animate-fade-in items-center gap-3 rounded-xl py-2 pl-2.5 pr-3 surface-2"
                        style={{ animationDelay: `${k * 30}ms`, animationFillMode: "backwards" }}>
                        <div className="shrink-0 border-r border-border/70 pr-2.5 text-center">
                          <div className="eyebrow txt-micro leading-none">data</div>
                          {/* dd/mm como no extrato (pedido do dono, 28/07), no mesmo tom discreto */}
                          <div className="nums mt-1 font-display txt-corpo font-bold leading-none">
                            {diaMes(e.dia, anoMes(estado, mesSel).mes)}
                          </div>
                        </div>
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                          style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}>
                          <Icone size={15} aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate txt-corpo font-medium">{e.label}</div>
                          <div className="txt-secundario text-muted-foreground">
                            {e.valor >= 0 ? "entra na conta" : "sai da conta"}
                          </div>
                        </div>
                        <span className={cn("nums shrink-0 txt-corpo font-semibold",
                          e.valor >= 0 ? "text-pos" : "text-neg")}>
                          {fmtBRL(e.valor, true)}
                        </span>
                      </li>
                    );
                  })}
                  {eventos.length === 0 && (
                    <li className="py-3 text-sm text-muted-foreground">
                      Nenhum evento datado neste mês. Preencha os dias nas contas.
                    </li>
                  )}
                </ul>
              </Bloco>
            )}
          </div>
        </div>

        <MemoriaDoMes id={MEMORIA_HOME} mi={mesSel} origem="Visão Geral" />

        {/* FH-C: a curva vivida do mês corrente, a mesma peça do Fluxo de Caixa. O
            sólido é fato nas datas reais (as tooltips contam os eventos que de fato
            aconteceram), o tracejado é o que ainda falta, emendando no saldo esperado.
            Mês sem emenda não ganha bloco: a Home nunca desenhou curva de plano puro,
            e segue não desenhando; o Fluxo de Caixa é o palco disso. */}
        {curva.diaHoje != null && (
          <Bloco Icone={Activity} corIcone="hsl(var(--primary))"
            titulo={`A curva vivida de ${rotuloMes}`}
            desc="sólida até hoje: o que de fato aconteceu; tracejada: o que ainda falta, terminando o mês como planejado">
            <CurvaDoCaixa curva={curva} idGradiente="grad-curva-home" />
          </Bloco>
        )}
      </section>

      {/* ATO 3, SONHAR: pra onde tudo isso empurra o plano. */}
      <section aria-label="Sonhar" className="space-y-4">
        <AtoHeader ato="Ato 3" titulo="Sonhar"
          acao={<LinkAto to="/metas">ver as Caixinhas</LinkAto>} />
        <CaixinhasDoSonho />
      </section>

      {/* fica montado enquanto estiver aberto: fechar o mês tira o modo checklist, e a
          tela de "pronto" do wizard precisa sobreviver a isso. */}
      {(modoChecklist || wizardAberto) && (
        <WizardFechamento mi={mesSel} open={wizardAberto} onOpenChange={setWizardAberto} />
      )}
    </div>
  );
}

/**
 * NO CELULAR A VISÃO GERAL VIRA A TELA INICIAL DE BANCO (Fase 1b, direção aprovada em
 * 11/12): saldo nas contas, patrimônio, cartões, budgets, sugestões e contas a pagar.
 * Tablet e desktop seguem com a Visão Geral de sempre, intocada.
 */
export default function HomePage() {
  const celular = useIsMobile();
  return celular ? <InicioCelular /> : <VisaoGeral />;
}
