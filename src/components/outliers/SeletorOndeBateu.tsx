/**
 * "Onde bateu" em lista dropdown: trigger na cor do cartão/conta, lista ao abrir.
 * Substitui a grade de chips (spec lab V1, aprovada pelo dono).
 */

import { useState, type CSSProperties } from "react";
import { Check, ChevronDown, Landmark } from "lucide-react";
import { marcaEDono, type OpcaoOnde } from "@/components/outliers/ondeBateu";
import { SeloBanco } from "@/components/outliers/logosBancos";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Cartao } from "@/types/outliers";
import { cn } from "@/lib/utils";

function cartaoDe(cartoes: Cartao[], onde: string) {
  return cartoes.find(c => c.nome === onde);
}

function accentDe(op: OpcaoOnde, cartoes: Cartao[]): string {
  if (op.deConta) return "var(--bank-conta)";
  return cartaoDe(cartoes, op.onde)?.cor ?? "var(--bank-conta)";
}

function fundoCartao(op: OpcaoOnde, cartoes: Cartao[], ativo: boolean): CSSProperties {
  const accent = accentDe(op, cartoes);
  if (op.deConta) {
    return {
      background: ativo
        ? "linear-gradient(135deg, hsl(var(--primary) / .55), hsl(var(--primary-glow) / .32))"
        : "linear-gradient(135deg, hsl(var(--primary) / .38), hsl(var(--primary-glow) / .18))",
    };
  }
  const forte = ativo ? 82 : 68;
  const suave = ativo ? 48 : 32;
  return {
    background: `linear-gradient(135deg, color-mix(in srgb, ${accent} ${forte}%, #0a0a0a ${100 - forte}%), color-mix(in srgb, ${accent} ${suave}%, transparent))`,
  };
}

function textoEscuro(op: OpcaoOnde, cartoes: Cartao[]): boolean {
  const a = accentDe(op, cartoes);
  return a.includes("mlivre") || a.includes("FFE600");
}

function SeloOnde({ onde, cartoes, tamanho = 20, deConta = false }: {
  onde: string; cartoes: Cartao[]; tamanho?: number; deConta?: boolean;
}) {
  const cartao = deConta ? undefined : cartaoDe(cartoes, onde);
  if (!cartao) {
    return (
      <span className="grid shrink-0 place-items-center rounded-full ring-2 ring-white/25"
        style={{
          width: tamanho, height: tamanho,
          background: "hsl(0 0% 100% / .22)", color: "white",
        }}>
        <Landmark size={Math.round(tamanho * 0.55)} aria-hidden />
      </span>
    );
  }
  return (
    <SeloBanco nome={cartao.nome} tamanho={tamanho} cor={cartao.cor} sobreCor={cartao.cor} />
  );
}

function NomeSobreCor({ rotulo, ativo, escuro }: {
  rotulo: string; ativo: boolean; escuro: boolean;
}) {
  const { marca, dono } = marcaEDono(rotulo);
  const titulo = escuro ? "text-gray-900" : "text-white";
  const subt = escuro
    ? (ativo ? "text-gray-800" : "text-gray-700")
    : (ativo ? "text-white" : "text-white/85");
  return (
    <span className="min-w-0 flex-1 overflow-hidden text-left leading-tight">
      <span className={cn("block truncate txt-corpo font-bold drop-shadow-sm", titulo)}>
        {marca}
      </span>
      {dono && (
        <span className={cn("block truncate txt-secundario font-semibold", subt)}>
          {dono}
        </span>
      )}
    </span>
  );
}

function MarcadorAtivo({ ativo, escuro }: { ativo: boolean; escuro: boolean }) {
  return (
    <span className={cn(
      "grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-all",
      ativo
        ? escuro
          ? "border-gray-900 bg-gray-900 text-white"
          : "border-white bg-white text-gray-900"
        : escuro
          ? "border-gray-900/35 bg-transparent"
          : "border-white/45 bg-white/10",
    )}>
      {ativo && <Check size={11} strokeWidth={3} aria-hidden />}
    </span>
  );
}

function LinhaOnde({ op, ativo, cartoes, aoEscolher }: {
  op: OpcaoOnde; ativo: boolean; cartoes: Cartao[];
  aoEscolher: (op: OpcaoOnde) => void;
}) {
  const escuro = textoEscuro(op, cartoes);
  return (
    <button type="button" role="radio" aria-checked={ativo} aria-label={op.rotulo}
      onClick={() => aoEscolher(op)}
      className={cn(
        "onde-linha-cor flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all",
        ativo ? "shadow-lg ring-2 ring-inset ring-white/30" : "opacity-90 hover:opacity-100 hover:shadow-md",
      )}
      style={fundoCartao(op, cartoes, ativo)}>
      <SeloOnde onde={op.onde} cartoes={cartoes} tamanho={34} deConta={op.deConta} />
      <NomeSobreCor rotulo={op.rotulo} ativo={ativo} escuro={escuro} />
      <MarcadorAtivo ativo={ativo} escuro={escuro} />
    </button>
  );
}

function RotuloGrupo({ texto }: { texto: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 px-1" aria-hidden>
      <span className="eyebrow shrink-0">{texto}</span>
      <span className="h-px min-w-0 flex-1" style={{ background: "hsl(var(--foreground) / 0.09)" }} />
    </div>
  );
}

export default function SeletorOndeBateu({ opContas, opCartoes, dividindo, chaveAtiva, cartoes, aoEscolher, rotuloId }: {
  opContas: OpcaoOnde[];
  opCartoes: OpcaoOnde[];
  dividindo: boolean;
  chaveAtiva: string;
  cartoes: Cartao[];
  aoEscolher: (op: OpcaoOnde) => void;
  rotuloId: string;
}) {
  const [aberto, setAberto] = useState(false);
  const flat = dividindo ? null : [...opCartoes, ...opContas];
  const sel = (flat ?? [...opContas, ...opCartoes]).find(o => o.chave === chaveAtiva)
    ?? opCartoes[0] ?? opContas[0];
  if (!sel) return null;

  const escuro = textoEscuro(sel, cartoes);

  return (
    <div role="radiogroup" aria-labelledby={rotuloId}>
      <Popover open={aberto} onOpenChange={setAberto} modal={false}>
        <PopoverTrigger asChild>
          <button type="button"
            role={aberto ? "button" : "radio"}
            aria-checked={aberto ? undefined : true}
            aria-haspopup="listbox"
            aria-expanded={aberto}
            aria-label={aberto ? `onde bateu, atual ${sel.rotulo}` : sel.rotulo}
            className={cn(
              "onde-linha-cor flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left shadow-md transition-all",
              "ring-1 ring-black/10 hover:shadow-lg",
            )}
            style={fundoCartao(sel, cartoes, true)}>
            <SeloOnde onde={sel.onde} cartoes={cartoes} tamanho={36} deConta={sel.deConta} />
            <NomeSobreCor rotulo={sel.rotulo} ativo escuro={escuro} />
            <ChevronDown size={16}
              className={cn("shrink-0 transition-transform",
                escuro ? "text-gray-900" : "text-white",
                aberto && "rotate-180")}
              aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6}
          collisionPadding={8}
          className="w-[var(--radix-popover-trigger-width)] min-w-0 max-w-[calc(100vw-2rem)] overflow-x-hidden p-2"
          onOpenAutoFocus={e => e.preventDefault()}>
          <div role="listbox" aria-label="cartões e contas"
            className="grid max-h-[min(320px,55vh)] min-w-0 gap-1.5 overflow-x-hidden overflow-y-auto overscroll-contain scrollbar-thin"
            onWheel={e => e.stopPropagation()}>
            {dividindo ? (
              <>
                <RotuloGrupo texto="Contas" />
                {opContas.map(op => (
                  <LinhaOnde key={op.chave} op={op} ativo={chaveAtiva === op.chave}
                    cartoes={cartoes}
                    aoEscolher={o => { aoEscolher(o); setAberto(false); }} />
                ))}
                <RotuloGrupo texto="Cartões" />
                {opCartoes.map(op => (
                  <LinhaOnde key={op.chave} op={op} ativo={chaveAtiva === op.chave}
                    cartoes={cartoes}
                    aoEscolher={o => { aoEscolher(o); setAberto(false); }} />
                ))}
              </>
            ) : flat!.map(op => (
              <LinhaOnde key={op.chave} op={op} ativo={chaveAtiva === op.chave}
                cartoes={cartoes}
                aoEscolher={o => { aoEscolher(o); setAberto(false); }} />
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
