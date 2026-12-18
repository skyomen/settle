// A ROTA DO ANO (Fase 1b, 13/12): o "mês a mês" da folha do Ano a ano. Os quadradinhos
// de antes eram "o único que ficou feinho"; o pedido seguinte foi a vibe de viagem
// espacial, e o último a afinou: "não precisa ficar explícito, mas algo beeem sutil",
// com o texto conversando com o desenho.
//
// A leitura: a trilha desce mês a mês em zigue-zague, e a abertura de cada vértice é a
// sobra do mês (quanto mais sobrou, mais longe do meio; o lado alterna). O desenho não é
// régua (pedido de 13/12: "não precisa ser 100% alinhado... sem um padrãozinho específico
// pra ir fluindo"): o meio ondula devagar e cada vértice ganha uma folga estável por ano,
// o mesmo ano sempre com a mesma trilha. Antes o desvio era o saldo, e num ano em que o saldo só sobe a trilha virava
// uma diagonal (2027, 13/12: "agora ficou meio que na diagonal"); a sobra varia de mês
// a mês e o zigue-zague fica de pé em qualquer ano. Até o mês
// escolhido a trilha é o caminho feito, acesa; depois dele, o previsto, tracejado e
// apagado. Cada mês é um orbe de luz do tamanho da sobra (sobra negativa é um anel
// vazio), e o mês escolhido é um ponto vivo que pulsa.
//
// A CENA DE ENTRADA (pedido de 13/12: "o zig zag do mes a mes surgindo bem bonitão,
// crescendo de forma beeem gradativa e bem perceptível, e acendendo o saldo e a sobra
// conforme ele for ascendendo, como um filme"): um cometa percorre a trilha em
// velocidade constante e a trilha nasce atrás dele. Os meses começam apagados e cada um
// acende quando o cometa chega no seu orbe; saldo e sobra sobem até o valor nessa hora.
// O tempo de cada mês sai do comprimento da curva até ele, não da altura, para o
// acender bater com o cometa mesmo nos trechos em que a trilha deita.
// Quem pede menos movimento recebe tudo aceso e parado.
//
// Só desenha; saldo e sobra chegam prontos do motor pela tela do Fluxo.

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Valor } from "@/components/inicio/Privacidade";
import { prefereMenosMovimento } from "@/components/outliers/useDesenhoDeEntrada";
import { fmtBRL } from "@/lib/outliers";
import { cn } from "@/lib/utils";

export interface MesDaRota { idx: number; label: string; sobra: number; saldo: number }

const LINHA = 58;      // altura de cada mês
const TOPO = 34;       // a faixa da escala, no alto
const PISTA = 140;     // largura da pista da trilha
const X0 = 20, X1 = PISTA - 20;
/** a cena: espera a folha subir, depois ~260ms por mês (doze meses, pouco mais de 3s) */
const INICIO = 420;
const POR_MES = 260;

type Ponto = { x: number; y: number };

/** o céu estável: o mesmo ano, os mesmos pontinhos */
function ceu(semente: number, n: number, altura: number) {
  let s = semente * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  return Array.from({ length: n }, (_, i) => ({
    x: rnd() * 100, y: rnd() * altura, r: rnd() * 0.6 + 0.5,
    atraso: (rnd() * 6).toFixed(2), dur: (4 + rnd() * 5).toFixed(2), i,
  }));
}

/** um sorteio estável: a mesma semente, a mesma sequência (o mesmo ano, a mesma trilha) */
function semente(n: number) {
  let s = (n * 7919) % 233280;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

/** os trechos da curva suave que passa por todos os pontos (Catmull-Rom em Bézier) */
function trechos(p: Ponto[]) {
  return p.slice(0, -1).map((b, i) => {
    const a = p[i - 1] ?? b, c = p[i + 1], e = p[i + 2] ?? c;
    return [b, { x: b.x + (c.x - a.x) / 6, y: b.y + (c.y - a.y) / 6 }, { x: c.x - (e.x - b.x) / 6, y: c.y - (e.y - b.y) / 6 }, c] as const;
  });
}

function trilha(p: Ponto[]) {
  if (p.length < 2) return "";
  const f = (q: Ponto) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
  return `M${f(p[0])}` + trechos(p).map(([, c1, c2, c]) => ` C${f(c1)} ${f(c2)} ${f(c)}`).join("");
}

/** quanto da curva já foi percorrido em cada ponto, de 0 a 1 */
function percorrido(p: Ponto[]) {
  if (p.length < 2) return p.map(() => 0);
  const acum = [0];
  for (const [b, c1, c2, c] of trechos(p)) {
    let comp = 0, ant = b;
    for (let s = 1; s <= 24; s++) {
      const t = s / 24, u = 1 - t;
      const q = {
        x: u * u * u * b.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * c.x,
        y: u * u * u * b.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * c.y,
      };
      comp += Math.hypot(q.x - ant.x, q.y - ant.y);
      ant = q;
    }
    acum.push(acum[acum.length - 1] + comp);
  }
  const total = acum[acum.length - 1] || 1;
  return acum.map(v => v / total);
}

/** o número que sobe de `de` até `valor` quando o cometa chega; o último quadro é o fmtBRL exato */
function NumeroQueAcende({ valor, de, quando, sinal = false, parado }: {
  valor: number; de: number; quando: number; sinal?: boolean; parado: boolean;
}) {
  const formatar = (v: number) => fmtBRL(v, sinal);
  const [texto, setTexto] = useState(() => formatar(parado ? valor : de));
  const formatarRef = useRef(formatar);
  formatarRef.current = formatar;
  useEffect(() => {
    if (parado || typeof requestAnimationFrame !== "function") { setTexto(formatarRef.current(valor)); return; }
    let raf = 0;
    const espera = setTimeout(() => {
      const t0 = performance.now(), dur = 620;
      const passo = (agora: number) => {
        const x = Math.min(1, (agora - t0) / dur);
        const e = 1 - Math.pow(2, -10 * x);
        setTexto(formatarRef.current(x >= 1 ? valor : Math.round(de + (valor - de) * e)));
        if (x < 1) raf = requestAnimationFrame(passo);
      };
      raf = requestAnimationFrame(passo);
    }, quando);
    return () => { clearTimeout(espera); cancelAnimationFrame(raf); };
  }, [valor, de, quando, parado]);
  return <>{texto}</>;
}

export function RotaDoAno({ ano, meses, mesSel, aoEscolher }: {
  ano: number; meses: MesDaRota[]; mesSel: number; aoEscolher: (mi: number) => void;
}) {
  const id = useId().replace(/:/g, "");
  const [parado] = useState(prefereMenosMovimento);
  const n = meses.length;
  const altura = n * LINHA;
  const maiorSobra = Math.max(...meses.map(m => Math.abs(m.sobra)), 1);
  const EIXO = (X0 + X1) / 2, MEIA = (X1 - X0) / 2;
  const abertura = (m: MesDaRota) => 10 + (Math.abs(m.sobra) / maiorSobra) * (MEIA - 14);
  const folga = semente(ano);
  const pts = meses.map((m, i) => {
    const meio = EIXO + Math.sin(i * 0.9 + ano) * 13 + Math.sin(i * 2.3 + ano * 0.7) * 6;
    const x = meio + (i % 2 ? 1 : -1) * abertura(m) * (0.45 + folga() * 0.9);
    const y = i * LINHA + LINHA / 2 + (folga() - 0.5) * 18;
    return { x: Math.min(PISTA - 10, Math.max(10, x)), y };
  });
  const d = trilha(pts);
  const raio = (m: MesDaRota) => 2.8 + (Math.abs(m.sobra) / maiorSobra) * 3.4;

  // o tempo da cena: o cometa anda em velocidade constante pela curva
  const duracao = Math.max(1, n - 1) * POR_MES;
  const frac = percorrido(pts);
  const chega = frac.map(f => INICIO + f * duracao);
  const cena = (i: number) => ({ "--chega": `${Math.round(chega[i])}ms` } as CSSProperties);

  // o mês escolhido divide o feito do previsto; ano inteiro no passado = tudo feito
  const k = meses.findIndex(m => m.idx === mesSel);
  const corte = k >= 0 ? pts[k].y : mesSel > (meses[n - 1]?.idx ?? 0) ? altura : 0;
  const vivo = k >= 0 ? pts[k] : null;
  const temFeito = corte > 0, temPrevisto = corte < altura;
  const ateQuando = k >= 0 ? meses[k].label : null;
  const estrelas = ceu(ano, 22, altura + TOPO);

  return (
    <div className={cn("rota-painel relative overflow-hidden rounded-[24px] border border-border", !parado && "rota-em-cena")}>
      {/* o céu quase invisível, atrás de tudo */}
      <div aria-hidden className="absolute inset-0">
        {estrelas.map(e => (
          <i key={e.i} className="rota-estrela absolute rounded-full bg-foreground"
            style={{ left: `${e.x}%`, top: e.y, width: e.r * 2, height: e.r * 2, animationDelay: `${e.atraso}s`, animationDuration: `${e.dur}s` } as CSSProperties} />
        ))}
      </div>

      {/* o alto da pista: de onde o eixo nasce e o que a coluna da direita diz */}
      <div aria-hidden className="rota-escala relative txt-micro text-muted-foreground" style={{ height: TOPO }}>
        <span className="absolute right-6 whitespace-nowrap" style={{ top: 8 }}>saldo e sobra</span>
      </div>

      <div className="relative" style={{ height: altura }}>
        <svg aria-hidden className="absolute left-0 top-0" width={PISTA} height={altura} viewBox={`0 0 ${PISTA} ${altura}`} overflow="visible">
          <defs>
            <linearGradient id={`rg-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="hsl(var(--tint-cyan))" />
              <stop offset=".6" stopColor="hsl(var(--rota))" />
              <stop offset="1" stopColor="hsl(var(--tint-violet))" />
            </linearGradient>
            <filter id={`brilho-${id}`} x="-50%" y="-10%" width="200%" height="120%"><feGaussianBlur stdDeviation="3.5" /></filter>
            <filter id={`cometa-${id}`} x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="4" /></filter>
            <clipPath id={`feito-${id}`}><rect x="-20" y="-20" width={PISTA + 40} height={corte + 20} /></clipPath>
            <clipPath id={`plano-${id}`}><rect x="-20" y={corte} width={PISTA + 40} height={altura - corte + 20} /></clipPath>
            <radialGradient id={`orbe-${id}`} cx=".38" cy=".36" r=".7">
              <stop offset="0" stopColor="hsl(var(--rota))" stopOpacity="1" />
              <stop offset="1" stopColor="hsl(var(--rota))" stopOpacity=".55" />
            </radialGradient>
            {/* a trilha nasce atrás do cometa: uma máscara que se desenha pela curva */}
            <mask id={`nasce-${id}`} maskUnits="userSpaceOnUse" x="-20" y="-20" width={PISTA + 40} height={altura + 40}>
              {parado ? (
                <rect x="-20" y="-20" width={PISTA + 40} height={altura + 40} fill="white" />
              ) : (
                <path d={d} pathLength={1} fill="none" stroke="white" strokeWidth="18" strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset="1">
                  <animate attributeName="stroke-dashoffset" from="1" to="0" begin={`${INICIO}ms`} dur={`${duracao}ms`} fill="freeze" />
                </path>
              )}
              {/* o traço para na borda do orbe, em vez de atravessar a bolinha */}
              {pts.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r={raio(meses[i]) + 3.5} fill="black" />)}
            </mask>
          </defs>
          <g mask={`url(#nasce-${id})`}>
            {/* o previsto: tracejado e apagado */}
            <path d={d} fill="none" stroke={`url(#rg-${id})`} strokeWidth="1.6" strokeDasharray="1.5 6" strokeLinecap="round" opacity=".5" clipPath={`url(#plano-${id})`} />
            {/* o feito: um halo e o traço */}
            <g clipPath={`url(#feito-${id})`}>
              <path d={d} fill="none" stroke={`url(#rg-${id})`} strokeWidth="6" opacity=".35" filter={`url(#brilho-${id})`} />
              <path d={d} fill="none" stroke={`url(#rg-${id})`} strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>
          {meses.map((m, i) => {
            const r = raio(m);
            const negativa = m.sobra < 0;
            const previsto = pts[i].y > corte;
            return (
              <g key={m.idx} opacity={previsto ? 0.55 : 1}>
                <g className="rota-orbe" style={cena(i)}>
                  {negativa ? (
                    <>
                      <circle cx={pts[i].x} cy={pts[i].y} r={r + 2} fill="none" stroke="hsl(var(--negative))" strokeWidth="2.5" opacity=".45" filter={`url(#cometa-${id})`} />
                      <circle cx={pts[i].x} cy={pts[i].y} r={r} fill="hsl(var(--card))" stroke="hsl(var(--negative-ink))" strokeWidth="1.3" />
                    </>
                  ) : (
                    <>
                      <circle cx={pts[i].x} cy={pts[i].y} r={r * 1.9} fill="hsl(var(--rota))" opacity=".55" filter={`url(#cometa-${id})`} />
                      <circle cx={pts[i].x} cy={pts[i].y} r={r} fill={`url(#orbe-${id})`} />
                      <circle cx={pts[i].x - r * 0.15} cy={pts[i].y - r * 0.15} r={r * 0.42} fill="white" opacity=".9" />
                    </>
                  )}
                </g>
              </g>
            );
          })}
          {/* o cometa: corre a trilha à frente dela e se apaga ao chegar */}
          {!parado && n > 1 && (
            <g opacity="0">
              <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.04;.9;1" begin={`${INICIO}ms`} dur={`${duracao + 260}ms`} fill="freeze" />
              <circle r="9" fill="hsl(var(--rota))" opacity=".55" filter={`url(#cometa-${id})`} />
              <circle r="3.2" fill="white" />
              <animateMotion path={d} begin={`${INICIO}ms`} dur={`${duracao}ms`} fill="freeze" />
            </g>
          )}
        </svg>

        {vivo && (
          <span aria-hidden className="rota-vivo pointer-events-none absolute" style={{ left: vivo.x - 14, top: vivo.y - 14, width: 28, height: 28, ...cena(k) }}>
            <span className="rota-pulso absolute inset-0 rounded-full border border-[hsl(var(--rota)/.6)]" />
            <span className="absolute inset-[9px] rounded-full bg-[hsl(var(--rota))] shadow-[0_0_14px_hsl(var(--rota)/.8)]" />
          </span>
        )}

        {/* o painel: um botão por mês, por cima da pista */}
        <ul className="absolute inset-0">
          {meses.map((m, i) => {
            const atual = i === k;
            const previsto = pts[i].y > corte;
            return (
              <li key={m.idx} style={{ height: LINHA }}>
                <button type="button" onClick={() => aoEscolher(m.idx)}
                  aria-label={`selecionar ${m.label} de ${ano}`} aria-current={atual || undefined}
                  className="group flex h-full w-full items-center pr-3 text-left" style={{ paddingLeft: PISTA }}>
                  <span style={cena(i)} className={cn("rota-mes flex min-w-0 flex-1 items-center justify-between gap-3 rounded-2xl px-3 py-1.5 transition-colors duration-200",
                    atual ? "rota-mes-ativo" : "group-active:bg-secondary/70")}>
                    <span className={cn("txt-corpo", atual ? "font-semibold text-foreground" : previsto ? "text-muted-foreground/80" : "text-muted-foreground")}>{m.label}</span>
                    <span className="text-right">
                      <span className={cn("rota-saldo block text-[15px] font-semibold nums", m.saldo < 0 ? "text-neg" : previsto && !atual ? "text-foreground/80" : "text-foreground")}>
                        <Valor><NumeroQueAcende valor={m.saldo} de={m.saldo - m.sobra} quando={chega[i]} parado={parado} /></Valor>
                      </span>
                      <span className={cn("block txt-micro nums", m.sobra >= 0 ? "text-pos" : "text-neg")}>
                        <Valor ordem={1}><NumeroQueAcende valor={m.sobra} de={0} quando={chega[i]} sinal parado={parado} /></Valor>
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* a legenda, dentro do painel e no mesmo tom */}
      <div className="rota-legenda relative flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 px-4 py-2.5 txt-micro text-muted-foreground"
        style={{ "--chega": `${INICIO + duracao}ms` } as CSSProperties}>
        {temFeito && (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden width="18" height="6"><line x1="1" y1="3" x2="17" y2="3" stroke="hsl(var(--rota))" strokeWidth="2" strokeLinecap="round" /></svg>
            {ateQuando ? `até ${ateQuando}` : "feito"}
          </span>
        )}
        {temPrevisto && (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden width="18" height="6"><line x1="1" y1="3" x2="17" y2="3" stroke="hsl(var(--rota))" strokeWidth="1.6" strokeDasharray="1.5 4" strokeLinecap="round" opacity=".7" /></svg>
            previsto
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden className="relative h-2.5 w-2.5 rounded-full bg-[hsl(var(--rota))] shadow-[0_0_8px_2px_hsl(var(--rota)/.6)]"><i className="absolute left-[2px] top-[2px] h-1 w-1 rounded-full bg-white/90" /></i> sobra: tamanho e abertura
        </span>
      </div>
    </div>
  );
}
