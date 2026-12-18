// Modo Reuniao (pele RV-F3A, 1:1 com a referencia): palco de TV em tela cheia,
// wordmark Settle no topo, um insight por slide com o selo do ato (Agir,
// Acompanhar, Sonhar), titulo gigante em display e o numero-estrela colorido
// pelo ato. As features de sempre ficam: setas e espaco navegam, ESC sai e a
// familia sem tom de alarme. Desktop-first, mas nada quebra no 390.
//
// PA-B3 (spec 31/07, item 3): os graficos de palco DEIXARAM DE SER MUDOS. A pauta
// desenhava bonito e nao respondia ao mouse, e quem apresenta no notebook tem
// ponteiro sim. Entrou o mesmo `TooltipGrafico` da ferramenta, com os mesmos rotulos
// de mes e valor do Fluxo de Caixa. A FLUIDEZ DO DESENHO NAO FOI TOCADA: a velocidade
// de entrada foi afinada a dedo pelo dono, e tooltip nao e animacao.
//
// PA-B2: a pauta ganhou o ultimo slide, o patrimonio em especie, lendo
// `totaisDoPatrimonio` (lib/patrimonio.ts). Mesma funcao da tela de Patrimonio, para
// nao existirem duas versoes do mesmo total.
//
// PA-B4: aqui dentro o "vale" se chama FUNDO DO MES, que foi a escolha dele entre tres
// opcoes. O campo `vale`/`diaVale` de `CurvaDiaria` continua com o nome de sempre no
// motor: renomear dado interno nao muda nada para ele.
//
// RD (02/08): a pauta virou narrativa em tres atos: Agir abre, o bloco Acompanhar
// segue inteiro, e o Sonhar fecha coeso (Caixinhas penultima, patrimonio por ultimo:
// "tudo bem ser considerado como 'sonhar' pq o grupo de caixinhas tbm e sonhar"). O
// slide do patrimonio deixou de ser lista crua: rosca de representatividade sobre o
// convertido (a MESMA gramatica de `arcosDonut` do donut da tela Budgets) com a lista
// de contas como legenda, selo de banco incluido ("trazer o icone das contas bem
// bonitin"). Sem cotacao nao existe base convertida, entao a rosca nem desenha: a
// lista continua, com o porque dito em uma linha.

import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, HelpCircle, PiggyBank, X } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  anoMes, catRepasses, curvaDiaria, EventoDia, exposicaoRestante, fmtBRL, fmtBRLcent,
  fmtCompact, guardadoPorMeta, mediaSobra12, mesIndexHoje, mesLabel, mesLongo, parcelamentos,
  resumoMes, saldoAte,
} from "@/lib/outliers";
import { curvaVivida } from "@/lib/vivida";
import { fmtUSD } from "@/lib/moeda";
import { corDoVale, fundoAcionavel } from "@/components/outliers/CurvaDoCaixa";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";
import { alvoDaMeta, ehPote } from "@/lib/caixinhas";
import { ContaNoPatrimonio, totaisDoPatrimonio, TotaisPatrimonio } from "@/lib/patrimonio";
import { restoDoSaldo } from "@/lib/contas";
import { Conta } from "@/types/outliers";
import { EIXO, GradeY, ticks } from "@/components/outliers/axis";
import {
  AreaLine, arcosDonut, ESPESSURA_DONUT, RAIO_DONUT, VBars,
} from "@/components/outliers/charts";
import {
  FaixasHover, TooltipGrafico, useTooltipGrafico,
} from "@/components/outliers/TooltipGrafico";
import { SeloDaConta } from "@/components/outliers/logosBancos";
import { estiloVarredura, useDesenhoDeEntrada } from "@/components/outliers/useDesenhoDeEntrada";
import { Badge, EmojiChip, TomBadge } from "@/components/outliers/primitives";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { cn } from "@/lib/utils";

type Ato = "Agir" | "Acompanhar" | "Sonhar";

interface Passo {
  ato: Ato;
  titulo: string;
  descricao: string;
  dado: string;
  /**
   * O NUMERO-ESTRELA do slide, gigante e colorido pelo ato. E `ReactNode` de
   * proposito, pela mesma licao que destravou `StatCard` e `PilulaResumo` em 08/08:
   * enquanto era `string`, o numero chegava aqui JA FORMATADO, e numero formatado nao
   * tem como contar. O passo 0 animava (monta `NumeroGigante` com o valor cru) e os
   * seis atos nao, o que o dono pegou na tela em 10/08. Ausente, o slide nao tem
   * numero-estrela: e o caso do slide de parcelas quando nao ha parcelamento ativo.
   */
  grande?: ReactNode;
  /** so a sobra do mes pode ficar negativa e trocar o mint pelo coral */
  negativo?: boolean;
}

/** Contagem de itens, nao dinheiro: o slide de parcelas mostra "3", nao "R$ 3,00". */
const contagem = (v: number) => String(Math.round(v));

// Os graficos de palco usam um viewBox estreito (720) esticado na largura do palco
// (~1100px): tudo, inclusive o texto dos eixos vindo de axis.tsx, sobe ~1,5x.
// Assim a tipografia fica legivel da TV sem duplicar os componentes de grafico.
const W = 720, H = 250;
const ROTULO = { fontSize: 12.5, fontWeight: 600, fill: "hsl(var(--foreground))" } as const;

/** Selo do ato: ponto aceso com glow + rotulo em tracking largo, como na referencia. */
function SeloAto({ ato }: { ato: Ato }) {
  const cor = ato === "Agir"
    ? "hsl(var(--primary))"
    : ato === "Acompanhar" ? "hsl(var(--primary-glow))" : "hsl(var(--accent2))";
  return (
    <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
      <span className="h-2 w-2 rounded-full" style={{ background: cor, boxShadow: `0 0 20px ${cor}` }} aria-hidden />
      {ato}
    </div>
  );
}

export default function ReuniaoPage() {
  const { estado, mesSel } = useOutliers();
  const navegar = useNavigate();
  const [passo, setPasso] = useState(0);
  const passoRef = useRef(0);

  /** o nome que o dono deu ao plano, ou nada: o palco não batiza ninguém */
  const nomeDoPlano = (estado.config.nome ?? "").trim();

  const r = useMemo(() => resumoMes(estado, mesSel), [estado, mesSel]);
  // FH-C: o palco do mes CORRENTE mostra a curva vivida (solido ate hoje, tracejado
  // dali em diante, emendando no saldo esperado); mes nao corrente segue como esta,
  // na curva planejada de sempre. O fundo apresentado no corrente e o ACIONAVEL.
  const vivida = useMemo(() => curvaVivida(estado, mesSel), [estado, mesSel]);
  const planejada = useMemo(() => curvaDiaria(estado, mesSel), [estado, mesSel]);
  const corrente = vivida.diaHoje !== null;
  const curva = corrente ? vivida : planejada;
  const fundo = corrente
    ? fundoAcionavel(vivida)
    : { valor: planejada.vale, dia: planejada.diaVale, passou: false };
  const capacidade = useMemo(() => Math.max(mediaSobra12(estado, mesSel), 0), [estado, mesSel]);
  const exposicao = useMemo(() => exposicaoRestante(estado, mesSel), [estado, mesSel]);

  const dezembro = useMemo(() => {
    const { ano } = anoMes(estado, mesSel);
    for (let i = mesSel; i < estado.config.totalMeses; i++) {
      const am = anoMes(estado, i);
      if (am.ano === ano && am.mes === 12) return { idx: i, ano };
    }
    return { idx: estado.config.totalMeses - 1, ano };
  }, [estado, mesSel]);

  const parcelas = useMemo(() => parcelamentos(estado, mesSel), [estado, mesSel]);
  const proximaAterminar = parcelas[0];

  // O PATRIMONIO DO SLIDE FINAL SAI DA MESMA FUNCAO DA TELA DE PATRIMONIO. Duplicar a
  // soma aqui seria abrir a porta para a TV mostrar um total e a tela mostrar outro.
  const patrimonio = useMemo(() => totaisDoPatrimonio(estado, mesSel), [estado, mesSel]);

  // ---- series dos graficos de palco ----

  /** Sobra dos proximos 12 meses: a faixa embaixo dos tres numeros do passo 0. */
  const proximos12 = useMemo(() =>
    Array.from({ length: Math.min(12, estado.config.totalMeses - mesSel) }, (_, k) => ({
      label: mesLabel(estado, mesSel + k, false),
      valor: resumoMes(estado, mesSel + k).sobra,
    })), [estado, mesSel]);

  /** Janela de 4 meses atras ate 5 a frente, com o mes selecionado aceso. */
  const janelaMeses = useMemo(() => {
    const de = Math.max(0, mesSel - 4);
    const ate = Math.min(estado.config.totalMeses - 1, mesSel + 5);
    const itens = [];
    for (let i = de; i <= ate; i++) {
      itens.push({
        label: mesLabel(estado, i, false), valor: resumoMes(estado, i).sobra, idx: i,
        acumulado: saldoAte(estado, i),
      });
    }
    return { itens, destaque: mesSel - de };
  }, [estado, mesSel]);

  /** Parcelamentos ordenados por termino, com a cor do cartao de origem. */
  const parcelasPalco = useMemo(() => parcelas.slice(0, 6).map(p => ({
    nome: p.linha.descricao,
    valor: p.tipico,
    cor: estado.cartoes.find(c => c.nome === p.linha.onde)?.cor ?? "hsl(var(--primary))",
    atual: p.atual, total: p.total,
    fim: mesLabel(estado, p.fimIdx),
  })), [parcelas, estado]);

  /** Metas com % e sugestao mensal: mesma conta da tela Caixinhas (saldo composto). */
  const metasPalco = useMemo(() => {
    const guardado = guardadoPorMeta(estado);
    const decorridos = Math.max(mesIndexHoje(estado) ?? mesSel, 1);
    return estado.metas.filter(m => !m.arquivada).map(m => {
      const g = (guardado[m.nome] ?? 0) + (guardado[m.id] ?? 0);
      const alvo = alvoDaMeta(m);
      const pote = ehPote(m);
      const falta = Math.max(alvo - g, 0);
      const prazo = m.concluirAte ?? estado.config.totalMeses - 1;
      const sugestao = pote ? 0 : falta / Math.max(prazo - mesSel, 1);
      const pct = alvo > 0 ? Math.min(g / alvo, 1) : 0;
      // mesma regra da tela Caixinhas: sem aporte nenhum nao e atraso, e espera.
      const status: TomBadge = !pote && g >= alvo
        ? "concluida"
        : g <= 0
          ? "esperando"
          : g / decorridos >= sugestao * 0.9 ? "no-ritmo" : "atrasado";
      return { id: m.id, nome: m.nome, emoji: m.emoji, guardado: g, alvo, pote, pct, sugestao, status };
    // potes por ultimo no palco: primeiro quem tem prazo correndo
    }).sort((a, b) => Number(a.pote) - Number(b.pote) || b.pct - a.pct).slice(0, 5);
  }, [estado, mesSel]);

  /**
   * Exposicao da familia caindo: mesma serie da FamiliaPage (decremental).
   *
   * Pelo PAPEL (`catRepasses`), nunca pela constante: este era o ultimo lugar do app
   * casando a categoria de repasse pelo nome fixo, e renomear a categoria pela tela
   * zeraria o slide em silencio, a mesma armadilha que a auditoria de 31/07 mediu no
   * motor. A serie foi validada contra o backup real dele em 02/08: motor e soma crua
   * fecham no mesmo valor, sem duplicacao.
   */
  const curvaExposicao = useMemo(() => {
    const { totalMeses } = estado.config;
    const catRep = catRepasses(estado);
    const saidaPorMes: number[] = Array.from({ length: totalMeses }, () => 0);
    for (const l of estado.linhas) {
      if (l.categoria !== catRep || l.tipo !== "Saida") continue;
      for (const [k, v] of Object.entries(l.valores)) {
        const mi = Number(k);
        if (mi >= 0 && mi < totalMeses) saidaPorMes[mi] += v;
      }
    }
    const serie: number[] = [];
    let acumulado = exposicaoRestante(estado, mesSel);
    for (let mi = mesSel; mi < totalMeses; mi++) {
      serie.push(acumulado);
      acumulado -= saidaPorMes[mi];
      if (acumulado < 0) acumulado = 0;
    }
    return serie;
  }, [estado, mesSel]);

  const zeraEm = useMemo(() => {
    const idx = curvaExposicao.findIndex(v => v <= 0.5);
    return idx >= 0 ? mesSel + idx : null;
  }, [curvaExposicao, mesSel]);

  // A ORDEM DA PAUTA E NARRATIVA EM TRES ATOS (pedido dele, 02/08: "organiza os
  // slides, agir, acompanhar, sonhar"): Agir abre no passo 0, os quatro slides de
  // Acompanhar andam juntos, e o Sonhar fecha a reuniao coeso, Caixinhas e depois o
  // patrimonio. A Caixinha saiu do meio do bloco de acompanhamento, onde quebrava a
  // narrativa; e o fechamento segue sendo a decisao do aporte, no ultimo slide.
  const pauta: Passo[] = useMemo(() => [
    {
      ato: "Acompanhar",
      titulo: "Como o mês fechou",
      descricao: "Abram o extrato do banco lado a lado com o plano. O que estourou, o que sobrou, sem julgamento: só o número.",
      dado: `sobra planejada de ${mesLongo(estado, mesSel)}: ${fmtBRL(r.sobra)}`,
      grande: <NumeroQueConta valor={r.sobra} />,
      negativo: r.sobra < 0,
    },
    {
      ato: "Acompanhar",
      titulo: "O caixa aguenta o mês?",
      descricao: "O ponto mais baixo da conta é o que importa, não a média. Se o fundo do mês ficar apertado, movam vencimentos para os dias 3 a 6.",
      dado: fundo.passou
        ? `o fundo já passou (dia ${vivida.diaVale}, ${fmtBRL(vivida.vale)}); daqui pra frente o aperto é o dia ${fundo.dia}, com ${fmtBRL(fundo.valor)}`
        : `fundo do mês de ${fmtBRL(fundo.valor)} no dia ${fundo.dia}`,
      grande: <NumeroQueConta valor={fundo.valor} />,
    },
    {
      ato: "Acompanhar",
      titulo: "Parcelas e dívidas",
      descricao: "O que termina em breve libera dinheiro todo mês. Combinado do plano: nenhum parcelamento novo entra sem passar por esta pauta.",
      dado: parcelas.length
        ? `${parcelas.length} parcelamento(s) ativo(s) · o próximo termina em ${mesLabel(estado, proximaAterminar.fimIdx)}`
        : "nenhum parcelamento ativo: o mês está livre",
      grande: parcelas.length > 0
        ? <NumeroQueConta valor={parcelas.length} formatar={contagem} />
        : undefined,
    },
    {
      ato: "Acompanhar",
      titulo: "Família e os combinados",
      descricao: "Quanto ainda está vinculado ao plano, quem devolve o quê e o que muda no próximo mês. Finalize definindo as três decisões do mês.",
      dado: `exposição restante: ${fmtBRL(exposicao)}`,
      grande: <NumeroQueConta valor={exposicao} />,
    },
    {
      ato: "Sonhar",
      titulo: "Caixinhas: pra onde vai a sobra",
      descricao: "Escolha uma caixinha para acelerar neste mês. Espalhar o aporte em cinco metas dá a sensação de que nada anda.",
      dado: `capacidade média de aporte: ${fmtBRL(capacidade)} por mês`,
      grande: <NumeroQueConta valor={capacidade} />,
    },
    {
      // O SLIDE QUE ELE PEDIU: "ter um último slide ou algum lugar que a gente possa
      // ver os saldos das contas [...] pq aí a gente consegue ter uma visão geral do
      // patrimônio em espécie". É leitura de dinheiro parado: nada disto virou
      // lançamento, entrou no forecast ou mexeu na sobra do primeiro slide.
      ato: "Sonhar",
      titulo: "Quanto você tem hoje",
      descricao: "Os slides de trás falam do dinheiro que anda. Este é o retrato do que está parado: o saldo de cada conta na moeda dela, e quanto cada uma representa do todo. Finalize a reunião decidindo para onde vai o próximo aporte.",
      dado: dadoDoPatrimonio(patrimonio, mesLongo(estado, mesSel)),
      grande: <NumeroQueConta valor={patrimonio.convertido ?? patrimonio.totalBRL} />,
    },
  ], [estado, mesSel, r.sobra, fundo.valor, fundo.dia, fundo.passou, vivida.vale, vivida.diaVale,
    parcelas, proximaAterminar, capacidade, exposicao, patrimonio]);

  const totalPassos = pauta.length + 1;

  const irPara = useCallback((alvo: number) => {
    const n = Math.min(Math.max(alvo, 0), totalPassos - 1);
    if (n === passoRef.current) return;
    passoRef.current = n;
    setPasso(n);
  }, [totalPassos]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); navegar("/"); return; }
      if (e.key === "ArrowRight" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        irPara(passoRef.current + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        irPara(passoRef.current - 1);
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [navegar, irPara]);

  /** O grafico de palco de cada passo da pauta (1..5). */
  const palco = (n: number) => {
    switch (n) {
      case 1:
        return {
          legenda: "sobra mês a mês, a barra acesa é o mês da reunião",
          grafico: <BarrasPalco itens={janelaMeses.itens} destaque={janelaMeses.destaque} />,
        };
      case 2:
        return {
          legenda: corrente
            ? "sólido: o que de fato aconteceu até hoje; tracejado: o que ainda vem; o fundo marcado é o do trecho restante"
            : `saldo dia a dia em ${mesLongo(estado, mesSel)}, o fundo do mês é o dia mais magro da conta`,
          grafico: <CurvaPalco pontos={curva.pontos} vale={fundo.valor} diaVale={fundo.dia}
            eventos={curva.eventos} emenda={corrente ? vivida.emenda : null}
            diaHoje={corrente ? vivida.diaHoje : null}
            rotuloFundo={fundo.passou ? "aperto daqui pra frente" : "fundo do mês"} />,
        };
      case 3:
        return {
          legenda: "a barra mostra em que parcela cada dívida está; o valor à direita é o quanto sai por mês",
          grafico: <ParcelasPalco itens={parcelasPalco} />,
        };
      case 4:
        return {
          legenda: zeraEm != null
            ? `mantendo o combinado, a exposição zera em ${mesLabel(estado, zeraEm)}`
            : "o que ainda vai sair vinculado ao plano, mês a mês",
          grafico: (
            // familia sem tom de alarme: a curva desce na cor da casa, nao em ambar
            <div className="palco-tv">
              <AreaLine
                valores={curvaExposicao}
                labelX={(i) => mesLabel(estado, mesSel + i)}
                altura={330}
                cor="hsl(var(--primary))"
                rotuloValor="exposição restante"
              />
            </div>
          ),
        };
      case 5:
        return {
          legenda: "quanto de cada caixinha já está guardado e quanto ela pede por mês",
          grafico: <MetasPalco itens={metasPalco} />,
        };
      default:
        return {
          legenda: patrimonio.cotacao != null
            ? `cada fatia é a parte da conta no patrimônio convertido; o dólar entra pela cotação de ${fmtBRLcent(patrimonio.cotacao)} por dólar, de ${mesLongo(estado, mesSel)}`
            : `sem a cotação de ${mesLongo(estado, mesSel)} não há como pôr as moedas na mesma base: a cotação é digitada no fechamento, e chutar com a de outro mês seria inventar o total`,
          grafico: <PatrimonioPalco totais={patrimonio} desde={mi => mesLabel(estado, mi)} />,
        };
    }
  };

  const atual = passo > 0 ? pauta[passo - 1] : null;

  return (
    // z-[80] como na referencia: o palco cobre o FAB global; ninguem lanca gasto no meio da TV
    // O PALCO TEM A ALTURA DA TELA, NEM MAIS NEM MENOS (bug do dono, 08/08: "a setinha
    // muda de posição para cada tela"). Era `min-h-dvh`, então um slide alto, como o das
    // cinco caixinhas, esticava o palco e empurrava a barra de navegação para BAIXO da
    // dobra: as setas sumiam atrás da barra de tarefas. Com `h-dvh`, cabeçalho e barra
    // ficam pregados nas bordas da tela e quem rola é o miolo (ver o `<main>` abaixo).
    <div className="relative z-[80] flex h-dvh flex-col overflow-hidden bg-background px-6 py-6 md:px-12 md:py-8 lg:px-16">
      <header className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <LogoOutliers alturaClasse="h-6 md:h-8" />
          {/* A LINHA DEIXOU DE PRESUMIR PLANO E NOME (onda DD-F): era "Reunião do plano
              · <mês> · <nome do casal>" fixo, e quem abrisse o palco sozinho lia o nome de
              outra pessoa na própria TV. Agora é a reunião do MÊS, e o nome só entra se
              o plano tiver um. */}
          <div className="mt-1 truncate txt-corpo text-muted-foreground">
            Reunião do mês · {mesLongo(estado, mesSel)}{nomeDoPlano && ` · ${nomeDoPlano}`}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3 md:gap-4">
          <p className="hidden txt-corpo text-muted-foreground md:block">← → navegam · ESC sai</p>
          <span className="nums text-sm text-muted-foreground">{passo + 1}/{totalPassos}</span>
          <button
            onClick={() => navegar("/")}
            aria-label="Sair do modo reunião"
            className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:h-12 md:w-12"
          ><X className="h-5 w-5" aria-hidden /></button>
        </div>
      </header>

      {/* `min-h-0` não é enfeite: sem ele um filho de flex se recusa a encolher, o
          `overflow-y-auto` nunca entra em ação e a rolagem volta a vazar para a página */}
      <main className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-6">
        {passo === 0 ? (
          <div key={passo}
            className="cascata mx-auto w-full max-w-[1180px]">
            <div className="mb-5 flex items-center gap-3"><SeloAto ato="Agir" /></div>
            <h1 className="font-display text-3xl font-bold leading-[0.95] tracking-tight md:text-5xl lg:text-6xl">
              O mês em três números
            </h1>
            <div className="mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
              <NumeroGigante rotulo="entram" valor={r.ent} tone="pos" />
              <NumeroGigante rotulo="saem" valor={r.sai} tone="neg" />
              <NumeroGigante rotulo="sobra" valor={r.sobra} tone={r.sobra >= 0 ? "pos" : "neg"} destaque />
            </div>

            {/* faixa: as barras da sobra dos proximos 12 meses */}
            <figure className="surface palco-tv mt-8 p-4 md:p-5">
              <figcaption className="eyebrow mb-2">
                Sobra dos próximos 12 meses
              </figcaption>
              <VBars dados={proximos12} altura={220} rotuloValor="sobra do mês" />
            </figure>

            <p className="mt-6 text-center text-[15px] text-muted-foreground md:text-[17px]">
              Mantendo o plano, dezembro de {dezembro.ano} fecha com{" "}
              <b className="font-display text-foreground">
                <NumeroQueConta valor={saldoAte(estado, dezembro.idx)} />
              </b> acumulados.
            </p>
          </div>
        ) : (
          <div key={passo}
            className="cascata mx-auto w-full max-w-[1180px]">
            <div className="mb-5 flex items-center gap-3"><SeloAto ato={atual!.ato} /></div>
            <h1 className="font-display text-3xl font-bold leading-[0.95] tracking-tight md:text-5xl lg:text-6xl">
              {atual!.titulo}
            </h1>
            {atual!.grande && (
              <div className={cn(
                "nums mt-4 font-display text-5xl font-bold leading-none tracking-tight md:text-7xl",
                // dinheiro continua com papel de dinheiro: a sobra pinta mint ou coral
                // pelo sinal, mesmo agora que o slide vive no bloco Acompanhar
                atual!.negativo != null
                  ? (atual!.negativo ? "text-negative" : "text-positive")
                  : atual!.ato === "Sonhar" ? "text-accent2" : "text-foreground",
              )}>
                {atual!.grande}
              </div>
            )}
            <p className="mt-4 max-w-[880px] text-[15.5px] leading-relaxed text-muted-foreground md:text-xl">
              {atual!.descricao}
            </p>

            <figure className="surface mt-6 p-4 md:p-5">
              {palco(passo).grafico}
              <figcaption className="mt-2.5 txt-corpo text-muted-foreground md:text-[14.5px]">
                {palco(passo).legenda}
              </figcaption>
            </figure>

            <p className="nums surface-elevated mt-4 inline-flex rounded-xl px-4 py-2.5 text-[15px] font-semibold md:text-[17px]">
              {atual!.dado}
            </p>
          </div>
        )}
      </main>

      <footer className="flex items-center justify-between gap-4">
        <button
          aria-label="Passo anterior"
          disabled={passo === 0}
          onClick={() => irPara(passo - 1)}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border transition-colors hover:bg-accent disabled:opacity-30 md:h-14 md:w-14"
        ><ChevronLeft className="h-6 w-6" aria-hidden /></button>

        <div className="flex items-center gap-2" role="group" aria-label={`passo ${passo + 1} de ${totalPassos}`}>
          {Array.from({ length: totalPassos }, (_, i) => (
            <button
              key={i}
              aria-label={`Ir para o passo ${i + 1}`}
              onClick={() => irPara(i)}
              className={cn(
                "h-1.5 rounded-full transition-all duration-200",
                i === passo ? "w-10 bg-primary" : "w-4 bg-muted hover:bg-muted-foreground/40",
              )}
            />
          ))}
        </div>

        <button
          aria-label="Próximo passo"
          disabled={passo === totalPassos - 1}
          onClick={() => irPara(passo + 1)}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border transition-colors hover:bg-accent disabled:opacity-30 md:h-14 md:w-14"
        ><ChevronRight className="h-6 w-6" aria-hidden /></button>
      </footer>
    </div>
  );
}

function NumeroGigante({ rotulo, valor, tone, destaque }: {
  rotulo: string; valor: number; tone: "pos" | "neg"; destaque?: boolean;
}) {
  return (
    <div className={cn("text-center", destaque && "md:scale-[1.04]")}>
      {/* eyebrow: CAIXA ALTA com tracking largo é papel MICRO na escala, e não corpo.
          A varredura de 13/08 mapeou por faixa de tamanho e este site vinha de 13px, que
          cairia em corpo; quem manda é o papel. */}
      <div className="txt-micro uppercase tracking-[0.16em] text-muted-foreground">{rotulo}</div>
      <div className={cn(
        "nums font-display font-bold leading-none tracking-tight",
        "text-[48px] sm:text-[56px] md:text-7xl",
        tone === "pos" ? "text-positive" : "text-negative",
      )}>
        {/* no palco o número CHEGA: cada slide é uma revelação, e por isso aqui ele
            conta a partir do zero em vez de partir do valor do slide anterior */}
        <NumeroQueConta valor={valor} />
      </div>
    </div>
  );
}

/* ---------------- graficos de palco ---------------- */

/** Barras verticais grandes com valor no topo e um mes aceso. */
function BarrasPalco({ itens, destaque }: {
  /** `acumulado` é o saldo no fim daquele mês: o segundo número que a ferramenta mostra */
  itens: { label: string; valor: number; acumulado?: number }[]; destaque: number;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const L = 62, R = 16, T = 30, B = 28;
  const vs = itens.map(d => d.valor);
  const lo = Math.min(0, ...vs), hi = Math.max(0, ...vs) || 1;
  const slot = (W - L - R) / Math.max(itens.length, 1);
  const bw = Math.min(42, slot * 0.6);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
      aria-label="sobra mês a mês, com o mês selecionado destacado">
      <GradeY valores={ticks(lo, hi, 3)} py={py} W={W} L={L} R={R} fmt={fmtCompact} />
      {lo < 0 && (
        <line x1={L} x2={W - R} y1={py(0)} y2={py(0)}
          stroke="hsl(var(--muted-foreground))" strokeWidth={1.2} opacity={0.55} />
      )}
      {itens.map((d, i) => {
        const x = L + i * slot + (slot - bw) / 2;
        const y0 = py(Math.max(d.valor, 0)), y1 = py(Math.min(d.valor, 0));
        const aceso = i === destaque;
        const cor = aceso
          ? (d.valor >= 0 ? "hsl(var(--primary))" : "hsl(var(--negative))")
          : "hsl(var(--muted-foreground) / .34)";
        return (
          <g key={i}>
            <rect x={x} y={y0} width={bw} height={Math.max(y1 - y0, 2)} rx={5} style={{ fill: cor }} />
            <text x={x + bw / 2} y={d.valor >= 0 ? y0 - 8 : y1 + 15} textAnchor="middle"
              style={{ ...ROTULO, fill: aceso ? "hsl(var(--foreground))" : "hsl(var(--muted-foreground))" }}>
              {fmtCompact(d.valor)}
            </text>
            <text x={x + bw / 2} y={H - 8} textAnchor="middle"
              style={aceso ? { ...EIXO, fill: "hsl(var(--foreground))", fontWeight: 700 } : EIXO}>
              {d.label}
            </text>
          </g>
        );
      })}
      <FaixasHover
        indices={itens.map((_, i) => i)}
        cx={i => L + i * slot + slot / 2} largura={slot} y={T} altura={H - T - B}
        aoMover={aoMover} aoSair={aoSair} />
    </svg>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? itens[indice].label : ""}
      itens={indice != null ? [
        { rotulo: "sobra do mês", valor: fmtBRL(itens[indice].valor) },
        ...(itens[indice].acumulado != null
          ? [{ rotulo: "saldo acumulado", valor: fmtBRL(itens[indice].acumulado) }]
          : []),
      ] : []} />
    </>
  );
}

/**
 * Curva diaria do mes com o FUNDO marcado grande e a linha vertical do dia.
 * As props seguem `vale`/`diaVale` porque e assim que o motor entrega o dado:
 * o rotulo mudou para o dono, o campo nao. No mes corrente entram `emenda` e
 * `diaHoje` (FH-C): o traco virpessoal ou compartilhado, solido ate hoje com o vivido e tracejado
 * dali ao fim com o que falta, na mesma gramatica da ferramenta.
 */
function CurvaPalco({ pontos, vale, diaVale, eventos, emenda = null, diaHoje = null, rotuloFundo = "fundo do mês" }: {
  pontos: number[]; vale: number; diaVale: number;
  eventos: (EventoDia & { atrasado?: boolean })[];
  emenda?: number | null; diaHoje?: number | null; rotuloFundo?: string;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  // MESMO CONTEÚDO DA FERRAMENTA (pedido dele, 31/07: "queria que fosse uma réplica
  // idêntica do gráfico original"). Não bastava a caixa aparecer: o Fluxo de Caixa
  // lista os EVENTOS do dia com sinal e cor, que é o que responde "por que caiu aqui".
  // Sem isto, a apresentação mostrava o quanto e escondia o porquê.
  const porDia = new Map<number, (EventoDia & { atrasado?: boolean })[]>();
  for (const e of eventos) {
    const lista = porDia.get(e.dia) ?? [];
    lista.push(e);
    porDia.set(e.dia, lista);
  }
  const L = 66, R = 20, T = 26, B = 30;
  const lo = Math.min(0, ...pontos), hi = Math.max(0, ...pontos) || 1;
  const px = (i: number) => L + (i * (W - L - R)) / Math.max(pontos.length - 1, 1);
  const py = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  const nd = pontos.length - 1;
  // o traco em dois pedacos, como na ferramenta: sem emenda, uma linha so
  const fimSolido = emenda ?? nd;
  const seg = (de: number, ate: number) =>
    "M" + pontos.slice(de, ate + 1).map((v, i) => `${px(de + i).toFixed(1)},${py(v).toFixed(1)}`).join(" L");
  const linha = seg(0, fimSolido);
  const tracejada = fimSolido < nd ? seg(fimSolido, nd) : null;
  const base = py(Math.max(lo, 0));
  const area = `${seg(0, nd)} L${px(nd).toFixed(1)},${base.toFixed(1)} L${px(0).toFixed(1)},${base.toFixed(1)} Z`;

  const xv = px(diaVale), yv = py(vale);
  const aDireita = xv > W * 0.66;
  const dias = [1, 5, 10, 15, 20, 25, nd].filter((d, i, a) => d <= nd && a.indexOf(d) === i);
  const corVale = corDoVale(vale);
  const xHoje = diaHoje != null ? px(Math.min(diaHoje, nd)) : 0;

  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
      aria-label="curva diária do saldo com o fundo do mês marcado">
      <defs>
        <linearGradient id="palco-curva" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.22} />
          <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
        </linearGradient>
      </defs>
      <GradeY valores={ticks(lo, hi, 3)} py={py} W={W} L={L} R={R} fmt={fmtCompact} />
      {lo < 0 && (
        <line x1={L} x2={W - R} y1={py(0)} y2={py(0)}
          stroke="hsl(var(--muted-foreground))" strokeWidth={1.2} opacity={0.6} />
      )}
      <path d={area} fill="url(#palco-curva)" />
      <path d={linha} style={{ fill: "none", stroke: "hsl(var(--primary))", strokeWidth: 2.6, strokeLinejoin: "round" }} />
      {tracejada && (
        <path d={tracejada} style={{ fill: "none", stroke: "hsl(var(--primary))", strokeWidth: 2.6,
          strokeLinejoin: "round", strokeDasharray: "8 7", opacity: 0.9 }} />
      )}
      {/* a emenda: um ponto discreto onde o vivido encontra o que falta */}
      {tracejada && (
        <circle cx={px(fimSolido)} cy={py(pontos[fimSolido])} r={5.5}
          style={{ fill: "hsl(var(--primary))", stroke: "hsl(var(--card))", strokeWidth: 2.5 }} />
      )}
      {diaHoje != null && (
        <g>
          <line x1={xHoje} x2={xHoje} y1={T} y2={H - B}
            stroke="hsl(var(--muted-foreground))" strokeWidth={1.2} strokeDasharray="4 4" opacity={0.7} />
          <text x={xHoje} y={T - 8} textAnchor="middle" style={EIXO}>hoje</text>
        </g>
      )}

      {/* a linha do fundo acionavel do mes */}
      <line x1={xv} x2={xv} y1={T} y2={H - B} stroke={corVale} strokeWidth={1.4}
        strokeDasharray="5 5" opacity={0.75} />
      <circle cx={xv} cy={yv} r={8} style={{ fill: corVale, stroke: "hsl(var(--card))", strokeWidth: 3 }} />
      <text x={aDireita ? xv - 14 : xv + 14} y={Math.max(yv - 16, T + 14)}
        textAnchor={aDireita ? "end" : "start"}
        style={{ fontSize: 14, fontWeight: 700, fill: corVale }}>
        {rotuloFundo} {fmtCompact(vale)}
      </text>
      <text x={aDireita ? xv - 14 : xv + 14} y={Math.max(yv - 16, T + 14) + 15}
        textAnchor={aDireita ? "end" : "start"}
        style={{ fontSize: 12, fontWeight: 600, fill: "hsl(var(--muted-foreground))" }}>
        dia {diaVale}
      </text>

      {dias.map(d => (
        <text key={d} x={px(d)} y={H - 8} textAnchor="middle" style={EIXO}>{d}</text>
      ))}

      <FaixasHover
        indices={pontos.map((_, d) => d).slice(1)} cx={px}
        largura={(W - L - R) / Math.max(nd, 1)} y={T} altura={H - T - B}
        aoMover={aoMover} aoSair={aoSair} />
    </svg>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? `dia ${indice}` : ""}
      itens={indice != null ? [
        {
          rotulo: emenda === null
            ? "caixa no fim do dia"
            : indice <= emenda ? "caixa no fim do dia (vivido)" : "caixa no fim do dia (planejado)",
          valor: fmtBRL(pontos[indice]),
        },
        ...(porDia.get(indice) ?? []).map(e => ({
          rotulo: e.atrasado ? `${e.label} · atrasado, segue sem tick` : e.label,
          valor: fmtBRL(e.valor, true),
          cor: e.atrasado
            ? "hsl(var(--warning))"
            : e.valor >= 0 ? "hsl(var(--positive))" : "hsl(var(--negative))",
        })),
      ] : []} />
    </>
  );
}

/** Barras horizontais grandes dos parcelamentos: a barra e o X/Y (parcela atual/total).
    Cor neutra da casa, sempre; a cor do cartao fica so no quadradinho de identidade. */
function ParcelasPalco({ itens }: {
  itens: { nome: string; valor: number; cor: string; atual: number; total: number; fim: string }[];
}) {
  if (!itens.length) {
    return (
      <div className="grid min-h-[300px] place-items-center text-center">
        <p className="max-w-[520px] text-[18px] font-semibold text-positive md:text-[22px]">
          Nenhum parcelamento ativo: o mês inteiro está livre.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-4 py-1">
      {itens.map((i, k) => {
        const pct = i.total > 0 ? Math.min(i.atual / i.total, 1) : 0;
        return (
          <div key={k}>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="flex items-center gap-2.5 text-[16px] font-semibold md:text-[19px]">
                <i className="inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: i.cor }} />
                {i.nome}
                <span className="nums txt-corpo font-normal text-muted-foreground md:text-[15px]">
                  termina {i.fim} · {i.atual}/{i.total}
                </span>
              </span>
              <span className="nums text-[16px] font-bold md:text-[19px]">{fmtBRL(i.valor)}/mês</span>
            </div>
            <div className="h-3.5 rounded-full bg-muted" role="progressbar"
              aria-valuenow={i.atual} aria-valuemin={0} aria-valuemax={i.total}
              aria-label={`${i.nome}: parcela ${i.atual} de ${i.total}`}>
              <div className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${pct * 100}%`, background: "hsl(var(--primary))" }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * A LINHA DO SLIDE QUE FAZ A SOMA FECHAR NA TV: os totais por moeda, cada um dito UMA
 * vez. O convertido não aparece aqui de propósito (RD, 02/08): ele é o número-estrela
 * do slide, e o print do dono o mostrava duas vezes, no hero e no rodapé. Rubrica
 * zerada também some: "em caixinhas R$ 0" era ruído de palco, não informação.
 */
function dadoDoPatrimonio(p: TotaisPatrimonio, mes: string): string {
  if (p.cotacao == null || p.convertido == null) {
    // conta em dólar NUNCA soma sem cotação: ela fica dita em dólar, sem converter
    const dolar = p.totalUSD > 0 ? ` · ${fmtUSD(p.totalUSD)} em dólar, sem converter` : "";
    return `${fmtBRL(p.totalBRL)} em reais${dolar} · sem a cotação de ${mes} o convertido não aparece`;
  }
  const partes = [
    p.totalBRL !== 0 ? `total em reais ${fmtBRL(p.totalBRL)}` : "",
    p.totalUSD > 0 ? `em dólar ${fmtUSD(p.totalUSD)}` : "",
    p.totalCaixinhas > 0 ? `em caixinhas ${fmtBRL(p.totalCaixinhas)}` : "",
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "nenhum saldo informado ainda";
}

/** Uma linha do palco do patrimônio: parcela do convertido (quando vira arco) ou
 *  leitura à parte (recorte da Principal, resto negativo), sempre com o selo. */
interface LinhaPatrimonio {
  chave: string;
  rotulo: string;
  /** a parcela na base convertida; ausente quando a linha não é fatia de nada */
  valor?: number;
  cor: string;
  /** o saldo escrito na moeda própria, que é como a conta fala */
  valorProprio: string;
  nota?: string;
  conta?: Pick<Conta, "nome" | "tipo" | "instituicao">;
  selo: "conta" | "caixinhas" | "resto";
  emDolar?: boolean;
}

/**
 * A RODA DE TINTAS DA ROSCA: os tokens de gráfico da casa, na posição do CADASTRO,
 * como a paleta de budgets faz ("o mesmo budget sai da mesma cor em todas as telas"):
 * mês trocando de valor não repinta conta nenhuma. As caixinhas sem endereço pegam o
 * passo seguinte da mesma roda; o resto do caixa é sempre neutro, porque "não
 * classificado" não é identidade de ninguém.
 */
const RODA_DA_ROSCA = [
  "hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-5))",
  "hsl(var(--chart-3))", "hsl(var(--chart-4))",
] as const;
const COR_RESTO_DO_CAIXA = "hsl(var(--muted-foreground) / .45)";

/**
 * Vizinhos que o validador de paleta reprovou NO TEMA CLARO, medidos com os tokens
 * resolvidos da casa (02/08): chart-2↔chart-3 (ΔE 5,1 sob deutan) e chart-1↔chart-4
 * (ΔE 2,4). A ordem por valor pode juntá-los no anel; esta passada os afasta SEM
 * repintar fatia nenhuma, e uma volta cobre os casos reais (meia dúzia de fatias).
 */
function afastarVizinhosCegos(anel: LinhaPatrimonio[]): LinhaPatrimonio[] {
  const dupla = (a: string, b: string, x: string, y: string) =>
    (a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x));
  const ruim = (a: string, b: string) =>
    dupla(a, b, "chart-2", "chart-3") || dupla(a, b, "chart-1", "chart-4");
  const lista = [...anel];
  for (let i = 0; i + 2 < lista.length; i++) {
    if (ruim(lista[i].cor, lista[i + 1].cor)) {
      [lista[i + 1], lista[i + 2]] = [lista[i + 2], lista[i + 1]];
    }
  }
  // o anel fecha: a última fatia é vizinha da primeira
  const n = lista.length;
  if (n > 2 && ruim(lista[n - 1].cor, lista[0].cor)) {
    [lista[n - 1], lista[n - 2]] = [lista[n - 2], lista[n - 1]];
  }
  return lista;
}

/** O selo de cada linha: a marca da conta, o cofrinho das caixinhas ou a interrogação
 *  do resto, no mesmo desenho que a tela de Patrimônio usa. */
function SeloDaLinha({ linha }: { linha: LinhaPatrimonio }) {
  if (linha.selo === "conta" && linha.conta) {
    return <SeloDaConta conta={linha.conta} tamanho={30}
      cor={linha.conta.tipo === "investimento" ? "hsl(var(--accent2))" : "hsl(var(--primary))"} />;
  }
  const Icone = linha.selo === "caixinhas" ? PiggyBank : HelpCircle;
  const cor = linha.selo === "caixinhas" ? "hsl(var(--accent2))" : "hsl(var(--muted-foreground))";
  return (
    <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full"
      style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}>
      <Icone size={17} aria-hidden />
    </span>
  );
}

/**
 * O PALCO DO PATRIMONIO (PA-B2, redesenhado na RD de 02/08): a ROSCA de
 * representatividade que ele pediu ("um gráfico de pizza mostrando a
 * representatividade"), na MESMA gramática do donut da tela Budgets (`arcosDonut`,
 * varredura de entrada, tooltip da casa), com a lista de contas como legenda: selo do
 * banco, saldo na moeda própria e a fração do todo. Tudo vem de `totaisDoPatrimonio`:
 * a TV e a tela de Patrimônio dizem sempre o mesmo número, e o slide não soma nada.
 *
 * HONESTIDADES DE PALCO:
 * - fatia é PARCELA DO CONVERTIDO: conta em dólar entra pela cotação do mês, recorte
 *   de caixinha nunca entra de novo, e as caixinhas sem endereço são fatia própria;
 * - sem cotação NÃO EXISTE base comum: a rosca nem desenha (a fração seria inventada)
 *   e a lista continua com os selos, cada conta na moeda dela;
 * - o resto do caixa positivo é fatia NEUTRA (não é identidade); negativo não cabe em
 *   rosca nenhuma, então a rosca sai de cena e a linha explica o sinal, como na tela;
 * - conta que é recorte da Principal aparece na lista SEM fração: o dinheiro dela já
 *   está na fatia do caixa, e fatia dupla era exatamente o erro que a spec proibiu.
 */
function PatrimonioPalco({ totais, desde }: {
  totais: TotaisPatrimonio; desde: (mi: number) => string;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const comSaldo = totais.contas.filter(c => c.saldo);
  // o resto do caixa entra na TV pelo MESMO motivo da tela: sem ele as linhas param de
  // fechar no total em reais, e quem olha o slide fecha a conta de cabeça
  const resto = totais.restoDoCaixa === undefined ? null : restoDoSaldo(totais.restoDoCaixa);

  // no arranjo com a Conta Principal na lista, a corrente cadastrada em real é RECORTE
  // dela (`recorteDasCorrentes`): linha sim, fatia não
  const recortada = (c: ContaNoPatrimonio) =>
    totais.restoDoCaixa === undefined && !c.conta.principal
    && c.conta.tipo === "corrente" && c.conta.moeda !== "USD";

  const notaDa = (c: ContaNoPatrimonio) => [
    c.conta.tipo === "investimento" ? "investimento" : "corrente",
    // NA TV TAMBEM SE DIZ DE ONDE VEIO O NUMERO: extrato digitado e fato, o esperado
    // e conta do app. Sem o rotulo, calculo com cara de extrato engana os dois.
    c.saldo?.origem === "esperado" ? "o que já foi lançado" : "",
    c.saldo && c.saldo.origem === "informado" && !c.saldo.doMes
      ? `saldo de ${desde(c.saldo.mi)}, informado no fechamento` : "",
    recortada(c) ? "já dentro do caixa da Principal, contada uma vez só" : "",
    c.emCaixinhas > 0 ? `${fmtBRL(c.emCaixinhas)} desse saldo já é caixinha` : "",
  ].filter(Boolean).join(" · ");

  const cotacao = totais.cotacao;
  const fatias: LinhaPatrimonio[] = [];
  const soLeitura: LinhaPatrimonio[] = [];
  comSaldo.forEach(c => {
    const i = totais.contas.findIndex(t => t.conta.id === c.conta.id);
    const linha: LinhaPatrimonio = {
      chave: c.conta.id,
      rotulo: c.conta.nome,
      cor: RODA_DA_ROSCA[i % RODA_DA_ROSCA.length],
      valorProprio: c.conta.moeda === "USD" ? fmtUSD(c.saldo!.saldo) : fmtBRL(c.saldo!.saldo),
      nota: notaDa(c),
      conta: c.conta,
      selo: "conta",
      emDolar: c.conta.moeda === "USD",
    };
    const convertida = c.conta.moeda === "USD"
      ? (cotacao != null ? c.saldo!.saldo * cotacao : null)
      : c.saldo!.saldo;
    if (recortada(c) || convertida == null || convertida <= 0) soLeitura.push(linha);
    else fatias.push({ ...linha, valor: convertida });
  });
  fatias.sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0));

  // as duas rubricas que não são conta ficam no fim do anel, sempre na mesma ordem
  if (totais.caixinhasForaDasContas > 0) {
    fatias.push({
      chave: "caixinhas", rotulo: "Caixinhas sem endereço",
      valor: totais.caixinhasForaDasContas, cor: "hsl(var(--chart-3))",
      valorProprio: fmtBRL(totais.caixinhasForaDasContas),
      nota: "guardado que ainda não diz em qual conta mora", selo: "caixinhas",
    });
  }
  if (resto?.visivel) {
    const linhaResto: LinhaPatrimonio = {
      chave: "resto", rotulo: resto.rotulo, cor: COR_RESTO_DO_CAIXA,
      valorProprio: fmtBRL(totais.restoDoCaixa!),
      // miudeza do slide (auditoria de 01/08): "a mais nas contas" com valor negativo
      // confundia na TV. A frase diz o que o sinal faz, em uma linha.
      nota: resto.aMais
        ? "os extratos informados passam o calculado; o sinal desconta para a soma fechar"
        : "parte do caixa que ainda não diz de qual conta é",
      selo: "resto",
    };
    if (totais.restoDoCaixa! > 0) fatias.push({ ...linhaResto, valor: totais.restoDoCaixa! });
    else soLeitura.push(linhaResto);
  }

  // a rosca só desenha quando as fatias FECHAM no convertido ao meio centavo: fração
  // sobre outra base seria um percentual inventado na frente dos dois
  const somaDasFatias = fatias.reduce((s, f) => s + (f.valor ?? 0), 0);
  const temRosca = totais.convertido != null && fatias.length > 0
    && Math.abs(somaDasFatias - totais.convertido) < 0.005;
  const anel = temRosca ? afastarVizinhosCegos(fatias) : fatias;
  const arcos = arcosDonut(anel.map(f => f.valor ?? 0));
  const pctDe = (f: number) => `${(f * 100).toFixed(f < 0.1 ? 1 : 0)}%`;
  const linhas = [...anel, ...soLeitura];
  const circunferencia = 2 * Math.PI * RAIO_DONUT;
  // a varredura da rosca, na mesma gramática de entrada do donut de Budgets
  const anim = useDesenhoDeEntrada(anel.map(f => f.chave + (f.valor ?? 0)).join("|"));

  if (!comSaldo.length) {
    return (
      <div className="grid min-h-[300px] place-items-center text-center">
        <p className="max-w-[560px] text-[18px] text-muted-foreground md:text-[22px]">
          Nenhum saldo informado ainda. No fechamento do mês o app pergunta o saldo de cada conta,
          e este slide passa a mostrar quanto você tem parado.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5 py-2">
      {temRosca && (
        <>
          <svg viewBox="0 0 200 200" className="h-auto w-[210px] shrink-0 md:w-[280px]" role="img"
            aria-label="rosca da representatividade de cada conta no patrimônio convertido">
            <g transform="rotate(-90 100 100)">
              {anel.map((f, i) => (
                <circle
                  key={f.chave}
                  cx={100} cy={100} r={RAIO_DONUT}
                  strokeDashoffset={arcos[i].recuo.toFixed(2)}
                  style={{
                    fill: "none", stroke: f.cor, strokeWidth: ESPESSURA_DONUT, cursor: "crosshair",
                    opacity: indice != null && indice !== i ? 0.45 : 1,
                    ...estiloVarredura(anim, arcos[i].comprimento, circunferencia, i),
                  }}
                  onMouseMove={aoMover(i)}
                  onMouseLeave={aoSair}
                />
              ))}
            </g>
          </svg>
          <TooltipGrafico
            ponto={ponto}
            titulo={indice != null ? linhas[indice].rotulo : ""}
            itens={indice != null ? [
              { rotulo: "parte do patrimônio", valor: fmtBRL(linhas[indice].valor ?? 0), cor: linhas[indice].cor },
              { rotulo: "fatia do todo", valor: pctDe(arcos[indice].fracao) },
              ...(linhas[indice].emDolar
                ? [{ rotulo: "na moeda dela", valor: linhas[indice].valorProprio }]
                : []),
            ] : []} />
        </>
      )}

      <ul className="min-w-0 max-w-[720px] grow basis-[340px] space-y-3.5">
        {linhas.map((f, i) => {
          const comArco = temRosca && i < anel.length;
          return (
            <li key={f.chave}
              className="flex flex-wrap items-center gap-x-3 gap-y-0.5"
              style={{ opacity: comArco && indice != null && indice !== i ? 0.5 : 1 }}>
              {comArco && (
                <i className="h-3 w-3 shrink-0 rounded-sm" style={{ background: f.cor }} aria-hidden />
              )}
              <SeloDaLinha linha={f} />
              <span className="min-w-0 grow basis-40">
                <span className="flex flex-wrap items-baseline gap-x-2.5 text-[16px] font-semibold md:text-[19px]">
                  {f.rotulo}
                </span>
                {f.nota && (
                  <span className="block txt-corpo font-normal leading-snug text-muted-foreground md:text-[14.5px]">
                    {f.nota}
                  </span>
                )}
              </span>
              <span className="nums shrink-0 font-display text-[20px] font-bold md:text-[24px]">
                {f.valorProprio}
              </span>
              {comArco && (
                <span className="nums w-14 shrink-0 text-right text-[15px] font-semibold text-muted-foreground md:text-[17px]">
                  {pctDe(arcos[i].fracao)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Barras de progresso grandes das caixinhas: nome + % + sugestao mensal.
 *  Pote nao tem barra nem sugestao: aparece com o saldo acumulado e o selo de pote. */
function MetasPalco({ itens }: {
  itens: { id: string; nome: string; emoji: string; guardado: number; alvo: number;
    pote: boolean; pct: number; sugestao: number; status: TomBadge }[];
}) {
  if (!itens.length) {
    return (
      <div className="grid min-h-[300px] place-items-center text-center">
        <p className="max-w-[560px] text-[18px] text-muted-foreground md:text-[22px]">
          Nenhuma caixinha criada ainda: escolha a primeira meta do plano.
        </p>
      </div>
    );
  }
  const COR: Record<string, string> = {
    concluida: "hsl(var(--primary))",
    esperando: "hsl(var(--primary))",
    "no-ritmo": "hsl(var(--positive))",
    atrasado: "hsl(var(--warning))",
  };
  return (
    <div className="space-y-4 py-1">
      {itens.map(m => {
        const cor = COR[m.status] ?? "hsl(var(--primary))";
        if (m.pote) {
          return (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
              <span className="flex items-center gap-2.5 text-[16px] font-semibold md:text-[19px]">
                <EmojiChip emoji={m.emoji} tamanho={30} />
                {m.nome}
                <span className="rounded-full px-2 py-0.5 txt-secundario font-medium"
                  style={{ background: "hsl(var(--positive) / .15)", color: "hsl(var(--positive))" }}>
                  pote de patrimônio
                </span>
              </span>
              <span className="nums font-display text-[20px] font-bold md:text-[24px]">
                {fmtBRL(m.guardado)}
              </span>
            </div>
          );
        }
        return (
          <div key={m.id}>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="flex items-center gap-2.5 text-[16px] font-semibold md:text-[19px]">
                <EmojiChip emoji={m.emoji} tamanho={30} />
                {m.nome}
                <Badge tone={m.status} />
              </span>
              <span className="nums text-[14px] text-muted-foreground md:text-[16px]">
                {fmtBRL(m.guardado)} de {fmtBRL(m.alvo)} · sugestão{" "}
                <b className="text-foreground">{fmtBRL(m.sugestao)}/mês</b>
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-4 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${Math.max(m.pct * 100, 2)}%`, background: cor }} />
              </div>
              <span className="nums w-[68px] shrink-0 text-right font-display text-[20px] font-bold md:text-[24px]"
                style={{ color: cor }}>
                {Math.round(m.pct * 100)}%
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
