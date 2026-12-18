import { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EstadoOutliers } from "@/types/outliers";
import type { BrutoDoBanco, FonteDoBanco, JanelaDoBanco } from "@/lib/doBanco/tipos";
import { janelaDoBanco } from "@/lib/doBanco";
import { hojeISO } from "@/lib/avulsas";

export interface LeituraDoBancoNoApp {
  /** null até a primeira leitura chegar */
  bruto: BrutoDoBanco | null;
  lendo: boolean;
  erro: string | null;
  /** pede a leitura nova ao servidor e relê; falhar o pedido não impede reler o que já está lá */
  atualizar: () => Promise<void>;
  /** só relê o que o servidor já tem, sem pedir leitura nova à Pluggy */
  reler: () => Promise<boolean>;
  /** uma leitura à parte, de outra janela (os 6 meses do pente fino), sem trocar o bruto da tela */
  lerJanela: (janela: JanelaDoBanco) => Promise<BrutoDoBanco>;
}

/**
 * O BRUTO DO BANCO NO APP (Fase 4, §1.7): lido depois que o plano abriu (a janela depende
 * dele), de novo a cada volta ao primeiro plano e no Atualizar. Sem realtime: a varredura é
 * diária e abrir o app já basta. Sem fonte (modo local), nada é lido e a resposta é null.
 */
export function useLeituraDoBanco(
  fonte: FonteDoBanco | undefined, planoAberto: boolean, estadoAtual: MutableRefObject<EstadoOutliers>,
): LeituraDoBancoNoApp | null {
  const [bruto, setBruto] = useState<BrutoDoBanco | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // só a leitura mais nova mexe na tela: a resposta lenta de uma mais velha (a da volta ao
  // primeiro plano, a de antes do Atualizar sincronizar) chega depois e é descartada
  const vez = useRef(0);

  const ler = useCallback(async (): Promise<boolean> => {
    if (!fonte) return false;
    const minha = ++vez.current;
    setLendo(true);
    try {
      const lido = await fonte.ler(janelaDoBanco(estadoAtual.current, hojeISO()));
      if (minha === vez.current) {
        setBruto(lido);
        setErro(null);
      }
      return true;
    } catch {
      if (minha === vez.current) setErro("Não deu para ler o banco agora. Toque em Atualizar para tentar de novo.");
      return false;
    } finally {
      if (minha === vez.current) setLendo(false);
    }
  }, [fonte, estadoAtual]);

  useEffect(() => {
    if (!fonte || !planoAberto) return;
    void ler();
    const aoVoltar = () => { if (document.visibilityState === "visible") void ler(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [fonte, planoAberto, ler]);

  const atualizar = useCallback(async () => {
    if (!fonte) return;
    setLendo(true);
    let pediu = true;
    try { await fonte.atualizar(); } catch { pediu = false; }
    const leu = await ler();
    if (!pediu && leu) setErro("O banco não atendeu agora. Estes são os saldos da última leitura.");
  }, [fonte, ler]);

  const lerJanela = useCallback((janela: JanelaDoBanco) => fonte!.ler(janela), [fonte]);

  return useMemo(() => (fonte ? { bruto, lendo, erro, atualizar, reler: ler, lerJanela } : null), [fonte, bruto, lendo, erro, atualizar, ler, lerJanela]);
}
