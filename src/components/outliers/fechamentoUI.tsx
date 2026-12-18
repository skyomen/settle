// Peças compartilhadas entre o WIZARD DE FECHAMENTO, o HISTÓRICO do mês fechado e a
// RÉGUA DO TEMPO: as telas mostram o mesmo retrato, a mesma lista de ajustes e o
// mesmo convite, umas antes de gravar e outras depois. Uma voz só, um formato só.
//
// As leituras daqui NÃO são motor: `lib/fechamento.ts` continua o único dono das
// regras (podeFechar, pendentesDoMes, saldoEsperado, diferenca). Este arquivo só
// compõe essas respostas na pergunta que a interface faz: "dá para fechar agora?"
// e "ficou algum mês para trás?".

import { ChevronRight, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Ajuste, EstadoOutliers, ExecucaoMes, SnapshotFechamento } from "@/types/outliers";
import {
  diferenca, estaFechado, execucaoDoMes, fechamentoVigente, pendentesDoMes, podeFechar,
  saldoEsperado,
} from "@/lib/fechamento";
import { fmtBRL } from "@/lib/outliers";
import { cn } from "@/lib/utils";

/**
 * dd/mm de um ISO qualquer. Data pura (yyyy-mm-dd) é ancorada na meia-noite LOCAL:
 * `new Date("2026-08-01")` sozinho lê meia-noite UTC, que aqui ainda é dia 31.
 * Carimbo completo (fechadoEm, em) segue o caminho normal e imprime o dia local
 * do gesto, o mesmo que o dono viu no relógio ao fechar o mês.
 */
export function dataCurta(iso: string): string {
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

/**
 * O mês está PRONTO PARA O RITUAL: nada pendente no checklist (`pendentesDoMes`
 * vazio, e `podeFechar` de acordo) e a diferença resolvida, isto é, o extrato foi
 * informado e bate com o saldo esperado do motor.
 *
 * Convite, nunca gatilho: quem fecha é o dono. Mês já fechado não convida de novo.
 */
export function prontoParaFechar(estado: EstadoOutliers, mi: number): boolean {
  if (estaFechado(execucaoDoMes(estado, mi))) return false;
  if (pendentesDoMes(estado, mi).length > 0 || !podeFechar(estado, mi)) return false;
  const informado = execucaoDoMes(estado, mi).saldoInformado;
  return !!informado && diferenca(informado.valor, saldoEsperado(estado, mi)) === 0;
}

/** O mês foi operado: alguém tickou, ajustou ou informou o extrato dele. */
function foiOperado(ex: ExecucaoMes): boolean {
  return Object.keys(ex.ticks).length > 0 || ex.ajustes.length > 0 || ex.saldoInformado != null;
}

/**
 * Meses que ficaram para trás com o ritual pela metade: já operados e nunca
 * fechados, em ordem (o mais antigo primeiro, que é a ordem em que o motor
 * encadeia os saldos). Mês passado em que ninguém encostou NÃO entra: é história
 * que o plano nunca executou, e cobrar por ela seria alarme falso.
 */
export function mesesAbertosAtras(estado: EstadoOutliers, hojeIdx: number): number[] {
  const out: number[] = [];
  const fim = Math.min(hojeIdx, estado.config.totalMeses);
  for (let mi = 0; mi < fim; mi++) {
    const ex = execucaoDoMes(estado, mi);
    if (!estaFechado(ex) && foiOperado(ex)) out.push(mi);
  }
  return out;
}

/**
 * Chip de cabeçalho das telas quando o mês selecionado está fechado: diz o estado
 * e leva ao retrato, que mora na Visão Geral. O chip INTEIRO é o link (um alvo, um
 * affordance), então nenhum texto precisa vestir a cor de link, que sobre o papel
 * claro não alcançaria AA no tamanho de chip.
 */
export function ChipMesFechado({ estado, mi, className }: {
  estado: EstadoOutliers; mi: number; className?: string;
}) {
  const f = fechamentoVigente(execucaoDoMes(estado, mi));
  if (!f) return null;
  return (
    <Link to="/" className={cn("chip item-hover", className)}
      title={`fechado em ${dataCurta(f.em)}, sobra real ${fmtBRL(f.resumo.sobra)}`}>
      <SeloFechado tamanho={14} />
      <span>mês fechado</span>
      <span className="text-muted-foreground">ver histórico</span>
      <ChevronRight size={12} className="text-muted-foreground" aria-hidden />
    </Link>
  );
}

/** Selo redondo de check no mint do dinheiro certo: o mês fechou e bateu. */
export function SeloFechado({ tamanho = 13 }: { tamanho?: number }) {
  return (
    <span aria-label="mês fechado"
      className="inline-grid shrink-0 place-items-center rounded-full align-middle"
      style={{
        width: tamanho, height: tamanho,
        background: "hsl(var(--positive) / .22)", color: "hsl(var(--positive))",
      }}>
      <svg width={Math.round(tamanho * 0.66)} height={Math.round(tamanho * 0.66)}
        viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={4}
        strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20 6 9 17l-5-5" />
      </svg>
    </span>
  );
}

/** Contador com plural certo, ou a frase de vazio. */
export function tituloAjustes(n: number, vazio: string): string {
  return n === 0 ? vazio : `${n} ${n === 1 ? "ajuste registrado" : "ajustes registrados"}`;
}

/** Os quatro números do retrato do mês: entradas, saídas, sobra e saldo final. */
export function NumerosDoSnapshot({ snap, tamanho = 21 }: {
  snap: SnapshotFechamento; tamanho?: number;
}) {
  const numeros = [
    { rotulo: "Entradas", valor: snap.entradas, classe: "text-pos" },
    { rotulo: "Saídas", valor: snap.saidas, classe: "text-foreground" },
    { rotulo: "Sobra", valor: snap.sobra, classe: snap.sobra >= 0 ? "text-pos" : "text-neg" },
    { rotulo: "Saldo final", valor: snap.saldoFinal, classe: "text-foreground" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {numeros.map(n => (
        <div key={n.rotulo} className="rounded-xl p-3 hairline"
          style={{ background: "hsl(var(--secondary) / .4)" }}>
          <div className="txt-secundario text-muted-foreground">{n.rotulo}</div>
          <div className={cn("nums mt-0.5 font-display font-semibold tracking-tight", n.classe)}
            style={{ fontSize: tamanho }}>
            {fmtBRL(n.valor)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Ajustes do mês. Com `aoRemover` cada linha ganha a lixeira, que só existe antes de fechar. */
export function ListaAjustes({ ajustes, aoRemover }: {
  ajustes: Ajuste[]; aoRemover?: (id: string) => void;
}) {
  if (ajustes.length === 0) return null;

  return (
    <ul className="space-y-1.5">
      {ajustes.map(a => (
        <li key={a.id} className="flex items-center gap-2.5 rounded-xl px-3 py-2 surface-2">
          <div className="min-w-0 flex-1">
            <div className="truncate txt-corpo font-medium">{a.descricao}</div>
            <div className="txt-secundario text-muted-foreground">
              {a.tipo === "lancamento" ? "lançamento, entra no caixa do mês" : "justificativa, fica só como nota"}
              {a.categoria ? `, ${a.categoria}` : ""}
            </div>
          </div>
          <span className={cn("nums shrink-0 txt-corpo font-semibold",
            a.tipo === "justificativa" ? "text-muted-foreground"
              : a.valor >= 0 ? "text-pos" : "text-neg")}>
            {fmtBRL(a.valor, true)}
          </span>
          {aoRemover && (
            <button type="button" aria-label={`remover o ajuste ${a.descricao}`}
              onClick={() => aoRemover(a.id)}
              className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Trash2 size={14} aria-hidden />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
