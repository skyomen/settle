// CARTÕES NO CELULAR (Fase 1b, 12/12). Pedido dele sobre a primeira versão em lista:
// "quero manter a rolagem lateral e aquele board que temos no app original (...) trazendo
// essa questão da lava". Então o celular guarda as duas peças do desktop, adaptadas:
//
// 1. OS CARTÕES DESLIZAM para o lado, um por vez, dentro das margens, com a cara do
//    original (faixa da marca no topo, banho diagonal na tinta dela, fatura grande) e a
//    fatura contra a média de 12 meses em lava, com a média tracejada.
// 2. O BOARD DO CICLO volta como linha do tempo que desliza: o nome fica parado à
//    esquerda e cada fatura é um tubo de lava do fechamento ao vencimento, com o hoje
//    tracejado. No celular o SVG do desktop abria no começo do eixo, longe das barras;
//    este abre já rolado até elas.
//
// Esta peça só DESENHA. As contas e as ações chegam prontas da ContasCartoesPage.

import { useRef, useState, type ReactNode } from "react";
import { Check, Layers, Landmark, Pencil, Plus } from "lucide-react";
import { BarraLava } from "@/components/outliers/BarraLava";
import { SeloBanco } from "@/components/outliers/logosBancos";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { SeloManual } from "@/components/outliers/SeloManual";
import { cn } from "@/lib/utils";
import { RelogioDoCiclo } from "@/components/cartoes/RelogioDoCiclo";
import { fmtBRLcent } from "@/lib/outliers";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";

export interface ItemCartao {
  nome: string;
  cor: string;
  /** a tinta do glifo sobre a cor da marca */
  corDoGlifo: string;
  /** "•••• vence 01" */
  vence: string;
  /** "fecha 25" */
  fecha: string;
  /** "fatura de dez/26" */
  rotuloFatura: string;
  valor: number;
  valorTexto: string;
  media: number;
  mediaTexto: string;
  /** "paga em 01/12"; ausente quando em aberto */
  paga?: string;
  /** nenhum banco conectado alimenta este cartão: ganha o selo "manual" (T34) */
  manual?: boolean;
  /** "vence dia 27 de dez/26" ou "sem fatura neste mês" */
  situacao?: string;
  atrasada?: string;
  /** uso do limite, quando o cartão tem limite cadastrado */
  limite?: { usado: number; total: number; texto: string };
  parcelamentos: string;
  conta?: string;
  semConta?: boolean;
  aoAbrir: () => void;
  aoEditar: () => void;
  aoPagar?: () => void;
  aoDesfazer?: () => void;
}

export interface ResumoCartoes {
  rotulo: string;
  total: number;
  totalTexto: string;
  pago: number;
  pagoTexto: string;
  faltaTexto: string;
  maior?: string;
}

export interface CicloCelular {
  nome: string;
  cor: string;
  corDoGlifo: string;
  /** o número, e não o texto: o miolo do relógio conta até ele (NumeroQueConta) */
  valor: number;
  /** posição contínua no eixo dos dois meses, centro do dia */
  tFecha: number;
  tVence: number;
  pago: boolean;
  rotulo: string;
  diaFecha: number;
  diaVence: number;
}

export interface BoardDoCiclo {
  ciclos: CicloCelular[];
  ndAnterior: number;
  ndAtual: number;
  labelAnterior: string;
  labelAtual: string;
  diaHoje: number | null;
}

export function CartoesCelular({ resumo, cartoes, board, aviso, ordem, aoNovo, cabecalhoExtra, embutida, conexoes }: {
  resumo: ResumoCartoes;
  cartoes: ItemCartao[];
  board: BoardDoCiclo;
  aviso?: string;
  ordem: ReactNode;
  aoNovo?: () => void;
  cabecalhoExtra?: ReactNode;
  embutida?: boolean;
  conexoes?: { usadas: number; total: number };
}) {
  const [bandeja, setBandeja] = useState<ItemCartao | null>(null);
  return (
    <div className="pb-2">
      <header className="flex items-center justify-between gap-3">
        {!embutida && <h1 className="text-[24px] font-semibold tracking-tight">Cartões</h1>}
        <div className="flex items-center gap-2">
          {cabecalhoExtra}
          {aoNovo && !embutida && (
            <button type="button" onClick={aoNovo} aria-label="Adicionar novo cartão"
              className="pressionavel inline-flex min-h-9 items-center gap-1 rounded-full border border-border bg-card px-3.5 txt-micro font-semibold">
              <Plus size={14} aria-hidden /> Adicionar cartão
            </button>
          )}
          <BotaoOlho />
        </div>
      </header>

      {conexoes && !embutida && (
        <section aria-label="Conexões Open Finance" className="mt-3 rounded-[20px] border border-border bg-card p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="txt-micro font-semibold text-muted-foreground">Conexões Open Finance</p>
            <p className="text-[21px] font-extrabold nums">{conexoes.usadas} de {conexoes.total}</p>
          </div>
          <div className="mt-3 flex gap-1.5" aria-hidden>
            {Array.from({ length: conexoes.total }, (_, i) => (
              <span key={i} className="h-[9px] flex-1 rounded-full"
                style={{ background: i < conexoes.usadas ? "hsl(var(--success))" : "hsl(var(--border))" }} />
            ))}
          </div>
        </section>
      )}

      <section aria-label="Resumo das faturas" className="mt-3 rounded-[20px] border border-border bg-card p-4">
        <p className="txt-micro text-muted-foreground">{resumo.rotulo}</p>
        <p className="mt-0.5 text-[28px] font-semibold leading-tight tracking-[-0.03em] nums">
          <Valor><NumeroQueConta valor={resumo.total} formatar={fmtBRLcent} /></Valor>
        </p>
        {resumo.total > 0 && (
          <>
            <BarraLava className="mt-3" altura="h-2.5" semLimite valor={resumo.pago} limite={resumo.total} />
            <p className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 txt-micro text-muted-foreground nums">
              <span><Valor ordem={1}>{resumo.pagoTexto}</Valor> pagos</span>
              <span>falta <b className="font-semibold text-foreground"><Valor ordem={2}>{resumo.faltaTexto}</Valor></b></span>
            </p>
          </>
        )}
        {resumo.maior && <p className="mt-1 txt-micro text-muted-foreground">{resumo.maior}</p>}
      </section>

      {aviso && (
        <p role="status" className="mt-3 rounded-2xl border border-[hsl(var(--warning)/0.35)] px-3.5 py-2.5 txt-micro text-foreground">
          {aviso}
        </p>
      )}

      {cartoes.length > 0 && (
        <section aria-label="Faturas do mês" className="mt-6">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <h2 className="eyebrow">Meus cartões</h2>
            {ordem}
          </div>
          <Carrossel cartoes={cartoes} aoClicar={setBandeja} />
        </section>
      )}

      {board.ciclos.length > 0 && (
        <section aria-label="Ciclo das faturas" className="mt-7">
          <h2 className="text-[15px] font-semibold tracking-tight">Ciclo das faturas</h2>
          <p className="mb-2.5 txt-micro text-muted-foreground">do fechamento ao vencimento; toque num cartão para ver o dele</p>
          <RelogioDoCiclo nd={board.ndAtual} diaHoje={board.diaHoje} rotuloMes={board.labelAtual}
            faturas={board.ciclos.map(c => ({ nome: c.nome, cor: c.cor, corDoGlifo: c.corDoGlifo, valor: c.valor,
              diaFecha: c.diaFecha, diaVence: c.diaVence, pago: c.pago, rotulo: c.rotulo }))} />
        </section>
      )}
      <p className="mt-6 txt-micro leading-relaxed text-muted-foreground">
        O saldo consumido é o total bloqueado no limite. Ele é liberado aos poucos, conforme cada fatura é paga. Toque em um cartão para ver o ciclo, a fatura e as parcelas.
      </p>

      {bandeja && (
        <FolhaDoItem aberta aoFechar={() => setBandeja(null)} titulo={bandeja.nome} cor={bandeja.cor}
          sub={`${bandeja.rotuloFatura} · ${bandeja.valorTexto}`}
          visual={<SeloBanco nome={bandeja.nome} tamanho={40} cor={bandeja.corDoGlifo} fundo={bandeja.cor} />}>
          <div className="space-y-2 px-5 pb-2 pt-4 txt-corpo">
            <p className="flex justify-between"><span className="text-muted-foreground">Fatura</span><b className="nums">{bandeja.valorTexto}</b></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Fecha / vence</span><span className="nums">{bandeja.fecha} · {bandeja.vence}</span></p>
            {bandeja.limite && <p className="flex justify-between"><span className="text-muted-foreground">Limite</span><span className="nums">{bandeja.limite.texto}</span></p>}
            <p className="flex justify-between"><span className="text-muted-foreground">Parcelamentos</span><span>{bandeja.parcelamentos}</span></p>
            {bandeja.conta && <p className="flex justify-between"><span className="text-muted-foreground">Conta que paga</span><span>{bandeja.conta}</span></p>}
            <button type="button" onClick={() => { const f=bandeja.aoAbrir; setBandeja(null); f(); }}
              className="mt-3 w-full rounded-full bg-brand-gradient py-3 font-semibold text-primary-foreground">
              Ver lançamentos da fatura
            </button>
            {bandeja.aoPagar && <button type="button" onClick={() => { const f=bandeja.aoPagar; setBandeja(null); f?.(); }}
              className="w-full rounded-full border border-border py-3 font-semibold">Paguei</button>}
          </div>
        </FolhaDoItem>
      )}
    </div>
  );
}

// ---------- os cartões que deslizam ----------

function Carrossel({ cartoes, aoClicar }: { cartoes: ItemCartao[]; aoClicar: (c: ItemCartao) => void }) {
  const trilho = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);
  const aoRolar = () => {
    const el = trilho.current;
    const primeiro = el?.firstElementChild as HTMLElement | null;
    if (!el || !primeiro) return;
    setAtual(Math.round(el.scrollLeft / (primeiro.offsetWidth + 12)));
  };
  return (
    <>
      <div ref={trilho} onScroll={aoRolar} data-testid="carrossel-cartoes"
        className="trilho-cartoes flex snap-x snap-mandatory gap-3 overflow-x-auto rounded-[20px] scrollbar-none">
        {cartoes.map((c, i) => (
          <FaceDoCartao key={c.nome} c={{...c, aoAbrir: () => aoClicar(c)}} i={i} largura={cartoes.length > 1 ? "w-[calc(100%-44px)]" : "w-full"} />
        ))}
      </div>
      {cartoes.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5" aria-hidden>
          {cartoes.map((c, i) => (
            <i key={c.nome}
              className={cn("h-1.5 rounded-full transition-[width,background-color] duration-200",
                i === atual ? "w-[18px] bg-foreground" : "w-1.5 bg-border")} />
          ))}
        </div>
      )}
    </>
  );
}

function FaceDoCartao({ c, i, largura }: { c: ItemCartao; i: number; largura: string }) {
  const pago = !!c.paga;
  // concluído: a PLACA apaga (faixa e banho), o texto não, como no desktop
  const tintaPlaca = pago ? `color-mix(in srgb, ${c.cor} 34%, transparent)` : c.cor;
  const vazio = c.valor === 0 && !pago;
  return (
    <article aria-label={`Cartão ${c.nome}`}
      className={cn("relative flex shrink-0 snap-start flex-col overflow-hidden rounded-[20px] border border-border bg-card", largura)}>
      <div aria-hidden className="h-1.5 w-full shrink-0" style={{ background: tintaPlaca }} />
      <button type="button" onClick={c.aoAbrir}
        aria-label={`ver as compras da fatura ${c.nome}: ${c.valorTexto}${c.paga ? `, ${c.paga}` : ""}`}
        className={cn("block w-full p-4 pb-3 text-left", vazio && "opacity-60")}
        style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${c.cor} ${pago ? 5 : 15}%, transparent) 0%, transparent 62%)` }}>
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2.5">
            <SeloBanco nome={c.nome} tamanho={36} cor={c.corDoGlifo} fundo={c.cor} />
            <span className="min-w-0">
              <span className="block break-words font-display text-[15px] font-semibold leading-tight">{c.nome}</span>
              <span className="block txt-micro text-muted-foreground nums">{c.vence}</span>
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <span className="txt-micro text-muted-foreground nums">{c.fecha}</span>
            {c.manual && <SeloManual />}
          </span>
        </span>

        <span className="mt-4 block eyebrow">{c.rotuloFatura}</span>
        <span className="mt-1 block font-display text-[26px] font-bold leading-none tracking-tight nums">
          <Valor ordem={Math.min(i + 3, 8)}><NumeroQueConta valor={c.valor} formatar={fmtBRLcent} /></Valor>
        </span>
        {pago ? (
          <span className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-[3px] txt-micro font-semibold"
            style={{ background: "hsl(var(--success) / .16)", color: "hsl(var(--success))" }}>
            <Check size={11} strokeWidth={3} aria-hidden /> {c.paga}
          </span>
        ) : c.situacao && (
          <span className="mt-1.5 block txt-micro text-muted-foreground nums">{c.situacao}</span>
        )}
        {c.atrasada && <span className="mt-1.5 block txt-micro font-medium text-warning-fg">{c.atrasada}</span>}

        {/* a fatura contra a média de 12 meses: o tracejado é a média; passar dela só
            alonga a lava, sem pintar de alarme (alarme é gasto real passando teto) */}
        <span className="mt-4 flex items-center justify-between txt-micro text-muted-foreground nums">
          <span>média 12m</span><span><Valor ordem={Math.min(i + 3, 8)}>{c.mediaTexto}</Valor></span>
        </span>
        <BarraLava className={cn("mt-1.5", pago && "opacity-60")} altura="h-2.5" tom="cor" cor={c.cor}
          valor={c.valor} limite={c.media} />
        {c.limite && (
          <>
            <BarraLava className="mt-3" altura="h-1.5" tom={c.limite.usado > c.limite.total ? "passou" : "neutro"}
              valor={c.limite.usado} limite={c.limite.total} />
            <span className="mt-1 block txt-micro text-muted-foreground nums">{c.limite.texto}</span>
          </>
        )}
      </button>

      <div className="mt-auto flex items-center gap-2 border-t border-border py-1 pl-4 pr-1.5">
        <span className="min-w-0 flex-1 txt-micro text-muted-foreground">
          <span className="flex items-center gap-1.5"><Layers size={12} aria-hidden /> {c.parcelamentos}</span>
          {c.conta && (
            <span className={cn("flex items-center gap-1.5", c.semConta && "text-warn")}>
              <Landmark size={12} aria-hidden /> <span className="break-words">{c.conta}</span>
            </span>
          )}
        </span>
        {c.aoPagar && (
          <button type="button" onClick={c.aoPagar} aria-label={`marcar a fatura ${c.nome} como paga`}
            className="pressionavel inline-flex min-h-9 items-center gap-1 rounded-full bg-[hsl(var(--acao-mais))] px-3.5 txt-micro font-semibold text-[hsl(var(--acao-mais-ink))]">
            <Check size={14} strokeWidth={2.5} aria-hidden /> Paguei
          </button>
        )}
        {c.aoDesfazer && (
          <button type="button" onClick={c.aoDesfazer} aria-label={`desfazer o pagamento da fatura ${c.nome}`}
            className="inline-flex min-h-11 items-center px-2 txt-micro text-muted-foreground underline decoration-dotted underline-offset-2">
            desfazer
          </button>
        )}
        <button type="button" onClick={c.aoEditar} aria-label={`editar o cartão ${c.nome}`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground">
          <Pencil size={16} aria-hidden />
        </button>
      </div>
    </article>
  );
}
