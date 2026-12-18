// O LEMBRETE DE RENOVAR AS CONEXÕES NO INÍCIO (Fase 4, DEC-O-0020; nó T34): o miolo mora no
// pedaço da nuvem, junto da Config de conexões, e só carrega no MODE "nuvem", como a Config faz.
// No build padrão o Rollup apaga o ramo e o pedaço nem é pedido.

import { Suspense, lazy } from "react";
import { useOutliers } from "@/contexts/OutliersContext";

const Aviso = import.meta.env.MODE === "nuvem"
  ? lazy(() => import("@/components/nuvem/ConexoesDaConfig").then(m => ({ default: m.AvisoDeRenovacao })))
  : null;

export function LembreteDasConexoes({ className }: { className?: string }) {
  const { doBanco } = useOutliers();
  if (!Aviso || !doBanco) return null;
  return <Suspense fallback={null}><Aviso className={className} /></Suspense>;
}
