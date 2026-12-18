// A PRIMEIRA TELA DE QUEM ENTROU COM GOOGLE E AINDA NÃO TEM PLANO NA NUVEM
// (decisão do Meykson, 17/12/2026): nada de criar conta nem do passo a passo de
// três perguntas como caminho obrigatório. A conta já é o login Google; o que
// falta é o plano, e ele já existe em arquivo — então a tela pede o JSON e cai
// direto no app com o plano importado. Quem não tem arquivo ainda pode montar
// um plano novo pelo link discreto no fim, que abre o onboarding de sempre.

import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";
import Onboarding, { PLANO_SEM_NOME } from "@/components/outliers/Onboarding";
import { toast } from "@/components/ui/sonner";

export default function ImportarPlanoInicial() {
  const { importar, iniciarPlano } = useOutliers();
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [montarNovo, setMontarNovo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  // Sem arquivo, o onboarding continua existindo — só deixou de ser a porta.
  if (montarNovo) return <Onboarding />;

  const lerArquivo = (arquivo: File) => {
    setErro(null);
    setLendo(true);
    const leitor = new FileReader();
    leitor.onload = () => {
      setLendo(false);
      const texto = String(leitor.result);
      let bruto: unknown;
      try {
        bruto = JSON.parse(texto);
      } catch {
        setErro("Este arquivo não é um JSON válido. Confira se escolheu o arquivo do plano.");
        return;
      }
      // `importar` valida no validador do app e, dando certo, troca o plano,
      // grava pela fila da nuvem e abre o app (partida vira "pronto").
      const res = importar(bruto, texto);
      if (res.ok) {
        toast.success("Plano importado", { description: res.resumo });
      } else {
        setErro(res.erro ?? "Este arquivo não parece um plano do Settle.");
      }
    };
    leitor.onerror = () => {
      setLendo(false);
      setErro("Não foi possível ler o arquivo neste navegador. Tente de novo.");
    };
    leitor.readAsText(arquivo);
  };

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto grid w-full max-w-[560px] gap-4">
        <header className="grid gap-1.5">
          <LogoOutliers alturaClasse="h-[26px]" />
          <p className="txt-corpo text-muted-foreground">Suas contas, resolvidas.</p>
          <h1 className="font-display text-2xl font-bold tracking-tight">Traga seu plano</h1>
          <p className="txt-corpo leading-relaxed text-muted-foreground">
            Você já entrou com o Google. Para começar, escolha o arquivo do seu plano
            (<b className="text-foreground">dados-outliers.json</b>) e o app abre direto
            com ele, sem cadastro e sem perguntas.
          </p>
        </header>

        <div className="surface p-4">
          <div className="grid gap-3">
            <p className="txt-corpo leading-relaxed text-muted-foreground">
              O plano importado fica guardado na sua conta e passa a abrir sozinho
              nos próximos acessos, em qualquer aparelho.
            </p>
            <input
              ref={entrada}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="arquivo do plano em JSON"
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                // limpa para escolher o mesmo arquivo de novo depois de um erro
                e.target.value = "";
                if (arquivo) lerArquivo(arquivo);
              }}
            />
            <button
              type="button"
              disabled={lendo}
              onClick={() => entrada.current?.click()}
              className="justify-self-start rounded-full bg-brand-gradient px-5 py-2 txt-corpo font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] active:scale-95 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="inline-flex items-center gap-2">
                <FileUp size={16} aria-hidden />
                {lendo ? "Lendo o arquivo…" : "Importar meu plano"}
              </span>
            </button>
            {erro && (
              <p className="txt-corpo text-destructive" role="alert">{erro}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const d = new Date();
            iniciarPlano({ nome: PLANO_SEM_NOME, saldoInicial: 0, mesZero: { ano: d.getFullYear(), mes: d.getMonth() + 1 }, totalMeses: 60 });
          }}
          className="w-full rounded-full border border-border bg-background px-5 py-3 txt-corpo font-semibold text-foreground transition-transform hover:scale-[1.01] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ir direto para a home
        </button>
        <p className="px-1 txt-corpo text-muted-foreground">
          Sem importar e sem conectar bancos agora: dá para fazer os dois depois, nas Configurações.
        </p>
        <button
          type="button"
          onClick={() => setMontarNovo(true)}
          className="justify-self-start px-1 py-1 txt-corpo text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Não tenho arquivo: montar um plano novo
        </button>
      </div>
    </div>
  );
}
