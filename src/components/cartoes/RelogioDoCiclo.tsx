// O RELÓGIO DO CICLO (Cartões no celular, aprovado em 12/12): o mês é um círculo de 1 a
// 31 e cada cartão é uma órbita. A fatura é um arco de lava do dia do fechamento ao dia do
// vencimento; fechar dia 25 e vencer dia 1 vira um arco que passa pelo topo, sem precisar
// de dois meses lado a lado. O hoje é um ponteiro, o centro diz o próximo vencimento, e um
// ponto marca o melhor dia de compra (o dia seguinte ao fechamento). Substitui o board
// horizontal no celular; o desktop segue com o board dele.
//
// A lava do arco é a mesma da rosca dos budgets (`.lava-fatia`), com o anel e o arco
// recortados por máscara.
//
// O RELÓGIO NASCE DO ESCURO: ele se cria do zero, sem parte dele já pronta na tela.
// Antes ele entrava pela varredura das roscas, que
// deixa à mostra um disco central de 54% do raio para o miolo não sumir; as órbitas de
// dentro começam em 44% do raio, então a mais interna nascia pronta. Agora o mostrador e
// os trilhos escuros chegam com a zona, e cada fatura CRESCE pela própria órbita, do
// fechamento ao vencimento, no ritmo da casa (cena.ts): a cônica parte do fechamento e o
// --orbita anda até o tamanho do arco, com a cabeça de luz na frente; o anel do vencimento
// acende quando a lava chega e o ponteiro do hoje acende por último, quando a última órbita
// pousa. Fora da cena o --orbita vale 360deg e o min() devolve o arco inteiro, sem um
// quadro de animação.
//
// A TROCA DE MÊS DESLIZA (13/12, "tudo tem que respirar e fluir conectando algo a outra
// coisa"): as medidas da órbita são propriedades registradas com transição (index.css), então
// a lava escorre do mês antigo para o novo; anel do vencimento e ponteiro moram no alto e
// giram até o dia, para correr pela órbita em vez de cortar caminho.

import { Fragment, useState, type CSSProperties } from "react";
import { SeloBanco } from "@/components/outliers/logosBancos";
import { Valor } from "@/components/inicio/Privacidade";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { TRAVESSIA } from "@/components/outliers/cena";
import { fmtBRLcent } from "@/lib/outliers";
import { cn } from "@/lib/utils";

export interface FaturaNoRelogio {
  nome: string;
  cor: string;
  corDoGlifo: string;
  valor: number;
  diaFecha: number;
  diaVence: number;
  pago: boolean;
  /** a frase que o leitor de tela lê pela órbita: o desenho sozinho não diz nada */
  rotulo: string;
}

/** dias do hoje até o vencimento, no mês da régua; null quando o hoje não é deste mês */
function faltam(f: FaturaNoRelogio, hoje: number | null): number | null {
  return hoje == null ? null : f.diaVence - hoje;
}

function quando(n: number | null, dia: number): string {
  if (n == null) return `vence dia ${dia}`;
  if (n < 0) return `venceu dia ${dia}`;
  if (n === 0) return "vence hoje";
  if (n === 1) return "vence amanhã";
  return `vence em ${n} dias`;
}

const EXTERNO = 84;   // % do raio onde a órbita de fora termina (o resto é o mostrador)
const INTERNO = 44;   // % do raio onde o miolo começa
const ATRASO_DA_ORBITA = 90;  // ms entre uma órbita e a de dentro, na entrada

export function RelogioDoCiclo({ faturas, nd, diaHoje, rotuloMes }: {
  faturas: FaturaNoRelogio[];
  nd: number;
  diaHoje: number | null;
  rotuloMes: string;
}) {
  const [foco, setFoco] = useState<string | null>(null);
  // o dia de hoje lembrado: nos outros meses o ponteiro continua montado, só apagado
  const [hojeLembrado, setHojeLembrado] = useState(diaHoje);
  if (diaHoje != null && diaHoje !== hojeLembrado) setHojeLembrado(diaHoje);
  const n = Math.max(faturas.length, 1);
  const faixa = (EXTERNO - INTERNO) / n;
  const espessura = Math.min(faixa * 0.68, 9);
  // o ângulo do MEIO do dia, a partir do topo, em sentido horário
  const ang = (dia: number) => ((dia - 0.5) / nd) * 360;
  const polar = (a: number, r: number) => {
    const rad = ((a - 90) * Math.PI) / 180;
    return { x: 50 + (r / 2) * Math.cos(rad), y: 50 + (r / 2) * Math.sin(rad) };
  };
  // do fechamento ao vencimento no sentido do relógio; fechar 25 e vencer 1 passa pelo topo
  const arcoDa = (f: FaturaNoRelogio) => {
    const de = ang(f.diaFecha);
    return { de, arco: (ang(f.diaVence) - de + 360) % 360 };
  };
  // A ORDEM NO DOM É ESTÁVEL (pelo nome) e o anel de cada cartão sai do índice dele na ordem
  // do mês (por vencimento): na troca, o cartão que muda de anel desliza para dentro ou para
  // fora, porque o nó dele não sai do lugar (mover o nó apagaria a transição)
  const estaveis = faturas.map((f, i) => ({ f, i })).sort((a, b) => a.f.nome.localeCompare(b.f.nome, "pt-BR"));

  const abertas = faturas.filter(f => !f.pago);
  const proxima = [...abertas].sort((a, b) =>
    ((faltam(a, diaHoje) ?? a.diaVence) - (faltam(b, diaHoje) ?? b.diaVence)))
    .find(f => (faltam(f, diaHoje) ?? 0) >= 0) ?? abertas[0];
  const focada = faturas.find(f => f.nome === foco);
  const centro = focada ?? proxima;

  return (
    <div>
      <div className="relative mx-auto aspect-square w-full max-w-[340px] overflow-hidden">
        {/* as órbitas de lava: cada uma um quadrado de lava recortado em anel e em arco */}
        {estaveis.map(({ f, i }) => {
          const rFora = EXTERNO - i * faixa;
          const rDentro = rFora - espessura;
          const { de, arco } = arcoDa(f);
          const apagada = (foco != null && foco !== f.nome) || (foco == null && f.pago);
          const opacidade = apagada ? (f.pago && foco == null ? 0.42 : 0.2) : 1;
          const passo = { "--lava-cor": f.cor, "--atraso": `${i * ATRASO_DA_ORBITA}ms`, "--fracao": arco / 360 };
          return (
            <Fragment key={f.nome}>
              {/* A MÁSCARA MORA NO CSS (.lava-orbita) e aqui vão só as medidas. Escrita no
                  style, a troca de mês (fevereiro muda os ângulos) fazia o React regravar só o
                  atalho `mask`, que devolve o mask-composite ao `add`: anel e arco passavam a
                  somar e as fatias vazavam pelo quadrado inteiro. */}
              <div aria-hidden className="lava-fatia lava-orbita"
                style={{
                  ...passo, "--orbita-de": `${de}deg`, "--orbita-arco": `${arco}deg`,
                  "--r-dentro": `${rDentro}%`, "--r-fora": `${rFora}%`, opacity: opacidade,
                } as CSSProperties} />
              {/* a cabeça apaga junto com a órbita: a de uma fatura paga não brilha mais que o arco */}
              <div aria-hidden className="orbita-cabeca"
                style={{
                  ...passo, "--orbita-de": `${de}deg`, "--orbita-ate": `${de + arco}deg`,
                  "--raio": `${(rFora - espessura / 2) / 2}%`, "--apagada": opacidade,
                } as CSSProperties} />
            </Fragment>
          );
        })}

        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" role="img"
          aria-label={`Relógio do ciclo das faturas de ${rotuloMes}`}>
          {/* os trilhos de cada órbita, por baixo do que a lava não cobre */}
          {faturas.map((f, i) => {
            const r = (EXTERNO - i * faixa - espessura / 2) / 2;
            return <circle key={`t${f.nome}`} cx={50} cy={50} r={r} fill="none"
              stroke="hsl(var(--foreground) / .06)" strokeWidth={espessura / 2} />;
          })}
          {/* o mostrador: um risco por dia, maior em 1, 10, 20 */}
          {Array.from({ length: nd }, (_, k) => k + 1).map(d => {
            const grande = d === 1 || d === 10 || d === 20;
            const a = polar(ang(d), EXTERNO + 3), b = polar(ang(d), EXTERNO + (grande ? 7 : 5));
            return <line key={`m${d}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={`hsl(var(--foreground) / ${grande ? 0.5 : 0.16})`} strokeWidth={grande ? 0.5 : 0.35} strokeLinecap="round" />;
          })}
          {[1, 10, 20].map(d => {
            const p = polar(ang(d), EXTERNO + 12.5);
            return <text key={`r${d}`} x={p.x} y={p.y + 1.2} textAnchor="middle"
              style={{ fontSize: 3.4, fill: "hsl(var(--muted-foreground))" }}>{d}</text>;
          })}
          {/* o fechamento (ponto vazado) e o vencimento (ponto cheio) de cada órbita, e o
              melhor dia de compra logo depois do fechamento */}
          {estaveis.map(({ f, i }) => {
            const r = EXTERNO - i * faixa - espessura / 2;
            const compra = polar(ang((f.diaFecha % nd) + 1), r);
            const apagada = foco != null && foco !== f.nome;
            // o anel acende quando a lava da órbita chega nele (mesma conta da cabeça de luz)
            const chegada = { "--atraso": `${i * ATRASO_DA_ORBITA}ms`, "--fracao": arcoDa(f).arco / 360 } as CSSProperties;
            return (
              <g key={`p${f.nome}`} opacity={apagada ? 0.25 : 1}>
                {/* o anel mora no centro e é levado por transform (gira até o vencimento e se
                    afasta até a órbita): na troca de mês ele corre pela órbita até o dia novo,
                    e acompanha o cartão que muda de anel, em vez de saltar */}
                <g className="orbita-marco" style={{ transform: `rotate(${ang(f.diaVence)}deg) translateY(${-r / 2}px)` }}>
                  <circle className="orbita-fim" style={chegada} cx={50} cy={50} r={espessura / 4 + 0.6} fill="hsl(var(--background))" stroke={f.cor} strokeWidth={0.9} />
                </g>
                {(foco === f.nome) && (
                  <circle cx={compra.x} cy={compra.y} r={1.1} fill="hsl(var(--foreground))" />
                )}
              </g>
            );
          })}
          {/* o ponteiro do hoje */}
          {hojeLembrado != null && (() => {
            // O HOJE É A ÚLTIMA BATIDA, quieta: acende quando a última órbita pousa. Girando do
            // dia 1 ele disputava o olho com a lava e, no fim do mês, pousava quase dois
            // segundos depois dela (parecer do revisor de movimento, 13/12).
            const pouso = Math.max(0, ...faturas.map((f, i) => i * ATRASO_DA_ORBITA + TRAVESSIA * arcoDa(f).arco / 360));
            const ponta = 50 - (EXTERNO + 4) / 2;
            // em outro mês ele só apaga (data-oculto) e volta girando; desmontar faria a
            // entrada esperar a cena inteira de novo
            return (
              <g className="relogio-ponteiro" data-oculto={diaHoje == null ? "" : undefined}
                style={{ transform: `rotate(${ang(diaHoje ?? hojeLembrado)}deg)` }}>
                <g className="ponteiro-acende" style={{ "--pouso": `${Math.round(pouso)}ms` } as CSSProperties}>
                  <line x1={50} y1={50 - (INTERNO - 2) / 2} x2={50} y2={ponta} stroke="hsl(var(--foreground))" strokeWidth={0.7} strokeLinecap="round"
                    style={{ filter: "drop-shadow(0 0 1.5px hsl(var(--foreground) / .8))" }} />
                  <circle cx={50} cy={ponta} r={1.6} fill="hsl(var(--foreground))"
                    style={{ filter: "drop-shadow(0 0 2px hsl(var(--foreground) / .9))" }} />
                </g>
              </g>
            );
          })()}
        </svg>
        <ul className="sr-only" aria-label="Faturas no relógio">
          {faturas.map(f => <li key={`l${f.nome}`}>{f.rotulo}</li>)}
        </ul>

        {/* o miolo: o próximo vencimento, ou o cartão tocado na legenda */}
        <div className="absolute inset-0 grid place-items-center">
          <div className="max-w-[40%] text-center">
            {centro ? (
              <>
                <p className="txt-micro text-muted-foreground">{focada ? focada.nome : "Próximo"}</p>
                {!focada && <p className="txt-micro font-medium">{centro.nome}</p>}
                <p className="mt-0.5 text-[17px] font-semibold leading-tight tracking-tight nums">
                  <Valor><NumeroQueConta valor={centro.valor} formatar={fmtBRLcent} /></Valor>
                </p>
                <p className={cn("txt-micro nums", centro.pago ? "text-success" : "text-muted-foreground")}>
                  {centro.pago ? "paga" : quando(faltam(centro, diaHoje), centro.diaVence)}
                </p>
                {focada && (
                  <p className="mt-1 txt-micro text-muted-foreground nums">
                    fecha {focada.diaFecha} · compre a partir do {(focada.diaFecha % nd) + 1}
                  </p>
                )}
              </>
            ) : (
              <p className="txt-micro text-muted-foreground">Tudo pago em {rotuloMes}</p>
            )}
          </div>
        </div>
      </div>

      {/* a legenda é o controle: tocar acende a órbita e põe o cartão no miolo */}
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none" role="group" aria-label="Escolher um cartão no relógio">
        {faturas.map(f => (
          <button key={f.nome} type="button" aria-pressed={foco === f.nome}
            onClick={() => setFoco(v => (v === f.nome ? null : f.nome))}
            className={cn("pressionavel flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 txt-micro transition-colors",
              foco === f.nome ? "border-foreground/50 bg-card-elevated" : "border-border bg-card",
              f.pago && foco !== f.nome && "text-muted-foreground")}>
            <SeloBanco nome={f.nome} tamanho={22} cor={f.corDoGlifo} fundo={f.cor} />
            {f.nome}
          </button>
        ))}
      </div>
    </div>
  );
}
