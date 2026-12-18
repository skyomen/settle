// O campo de valor padrão do app (AJ-F2): máscara contábil em cima do Input do
// shadcn. Controlado por NÚMERO (null = vazio): quem usa não precisa saber da
// máscara, só recebe reais com duas casas.

import { ComponentProps, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { moedaDoTexto, textoDeMoeda } from "@/lib/moeda";
import { cn } from "@/lib/utils";

type BaseInput = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type" | "inputMode">;

export default function InputMoeda({
  valor, aoMudar, permitirNegativo = false, className, ...resto
}: BaseInput & {
  valor: number | null;
  aoMudar: (v: number | null) => void;
  /** cada "-" digitado alterna o sinal (ajustes: positivo entrou, negativo saiu) */
  permitirNegativo?: boolean;
}) {
  // o texto vive aqui para o cursor não brigar com a formatação a cada tecla
  const [texto, setTexto] = useState(() => textoDeMoeda(valor));

  // valor trocado por fora (botão "usar diferença", reabertura de diálogo): re-sincroniza
  useEffect(() => {
    if (moedaDoTexto(texto, permitirNegativo) !== valor) setTexto(textoDeMoeda(valor));
  }, [valor, texto, permitirNegativo]);

  return (
    <Input
      type="text"
      inputMode={permitirNegativo ? "text" : "numeric"}
      placeholder="0,00"
      className={cn("nums", className)}
      value={texto}
      onChange={(e) => {
        const v = moedaDoTexto(e.target.value, permitirNegativo);
        setTexto(v === null ? "" : textoDeMoeda(v));
        aoMudar(v);
      }}
      {...resto}
    />
  );
}
