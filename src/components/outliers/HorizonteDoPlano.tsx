import { useOutliers } from "@/contexts/OutliersContext";
import { mesLabel } from "@/lib/outliers";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export function HorizonteDoPlano() {
  const { estado, setConfig } = useOutliers();
  const rolante = estado.config.horizonte?.rolante ?? true;

  return (
    <div className="rounded-xl px-3.5 py-2.5 txt-corpo hairline" style={{ background: "hsl(var(--secondary) / .40)" }}>
      <div className="eyebrow">Horizonte do plano</div>
      <div className="nums mt-0.5 font-display font-medium">
        {mesLabel(estado, 0)} → {mesLabel(estado, estado.config.totalMeses - 1)} · {estado.config.totalMeses} meses
      </div>

      <div className="mt-2.5 flex items-start justify-between gap-3 border-t border-border/70 pt-2.5">
        <Label htmlFor="cfg-rolante" className="cursor-pointer txt-corpo font-medium">
          Horizonte rolante de 5 anos
          <span className="mt-0.5 block txt-secundario font-normal leading-relaxed text-muted-foreground">
            o plano sempre enxerga 5 anos à frente: recorrentes seguem até seu encerramento,
            parcelados param na última parcela. Desligado, o fim fica onde está hoje.
          </span>
        </Label>
        <Switch id="cfg-rolante" checked={rolante}
          onCheckedChange={v => setConfig({ horizonte: { rolante: v, anos: 5 } })}
          aria-label="Horizonte rolante de 5 anos" />
      </div>
    </div>
  );
}
