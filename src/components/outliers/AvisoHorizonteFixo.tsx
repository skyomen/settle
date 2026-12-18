import { useOutliers } from "@/contexts/OutliersContext";
import { anoMes, mesLabel } from "@/lib/outliers";
import { Button } from "@/components/ui/button";

/** O limite fixo só muda por decisão explícita, mesmo quando hoje já passou dele. */
export function AvisoHorizonteFixo() {
  const { estado, expandirHorizonteAteHoje } = useOutliers();
  if (estado.config.horizonte?.rolante !== false) return null;
  const hoje = new Date();
  const ultimo = estado.config.totalMeses - 1;
  const fim = anoMes(estado, ultimo);
  if (new Date(hoje.getFullYear(), hoje.getMonth(), 1) <= new Date(fim.ano, fim.mes - 1, 1)) return null;
  const anos = estado.config.horizonte.anos ?? 5;

  return (
    <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 txt-corpo">
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-semibold">Hoje está fora do horizonte fixo</p>
        <p className="mt-1 text-muted-foreground">
          O plano termina em {mesLabel(estado, ultimo)}.
          {" "}Expandir inclui hoje e os próximos {anos} anos, preservando o histórico e mantendo o horizonte fixo.
        </p>
      </div>
      <Button type="button" size="sm" onClick={() => expandirHorizonteAteHoje()}>
        Expandir horizonte
      </Button>
    </div>
  );
}
