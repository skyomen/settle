import { cn } from "@/lib/utils";

/**
 * O SELO "MANUAL" (Fase 4, desenho §3; nó T34; DEC-O-0015): a conta ou o cartão do plano que
 * nenhum banco conectado alimenta segue à mão. Quem decide é `instrumentoManual` (lib/doBanco);
 * sem fonte do banco, ninguém o pede.
 */
export function SeloManual({ className }: { className?: string }) {
  return (
    <span title="Nenhum banco conectado alimenta este: segue à mão"
      className={cn("inline-flex shrink-0 items-center rounded-full border border-border px-2 py-px txt-micro font-medium leading-none text-muted-foreground", className)}>
      manual
    </span>
  );
}
