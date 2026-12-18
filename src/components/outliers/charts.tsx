// Gráficos SVG do Settle: leves, sem dependências, tokens do design system.
// Cores via style (CSS var não funciona em atributo SVG).
//
// RF-C (item 2 do spec 29/07): todos ganharam a ENTRADA VIVA regida por
// useDesenhoDeEntrada: curva se desenha (stroke-dashoffset), área e marcadores
// entram em fade atrasado, barra cresce da base com stagger e a rosca varre.
// Tooltips e eixos ficam intactos; prefers-reduced-motion desliga tudo.

import { ReactNode, useRef, useState } from "react";
import { ChartPie } from "lucide-react";
import { fmtBRL, fmtBRLcent } from "@/lib/outliers";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { EstadoVazio } from "@/components/outliers/primitives";
import { EIXO, GradeY, ticks } from "@/components/outliers/axis";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import {
  estiloBarra, estiloFade, estiloTracado, estiloVarredura, larguraCrescente,
  useDesenhoDeEntrada,
} from "@/components/outliers/useDesenhoDeEntrada";
import { DefsLava } from "@/components/outliers/lavaSvg";
import { brilho, OPACIDADE_LAVA, useIdLava } from "@/components/outliers/lavaSvgBase";
import { BarraLava } from "@/components/outliers/BarraLava";

/** O gráfico continua resumido; os mesmos dados ficam legíveis sem hover ou zoom. */
export function ValoresGrafico({ itens, rotuloValor }: {
  itens: { rotulo: string; valor: string }[]; rotuloValor: string;
}) {
  if (itens.length === 0) return null;
  return (
    <details className="mt-3 txt-corpo">
      <summary className="cursor-pointer rounded-md py-2 font-medium text-muted-foreground hover:text-foreground">Ver valores</summary>
      <div className="max-h-64 overflow-auto rounded-lg border border-border">
        <table className="w-full txt-corpo">
          <caption className="sr-only">Valores do gráfico: {rotuloValor}</caption>
          <thead className="sticky top-0 bg-card text-left text-muted-foreground">
            <tr><th scope="col" className="px-3 py-2">Ponto</th><th scope="col" className="px-3 py-2 text-right">{rotuloValor}</th></tr>
          </thead>
          <tbody>{itens.map((it, i) => <tr key={i} className="border-t border-border">
            <th scope="row" className="px-3 py-2 text-left font-normal">{it.rotulo}</th>
            <td className="nums px-3 py-2 text-right">{it.valor}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * Linha + área. `marker` destaca um índice; `labelX` rotula o eixo.
 * `rotuloValor` liga a tooltip viva: sem ele o gráfico fica mudo de propósito.
 * O Modo Reunião era o exemplo de gráfico mudo até 31/07, quando o dono pediu o
 * contrário ("no gráfico de apresentação, preciso que eles tenham a mesma
 * funcionalidade dos gráficos na ferramenta"): hoje ele passa o rótulo e lê os
 * montantes com o mouse, sem perder nada do desenho de entrada.
 */
export function AreaLine({ valores, marker, labelX, altura = 260, cor = "hsl(var(--primary))", rotuloValor, formatar = fmtBRL }: {
  valores: number[]; marker?: number; labelX?: (i: number) => string; altura?: number; cor?: string;
  rotuloValor?: string;
  /** o mesmo `formatar` do HBars, e pela mesma razão: a Família mostra centavos */
  formatar?: (v: number) => string;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const anim = useDesenhoDeEntrada(valores.join(","));
  const W = 980, H = altura, L = 58, R = 18, T = 12, B = 22;
  const lo = Math.min(0, ...valores), hi = Math.max(0, ...valores) || 1;
  const px = (i: number) => L + (i * (W - L - R)) / Math.max(valores.length - 1, 1);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  const linha = "M" + valores.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" L");
  const area = `${linha} L${px(valores.length - 1).toFixed(1)},${py(Math.max(lo, 0)).toFixed(1)} L${px(0).toFixed(1)},${py(Math.max(lo, 0)).toFixed(1)} Z`;
  const passo = Math.max(1, Math.ceil(valores.length / 9));
  const rotulo = (i: number) => (labelX ? labelX(i) : `ponto ${i + 1}`);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" role={rotuloValor ? "group" : "img"} aria-label="gráfico de linha">
        <GradeY valores={ticks(lo, hi)} py={py} W={W} L={L} R={R} />
        {lo < 0 && <line x1={L} x2={W - R} y1={py(0)} y2={py(0)} stroke="hsl(var(--muted-foreground))" strokeWidth={1.2} opacity={0.6} />}
        <path d={area} style={{ fill: cor, ...estiloFade(anim, 0.09) }} />
        <path d={linha} pathLength={1}
          style={{ fill: "none", stroke: cor, strokeWidth: 2, strokeLinejoin: "round", ...estiloTracado(anim) }} />
        {marker != null && valores[marker] != null && (
          <circle cx={px(marker)} cy={py(valores[marker])} r={4.5}
            style={{ fill: cor, stroke: "hsl(var(--card))", strokeWidth: 2, ...estiloFade(anim, 1) }} />
        )}
        {labelX && valores.map((_, i) =>
          // A última data permanece; a marca anterior cede espaço quando não há
          // um intervalo completo entre elas. Dados, posições e hover não mudam.
          (i % passo === 0 && (i === 0 || valores.length - 1 - i >= passo)) || i === valores.length - 1 ? (
            <text key={i} x={px(i)} y={H - 6}
              textAnchor={i === 0 ? "start" : i === valores.length - 1 ? "end" : "middle"}
              style={EIXO}>{labelX(i)}</text>
          ) : null)}
        {rotuloValor && indice != null && valores[indice] != null && (
          <g>
            <line x1={px(indice)} x2={px(indice)} y1={T} y2={H - B}
              stroke="hsl(var(--foreground))" strokeWidth={1} opacity={0.22} />
            <circle cx={px(indice)} cy={py(valores[indice])} r={5}
              style={{ fill: cor, stroke: "hsl(var(--card))", strokeWidth: 2 }} />
          </g>
        )}
        {rotuloValor && (
          <FaixasHover
            indices={valores.map((_, i) => i)} cx={px}
            largura={(W - L - R) / Math.max(valores.length - 1, 1)} y={T} altura={H - T - B}
            rotuloPonto={i => `${rotulo(i)}, ${rotuloValor}: ${formatar(valores[i])}`}
            aoMover={aoMover} aoSair={aoSair} />
        )}
      </svg>
      {rotuloValor && (
        <TooltipGrafico
          ponto={ponto}
          titulo={indice != null ? rotulo(indice) : ""}
          itens={indice != null ? [{ rotulo: rotuloValor, valor: formatar(valores[indice]) }] : []} />
      )}
      <ValoresGrafico rotuloValor={rotuloValor ?? "Valor"} itens={valores.map((v, i) => ({ rotulo: rotulo(i), valor: formatar(v) }))} />
    </>
  );
}

/** Barras verticais (dinheiro que entra em mint, que sai em coral; `cor` fixa opcional). */
export function VBars({ dados, altura = 210, rotuloValor }: {
  dados: { label: string; valor: number; cor?: string }[]; altura?: number;
  /**
   * Liga a tooltip viva, exatamente como no `AreaLine`. O Modo Reunião pediu isto com
   * todas as letras ("os gráficos estão estáticos, preciso passar o mouse e enxergar
   * os montantes"): a animação de entrada continua igual, o que entra é a leitura.
   * Sem o rótulo, o gráfico segue só com o `title` nativo, que é o certo para palco.
   */
  rotuloValor?: string;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const anim = useDesenhoDeEntrada(dados.map(d => d.label + d.valor).join("|"));
  const idLava = useIdLava();
  const W = 980, H = altura, L = 58, R = 12, T = 12, B = 22;
  const vs = dados.map(d => d.valor);
  const lo = Math.min(0, ...vs), hi = Math.max(0, ...vs) || 1;
  const slot = (W - L - R) / Math.max(dados.length, 1);
  const bw = Math.min(26, slot * 0.55);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" role={rotuloValor ? "group" : "img"} aria-label="gráfico de barras">
      <DefsLava id={idLava} />
      <GradeY valores={ticks(lo, hi, 3)} py={py} W={W} L={L} R={R} />
      {dados.map((d, i) => {
        const x = L + i * slot + (slot - bw) / 2;
        const y0 = py(Math.max(d.valor, 0)), y1 = py(Math.min(d.valor, 0));
        const cor = d.cor ?? (d.valor >= 0 ? "hsl(var(--positive))" : "hsl(var(--negative))");
        return (
          <g key={i}>
            {/* com a tooltip viva ligada o <title> nativo sai: os dois cartões juntos
                era exatamente o que o dono apontou no print de 02/08 */}
            <rect x={x} y={y0} width={bw} height={Math.max(y1 - y0, 1.5)} rx={4}
              style={{ fill: cor, fillOpacity: OPACIDADE_LAVA, ...estiloBarra(anim, x + bw / 2, py(0), i) }}>
              {!rotuloValor && <title>{`${d.label}: ${fmtBRL(d.valor)}`}</title>}
            </rect>
            {/* o brilho que flutua por dentro da barra: a lava */}
            <rect x={x} y={y0} width={bw} height={Math.max(y1 - y0, 1.5)} rx={4} aria-hidden
              style={{ fill: brilho(idLava), pointerEvents: "none", ...estiloBarra(anim, x + bw / 2, py(0), i) }} />
            {(dados.length <= 14 || i % 2 === 0) && (
              <text x={x + bw / 2} y={H - 6} textAnchor="middle" style={EIXO}>{d.label}</text>
            )}
          </g>
        );
      })}
      {/* faixa inteira do slot, não só a barra: mirar uma barra fina de 26px com o
          mouse é trabalho, e o dono quer LER o montante, não caçar o alvo */}
      {rotuloValor && (
        <FaixasHover
          indices={dados.map((_, i) => i)}
          cx={i => L + i * slot + slot / 2} largura={slot} y={T} altura={H - T - B}
          rotuloPonto={i => `${dados[i].label}, ${rotuloValor}: ${fmtBRLcent(dados[i].valor)}`}
          aoMover={aoMover} aoSair={aoSair} />
      )}
    </svg>
    {rotuloValor && (
      <TooltipGrafico
        ponto={ponto}
        titulo={indice != null ? dados[indice].label : ""}
        itens={indice != null ? [{ rotulo: rotuloValor, valor: fmtBRL(dados[indice].valor) }] : []} />
    )}
    <ValoresGrafico rotuloValor={rotuloValor ?? "Valor"} itens={dados.map(d => ({ rotulo: d.label, valor: fmtBRLcent(d.valor) }))} />
    </>
  );
}

/**
 * Barras horizontais com rótulo, sub e cor, para categorias/cartões.
 *
 * `formatar` existe desde 14/08, quando a Família passou a mostrar centavos em toda a
 * página. O default continua sendo o real inteiro, que é o certo para a maioria das telas
 * (o número ali é ordem de grandeza); quem precisa da vírgula manda o formatador, em vez de
 * o app inteiro mudar de casa decimal por causa de uma tela.
 */
export function HBars({ itens, vazio = "Nada neste mês.", formatar = fmtBRL }: {
  itens: { label: string; valor: number; cor?: string; sub?: ReactNode;
    aoClicar?: () => void; rotuloAcao?: string; idAcao?: string }[];
  /** frase para a lista vazia, no tom da tela que chama */
  vazio?: string;
  formatar?: (v: number) => string;
}) {
  const vmax = Math.max(...itens.map(i => i.valor), 1);
  // as barras horizontais crescem da esquerda com stagger: o "gantt" das listas
  const anim = useDesenhoDeEntrada(itens.map(i => i.label + i.valor).join("|"));
  return (
    <div className="space-y-3">
      {itens.map((i, k) => {
        const conteudo = <>
          <span className="flex min-w-0 items-center gap-2 font-medium">
            <i className="ponto-de-cor inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: i.cor ?? "hsl(var(--primary))", "--lava-cor": i.cor ?? "hsl(var(--primary))" } as import("react").CSSProperties} aria-hidden />
            <span className="min-w-0 break-words">{i.label}</span>
            {i.sub && <span className="font-normal text-muted-foreground">· {i.sub}</span>}
          </span>
          <span className="nums shrink-0 font-semibold">{formatar(i.valor)}</span>
        </>;
        return (
        <div key={k}>
          {i.aoClicar
            ? <button type="button" id={i.idAcao} onClick={i.aoClicar}
              aria-label={i.rotuloAcao ?? `Ver detalhes de ${i.label}`}
              className="mb-1.5 flex min-h-11 w-full items-center justify-between gap-3 rounded-md text-left txt-corpo transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {conteudo}
            </button>
            : <div className="mb-1.5 flex items-center justify-between gap-3 txt-corpo">{conteudo}</div>}
          <BarraLava altura="h-2" semLimite valor={i.valor} limite={vmax}
            tom={i.cor ? "cor" : "marca"} cor={i.cor}
            style={larguraCrescente(anim, `${(Math.max(i.valor, 0) / vmax) * 100}%`, k)} />
        </div>
      ); })}
      {itens.length === 0 && <p className="py-2 txt-corpo text-muted-foreground">{vazio}</p>}
    </div>
  );
}

// ---------- rosca (donut) ----------

export const RAIO_DONUT = 70;
export const ESPESSURA_DONUT = 26;
/** Vão entre fatias, em unidades de perímetro: sem ele duas cores vizinhas viram uma só. */
const VAO_DONUT = 7;

export interface FatiaDonut {
  label: string;
  valor: number;
  cor: string;
}

/**
 * Cada fatia é um arco do MESMO círculo, desenhado por `stroke-dasharray`: o traço
 * tem o comprimento da fatia menos o vão, e o `dashoffset` empurra o começo para onde
 * a fatia anterior parou. Sai mais barato (e mais preciso nas pontas) que montar um
 * path com arcos, e o vão nasce de graça encurtando o traço.
 */
export function arcosDonut(valores: number[]): { comprimento: number; recuo: number; fracao: number }[] {
  const total = valores.reduce((s, v) => s + Math.max(v, 0), 0);
  const c = 2 * Math.PI * RAIO_DONUT;
  let acumulado = 0;
  return valores.map(v => {
    const fracao = total > 0 ? Math.max(v, 0) / total : 0;
    const bruto = fracao * c;
    const comprimento = Math.max(bruto - VAO_DONUT, fracao > 0 ? 1 : 0);
    const recuo = -acumulado;
    acumulado += bruto;
    return { comprimento, recuo, fracao };
  });
}

/**
 * Rosca com legenda. `rotuloTooltip` nomeia a grandeza na caixa flutuante; o centro
 * carrega o total, que é o número que o olho procura primeiro.
 */
export function Donut({ fatias, total, rotuloCentro, rotuloTooltip, vazio, contar, anelEstavel }: {
  fatias: FatiaDonut[];
  total: number;
  /** o total do centro conta até o valor (celular); o computador segue com o número parado */
  contar?: boolean;
  /**
   * o anel numa ordem que não muda de um mês para outro (pelo nome), para a troca de mês
   * deslizar as fronteiras em vez de cruzar fatias (celular); a legenda segue a ordem dada
   */
  anelEstavel?: boolean;
  rotuloCentro: string;
  rotuloTooltip: string;
  /** frase quando não há o que mostrar */
  vazio: string;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const [focoLegenda, setFocoLegenda] = useState(0);
  const botoesLegenda = useRef<(HTMLButtonElement | null)[]>([]);
  // o arco de cada fatia: a mesma conta para a máscara da lava e para o alvo do ponteiro.
  // A conta corre na ordem do anel e volta indexada pela ordem da legenda.
  const noAnel = fatias.map((_, i) => i);
  if (anelEstavel) noAnel.sort((a, b) => fatias[a].label.localeCompare(fatias[b].label, "pt-BR"));
  const arcosNoAnel = arcosDonut(noAnel.map(i => fatias[i].valor));
  const arcos = fatias.map((_, i) => arcosNoAnel[noAnel.indexOf(i)]);
  // vírgula decimal, como todo número da tela: "2,5%", nunca "2.5%"
  const pct = (i: number) => (arcos[i].fracao * 100).toFixed(arcos[i].fracao < 0.1 ? 1 : 0).replace(".", ",");

  if (total <= 0) {
    return <EstadoVazio Icone={ChartPie} titulo={vazio}
      dica="A rosca pinta na hora em que o primeiro consumo do ciclo acontecer." />;
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
      {/* A ROSCA DE LAVA (12/12, "exatamente o mesmo aspecto da barra"): a tinta mora
          numa camada HTML atrás do SVG, uma fatia por div, cada uma recortada em anel e
          em fatia por máscara e pintada pela MESMA lava da BarraLava (bolhas da cor do
          budget que derivam, vidro por cima). O SVG continua sendo a geometria, o alvo
          do ponteiro e o texto do centro; os traços dele ficam transparentes. */}
      <div className="lava-rosca relative w-[190px] shrink-0">
        <div aria-hidden className="absolute inset-0">
          {/* na ordem do anel: com ela estável, nenhuma fatia muda de lugar no DOM e a troca
              de mês desliza (mover o nó apagaria a transição dele) */}
          {noAnel.map((i, posicao) => {
            const f = fatias[i];
            const c = 2 * Math.PI * RAIO_DONUT;
            const inicio = (-arcos[i].recuo / c) * 360;
            const fim = inicio + (arcos[i].comprimento / c) * 360;
            return (
              <div key={f.label} className="lava-fatia"
                style={{
                  "--lava-cor": f.cor, "--fatia-de": `${inicio.toFixed(2)}deg`, "--fatia-ate": `${fim.toFixed(2)}deg`,
                  "--atraso": `${Math.min(posicao * 110, 660)}ms`,
                  opacity: indice != null && indice !== i ? 0.4 : 1,
                } as React.CSSProperties} />
            );
          })}
        </div>
      <svg viewBox="0 0 200 200" className="relative block h-auto w-full" role="img"
        aria-label={`rosca do ${rotuloTooltip} por budget`}>
        <g transform="rotate(-90 100 100)">
          {fatias.map((f, i) => (
            <circle
              key={f.label}
              cx={100} cy={100} r={RAIO_DONUT}
              strokeDashoffset={arcos[i].recuo.toFixed(2)}
              style={{
                fill: "none", stroke: f.cor, strokeOpacity: 0, strokeWidth: ESPESSURA_DONUT, cursor: "crosshair",
                strokeDasharray: `${arcos[i].comprimento.toFixed(2)} ${(2 * Math.PI * RAIO_DONUT).toFixed(2)}`,
              }}
              onMouseMove={aoMover(i)}
              onMouseLeave={aoSair}
            />
          ))}
        </g>
        <text x={100} y={96} textAnchor="middle"
          style={{ fontSize: 21, fontWeight: 700, fill: "hsl(var(--foreground))" }}>
          {/* no celular o total conta junto com as fatias que deslizam na troca de mês */}
          {contar ? <NumeroQueConta svg valor={total} formatar={fmtBRL} /> : fmtBRL(total)}
        </text>
        <text x={100} y={114} textAnchor="middle" style={EIXO}>{rotuloCentro}</text>
      </svg>
      </div>

      {/* legenda com teto de largura: em telas largas o valor fica perto do nome,
          não num eixo perdido no meio do card */}
      <ul className="w-full min-w-[190px] max-w-[340px] grow basis-48 space-y-2">
        {fatias.map((f, i) => (
          <li key={f.label} style={{ opacity: indice != null && indice !== i ? 0.5 : 1 }}>
            <button type="button"
              ref={el => { botoesLegenda.current[i] = el; }}
              tabIndex={i === Math.min(focoLegenda, fatias.length - 1) ? 0 : -1}
              aria-label={`${f.label}, ${rotuloTooltip}: ${fmtBRLcent(f.valor)}, ${pct(i)}%`}
              className="flex min-h-11 w-full items-center gap-2 rounded-md text-left txt-corpo sm:min-h-0"
              onFocus={e => {
                setFocoLegenda(i);
                const r = e.currentTarget.getBoundingClientRect();
                aoMover(i)({ clientX: r.left + r.width / 2, clientY: r.top });
              }}
              onBlur={aoSair}
              onMouseMove={aoMover(i)} onMouseLeave={aoSair}
              onClick={e => {
                const r = e.currentTarget.getBoundingClientRect();
                aoMover(i)({ clientX: r.left + r.width / 2, clientY: r.top });
              }}
              onKeyDown={e => {
                if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); aoSair(); return; }
                const destino = e.key === "Home" ? 0 : e.key === "End" ? fatias.length - 1
                  : e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(fatias.length - 1, i + 1)
                    : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, i - 1) : null;
                if (destino === null) return;
                e.preventDefault();
                botoesLegenda.current[destino]?.focus();
              }}>
            <i className="ponto-de-cor h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: f.cor, "--lava-cor": f.cor } as import("react").CSSProperties} aria-hidden />
            <span className="min-w-0 flex-1 break-words">{f.label}</span>
            <span className="nums shrink-0 font-semibold">{fmtBRL(f.valor)}</span>
            <span className="nums w-11 shrink-0 text-right text-muted-foreground">{pct(i)}%</span>
            </button>
          </li>
        ))}
      </ul>

      <TooltipGrafico
        ponto={ponto}
        titulo={indice != null ? fatias[indice].label : ""}
        itens={indice != null ? [
          { rotulo: rotuloTooltip, valor: fmtBRLcent(fatias[indice].valor), cor: fatias[indice].cor },
          { rotulo: "fatia do mês", valor: `${pct(indice)}%` },
        ] : []} />
    </div>
  );
}

/** Anel de progresso (parcelas x/y). */
export function Ring({ pct, cor = "hsl(var(--primary))", tamanho = 40 }: {
  pct: number; cor?: string; tamanho?: number;
}) {
  const r = 15, c = 2 * Math.PI * r;
  const cl = Math.max(0, Math.min(pct, 1));
  const idLava = useIdLava();
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 40 40" className="-rotate-90" aria-hidden>
      <DefsLava id={idLava} giro segundos={7} />
      <circle cx={20} cy={20} r={r} style={{ fill: "none", stroke: "hsl(var(--secondary))", strokeWidth: 5 }} />
      <circle cx={20} cy={20} r={r} strokeDasharray={`${(c * cl).toFixed(1)} ${c.toFixed(1)}`}
        style={{ fill: "none", stroke: cor, strokeOpacity: OPACIDADE_LAVA, strokeWidth: 5, strokeLinecap: "round" }} />
      <circle cx={20} cy={20} r={r} strokeDasharray={`${(c * cl).toFixed(1)} ${c.toFixed(1)}`}
        style={{ fill: "none", stroke: brilho(idLava), strokeWidth: 5, strokeLinecap: "round" }} />
    </svg>
  );
}
