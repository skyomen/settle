// CAIXINHAS NO CELULAR (Fase 1b, 12/12). Em 390px a tela troca a do computador, com a
// hierarquia das telas aprovadas: o dinheiro primeiro, as dicas numa zona à parte.
//   1. Guardado: o total das caixinhas em destaque, a lava contra a soma dos alvos e as
//      três ações redondas (aportar, rendimentos, nova caixinha).
//   2. Por mês: o que cada caixinha pede, em fatias de lava na tinta dela, contra a
//      sobra média do plano (o tracejado). Passou do tracejado, o plano está apertado.
//   3. Metas e potes: uma linha por caixinha, nome inteiro (nunca reticência), a lava
//      do progresso na tinta e o "por mês" à direita. Tocar abre a folha da caixinha
//      (FolhaDoItem): saldo, o que ela pede, as ações e o histórico.
//   4. Últimos aportes, as arquivadas recolhidas e, por fim, as dicas.
// A tela só desenha: saldo, sugestão, prazo e capacidade chegam prontos da página, que
// os tira do motor (caixinhas.ts, outliers.ts). Quem grava é a página, pelos diálogos.

import { useState, type CSSProperties, type ReactNode } from "react";
import {
  Archive, ArchiveRestore, ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, Pencil, Plus,
  Sparkles, Trash2, TrendingUp,
} from "lucide-react";
import { BarraLava } from "@/components/outliers/BarraLava";
import { FaixaDeDicas } from "@/components/outliers/FaixaDeDicas";
import { AcaoDaFolha, FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { fmtBRL, type Dica } from "@/lib/outliers";
import { cn } from "@/lib/utils";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";

export type StatusCaixinha = "esperando" | "no-ritmo" | "atrasado" | "concluida";

export interface MovimentoCelular {
  id: string;
  /** "12 dez" */
  data: string;
  tipo: "aporte" | "rendimento" | "resgate";
  /** com sinal: resgate negativo */
  valor: number;
  /** o nome da conta de origem, se declarada */
  conta?: string;
  /** movimento com caixa e sem conta: ganha o selo que abre o conserto */
  semConta: boolean;
}

export interface CaixinhaCelular {
  id: string;
  emoji: string;
  nome: string;
  /** a tinta de identidade (magenta, cyan...) */
  tint: string;
  pote: boolean;
  arquivada: boolean;
  guardado: number;
  alvo: number;
  falta: number;
  sugestao: number;
  prazoRotulo: string;
  status: StatusCaixinha;
  projecao: string | null;
  fonte?: string;
  aportado: number;
  rendido: number;
  resgatado: number;
  movimentos: MovimentoCelular[];
}

export interface AporteRecenteCelular {
  id: string;
  caixinha: string;
  /** data, quem aportou e a conta, separados por ponto médio */
  detalhe: string;
  valor: number;
  semConta: boolean;
}

export interface CaixinhasCelularProps {
  caixinhas: CaixinhaCelular[];
  totalGuardado: number;
  totalAportado: number;
  totalRendido: number;
  totalFalta: number;
  nAportes: number;
  /** sobra média dos 12 meses (nunca negativa) */
  capacidade: number;
  /** os 12 meses da média: "dez/26 a nov/27" */
  capacidadePeriodo: string;
  ultimosAportes: AporteRecenteCelular[];
  dicas: Dica[];
  aoNova: () => void;
  aoRegistrarAporte: () => void;
  aoRendimentos: () => void;
  aoMovimento: (id: string, tipo: MovimentoCelular["tipo"]) => void;
  aoEditar: (id: string) => void;
  aoRemover: (id: string) => void;
  aoRestaurar: (id: string) => void;
  aoExcluirMovimento: (movId: string) => void;
  aoApontarConta: (movId: string) => void;
}

const tinta = (t: string, a?: number) => (a == null ? `hsl(var(--tint-${t}))` : `hsl(var(--tint-${t}) / ${a})`);

const STATUS: Record<StatusCaixinha, { texto: string; cls: string }> = {
  esperando: { texto: "esperando o 1º aporte", cls: "text-muted-foreground" },
  "no-ritmo": { texto: "no ritmo", cls: "text-pos" },
  atrasado: { texto: "abaixo do ritmo", cls: "text-warning-fg" },
  concluida: { texto: "alvo batido", cls: "text-pos" },
};

const NOME_MOVIMENTO = { aporte: "aporte", rendimento: "rendimento", resgate: "resgate" } as const;

export function CaixinhasCelular(p: CaixinhasCelularProps) {
  const ativas = p.caixinhas.filter(c => !c.arquivada);
  const metas = ativas.filter(c => !c.pote);
  const potes = ativas.filter(c => c.pote);
  const arquivadas = p.caixinhas.filter(c => c.arquivada);
  const somaAlvos = metas.reduce((s, c) => s + c.alvo, 0);
  const [aberta, setAberta] = useState<string | null>(null);
  const [verArquivadas, setVerArquivadas] = useState(false);
  const caixinhaAberta = p.caixinhas.find(c => c.id === aberta) ?? null;

  const linhas = (lista: CaixinhaCelular[]) => (
    <ul className="divide-y divide-border rounded-[20px] border border-border bg-card px-4">
      {lista.map(c => (
        <LinhaCaixinha key={c.id} c={c} aoAbrir={() => setAberta(c.id)} />
      ))}
    </ul>
  );

  return (
    <div className="pb-2">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight">Caixinhas</h1>
        <BotaoOlho />
      </header>

      {/* 1. o guardado */}
      <section aria-label="Guardado nas caixinhas" className="mt-5">
        <p className="txt-micro text-muted-foreground">Guardado nas caixinhas</p>
        <p className="text-[40px] font-semibold leading-tight tracking-[-0.035em] nums"><Valor><NumeroQueConta valor={p.totalGuardado} /></Valor></p>
        {somaAlvos > 0 && (
          <>
            <p className="txt-corpo text-muted-foreground">
              {p.totalFalta > 0
                ? <>faltam <b className="font-semibold text-foreground nums"><Valor ordem={1}>{fmtBRL(p.totalFalta)}</Valor></b> para {metas.length === 1 ? "o alvo" : `os ${metas.length} alvos`}</>
                : "todos os alvos batidos"}
            </p>
            <BarraLava className="mt-3" altura="h-3.5" valor={p.totalGuardado} limite={somaAlvos} />
          </>
        )}
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
          <Dado rotulo="aportado"><Valor ordem={1}>{fmtBRL(p.totalAportado)}</Valor></Dado>
          {p.totalRendido > 0 && (
            <Dado rotulo="rendimento"><span className="text-[hsl(var(--rendimento-fg))]"><Valor ordem={1}>{fmtBRL(p.totalRendido, true)}</Valor></span></Dado>
          )}
          <Dado rotulo="aportes">{p.nAportes}</Dado>
        </dl>

        <div className="mt-6 grid grid-cols-3 gap-2">
          <AcaoRedonda rotulo="Aportar" principal disabled={ativas.length === 0} aoTocar={p.aoRegistrarAporte}>
            <ArrowDownLeft size={20} aria-hidden />
          </AcaoRedonda>
          <AcaoRedonda rotulo="Rendimentos" disabled={ativas.length === 0} aoTocar={p.aoRendimentos}>
            <Sparkles size={20} aria-hidden />
          </AcaoRedonda>
          <AcaoRedonda rotulo="Nova caixinha" aoTocar={p.aoNova}>
            <Plus size={20} aria-hidden />
          </AcaoRedonda>
        </div>
      </section>

      {/* 2. o que o plano pede por mês */}
      {metas.length > 0 && <PorMes metas={metas} capacidade={p.capacidade} periodo={p.capacidadePeriodo} />}

      {/* 3. metas e potes */}
      {metas.length > 0 && (
        <Zona titulo="Metas" extra={`${metas.length} com alvo e prazo`}>{linhas(metas)}</Zona>
      )}
      {potes.length > 0 && (
        <Zona titulo="Potes" extra="patrimônio sem meta">{linhas(potes)}</Zona>
      )}

      {p.caixinhas.length === 0 && (
        <section aria-label="Nenhuma caixinha" className="mt-8 rounded-[20px] border border-border bg-card p-5">
          <p className="text-[17px] font-semibold">Nada guardado ainda</p>
          <p className="mt-1 txt-corpo leading-relaxed text-muted-foreground">
            Uma caixinha é um combinado com nome: quanto, até quando e de onde saiu esse número. Sem alvo ela vira
            um pote de patrimônio.
          </p>
          <button type="button" onClick={p.aoNova}
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition-transform active:scale-[0.97]">
            <Plus size={18} aria-hidden /> Criar a primeira caixinha
          </button>
        </section>
      )}

      {/* 4. últimos aportes */}
      {p.ultimosAportes.length > 0 && (
        <Zona titulo="Últimos aportes">
          <ul className="divide-y divide-border rounded-[20px] border border-border bg-card px-4">
            {p.ultimosAportes.map(a => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-pos">
                  <ArrowDownLeft size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{a.caixinha}</span>
                  <span className="block txt-micro text-muted-foreground nums">{a.detalhe}</span>
                </span>
                {a.semConta && (
                  <button type="button" onClick={() => p.aoApontarConta(a.id)}
                    aria-label={`dizer de qual conta saiu o aporte em ${a.caixinha}`}
                    className="shrink-0 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 txt-micro font-medium text-warning-fg">
                    sem conta
                  </button>
                )}
                <span className="shrink-0 text-[15px] font-semibold text-pos nums"><Valor>{fmtBRL(a.valor, true)}</Valor></span>
              </li>
            ))}
          </ul>
        </Zona>
      )}

      {/* as arquivadas, recolhidas */}
      {arquivadas.length > 0 && (
        <section aria-label="Caixinhas arquivadas" className="mt-8">
          <button type="button" aria-expanded={verArquivadas} onClick={() => setVerArquivadas(v => !v)}
            className="flex w-full items-center gap-2 py-2 text-left">
            <Archive size={16} className="text-muted-foreground" aria-hidden />
            <span className="flex-1 txt-corpo text-muted-foreground">
              {arquivadas.length} {arquivadas.length === 1 ? "arquivada" : "arquivadas"}: o dinheiro continua no patrimônio
            </span>
            <ChevronDown size={18} className={cn("text-muted-foreground transition-transform", verArquivadas && "rotate-180")} aria-hidden />
          </button>
          {verArquivadas && <div className="mt-2">{linhas(arquivadas)}</div>}
        </section>
      )}

      {p.dicas.length > 0 && <FaixaDeDicas dicas={p.dicas} />}

      <FolhaDaCaixinha c={caixinhaAberta} aoFechar={() => setAberta(null)} p={p} />
    </div>
  );
}

// ---------- 2. por mês ----------

function PorMes({ metas, capacidade, periodo }: { metas: CaixinhaCelular[]; capacidade: number; periodo: string }) {
  const pedem = metas.filter(c => c.status !== "concluida" && c.sugestao > 0);
  const soma = pedem.reduce((s, c) => s + c.sugestao, 0);
  const escala = Math.max(soma, capacidade, 1);
  const apertado = soma > capacidade;
  const posCap = capacidade / escala;
  let acumulado = 0;
  return (
    <Zona titulo="Por mês" extra={`média de ${periodo}`}>
      <div className="rounded-[20px] border border-border bg-card p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="txt-micro text-muted-foreground">as caixinhas pedem</p>
            <p className="text-[28px] font-semibold leading-tight tracking-[-0.03em] nums"><Valor><NumeroQueConta valor={soma} /></Valor></p>
          </div>
          <div className="text-right">
            <p className="txt-micro text-muted-foreground">sobra por mês</p>
            <p className="text-[17px] font-semibold nums"><Valor ordem={1}>{fmtBRL(capacidade)}</Valor></p>
          </div>
        </div>

        {/* as fatias: cada caixinha na sua tinta; o tracejado é a sobra média */}
        <div className="lava-trilho mt-3 h-3.5" role="presentation">
          {pedem.map(c => {
            const de = acumulado / escala;
            acumulado += c.sugestao;
            const w = c.sugestao / escala;
            return (
              <div key={c.id} className="lava" data-situacao="cor"
                style={{ left: `calc(${(de * 100).toFixed(2)}% + ${de > 0 ? 2 : 0}px)`, width: `calc(${(w * 100).toFixed(2)}% - ${de > 0 ? 2 : 0}px)`, "--lava-cor": tinta(c.tint) } as CSSProperties} />
            );
          })}
          {capacidade > 0 && (
            <span aria-hidden className={cn("lava-limite", posCap >= 0.999 && "lava-limite-fim")} style={{ left: `${(posCap * 100).toFixed(1)}%` }} />
          )}
        </div>
        <p className={cn("mt-2 txt-corpo", apertado ? "text-warning-fg" : "text-muted-foreground")}>
          {capacidade <= 0
            ? "sem sobra média no horizonte: todo aporte sai do saldo acumulado"
            : apertado
              ? <>passa <b className="font-semibold nums"><Valor ordem={1}>{fmtBRL(soma - capacidade)}</Valor></b> do que sobra por mês</>
              : <>cabe, e ainda sobram <b className="font-semibold text-foreground nums"><Valor ordem={1}>{fmtBRL(capacidade - soma)}</Valor></b></>}
        </p>

        <ul className="mt-3 space-y-2" aria-label="Quanto cada caixinha pede por mês">
          {pedem.map(c => (
            <li key={c.id} className="flex items-center gap-2 txt-corpo">
              <i className="ponto-lava h-2.5 w-2.5 shrink-0" style={{ "--lava-cor": tinta(c.tint) } as import("react").CSSProperties} aria-hidden />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{c.nome || "Sem nome"}</span>
              <span className="shrink-0 font-medium nums"><Valor ordem={2}>{fmtBRL(c.sugestao)}</Valor></span>
            </li>
          ))}
        </ul>
      </div>
    </Zona>
  );
}

// ---------- 3. a linha da caixinha e a folha dela ----------

function LinhaCaixinha({ c, aoAbrir }: { c: CaixinhaCelular; aoAbrir: () => void }) {
  const nome = c.nome || "Sem nome";
  return (
    <li>
      <button type="button" aria-haspopup="dialog" aria-label={`abrir a caixinha ${nome}`}
        onClick={aoAbrir} className="pressionavel flex w-full items-start gap-3 py-3.5 text-left">
        <EmojiTingido c={c} tamanho={40} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{nome}</span>
          <span className="mt-0.5 block txt-micro text-muted-foreground nums">
            {c.pote
              ? <>saldo composto · {c.movimentos.length ? `${c.movimentos.length} ${c.movimentos.length === 1 ? "movimento" : "movimentos"}` : "sem movimento ainda"}</>
              : <><Valor>{`${fmtBRL(c.guardado)} de ${fmtBRL(c.alvo)}`}</Valor> · até {c.prazoRotulo}</>}
          </span>
          {!c.pote && !c.arquivada && (
            <BarraLava className="mt-2" altura="h-1.5" tom="cor" cor={tinta(c.tint)} valor={c.guardado} limite={c.alvo} />
          )}
        </span>
        <span className="flex shrink-0 items-start gap-1 text-right">
          <span>
            {c.pote || c.arquivada ? (
              <span className="block text-[15px] font-semibold nums"><Valor>{fmtBRL(c.guardado)}</Valor></span>
            ) : c.status === "concluida" ? (
              <span className="block text-[15px] font-semibold text-pos">batido</span>
            ) : (
              <>
                <span className={cn("block text-[15px] font-semibold nums", c.status === "atrasado" && "text-warning-fg")}>
                  <Valor>{fmtBRL(c.sugestao)}</Valor>
                </span>
                <span className="block txt-micro text-muted-foreground">por mês</span>
              </>
            )}
          </span>
          <ChevronRight size={18} className="mt-0.5 text-muted-foreground" aria-hidden />
        </span>
      </button>
    </li>
  );
}

function EmojiTingido({ c, tamanho }: { c: CaixinhaCelular; tamanho: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full border" aria-hidden
      style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.5, background: tinta(c.tint, 0.14), borderColor: tinta(c.tint, 0.32) }}>
      {c.emoji}
    </span>
  );
}

/** O detalhe da caixinha: saldo, progresso, o que ela pede, as ações e o histórico. */
function FolhaDaCaixinha({ c, aoFechar, p }: { c: CaixinhaCelular | null; aoFechar: () => void; p: CaixinhasCelularProps }) {
  // ação que abre outro diálogo fecha a folha antes (uma camada modal por vez)
  const e = (f: () => void) => () => { aoFechar(); f(); };
  if (!c) return <FolhaDoItem aberta={false} aoFechar={aoFechar} titulo="">{null}</FolhaDoItem>;
  const nome = c.nome || "Sem nome";
  const st = STATUS[c.status];
  const temMov = c.movimentos.length > 0;
  return (
    <FolhaDoItem aberta aoFechar={aoFechar} titulo={nome} cor={tinta(c.tint)}
      visual={<EmojiTingido c={c} tamanho={48} />}
      sub={c.arquivada ? "arquivada: o dinheiro continua no patrimônio" : c.pote ? "pote de patrimônio, sem alvo" : <span className={st.cls}>{st.texto}</span>}>
      <p className="txt-micro text-muted-foreground">saldo</p>
      <p className="text-[34px] font-semibold leading-tight tracking-[-0.035em] nums"><Valor><NumeroQueConta valor={c.guardado} /></Valor></p>
      {!c.pote && (
        <>
          <p className="txt-corpo text-muted-foreground nums">
            de <Valor ordem={1}>{fmtBRL(c.alvo)}</Valor>
            {c.status !== "concluida" && <> · faltam <Valor ordem={1}>{fmtBRL(c.falta)}</Valor></>}
          </p>
          {!c.arquivada && <BarraLava className="mt-3" altura="h-3" tom="cor" cor={tinta(c.tint)} valor={c.guardado} limite={c.alvo} />}
        </>
      )}
      {(c.pote || c.rendido > 0 || c.resgatado > 0) && (
        <p className="mt-2 txt-micro text-muted-foreground nums">
          <Valor>{fmtBRL(c.aportado)}</Valor> aportado + <Valor ordem={1}>{fmtBRL(c.rendido)}</Valor> de rendimento
          {c.resgatado > 0 && <>, menos <Valor ordem={1}>{fmtBRL(c.resgatado)}</Valor> resgatado</>}
        </p>
      )}

      {!c.pote && !c.arquivada && (
        <dl className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-border bg-card px-3 py-2.5">
            <dt className="txt-micro text-muted-foreground">{c.status === "concluida" ? "alvo" : "precisa por mês"}</dt>
            <dd className={cn("text-[17px] font-semibold nums", c.status === "atrasado" && "text-warning-fg", c.status === "concluida" && "text-pos")}>
              {c.status === "concluida" ? "batido" : <Valor>{fmtBRL(c.sugestao)}</Valor>}
            </dd>
          </div>
          <div className="rounded-2xl border border-border bg-card px-3 py-2.5">
            <dt className="txt-micro text-muted-foreground">{c.projecao ? "nesse ritmo" : "conclui em"}</dt>
            <dd className="text-[17px] font-semibold nums">{c.projecao ?? c.prazoRotulo}</dd>
          </div>
        </dl>
      )}

      {!c.arquivada && (
        <button type="button" onClick={e(() => p.aoMovimento(c.id, "aporte"))}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground shadow-glow-brand transition-transform active:scale-[0.97]">
          <ArrowDownLeft size={18} aria-hidden /> Aportar
        </button>
      )}
      <div className={cn("mt-3 grid gap-2", c.arquivada ? "grid-cols-3" : "grid-cols-4")}>
        {!c.arquivada && (
          <AcaoDaFolha rotulo="Rendimento" aoTocar={e(() => p.aoMovimento(c.id, "rendimento"))}><TrendingUp size={18} aria-hidden /></AcaoDaFolha>
        )}
        <AcaoDaFolha rotulo="Resgatar" aoTocar={e(() => p.aoMovimento(c.id, "resgate"))}><ArrowUpRight size={18} aria-hidden /></AcaoDaFolha>
        <AcaoDaFolha rotulo="Editar" aoTocar={e(() => p.aoEditar(c.id))}><Pencil size={18} aria-hidden /></AcaoDaFolha>
        {c.arquivada
          ? <AcaoDaFolha rotulo="Reativar" aoTocar={e(() => p.aoRestaurar(c.id))}><ArchiveRestore size={18} aria-hidden /></AcaoDaFolha>
          : temMov
            ? <AcaoDaFolha rotulo="Arquivar" aoTocar={e(() => p.aoRemover(c.id))}><Archive size={18} aria-hidden /></AcaoDaFolha>
            : <AcaoDaFolha rotulo="Remover" aoTocar={e(() => p.aoRemover(c.id))}><Trash2 size={18} aria-hidden /></AcaoDaFolha>}
      </div>

      {temMov && (
        <section className="mt-6">
          <h3 className="eyebrow">Histórico</h3>
          <ul aria-label={`Histórico de ${nome}`} className="mt-2 divide-y divide-border">
            {c.movimentos.map(m => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary",
                  m.tipo === "resgate" ? "text-warning-fg" : m.tipo === "rendimento" ? "text-[hsl(var(--rendimento-fg))]" : "text-pos")}>
                  {m.tipo === "resgate" ? <ArrowUpRight size={16} aria-hidden /> : m.tipo === "rendimento" ? <TrendingUp size={16} aria-hidden /> : <ArrowDownLeft size={16} aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block txt-corpo font-medium">{NOME_MOVIMENTO[m.tipo]}</span>
                  <span className="block txt-micro text-muted-foreground nums">{m.data}{m.conta ? ` · ${m.conta}` : ""}</span>
                </span>
                {m.semConta && (
                  <button type="button" onClick={e(() => p.aoApontarConta(m.id))}
                    aria-label={`${m.tipo === "resgate" ? "dizer em qual conta caiu" : "dizer de qual conta saiu"} o ${NOME_MOVIMENTO[m.tipo]} de ${m.data}`}
                    className="shrink-0 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 txt-micro font-medium text-warning-fg">
                    sem conta
                  </button>
                )}
                <span className={cn("shrink-0 txt-corpo font-semibold nums",
                  m.tipo === "resgate" ? "text-warning-fg" : m.tipo === "rendimento" ? "text-[hsl(var(--rendimento-fg))]" : "")}>
                  <Valor>{fmtBRL(m.valor, true)}</Valor>
                </span>
                <button type="button" onClick={e(() => p.aoExcluirMovimento(m.id))}
                  aria-label={`Excluir o ${NOME_MOVIMENTO[m.tipo]} de ${fmtBRL(Math.abs(m.valor))} de ${m.data}`}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground">
                  <Trash2 size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {c.fonte && <p className="mt-4 txt-micro italic text-muted-foreground">{c.fonte}</p>}
    </FolhaDoItem>
  );
}

// ---------- peças ----------

function Zona({ titulo, extra, children }: { titulo: string; extra?: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-8 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="eyebrow">{titulo}</h2>
        {extra && <span className="txt-micro text-muted-foreground nums">{extra}</span>}
      </div>
      {children}
    </section>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="txt-micro text-muted-foreground">{rotulo}</dt>
      <dd className="text-[16px] font-semibold nums">{children}</dd>
    </div>
  );
}

function AcaoRedonda({ rotulo, principal, disabled, aoTocar, children }: {
  rotulo: string; principal?: boolean; disabled?: boolean; aoTocar: () => void; children: ReactNode;
}) {
  return (
    <button type="button" onClick={aoTocar} disabled={disabled}
      className="group flex flex-col items-center gap-1.5 disabled:opacity-40">
      <span className={cn("grid h-14 w-14 place-items-center rounded-full transition-transform group-active:scale-[0.95]",
        principal ? "bg-primary text-primary-foreground shadow-glow-brand" : "border border-border bg-secondary text-foreground")}>
        {children}
      </span>
      <span className="txt-micro font-medium">{rotulo}</span>
    </button>
  );
}


