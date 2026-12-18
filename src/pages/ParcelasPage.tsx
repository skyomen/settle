// Recorrentes & Parcelas: o quanto do mês já está comprometido antes de qualquer escolha.
//
// Pele RV-F4A, 1:1 com a referência: eyebrow "Acompanhar", linha de parcelamento com
// badge X/Y, barra de progresso NEUTRA (a cor do cartão fica só no quadradinho de
// identidade), "termina em mm/aa" e o restante à direita; comprometido dos 6 meses
// como % da RENDA sob as barras empilhadas nas cores de natureza (parcelado violeta,
// recorrente ciano). Família segue FORA das contas do plano: o motor já filtra.

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarCheck2, ChevronDown, Coins, CreditCard, Layers, PartyPopper, Receipt, Repeat2,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  anoMes, contasFixas, diaDaData, diaMes, fmtBRL, fmtCompact, inicioDoParcelamento, mesLabel,
  mesIndexDaData, mesLongo, parcelamentos, resumoMes,
} from "@/lib/outliers";
import { hojeISO } from "@/lib/avulsas";
import { faturaPrevista } from "@/lib/fechamento";
import { EstadoOutliers } from "@/types/outliers";
import { agruparFixas } from "@/lib/agrupar";
import { TelaHeader, Bloco, EstadoVazio, StatCard } from "@/components/outliers/primitives";
import { EIXO, GradeY } from "@/components/outliers/axis";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import {
  estiloBarra, estiloFade, larguraCrescente, useDesenhoDeEntrada,
} from "@/components/outliers/useDesenhoDeEntrada";
import { Button } from "@/components/ui/button";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { ParcelasCelular } from "@/components/parcelas/ParcelasCelular";

const COR_PARCELAS = "hsl(var(--nature-installment))";
const COR_FIXAS = "hsl(var(--nature-recurring))";
/** preenchimento neutro da barra de progresso X/Y: conquista não precisa de alarme */
const COR_PROGRESSO = "hsl(var(--foreground) / 0.38)";

/** "termina em 09/27": mês e ano curtos, no formato de vencimento de cartão */
function fimMmAa(estado: EstadoOutliers, mi: number): string {
  const { ano, mes } = anoMes(estado, mi);
  return `${String(mes).padStart(2, "0")}/${String(ano).slice(-2)}`;
}

interface MesComprometido { label: string; parcelas: number; fixas: number; renda: number }
interface SerieCartao { nome: string; cor: string; valores: number[] }

/** O gráfico-assinatura: fatura projetada de cada cartão, empilhada nas cores das marcas. */
function FaturasEmpilhadas({ meses, series }: { meses: string[]; series: SerieCartao[] }) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const W = 980, H = 258, L = 58, R = 16, T = 30, B = 26, GAP = 2;
  const totais = meses.map((_, i) => series.reduce((s, c) => s + (c.valores[i] ?? 0), 0));
  // gráficos vivos (item 2): a pilha do mês cresce da base, a linha do total entra depois
  const anim = useDesenhoDeEntrada(meses.join(",") + "|" + totais.join(","));
  const max = Math.max(...totais, 1);
  const slot = (W - L - R) / Math.max(meses.length, 1);
  const largura = Math.min(48, slot * 0.56);
  const py = (v: number) => T + ((max - v) * (H - T - B)) / max;
  const base = py(0);
  const cx = (i: number) => L + i * slot + slot / 2;
  const linhaTotal = "M" + totais.map((t, i) => `${cx(i).toFixed(1)},${py(t).toFixed(1)}`).join(" L");

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
      aria-label="projeção das faturas dos próximos meses, empilhada por cartão">
      <GradeY valores={[0, 1 / 3, 2 / 3, 1].map(f => max * f)} py={py} W={W} L={L} R={R} fmt={fmtCompact} />

      {meses.map((rotulo, i) => {
        const x = L + i * slot + (slot - largura) / 2;
        const apagada = indice != null && indice !== i;
        let acumulado = 0;
        return (
          <g key={rotulo + i} style={{ opacity: apagada ? 0.45 : 1 }}>
            {/* só a pilha escala: os rótulos ficam parados e entram em fade */}
            <g style={estiloBarra(anim, cx(i), base, i)}>
              {series.map(c => {
                const v = c.valores[i] ?? 0;
                if (v <= 0) return null;
                const yTopo = py(acumulado + v);
                const yBase = py(acumulado);
                const recuo = acumulado > 0 ? GAP : 0;
                acumulado += v;
                return (
                  <rect key={c.nome} x={x} y={yTopo} width={largura}
                    height={Math.max(yBase - yTopo - recuo, 1.5)} rx={3} style={{ fill: c.cor }} />
                );
              })}
            </g>
            {totais[i] > 0 && (
              <text x={x + largura / 2} y={py(totais[i]) - 10} textAnchor="middle"
                style={{
                  fontSize: 10.5, fontWeight: 600,
                  fill: i === 0 || indice === i ? "hsl(var(--foreground))" : "hsl(var(--muted-foreground))",
                  ...estiloFade(anim, 1, 320),
                }}>
                {fmtCompact(totais[i])}
              </text>
            )}
            <text x={x + largura / 2} y={H - 8} textAnchor="middle"
              style={{ ...EIXO, fill: i === 0 || indice === i ? "hsl(var(--foreground))" : EIXO.fill }}>
              {rotulo}
            </text>
          </g>
        );
      })}

      <g style={estiloFade(anim, 1, 430)}>
        <path d={linhaTotal}
          style={{ fill: "none", stroke: "hsl(var(--foreground))", strokeWidth: 1.4, strokeDasharray: "6 4", opacity: 0.5 }} />
        {totais.map((t, i) => (
          <circle key={i} cx={cx(i)} cy={py(t)} r={indice === i ? 4 : 2.4}
            style={{ fill: "hsl(var(--foreground))", opacity: 0.55 }} />
        ))}
      </g>
      <line x1={L} x2={W - R} y1={base} y2={base} stroke="hsl(var(--border))" strokeWidth={1} />

      <FaixasHover
        indices={meses.map((_, i) => i)} cx={cx} largura={slot} y={T} altura={H - T - B}
        aoMover={aoMover} aoSair={aoSair} />
    </svg>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? `faturas de ${meses[indice]}` : ""}
      itens={indice != null ? [
        ...series
          .filter(c => (c.valores[indice] ?? 0) > 0)
          .map(c => ({ rotulo: c.nome, valor: fmtBRL(c.valores[indice] ?? 0), cor: c.cor })),
        { rotulo: "total do mês", valor: fmtBRL(totais[indice]) },
      ] : []} />
    </>
  );
}

/** Barras empilhadas dos 6 meses + a linha de % da RENDA que já tem dono em cada um. */
function BarrasEmpilhadas({ dados }: { dados: MesComprometido[] }) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const anim = useDesenhoDeEntrada(dados.map(d => d.label + (d.parcelas + d.fixas)).join("|"));
  const W = 980, H = 254, L = 58, R = 16, T = 28, B = 44, GAP = 2;
  const max = Math.max(...dados.map(d => d.parcelas + d.fixas), 1);
  const slot = (W - L - R) / Math.max(dados.length, 1);
  const largura = Math.min(72, slot * 0.5);
  const py = (v: number) => T + ((max - v) * (H - T - B)) / max;
  const base = py(0);

  const cx = (i: number) => L + i * slot + slot / 2;

  /** mesma régua do StatCard: acima de 75% da renda é atenção, 100% ou mais é vermelho */
  const corDaFatia = (fatia: number) =>
    fatia >= 1 ? "hsl(var(--negative))" : fatia > 0.75 ? "hsl(var(--warning))" : EIXO.fill;

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
      aria-label="comprometido dos próximos meses, separado entre parcelas e contas fixas, com o percentual da renda">
      <GradeY valores={[0, 1 / 3, 2 / 3, 1].map(f => max * f)} py={py} W={W} L={L} R={R} />

      {dados.map((d, i) => {
        const x = L + i * slot + (slot - largura) / 2;
        const total = d.parcelas + d.fixas;
        const fatia = d.renda > 0 ? total / d.renda : 0;
        const yFixas = py(d.fixas);
        const alturaFixas = Math.max(base - yFixas, d.fixas > 0 ? 2 : 0);
        const recuo = d.fixas > 0 ? GAP : 0;
        const yParcelas = py(total);
        const alturaParcelas = Math.max(yFixas - yParcelas - recuo, d.parcelas > 0 ? 2 : 0);
        const apagada = indice != null && indice !== i;
        return (
          <g key={d.label} style={{ opacity: apagada ? 0.45 : 1 }}>
            <g style={estiloBarra(anim, cx(i), base, i)}>
              {d.fixas > 0 && (
                <rect x={x} y={yFixas} width={largura} height={alturaFixas} rx={4} style={{ fill: COR_FIXAS }} />
              )}
              {d.parcelas > 0 && (
                <rect x={x} y={yParcelas} width={largura} height={alturaParcelas} rx={4} style={{ fill: COR_PARCELAS }} />
              )}
            </g>
            <text x={x + largura / 2} y={yParcelas - 8} textAnchor="middle"
              style={{ fontSize: 11.5, fontWeight: 600, fill: "hsl(var(--foreground))", ...estiloFade(anim, 1, 320) }}>
              {fmtBRL(total)}
            </text>
            <text x={x + largura / 2} y={H - 24} textAnchor="middle" style={EIXO}>{d.label}</text>
            {d.renda > 0 && total > 0 && (
              <text x={x + largura / 2} y={H - 7} textAnchor="middle"
                style={{ fontSize: 11, fontWeight: 700, fill: corDaFatia(fatia), ...estiloFade(anim, 1, 360) }}>
                {`${Math.round(fatia * 100)}%`}
              </text>
            )}
          </g>
        );
      })}

      <FaixasHover
        indices={dados.map((_, i) => i)} cx={cx} largura={slot} y={T} altura={H - T - B}
        aoMover={aoMover} aoSair={aoSair} />
    </svg>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? dados[indice].label : ""}
      itens={indice != null ? [
        { rotulo: "parcelas", valor: fmtBRL(dados[indice].parcelas), cor: COR_PARCELAS },
        { rotulo: "contas fixas", valor: fmtBRL(dados[indice].fixas), cor: COR_FIXAS },
        { rotulo: "total comprometido", valor: fmtBRL(dados[indice].parcelas + dados[indice].fixas) },
        ...(dados[indice].renda > 0 ? [{
          rotulo: "da renda do mês",
          valor: `${Math.round(((dados[indice].parcelas + dados[indice].fixas) / dados[indice].renda) * 100)}%`,
        }] : []),
      ] : []} />
    </>
  );
}

export default function ParcelasPage() {
  const { estado, mesSel } = useOutliers();
  const [aberto, setAberto] = useState<string | null>(null);
  // o "gantt" da lista: as barras de progresso crescem na horizontal a cada mês
  const desenho = useDesenhoDeEntrada(mesSel);

  const parcelas = useMemo(() => parcelamentos(estado, mesSel), [estado, mesSel]);
  const fixas = useMemo(() => contasFixas(estado, mesSel), [estado, mesSel]);
  const r = useMemo(() => resumoMes(estado, mesSel), [estado, mesSel]);

  // SOMASE do Summary: a mesma descrição pode existir na aba de cada pessoa da planilha.
  // Na LISTA elas viram uma linha só com o valor somado; os totais seguem vindo do motor.
  const fixasAgrupadas = useMemo(() => agruparFixas(fixas, mesSel), [fixas, mesSel]);

  const totalParcelas = parcelas.reduce((s, p) => s + (p.linha.valores[mesSel] ?? 0), 0);
  const totalFixas = fixas.reduce((s, l) => s + (l.valores[mesSel] ?? 0), 0);
  const comprometido = totalParcelas + totalFixas;
  // comprometimento do PLANO sobre a renda: só parcelado + recorrente, sem família
  // (o motor já filtra Repasses Família e linhas com familiar nas duas listas)
  const fatia = r.ent > 0 ? comprometido / r.ent : 0;

  /** Tudo o que ainda falta pagar nos parcelamentos em aberto (deste mês em diante). */
  const restante = useMemo(() => parcelas.reduce((s, p) => {
    let t = 0;
    for (const [k, v] of Object.entries(p.linha.valores)) if (Number(k) >= mesSel) t += v;
    return s + t;
  }, 0), [parcelas, mesSel]);

  const seisMeses = useMemo<MesComprometido[]>(() => {
    const n = Math.max(1, Math.min(6, estado.config.totalMeses - mesSel));
    return Array.from({ length: n }, (_, k) => {
      const mi = mesSel + k;
      return {
        label: mesLabel(estado, mi, false),
        parcelas: parcelamentos(estado, mi).reduce((s, p) => s + (p.linha.valores[mi] ?? 0), 0),
        fixas: contasFixas(estado, mi).reduce((s, l) => s + (l.valores[mi] ?? 0), 0),
        renda: resumoMes(estado, mi).ent,
      };
    });
  }, [estado, mesSel]);

  /** Faturas projetadas por cartão nos próximos 12 meses, nas cores das marcas. */
  const projecao = useMemo(() => {
    const n = Math.max(1, Math.min(12, estado.config.totalMeses - mesSel));
    const indices = Array.from({ length: n }, (_, k) => mesSel + k);
    // A FATURA É A DO CHECKLIST (M1, 26/11): o `porCartao` sozinho deixava de fora as
    // compras já feitas, e a projeção daqui discordava da tela Cartões pelo valor delas
    const mapas = indices.map(mi => {
      const m = { ...resumoMes(estado, mi).porCartao };
      for (const c of estado.cartoes) m[c.nome] = faturaPrevista(estado, mi, c.nome);
      return m;
    });
    const conhecidos = estado.cartoes.map(c => c.nome);
    const extras = Array.from(new Set(mapas.flatMap(m => Object.keys(m)))).filter(k => !conhecidos.includes(k));
    const series: SerieCartao[] = [
      ...estado.cartoes.map(c => ({ nome: c.nome, cor: c.cor, valores: mapas.map(m => m[c.nome] ?? 0) })),
      ...extras.map(nome => ({
        nome, cor: "hsl(var(--muted-foreground))", valores: mapas.map(m => m[nome] ?? 0),
      })),
    ].filter(s => s.valores.some(v => v > 0));
    return {
      meses: indices.map(mi => mesLabel(estado, mi, false)),
      series,
      total: series.reduce((s, c) => s + c.valores.reduce((a, b) => a + b, 0), 0),
    };
  }, [estado, mesSel]);

  const proxima = parcelas[0];
  const ultima = parcelas[parcelas.length - 1];
  const celular = useIsMobile();
  const hojeMi = mesIndexDaData(estado, hojeISO());

  // NO CELULAR a tela vira a peça de components/parcelas, com os MESMOS números daqui
  // (parcelamentos, contas fixas agrupadas, faturaPrevista, resumoMes). O computador segue.
  if (celular) {
    return (
      <ParcelasCelular
        mesRotulo={mesLabel(estado, mesSel)}
        comprometido={{ rotulo: mesLabel(estado, mesSel, false), parcelas: totalParcelas, fixas: totalFixas, renda: r.ent }}
        proximos={seisMeses.slice(1).map(m => ({ rotulo: m.label, parcelas: m.parcelas, fixas: m.fixas, renda: m.renda }))}
        faturas={{
          meses: projecao.meses.map((_, k) => mesLabel(estado, mesSel + k)),
          series: projecao.series,
        }}
        parcelas={parcelas.map(p => {
          const restantesMeses = Array.from({ length: Math.max(p.fimIdx - mesSel + 1, 0) }, (_, j) => mesSel + j)
            .filter(i => (p.linha.valores[i] ?? 0) !== 0);
          return {
            id: p.linha.id,
            descricao: p.linha.descricao,
            onde: p.linha.onde,
            cor: estado.cartoes.find(c => c.nome === p.linha.onde)?.cor,
            atual: p.atual,
            total: p.total,
            tipico: p.tipico,
            fimRotulo: mesLabel(estado, p.fimIdx),
            comecaEm: p.feitos === 0 && restantesMeses.length > 0 && restantesMeses[0] > mesSel ? mesLabel(estado, restantesMeses[0]) : undefined,
            ultimo: p.fimIdx === mesSel,
            restante: restantesMeses.reduce((s, i) => s + (p.linha.valores[i] ?? 0), 0),
            meses: restantesMeses.map(i => ({ rotulo: mesLabel(estado, i, false), valor: p.linha.valores[i] ?? 0, atual: i === mesSel })),
          };
        })}
        restante={restante}
        restanteAte={ultima ? mesLabel(estado, ultima.fimIdx) : undefined}
        fixas={fixasAgrupadas.map(g => ({
          id: g.id,
          dia: g.dia ?? null,
          descricao: g.descricao,
          categoria: g.categoria,
          onde: g.onde,
          cor: estado.cartoes.find(c => c.nome === g.onde)?.cor,
          valor: g.valor,
        }))}
        totalFixas={totalFixas}
        mesCurto={mesLabel(estado, mesSel, false)}
        hoje={hojeMi === mesSel ? diaDaData(hojeISO()) : null}
        mesPassado={hojeMi !== null && mesSel < hojeMi}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow mb-1">Acompanhar</p>
        <TelaHeader
          titulo="Recorrentes & Parcelas"
          sub="quanto do futuro do plano já está comprometido antes de qualquer escolha"
          acao={
            <span className="chip hidden sm:inline-flex">
              <Layers size={13} className="text-primary" aria-hidden />
              <span className="text-muted-foreground">{mesLongo(estado, mesSel)}</span>
            </span>
          }
        />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <StatCard
          Icone={Receipt} corIcone={fatia > 0.75 ? "hsl(var(--warning))" : "hsl(var(--primary))"}
          rotulo={`Comprometido em ${mesLabel(estado, mesSel)}`}
          valor={<NumeroQueConta valor={comprometido} />}
          tone={fatia > 0.75 ? "warn" : undefined}
          sub={
            <>
              <span className="nums">{fmtBRL(totalParcelas)}</span> em parcelas ·{" "}
              <span className="nums">{fmtBRL(totalFixas)}</span> em fixas
              <span className="mt-0.5 block">
                {r.ent > 0
                  ? `${Math.round(fatia * 100)}% da renda do mês já tem dono`
                  : "sem renda registrada neste mês"}
              </span>
            </>
          }
        />
        <StatCard
          Icone={Coins} corIcone="hsl(var(--nature-installment))"
          rotulo="Total restante nas parcelas"
          valor={<NumeroQueConta valor={restante} />}
          sub={ultima
            ? <>tudo o que falta pagar até {mesLabel(estado, ultima.fimIdx)}</>
            : "nada a pagar em parcelas daqui pra frente"}
        />
        <StatCard
          Icone={Repeat2} corIcone="hsl(var(--primary))"
          rotulo="Parcelamentos ativos"
          valor={String(parcelas.length)}
          sub={proxima
            ? <>a próxima termina em {mesLabel(estado, proxima.fimIdx)} e libera <span className="nums">{fmtBRL(proxima.tipico)}</span>/mês</>
            : "nada dividido em aberto, respire fundo"}
        />
      </div>

      <Bloco Icone={CreditCard} corIcone="hsl(var(--primary))"
        titulo="Projeção de faturas dos próximos 12 meses"
        desc="quanto cada cartão leva por mês, empilhado nas cores das marcas; a linha tracejada é o total"
        acao={
          <span className="nums hidden txt-corpo text-muted-foreground md:block">
            {fmtBRL(projecao.total)} no período
          </span>
        }>
        {projecao.series.length > 0 ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {projecao.series.map(c => (
                <span key={c.nome} className="chip">
                  <i className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} aria-hidden />
                  <span className="text-muted-foreground">{c.nome}</span>
                  <span className="nums font-semibold">
                    {fmtCompact(c.valores.reduce((a, b) => a + b, 0))}
                  </span>
                </span>
              ))}
              <span className="chip text-muted-foreground">
                <i className="h-[2px] w-4 rounded-full bg-foreground/50" aria-hidden />
                total do mês
              </span>
            </div>
            <FaturasEmpilhadas meses={projecao.meses} series={projecao.series} />
          </>
        ) : (
          <EstadoVazio Icone={CreditCard}
            titulo="Nenhuma fatura projetada nos próximos 12 meses"
            dica={<>Lançamentos com <span className="font-medium">onde</span> igual ao nome de um cartão viram fatura aqui.</>} />
        )}
      </Bloco>

      <div className="grid gap-3 lg:grid-cols-[1.3fr_1fr]">
        <Bloco Icone={Repeat2} corIcone="hsl(var(--nature-installment))"
          titulo="Parcelamentos"
          desc="ordenados pelo que termina primeiro, abra para ver as parcelas que faltam">
          {parcelas.length > 0 ? (
            <ul className="max-h-[460px] divide-y divide-border overflow-y-auto pr-1">
              {parcelas.map((p, k) => {
                const cor = estado.cartoes.find(c => c.nome === p.linha.onde)?.cor ?? "hsl(var(--primary))";
                // barra de PROGRESSO em cor neutra: 92% pago é conquista, não alarme.
                // A cor da marca identifica só no quadradinho ao lado do nome.
                const pct = p.total > 0 ? p.atual / p.total : 0;
                // a história DERIVADA do parcelamento (item 8): início deduzido da
                // referência, aguentando mês pré-horizonte (jun/25 sai certo)
                const inicio = inicioDoParcelamento(p.linha);
                const historia = inicio != null
                  ? `parcela ${p.atual}/${p.total}, começou ~${mesLabel(estado, inicio)}, termina ${mesLabel(estado, p.fimIdx)}`
                  : p.totalDeclarado ? `${p.totalDeclarado} parcelas declaradas na descrição` : undefined;
                const ultimo = p.fimIdx === mesSel;
                const on = aberto === p.linha.id;
                const restantesMeses = Array.from({ length: Math.max(p.fimIdx - mesSel + 1, 0) }, (_, j) => mesSel + j)
                  .filter(i => (p.linha.valores[i] ?? 0) !== 0);
                const faltaPagar = restantesMeses.reduce((s, i) => s + (p.linha.valores[i] ?? 0), 0);
                return (
                  <li key={p.linha.id} className="animate-fade-in"
                    style={{ animationDelay: `${k * 30}ms`, animationFillMode: "backwards" }}>
                    <button type="button" onClick={() => setAberto(on ? null : p.linha.id)}
                      aria-expanded={on}
                      aria-label={`${on ? "recolher" : "abrir"} as parcelas de ${p.linha.descricao}`}
                      className="card-hover w-full rounded-xl px-1.5 py-3 text-left hover:bg-secondary/40">
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: cor }} aria-hidden />
                            <span className="truncate txt-corpo font-medium">{p.linha.descricao}</span>
                            {/* X/Y = a parcela do mês sobre o total; o title conta a
                                história derivada: começou ~mmm/aa, termina mmm/aa */}
                            <span className="nums shrink-0 rounded-full bg-primary/10 px-2 py-0.5 txt-micro font-semibold text-primary"
                              title={historia}>
                              {p.atual}/{p.total}
                            </span>
                            {ultimo && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 txt-micro font-semibold text-pos"
                                style={{ background: "hsl(var(--positive) / .14)" }}>
                                <PartyPopper size={11} aria-hidden /> último mês
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate txt-secundario text-muted-foreground">
                            {p.linha.onde} · <span className="nums">{fmtBRL(p.tipico)}</span>/mês
                            {" "}· termina em <span className="nums">{fimMmAa(estado, p.fimIdx)}</span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="eyebrow">restante</div>
                          <div className="nums txt-corpo font-semibold">{fmtBRL(faltaPagar)}</div>
                        </div>
                        <ChevronDown size={15} aria-hidden
                          className={cn("shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} />
                      </div>
                      <div className="relative mt-2 h-1.5 overflow-hidden rounded-full surface-2" role="presentation">
                        <div className="h-full rounded-full"
                          style={{ background: COR_PROGRESSO, ...larguraCrescente(desenho, `${(pct * 100).toFixed(1)}%`, k) }} />
                      </div>
                    </button>

                    {on && (
                      <div className="animate-fade-in pb-3 pl-6 pr-1.5 pt-1">
                        <div className="mb-2 txt-secundario text-muted-foreground">
                          faltam <span className="nums font-medium text-foreground">{restantesMeses.length}</span>{" "}
                          {restantesMeses.length === 1 ? "parcela" : "parcelas"} ·{" "}
                          <span className="nums font-medium text-foreground">{fmtBRL(faltaPagar)}</span> até {mesLabel(estado, p.fimIdx)}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {restantesMeses.map(i => (
                            <div key={i} className="min-w-[54px] flex-1 basis-[54px]">
                              <div className="nums txt-micro text-muted-foreground">
                                {fmtCompact(p.linha.valores[i] ?? 0)}
                              </div>
                              <div className="mt-1 h-1.5 rounded-full"
                                style={{ background: COR_PARCELAS, opacity: i === mesSel ? 1 : 0.35 }} />
                              <div className="nums mt-1 txt-micro text-muted-foreground">
                                {mesLabel(estado, i, false)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EstadoVazio Icone={Repeat2}
              titulo="Nenhum parcelamento em aberto"
              dica={<>Lançamentos com natureza <span className="font-medium">parcelado</span> (declarada ou
                sugerida pelo &ldquo;Nx&rdquo; da descrição) aparecem aqui com anel de progresso e data de término.
                Parcelas de familiares moram na tela Família.</>}
              acao={
                <Button asChild variant="outline" size="sm">
                  <Link to="/lancamentos">Ir para Lançamentos</Link>
                </Button>
              } />
          )}
        </Bloco>

        <Bloco Icone={CalendarCheck2} corIcone="hsl(var(--nature-recurring))"
          titulo="Contas fixas do mês" desc="natureza recorrente, sem os repasses de família: o esqueleto do orçamento">
          {fixasAgrupadas.length > 0 ? (
            <ul className="max-h-[460px] divide-y divide-border overflow-y-auto pr-1">
              {fixasAgrupadas.map((g, k) => (
                <li key={g.id} className="flex animate-fade-in items-center gap-3 py-2"
                  style={{ animationDelay: `${Math.min(k, 12) * 25}ms`, animationFillMode: "backwards" }}>
                  {/* dd/mm como no extrato (pedido do dono, 28/07): o dia da conta + o mês da tela */}
                  <span title={g.dia ? `dia ${g.dia}` : "sem dia definido"} className={cn(
                    "nums w-12 shrink-0 rounded-md py-1 text-center txt-secundario surface-2",
                    g.dia ? "text-foreground" : "text-muted-foreground",
                  )}>
                    {g.dia ? diaMes(g.dia, anoMes(estado, mesSel).mes) : "s/d"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate txt-corpo">{g.descricao}</div>
                    {/* O sufixo de dono ("· <dono>") saiu com a despersonalização
                        (spec 31/07, item 1): ele repetia na tela o nome do plano e não
                        contava nada que a categoria e o onde já não contassem. O valor
                        somado e a contagem de grupos são exatamente os mesmos. */}
                    <div className="truncate txt-secundario text-muted-foreground">
                      {g.categoria} · {g.onde}
                    </div>
                  </div>
                  <span className="nums shrink-0 txt-corpo font-semibold text-neg">
                    {fmtBRL(g.valor)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EstadoVazio Icone={CalendarCheck2}
              titulo="Nenhuma conta fixa neste mês"
              dica="Aluguel, assinaturas e afins entram aqui quando a linha tem natureza recorrente." />
          )}
          {fixasAgrupadas.length > 0 && (
            <p className="mt-3 border-t border-border pt-2.5 txt-secundario text-muted-foreground">
              {fixasAgrupadas.length} contas somam <span className="nums font-medium text-foreground">{fmtBRL(totalFixas)}</span> no mês.
            </p>
          )}
        </Bloco>
      </div>

      <Bloco Icone={Layers} corIcone="hsl(var(--nature-installment))"
        titulo="Comprometido nos próximos 6 meses"
        desc="o piso do orçamento contra a renda: parcelas que acabam somadas às contas que não acabam, e o % da renda que já tem dono"
        acao={
          <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 txt-corpo text-muted-foreground sm:flex">
            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-sm" style={{ background: COR_PARCELAS }} aria-hidden />
              parcelas
            </span>
            <span className="flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-sm" style={{ background: COR_FIXAS }} aria-hidden />
              contas fixas
            </span>
          </div>
        }>
        {seisMeses.some(m => m.parcelas + m.fixas > 0) ? (
          <BarrasEmpilhadas dados={seisMeses} />
        ) : (
          <EstadoVazio Icone={Layers}
            titulo="Nada comprometido nos próximos 6 meses"
            dica="Quando parcelas e contas fixas entrarem no plano, o piso do orçamento aparece aqui mês a mês." />
        )}
      </Bloco>
    </div>
  );
}
