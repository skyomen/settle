import { useEffect, useRef } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa } from "@/components/outliers/DialogoDaCasa";
import { fmtBRLcent, mesLongo } from "@/lib/outliers";
import type { FaturaPagaAfetada } from "@/lib/protecaoFaturaPaga";
import type { EstadoOutliers } from "@/types/outliers";

export default function ConfirmacaoFaturaPaga({
  estado, alteracoes, aoCancelar, aoConfirmar,
}: {
  estado: EstadoOutliers;
  alteracoes: readonly FaturaPagaAfetada[];
  aoCancelar: () => void;
  aoConfirmar: () => void;
}) {
  const aberto = alteracoes.length > 0;
  const confirmando = useRef(false);

  useEffect(() => {
    if (aberto) confirmando.current = false;
  }, [aberto, alteracoes]);

  const confirmarUmaVez = () => {
    if (confirmando.current) return;
    confirmando.current = true;
    aoConfirmar();
  };

  return (
    <AlertDialog
      open={aberto}
      onOpenChange={(proximo) => {
        if (!proximo && !confirmando.current) aoCancelar();
      }}
    >
      <AlertaDaCasa marca="fatura paga">
        <AlertDialogHeader>
          <AlertDialogTitle>Alterar uma fatura que já foi paga?</AlertDialogTitle>
          <AlertDialogDescription>
            Este lançamento muda o valor previsto de uma fatura marcada como paga.
            O pagamento já registrado será preservado; confira a diferença antes de continuar.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="grid gap-2" aria-label="faturas pagas afetadas">
          {alteracoes.map(a => (
            <div key={`${a.cartao}:${a.mi}`} className="rounded-xl p-3 hairline surface-2">
              <p className="txt-corpo font-medium text-foreground">
                {a.cartao} · {mesLongo(estado, a.mi)}
              </p>
              <p className="nums mt-1 txt-corpo text-foreground">
                Previsto: {fmtBRLcent(a.previstoAntes)} → {fmtBRLcent(a.previstoDepois)}
              </p>
              <p className="nums mt-0.5 txt-secundario text-muted-foreground">
                Impacto: {fmtBRLcent(a.impacto, true)} · pago preservado: {fmtBRLcent(a.valorPago)}
              </p>
            </div>
          ))}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Voltar sem alterar</AlertDialogCancel>
          <AlertDialogAction onClick={confirmarUmaVez}>Alterar mesmo assim</AlertDialogAction>
        </AlertDialogFooter>
      </AlertaDaCasa>
    </AlertDialog>
  );
}
