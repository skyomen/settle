// Motor do backup ligado ao estado do Settle.
//
// `dirigir: true` (uma instância só, no MainLayout) grava o backup toda vez que
// o plano muda, esperando o dedo parar (ESPERA_MS). As demais instâncias só
// leem a situação para mostrar na tela; um evento no window mantém todas em dia.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  DIAS_LIMITE, ESPERA_MS, NOME_BACKUP, ResultadoBackup,
  adotarArquivo, baixarBackup, definirLocalDoArquivo, diasDesde, escolherArquivo, gravarBackup,
  lerHandle, limparHandle, localDoArquivo, primeiroUso, suportaPasta, ultimoBackup,
  erroDoBackup, versaoDoDestino,
} from "@/lib/backup";

export const EVENTO_BACKUP = "outliers-backup";

function avisarMudanca(): void {
  window.dispatchEvent(new CustomEvent(EVENTO_BACKUP));
}

export function useBackup({ dirigir = false }: { dirigir?: boolean } = {}) {
  // NA NUVEM O MOTOR FICA DESLIGADO (decisão de 14/12): o plano se salva lá, com histórico.
  // Ligado, o celular ia ao IndexedDB atrás de um arquivo que nem tem como escolher, e o
  // tropeço dele virava o aviso de cópia segura num plano intacto.
  const { estado, exportar, ehSeed, modoLocal } = useOutliers();
  const [ultimo, setUltimo] = useState<Date | null>(ultimoBackup);
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [local, setLocal] = useState<string | null>(localDoArquivo);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(erroDoBackup);
  const [versao, setVersao] = useState(versaoDoDestino);

  // qualquer gravação, de qualquer instância, atualiza todas as telas
  useEffect(() => {
    let vivo = true;
    const aoMudar = () => {
      setUltimo(ultimoBackup());
      setErro(erroDoBackup());
      setVersao(versaoDoDestino());
      setLocal(localDoArquivo());
      if (suportaPasta()) lerHandle().then(h => { if (vivo) setArquivo(h ? (h.name ?? NOME_BACKUP) : null); });
    };
    window.addEventListener(EVENTO_BACKUP, aoMudar);
    return () => { vivo = false; window.removeEventListener(EVENTO_BACKUP, aoMudar); };
  }, []);

  // sem File System Access não existe handle para procurar: nem abre o IndexedDB
  useEffect(() => {
    if (!suportaPasta() || !modoLocal) return;
    let vivo = true;
    lerHandle().then(h => {
      if (vivo) {
        setArquivo(h ? (h.name ?? NOME_BACKUP) : null);
        setErro(erroDoBackup());
      }
    });
    return () => { vivo = false; };
  }, [modoLocal]);

  /**
   * Gravação automática, debounced longo. Dados de exemplo não viram backup.
   *
   * A espera é de um minuto de propósito (era de segundos): a pasta do dono vive
   * dentro de uma área sincronizada, e cada gravação virava uma notificação do
   * sistema no meio do trabalho. Nada se perde com a espera, porque o estado já
   * está salvo no navegador o tempo todo e a saída da página descarrega o que
   * estiver pendente. Aqui só se guarda a cópia em arquivo.
   */
  useEffect(() => {
    if (!dirigir || ehSeed || !modoLocal) return;
    let pendente = true;
    const gravar = () => {
      if (!pendente) return;
      pendente = false;
      gravarBackup(exportar(), { versao }).then(r => {
        if (r === "sem-permissao" || r === "pulado") pendente = true;
        if (r === "arquivo" || r === "download") avisarMudanca();
      });
    };
    const t = setTimeout(gravar, ESPERA_MS);
    // fechou a aba, trocou de janela ou minimizou: a cópia sai na hora
    const aoSair = () => { if (document.visibilityState === "hidden") gravar(); };
    document.addEventListener("visibilitychange", aoSair);
    window.addEventListener("pagehide", gravar);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", aoSair);
      window.removeEventListener("pagehide", gravar);
    };
  }, [estado, dirigir, ehSeed, modoLocal, exportar, versao]);

  const dias = useMemo(
    () => diasDesde(ultimo ?? primeiroUso()) ?? 0,
    [ultimo],
  );

  const escolherPasta = useCallback(async (): Promise<boolean> => {
    setOcupado(true);
    try {
      const h = await escolherArquivo();
      if (!h) return false;
      const ok = await adotarArquivo(h, { texto: exportar });
      if (ok) setArquivo(h.name ?? NOME_BACKUP);
      avisarMudanca();
      return ok;
    } finally {
      setOcupado(false);
    }
  }, [exportar]);

  /**
   * A anotação de caminho é do ARQUIVO atual, não do app: trocar de arquivo apaga ela
   * junto. Deixar a pasta antiga escrita ali seria pior do que não ter nada, porque a
   * tela apontaria com confiança para o lugar errado.
   */
  const desligarPasta = useCallback(async () => {
    if (!await limparHandle()) return;
    definirLocalDoArquivo("");
    setArquivo(null);
    setLocal(null);
  }, []);

  const anotarLocal = useCallback((caminho: string) => {
    definirLocalDoArquivo(caminho);
    setLocal(localDoArquivo());
  }, []);

  const backupAgora = useCallback(async (): Promise<ResultadoBackup> => {
    setOcupado(true);
    try {
      const r = await gravarBackup(exportar(), { forcar: true });
      avisarMudanca();
      return r;
    } finally {
      setOcupado(false);
    }
  }, [exportar]);

  const baixarAgora = useCallback(() => {
    const r = baixarBackup(exportar());
    avisarMudanca();
    return r;
  }, [exportar]);

  return {
    ultimo, dias, arquivo, local, ocupado,
    // o erro do arquivo é estado do módulo: um evento de qualquer tela o traria para a nuvem
    erro: modoLocal ? erro : null,
    vencido: modoLocal && dias > DIAS_LIMITE,
    suportaPasta: suportaPasta(),
    escolherPasta, desligarPasta, anotarLocal, backupAgora, baixarAgora,
  };
}
