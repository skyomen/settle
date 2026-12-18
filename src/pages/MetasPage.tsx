// Caixinhas (pele RV-F3A, 1:1 com a referencia): hero "total guardado do plano"
// com halo magenta, cards de meta/pote com a tinta da caixinha (emoji-badge
// tingido, barra gradient com marco de 50%, projecao "nesse ritmo"), historico
// com chip por tipo, rodada de rendimentos com cerimonia e confete contido nos
// marcos de 50% e 100%. Desde 01/08 os movimentos do card (aporte, rendimento,
// resgate) abrem no DialogoDaCasa com a mesma gramatica dos dialogos do
// patrimonio, em vez do mini-form embutido. A logica e a mesma de sempre:
// movimentos com efeito de caixa, saldo composto, pote sem alvo, Desfazer.

import { CSSProperties, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Archive, ArchiveRestore, ArrowDownLeft, ArrowUpRight, Coins, History, Pencil,
  PiggyBank, Plus, Sparkles, Target, TrendingUp, Trash2, Wallet,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  dataCurta as dataExtrato, fmtBRL, fmtBRLcent, guardadoPorMeta, mediaSobra12, mesIndexHoje, mesLabel, mesLongo,
} from "@/lib/outliers";
import {
  alvoDaMeta, deltaDoMovimento, ehPote, movimentosDa, nomeDaMetaDoMovimento, tipoDoMovimento,
  saldoDaCaixinhaNaData, totaisDaCaixinha, TotaisCaixinha,
} from "@/lib/caixinhas";
import { contasCorrentes } from "@/lib/contas";
import { contasDoEstado } from "@/lib/patrimonio";
import { hojeISO } from "@/lib/avulsas";
import { Aporte, Conta, Meta, TipoMovimento } from "@/types/outliers";
import { Badge, Bloco } from "@/components/outliers/primitives";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { seguirCursor } from "@/components/outliers/useDesenhoDeEntrada";
import InputMoeda from "@/components/outliers/InputMoeda";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa, DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { CaixinhasCelular, type CaixinhaCelular } from "@/components/caixinhas/CaixinhasCelular";
import type { Dica } from "@/lib/outliers";

/** Tons de Badge usados aqui: subconjunto de TomBadge. */
type StatusMeta = "esperando" | "no-ritmo" | "atrasado" | "concluida";

/** A tinta de identidade de cada caixinha, na ordem da referencia. */
const TINTS = ["magenta", "cyan", "violet", "amber", "teal", "coral", "rose", "lime"] as const;
const tintDe = (i: number) => TINTS[i % TINTS.length];

interface MetaCalc {
  meta: Meta;
  pote: boolean;
  guardado: number;
  totais: TotaisCaixinha;
  alvo: number;
  falta: number;
  pct: number;
  sugestao: number;
  prazo: number;
  /** aportes / meses decorridos desde o mes 0 do app */
  aporteMedio: number;
  status: StatusMeta;
  /** tinta visual estavel: a posicao da caixinha em estado.metas */
  tint: string;
  /** "nesse ritmo": quando a meta chega ao alvo mantendo o aporte medio real */
  projecao: string | null;
}

const ROTULO_MOVIMENTO: Record<TipoMovimento, string> = {
  aporte: "aporte", rendimento: "rendimento", resgate: "resgate",
};

const TITULO_MOVIMENTO: Record<TipoMovimento, string> = {
  aporte: "Aporte", rendimento: "Rendimento", resgate: "Resgate",
};

const dataCurta = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

// ---------- a conta de origem do movimento (pedido dele, 23/08) ----------

/** Um pedaço do movimento: quanto saiu (ou caiu) e de qual conta. Sem conta = legado. */
type ParteDoMovimento = { valor: number; conta?: string };

/** Valor-sentinela do chip "Dividir entre as contas": nunca chega ao estado. */
const DIVIDIR = "dividir";

const CHIP_ORIGEM =
  "rounded-full border border-border bg-card-elevated px-3 py-1.5 txt-corpo font-medium " +
  "transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_ORIGEM_ATIVO = "border-primary/40 bg-primary/15 text-primary hover:bg-primary/20";

/** A pergunta certa por tipo: aporte SAI de uma conta, resgate CAI numa conta. */
const PERGUNTA_ORIGEM: Record<Exclude<TipoMovimento, "rendimento">, string> = {
  aporte: "De qual conta saiu",
  resgate: "Em qual conta caiu",
};

/**
 * As partes prontas para gravar, dadas as escolhas do formulário. Vazia = não dá para
 * salvar ainda, e é assim que o botão trava: com contas cadastradas, movimento sem
 * conta não nasce mais ("para não ficar com lançamento sem lançar", 23/08).
 */
function partesDoFormulario(
  pergunta: boolean, origem: string, valor: number | null,
  contas: Conta[], partes: Record<string, number | null>,
): ParteDoMovimento[] {
  if (!pergunta) return (valor ?? 0) > 0 ? [{ valor: valor as number }] : [];
  if (origem === DIVIDIR) {
    return contas
      .filter(c => (partes[c.id] ?? 0) > 0)
      .map(c => ({ valor: partes[c.id] as number, conta: c.id }));
  }
  return (valor ?? 0) > 0 && origem !== "" ? [{ valor: valor as number, conta: origem }] : [];
}

/**
 * O bloco da origem, o MESMO nos dois formulários (o do card e o Registrar aporte
 * global): chips de rádio com as contas correntes da divisão e, havendo mais de uma, o
 * "Dividir entre as contas", que troca o valor único por um campo por conta. Escrito
 * uma vez (§4): duas cópias desta regra seriam duas verdades sobre de onde sai dinheiro.
 */
function OrigemDoMovimento({ tipo, contas, origem, aoEscolher, partes, aoMudarParte, total }: {
  tipo: Exclude<TipoMovimento, "rendimento">;
  contas: Conta[];
  origem: string;
  aoEscolher: (v: string) => void;
  partes: Record<string, number | null>;
  aoMudarParte: (contaId: string, v: number | null) => void;
  total: number;
}) {
  const dividindo = origem === DIVIDIR;
  return (
    <div className="grid gap-1.5">
      <span className="eyebrow">{PERGUNTA_ORIGEM[tipo]}</span>
      <div role="radiogroup" aria-label={PERGUNTA_ORIGEM[tipo]} className="flex flex-wrap gap-1.5">
        {contas.map(c => (
          <button key={c.id} type="button" role="radio" aria-checked={origem === c.id}
            onClick={() => aoEscolher(c.id)}
            className={cn(CHIP_ORIGEM, origem === c.id && CHIP_ORIGEM_ATIVO)}>
            {c.nome}
          </button>
        ))}
        {contas.length > 1 && (
          <button type="button" role="radio" aria-checked={dividindo}
            onClick={() => aoEscolher(DIVIDIR)}
            className={cn(CHIP_ORIGEM, dividindo && CHIP_ORIGEM_ATIVO)}>
            Dividir entre as contas
          </button>
        )}
      </div>

      {dividindo ? (
        <div className="mt-1 grid gap-2">
          {contas.map(c => (
            <div key={c.id} className="flex items-center justify-between gap-3">
              <Label htmlFor={`mov-parte-${c.id}`} className="min-w-0 truncate">
                Parte da {c.nome} (R$)
              </Label>
              <InputMoeda id={`mov-parte-${c.id}`} className="h-9 w-[140px] shrink-0 text-right"
                valor={partes[c.id] ?? null}
                aoMudar={(v) => aoMudarParte(c.id, v)} />
            </div>
          ))}
          <p className="nums txt-secundario text-muted-foreground">
            as partes somam <b className="text-foreground">{fmtBRL(total)}</b>; parte em branco é pulada
          </p>
        </div>
      ) : origem === "" ? (
        <p className="txt-secundario text-muted-foreground">
          diga a conta e o extrato dela passa a contar este dinheiro
        </p>
      ) : null}
    </div>
  );
}

/** "28 de jul." vira "28 de jul": o ponto da abreviacao nao pode encostar no da frase. */
const dataNaFrase = (iso: string) => dataCurta(iso).replace(/\.$/, "");

/** Chip do tipo de movimento, 1:1 com a referencia: aporte lime, rendimento ciano,
 *  resgate ambar. Nunca vermelho: resgate nao e erro, e dinheiro voltando. */
const ESTILO_MOVIMENTO: Record<TipoMovimento, { Icone: typeof TrendingUp; cls: string }> = {
  aporte: { Icone: ArrowDownLeft, cls: "text-primary bg-primary/10 border-primary/25" },
  rendimento: {
    Icone: TrendingUp,
    cls: "text-[hsl(var(--rendimento-fg))] bg-[hsl(var(--tint-cyan)/0.1)] border-[hsl(var(--tint-cyan)/0.25)]",
  },
  resgate: { Icone: ArrowUpRight, cls: "text-warning-fg bg-warning/10 border-warning/25" },
};

function ChipMovimento({ tipo }: { tipo: TipoMovimento }) {
  const { Icone, cls } = ESTILO_MOVIMENTO[tipo];
  return (
    <span className={cn(
      "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 txt-micro font-medium",
      cls,
    )}>
      <Icone className="h-2.5 w-2.5" strokeWidth={2} aria-hidden /> {ROTULO_MOVIMENTO[tipo]}
    </span>
  );
}

/** Confete contido no card (tokens confetti da F1): dispara ao cruzar 50% ou 100%. */
/**
 * O marco que o movimento cruza, para a cerimônia: 100 quando a meta chega ao alvo, 50
 * quando passa da metade, null fora disso (pote não tem marco). Dividido, o que conta é
 * o TOTAL: é ele que move o guardado. Uma regra só para o card e para o celular.
 */
function marcoCruzado(c: Pick<MetaCalc, "pote" | "alvo" | "guardado">, tipo: TipoMovimento, total: number): 50 | 100 | null {
  if (c.pote || c.alvo <= 0) return null;
  const delta = tipo === "resgate" ? -total : total;
  const antes = c.guardado / c.alvo;
  const depois = (c.guardado + delta) / c.alvo;
  if (antes < 1 && depois >= 1) return 100;
  if (antes < 0.5 && depois >= 0.5) return 50;
  return null;
}

function Confete({ gatilho }: { gatilho: number }) {
  if (!gatilho) return null;
  const pecas = Array.from({ length: 14 });
  const cores = [
    "hsl(var(--primary))", "hsl(var(--accent2))", "hsl(var(--primary-glow))", "hsl(var(--warning))",
  ];
  return (
    <div key={gatilho} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden>
      {pecas.map((_, i) => {
        const angulo = (i / pecas.length) * Math.PI * 2;
        const dist = 60 + Math.random() * 40;
        return (
          <span
            key={i}
            className="confetti-piece"
            style={{
              left: "50%", top: "40%",
              background: cores[i % cores.length],
              transform: `rotate(${Math.random() * 360}deg)`,
              "--dx": `${Math.cos(angulo) * dist}px`,
              "--dy": `${Math.sin(angulo) * dist}px`,
              animationDelay: `${i * 20}ms`,
            } as CSSProperties}
          />
        );
      })}
    </div>
  );
}

export default function MetasPage() {
  const {
    estado, mesSel, upsertMeta, removerMeta, restaurarMeta, addMovimentos, removerMovimento,
    restaurarMovimento, definirContaDoMovimento,
  } = useOutliers();

  const [aporteAberto, setAporteAberto] = useState(false);
  const [rendAberto, setRendAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Meta | null>(null);
  const [aRemover, setARemover] = useState<Meta | null>(null);
  const [movARemover, setMovARemover] = useState<Aporte | null>(null);
  /** mini-form aberto num card: qual caixinha e qual tipo de movimento */
  const [acaoCard, setAcaoCard] = useState<{ metaId: string; tipo: TipoMovimento } | null>(null);

  /**
   * As contas que podem ser o endereço de uma caixinha. A Conta Principal fica DE FORA,
   * e é decisão dele de 31/07: o dinheiro da caixinha sempre saiu da conta corrente, e
   * oferecê-la seria oferecer a mentira de que ele não saiu.
   */
  const contasDaCaixinha = useMemo(
    () => contasDoEstado(estado).filter(c => !c.principal),
    [estado],
  );

  /**
   * As contas de onde um aporte pode SAIR (e onde um resgate cai): as correntes da
   * divisão do saldo, as mesmas de `saldoPorConta`. Existindo alguma, aporte e resgate
   * passam a declarar a origem (23/08); sem cadastro, os formulários seguem como sempre.
   * Não confundir com `contasDaCaixinha` acima, que é o ENDEREÇO onde a caixinha mora.
   */
  const contasDeOrigem = useMemo(() => contasCorrentes(estado), [estado]);

  /** movimento antigo com o selo "sem conta" esperando o clique que aponta a conta */
  const [apontando, setApontando] = useState<Aporte | null>(null);

  const nomeDaContaDe = (m: Aporte) => contasDeOrigem.find(c => c.id === m.conta)?.nome;
  const celular = useIsMobile();

  const metas: MetaCalc[] = useMemo(() => {
    const guardado = guardadoPorMeta(estado);
    // meses decorridos desde o mes 0 do app: base honesta do aporte medio real
    const hoje = mesIndexHoje(estado) ?? mesSel;
    const decorridos = Math.max(hoje, 1);
    return estado.metas
      .map((m, i) => {
        const alvo = alvoDaMeta(m);
        const pote = ehPote(m);
        const g = (guardado[m.nome] ?? 0) + (guardado[m.id] ?? 0);
        const totais = totaisDaCaixinha(estado, m);
        const falta = Math.max(alvo - g, 0);
        const prazo = m.concluirAte ?? estado.config.totalMeses - 1;
        const sugestao = pote ? 0 : falta / Math.max(prazo - mesSel, 1);
        const aporteMedio = g / decorridos;
        // Caixinha sem nenhum aporte nao esta atrasada: ninguem falhou, ela so
        // ainda nao comecou. "Atrasado" exige aporte feito E ritmo abaixo de 90%.
        const status: StatusMeta = !pote && g >= alvo
          ? "concluida"
          : g <= 0
            ? "esperando"
            : aporteMedio >= sugestao * 0.9 ? "no-ritmo" : "atrasado";
        // "nesse ritmo": mantendo o aporte medio, em que mes a meta fecha
        let projecao: string | null = null;
        if (!pote && g > 0 && g < alvo && aporteMedio > 0) {
          const chegaIdx = hoje + Math.ceil(falta / aporteMedio);
          projecao = chegaIdx <= estado.config.totalMeses - 1
            ? `chega em ${mesLabel(estado, chegaIdx)}`
            : "passa do horizonte do plano";
        }
        return {
          meta: m,
          pote,
          guardado: g,
          totais,
          alvo,
          falta,
          pct: alvo > 0 ? Math.max(0, Math.min(g / alvo, 1)) : 0,
          sugestao,
          prazo,
          aporteMedio,
          status,
          tint: tintDe(i),
          projecao,
        };
      })
      // potes por ultimo: quem tem prazo aparece primeiro, ordenado pelo prazo
      .sort((a, b) => Number(a.pote) - Number(b.pote) || a.prazo - b.prazo);
  }, [estado, mesSel]);

  const capacidade = useMemo(() => Math.max(mediaSobra12(estado, mesSel), 0), [estado, mesSel]);
  const ativas = metas.filter(m => !m.meta.arquivada);
  const arquivadas = metas.filter(m => m.meta.arquivada);
  const somaSugestoes = ativas.reduce((s, m) => s + m.sugestao, 0);
  const apertado = somaSugestoes > capacidade;
  const usoPct = capacidade > 0 ? Math.min(somaSugestoes / capacidade, 1) : 1;

  const ultimosAportes = useMemo(
    () => estado.aportes.filter(a => tipoDoMovimento(a) === "aporte").reverse().slice(0, 6),
    [estado],
  );
  const nAportes = useMemo(
    () => estado.aportes.filter(a => tipoDoMovimento(a) === "aporte").length,
    [estado],
  );
  const totalGuardado = metas.reduce((s, m) => s + m.guardado, 0);
  const totalAportado = metas.reduce((s, m) => s + m.totais.aportado - m.totais.resgatado, 0);
  const totalRendido = metas.reduce((s, m) => s + m.totais.rendido, 0);
  const totalFalta = ativas.reduce((s, m) => s + m.falta, 0);
  const metasComAlvo = ativas.filter(m => !m.pote);
  const potes = ativas.filter(m => m.pote);

  const novaMeta = () =>
    setEmEdicao({
      id: "meta-" + Date.now(),
      emoji: "🎯",
      nome: "",
      alvo: 0,
      concluirAte: Math.min(mesSel + 12, estado.config.totalMeses - 1),
      fonte: "",
    });

  const registrarMovimento = (
    meta: Meta, tipo: TipoMovimento, partes: ParteDoMovimento[], data: string,
  ) => {
    // O lote é atômico: um resgate dividido não pode gravar só a primeira conta.
    const resultado = addMovimentos(partes.map(p => ({
      meta: meta.id, tipo, valor: p.valor, data, caixa: tipo !== "rendimento",
      ...(p.conta ? { conta: p.conta } : {}),
    })));
    if (!resultado.ok) return resultado.erro ?? "Não foi possível registrar o movimento.";
    setAcaoCard(null);
    const total = partes.reduce((s, p) => s + p.valor, 0);
    const nomes = partes
      .map(p => contasDeOrigem.find(c => c.id === p.conta)?.nome)
      .filter((n): n is string => !!n);
    const em = tipo === "resgate" ? "de" : "em";
    toast.success(`${TITULO_MOVIMENTO[tipo]} de ${fmtBRL(total)} ${em} ${meta.nome}`, {
      description: tipo === "rendimento"
        ? "o saldo cresce sem mexer no caixa do plano"
        : nomes.length > 1
          ? `dividido: ${partes.map((p, i) => `${fmtBRL(p.valor)} pela ${nomes[i]}`).join(" e ")}`
          : tipo === "resgate"
            ? `o dinheiro volta para a ${nomes[0] ?? "conta"} na data registrada`
            : `sai da ${nomes[0] ?? "conta"} na data registrada`,
    });
  };

  const tipoRem = movARemover ? tipoDoMovimento(movARemover) : "aporte";
  // movimento novo grava o ID da meta (P0-2): o que se mostra é sempre o nome resolvido
  const nomeRem = movARemover ? nomeDaMetaDoMovimento(estado, movARemover) : "";
  const vaiArquivar = !!aRemover && movimentosDa(estado, aRemover).length > 0;
  const desenharCaixinha = (calc: MetaCalc, indice: number) => (
    <CardCaixinha
      key={calc.meta.id} calc={calc} indice={indice}
      movimentos={movimentosDa(estado, calc.meta)}
      acaoAberta={acaoCard?.metaId === calc.meta.id ? acaoCard.tipo : null}
      aoAbrirAcao={tipo => setAcaoCard(tipo ? { metaId: calc.meta.id, tipo } : null)}
      aoConfirmarAcao={(tipo, partes, data) => registrarMovimento(calc.meta, tipo, partes, data)}
      contasDeOrigem={contasDeOrigem} contaDe={nomeDaContaDe} aoApontarConta={setApontando}
      aoEditar={() => setEmEdicao(calc.meta)} aoRemover={() => setARemover(calc.meta)}
      aoRestaurar={() => restaurarMeta(calc.meta.id)} aoExcluirMovimento={setMovARemover}
      rotuloMes={mi => mesLabel(estado, mi)}
    />
  );

  // ---- o celular (Fase 1b, 12/12): a mesma conta, desenhada em CaixinhasCelular ----
  const semContaNo = (m: Aporte) => m.caixa === true && contasDeOrigem.length > 0 && !nomeDaContaDe(m);
  const caixinhasCelular: CaixinhaCelular[] = metas.map(c => ({
    id: c.meta.id, emoji: c.meta.emoji, nome: c.meta.nome, tint: c.tint, pote: c.pote,
    arquivada: !!c.meta.arquivada, guardado: c.guardado, alvo: c.alvo, falta: c.falta,
    sugestao: c.sugestao, prazoRotulo: mesLabel(estado, c.prazo), status: c.status,
    projecao: c.projecao, fonte: c.meta.fonte || undefined,
    aportado: c.totais.aportado, rendido: c.totais.rendido, resgatado: c.totais.resgatado,
    movimentos: movimentosDa(estado, c.meta).map(m => ({
      id: m.id, data: dataExtrato(m.data), tipo: tipoDoMovimento(m), valor: deltaDoMovimento(m),
      conta: m.caixa === true && contasDeOrigem.length > 0 ? nomeDaContaDe(m) : undefined,
      semConta: semContaNo(m),
    })),
  }));
  const dicasCelular: Dica[] = [
    ...(apertado && capacidade > 0 ? [{
      id: "apertado", tone: "atencao" as const,
      texto: `O plano pede ${fmtBRL(somaSugestoes - capacidade)} a mais do que sobra por mês`,
      detalhe: "Priorizem na reunião: adiar um prazo ou baixar um alvo recoloca as contas no lugar.",
    }] : []),
    ...metasComAlvo.filter(c => c.status === "atrasado").map(c => ({
      id: `ritmo-${c.meta.id}`, tone: "atencao" as const,
      texto: `${c.meta.nome} está abaixo do ritmo`,
      detalhe: `precisa de ${fmtBRL(c.sugestao)} por mês até ${mesLabel(estado, c.prazo)}; o ritmo real está em ${fmtBRL(c.aporteMedio)} por mês`,
    })),
    ...metasComAlvo.filter(c => c.status === "concluida").map(c => ({
      id: `batida-${c.meta.id}`, tone: "boa" as const,
      texto: `${c.meta.nome} bateu o alvo de ${fmtBRL(c.alvo)}`,
      detalhe: "nada mais a guardar nela; o que entrar daqui em diante é folga",
    })),
  ];
  const metaPorId = (id: string) => estado.metas.find(m => m.id === id);
  const movPorId = (id: string) => estado.aportes.find(a => a.id === id);
  const calcCelular = acaoCard ? metas.find(c => c.meta.id === acaoCard.metaId) : undefined;

  return (
    <div className="space-y-6">
      {celular ? (
        <CaixinhasCelular
          caixinhas={caixinhasCelular}
          totalGuardado={totalGuardado} totalAportado={totalAportado} totalRendido={totalRendido}
          totalFalta={totalFalta} nAportes={nAportes}
          capacidade={capacidade}
          capacidadePeriodo={`${mesLabel(estado, mesSel)} a ${mesLabel(estado, Math.min(mesSel + 11, estado.config.totalMeses - 1))}`}
          ultimosAportes={ultimosAportes.map(a => ({
            id: a.id, caixinha: nomeDaMetaDoMovimento(estado, a),
            detalhe: [dataExtrato(a.data), a.quem, nomeDaContaDe(a)].filter(Boolean).join(" · "),
            valor: a.valor, semConta: semContaNo(a),
          }))}
          dicas={dicasCelular}
          aoNova={novaMeta}
          aoRegistrarAporte={() => setAporteAberto(true)}
          aoRendimentos={() => setRendAberto(true)}
          aoMovimento={(metaId, tipo) => setAcaoCard({ metaId, tipo })}
          aoEditar={id => { const m = metaPorId(id); if (m) setEmEdicao(m); }}
          aoRemover={id => { const m = metaPorId(id); if (m) setARemover(m); }}
          aoRestaurar={restaurarMeta}
          aoExcluirMovimento={id => { const a = movPorId(id); if (a) setMovARemover(a); }}
          aoApontarConta={id => { const a = movPorId(id); if (a) setApontando(a); }}
        />
      ) : (<>
      {/* Cabecalho: eyebrow do ato + titulo em display + acoes da tela */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="eyebrow mb-1">Sonhar</div>
          <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">Caixinhas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            metas com alvo e potes de patrimônio, cada uma com sua personalidade.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setRendAberto(true)}
            disabled={ativas.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card-elevated px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4 text-accent2" aria-hidden /> Registrar rendimentos do mês
          </button>
          <button
            onClick={() => setAporteAberto(true)}
            disabled={ativas.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card-elevated px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
          >
            <PiggyBank className="h-4 w-4" aria-hidden /> Registrar aporte
          </button>
          <button
            onClick={novaMeta}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-gradient px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] active:scale-95"
          >
            <Plus className="h-4 w-4" aria-hidden /> Nova caixinha
          </button>
        </div>
      </div>

      {/* Hero total: o numero-estrela da tela, com o halo magenta da celebracao */}
      <div className="surface tint-halo relative overflow-hidden p-6 md:p-8"
        style={{ "--tint": "var(--tint-magenta)" } as CSSProperties}>
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="eyebrow mb-1">total guardado do plano</div>
            <NumeroQueConta valor={totalGuardado}
              className="block font-display text-5xl font-bold leading-none tracking-tight md:text-6xl" />
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Wallet className="h-3.5 w-3.5" aria-hidden /> aportado
                <span className="nums font-semibold text-foreground">{fmtBRL(totalAportado)}</span>
              </span>
              {totalRendido > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[hsl(var(--rendimento-fg))]">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden /> rendimento
                  <span className="nums font-semibold">{fmtBRL(totalRendido, true)}</span>
                </span>
              )}
              {totalFalta > 0 && (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Target className="h-3.5 w-3.5" aria-hidden /> falta guardar
                  <span className="nums font-semibold text-foreground">{fmtBRL(totalFalta)}</span>
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 txt-corpo text-muted-foreground">
              <History className="h-3 w-3" aria-hidden />
              {nAportes} {nAportes === 1 ? "aporte registrado" : "aportes registrados"} até aqui
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm md:gap-4">
            <div className="min-w-[120px] rounded-xl border border-border bg-card-elevated px-4 py-3">
              <div className="eyebrow mb-0.5">metas</div>
              <div className="nums font-display text-2xl font-semibold">{metasComAlvo.length}</div>
              <div className="mt-0.5 txt-micro text-muted-foreground">com alvo definido</div>
            </div>
            <div className="min-w-[120px] rounded-xl border border-border bg-card-elevated px-4 py-3">
              <div className="eyebrow mb-0.5">potes</div>
              <div className="nums font-display text-2xl font-semibold">{potes.length}</div>
              <div className="mt-0.5 txt-micro text-muted-foreground">patrimônio livre</div>
            </div>
          </div>
        </div>
      </div>

      {/* Capacidade de aporte: quanto da sobra media as sugestoes consomem */}
      <div className="surface p-5">
        <div className="flex items-start gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px]"
            style={{
              background: apertado ? "hsl(var(--warning) / .15)" : "hsl(var(--positive) / .15)",
              color: apertado ? "hsl(var(--warning))" : "hsl(var(--positive))",
            }}>
            <Wallet className="h-4 w-4" aria-hidden />
          </span>
          <div className="txt-corpo text-muted-foreground">
            Capacidade de aporte do plano: sobra média dos 12 meses a partir de {mesLongo(estado, mesSel)}
          </div>
          <span className="ml-auto shrink-0">
            <Badge tone={apertado ? "apertado" : "no-ritmo"}>{apertado ? "Apertado" : "Cabe no plano"}</Badge>
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <NumeroQueConta valor={capacidade}
            className={cn("font-display text-4xl font-bold tracking-tight md:text-5xl",
              apertado ? "text-warning-fg" : "text-positive")} />
          <span className="nums txt-corpo text-muted-foreground">
            por mês · as sugestões pedem {fmtBRL(somaSugestoes)}
          </span>
        </div>

        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${(usoPct * 100).toFixed(1)}%`,
                background: apertado ? "hsl(var(--warning))" : "var(--gradient-brand)",
              }}
            />
          </div>
          <div className="mt-1.5 txt-corpo text-muted-foreground">
            {capacidade > 0
              ? `as caixinhas consomem ${Math.round((somaSugestoes / capacidade) * 100)}% da sobra média`
              : "sem sobra média positiva no horizonte: qualquer aporte sai do saldo acumulado"}
          </div>
        </div>

        {apertado && (
          <div
            className="mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 txt-corpo leading-relaxed"
            style={{ background: "hsl(var(--warning) / .10)", borderColor: "hsl(var(--warning) / .40)" }}
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning-fg" aria-hidden />
            <span className="text-muted-foreground">
              O plano pede {fmtBRL(somaSugestoes - capacidade)} a mais do que sobra por mês.{" "}
              <b className="text-foreground">Priorizem na reunião</b>: adiar um prazo ou baixar um alvo
              recoloca as contas no lugar.
            </span>
          </div>
        )}
      </div>

      {/* Grade de metas (com alvo e prazo) e de potes (patrimonio livre) */}
      {metasComAlvo.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="font-display text-lg font-semibold">Metas</h2>
            <span className="text-xs text-muted-foreground">com alvo e prazo</span>
          </div>
          {/* ultrawide ganha a 4ª coluna (item 1) em vez de esticar card */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {metasComAlvo.map(desenharCaixinha)}
          </div>
        </div>
      )}

      {potes.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="font-display text-lg font-semibold">Potes</h2>
            <span className="text-xs text-muted-foreground">patrimônio sem meta específica</span>
          </div>
          {/* ultrawide ganha a 4ª coluna (item 1) em vez de esticar card */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {potes.map((calc, i) => desenharCaixinha(calc, metasComAlvo.length + i))}
          </div>
        </div>
      )}

      {arquivadas.length > 0 && (
        <section aria-label="Caixinhas arquivadas">
          <h2 className="font-display text-lg font-semibold">Arquivadas</h2>
          <p className="mb-3 mt-1 txt-corpo text-muted-foreground">
            O dinheiro continua no patrimônio. Consulte o histórico, resgate ou reative a caixinha.
          </p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {arquivadas.map(desenharCaixinha)}
          </div>
        </section>
      )}

      {metas.length === 0 && (
        <div className="surface px-6 py-12 text-center">
          <p className="font-display text-[34px] font-bold leading-none tracking-tight text-muted-foreground/45 md:text-[46px]">
            nada guardado ainda
          </p>
          <p className="mx-auto mt-4 max-w-[46ch] txt-corpo leading-relaxed text-muted-foreground">
            Uma caixinha é um combinado com nome: <b className="text-foreground">quanto</b>,{" "}
            <b className="text-foreground">até quando</b> e de onde saiu esse número. Sem alvo ela vira
            um pote de patrimônio. O Settle cuida do resto: mostra quanto precisa por mês e avisa
            quando o ritmo cai.
          </p>
          <button
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-gradient px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] active:scale-95"
            onClick={novaMeta}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Criar a primeira caixinha
          </button>
        </div>
      )}

      {ultimosAportes.length > 0 && (
        <Bloco titulo="Últimos aportes" desc="o histórico que alimenta o guardado de cada caixinha"
          Icone={History} corIcone="hsl(var(--primary))">
          <ul className="divide-y divide-border">
            {ultimosAportes.map(a => (
              <li key={a.id} className="flex items-center justify-between gap-2.5 py-2 txt-corpo">
                <div className="min-w-0">
                  {/* o registro novo guarda o ID da meta (P0-2): o extrato mostra o nome resolvido */}
                  <div className="truncate">{nomeDaMetaDoMovimento(estado, a)}</div>
                  {/* sem quem guardou, a data fica sozinha: nada de "·" pendurado no vazio */}
                  <div className="nums txt-secundario text-muted-foreground">
                    {dataExtrato(a.data)}{a.quem ? ` · ${a.quem}` : ""}{nomeDaContaDe(a) ? ` · ${nomeDaContaDe(a)}` : ""}
                  </div>
                </div>
                {a.caixa === true && contasDeOrigem.length > 0 && !nomeDaContaDe(a) && (
                  <button type="button"
                    onClick={() => setApontando(a)}
                    aria-label={`dizer de qual conta saiu o aporte de ${dataExtrato(a.data)}`}
                    className="shrink-0 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 txt-micro font-medium text-warning-fg transition-colors hover:bg-warning/20">
                    sem conta
                  </button>
                )}
                <span className="nums shrink-0 font-semibold text-positive">{fmtBRL(a.valor, true)}</span>
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0"
                  aria-label={`Excluir o aporte de ${fmtBRL(a.valor)} em ${nomeDaMetaDoMovimento(estado, a)}`}
                  onClick={() => setMovARemover(a)}>
                  <Trash2 size={14} aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </Bloco>
      )}

      </>)}

      {/* no celular o movimento abre daqui (no computador, cada card abre o seu) */}
      {celular && acaoCard && calcCelular && (
        <DialogMovimento
          key={`${acaoCard.metaId}-${acaoCard.tipo}`}
          caixinha={calcCelular.meta}
          tipo={acaoCard.tipo}
          contas={contasDeOrigem}
          aoFechar={() => setAcaoCard(null)}
          aoConfirmar={(partes, data) => {
            const tipo = acaoCard.tipo;
            const erro = registrarMovimento(calcCelular.meta, tipo, partes, data);
            if (erro) return erro;
            const marco = marcoCruzado(calcCelular, tipo, partes.reduce((s, p) => s + p.valor, 0));
            if (marco) toast(marco === 100 ? "🎉 Meta conquistada!" : "✨ Marco de 50%!", { description: calcCelular.meta.nome });
          }}
        />
      )}

      <DialogAporte
        aberto={aporteAberto}
        aoFechar={() => setAporteAberto(false)}
        metas={ativas.map(c => c.meta)}
        contas={contasDeOrigem}
        aoSalvar={(a) => {
          const resultado = addMovimentos(a.partes.map(p => ({
            data: a.data, meta: estado.metas.find(m => m.nome === a.meta)?.id ?? a.meta,
            tipo: "aporte" as const, caixa: true, valor: p.valor,
            ...(a.quem ? { quem: a.quem } : {}),
            ...(p.conta ? { conta: p.conta } : {}),
          })));
          if (!resultado.ok) {
            toast.error("Aporte não registrado", { description: resultado.erro });
            return false;
          }
          setAporteAberto(false);
          const total = a.partes.reduce((s, p) => s + p.valor, 0);
          toast.success(`Aporte de ${fmtBRL(total)} em ${a.meta}`, {
            description: a.quem ? `registrado por ${a.quem}` : `registrado em ${dataNaFrase(a.data)}`,
          });
          return true;
        }}
      />

      <DialogRendimentos
        aberto={rendAberto}
        aoFechar={() => setRendAberto(false)}
        itens={ativas.map(c => ({
          meta: c.meta, saldo: c.guardado, tint: c.tint,
        }))}
        aoSalvar={(itens, data) => {
          const resultado = addMovimentos(itens.map(x => ({
            meta: x.meta.id, tipo: "rendimento" as const, valor: x.valor, data, caixa: false,
          })));
          if (!resultado.ok) {
            toast.error("Rendimentos não registrados", { description: resultado.erro });
            return;
          }
          setRendAberto(false);
          const total = itens.reduce((s, x) => s + x.valor, 0);
          toast.success(
            `${itens.length} ${itens.length === 1 ? "caixinha atualizada" : "caixinhas atualizadas"}, ${fmtBRL(total, true)} de rendimento`,
            { description: `registrado em ${dataNaFrase(data)}, sem mexer no caixa` },
          );
        }}
      />

      <DialogMeta
        meta={emEdicao}
        totalMeses={estado.config.totalMeses}
        contas={contasDaCaixinha}
        rotuloMes={(mi) => mesLabel(estado, mi)}
        aoFechar={() => setEmEdicao(null)}
        aoSalvar={(m) => {
          upsertMeta(m);
          setEmEdicao(null);
          toast.success(`Caixinha “${m.nome}” salva`);
        }}
      />

      {apontando && (
        <DialogContaDoMovimento
          movimento={apontando}
          contas={contasDeOrigem}
          aoFechar={() => setApontando(null)}
          aoSalvar={(conta) => {
            const resultado = definirContaDoMovimento(apontando.id, conta);
            if (!resultado.ok) {
              toast.error("Conta não alterada", { description: resultado.erro });
              return;
            }
            const nome = contasDeOrigem.find(c => c.id === conta)?.nome ?? "a conta";
            setApontando(null);
            toast.success(`Movimento apontado para a ${nome}`, {
              description: "o saldo daquela conta passa a contar este dinheiro",
            });
          }}
        />
      )}

      <AlertDialog open={!!aRemover} onOpenChange={(o) => !o && setARemover(null)}>
        <AlertaDaCasa marca="caixinhas">
          <AlertDialogHeader>
            <AlertDialogTitle>{vaiArquivar ? "Arquivar" : "Remover"} “{aRemover?.nome}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {vaiArquivar
                ? "A caixinha vai para Arquivadas. Saldo, nome e histórico continuam no patrimônio, sem devolver dinheiro ao caixa. Você pode consultar, resgatar ou reativar depois."
                : "Esta caixinha não tem movimentos registrados e será removida."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (aRemover) {
                  removerMeta(aRemover.id);
                  toast(`Caixinha “${aRemover.nome}” ${vaiArquivar ? "arquivada" : "removida"}`);
                }
                setARemover(null);
              }}
            >
              {vaiArquivar ? "Arquivar" : "Remover"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>

      {/* movimento lancado errado sai do historico e o saldo da caixinha recua junto */}
      <AlertDialog open={!!movARemover} onOpenChange={(o) => !o && setMovARemover(null)}>
        <AlertaDaCasa marca="caixinhas">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esse {ROTULO_MOVIMENTO[tipoRem]}?</AlertDialogTitle>
            <AlertDialogDescription>
              {movARemover
                ? tipoRem === "aporte"
                  ? `${fmtBRL(movARemover.valor)} em “${nomeRem}”, registrado ${movARemover.quem ? `por ${movARemover.quem} ` : ""}em ${dataNaFrase(movARemover.data)}. O guardado da caixinha volta atrás no mesmo valor.`
                  : tipoRem === "rendimento"
                    ? `${fmtBRL(movARemover.valor)} em “${nomeRem}”, registrado em ${dataNaFrase(movARemover.data)}. O saldo da caixinha desce no mesmo valor.`
                    : `${fmtBRL(movARemover.valor)} de “${nomeRem}”, registrado em ${dataNaFrase(movARemover.data)}. O saldo da caixinha sobe de volta no mesmo valor.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                const alvo = movARemover;
                if (!alvo) return;
                const resultado = removerMovimento(alvo.id);
                if (!resultado.ok) {
                  e.preventDefault();
                  toast.error("Movimento não excluído", { description: resultado.erro });
                  return;
                }
                setMovARemover(null);
                toast(`${TITULO_MOVIMENTO[tipoDoMovimento(alvo)]} de ${fmtBRL(alvo.valor)} excluído`, {
                  action: { label: "Desfazer", onClick: () => {
                    const restaurado = restaurarMovimento(alvo);
                    if (!restaurado.ok) toast.error("Movimento não restaurado", { description: restaurado.erro });
                  } },
                });
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>
    </div>
  );
}

// ---------- card de uma caixinha (meta com alvo ou pote) ----------

function CardCaixinha({
  calc, indice, movimentos, acaoAberta, aoAbrirAcao, aoConfirmarAcao, aoEditar, aoRemover,
  aoExcluirMovimento, rotuloMes, contasDeOrigem, contaDe, aoApontarConta, aoRestaurar,
}: {
  calc: MetaCalc;
  indice: number;
  movimentos: Aporte[];
  acaoAberta: TipoMovimento | null;
  aoAbrirAcao: (tipo: TipoMovimento | null) => void;
  aoConfirmarAcao: (tipo: TipoMovimento, partes: ParteDoMovimento[], data: string) => string | undefined;
  aoEditar: () => void;
  aoRemover: () => void;
  aoRestaurar: () => void;
  aoExcluirMovimento: (m: Aporte) => void;
  rotuloMes: (mi: number) => string;
  /** as contas correntes da divisão; vazia = origem nem é perguntada nem cobrada */
  contasDeOrigem: Conta[];
  /** o nome da conta de origem do movimento, se declarada e ainda cadastrada */
  contaDe: (m: Aporte) => string | undefined;
  /** abre o conserto de rota do movimento sem conta (o selo "sem conta") */
  aoApontarConta: (m: Aporte) => void;
}) {
  const { meta, pote, guardado, totais, alvo, pct, sugestao, prazo, status, tint, projecao } = calc;
  const [confeteKey, setConfeteKey] = useState(0);
  const concluida = status === "concluida";
  const atrasada = status === "atrasado";
  const detalheComposto =
    `${fmtBRL(totais.aportado)} aportado + ${fmtBRL(totais.rendido)} de rendimento` +
    (totais.resgatado > 0 ? ` - ${fmtBRL(totais.resgatado)} resgatado` : "");

  return (
    <article
      onPointerMove={seguirCursor}
      className="surface tint-halo card-hover card-vivo animate-fade-in relative flex flex-col p-5"
      style={{ "--tint": `var(--tint-${tint})`, animationDelay: `${indice * 30}ms` } as CSSProperties}>
      <Confete gatilho={confeteKey} />

      <div className="relative flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          {/* emoji-badge tingido: a identidade da caixinha banha a propria bolha */}
          <span
            className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border text-2xl"
            style={{
              background: `hsl(var(--tint-${tint}) / 0.14)`,
              borderColor: `hsl(var(--tint-${tint}) / 0.3)`,
            }}
            aria-hidden
          >{meta.emoji}</span>
          <div className="min-w-0">
            <h3 className="truncate font-display text-lg font-semibold">{meta.nome || "Sem nome"}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {meta.arquivada ? <span className="chip">Arquivada</span> : pote ? (
                <span className="chip"><PiggyBank className="h-3 w-3" aria-hidden /> pote de patrimônio</span>
              ) : (
                <Badge tone={status} />
              )}
              {indice === 0 && !concluida && !pote && !meta.arquivada && (
                <span className="rounded-full px-2 py-0.5 txt-micro font-medium"
                  style={{ background: "hsl(var(--primary) / .15)", color: "hsl(var(--primary))" }}>
                  prazo mais curto
                </span>
              )}
            </div>
            <div className="mt-1 txt-secundario text-muted-foreground">
              {pote
                ? <>saldo composto ao longo do tempo</>
                : <>
                    alvo <span className="nums text-foreground">de {fmtBRL(alvo)}</span>
                    {!meta.arquivada && projecao && <> · nesse ritmo: <span className="text-foreground">{projecao}</span></>}
                  </>}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center">
          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar ${meta.nome}`}
            onClick={aoEditar}>
            <Pencil size={15} aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8"
            aria-label={`${meta.arquivada ? "Reativar" : movimentos.length ? "Arquivar" : "Remover"} ${meta.nome}`}
            onClick={meta.arquivada ? aoRestaurar : aoRemover}>
            {meta.arquivada ? <ArchiveRestore size={15} aria-hidden /> : movimentos.length ? <Archive size={15} aria-hidden /> : <Trash2 size={15} aria-hidden />}
          </Button>
        </div>
      </div>

      {/* saldo heroi: o numero grande do card e o detalhe composto discreto */}
      <div className="relative mt-3">
        <div className="eyebrow mb-0.5">saldo</div>
        <div className="nums font-display text-3xl font-bold leading-none tracking-tight md:text-4xl">
          {fmtBRL(guardado)}
        </div>
        {(pote || totais.rendido > 0 || totais.resgatado > 0) && (
          <div className="mt-1.5 flex items-start gap-1.5 txt-secundario text-muted-foreground">
            <Coins className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            <span className="nums min-w-0">{detalheComposto}</span>
          </div>
        )}
        {pote && (
          <div className="nums mt-1 txt-corpo text-muted-foreground">
            {movimentos.length > 0
              ? `${movimentos.length} ${movimentos.length === 1 ? "movimento" : "movimentos"} · último em ${dataExtrato(movimentos[0].data)}`
              : "nenhum movimento ainda: o pote começa no primeiro aporte"}
          </div>
        )}
      </div>

      {/* barra de progresso (so metas): gradient da tinta + marco de 50% */}
      {!pote && !meta.arquivada && (
        <>
          <div className="mt-3 space-y-1.5">
            <div className="relative h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-out"
                style={{
                  width: `${(pct * 100).toFixed(1)}%`,
                  background: concluida
                    ? "var(--gradient-celebrate)"
                    : `linear-gradient(90deg, hsl(var(--tint-${tint})), hsl(var(--primary)))`,
                  boxShadow: `0 0 12px hsl(var(--tint-${tint}) / 0.6)`,
                }}
              />
              <div className="absolute inset-y-0" style={{ left: "50%" }}>
                <div className={cn("h-full w-px", pct >= 0.5 ? "bg-accent2" : "bg-foreground/20")} />
              </div>
            </div>
            <div className="nums flex justify-between txt-micro text-muted-foreground">
              <span>{Math.round(pct * 100)}%</span>
              <span>{fmtBRL(calc.falta)} faltando</span>
            </div>
          </div>

          <div className="mt-2.5 border-t border-border pt-2.5">
            {concluida ? (
              <p className="txt-corpo font-semibold text-positive">Alvo batido, nada a guardar</p>
            ) : (
              <p className={cn("nums txt-corpo font-semibold", atrasada && "text-warning-fg")}>
                Precisa: {fmtBRL(sugestao)}/mês
              </p>
            )}
            <div className="nums mt-1 space-y-0.5 txt-corpo text-muted-foreground">
              {!concluida && guardado <= 0 && <div>nenhum aporte registrado ainda</div>}
              <div>conclui em {rotuloMes(prazo)}</div>
            </div>
          </div>
        </>
      )}

      {/* acoes: Aportar em destaque, rendimento e resgate como icones rotulados */}
      <div className="mt-3 flex gap-1.5">
        {!meta.arquivada && <>
        <button
          onClick={() => aoAbrirAcao(acaoAberta === "aporte" ? null : "aporte")}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary/25 bg-primary/10 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
        >
          <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden /> Aportar
        </button>
        <button
          onClick={() => aoAbrirAcao(acaoAberta === "rendimento" ? null : "rendimento")}
          aria-label="Registrar rendimento"
          title="Registrar rendimento"
          className="inline-flex h-9 items-center rounded-xl border border-border bg-card-elevated px-3 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        ><TrendingUp className="h-3.5 w-3.5" aria-hidden /></button>
        </>}
        <button
          onClick={() => aoAbrirAcao(acaoAberta === "resgate" ? null : "resgate")}
          aria-label="Resgatar"
          title="Resgatar"
          className="inline-flex h-9 items-center rounded-xl border border-border bg-card-elevated px-3 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        ><ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></button>
      </div>

      {acaoAberta && (
        <DialogMovimento
          key={acaoAberta}
          caixinha={meta}
          tipo={acaoAberta}
          contas={contasDeOrigem}
          aoFechar={() => aoAbrirAcao(null)}
          aoConfirmar={(partes, data) => {
            const erro = aoConfirmarAcao(acaoAberta, partes, data);
            if (erro) return erro;
            // cerimonia dos marcos: confete contido quando o movimento cruza 50% ou 100%.
            const marco = marcoCruzado(calc, acaoAberta, partes.reduce((s, p) => s + p.valor, 0));
            if (marco) {
              setConfeteKey(k => k + 1);
              toast(marco === 100 ? "🎉 Meta conquistada!" : "✨ Marco de 50%!", { description: meta.nome });
            }
          }}
        />
      )}

      {movimentos.length > 0 && (
        <div className="mt-3 border-t border-border pt-2.5">
          <div className="eyebrow mb-1.5">histórico</div>
          <ul className="space-y-1">
            {(meta.arquivada ? movimentos : movimentos.slice(0, 4)).map(m => {
              const t = tipoDoMovimento(m);
              return (
                <li key={m.id}
                  className="group flex items-center gap-2 rounded-lg px-2 py-1 txt-corpo transition-colors hover:bg-card-elevated">
                  <span className="nums w-9 shrink-0 txt-secundario text-muted-foreground">{dataExtrato(m.data)}</span>
                  <ChipMovimento tipo={t} />
                  {/* a origem do dinheiro (23/08): declarada vira nome discreto; movimento
                      com caixa e sem conta ganha o selo, que abre o conserto de um clique */}
                  {m.caixa === true && contasDeOrigem.length > 0 && (
                    contaDe(m) ? (
                      <span className="min-w-0 truncate txt-micro text-muted-foreground">{contaDe(m)}</span>
                    ) : (
                      <button type="button"
                        onClick={() => aoApontarConta(m)}
                        aria-label={`${t === "resgate" ? "dizer em qual conta caiu" : "dizer de qual conta saiu"} o ${ROTULO_MOVIMENTO[t]} de ${dataExtrato(m.data)}`}
                        className="shrink-0 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 txt-micro font-medium text-warning-fg transition-colors hover:bg-warning/20">
                        sem conta
                      </button>
                    )
                  )}
                  <span className={cn(
                    "nums ml-auto font-medium",
                    t === "resgate" ? "text-warning-fg"
                      : t === "rendimento" ? "text-[hsl(var(--rendimento-fg))]" : "text-foreground",
                  )}>
                    {fmtBRL(deltaDoMovimento(m), true)}
                  </span>
                  <Button variant="ghost" size="icon"
                    className="h-6 w-6 shrink-0 opacity-60 transition-opacity md:opacity-0 md:group-hover:opacity-100"
                    aria-label={`Excluir o ${ROTULO_MOVIMENTO[t]} de ${fmtBRL(m.valor)} de ${dataExtrato(m.data)}`}
                    onClick={() => aoExcluirMovimento(m)}>
                    <Trash2 size={12} aria-hidden />
                  </Button>
                </li>
              );
            })}
            {!meta.arquivada && movimentos.length > 4 && (
              <li className="px-2 txt-secundario text-muted-foreground">
                + {movimentos.length - 4} {movimentos.length - 4 === 1 ? "movimento mais antigo" : "movimentos mais antigos"}
              </li>
            )}
          </ul>
        </div>
      )}

      {meta.fonte && (
        <p className="mt-2 txt-secundario italic text-muted-foreground">{meta.fonte}</p>
      )}
    </article>
  );
}

/**
 * O MOVIMENTO DO CARD NA PELE DO PATRIMÔNIO (pedido de 01/08): "a tela de incluir
 * rendimento nas caixinhas é diferente da tela de incluir rendimentos no patrimônio".
 * Era um mini-form embutido no card; virou o MESMO DialogoDaCasa do "Atualizar o
 * saldo", com a mesma gramática de rótulos, o mesmo rodapé e a frase derivada
 * dizendo a conta que o movimento faz. A mecânica não mudou: valor e data, Enter
 * confirma, e quem grava é o mesmo registrarMovimento de sempre.
 */
const DESCRICAO_MOVIMENTO: Record<TipoMovimento, string> = {
  aporte: "Dinheiro novo na caixinha. Ele sai do caixa do plano na data registrada.",
  rendimento: "O que rendeu na corretora. O saldo cresce sem mexer no caixa do plano.",
  resgate: "Dinheiro de volta. Ele sai da caixinha e volta para a conta na data registrada.",
};

function DialogMovimento({ caixinha, tipo, contas, aoConfirmar, aoFechar }: {
  caixinha: Meta;
  tipo: TipoMovimento;
  /** as contas correntes da divisão; vazia = o campo de origem nem existe */
  contas: Conta[];
  aoConfirmar: (partes: ParteDoMovimento[], data: string) => string | undefined;
  aoFechar: () => void;
}) {
  const { estado } = useOutliers();
  const nomeCaixinha = caixinha.nome;
  const [valor, setValor] = useState<number | null>(null);
  const [data, setData] = useState(hojeISO);
  const [erro, setErro] = useState("");
  const guardado = saldoDaCaixinhaNaData(estado, caixinha, data);
  // a origem do dinheiro (23/08). Uma conta só cadastrada já entra escolhida: não há
  // segunda resposta possível, e o gesto de confirmar é dele.
  const [origem, setOrigem] = useState<string>(() => (contas.length === 1 ? contas[0].id : ""));
  const [partes, setPartes] = useState<Record<string, number | null>>({});

  const tipoComOrigem = tipo === "rendimento" ? null : tipo;
  const pergunta = contas.length > 0 && tipoComOrigem !== null;
  const dividindo = pergunta && origem === DIVIDIR;
  const escolhidas = partesDoFormulario(pergunta, origem, valor, contas, partes);
  const total = escolhidas.reduce((s, p) => s + p.valor, 0);
  const saldoInsuficiente = tipo === "resgate" && total > 0 && Math.round(total * 100) > Math.round(guardado * 100);
  const pode = total > 0 && !!data && !saldoInsuficiente;
  const confirmar = () => {
    if (!pode) return;
    const falha = aoConfirmar(escolhidas, data);
    if (falha) setErro(falha);
  };
  const depois = guardado + (tipo === "resgate" ? -total : total);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca={ROTULO_MOVIMENTO[tipo]}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmar(); } }}>
        <DialogHeader>
          <DialogTitle>{TITULO_MOVIMENTO[tipo]} em {nomeCaixinha}</DialogTitle>
          <DialogDescription>{DESCRICAO_MOVIMENTO[tipo]}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3.5 py-1">
          {/* dividido, o valor único sai de cena: o total vira a SOMA das partes */}
          <div className="grid grid-cols-2 gap-3">
            {!dividindo && (
              <div className="grid gap-1.5">
                <Label htmlFor="mov-valor">Valor (R$)</Label>
                <InputMoeda id="mov-valor" autoFocus
                  aria-label={`Valor do ${ROTULO_MOVIMENTO[tipo]} em ${nomeCaixinha}`}
                  valor={valor} aoMudar={v => { setValor(v); setErro(""); }} />
              </div>
            )}
            <div className={cn("grid gap-1.5", dividindo && "col-span-2")}>
              <Label htmlFor="mov-data">Data</Label>
              <Input id="mov-data" type="date" className="nums"
                aria-label={`Data do ${ROTULO_MOVIMENTO[tipo]} em ${nomeCaixinha}`}
                value={data} onChange={(e) => { setData(e.target.value); setErro(""); }} />
            </div>
          </div>

          {pergunta && tipoComOrigem && (
            <OrigemDoMovimento
              tipo={tipoComOrigem}
              contas={contas}
              origem={origem}
              aoEscolher={setOrigem}
              partes={partes}
              aoMudarParte={(id, v) => setPartes(p => ({ ...p, [id]: v }))}
              total={total}
            />
          )}

          {/* a conta que ele não faz, no espírito do formulário de saldo: o guardado
              de hoje e onde ele fica se o movimento for confirmado */}
          <p className="nums txt-corpo text-muted-foreground">
            Saldo disponível {data ? `em ${dataExtrato(data)}` : "na data a informar"}: <b className="text-foreground">{fmtBRLcent(guardado)}</b>
            {pode && (
              <>
                {" "}· com esse {ROTULO_MOVIMENTO[tipo]}, {tipo === "resgate" ? "desce para" : "vai a"}{" "}
                <b className="text-foreground">{fmtBRLcent(depois)}</b>
              </>
            )}
          </p>
          {(saldoInsuficiente || erro) && (
            <p role="alert" className="txt-corpo text-warning-fg">
              {saldoInsuficiente
                ? "O resgate supera o saldo disponível nesta data. Regularize o histórico com informações reais antes de resgatar."
                : erro}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>Cancelar</Button>
          <Button disabled={!pode} onClick={confirmar}>
            Confirmar {ROTULO_MOVIMENTO[tipo]}
          </Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

// ---------- dialogo: registrar aporte ----------

/**
 * QUEM GUARDOU virou texto livre e OPCIONAL (onda DD-F). Eram duas opções fixas num
 * Select, com os nomes do casal: quem instalasse o app tinha que dizer que o aporte foi de
 * um dos dois. Agora quem guarda sozinho deixa em branco e segue a vida, e quem divide
 * a caixinha escreve o nome que usa em casa.
 */
function DialogAporte({ aberto, aoFechar, metas, contas, aoSalvar }: {
  aberto: boolean;
  aoFechar: () => void;
  metas: Meta[];
  /** as contas correntes da divisão; vazia = o campo de origem nem existe */
  contas: Conta[];
  aoSalvar: (a: { data: string; quem?: string; meta: string; partes: ParteDoMovimento[] }) => boolean;
}) {
  const [data, setData] = useState(hojeISO);
  const [quem, setQuem] = useState("");
  const [meta, setMeta] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [origem, setOrigem] = useState<string>(() => (contas.length === 1 ? contas[0].id : ""));
  const [partes, setPartes] = useState<Record<string, number | null>>({});

  useEffect(() => {
    if (aberto) {
      setData(hojeISO());
      setValor(null);
      setQuem("");
      setOrigem(contas.length === 1 ? contas[0].id : "");
      setPartes({});
    }
  }, [aberto, contas]);

  const metaEscolhida = meta || metas[0]?.nome || "";
  const quemLimpo = quem.trim();
  const pergunta = contas.length > 0;
  const dividindo = pergunta && origem === DIVIDIR;
  const escolhidas = partesDoFormulario(pergunta, origem, valor, contas, partes);
  const podeSalvar = escolhidas.length > 0 && !!metaEscolhida;

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca="aporte">
        <DialogHeader>
          <DialogTitle>Registrar aporte</DialogTitle>
          <DialogDescription>
            Todo dinheiro que entrou numa caixinha. O aporte novo sai do caixa do plano na data real.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3.5 py-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="aporte-data">Data</Label>
              <Input id="aporte-data" type="date" value={data} onChange={(e) => setData(e.target.value)} className="nums" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="aporte-quem">Quem guardou <span className="text-muted-foreground">(opcional)</span></Label>
              <Input
                id="aporte-quem" value={quem} placeholder="pode ficar vazio"
                onChange={(e) => setQuem(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="aporte-meta">Caixinha</Label>
            <Select value={metaEscolhida} onValueChange={setMeta}>
              <SelectTrigger id="aporte-meta"><SelectValue placeholder="escolha a caixinha" /></SelectTrigger>
              <SelectContent>
                {metas.map(m => (
                  <SelectItem key={m.id} value={m.nome}>{m.emoji} {m.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!dividindo && (
            <div className="grid gap-1.5">
              <Label htmlFor="aporte-valor">Valor (R$)</Label>
              <InputMoeda id="aporte-valor" valor={valor} aoMudar={setValor} />
            </div>
          )}

          {pergunta && (
            <OrigemDoMovimento
              tipo="aporte"
              contas={contas}
              origem={origem}
              aoEscolher={setOrigem}
              partes={partes}
              aoMudarParte={(id, v) => setPartes(p => ({ ...p, [id]: v }))}
              total={escolhidas.reduce((s, p) => s + p.valor, 0)}
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>Cancelar</Button>
          <Button
            disabled={!podeSalvar}
            onClick={() => {
              // campo vazio não vira string vazia no registro: ou tem quem, ou não tem
              const salvo = aoSalvar({
                data, meta: metaEscolhida, partes: escolhidas,
                ...(quemLimpo ? { quem: quemLimpo } : {}),
              });
              if (!salvo) return;
              setValor(null);
              setPartes({});
            }}
          >
            Guardar aporte
          </Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

// ---------- dialogo: apontar a conta de um movimento antigo ----------

/**
 * O CONSERTO DE ROTA do legado (23/08), no espírito do Pix "sem conta" da família:
 * movimento gravado antes do campo existir ganha o selo e este diálogo, que grava SÓ a
 * conta. O registro (valor, data, caixinha) fica exatamente como está: apagar e
 * relançar perderia a data em que o dinheiro se moveu de verdade.
 */
function DialogContaDoMovimento({ movimento, contas, aoFechar, aoSalvar }: {
  movimento: Aporte;
  contas: Conta[];
  aoFechar: () => void;
  aoSalvar: (conta: string) => void;
}) {
  const [conta, setConta] = useState("");
  const tipo = tipoDoMovimento(movimento);
  const pergunta = tipo === "resgate" ? "Em qual conta caiu" : "De qual conta saiu";

  return (
    <Dialog open onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="estreito" marca="conta do movimento">
        <DialogHeader>
          <DialogTitle>{pergunta}?</DialogTitle>
          <DialogDescription>
            <span className="nums">
              {TITULO_MOVIMENTO[tipo]} de {fmtBRL(movimento.valor)} em {dataCurta(movimento.data)}
            </span>
            . Só a conta entra no registro; valor, data e caixinha ficam como estão.
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label={pergunta} className="flex flex-wrap gap-1.5">
          {contas.map(c => (
            <button key={c.id} type="button" role="radio" aria-checked={conta === c.id}
              onClick={() => setConta(c.id)}
              className={cn(CHIP_ORIGEM, conta === c.id && CHIP_ORIGEM_ATIVO)}>
              {c.nome}
            </button>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>Cancelar</Button>
          <Button disabled={conta === ""} onClick={() => aoSalvar(conta)}>Salvar a conta</Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

// ---------- dialogo: rodada de rendimentos do mes ----------

/**
 * A rotina mensal de 30 segundos, agora com cerimonia: wordmark no topo, cada
 * caixinha com a propria tinta e saldo, UMA data para a rodada inteira. Campo
 * vazio = caixinha pulada; confirmar grava tudo em lote como rendimento (nunca
 * mexe no caixa) e resume num toast.
 */
function DialogRendimentos({ aberto, aoFechar, itens: caixinhas, aoSalvar }: {
  aberto: boolean;
  aoFechar: () => void;
  itens: { meta: Meta; saldo: number; tint: string }[];
  aoSalvar: (itens: { meta: Meta; valor: number }[], data: string) => void;
}) {
  const [data, setData] = useState(hojeISO);
  const [valores, setValores] = useState<Record<string, number | null>>({});

  useEffect(() => {
    if (aberto) { setData(hojeISO()); setValores({}); }
  }, [aberto]);

  const itens = caixinhas
    .map(c => ({ meta: c.meta, valor: valores[c.meta.id] ?? 0 }))
    .filter(x => x.valor > 0);
  const total = itens.reduce((s, x) => s + x.valor, 0);
  const podeSalvar = itens.length > 0;
  const confirmar = () => { if (podeSalvar) aoSalvar(itens, data); };

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca="rodada de rendimentos"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmar(); } }}>
        <DialogHeader>
          <DialogTitle>Registrar rendimentos do mês</DialogTitle>
          <DialogDescription>
            Um ritual de 30 segundos por mês: olhando a corretora, quanto cada caixinha rendeu.
            Campo vazio pula a caixinha; rendimento cresce o saldo sem mexer no caixa do plano.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3.5 py-1">
          <div className="grid gap-1.5">
            <Label htmlFor="rend-data">Data da rodada</Label>
            <Input id="rend-data" type="date" className="nums" value={data}
              onChange={(e) => setData(e.target.value)} />
          </div>
          {/* cada caixinha na pele de linha do patrimônio: identidade, nome, saldo e o campo */}
          <div className="scrollbar-thin max-h-[300px] space-y-2 overflow-y-auto pr-1">
            {caixinhas.map(c => (
              <div key={c.meta.id}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 hairline item-hover"
                style={{ background: "hsl(var(--secondary) / .4)" }}>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-lg"
                  style={{ background: `hsl(var(--tint-${c.tint}) / 0.15)` }} aria-hidden>
                  {c.meta.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{c.meta.nome}</div>
                  <div className="nums txt-micro text-muted-foreground">saldo {fmtBRL(c.saldo)}</div>
                </div>
                <InputMoeda className="h-8 w-[110px] shrink-0 bg-card-elevated text-right"
                  aria-label={`Rendimento de ${c.meta.nome}`}
                  valor={valores[c.meta.id] ?? null}
                  aoMudar={(v) => setValores(s => ({ ...s, [c.meta.id]: v }))} />
              </div>
            ))}
          </div>

          {/* a frase derivada da rodada: o que vai ser gravado, antes de gravar */}
          <p className="nums txt-corpo text-muted-foreground">
            Total da rodada: <b className="text-foreground">{fmtBRL(total)}</b>, crescendo o saldo
            sem mexer no caixa.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>Cancelar</Button>
          <Button disabled={!podeSalvar} onClick={confirmar}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            {podeSalvar
              ? `Registrar ${itens.length} ${itens.length === 1 ? "rendimento" : "rendimentos"}`
              : "Registrar rendimentos"}
          </Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

// ---------- dialogo: criar/editar meta ----------

/** Valor do "ainda não sei" no select de endereço: Select nao aceita item de valor vazio. */
const SEM_ENDERECO = "sem-endereco";

function DialogMeta({ meta, totalMeses, contas, rotuloMes, aoFechar, aoSalvar }: {
  meta: Meta | null;
  totalMeses: number;
  /** as contas que podem receber caixinha; a Principal ja vem de fora desta lista */
  contas: Conta[];
  rotuloMes: (mi: number) => string;
  aoFechar: () => void;
  aoSalvar: (m: Meta) => void;
}) {
  const [rascunho, setRascunho] = useState<Meta | null>(meta);

  // sincroniza quando o dialogo abre com outra meta
  const chave = meta?.id ?? "";
  const [chaveAtual, setChaveAtual] = useState(chave);
  if (chave !== chaveAtual) {
    setChaveAtual(chave);
    setRascunho(meta);
  }

  if (!meta || !rascunho) return null;

  const meses = Array.from({ length: totalMeses }, (_, i) => i);
  const viraPote = (rascunho.alvo ?? 0) <= 0;
  const podeSalvar = rascunho.nome.trim().length > 0;

  // O campo de endereco so existe quando ha conta para escolher: sem cadastro nenhum ele
  // seria uma lista vazia perguntando onde o dinheiro mora, e caixinha sem endereco e
  // valida de proposito (entra no patrimonio pelo guardado).
  const ofereceEndereco = contas.length > 0;
  // Endereco apontando para conta excluida e endereco morto: o motor ja o trata como
  // lugar proprio, e o select mostra "ainda nao sei" para nao dizer o que nao e.
  const endereco = contas.some(c => c.id === rascunho.conta) ? rascunho.conta : undefined;

  return (
    <Dialog open={!!meta} onOpenChange={(o) => !o && aoFechar()}>
      <DialogoDaCasa tamanho="padrao" marca="caixinha">
        <DialogHeader>
          <DialogTitle>{meta && meta.nome ? "Editar caixinha" : "Nova caixinha"}</DialogTitle>
          <DialogDescription>
            Com alvo e prazo, o Settle sugere o aporte mensal. Sem alvo, a caixinha vira um pote de
            patrimônio: só acumula.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3.5 py-1">
          <div className="grid grid-cols-[76px_1fr] gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="meta-emoji">Emoji</Label>
              <Input id="meta-emoji" maxLength={4} className="text-center text-lg"
                value={rascunho.emoji}
                onChange={(e) => setRascunho({ ...rascunho, emoji: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meta-nome">Nome</Label>
              <Input id="meta-nome" placeholder="Entrada do Apê" value={rascunho.nome}
                onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="meta-alvo">Alvo (R$)</Label>
              <InputMoeda id="meta-alvo"
                valor={rascunho.alvo || null}
                aoMudar={(v) => setRascunho({ ...rascunho, alvo: v ?? 0 })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meta-prazo">Concluir até</Label>
              <Select
                value={String(rascunho.concluirAte ?? totalMeses - 1)}
                onValueChange={(v) => setRascunho({ ...rascunho, concluirAte: Number(v) })}
              >
                {/*
                  A caixinha nova nasce com alvo zerado, então este campo nascia travado e MUDO,
                  e travado sem explicação parece quebrado. A regra não mudou (pote de patrimônio
                  não tem prazo mesmo): o que mudou é que agora ela se diz no próprio campo, e o
                  campo destrava sozinho assim que o alvo passa de zero.
                  O motivo entra como filho direto, sem <span> de propósito: o `[&>span]:line-clamp-1`
                  do gatilho cortaria a frase pela metade em 390px.
                */}
                <SelectTrigger
                  id="meta-prazo"
                  disabled={viraPote}
                  className={viraPote
                    ? "h-auto min-h-10 whitespace-normal py-2 text-left txt-secundario leading-snug text-muted-foreground disabled:opacity-100"
                    : undefined}
                >
                  {viraPote ? "defina um alvo para marcar o prazo" : <SelectValue />}
                </SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  {meses.map(mi => (
                    <SelectItem key={mi} value={String(mi)}>{rotuloMes(mi)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {viraPote && (
            <p className="txt-secundario leading-relaxed text-muted-foreground">
              Sem alvo, essa caixinha é um pote de patrimônio: acumula sem barra, sem prazo e sem
              sugestão mensal.
            </p>
          )}

          {/*
            A PROMESSA QUE FALTAVA CUMPRIR. A tela de Patrimônio convida "diga em qual
            conta cada uma mora" e manda para cá, mas o campo não existia em lugar
            nenhum: `Meta.conta` era lido e nunca escrito. Aqui ele nasce.
            A CONTA PRINCIPAL NÃO É OFERECIDA, e isso é decisão dele de 31/07: aportar
            tira o dinheiro da conta corrente de verdade, então dizer que a caixinha mora
            lá seria dizer que ele não saiu.
          */}
          {ofereceEndereco && (
            <div className="grid gap-1.5">
              <Label htmlFor="meta-conta">Onde mora esse dinheiro</Label>
              <Select
                value={endereco ?? SEM_ENDERECO}
                onValueChange={(v) => setRascunho({
                  ...rascunho, conta: v === SEM_ENDERECO ? undefined : v,
                })}
              >
                <SelectTrigger id="meta-conta"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  <SelectItem value={SEM_ENDERECO}>ainda não sei</SelectItem>
                  {contas.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="txt-secundario leading-relaxed text-muted-foreground">
                {endereco
                  ? "Este endereço será registrado nos próximos movimentos. O histórico mantém o endereço de cada registro. Em investimentos em reais, os movimentos posteriores ao saldo informado atualizam o saldo esperado."
                  : "Opcional. Sem endereço ela entra no Patrimônio pelo guardado, porque o dinheiro saiu da conta corrente e está em algum lugar."}
              </p>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="meta-fonte">De onde veio esse número</Label>
            <Input id="meta-fonte" placeholder="3× as saídas médias do plano"
              value={rascunho.fonte ?? ""}
              onChange={(e) => setRascunho({ ...rascunho, fonte: e.target.value })} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>Cancelar</Button>
          <Button disabled={!podeSalvar}
            onClick={() => aoSalvar({
              ...rascunho,
              nome: rascunho.nome.trim(),
              // alvo vazio nao vira 0 gravado: o pote e a AUSENCIA do alvo
              alvo: (rascunho.alvo ?? 0) > 0 ? rascunho.alvo : undefined,
              concluirAte: viraPote ? undefined : rascunho.concluirAte,
              // com o campo escondido o endereco antigo fica intocado: campo invisivel
              // nao apaga dado que o dono nao teve como ver
              ...(ofereceEndereco ? { conta: endereco } : {}),
            })}>
            Salvar caixinha
          </Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}
