// O "+" GLOBAL (AJ-F2, pele RV-F2A; formulário único desde a spec 30/07): o lançamento
// real em segundos, de qualquer tela. Um FAB em tile gradient (respirando, com o hint
// do "n") abre um popover estilo teclado de Pix com O MESMO formulário do "Nova linha"
// de Lançamentos, só que no tamanho COMPACTO: valor gigante já focado, onde bateu em
// grade de chips, budget, quando (hoje) e descrição, com "mais detalhes" para o resto.
//
// Enter lança e fecha, com a micro celebração magenta; Shift+Enter lança e SEGUE no
// próximo (modo metralhadora: o contexto fica, valor e descrição zeram, foco de volta
// no valor, feedback curto que não cobre o popover). Entre aberturas o formulário
// lembra o onde e o budget do último lançamento; a data sempre volta pra hoje.
//
// Quem decide se o lançamento é fato consumado ou compromisso é a DATA, no motor
// (`formaDoLancamento`): aqui não existe escolha de tipo interno nenhuma.

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { LancamentoRapido } from "@/components/outliers/LancamentoRapido";
import { FormTransferencia } from "@/components/outliers/FormTransferencia";
import { SeletorTipoRegistro, type TipoRegistro } from "@/components/outliers/SeletorTipoRegistro";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { TipoLinha } from "@/types/outliers";
import { cn } from "@/lib/utils";

export {
  CHAVE_MEMORIA, marcaEDono, memoriaQuickAdd, rotuloOnde,
} from "@/components/outliers/FormLancamento";

/** True quando o "n" veio de digitação normal e não de um campo de texto. */
export function atalhoQuickAdd(e: KeyboardEvent): boolean {
  if (e.key !== "n" || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return false;
  const alvo = e.target as HTMLElement | null;
  if (!alvo) return true;
  const tag = alvo.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  if (alvo.isContentEditable) return false;
  // dentro de dialog/sheet aberto o "n" é digitação, não atalho
  if (alvo.closest?.('[role="dialog"]')) return false;
  return true;
}

const EVENTO_LANCAR = "outliers:lancar";

/**
 * ABRE O "+" DE QUALQUER LUGAR (Fase 1b, 11/12). No celular o FAB sai de cena e o "+"
 * mora no meio da barra de baixo; os atalhos da tela inicial ("Transferir") também
 * abrem por aqui, já no modo certo. Um evento de janela, e não um contexto novo, porque
 * o QuickAdd é um só e mora no App.
 */
export function abrirLancamento(modo: TipoRegistro = "lancamento"): void {
  window.dispatchEvent(new CustomEvent(EVENTO_LANCAR, { detail: { modo } }));
}

/* `resumoDoLancamento` mudou de casa em 13/08: ele é de quem GRAVA, e o miolo da
   gravação virou `LancamentoRapido`. Reexportado aqui porque este arquivo sempre foi a
   porta desse conjunto. */
export { resumoDoLancamento } from "@/components/outliers/LancamentoRapido";

/**
 * O FAB, e só ele. Ele teve um `gatilho` trocável por algumas horas em 13/08, quando a
 * janela de conferir fatura ia pendurar este mesmo popover num botão de barra. Aquele
 * desenho caiu na tela do dono ("abre no meio da tela, e algumas informações ficam
 * ilegíveis") e virou coluna; a prop foi embora junto, porque API que ninguém chama é peso
 * que o próximo leitor paga só para descobrir que não serve para nada.
 *
 * O que SOBREVIVEU da tentativa, e valeu a viagem, é o `LancamentoRapido`: a gravação
 * deixou de morar aqui, e os dois lugares passaram a usar o mesmo miolo.
 */
export default function QuickAdd() {
  const [aberto, setAberto] = useState(false);
  /** cor do feixe vivo: acompanha entrada/saída do formulário */
  const [tipo, setTipo] = useState<TipoLinha>("Saida");
  const [modo, setModo] = useState<TipoRegistro>("lancamento");
  const [visitouTransferencia, setVisitouTransferencia] = useState(false);
  /* remonta o miolo LIMPO a cada abertura. A `key` é o jeito do React de dizer
     "esqueça tudo": trocar por um efeito que zera campo a campo esqueceria o campo novo
     no dia em que alguém acrescentasse um. */
  const [seq, setSeq] = useState(0);
  // NO CELULAR O "+" ABRE DE BAIXO (Fase 1b): o popover ancorado no FAB ficava torto
  // na tela pequena. O miolo é o mesmo, só a moldura muda; tablet e desktop seguem igual.
  const celular = useIsMobile();

  const abrirLimpo = useCallback(() => {
    setSeq(s => s + 1);
    setTipo("Saida");
    setModo("lancamento");
    setVisitouTransferencia(false);
  }, []);

  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => {
      if (atalhoQuickAdd(e)) {
        e.preventDefault();
        abrirLimpo();
        setAberto(true);
      }
    };
    const pedido = (e: Event) => {
      const modoPedido = (e as CustomEvent<{ modo?: TipoRegistro }>).detail?.modo ?? "lancamento";
      abrirLimpo();
      setModo(modoPedido);
      if (modoPedido === "transferencia") setVisitouTransferencia(true);
      setAberto(true);
    };
    window.addEventListener("keydown", ouvir);
    window.addEventListener(EVENTO_LANCAR, pedido);
    return () => {
      window.removeEventListener("keydown", ouvir);
      window.removeEventListener(EVENTO_LANCAR, pedido);
    };
  }, [abrirLimpo]);

  const miolo = (
    <>
      <div className="px-4 pb-2 pt-4"
        style={{ background: "linear-gradient(180deg, hsl(var(--primary) / 0.08), transparent)" }}>
        <div className="flex items-center justify-between gap-2">
          <span className="wordmark">Novo lançamento</span>
          {!celular && <span className="chip !py-0.5 font-mono txt-micro text-muted-foreground">n</span>}
        </div>
      </div>
      <div className="px-4 pb-4 pt-2">
        <div className="mb-4">
          <SeletorTipoRegistro valor={modo} aoMudar={proximo => {
            setModo(proximo);
            if (proximo === "transferencia") setVisitouTransferencia(true);
          }} />
        </div>
        {/* Alternar guarda o rascunho. hidden tira o modo inativo da navegação
            e da árvore acessível; a abertura seguinte troca a key e limpa tudo. */}
        <div hidden={modo !== "lancamento"} data-testid="quickadd-lancamento">
          <LancamentoRapido key={seq} aoMudarTipo={setTipo} aoRegistrar={() => setAberto(false)} />
        </div>
        {visitouTransferencia && <div hidden={modo !== "transferencia"} data-testid="quickadd-transferencia">
          <FormTransferencia key={seq} compacto focarValor={false}
            aoConcluir={() => setAberto(false)} aoCancelar={() => setAberto(false)} />
        </div>}
      </div>
    </>
  );

  if (celular) {
    return (
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="bottom" data-testid="quickadd-celular"
          className="max-h-[92dvh] overflow-y-auto rounded-t-3xl p-0 pb-[max(1rem,env(safe-area-inset-bottom))]"
          style={{ background: "hsl(var(--card-elevated))" }}>
          <SheetHeader className="sr-only">
            <SheetTitle>Novo lançamento</SheetTitle>
            <SheetDescription>Lance um gasto, uma entrada ou uma transferência.</SheetDescription>
          </SheetHeader>
          {miolo}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={aberto} onOpenChange={(o) => {
      if (o) abrirLimpo();
      setAberto(o);
    }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Lançar gasto rápido (atalho: n)"
          title="Lançar gasto rápido (atalho: n)"
          className="fab-breathe group fixed bottom-[calc(72px+env(safe-area-inset-bottom))] right-2 z-40 grid h-12 w-12 place-items-center rounded-2xl bg-brand-gradient text-primary-foreground transition-transform hover:scale-105 active:scale-95 lg:bottom-8 lg:right-8 lg:h-16 lg:w-16"
          style={{ boxShadow: "0 20px 40px -12px hsl(var(--primary) / 0.5), 0 0 0 1px hsl(var(--primary) / 0.25)" }}
        >
          {/* FAB VIVO: o tile respira (fab-breathe) e o Plus dá o balanço de sino
              ocasional (fab-bell). Ambos morrem sob prefers-reduced-motion. */}
          <Plus className="fab-bell h-7 w-7" strokeWidth={2.5} aria-hidden />
          <span aria-hidden
            className="pointer-events-none absolute -right-1.5 -top-1.5 hidden items-center rounded-full border border-border bg-card px-1.5 py-0.5 font-mono txt-micro leading-none text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 lg:flex">
            n
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={12}
        className="relative w-[min(92vw,360px)] max-h-[min(80vh,640px)] overflow-hidden rounded-3xl p-0"
        style={{
          background: "hsl(var(--card-elevated))",
          borderColor: "hsl(var(--foreground) / 0.12)",
          boxShadow: "0 40px 80px -20px hsl(var(--background) / 0.9), 0 0 60px -20px hsl(var(--primary) / 0.3)",
        }}>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 rounded-3xl modal-vivo",
            modo === "lancamento" && (tipo === "Entrada" ? "modal-vivo-entrada" : "modal-vivo-saida"),
          )}
        />
        <div className="relative z-[1] max-h-[min(80vh,640px)] overflow-y-auto">
          {miolo}
        </div>
      </PopoverContent>
    </Popover>
  );
}
