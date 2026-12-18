// Primeiro passo obrigatório: indicar onde o plano vive em disco. O navegador segue
// sendo cache rápido; o JSON na pasta escolhida é a cópia que sobrevive a limpar cache.

import { useState } from "react";
import { FileUp, FolderCheck, HardDriveDownload } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { Button } from "@/components/ui/button";
import {
  NOME_BACKUP, abriuComFalha, abrirArquivoExistente, baixarBackup,
  adotarArquivo, escolherArquivo, marcarPastaConfigurada, suportaAbrirArquivo, suportaPasta,
} from "@/lib/backup";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";

const NAO_E_PLANO = "Este arquivo não parece um plano do Settle.";

const BOTAO_GRADIENTE =
  "rounded-full bg-brand-gradient font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] hover:bg-brand-gradient active:scale-95";

export default function EscolherPastaObrigatoria() {
  const { exportar, importarArquivo, confirmarPasta } = useOutliers();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const escolher = async () => {
    setOcupado(true);
    setErro(null);
    try {
      const h = await escolherArquivo();
      if (!h) return;
      const ok = await adotarArquivo(h, { texto: exportar });
      if (!ok) {
        setErro("Não deu para gravar neste arquivo. Tente outro local ou escolha de novo.");
        return;
      }
      confirmarPasta();
    } finally {
      setOcupado(false);
    }
  };

  /**
   * O PLANO QUE JÁ EXISTE NO DISCO ENTRA, em vez de ser sobrescrito (spec 07/08).
   *
   * A decisão do dono: o ARQUIVO MANDA, e só na hora em que ele aponta. Nada é relido
   * depois, em abertura nenhuma, porque um arquivo atrasado apagaria em silêncio o que
   * ele fez no navegador. Lendo só neste clique, o risco cabe todo num gesto deliberado.
   *
   * E o gesto não é irreversível: o estado do navegador vai para a chave de resgate
   * ANTES de o arquivo entrar, no mesmo formato que o "Importar JSON" das Configurações
   * aceita de volta. É o mesmo cuidado do `outliers-backup-pre-ponte`.
   *
   * O `textoOriginal` do `importar` NÃO é passado de propósito: ele faria o app gravar o
   * hash deste arquivo como "ponte aplicada", e o plano do dono não é o arquivo da ponte.
   */
  const usarExistente = async () => {
    setOcupado(true);
    setErro(null);
    try {
      const r = await abrirArquivoExistente();
      if (abriuComFalha(r)) {
        // cancelar é silêncio; não poder gravar é recado
        if (r.motivo === "sem-permissao") {
          setErro("Não deu permissão para gravar neste arquivo. Escolha de novo ou use outro.");
        }
        return;
      }
      const v = await importarArquivo(r.handle, r.texto);
      if (!v.ok) {
        setErro(v.erro ?? NAO_E_PLANO);
        return;
      }
      confirmarPasta();
    } finally {
      setOcupado(false);
    }
  };

  const usarDownloads = () => {
    baixarBackup(exportar());
    marcarPastaConfigurada();
    confirmarPasta();
  };

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto grid w-full max-w-[560px] gap-4">
        <header className="grid gap-1.5">
          <LogoOutliers alturaClasse="h-[26px]" />
          <p className="txt-corpo text-muted-foreground">Suas contas, resolvidas.</p>
          <h1 className="font-display text-2xl font-bold tracking-tight">Onde guardar seu plano?</h1>
          <p className="txt-corpo leading-relaxed text-muted-foreground">
            Antes de começar, escolha o arquivo onde o Settle vai gravar seu plano. O
            nome sugerido é <b className="text-foreground">{NOME_BACKUP}</b>, e você pode
            trocar. Cada lançamento e edição reescreve esse arquivo sozinho, e limpar o
            cache do navegador não apaga o que ficou no disco.
          </p>
        </header>

        <div className="surface p-4">
          {suportaPasta() ? (
            <div className="grid gap-3">
              <p className="txt-corpo leading-relaxed text-muted-foreground">
                Você escolhe a pasta <b className="text-foreground">uma vez</b>. Depois
                disso o app reescreve o JSON sozinho, sem perguntar de novo.
              </p>
              <Button size="sm" className={BOTAO_GRADIENTE} onClick={() => void escolher()} disabled={ocupado}>
                <FolderCheck size={16} aria-hidden />
                Escolher onde salvar
              </Button>

              {suportaAbrirArquivo() && (
                <>
                  <p className="border-t border-border/70 pt-3 txt-corpo leading-relaxed text-muted-foreground">
                    Já usa o Settle e tem o JSON no computador? Aponte o arquivo: o app
                    abre com o que está <b className="text-foreground">dentro dele</b>, sem
                    escrever nada por cima.
                  </p>
                  <Button
                    size="sm" variant="ghost" className="rounded-full"
                    onClick={() => void usarExistente()} disabled={ocupado}>
                    <FileUp size={16} aria-hidden />
                    Já tenho um arquivo do Settle
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="grid gap-3">
              <p className="txt-corpo leading-relaxed text-muted-foreground">
                Este navegador não deixa gravar direto numa pasta. Para continuar, baixe
                a primeira cópia do plano na pasta <b className="text-foreground">Downloads</b>{" "}
                e use <b className="text-foreground">Importar JSON</b> nas Configurações
                quando precisar restaurar.
              </p>
              <Button size="sm" className={BOTAO_GRADIENTE} onClick={usarDownloads} disabled={ocupado}>
                <HardDriveDownload size={16} aria-hidden />
                Baixar cópia inicial e continuar
              </Button>
            </div>
          )}

          {erro && (
            <p className="mt-3 txt-corpo text-destructive" role="alert">{erro}</p>
          )}
        </div>
      </div>
    </div>
  );
}
