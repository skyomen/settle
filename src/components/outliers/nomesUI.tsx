// Peças comuns do gerenciador de nomes (categorias, spec 31/07,
// itens 3 e 4). Eles falam da mesma coisa, um nome que vale em N lançamentos, e
// mereciam a mesma linha na tela e a mesma frase de contagem. Ficaram aqui para não
// virarem duas versões que envelhecem separadas.

import { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** "1 linha" no singular, sempre: contagem é conversa, não relatório. */
export function fraseLinhas(n: number): string {
  return n === 1 ? "1 linha" : `${n} linhas`;
}

/** A contagem em pílula discreta, do lado do nome. */
export function PilulaLinhas({ linhas }: { linhas: number }) {
  return (
    <span className="nums shrink-0 rounded-full px-2 py-[3px] txt-secundario text-muted-foreground hairline">
      {fraseLinhas(linhas)}
    </span>
  );
}

/**
 * Uma linha da lista. `flex-wrap` de propósito: em 390px o nome fica em cima e os
 * botões descem, em vez de espremerem o nome numa coluna de três letras.
 */
export function ItemDeNome({ children, className, elemento = "li" }: {
  children: ReactNode; className?: string; elemento?: "li" | "div";
}) {
  const Tag = elemento;
  return (
    <Tag
      className={cn("rounded-xl px-3 py-2.5 hairline item-hover", className)}
      style={{ background: "hsl(var(--secondary) / .4)" }}
    >
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </Tag>
  );
}

/**
 * O nome, do jeito que ele encabeça a linha. `truncate` porque a linha do papel de
 * repasse carrega o selo junto e, sem isso, um nome comprido empurrava um dos botões
 * para a linha de baixo, sozinho.
 */
export function NomeDaLinha({ nome }: { nome: string }) {
  return (
    <span
      className="min-w-0 grow basis-24 truncate font-display txt-corpo font-semibold tracking-tight"
      title={nome}
    >
      {nome}
    </span>
  );
}

/** Os botões da linha, sempre juntos: separados, um deles cai sozinho na quebra. */
export function AcoesDoNome({ children }: { children: ReactNode }) {
  return <span className="ml-auto flex shrink-0 items-center gap-0.5">{children}</span>;
}

/**
 * O campo do diálogo de renomear, igual nos dois gerenciadores. `autoFocus` porque
 * quem abriu o diálogo veio para digitar: o cursor já espera lá.
 */
export function CampoNomeNovo({ id, valor, aoMudar }: {
  id: string; valor: string; aoMudar: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="eyebrow">Nome novo</Label>
      <Input
        id={id} value={valor} autoFocus
        onChange={e => aoMudar(e.target.value)}
        className="h-9"
      />
    </div>
  );
}

/** Bloco de aviso em âmbar, para o que o dono precisa ler ANTES de confirmar. */
export function Aviso({ children }: { children: ReactNode }) {
  return (
    <div
      className="rounded-xl px-3 py-2.5 txt-corpo leading-relaxed hairline"
      style={{ background: "hsl(var(--warning) / .10)", borderColor: "hsl(var(--warning) / .35)" }}
    >
      {children}
    </div>
  );
}
