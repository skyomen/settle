// O FLUXO DE CAIXA NO CELULAR (Fase 1b, 12/12). A tela do computador segue como está.
//
// HIERARQUIA (segunda rodada): separar o que é dinheiro do que é dica. Duas zonas, e a do
// dinheiro em três degraus.
//
//   DINHEIRO
//   1. HOJE, sem cartão em volta: o número da conta em destaque, o fim do mês e o fundo,
//      e a curva do mês de ponta a ponta da tela.
//   2. ESTE MÊS: entradas e saídas lado a lado, em lava contra a média, e a sobra.
//   3. DAQUI PRA FRENTE: o saldo acumulado e o fechamento de cada ano.
//   DICAS
//   Uma faixa própria no fim, que desliza para o lado: conselho não disputa com dinheiro.
//
// AS CURVAS SÃO DE LAVA ("os gráficos precisam de uma perspectiva futurista casando com
// o novo design"): a área sob a linha é a lava da casa recortada pelo desenho, a linha
// brilha, o fundo tem uma grade de pontos e o ponto de hoje respira. E se tocam com o
// dedo: arrastar troca o número grande pelo do dia ou do mês sob o dedo; soltar volta.
// Sem eixo de valores: o número de cima é o eixo. O motor faz as contas; aqui só se
// desenha e se formata.

import { useState, type ReactNode } from "react";
import { ChevronRight, FileSpreadsheet, Info } from "lucide-react";
import { BarraLava } from "@/components/outliers/BarraLava";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { CurvaDeLava } from "@/components/outliers/CurvaDeLava";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { RotaDoAno } from "@/components/fluxo/RotaDoAno";
import { FaixaDeDicas } from "@/components/outliers/FaixaDeDicas";
import { Segmented } from "@/components/outliers/primitives";
import { corDoVale, fundoAcionavel } from "@/components/outliers/CurvaDoCaixa";
import type { CurvaVivida } from "@/lib/vivida";
import { fmtBRL, fmtBRLcent, type Dica } from "@/lib/outliers";
import { cn } from "@/lib/utils";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";

export type HorizonteFluxo = "12" | "24" | "tudo";

export interface AnoDoFluxo {
  ano: number;
  /** o último mês do ano no plano: "dez/27", ou "nov/31" no ano que o horizonte corta */
  fim: string;
  guardado: number;
  saldo: number;
  meses: { idx: number; label: string; sobra: number; saldo: number }[];
}

export interface FluxoCelularProps {
  curva: CurvaVivida;
  /** o saldo esperado de hoje, do motor; só conta no mês corrente */
  esperadoHoje: number;
  /** "dez" e "dez/26" */
  mesCurto: string;
  mesRotulo: string;
  entradas: { valor: number; media: number };
  saidas: { valor: number; media: number };
  /** a sobra do mês, do motor */
  sobra: number;
  saldo: {
    serie: number[];
    rotulos: string[];
    marcado?: number;
    atual: number;
    fim: number;
    fimRotulo: string;
  };
  horizonte: HorizonteFluxo;
  aoHorizonte: (h: HorizonteFluxo) => void;
  dicas: Dica[];
  anos: AnoDoFluxo[];
  mesSel: number;
  aoEscolherMes: (mi: number) => void;
  aoExportar: () => void;
  cabecalhoExtra?: ReactNode;
  /** a memória do mês (o detalhe de onde vem o saldo), logo abaixo do saldo acumulado */
  memoria?: ReactNode;
  /** embrulha o número do saldo acumulado (o botão que abre a memória) */
  envolverSaldo?: (numero: ReactNode) => ReactNode;
}

export function FluxoCelular(p: FluxoCelularProps) {
  return (
    <div className="pb-2">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[24px] font-semibold tracking-tight">Fluxo de caixa</h1>
        <div className="flex items-center gap-1">
          {p.cabecalhoExtra}
          <BotaoOlho />
          <button type="button" onClick={p.aoExportar} aria-label="Exportar Excel"
            className="pressionavel grid h-11 w-11 place-items-center rounded-full text-foreground">
            <FileSpreadsheet size={20} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </header>

      <Hoje curva={p.curva} esperadoHoje={p.esperadoHoje} mesCurto={p.mesCurto} mesRotulo={p.mesRotulo} />

      <Zona titulo={`Este mês · ${p.mesRotulo}`}>
        <EsteMes entradas={p.entradas} saidas={p.saidas} sobra={p.sobra} />
      </Zona>

      <Zona titulo="Daqui pra frente">
        <CartaoDoSaldo {...p} />
        {p.memoria}
        <AnoAAno anos={p.anos} mesSel={p.mesSel} aoEscolherMes={p.aoEscolherMes} />
      </Zona>

      {p.dicas.length > 0 && <FaixaDeDicas dicas={p.dicas} />}
    </div>
  );
}

function Zona({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-8 space-y-3">
      <h2 className="eyebrow">{titulo}</h2>
      {children}
    </section>
  );
}

// ---------- 1. hoje ----------

function Hoje({ curva, esperadoHoje, mesCurto, mesRotulo }: {
  curva: CurvaVivida; esperadoHoje: number; mesCurto: string; mesRotulo: string;
}) {
  const [tocado, setTocado] = useState<number | null>(null);
  const { pontos, nd, diaHoje, emenda } = curva;
  const corrente = diaHoje !== null;
  const fundo = fundoAcionavel(curva);
  const fim = pontos[nd];

  const eventosDoDia = tocado != null ? curva.eventos.filter(e => e.dia === tocado) : [];
  const rotulo = tocado != null
    ? `dia ${tocado} de ${mesCurto}${corrente && diaHoje != null && tocado > diaHoje ? ", previsto" : ""}`
    : corrente ? "Na conta hoje" : `Fim de ${mesRotulo}`;
  const valor = tocado != null ? pontos[tocado] : corrente ? esperadoHoje : fim;
  const marcas = Array.from(new Set([1, 10, 20, nd])).map(d => ({ i: d, texto: String(d) }));
  const avisoSemDia = (emenda === null || emenda < nd) && curva.semDiaRestante > 0.5;

  return (
    <section aria-label="O mês dia a dia" className="mt-5">
      <Manchete rotulo={rotulo} valor={valor} formatar={tocado != null || !corrente ? fmtBRL : fmtBRLcent}
        arrastando={tocado != null} negativo={valor < 0} grande />
      <div className="mt-3 min-h-[46px]">
        {tocado != null ? (
          eventosDoDia.length > 0 ? (
            <ul className="space-y-0.5">
              {eventosDoDia.slice(0, 2).map((e, k) => (
                <li key={k} className="flex justify-between gap-3 txt-micro">
                  <span className="min-w-0 truncate text-muted-foreground">{e.label}</span>
                  <span className={cn("shrink-0 font-medium nums", e.valor >= 0 ? "text-pos" : "text-foreground")}>
                    <Valor>{fmtBRL(e.valor, true)}</Valor>
                  </span>
                </li>
              ))}
              {eventosDoDia.length > 2 && (
                <li className="txt-micro text-muted-foreground">e mais {eventosDoDia.length - 2}</li>
              )}
            </ul>
          ) : (
            <p className="txt-micro text-muted-foreground">nada entra nem sai neste dia</p>
          )
        ) : (
          <dl className="flex gap-8">
            {corrente && (
              <div>
                <dt className="txt-micro text-muted-foreground">fim do mês</dt>
                <dd className="text-[16px] font-semibold nums"><Valor ordem={1}>{fmtBRL(fim)}</Valor></dd>
              </div>
            )}
            <div>
              <dt className="txt-micro text-muted-foreground">{fundo.passou ? "aperto" : "fundo"} · dia {fundo.dia}</dt>
              <dd className="flex items-center gap-1.5 text-[16px] font-semibold nums" style={{ color: corDoVale(fundo.valor, true) }}>
                <i className="h-2 w-2 rounded-full" style={{ background: corDoVale(fundo.valor), boxShadow: `0 0 8px ${corDoVale(fundo.valor)}` }} aria-hidden />
                <Valor ordem={2}>{fmtBRL(fundo.valor)}</Valor>
              </dd>
            </div>
          </dl>
        )}
      </div>

      {/* de ponta a ponta da tela: a curva é o palco do topo */}
      <div className="-mx-4 mt-2">
        <CurvaDeLava valores={pontos} inicio={1} marcasX={marcas} margem={16} altura={176}
          solidoAte={emenda} hoje={diaHoje} destaque={{ i: fundo.dia, cor: corDoVale(fundo.valor) }}
          tocado={tocado} aoTocar={setTocado}
          rotulo={`Saldo dia a dia em ${mesRotulo}: arraste para ver cada dia`}
          textoDoPonto={i => `dia ${i}: ${fmtBRL(pontos[i])}`} />
      </div>

      {(fundo.passou || avisoSemDia) && (
        <p className="mt-2 flex items-start gap-2 txt-micro leading-relaxed text-muted-foreground">
          <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            {fundo.passou && <>O fundo do mês já passou (dia {curva.diaVale}). </>}
            {avisoSemDia && (
              <>
                <span className="font-medium text-foreground nums"><Valor>{fmtBRL(curva.semDiaRestante)}</Valor></span>{" "}
                sem dia definido {emenda === null ? "saem no dia 1" : "saem no primeiro dia que falta"}; pôr o dia nas contas deixa a curva mais fiel.
              </>
            )}
          </span>
        </p>
      )}
    </section>
  );
}

// ---------- 2. este mês ----------

function EsteMes({ entradas, saidas, sobra }: {
  entradas: { valor: number; media: number }; saidas: { valor: number; media: number }; sobra: number;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Ladrilho rotulo="Entradas" {...entradas} tom="cor" cor="hsl(var(--positive))" ordem={3} />
        <Ladrilho rotulo="Saídas" {...saidas} tom="neutro" ordem={5} />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-[20px] border border-border bg-card px-4 py-3.5">
        <div>
          <p className="txt-corpo font-medium">Sobra do mês</p>
          <p className="txt-micro text-muted-foreground">o que fica para o saldo</p>
        </div>
        <p className={cn("text-[20px] font-semibold tracking-tight nums", sobra >= 0 ? "text-pos" : "text-neg")}>
          <Valor ordem={7}>{fmtBRL(sobra, true)}</Valor>
        </p>
      </div>
    </>
  );
}

function Ladrilho({ rotulo, valor, media, tom, cor, ordem }: {
  rotulo: string; valor: number; media: number; tom: "cor" | "neutro"; cor?: string; ordem: number;
}) {
  // arredonda antes de escrever: "0%" nunca vira "acima"
  const pct = Math.round(media > 0 ? ((valor - media) / media) * 100 : 0);
  return (
    <div className="rounded-[20px] border border-border bg-card p-3.5">
      <p className="txt-micro text-muted-foreground">{rotulo}</p>
      <p className="mt-0.5 text-[20px] font-semibold tracking-tight nums"><Valor ordem={ordem}>{fmtBRL(valor)}</Valor></p>
      <BarraLava className="mt-2.5" altura="h-2" tom={tom} cor={cor} valor={valor} limite={media} />
      <p className="mt-2 txt-micro text-foreground nums">
        {pct === 0 ? "na média" : `${pct > 0 ? "+" : "-"}${Math.abs(pct)}% da média`}
      </p>
      <p className="txt-micro text-muted-foreground nums">média <Valor ordem={ordem + 1}>{fmtBRL(media)}</Valor></p>
    </div>
  );
}

// ---------- 3. daqui pra frente ----------

function CartaoDoSaldo({ saldo, horizonte, aoHorizonte, mesRotulo, envolverSaldo }: FluxoCelularProps) {
  const [tocado, setTocado] = useState<number | null>(null);
  const { serie, rotulos, marcado } = saldo;
  const valor = tocado != null ? serie[tocado] : saldo.atual;
  const variacao = tocado != null && tocado > 0 ? serie[tocado] - serie[tocado - 1] : null;
  const passo = Math.max(1, Math.ceil(serie.length / 4));
  const marcas = serie.map((_, i) => i).filter(i => i % passo === 0 && serie.length - 1 - i >= passo)
    .concat(serie.length - 1).map(i => ({ i, texto: rotulos[i] }));
  const numero = (
    <span className={cn("block text-[28px] font-semibold leading-tight tracking-[-0.03em] nums", valor < 0 && "text-neg")}>
      {/* sob o dedo o número acompanha na hora; solto, ele conta como os outros */}
      <Valor><NumeroQueConta valor={valor} duracao={tocado != null ? 0 : undefined} /></Valor>
    </span>
  );

  return (
    <div role="group" aria-label="Saldo acumulado" className="overflow-hidden rounded-[20px] border border-border bg-card pt-4">
      <div className="px-4">
        <p className="txt-micro text-muted-foreground">
          {tocado != null ? `Saldo em ${rotulos[tocado]}` : `Saldo acumulado em ${mesRotulo}`}
        </p>
        {tocado == null && envolverSaldo ? envolverSaldo(numero) : numero}
        <p className="mt-0.5 min-h-[20px] txt-micro text-muted-foreground nums">
          {variacao != null ? (
            <>no mês <span className={cn("font-medium", variacao >= 0 ? "text-pos" : "text-neg")}><Valor>{fmtBRL(variacao, true)}</Valor></span></>
          ) : (
            <>chega a <span className="font-medium text-foreground"><Valor ordem={1}>{fmtBRL(saldo.fim)}</Valor></span> em {saldo.fimRotulo}, mantendo o plano</>
          )}
        </p>
        <div className="mt-3">
          <Segmented<HorizonteFluxo> ariaLabel="horizonte do gráfico de saldo" valor={horizonte} onChange={aoHorizonte}
            opcoes={[{ valor: "12", rotulo: "12m" }, { valor: "24", rotulo: "24m" }, { valor: "tudo", rotulo: "Plano todo" }]} />
        </div>
      </div>
      <CurvaDeLava className="mt-2" valores={serie} inicio={0} marcasX={marcas} margem={16} altura={160}
        marcado={marcado} tocado={tocado} aoTocar={setTocado}
        rotulo="Saldo acumulado mês a mês: arraste para ver cada mês"
        textoDoPonto={i => `${rotulos[i]}: ${fmtBRL(serie[i])}`} />
    </div>
  );
}

/** os meses que o ano tem no plano: "jan a dez", ou "ago a dez" no primeiro ano */
function periodoDoAno(a: AnoDoFluxo) {
  const n = a.meses.length;
  return n ? `${a.meses[0].label} a ${a.meses[n - 1].label}` : `até ${a.fim}`;
}

function AnoAAno({ anos, mesSel, aoEscolherMes }: {
  anos: AnoDoFluxo[]; mesSel: number; aoEscolherMes: (mi: number) => void;
}) {
  const [aberto, setAberto] = useState<number | null>(null);
  const ano = anos.find(a => a.ano === aberto) ?? null;
  return (
    <div role="group" aria-label="Ano a ano" className="rounded-[20px] border border-border bg-card p-4">
      <p className="text-[15px] font-semibold tracking-tight">Ano a ano</p>
      <p className="txt-micro text-muted-foreground">quanto o plano guarda em cada ano; toque para ver os meses</p>
      <ul className="mt-2 divide-y divide-border">
        {anos.map(a => (
          <li key={a.ano}>
            <button type="button" aria-haspopup="dialog" aria-label={`${a.ano}: abrir os meses`}
              onClick={() => setAberto(a.ano)}
              className="pressionavel flex min-h-[56px] w-full items-center gap-3 py-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold nums">{a.ano}</span>
                <span className="block txt-micro text-muted-foreground">{periodoDoAno(a)}</span>
              </span>
              <span className="text-right">
                <span className={cn("block text-[15px] font-semibold nums", a.saldo < 0 && "text-neg")}>
                  <Valor>{fmtBRL(a.saldo)}</Valor>
                </span>
                <span className={cn("block txt-micro nums", a.guardado >= 0 ? "text-pos" : "text-neg")}>
                  <Valor>{fmtBRL(a.guardado, true)}</Valor> no ano
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <FolhaDoItem aberta={!!ano} aoFechar={() => setAberto(null)} titulo={ano ? String(ano.ano) : ""}
        sub={ano ? <>{periodoDoAno(ano)} · guardou <Valor>{fmtBRL(ano.guardado, true)}</Valor></> : undefined}>
        {ano && (
          <>
            <p className="txt-micro text-muted-foreground">saldo em {ano.fim}</p>
            <p className={cn("text-[34px] font-semibold leading-tight tracking-[-0.035em] nums", ano.saldo < 0 && "text-neg")}>
              <Valor><NumeroQueConta valor={ano.saldo} /></Valor>
            </p>
            <h3 className="eyebrow mt-6">Mês a mês</h3>
            <div className="mt-2">
              <RotaDoAno ano={ano.ano} meses={ano.meses} mesSel={mesSel}
                aoEscolher={mi => { setAberto(null); aoEscolherMes(mi); }} />
            </div>
          </>
        )}
      </FolhaDoItem>
    </div>
  );
}

// ---------- peças ----------

function Manchete({ rotulo, valor, formatar, arrastando, negativo, grande }: {
  rotulo: string; valor: number; formatar: (v: number) => string; arrastando?: boolean; negativo: boolean; grande?: boolean;
}) {
  return (
    <div aria-live="polite">
      <p className="txt-micro text-muted-foreground">{rotulo}</p>
      <p className={cn("font-semibold leading-tight tracking-[-0.035em] nums", grande ? "text-[40px]" : "text-[28px]", negativo && "text-neg")}>
        {/* o número conta até o valor, como no resto do Settle; sob o dedo, acompanha na hora */}
        <Valor><NumeroQueConta valor={valor} formatar={formatar} duracao={arrastando ? 0 : undefined} /></Valor>
      </p>
    </div>
  );
}
