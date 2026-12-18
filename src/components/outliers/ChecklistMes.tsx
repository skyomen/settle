// CHECKLIST VIVO do mês: os itens executáveis do motor (linhas de conta corrente e a
// fatura consolidada de cada cartão) com tick de um toque. Absorve a lista "Próximos
// eventos" no mês corrente: o que ia bater na conta agora é o que você marca como feito.
//
// Pele RV-F4B: linhas com hairline que acende no hover, check em mint, dia dd/mm com
// eyebrow, valores tabulares e rótulos de seção na gramática de eyebrow da casa.

import { useMemo, useState } from "react";
import { Banknote, CalendarClock, Check, CreditCard, Pencil } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  execucaoDoMes, ItemExecutavel, itensExecutaveis, mesesFuturosComValor,
  podePropagar, realizadoDoItem,
} from "@/lib/fechamento";
import { avulsasCartaoNoMes } from "@/lib/avulsas";
import { anoMes, diaMes, fmtBRLcent } from "@/lib/outliers";
import { Tick } from "@/types/outliers";
import {
  DialogoFatura, DialogoValorReal, EscolhaPropagacao, toastTick,
} from "@/components/outliers/TickFalante";
import AReceberNoChecklist from "@/components/outliers/AReceberNoChecklist";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

/** "pago" para saída, "recebido" para entrada: a mesma marca, duas vozes. */
function verbo(item: ItemExecutavel): { feito: string; fazer: string } {
  return item.tipo === "Entrada"
    ? { feito: "recebido", fazer: "marcar como recebido" }
    : { feito: "pago", fazer: "marcar como pago" };
}

const diaEMes = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

function corDoItem(item: ItemExecutavel, corCartao?: string): string {
  if (item.cartao) return corCartao ?? "hsl(var(--primary))";
  return item.tipo === "Entrada" ? "hsl(var(--positive))" : "hsl(var(--muted-foreground))";
}

function LinhaChecklist({ item, tick, corCartao, aoTickar, aoDestickar, aoAjustar, atraso, mes }: {
  item: ItemExecutavel;
  tick?: Tick;
  corCartao?: string;
  aoTickar: () => void;
  aoDestickar: () => void;
  aoAjustar: () => void;
  atraso: boolean;
  /** o mês (1..12) do mês em execução: com o dia do item vira a data dd/mm */
  mes: number;
}) {
  const pago = !!tick;
  const v = verbo(item);
  const cor = corDoItem(item, corCartao);
  const Icone = item.cartao ? CreditCard : item.tipo === "Entrada" ? Banknote : CalendarClock;
  const realizado = realizadoDoItem(item, tick);
  const mudou = pago && tick?.valorReal !== undefined && tick.valorReal !== item.previsto;

  return (
    <li className={cn(
      "grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-x-2.5 gap-y-1 rounded-xl py-2 pl-2.5 pr-2 hairline item-hover transition-opacity sm:flex",
      pago && "opacity-60",
    )}
      style={{ background: "hsl(var(--secondary) / .4)" }}>
      <button
        type="button" role="checkbox" aria-checked={pago}
        aria-label={pago ? `desmarcar ${item.descricao}` : `${v.fazer}: ${item.descricao}`}
        onClick={() => (pago ? aoDestickar() : aoTickar())}
        className={cn(
          "col-start-1 row-span-2 row-start-1 grid h-11 w-11 shrink-0 place-items-center rounded-md transition-colors sm:h-[22px] sm:w-[22px]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
          pago
            ? "text-positive-foreground"
            : "hairline hover:border-primary/50 hover:bg-primary/10",
        )}
        style={pago ? { background: "hsl(var(--positive))" } : undefined}
      >
        {pago && <Check size={14} strokeWidth={3} aria-hidden />}
      </button>

      <div className="hidden shrink-0 border-r border-border/70 pr-2.5 text-center sm:block">
        <div className="eyebrow txt-micro leading-none">data</div>
        {/* dd/mm no formato do extrato (pedido do dono, 28/07), discreto como era o dia */}
        <div className="nums mt-1 font-display txt-corpo font-bold leading-none">
          {item.dia != null ? diaMes(item.dia, mes) : "s/d"}
        </div>
      </div>

      <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg sm:grid"
        style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}>
        <Icone size={15} aria-hidden />
      </span>

      <div className="col-span-2 col-start-2 row-start-1 min-w-0 flex-1">
        <div className={cn("break-words txt-corpo font-medium sm:truncate", pago && "line-through decoration-1")}>
          {item.descricao}
        </div>
        <div className="txt-secundario text-muted-foreground">
          <span className="sm:hidden">{item.dia != null ? diaMes(item.dia, mes) : "s/d"}: </span>
          {pago
            ? `${v.feito} em ${diaEMes(tick.pagoEm)}${mudou ? ` · previa ${fmtBRLcent(item.previsto)}` : ""}`
            : atraso ? "passou do dia, ainda em aberto" : item.tipo === "Entrada" ? "entra na conta" : "sai da conta"}
        </div>
      </div>

      <span className={cn("nums col-start-2 row-start-2 shrink-0 font-display txt-corpo font-semibold tracking-tight",
        item.tipo === "Entrada" ? "text-positive" : "text-foreground")}>
        {fmtBRLcent(realizado, item.tipo === "Entrada")}
      </span>

      <button
        type="button"
        aria-label={`informar o valor real de ${item.descricao}`}
        onClick={aoAjustar}
        className="col-start-3 row-start-2 grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-auto sm:w-auto sm:p-1.5"
      >
        <Pencil size={14} aria-hidden />
      </button>
    </li>
  );
}

export default function ChecklistMes({ mi, diaHoje }: { mi: number; diaHoje: number | null }) {
  const { estado, tickar, destickar, setValor } = useOutliers();
  const ex = execucaoDoMes(estado, mi);
  const itens = useMemo(() => itensExecutaveis(estado, mi), [estado, mi]);

  /** item com a caixinha de valor aberta (lápis, ou o tick quando é fatura) */
  const [ajustando, setAjustando] = useState<ItemExecutavel | null>(null);
  /** divergência recém-gravada numa linha recorrente, esperando a escolha do dono */
  const [propagar, setPropagar] = useState<{ item: ItemExecutavel; valor: number } | null>(null);

  const pendentes = itens.filter(i => !ex.ticks[i.chave]);
  const pagos = itens.filter(i => ex.ticks[i.chave]);
  const pct = itens.length > 0 ? pagos.length / itens.length : 0;
  const faltando = pendentes.reduce((s, i) => s + (i.tipo === "Saida" ? i.previsto : 0), 0);

  const corCartao = (nome?: string) =>
    nome ? estado.cartoes.find(c => c.nome === nome)?.cor : undefined;

  /**
   * O tick de um toque. Item comum marca na hora e o aviso diz o valor; FATURA sempre
   * passa pela caixinha, porque o valor da fatura é o que mais varia no mês.
   */
  const tickarComVoz = (item: ItemExecutavel) => {
    if (item.cartao) { setAjustando(item); return; }
    tickar(mi, item.chave);
    toastTick(item.descricao, verbo(item).feito, item.previsto, () => destickar(mi, item.chave));
  };

  /**
   * Valor confirmado na caixinha. Grava o tick, avisa com o número e, quando o valor
   * diverge numa linha recorrente de conta corrente, abre a escolha de propagação.
   */
  const confirmarValor = (valor: number) => {
    const item = ajustando;
    if (!item) return;
    // A UI omite o argumento quando bate no previsto; `OutliersContext.tickar` materializa
    // o valor da fatura para uma edição futura das compras não reescrever o pagamento.
    tickar(mi, item.chave, valor === item.previsto ? undefined : valor);
    toastTick(item.descricao, verbo(item).feito, valor, () => destickar(mi, item.chave));
    if (item.linhaId && valor !== item.previsto && podePropagar(estado, item.linhaId, mi)) {
      setPropagar({ item, valor });
    }
  };

  /** Leva o valor novo para os meses futuros que já têm valor nessa linha. */
  const aplicarNosProximos = () => {
    if (!propagar?.item.linhaId) return;
    const { item, valor } = propagar;
    const meses = mesesFuturosComValor(estado, item.linhaId as string, mi);
    for (const m of meses) setValor(item.linhaId as string, m, valor);
    toast.success(`Previsão de ${item.descricao} atualizada`, {
      description: `${fmtBRLcent(valor)} nos ${meses.length} meses seguintes do plano`,
    });
  };

  const mesNum = anoMes(estado, mi).mes;

  const props = (item: ItemExecutavel) => ({
    item,
    tick: ex.ticks[item.chave],
    corCartao: corCartao(item.cartao),
    aoTickar: () => tickarComVoz(item),
    aoDestickar: () => destickar(mi, item.chave),
    aoAjustar: () => setAjustando(item),
    atraso: diaHoje != null && item.dia != null && item.dia < diaHoje,
    mes: mesNum,
  });

  const emAjuste = ajustando;
  const mesesFuturos = propagar?.item.linhaId
    ? mesesFuturosComValor(estado, propagar.item.linhaId, mi).length
    : 0;

  // mês sem item executável ainda pode ter acerto de família para acompanhar: o aviso
  // de vazio fala do que se marca, e a seção da família entra logo abaixo se existir
  if (itens.length === 0) {
    return (
      <div className="space-y-3">
        <p className="py-3 text-sm text-muted-foreground">
          Nada para marcar neste mês. As linhas da conta corrente e as faturas dos cartões aparecem aqui.
        </p>
        <AReceberNoChecklist mi={mi} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="nums txt-corpo font-semibold">
            {pagos.length} de {itens.length} {itens.length === 1 ? "item feito" : "itens feitos"}
          </span>
          <span className="nums txt-corpo text-muted-foreground">
            {faltando > 0 ? `faltam ${fmtBRLcent(faltando)} em saídas` : "nada em aberto por aqui"}
          </span>
        </div>
        <div className="mt-1.5 h-2 rounded-full surface-2" role="presentation">
          <div className="h-full rounded-full transition-[width] duration-500"
            style={{ width: `${(pct * 100).toFixed(1)}%`, background: "hsl(var(--positive))" }} />
        </div>
      </div>

      {/* mês cheio passa de 30 itens: a lista rola dentro do bloco em vez de esticar a
          página e desequilibrar as duas colunas da Visão Geral. */}
      <div className="max-h-[560px] space-y-3 overflow-y-auto pr-0.5">
      {pendentes.length > 0 && (
        <div>
          <div className="eyebrow mb-1.5">em aberto</div>
          <ul className="space-y-1.5">
            {pendentes.map(i => <LinhaChecklist key={i.chave} {...props(i)} />)}
          </ul>
        </div>
      )}

      {pagos.length > 0 && (
        <div>
          <div className="eyebrow mb-1.5 flex items-center gap-1.5">
            <Check size={12} className="text-positive" strokeWidth={3} aria-hidden />
            já resolvidos
          </div>
          <ul className="space-y-1.5">
            {pagos.map(i => <LinhaChecklist key={i.chave} {...props(i)} />)}
          </ul>
        </div>
      )}
      </div>

      {/* fora da rolagem dos itens: o acerto da família fica sempre à vista, e fora da
          contagem de itens e do total de saídas, que ele não é saída nenhuma */}
      <AReceberNoChecklist mi={mi} />

      {emAjuste?.cartao ? (
        <DialogoFatura
          aberto
          cartao={emAjuste.cartao}
          previsto={emAjuste.previsto}
          avulsas={avulsasCartaoNoMes(estado, mi, emAjuste.cartao)}
          aoConfirmar={confirmarValor}
          aoFechar={() => setAjustando(null)}
        />
      ) : emAjuste ? (
        <DialogoValorReal
          aberto
          titulo={`Valor real de “${emAjuste.descricao}”`}
          descricao={`O plano previa ${fmtBRLcent(emAjuste.previsto)}. Informe o que de fato saiu da conta e o item entra no realizado do mês já marcado.`}
          rotuloCampo="Valor real (R$)"
          previsto={emAjuste.previsto}
          inicial={realizadoDoItem(emAjuste, ex.ticks[emAjuste.chave])}
          textoConfirmar="Confirmar valor"
          aoConfirmar={confirmarValor}
          aoFechar={() => setAjustando(null)}
        />
      ) : null}

      {propagar && (
        <EscolhaPropagacao
          aberto
          descricao={propagar.item.descricao}
          valor={propagar.valor}
          previsto={propagar.item.previsto}
          meses={mesesFuturos}
          aoPropagar={aplicarNosProximos}
          aoFechar={() => setPropagar(null)}
        />
      )}
    </div>
  );
}
