// A CURVA DO CAIXA, agora VIVIDA (FH-C): a estrela do Fluxo de Caixa, compartilhada
// com a Visão Geral. Morava dentro de FluxoCaixaPage; virou peça da casa quando o mês
// corrente ganhou dois trechos: SÓLIDO do dia 1 até hoje (o que de fato aconteceu,
// nas datas reais) e TRACEJADO de hoje ao fim (o que ainda falta), emendando no saldo
// esperado. Mês sem trecho vivido (`emenda: null`) desenha como sempre desenhou: uma
// linha só, sólida, o plano.
//
// A emenda não ganha ponto decorativo gigante, de propósito: um ponto discreto na
// linha e o marcador "hoje" que a tela já tinha. O fundo marcado é o ACIONÁVEL: no
// mês corrente, o mínimo do trecho restante; a memória do fundo que já passou fica
// na copy de quem hospeda o gráfico.

import { CurvaVivida, EventoVivido } from "@/lib/vivida";
import { fmtBRL, fmtBRLcent } from "@/lib/outliers";
import { ValoresGrafico } from "@/components/outliers/charts";
import { DefsGradienteArea, EIXO, GradeY, ticks } from "@/components/outliers/axis";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import {
  estiloFade, estiloTracado, useDesenhoDeEntrada,
} from "@/components/outliers/useDesenhoDeEntrada";

/**
 * Mesma régua nos dois lugares (marcador da curva e chip do cabeçalho):
 * abaixo de zero é vermelho, abaixo de R$ 1.000 é atenção, o resto respira.
 */
export function corDoVale(vale: number, texto = false): string {
  const sufixo = texto ? "-ink" : "";
  return vale < 0
    ? `hsl(var(--negative${sufixo}))`
    : vale < 1000 ? `hsl(var(--warning${sufixo}))` : `hsl(var(--positive${sufixo}))`;
}

/** O fundo ACIONÁVEL da curva: no trecho vivido é o restante, no plano é o global. */
export function fundoAcionavel(curva: CurvaVivida): { valor: number; dia: number; passou: boolean } {
  const vivo = curva.emenda !== null && curva.emenda < curva.nd;
  if (!vivo) return { valor: curva.vale, dia: curva.diaVale, passou: false };
  return {
    valor: curva.valeRestante,
    dia: curva.diaValeRestante,
    // "passou" de verdade: o restante é mais alto que o mínimo global que ficou atrás
    passou: curva.valeRestante - curva.vale > 0.005,
  };
}

export default function CurvaDoCaixa({ curva, idGradiente = "grad-curva-dia" }: {
  curva: CurvaVivida; idGradiente?: string;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const { pontos, nd, emenda, diaHoje } = curva;
  const anim = useDesenhoDeEntrada(pontos.join(","));
  const W = 980, H = 252, L = 58, R = 22, T = 28, B = 26;
  const lo = Math.min(0, ...pontos);
  const hi = Math.max(0, ...pontos) || 1;
  const px = (d: number) => L + (d * (W - L - R)) / Math.max(nd, 1);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);

  // o traço em dois pedaços: [0..fimSolido] cheio, [fimSolido..nd] tracejado.
  // Sem emenda, fimSolido = nd e a linha é uma só, como sempre foi.
  const fimSolido = emenda ?? nd;
  const seg = (de: number, ate: number) =>
    "M" + pontos.slice(de, ate + 1).map((v, i) => `${px(de + i).toFixed(1)},${py(v).toFixed(1)}`).join(" L");
  const linha = seg(0, fimSolido);
  const tracejada = fimSolido < nd ? seg(fimSolido, nd) : null;
  const linhaToda = seg(0, nd);
  const base = py(Math.max(lo, 0));
  const area = `${linhaToda} L${px(nd).toFixed(1)},${base.toFixed(1)} L${px(0).toFixed(1)},${base.toFixed(1)} Z`;

  const fundo = fundoAcionavel(curva);
  const corVale = corDoVale(fundo.valor);
  const xVale = px(fundo.dia), yVale = py(fundo.valor);
  const noFim = xVale > W - 230;
  const yRotulo = yVale > H - B - 36 ? yVale - 14 : yVale + 22;

  const porDia = new Map<number, EventoVivido[]>();
  for (const e of curva.eventos) {
    const lista = porDia.get(e.dia) ?? [];
    lista.push(e);
    porDia.set(e.dia, lista);
  }

  const larguraDia = (W - L - R) / Math.max(nd, 1);
  const marcas = Array.from(new Set([1, 5, 10, 15, 20, 25, nd])).filter(d => d >= 1 && d <= nd);
  const xHoje = diaHoje != null ? px(Math.min(diaHoje, nd)) : 0;

  /**
   * O rótulo diz de que lado da emenda o dia está, CURTO de propósito: a versão
   * "caixa no fim do dia (planejado)" truncava dentro do cartão da tooltip, e um
   * cartão recém-padronizado com reticências foi a primeira coisa que saltou no print.
   */
  const rotuloDoDia = (d: number) =>
    emenda === null ? "caixa no fim do dia" : d <= emenda ? "caixa ao fim do dia, vivido" : "caixa ao fim do dia, previsto";

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group"
      aria-label={`curva diária do caixa, ${fundo.passou ? "aperto daqui pra frente" : "fundo do mês"} de ${fmtBRL(fundo.valor)} no dia ${fundo.dia}`}>
      <DefsGradienteArea id={idGradiente} />
      <GradeY valores={ticks(lo, hi, 4)} py={py} W={W} L={L} R={R} />
      {lo < 0 && (
        <line x1={L} x2={W - R} y1={py(0)} y2={py(0)}
          stroke="hsl(var(--negative))" strokeWidth={1} strokeDasharray="4 4" opacity={0.55} />
      )}

      <path d={area} style={{ fill: `url(#${idGradiente})`, ...estiloFade(anim, 1) }} />
      <path d={linha} pathLength={1}
        style={{ fill: "none", stroke: "hsl(var(--primary))", strokeWidth: 2, strokeLinejoin: "round", ...estiloTracado(anim) }} />
      {tracejada && (
        <path d={tracejada}
          style={{ fill: "none", stroke: "hsl(var(--primary))", strokeWidth: 2, strokeLinejoin: "round",
            strokeDasharray: "6 5", ...estiloFade(anim, 0.9, 500) }} />
      )}

      {/* as decorações (emenda, fundo e hoje) entram num fade atrasado, depois do traço */}
      <g style={estiloFade(anim, 1, 380)}>
        {tracejada && (
          <circle cx={px(fimSolido)} cy={py(pontos[fimSolido])} r={4}
            style={{ fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2 }} />
        )}

        {(porDia.get(fundo.dia) ?? []).length > 0 && (
          <line x1={xVale} x2={xVale} y1={py(hi)} y2={py(Math.max(lo, 0))}
            stroke={corVale} strokeWidth={1} strokeDasharray="2 4" opacity={0.45} />
        )}
        <circle cx={xVale} cy={yVale} r={5}
          style={{ fill: corVale, stroke: "hsl(var(--card))", strokeWidth: 2 }} />
        {/* o número mora no CHIP do cabeçalho do bloco; aqui só a âncora do dia */}
        <text x={noFim ? xVale - 11 : xVale + 11} y={yRotulo} textAnchor={noFim ? "end" : "start"}
          style={{ fontSize: 11, fontWeight: 700, fill: corDoVale(fundo.valor, true), letterSpacing: "0.08em" }}>
          {fundo.passou ? `aperto daqui pra frente · dia ${fundo.dia}` : `fundo do mês · dia ${fundo.dia}`}
        </text>

        {diaHoje != null && (
          <g>
            <line x1={xHoje} x2={xHoje} y1={T - 6} y2={H - B}
              stroke="hsl(var(--muted-foreground))" strokeWidth={1} strokeDasharray="3 3" opacity={0.75} />
            <text x={xHoje} y={T - 12} textAnchor="middle" style={EIXO}>hoje</text>
          </g>
        )}
      </g>

      {marcas.map(d => (
        <text key={d} x={px(d)} y={H - 7} textAnchor="middle" style={EIXO}>{d}</text>
      ))}

      {indice != null && pontos[indice] != null && (
        <g>
          <line x1={px(indice)} x2={px(indice)} y1={T} y2={H - B}
            stroke="hsl(var(--foreground))" strokeWidth={1} opacity={0.22} />
          <circle cx={px(indice)} cy={py(pontos[indice])} r={4.5}
            style={{ fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2 }} />
        </g>
      )}

      {/* só as faixas: o <title> nativo saía branco POR CIMA da caixa da casa (print
          do dono, 02/08), e o padrão agora é um cartão só, o TooltipGrafico abaixo */}
      <FaixasHover
        indices={pontos.map((_, d) => d).slice(1)} cx={px} largura={larguraDia} y={T} altura={H - T - B}
        rotuloPonto={d => `dia ${d}, ${rotuloDoDia(d)}: ${fmtBRLcent(pontos[d])}`}
        aoMover={aoMover} aoSair={aoSair} />
    </svg>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? `dia ${indice}` : ""}
      itens={indice != null ? [
        { rotulo: rotuloDoDia(indice), valor: fmtBRL(pontos[indice]) },
        ...(porDia.get(indice) ?? []).map(e => ({
          // a tooltip do dia dos atrasados diz que são atrasados (parecer, item 2)
          rotulo: e.atrasado ? `${e.label} · atrasado, segue sem tick` : e.label,
          valor: fmtBRL(e.valor, true),
          cor: e.atrasado
            ? "hsl(var(--warning))"
            : e.valor >= 0 ? "hsl(var(--positive))" : "hsl(var(--negative))",
        })),
      ] : []} />
    <ValoresGrafico rotuloValor="Caixa ao fim do dia"
      itens={pontos.slice(1).map((valor, i) => ({
        rotulo: `Dia ${i + 1}, ${emenda === null ? "previsto" : i + 1 <= emenda ? "vivido" : "previsto"}`,
        valor: fmtBRLcent(valor),
      }))} />
    </>
  );
}
