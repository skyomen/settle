/**
 * Data no calendário brasileiro (dd/mm/aaaa na tela, ISO por baixo).
 * O calendário nativo abre pelo ícone; a digitação segue a máscara da casa.
 */

import { ComponentProps, useEffect, useRef, useState } from "react";
import { Calendar } from "lucide-react";
import { Input } from "@/components/ui/input";
import { dataCompleta, isoDeDataCompleta, mascaraDataBR, partesDaData } from "@/lib/outliers";
import { cn } from "@/lib/utils";

type Base = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type" | "inputMode">;

export default function InputDataBR({
  valor, aoMudar, className, id, ...resto
}: Base & {
  valor: string;
  aoMudar: (iso: string) => void;
}) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState(() =>
    valor && partesDaData(valor) ? dataCompleta(valor) : "",
  );

  useEffect(() => {
    const esperado = valor && partesDaData(valor) ? dataCompleta(valor) : "";
    setTexto(esperado);
  }, [valor]);

  const aplicar = (bruto: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(bruto) && partesDaData(bruto)) {
      aoMudar(bruto);
      setTexto(dataCompleta(bruto));
      return;
    }
    const mascarado = mascaraDataBR(bruto);
    setTexto(mascarado);
    if (mascarado.length === 10) {
      const iso = isoDeDataCompleta(mascarado);
      if (iso) aoMudar(iso);
    } else if (mascarado === "") {
      aoMudar("");
    }
  };

  return (
    <div className="relative">
      <Input id={id} type="text" inputMode="numeric" placeholder="dd/mm/aaaa"
        lang="pt-BR"
        className={cn("nums h-8 pr-9 txt-corpo", className)}
        value={texto}
        onChange={(e) => aplicar(e.target.value)}
        {...resto} />
      <input ref={pickerRef} type="date" tabIndex={-1} aria-hidden
        className="pointer-events-none absolute h-0 w-0 opacity-0"
        lang="pt-BR"
        value={partesDaData(valor) ? valor : ""}
        onChange={(e) => aplicar(e.target.value)} />
      <button type="button"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        aria-label="Abrir calendário"
        onClick={() => pickerRef.current?.showPicker?.()}>
        <Calendar size={14} aria-hidden />
      </button>
    </div>
  );
}
