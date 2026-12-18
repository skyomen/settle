// Primitivas de UI do Settle, v2 (icon-chips, badges, segmented, headers com voz).

import { ReactNode, useRef } from "react";
import { AlertTriangle, PartyPopper, Sparkles, LucideIcon } from "lucide-react";
import { Dica } from "@/lib/outliers";
import { seguirCursor } from "@/components/outliers/useDesenhoDeEntrada";
import { cn } from "@/lib/utils";

/** Bolha de ícone colorida: o padrão visual nº 1 do app. */
export function IconChip({ Icone, cor, tamanho = 34 }: {
  Icone: LucideIcon; cor: string; tamanho?: number;
}) {
  return (
    <span className="grid shrink-0 place-items-center rounded-[10px]"
      style={{
        width: tamanho, height: tamanho,
        background: `color-mix(in srgb, ${cor} 15%, transparent)`, color: cor,
      }}>
      <Icone size={Math.round(tamanho * 0.5)} aria-hidden />
    </span>
  );
}

/**
 * Bolha de emoji no mesmo grid do IconChip: a identidade da caixinha entra no
 * sistema de icon-chips em vez de flutuar solta ao lado do título.
 */
export function EmojiChip({ emoji, cor, tamanho = 34 }: {
  emoji: string; cor?: string; tamanho?: number;
}) {
  const c = cor ?? "hsl(var(--primary))";
  return (
    <span className="grid shrink-0 place-items-center rounded-[10px]"
      style={{ width: tamanho, height: tamanho, background: `color-mix(in srgb, ${c} 15%, transparent)` }}
      aria-hidden>
      <span style={{ fontSize: Math.round(tamanho * 0.5), lineHeight: 1 }}>{emoji}</span>
    </span>
  );
}

const TONS_BADGE = {
  "no-ritmo": { cor: "hsl(var(--positive-ink))", rotulo: "No ritmo" },
  // caixinha recém-criada não está atrasada: ninguém falhou, o combinado só começou.
  esperando: { cor: "hsl(var(--primary-ink))", rotulo: "Esperando o 1º aporte" },
  atrasado: { cor: "hsl(var(--warning-ink))", rotulo: "Atrasado" },
  apertado: { cor: "hsl(var(--warning-ink))", rotulo: "Apertado" },
  estourou: { cor: "hsl(var(--negative-ink))", rotulo: "Estourou" },
  equilibrado: { cor: "hsl(var(--positive-ink))", rotulo: "Equilibrado" },
  desequilibrado: { cor: "hsl(var(--negative-ink))", rotulo: "Desequilibrado" },
  concluida: { cor: "hsl(var(--primary-ink))", rotulo: "Concluída" },
} as const;
export type TomBadge = keyof typeof TONS_BADGE;

export function Badge({ tone, children }: { tone: TomBadge; children?: ReactNode }) {
  const t = TONS_BADGE[tone];
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-[3px] txt-micro font-semibold"
      style={{ background: `color-mix(in srgb, ${t.cor} 16%, transparent)`, color: t.cor }}>
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: t.cor }} />
      {children ?? t.rotulo}
    </span>
  );
}

/** Pill de delta (▲/▼ vs referência), usada no hero e nos KPIs. */
export function DeltaPill({ valor, invertido = false, children }: {
  valor: number; invertido?: boolean; children: ReactNode;
}) {
  // Delta zero não é bom nem ruim: pill neutra, sem seta que engane.
  const neutro = valor === 0;
  const bom = invertido ? valor <= 0 : valor >= 0;
  const cor = neutro
    ? "hsl(var(--muted-foreground))"
    : bom ? "hsl(var(--positive-ink))" : "hsl(var(--negative-ink))";
  return (
    <span className="nums inline-flex items-center gap-1 rounded-full px-2 py-[3px] txt-secundario font-semibold"
      style={{ background: `color-mix(in srgb, ${cor} 14%, transparent)`, color: cor }}>
      {neutro ? "=" : valor > 0 ? "▲" : "▼"} {children}
    </span>
  );
}

export function Segmented<T extends string>({ opcoes, valor, onChange, ariaLabel }: {
  opcoes: { valor: T; rotulo: string }[]; valor: T; onChange: (v: T) => void; ariaLabel: string;
}) {
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" aria-label={ariaLabel} aria-orientation="horizontal"
      className="inline-flex rounded-full p-1 hairline" style={{ background: "hsl(var(--secondary) / .5)" }}>
      {opcoes.map((o, i) => (
        // type explícito: sem ele, o botão vira "submit" dentro de um <form> e trocar
        // de aba dispararia o salvar (mordeu na pergunta do vence-hoje, P0-4)
        <button key={o.valor} type="button" role="tab" aria-selected={o.valor === valor}
          ref={el => { botoes.current[i] = el; }}
          tabIndex={o.valor === valor || (!opcoes.some(op => op.valor === valor) && i === 0) ? 0 : -1}
          onKeyDown={e => {
            const destino = e.key === "Home" ? 0 : e.key === "End" ? opcoes.length - 1
              : e.key === "ArrowRight" ? (i + 1) % opcoes.length
                : e.key === "ArrowLeft" ? (i - 1 + opcoes.length) % opcoes.length : null;
            if (destino === null) return;
            e.preventDefault();
            onChange(opcoes[destino].valor);
            botoes.current[destino]?.focus();
          }}
          onClick={() => onChange(o.valor)}
          className={cn(
            "rounded-full px-3.5 py-1.5 txt-corpo font-medium transition-colors",
            o.valor === valor
              ? "bg-primary/15 text-foreground shadow-none ring-1 ring-primary/40"
              : "text-muted-foreground hover:text-foreground",
          )}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

export function TelaHeader({ titulo, sub, acao }: {
  titulo: string; sub?: string; acao?: ReactNode;
}) {
  return (
    // flex-wrap: no mobile, a ação desce pra própria linha em vez de esticar a página.
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-[26px]">{titulo}</h1>
        {sub && <p className="mt-0.5 txt-corpo text-muted-foreground">{sub}</p>}
      </div>
      {acao}
    </div>
  );
}

export function StatCard({ rotulo, valor, sub, tone, hero, Icone, corIcone, badge }: {
  rotulo: string;
  /**
   * Texto pronto OU um nó, e o nó existe para o `NumeroQueConta` caber aqui: os totais
   * deste cartão são números de RESUMO, do tipo que se olha, e desde o spec de 08/08 eles
   * chegam contando em vez de aparecer prontos. Continua aceitando string para os que não
   * são dinheiro, como a contagem de cartões ativos.
   */
  valor: ReactNode;
  sub?: ReactNode;
  tone?: "pos" | "neg" | "warn"; hero?: boolean;
  Icone?: LucideIcon; corIcone?: string; badge?: ReactNode;
}) {
  return (
    // card-hover: tato visual universal. A hairline acende e o card sobe 1px (sem mexer no layout).
    // O ENTORNO VIVO ENTRA AQUI, e não em cada tela (pedido do dono, 08/08: "o efeito de
    // entorno verde dos cards também precisa ser aplicado na ferramenta"). O StatCard é o
    // card de número da casa inteira: Visão Geral, Patrimônio, Cartões, Parcelas e
    // Família usam este mesmo, então o feixe e a luz do cursor chegam nos cinco de uma
    // vez, e um card novo nasce com o efeito sem ninguém lembrar de ligar.
    <div onPointerMove={seguirCursor} className="relative rounded-2xl bg-card p-4 hairline card-hover card-vivo">
      <div className="flex items-center gap-2.5">
        {Icone && <IconChip Icone={Icone} cor={corIcone ?? "hsl(var(--primary))"} tamanho={30} />}
        <div className="txt-corpo text-muted-foreground">{rotulo}</div>
        {badge && <span className="ml-auto">{badge}</span>}
      </div>
      <div className={cn(
        "nums mt-1 font-display font-semibold tracking-tight",
        hero ? "text-4xl md:text-5xl" : "text-[26px]",
        tone === "pos" && "text-pos", tone === "neg" && "text-neg", tone === "warn" && "text-warn",
      )}>
        {valor}
      </div>
      {sub && <div className="mt-1 txt-corpo text-muted-foreground">{sub}</div>}
    </div>
  );
}

/**
 * Empty state da casa: ícone suave num círculo, frase curta acolhedora, dica
 * opcional e ação quando couber. `compacto` para listas dentro de cards.
 */
export function EstadoVazio({ Icone, titulo, dica, acao, compacto, className }: {
  Icone: LucideIcon; titulo: ReactNode; dica?: ReactNode; acao?: ReactNode;
  compacto?: boolean; className?: string;
}) {
  return (
    <div className={cn(
      "flex flex-col items-center gap-2.5 text-center",
      compacto ? "py-5" : "py-9",
      className,
    )}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full surface-2">
        <Icone size={19} className="text-muted-foreground" aria-hidden />
      </span>
      <p className="txt-corpo font-medium">{titulo}</p>
      {dica && <p className="max-w-[44ch] txt-corpo leading-relaxed text-muted-foreground">{dica}</p>}
      {acao}
    </div>
  );
}

const ICONE_DICA: Record<Dica["tone"], LucideIcon> = {
  alerta: AlertTriangle, atencao: AlertTriangle, boa: PartyPopper, info: Sparkles,
};
const COR_DICA: Record<Dica["tone"], string> = {
  alerta: "hsl(var(--negative))", atencao: "hsl(var(--warning))",
  boa: "hsl(var(--positive))", info: "hsl(var(--primary))",
};

/**
 * Dica em dois níveis (frase bold + detalhe muted), estilo "Dicas do Settle".
 *
 * TODAS AS DICAS APARECEM QUANDO HÁ ESPAÇO. O pedido dele veio com print: "não deveria
 * aparecer tudo, visto que a parte de baixo tá o restante do quadrado sem dados e tem
 * espaço pra mostrar tudo?". Ele está certo, e o quadro vazio tinha uma causa exata: no
 * desktop o card das dicas é `flex-1` numa coluna que fecha na altura do Checklist, então
 * ele ESTICA, e cortar em três deixava metade do quadro em branco com o conteúdo pronto
 * na memória.
 *
 * `limiteNoMobile` guarda o único lugar onde cortar ainda faz sentido: abaixo de `lg` a
 * coluna vira uma pilha, o card encolhe até o conteúdo (não sobra quadro nenhum para
 * preencher) e cada dica a mais é só rolagem entre ele e o Checklist, que é o trabalho do
 * dia. As dicas cortadas continuam NO DOM e aparecem sozinhas a partir de `lg`: media
 * query não pisca na primeira pintura e não discorda do CSS que desenhou a coluna, que é
 * o que um hook de largura faria.
 */
export function DicasDoOutliers({ dicas, titulo = false, limiteNoMobile }: {
  dicas: Dica[]; titulo?: boolean; limiteNoMobile?: number;
}) {
  if (!dicas.length) return null;
  return (
    <div className="space-y-2">
      {titulo && (
        <div className="flex items-center gap-2 txt-corpo font-semibold">
          <Sparkles size={15} className="text-primary" aria-hidden /> Dicas do Settle
        </div>
      )}
      {dicas.map((d, i) => {
        const Icone = ICONE_DICA[d.tone];
        const cor = COR_DICA[d.tone];
        const soNoDesktop = limiteNoMobile !== undefined && i >= limiteNoMobile;
        return (
          <div key={d.id} className={cn(
            "items-start gap-2.5 rounded-xl px-3.5 py-2.5 hairline item-hover",
            soNoDesktop ? "hidden lg:flex" : "flex",
          )}
            style={{ background: "hsl(var(--secondary) / .5)", animationDelay: `${i * 40}ms` }}>
            <IconChip Icone={Icone} cor={cor} tamanho={28} />
            {/* a frase carrega o fato; o detalhe responde ao "e daí?" */}
            <div className="min-w-0 txt-corpo leading-relaxed">
              <span className="font-semibold">{d.texto}</span>
              {d.detalhe && <span className="text-muted-foreground">. {d.detalhe}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Bloco({ titulo, desc, children, className, Icone, corIcone, acao }: {
  titulo?: string; desc?: string; children: ReactNode; className?: string;
  Icone?: LucideIcon; corIcone?: string; acao?: ReactNode;
}) {
  return (
    // min-w-0: como item de grid/flex, o bloco precisa poder encolher (senão estica a página no mobile).
    <section className={cn("min-w-0 rounded-2xl bg-card p-4 hairline card-hover md:p-5", className)}>
      {titulo && (
        // flex-wrap + basis: no mobile a ação (segmented, botão) desce pra própria
        // linha em vez de espremer o título numa coluna de 3 palavras.
        <div className="flex flex-wrap items-center gap-2.5">
          {Icone && <IconChip Icone={Icone} cor={corIcone ?? "hsl(var(--primary))"} tamanho={30} />}
          <div className="min-w-0 grow basis-56">
            <h2 className="text-[15px] font-semibold">{titulo}</h2>
            {desc && <p className="mt-0.5 txt-corpo text-muted-foreground">{desc}</p>}
          </div>
          {acao}
        </div>
      )}
      <div className={cn(titulo && "mt-3.5")}>{children}</div>
    </section>
  );
}
