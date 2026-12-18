// Fluxo de Caixa: horizonte acumulado, detalhamento do mês e a curva diária do caixa.
//
// Pele RV-F4A pela styleguide (a referência não cobriu esta tela): eyebrow
// "Acompanhar", saldo do mês em display dentro de um tile banhado, dinheiro nos
// tokens positive/negative, fundo do mês marcado com CHIP no cabeçalho do bloco e
// a linha do hoje na curva.
//
// FH-C: a curva do mês virou a CURVA VIVIDA. O pedido dele, literal: "não vi nada
// que reflete o saldo agora, apenas projeção". Então o mês corrente ganhou o número
// de HOJE (o saldo esperado, com rótulo honesto), o trecho sólido com o que de fato
// aconteceu e o FIM DO MÊS PROJETADO PARTINDO DA REALIDADE, que é o último ponto da
// curva vivida: terminando o mês como planejado, partindo de onde você está. O
// desenho mora em components/outliers/CurvaDoCaixa.tsx, compartilhado com a Visão Geral.
//
// O ponto mais baixo do saldo chama FUNDO DO MÊS na tela (escolha do dono, 31/07).
// No mês corrente o chip mostra o ACIONÁVEL, o fundo do trecho restante: apontar um
// aperto que já ficou para trás cobraria um gesto que não existe mais.

import { Fragment, useMemo, useState } from "react";
import { toast } from "@/components/ui/sonner";
import {
  Activity, CalendarDays, ChevronDown, FileSpreadsheet, Flag,
  Info, Landmark, Lightbulb, LucideIcon, Scale, TrendingUp, Wallet,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  anoMes, dicas, escadaDeSaldos, fmtBRL, fmtBRLcent, fmtCompact, mesLabel, mesLongo,
  resumoMes,
} from "@/lib/outliers";
import { curvaVivida } from "@/lib/vivida";
import { saldoEsperado } from "@/lib/fechamento";
import {
  Bloco, DeltaPill, DicasDoOutliers, IconChip, Segmented, TelaHeader,
} from "@/components/outliers/primitives";
import { ChipMesFechado } from "@/components/outliers/fechamentoUI";
import CurvaDoCaixa, { corDoVale, fundoAcionavel } from "@/components/outliers/CurvaDoCaixa";
import {
  DefsGradienteArea, EIXO, GradeY, ticks,
} from "@/components/outliers/axis";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import {
  estiloFade, estiloTracado, useDesenhoDeEntrada,
} from "@/components/outliers/useDesenhoDeEntrada";
import { Button } from "@/components/ui/button";
import { montarExcelValidacao } from "@/lib/excel";
import { baixarExcelValidacao } from "@/lib/excelWorkbook";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import MemoriaDoMes from "@/components/outliers/MemoriaDoMes";
import { BotaoMemoria } from "@/components/outliers/BotaoMemoria";
import { ValoresGrafico } from "@/components/outliers/charts";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { FluxoCelular } from "@/components/fluxo/FluxoCelular";

const MEMORIA_FLUXO = "memoria-fluxo-caixa";

/** Saldo acumulado no horizonte escolhido: gradiente sob a curva e zero-line quando fura. */
function LinhaSaldo({ valores, labelX, marker, altura = 250 }: {
  valores: number[]; labelX: (i: number) => string; marker?: number; altura?: number;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  // gráficos vivos (item 2): a curva se desenha na montagem e na troca de janela/mês
  const anim = useDesenhoDeEntrada(valores.join(","));
  const W = 980, H = altura, L = 58, R = 18, T = 16, B = 24;
  const lo = Math.min(0, ...valores);
  const hi = Math.max(0, ...valores) || 1;
  const px = (i: number) => L + (i * (W - L - R)) / Math.max(valores.length - 1, 1);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);

  const linha = "M" + valores.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" L");
  const base = py(Math.max(lo, 0));
  const area = `${linha} L${px(valores.length - 1).toFixed(1)},${base.toFixed(1)} L${px(0).toFixed(1)},${base.toFixed(1)} Z`;
  const passo = Math.max(1, Math.ceil(valores.length / 10));
  const faixa = (W - L - R) / Math.max(valores.length - 1, 1);

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group"
      aria-label="saldo acumulado projetado no horizonte selecionado">
      <DefsGradienteArea id="grad-saldo-fluxo" />

      <GradeY valores={ticks(lo, hi, 4)} py={py} W={W} L={L} R={R} fmt={fmtCompact} />

      <path d={area} style={{ fill: "url(#grad-saldo-fluxo)", ...estiloFade(anim, 1) }} />
      <path d={linha} pathLength={1}
        style={{ fill: "none", stroke: "hsl(var(--primary))", strokeWidth: 2, strokeLinejoin: "round", ...estiloTracado(anim) }} />

      {lo < 0 && (
        <g>
          <line x1={L} x2={W - R} y1={py(0)} y2={py(0)}
            stroke="hsl(var(--negative))" strokeWidth={1} strokeDasharray="4 4" opacity={0.55} />
          <text x={W - R} y={py(0) - 5} textAnchor="end"
            style={{ fontSize: 10, fontWeight: 600, fill: "hsl(var(--negative))", opacity: 0.8 }}>
            zero
          </text>
        </g>
      )}

      {marker != null && valores[marker] != null && (
        <g style={estiloFade(anim, 1, 380)}>
          <line x1={px(marker)} x2={px(marker)} y1={T} y2={H - B}
            stroke="hsl(var(--primary))" strokeWidth={1} strokeDasharray="3 3" opacity={0.4} />
          <circle cx={px(marker)} cy={py(valores[marker])} r={4.5}
            style={{ fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2 }} />
        </g>
      )}

      {valores.map((_, i) =>
        i % passo === 0 || i === valores.length - 1 ? (
          <text key={`x${i}`} x={px(i)} y={H - 6} textAnchor="middle" style={EIXO}>{labelX(i)}</text>
        ) : null)}

      {/* ponto aceso sob o ponteiro: o mês do hover fica visível, não só no rótulo */}
      {indice != null && valores[indice] != null && (
        <g>
          <line x1={px(indice)} x2={px(indice)} y1={T} y2={H - B}
            stroke="hsl(var(--foreground))" strokeWidth={1} opacity={0.22} />
          <circle cx={px(indice)} cy={py(valores[indice])} r={5}
            style={{ fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2 }} />
        </g>
      )}

      <FaixasHover
        indices={valores.map((_, i) => i)} cx={px} largura={faixa} y={T} altura={H - T - B}
        aoMover={aoMover} aoSair={aoSair}
        rotuloPonto={i => `${labelX(i)}: saldo ${fmtBRLcent(valores[i])}`} />
    </svg>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? labelX(indice) : ""}
      itens={indice != null ? [
        { rotulo: "saldo acumulado", valor: fmtBRL(valores[indice]) },
        ...(indice > 0
          ? [{ rotulo: "variação no mês", valor: fmtBRL(valores[indice] - valores[indice - 1], true) }]
          : []),
      ] : []} />
    <ValoresGrafico itens={valores.map((valor, i) => ({ rotulo: labelX(i), valor: fmtBRLcent(valor) }))} rotuloValor="Saldo acumulado" />
    </>
  );
}

/** Uma linha de "este mês vs média": valor, delta em %, e barra com a marca da média. */
function VsMedia({ Icone, cor, rotulo, valor, media, invertido }: {
  Icone: LucideIcon; cor: string; rotulo: string; valor: number; media: number; invertido?: boolean;
}) {
  // arredonda antes de decidir a cor: "0% vs média" não pode aparecer como alta verde.
  const pct = Math.round(media > 0 ? ((valor - media) / media) * 100 : 0);
  const max = Math.max(valor, media, 1);
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <IconChip Icone={Icone} cor={cor} tamanho={28} />
        <div className="txt-corpo text-muted-foreground">{rotulo}</div>
        <span className="ml-auto">
          <DeltaPill valor={pct} invertido={invertido}>
            {Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% vs média
          </DeltaPill>
        </span>
      </div>
      <NumeroQueConta valor={valor}
        className="mt-1.5 block font-display text-[22px] font-semibold tracking-tight" />
      <div className="relative mt-2 h-1.5 rounded-full surface-2">
        <div className="h-full rounded-full" style={{ width: `${(valor / max) * 100}%`, background: cor }} />
        <span className="absolute top-[-3px] h-[12px] w-[2px] rounded-full"
          style={{ left: `${(media / max) * 100}%`, background: "hsl(var(--muted-foreground))" }}
          aria-hidden />
      </div>
      <div className="nums mt-1.5 txt-secundario text-muted-foreground">
        média 12m: {fmtBRL(media)}/mês
      </div>
    </div>
  );
}

interface FechamentoAno {
  ano: number;
  idx: number;
  parcial: boolean;
  saldo: number;
  meses: { idx: number; label: string; sobra: number; saldo: number }[];
}

type Horizonte = "12" | "24" | "tudo";

export default function FluxoCaixaPage() {
  const { estado, mesSel, setMesSel } = useOutliers();
  const { totalMeses, saldoInicial } = estado.config;
  const [anoAberto, setAnoAberto] = useState<number | null>(null);
  const [horizonte, setHorizonte] = useState<Horizonte>("12");

  // A ESCADA VEM DO MOTOR (spec 08/08, "um número só"): esta página somava as sobras por
  // conta própria, e uma segunda escada é como o card e a curva chegaram a discordar do
  // mesmo fim de mês. `escadaDeSaldos` reancora em mês fechado e conta caixinhas, e é a
  // MESMA fonte de `saldoAte`, que é onde a curva começa. Um número só, por construção.
  const meses = useMemo(() => {
    const escada = escadaDeSaldos(estado);
    return escada.map((saldo, i) => {
      const base = resumoMes(estado, i);
      return { ent: base.ent, sai: base.sai, sobra: base.sobra, saldo };
    });
  }, [estado]);

  const acumulado = useMemo(() => meses.map(m => m.saldo), [meses]);

  const mes = meses[mesSel];
  // a curva vivida degrada sozinha: mês sem trecho vivido volta a planejada de sempre
  const curva = useMemo(() => curvaVivida(estado, mesSel), [estado, mesSel]);

  const medias = useMemo(() => {
    let ent = 0, sai = 0, n = 0;
    for (let i = mesSel; i < Math.min(mesSel + 12, totalMeses); i++) {
      ent += meses[i].ent; sai += meses[i].sai; n++;
    }
    return { ent: n ? ent / n : 0, sai: n ? sai / n : 0 };
  }, [meses, mesSel, totalMeses]);

  const exportarExcel = async () => {
    // A FOTOGRAFIA DE VALIDAÇÃO (spec 09/08, v3): o clone da planilha de referência
    // em 3 abas, com as fórmulas vivas no Consolidado (SUMIFS lendo a aba Contas)
    // para o dono auditar a conta na própria planilha. A conferência com o motor
    // virou teste automatizado, não aba. O exceljs grava cor, zebra e painel
    // congelado, e só desce aqui, em chunk próprio: quem nunca exporta nunca o baixa.
    const pasta = montarExcelValidacao(estado);
    await baixarExcelValidacao(pasta);
    toast.success(`${pasta.arquivo} baixado`, {
      description: "3 abas: Consolidado, Contas e Patrimônio",
    });
  };

  // janela do gráfico de saldo: mantém o mês selecionado sempre à vista.
  const janela = useMemo(() => {
    if (horizonte === "tudo") return { ini: 0, fim: totalMeses };
    const n = horizonte === "12" ? 12 : 24;
    const ini = Math.max(0, Math.min(mesSel - 1, totalMeses - n));
    return { ini, fim: Math.min(totalMeses, ini + n) };
  }, [horizonte, mesSel, totalMeses]);

  const serie = useMemo(() => acumulado.slice(janela.ini, janela.fim), [acumulado, janela]);
  const markerSerie = mesSel >= janela.ini && mesSel < janela.fim ? mesSel - janela.ini : undefined;

  const anos = useMemo<FechamentoAno[]>(() => {
    const mapa = new Map<number, FechamentoAno>();
    for (let i = 0; i < totalMeses; i++) {
      const { ano, mes } = anoMes(estado, i);
      let f = mapa.get(ano);
      if (!f) {
        f = { ano, idx: i, parcial: true, saldo: acumulado[i], meses: [] };
        mapa.set(ano, f);
      }
      f.meses.push({ idx: i, label: mesLabel(estado, i, false), sobra: meses[i].sobra, saldo: acumulado[i] });
      if (mes === 12) {
        f.idx = i; f.parcial = false; f.saldo = acumulado[i];
      } else if (f.parcial) {
        f.idx = i; f.saldo = acumulado[i];
      }
    }
    return Array.from(mapa.values());
  }, [estado, acumulado, meses, totalMeses]);

  // o mês corrente é o que tem emenda: o número de hoje e o fim partindo da realidade
  const corrente = curva.diaHoje !== null;
  const fundo = fundoAcionavel(curva);
  const esperadoHoje = useMemo(
    () => (corrente ? saldoEsperado(estado, mesSel) : 0),
    [corrente, estado, mesSel],
  );

  const saldoFim = acumulado[mesSel];

  // A linha dos repasses lê `resumoMes`, a MESMA fonte do saldo, e desde a frente B
  // (08/08) o motor computa o `repEntra` pelo modelo da aba Família, com o realizado
  // mandando por familiar. As duas lentes chegaram a divergir de verdade no app do
  // dono: agosto mostrava -1.003,26 aqui e +277,50 na Família, setembro -2.011,38
  // contra +270,00, porque os espelhos a receber nunca entravam no caixa e o esperado
  // dos meses futuros sumia da projeção. Reapontar a linha para `plGrupoDoMes` (a
  // saída de 08/08) quebraria a soma exata da tabela; o conserto foi o motor: agora
  // `repEntra - repSai` E o líquido da Família são um número só por construção.

  // A lista COMPLETA de dicas do mês. É a mesma engine da Visão Geral (que mostra as 3
  // primeiras e manda pra cá): uma regra só, um tom só, e o link da Home não mente.
  const listaDicas = useMemo(() => dicas(estado, mesSel), [estado, mesSel]);
  const celular = useIsMobile();

  // NO CELULAR a tela vira a peça de components/fluxo, com os MESMOS números daqui: a
  // curva vivida, o esperado de hoje, a escada do motor e as dicas. O computador segue.
  if (celular) {
    return (
      <FluxoCelular
        curva={curva}
        esperadoHoje={esperadoHoje}
        mesCurto={mesLabel(estado, mesSel, false)}
        mesRotulo={mesLabel(estado, mesSel)}
        entradas={{ valor: mes.ent, media: medias.ent }}
        saidas={{ valor: mes.sai, media: medias.sai }}
        sobra={mes.sobra}
        saldo={{
          serie,
          rotulos: serie.map((_, i) => mesLabel(estado, janela.ini + i)),
          marcado: markerSerie,
          atual: saldoFim,
          fim: acumulado[totalMeses - 1] ?? saldoInicial,
          fimRotulo: mesLabel(estado, totalMeses - 1),
        }}
        horizonte={horizonte}
        aoHorizonte={setHorizonte}
        dicas={listaDicas}
        anos={anos.map((a, k) => ({
          ano: a.ano,
          fim: mesLabel(estado, a.idx),
          guardado: a.saldo - (k > 0 ? anos[k - 1].saldo : saldoInicial),
          saldo: a.saldo,
          meses: a.meses,
        }))}
        mesSel={mesSel}
        aoEscolherMes={setMesSel}
        aoExportar={exportarExcel}
        cabecalhoExtra={<ChipMesFechado estado={estado} mi={mesSel} />}
        envolverSaldo={numero => (
          <BotaoMemoria alvo={MEMORIA_FLUXO} rotulo="Detalhar saldo acumulado">{numero}</BotaoMemoria>
        )}
        memoria={<MemoriaDoMes id={MEMORIA_FLUXO} mi={mesSel} origem="Fluxo de Caixa" />}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow mb-1">Acompanhar</p>
        <TelaHeader
          titulo="Fluxo de Caixa"
          sub="para onde o dinheiro vai no mês, e em que dia ele aperta"
          acao={
            <div className="flex flex-wrap items-center gap-2">
              <ChipMesFechado estado={estado} mi={mesSel} />
              <span className="chip nums hidden xl:inline-flex">
                <CalendarDays size={13} className="text-primary" aria-hidden />
                <span className="text-muted-foreground">horizonte de {totalMeses} meses · até {mesLabel(estado, totalMeses - 1)}</span>
              </span>
              <Button size="sm" variant="secondary" onClick={exportarExcel}>
                <FileSpreadsheet size={15} aria-hidden />
                Exportar Excel
              </Button>
            </div>
          }
        />
      </div>

      <div className="space-y-4">
        <Bloco Icone={TrendingUp} corIcone="hsl(var(--primary))"
          titulo="Saldo acumulado projetado"
          desc={`o ponto marcado é ${mesLabel(estado, mesSel)}, escolha até onde quer enxergar`}
          acao={
            <div className="shrink-0">
              <Segmented<Horizonte>
                ariaLabel="horizonte do gráfico de saldo"
                valor={horizonte}
                onChange={setHorizonte}
                opcoes={[
                  { valor: "12", rotulo: "12m" },
                  { valor: "24", rotulo: "24m" },
                  { valor: "tudo", rotulo: "Plano todo" },
                ]}
              />
            </div>
          }>
          <div className="mb-3 inline-flex items-center gap-3 rounded-xl px-3.5 py-2.5 hairline"
            style={{ background: "hsl(var(--secondary) / .5)" }}>
            <IconChip Icone={Wallet} cor="hsl(var(--primary))" tamanho={34} />
            <div>
              <div className="eyebrow leading-none">saldo em {mesLabel(estado, mesSel)}</div>
              <BotaoMemoria alvo={MEMORIA_FLUXO} rotulo="Detalhar saldo acumulado">
              <NumeroQueConta valor={saldoFim}
                className={cn("mt-1 block font-display text-[24px] font-bold leading-none tracking-tight",
                  saldoFim >= 0 ? "" : "text-neg")} />
              </BotaoMemoria>
            </div>
          </div>

          <LinhaSaldo
            valores={serie}
            marker={markerSerie}
            labelX={i => mesLabel(estado, janela.ini + i)}
            altura={248}
          />
          <p className="mt-2 txt-secundario text-muted-foreground">
            Começa em <span className="nums">{fmtBRL(saldoInicial)}</span> e chega a{" "}
            <span className="nums font-medium text-foreground">{fmtBRL(acumulado[totalMeses - 1] ?? saldoInicial)}</span>{" "}
            em {mesLabel(estado, totalMeses - 1)}, mantendo o plano.
          </p>
        </Bloco>

        <MemoriaDoMes id={MEMORIA_FLUXO} mi={mesSel} origem="Fluxo de Caixa" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.45fr_1fr]">
        <Bloco Icone={Lightbulb} corIcone="hsl(var(--warning))"
          titulo="Dicas do Settle para o mês"
          desc="a lista inteira que a Visão Geral resume, lida dos números desta tela">
          {listaDicas.length > 0 ? (
            <DicasDoOutliers dicas={listaDicas} />
          ) : (
            <p className="py-2 txt-corpo text-muted-foreground">
              Nada gritando neste mês: caixa positivo o tempo todo e sobra na média. Bom momento para revisar as metas.
            </p>
          )}
        </Bloco>

        <Bloco Icone={Scale} corIcone="hsl(var(--primary))"
          titulo="Este mês vs média"
          desc="comparado com a média dos próximos 12 meses do plano">
          <div className="space-y-4">
            <VsMedia Icone={TrendingUp} cor="hsl(var(--positive))" rotulo="Entradas do mês"
              valor={mes.ent} media={medias.ent} />
            <VsMedia Icone={Activity} cor="hsl(var(--negative))" rotulo="Saídas do mês"
              valor={mes.sai} media={medias.sai} invertido />
          </div>
        </Bloco>
      </div>

      <Bloco Icone={Activity} corIcone="hsl(var(--primary))"
        titulo={`Curva diária do caixa em ${mesLongo(estado, mesSel)}`}
        desc={corrente
          ? "sólida até hoje: o que de fato aconteceu, nas datas reais; tracejada: o que ainda falta"
          : "quanto fica na conta ao fim de cada dia, passe o mouse para ver os eventos do dia"}
        acao={
          <span className="chip nums shrink-0">
            <i className="h-2 w-2 rounded-full" style={{ background: corDoVale(fundo.valor) }} aria-hidden />
            <span className="text-muted-foreground">{fundo.passou ? "aperto daqui pra frente" : "fundo do mês"}</span>
            <span className="font-semibold" style={{ color: corDoVale(fundo.valor, true) }}>{fmtBRL(fundo.valor)}</span>
            <span className="text-muted-foreground">· dia {fundo.dia}</span>
          </span>
        }>
        {/* O CORAÇÃO DO PEDIDO ("não vi nada que reflete o saldo agora"): o número de
            hoje, com rótulo honesto (é o esperado do motor, não o extrato), e o fim do
            mês PARTINDO DA REALIDADE, que é o último ponto da curva vivida. */}
        {corrente && (
          <div className="mb-3 flex flex-wrap gap-3">
            <div className="inline-flex items-center gap-3 rounded-xl px-3.5 py-2.5 hairline"
              style={{ background: "hsl(var(--secondary) / .5)" }}>
              <IconChip Icone={Landmark} cor="hsl(var(--primary))" tamanho={34} />
              <div>
                <div className="eyebrow leading-none">na conta hoje, pelo que já foi marcado</div>
                <div className={cn("nums mt-1 font-display text-[24px] font-bold leading-none tracking-tight",
                  esperadoHoje >= 0 ? "" : "text-neg")}>
                  {fmtBRLcent(esperadoHoje)}
                </div>
              </div>
            </div>
            <div className="inline-flex items-center gap-3 rounded-xl px-3.5 py-2.5 hairline"
              style={{ background: "hsl(var(--secondary) / .5)" }}>
              <IconChip Icone={Flag} cor="hsl(var(--positive))" tamanho={34} />
              <div>
                <div className="eyebrow leading-none">terminando o mês como planejado, partindo daí</div>
                <div className={cn("nums mt-1 font-display text-[24px] font-bold leading-none tracking-tight",
                  curva.pontos[curva.nd] >= 0 ? "" : "text-neg")}>
                  {fmtBRL(curva.pontos[curva.nd])}
                </div>
              </div>
            </div>
          </div>
        )}

        <CurvaDoCaixa curva={curva} />

        {fundo.passou && (
          <p className="mt-2 txt-secundario leading-relaxed text-muted-foreground">
            o fundo do mês já passou (dia {curva.diaVale}, com{" "}
            <span className="nums">{fmtBRL(curva.vale)}</span>); daqui pra frente o aperto é o dia {curva.diaValeRestante}.
          </p>
        )}
        {/* A legenda parou de falar em diluição na terceira rodada de 09/08 ("pra
            despesa sem data precisamos definir isso no app, não podemos deixar isso
            em aberto, e nada de gotejo"): o gasto sem dia pesa de uma vez, no dia 1
            do plano ou no primeiro dia que ainda falta, e a frase conta a régua nova
            em vez de uma conta por dia que não existe mais. */}
        {(curva.emenda === null || curva.emenda < curva.nd) && (
          <p className="mt-2 flex items-start gap-2 txt-secundario leading-relaxed text-muted-foreground">
            <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              <span className="nums font-medium text-foreground">{fmtBRL(curva.semDiaRestante)}</span> em gastos sem dia
              definido pesam de uma vez {curva.emenda === null
                ? "no dia 1"
                : "no primeiro dia que ainda falta"}: sem data, a curva assume que o
              dinheiro sai logo. Preencher o dia nas contas deixa a curva mais fiel.
            </span>
          </p>
        )}
      </Bloco>

      <Bloco Icone={CalendarDays} corIcone="hsl(var(--primary))"
        titulo="Dezembro de cada ano"
        desc="o fechamento de cada ano do horizonte, abra um ano para ver os meses">
        <table className="w-full txt-corpo">
          {/* ESTA TABELA NÃO ORDENA POR CLIQUE, e é decisão medida (13/08), não esquecimento.
              Ela não é uma lista, é um razão corrido: «Guardado no ano» é o saldo deste ano
              MENOS o do ano de cima, e «Saldo acumulado» só quer dizer alguma coisa em ordem
              cronológica. Reordenar por qualquer coluna faria a coluna do delta exibir número
              errado — não é preferência de layout, é conta quebrada. O título em bold, que é
              o resto do pedido dele, vale aqui igual. */}
          <thead>
            <tr className="txt-secundario uppercase tracking-wide text-muted-foreground">
              <th className="py-2 text-left font-bold">Ano</th>
              <th className="py-2 text-left font-bold">Fecha em</th>
              <th className="py-2 text-right font-bold">Guardado no ano</th>
              <th className="py-2 text-right font-bold">Saldo acumulado</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {anos.map((a, k) => {
              const anterior = k > 0 ? anos[k - 1].saldo : saldoInicial;
              const delta = a.saldo - anterior;
              const aberto = anoAberto === a.ano;
              return (
                <Fragment key={a.ano}>
                  <tr className={cn(aberto && "bg-secondary/40")}>
                    <td className="nums py-2.5 font-semibold">{a.ano}</td>
                    <td className="py-2.5 text-muted-foreground">
                      {a.parcial ? `até ${mesLabel(estado, a.idx)}` : mesLabel(estado, a.idx)}
                    </td>
                    <td className={cn("nums py-2.5 text-right font-medium", delta >= 0 ? "text-pos" : "text-neg")}>
                      {fmtBRL(delta, true)}
                    </td>
                    <td className={cn("nums py-2.5 text-right font-semibold", a.saldo >= 0 ? "" : "text-neg")}>
                      {fmtBRL(a.saldo)}
                    </td>
                    <td className="py-2.5 text-right">
                      <button type="button" aria-expanded={aberto}
                        aria-label={aberto ? `recolher os meses de ${a.ano}` : `abrir os meses de ${a.ano}`}
                        onClick={() => setAnoAberto(aberto ? null : a.ano)}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                        <ChevronDown size={15} className={cn("transition-transform", aberto && "rotate-180")} aria-hidden />
                      </button>
                    </td>
                  </tr>
                  {aberto && (
                    <tr>
                      <td colSpan={5} className="pb-3">
                        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                          {a.meses.map((m, i) => (
                            <button key={m.idx} type="button" onClick={() => setMesSel(m.idx)}
                              aria-label={`selecionar ${m.label} de ${a.ano}`}
                              style={{ animationDelay: `${i * 20}ms`, animationFillMode: "backwards" }}
                              className={cn(
                                "flex animate-fade-in items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 txt-corpo transition-colors hover:bg-secondary",
                                m.idx === mesSel ? "bg-secondary font-medium" : "text-muted-foreground",
                              )}>
                              <span className="w-9 shrink-0 text-left">{m.label}</span>
                              <span className={cn("nums", m.sobra >= 0 ? "text-pos" : "text-neg")}>{fmtBRL(m.sobra, true)}</span>
                              <span className="nums text-muted-foreground">{fmtBRL(m.saldo)}</span>
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </Bloco>
    </div>
  );
}
