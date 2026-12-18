// PARCELAS E FIXAS NO CELULAR (Fase 1b, 12/12). O computador segue com a tela dele.
//
// A mesma régua do Fluxo de caixa aprovado: hierarquia e lava.
//   1. O COMPROMETIDO do mês, sem cartão em volta: o número grande, a lava dupla do
//      quanto da renda já tem dono (contas fixas em ciano, parcelas em violeta, as cores
//      de natureza da casa) e, logo abaixo, os próximos meses na mesma lava.
//   2. AS FATURAS dos próximos 12 meses na curva de lava que se toca: o dedo escolhe o
//      mês e os cartões daquele mês aparecem embaixo, com a logo oficial.
//   3. OS PARCELAMENTOS e 4. AS CONTAS FIXAS em lista, sem um texto cortado: o nome
//      quebra linha em vez de virar reticência. Conta fixa não é alarme: valor em tinta
//      normal, nunca coral.
// O motor faz as contas; aqui só se desenha e se formata.

import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Landmark, PartyPopper } from "lucide-react";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { BarraLava } from "@/components/outliers/BarraLava";
import { SeloComDisco } from "@/components/outliers/logosBancos";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { CurvaDeLava } from "@/components/outliers/CurvaDeLava";
import { fmtBRL } from "@/lib/outliers";
import { cn } from "@/lib/utils";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";

const COR_PARCELAS = "hsl(var(--nature-installment))";
const COR_FIXAS = "hsl(var(--nature-recurring))";
const A_VISTA = 6;

export interface ParcelaCelular {
  id: string;
  descricao: string;
  onde: string;
  /** a cor do cartão; sem ela, a parcela sai da conta */
  cor?: string;
  atual: number;
  total: number;
  tipico: number;
  fimRotulo: string;
  /** compra que ainda não estreou (atual 0): o mês da primeira parcela, no lugar de "0/N" */
  comecaEm?: string;
  ultimo: boolean;
  restante: number;
  meses: { rotulo: string; valor: number; atual: boolean }[];
}

export interface FixaCelular {
  id: string;
  /** o dia do vencimento; null quando a conta não tem dia */
  dia: number | null;
  descricao: string;
  categoria: string;
  onde: string;
  /** a cor do cartão, quando a conta cai num cartão */
  cor?: string;
  valor: number;
}

export interface MesComprometidoCelular { rotulo: string; parcelas: number; fixas: number; renda: number }

export interface ParcelasCelularProps {
  mesRotulo: string;
  comprometido: MesComprometidoCelular;
  proximos: MesComprometidoCelular[];
  faturas: { meses: string[]; series: { nome: string; cor: string; valores: number[] }[] };
  parcelas: ParcelaCelular[];
  restante: number;
  restanteAte?: string;
  fixas: FixaCelular[];
  totalFixas: number;
  /** "dez" */
  mesCurto: string;
  /** o dia de hoje quando o mês olhado é o corrente */
  hoje: number | null;
  /** o mês olhado já passou inteiro */
  mesPassado: boolean;
}

export function ParcelasCelular(p: ParcelasCelularProps) {
  return (
    <div className="pb-2">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[24px] font-semibold tracking-tight">Parcelas e fixas</h1>
        <BotaoOlho />
      </header>

      <Comprometido mesRotulo={p.mesRotulo} mes={p.comprometido} proximos={p.proximos} />

      {p.faturas.series.length > 0 && (
        <Zona titulo="Faturas dos próximos 12 meses">
          <Faturas {...p.faturas} />
        </Zona>
      )}

      <Zona titulo="Parcelamentos" extra={p.parcelas.length > 0 ? `${p.parcelas.length} ativos` : undefined}>
        <Parcelamentos parcelas={p.parcelas} restante={p.restante} restanteAte={p.restanteAte} />
      </Zona>

      <Zona titulo="Contas fixas" extra={p.fixas.length > 0 ? `${p.fixas.length} no mês` : undefined}>
        <Fixas fixas={p.fixas} total={p.totalFixas} hoje={p.hoje} mesCurto={p.mesCurto} mesPassado={p.mesPassado} />
      </Zona>
    </div>
  );
}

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

/** a lava dupla: fixas (a base) e parcelas em cima, contra a renda do mês */
function LavaDupla({ m, altura = "h-3" }: { m: MesComprometidoCelular; altura?: string }) {
  const total = m.fixas + m.parcelas;
  const escala = Math.max(m.renda, total, 1);
  const pf = (m.fixas / escala) * 100;
  const pp = (m.parcelas / escala) * 100;
  return (
    <div className={cn("lava-trilho", altura)} role="presentation">
      {m.fixas > 0 && (
        <div className="lava" data-situacao="cor" style={{ width: `${pf}%`, "--lava-cor": COR_FIXAS } as CSSProperties} />
      )}
      {m.parcelas > 0 && (
        <div className="lava" data-situacao="cor"
          style={{ left: `calc(${pf}% + 2px)`, width: `calc(${pp}% - 2px)`, "--lava-cor": COR_PARCELAS } as CSSProperties} />
      )}
    </div>
  );
}

const pctDaRenda = (m: MesComprometidoCelular) => (m.renda > 0 ? Math.round(((m.fixas + m.parcelas) / m.renda) * 100) : null);

// ---------- 1. o comprometido ----------

function Comprometido({ mesRotulo, mes, proximos }: {
  mesRotulo: string; mes: MesComprometidoCelular; proximos: MesComprometidoCelular[];
}) {
  const pct = pctDaRenda(mes);
  return (
    <section aria-label="Comprometido do mês" className="mt-5">
      <p className="txt-micro text-muted-foreground">Comprometido em {mesRotulo}</p>
      <p className="text-[40px] font-semibold leading-tight tracking-[-0.035em] nums">
        <Valor><NumeroQueConta valor={mes.fixas + mes.parcelas} /></Valor>
      </p>
      <p className="txt-corpo text-muted-foreground">
        {pct != null ? <><b className="font-semibold text-foreground nums">{pct}%</b> da renda do mês já tem dono</> : "sem renda registrada neste mês"}
      </p>
      <LavaDupla m={mes} altura="h-3.5 mt-3" />
      <dl className="mt-3 flex gap-8">
        <div>
          <dt className="flex items-center gap-1.5 txt-micro text-muted-foreground">
            <i className="ponto-lava h-2.5 w-2.5" style={{ "--lava-cor": COR_FIXAS } as import("react").CSSProperties} aria-hidden /> contas fixas
          </dt>
          <dd className="text-[16px] font-semibold nums"><Valor ordem={1}>{fmtBRL(mes.fixas)}</Valor></dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 txt-micro text-muted-foreground">
            <i className="ponto-lava h-2.5 w-2.5" style={{ "--lava-cor": COR_PARCELAS } as import("react").CSSProperties} aria-hidden /> parcelas
          </dt>
          <dd className="text-[16px] font-semibold nums"><Valor ordem={2}>{fmtBRL(mes.parcelas)}</Valor></dd>
        </div>
      </dl>

      {proximos.length > 0 && (
        <div className="mt-5 rounded-[20px] border border-border bg-card p-4">
          <p className="text-[15px] font-semibold tracking-tight">Nos próximos meses</p>
          <p className="txt-micro text-muted-foreground">o piso do orçamento contra a renda de cada mês</p>
          <ul className="mt-3 space-y-3">
            {proximos.map((m, k) => {
              const pm = pctDaRenda(m);
              return (
                <li key={m.rotulo + k} className="grid grid-cols-[2.5rem_1fr_5rem] items-center gap-3">
                  <span className="txt-corpo font-medium">{m.rotulo}</span>
                  <LavaDupla m={m} altura="h-2.5" />
                  <span className="text-right">
                    <span className={cn("block txt-corpo font-semibold nums", pm != null && pm >= 100 ? "text-neg" : pm != null && pm > 75 ? "text-warn" : "")}>
                      {pm != null ? `${pm}%` : ""}
                    </span>
                    <span className="block txt-micro text-muted-foreground nums"><Valor ordem={k + 3}>{fmtBRL(m.fixas + m.parcelas)}</Valor></span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---------- 2. as faturas ----------

function Faturas({ meses, series }: { meses: string[]; series: { nome: string; cor: string; valores: number[] }[] }) {
  const [tocado, setTocado] = useState<number | null>(null);
  const totais = meses.map((_, i) => series.reduce((s, c) => s + (c.valores[i] ?? 0), 0));
  const i = tocado ?? 0;
  // todos os cartões sempre na lista, na ordem do primeiro mês: a altura não pula quando
  // o dedo troca de mês, e quem zera naquele mês aparece apagado em vez de sumir
  const ordem = [...series].sort((a, b) => (b.valores[0] ?? 0) - (a.valores[0] ?? 0));
  const maior = Math.max(...series.map(c => c.valores[i] ?? 0), 1);
  const passo = Math.max(1, Math.ceil(meses.length / 4));
  const marcas = meses.map((_, k) => k).filter(k => k % passo === 0 && meses.length - 1 - k >= passo)
    .concat(meses.length - 1).map(k => ({ i: k, texto: meses[k] }));

  return (
    <div role="group" aria-label="Faturas por mês" className="overflow-hidden rounded-[20px] border border-border bg-card pt-4">
      <div className="px-4" aria-live="polite">
        <p className="txt-micro text-muted-foreground">Faturas de {meses[i]}</p>
        <p className="text-[28px] font-semibold leading-tight tracking-[-0.03em] nums"><Valor><NumeroQueConta valor={totais[i]} /></Valor></p>
        <ul className="mt-3 space-y-2.5">
          {ordem.map(c => {
            const v = c.valores[i] ?? 0;
            return (
              <li key={c.nome} className={cn("grid grid-cols-[20px_5.75rem_1fr_4.5rem] items-center gap-2 transition-opacity duration-200", v < 0.5 && "opacity-40")}>
                <SeloComDisco nome={c.nome} tamanho={20} cor={c.cor} />
                <span className="txt-micro leading-tight text-muted-foreground">{c.nome}</span>
                <BarraLava altura="h-1.5" tom="cor" cor={c.cor} semLimite valor={v} limite={maior} />
                <span className="text-right txt-micro font-semibold nums"><Valor>{fmtBRL(v)}</Valor></span>
              </li>
            );
          })}
        </ul>
      </div>
      <CurvaDeLava className="mt-1" valores={totais} inicio={0} marcasX={marcas} margem={16} altura={150}
        marcado={0} tocado={tocado} aoTocar={setTocado}
        rotulo="Faturas mês a mês: arraste para ver cada mês"
        textoDoPonto={k => `${meses[k]}: ${fmtBRL(totais[k])}`} />
    </div>
  );
}

// ---------- 3. os parcelamentos ----------

function Parcelamentos({ parcelas, restante, restanteAte }: { parcelas: ParcelaCelular[]; restante: number; restanteAte?: string }) {
  const [todos, setTodos] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  if (parcelas.length === 0) {
    return (
      <p className="rounded-[20px] border border-border bg-card p-4 txt-corpo text-muted-foreground">
        Nada dividido em aberto. Lançamento com natureza parcelado aparece aqui com o progresso e o mês em que termina.
      </p>
    );
  }
  const lista = todos ? parcelas : parcelas.slice(0, A_VISTA);
  return (
    <div className="rounded-[20px] border border-border bg-card px-4 pb-2 pt-4">
      <p className="txt-micro text-muted-foreground">falta pagar</p>
      <p className="text-[22px] font-semibold tracking-tight nums"><Valor>{fmtBRL(restante)}</Valor></p>
      {restanteAte && <p className="txt-micro text-muted-foreground">até {restanteAte}, somando todos</p>}
      <ul className="mt-2 divide-y divide-border">
        {lista.map(p => {
          return (
            <li key={p.id}>
              <button type="button" onClick={() => setAberto(p.id)} aria-haspopup="dialog"
                aria-label={`abrir as parcelas de ${p.descricao}`}
                className="pressionavel flex w-full items-start gap-3 py-3 text-left">
                <SeloDaParcela p={p} tamanho={36} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{p.descricao}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 txt-micro text-muted-foreground nums">
                    {p.comecaEm
                      ? <b className="font-semibold text-foreground">começa em {p.comecaEm} · {p.total}x</b>
                      : <b className="font-semibold text-foreground">{p.atual}/{p.total}</b>}
                    <span>· <Valor>{fmtBRL(p.tipico)}</Valor>/mês</span>
                    <span>· até {p.fimRotulo}</span>
                  </span>
                  {p.ultimo && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 txt-micro font-semibold text-pos"
                      style={{ background: "hsl(var(--positive) / .14)" }}>
                      <PartyPopper size={12} aria-hidden /> último mês
                    </span>
                  )}
                  <BarraLava className="mt-2" altura="h-1.5" tom="neutro" semLimite valor={p.comecaEm ? 0 : p.atual} limite={p.total} />
                </span>
                <span className="flex shrink-0 items-start gap-1 text-right">
                  <span>
                    <span className="block text-[15px] font-semibold nums"><Valor>{fmtBRL(p.restante)}</Valor></span>
                    <span className="block txt-micro text-muted-foreground">falta</span>
                  </span>
                  <ChevronRight size={18} className="mt-0.5 text-muted-foreground" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {parcelas.length > A_VISTA && (
        <BotaoMais aberto={todos} aoTrocar={() => setTodos(v => !v)} texto={`Mostrar todos os ${parcelas.length}`} />
      )}
      <FolhaDaParcela p={parcelas.find(x => x.id === aberto) ?? null} aoFechar={() => setAberto(null)} />
    </div>
  );
}

function SeloDaParcela({ p, tamanho }: { p: ParcelaCelular; tamanho: number }) {
  return p.cor ? (
    <SeloComDisco nome={p.onde} tamanho={tamanho} cor={p.cor} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground" style={{ width: tamanho, height: tamanho }}>
      <Landmark size={tamanho * 0.45} aria-hidden />
    </span>
  );
}

/** O detalhe do parcelamento: em que parcela está, quanto falta e os meses que faltam. */
function FolhaDaParcela({ p, aoFechar }: { p: ParcelaCelular | null; aoFechar: () => void }) {
  if (!p) return <FolhaDoItem aberta={false} aoFechar={aoFechar} titulo="">{null}</FolhaDoItem>;
  const feitas = p.comecaEm ? 0 : p.atual;
  return (
    <FolhaDoItem aberta aoFechar={aoFechar} titulo={p.descricao} cor={p.cor}
      visual={<SeloDaParcela p={p} tamanho={48} />}
      sub={<>{p.cor ? `no cartão ${p.onde}` : "na conta"} · <Valor>{fmtBRL(p.tipico)}</Valor> por mês</>}>
      <p className="txt-micro text-muted-foreground">falta pagar</p>
      <p className="text-[34px] font-semibold leading-tight tracking-[-0.035em] nums"><Valor><NumeroQueConta valor={p.restante} /></Valor></p>
      <p className="txt-corpo text-muted-foreground nums">
        {p.comecaEm ? <>começa em {p.comecaEm}, em {p.total} parcelas</> : <>parcela {p.atual} de {p.total} · termina em {p.fimRotulo}</>}
      </p>
      <BarraLava className="mt-3" altura="h-3" tom="neutro" semLimite valor={feitas} limite={p.total} />
      {p.ultimo && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 txt-micro font-semibold text-pos"
          style={{ background: "hsl(var(--positive) / .14)" }}>
          <PartyPopper size={14} aria-hidden /> último mês: a partir do próximo, esse dinheiro fica livre
        </p>
      )}
      <h3 className="mt-6 eyebrow">{p.meses.length === 1 ? "A parcela que falta" : `As ${p.meses.length} parcelas que faltam`}</h3>
      <ul aria-label={`Meses que faltam de ${p.descricao}`} className="mt-2 grid grid-cols-3 gap-2">
        {p.meses.map(m => (
          <li key={m.rotulo} className={cn("rounded-2xl border px-3 py-2.5", m.atual ? "border-primary/40 bg-primary/10" : "border-border bg-card")}>
            <span className={cn("block txt-micro", m.atual ? "font-semibold text-foreground" : "text-muted-foreground")}>{m.rotulo}{m.atual ? " · este mês" : ""}</span>
            <span className="block text-[15px] font-semibold nums"><Valor>{fmtBRL(m.valor)}</Valor></span>
          </li>
        ))}
      </ul>
    </FolhaDoItem>
  );
}

// ---------- 4. as contas fixas ----------

/** onde a conta vive: a logo do cartão, ou o banco da conta corrente */
function SeloDaConta({ onde, cor }: { onde: string; cor?: string }) {
  return cor ? (
    <SeloComDisco nome={onde} tamanho={16} cor={cor} />
  ) : (
    <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground">
      <Landmark size={10} aria-hidden />
    </span>
  );
}

/**
 * A AGENDA DAS CONTAS FIXAS: a lista parecia uma tabela simples perto do restante do
 * app. Em vez de linhas soltas, o mês numa linha do
 * tempo: o dia em destaque, um trilho com um ponto por conta, o que já venceu recolhido
 * e apagado, o "hoje" aceso dividindo o que passou do que vem, e as próximas com o anel
 * ciano das contas fixas. Em cima, a lava do mês enche conforme as contas vencem.
 * Vencer pelo dia não é dizer que foi paga: a frase fala em "venceram", nunca em "pagas".
 */
function Fixas({ fixas, total, hoje, mesCurto, mesPassado }: {
  fixas: FixaCelular[]; total: number; hoje: number | null; mesCurto: string; mesPassado: boolean;
}) {
  const [todas, setTodas] = useState(false);
  const [verPassadas, setVerPassadas] = useState(false);
  if (fixas.length === 0) {
    return (
      <p className="rounded-[20px] border border-border bg-card p-4 txt-corpo text-muted-foreground">
        Nenhuma conta fixa neste mês. Aluguel, assinaturas e afins entram aqui quando a linha tem natureza recorrente.
      </p>
    );
  }
  const venceu = (f: FixaCelular) => mesPassado || (hoje != null && f.dia != null && f.dia <= hoje);
  const passadas = fixas.filter(venceu);
  const proximas = fixas.filter(f => !venceu(f));
  const somaPassadas = passadas.reduce((s, f) => s + f.valor, 0);
  const somaProximas = total - somaPassadas;
  const agenda = hoje != null;

  // no mês corrente, o que venceu fica recolhido numa linha; fora dele, a lista é a lista
  const linhas: FixaCelular[] = agenda ? [...(verPassadas ? passadas : []), ...proximas] : fixas;
  const corte = agenda ? linhas.length : A_VISTA + 2;
  const visiveis = todas ? linhas : linhas.slice(0, corte);

  const linha = (f: FixaCelular) => {
    const passou = venceu(f);
    return (
      <li className={cn("relative grid grid-cols-[2.5rem_14px_1fr_auto] items-center gap-3 py-2.5", passou && "opacity-55")}>
        <span className="text-center leading-none">
          {f.dia != null ? (
            <>
              <span className="block text-[15px] font-medium leading-tight nums">{String(f.dia).padStart(2, "0")}</span>
              <span className="block txt-micro text-muted-foreground">{mesCurto}</span>
            </>
          ) : null}
        </span>
        <span className="relative z-[1] grid place-items-center" aria-hidden>
          {passou ? (
            <i className="h-2 w-2 rounded-full bg-muted-foreground/60 ring-4 ring-card" />
          ) : (
            <i className="h-3 w-3 rounded-full border-2 bg-card ring-4 ring-card"
              style={{ borderColor: COR_FIXAS, boxShadow: `0 0 10px -1px ${COR_FIXAS}` }} />
          )}
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{f.descricao}</span>
          <span className="mt-0.5 flex items-center gap-1.5 txt-micro text-muted-foreground">
            <SeloDaConta onde={f.onde} cor={f.cor} />
            <span>{f.categoria} · {f.onde}</span>
          </span>
        </span>
        <span className="text-right text-[15px] font-semibold nums"><Valor>{fmtBRL(f.valor)}</Valor></span>
      </li>
    );
  };

  return (
    <div className="rounded-[20px] border border-border bg-card px-4 pb-2 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="txt-micro text-muted-foreground">somam no mês</p>
          <p className="text-[22px] font-semibold tracking-tight nums"><Valor>{fmtBRL(total)}</Valor></p>
        </div>
        {agenda && proximas.length > 0 && (
          <p className="text-right txt-micro text-muted-foreground nums">
            faltam <b className="font-semibold text-foreground"><Valor>{fmtBRL(somaProximas)}</Valor></b>
            <span className="block">em {proximas.length} {proximas.length === 1 ? "conta" : "contas"}</span>
          </p>
        )}
      </div>
      {agenda && (
        <>
          <BarraLava className="mt-3" altura="h-2.5" tom="cor" cor={COR_FIXAS} semLimite valor={somaPassadas} limite={total} />
          <p className="mt-1.5 txt-micro text-muted-foreground nums">
            {passadas.length > 0
              ? <><Valor>{fmtBRL(somaPassadas)}</Valor> já venceram até hoje, dia {hoje}</>
              : <>nenhuma venceu ainda; a primeira é dia {proximas[0]?.dia ?? "sem dia"}</>}
          </p>
        </>
      )}

      <ul className="relative mt-3">
        {/* o trilho: atrás dos pontos, de cima a baixo da agenda */}
        <span aria-hidden className="absolute bottom-5 top-5 w-px bg-border" style={{ left: "calc(2.5rem + 0.75rem + 6.5px)" }} />

        {agenda && passadas.length > 0 && (
          <li className="relative">
            <button type="button" onClick={() => setVerPassadas(v => !v)} aria-expanded={verPassadas}
              className="grid min-h-11 w-full grid-cols-[2.5rem_14px_1fr_auto] items-center gap-3 text-left">
              <span />
              <span className="relative z-[1] grid place-items-center" aria-hidden>
                <i className="h-2 w-2 rounded-full bg-muted-foreground/60 ring-4 ring-card" />
              </span>
              <span className="txt-corpo text-muted-foreground">
                {verPassadas ? "Recolher as que venceram" : `${passadas.length} já ${passadas.length === 1 ? "venceu" : "venceram"}`}
              </span>
              <ChevronDown size={16} className={cn("text-muted-foreground transition-transform duration-200", verPassadas && "rotate-180")} aria-hidden />
            </button>
          </li>
        )}

        {visiveis.map(f => {
          const primeiraProxima = agenda && f === proximas[0];
          const primeiraSemDia = f.dia == null && f === visiveis.find(v => v.dia == null);
          return (
            <Fragment key={f.id}>
              {primeiraProxima && (
                <li aria-label={`hoje, dia ${hoje}`} className="relative grid grid-cols-[2.5rem_14px_1fr] items-center gap-3 py-1.5">
                  <span className="text-center txt-micro font-semibold" style={{ color: "hsl(var(--primary))" }}>hoje</span>
                  <span className="relative z-[1] grid place-items-center" aria-hidden>
                    <i className="h-1.5 w-3.5 rounded-full ring-4 ring-card"
                      style={{ background: "hsl(var(--primary))", boxShadow: "0 0 10px hsl(var(--primary))" }} />
                  </span>
                  <span aria-hidden className="h-px" style={{ background: "linear-gradient(90deg, hsl(var(--primary) / .8), transparent)" }} />
                </li>
              )}
              {primeiraSemDia && (
                <li className="relative grid grid-cols-[2.5rem_14px_1fr] items-center gap-3 pb-0.5 pt-2.5">
                  <span className="text-center txt-micro font-medium leading-tight text-muted-foreground">sem dia</span>
                  <span className="relative z-[1] grid place-items-center" aria-hidden>
                    <i className="h-1 w-3 rounded-full bg-muted-foreground/60 ring-4 ring-card" />
                  </span>
                  <span className="txt-micro text-muted-foreground">sem dia definido no plano</span>
                </li>
              )}
              {linha(f)}
            </Fragment>
          );
        })}
      </ul>
      {linhas.length > corte && (
        <BotaoMais aberto={todas} aoTrocar={() => setTodas(v => !v)} texto={`Mostrar todas as ${linhas.length}`} />
      )}
      {agenda && proximas.length === 0 && (
        <p className="pb-3 pt-1 txt-micro text-muted-foreground">Todas as contas fixas do mês já venceram.</p>
      )}
    </div>
  );
}

function BotaoMais({ aberto, aoTrocar, texto }: { aberto: boolean; aoTrocar: () => void; texto: string }) {
  return (
    <button type="button" onClick={aoTrocar} aria-expanded={aberto}
      className="pressionavel flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full txt-corpo font-medium text-muted-foreground">
      {aberto ? "Mostrar menos" : texto}
      <ChevronDown size={16} className={cn("transition-transform duration-200", aberto && "rotate-180")} aria-hidden />
    </button>
  );
}
