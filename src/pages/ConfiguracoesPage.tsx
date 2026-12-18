// Configurações: a porta de entrada e saída dos dados (importar/exportar JSON) e os
// parâmetros do plano.
//
// Pele RV-F4B, pela styleguide (a referência não cobriu esta tela): cada assunto vira
// uma seção em surface com eyebrow, os botões vestem a pele nova (gradient para o CTA,
// pílulas para o resto). A zona de perigo morreu junto com o modo demonstração (08/08,
// decisão do dono): não há mais nada aqui que troque o plano além do Importar.

import { ReactNode, Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, CreditCard, Download, FileJson, FolderCheck, Landmark, Layers, LogOut,
  LucideIcon, Palette, PlugZap, RotateCcw, ShieldCheck, Upload, UserRound, Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useOutliers } from "@/contexts/OutliersContext";
import { IconChip } from "@/components/outliers/primitives";
import { SeletorTema } from "@/components/outliers/SeletorTema";
import GerenciadorCategorias from "@/components/outliers/GerenciadorCategorias";
import { useBackup } from "@/hooks/useBackup";
import { DIAS_LIMITE, NOME_BACKUP } from "@/lib/backup";
import { lerBackupPrePonte } from "@/lib/ponte";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa, DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { toast } from "@/components/ui/sonner";
import { baixarArquivo } from "@/lib/csv";
import { useContaDaNuvem } from "@/components/nuvem/sessao";
import { FolhaDeLigacao } from "@/components/inicio/FolhaDeLigacao";
import { ligacaoValida } from "@/lib/doBanco";
import { cn } from "@/lib/utils";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";

/** CTA da casa: pílula banhada no gradiente da marca. */
const BOTAO_GRADIENTE =
  "rounded-full bg-brand-gradient font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] hover:bg-brand-gradient active:scale-95";

/** "1 linha" ou "184 linhas": a contagem por extenso do hábito da casa. */
const porExtenso = (n: number, singular: string, plural: string) =>
  `${n} ${n === 1 ? singular : plural}`;

/**
 * O ARQUIVO LIDO, ESPERANDO O "SIM" (P1-8 da auditoria de 01/08): importar troca o
 * plano inteiro e aplicava direto, enquanto o Restaurar exemplo, que faz a mesma troca,
 * sempre confirmou. As contagens são do ARQUIVO, medidas antes de qualquer troca, para
 * o diálogo dizer com números o que vai entrar no lugar do plano atual.
 */
interface ImportPendente {
  bruto: unknown;
  texto: string;
  linhas: number;
  cartoes: number;
  metas: number;
}

/**
 * Seção padrão da tela: surface com eyebrow, título em display e o icon-chip da
 * casa. É a gramática da styleguide aplicada ao assunto de cada bloco.
 */
function Secao({ titulo, desc, Icone, cor, tamanhoIcone = 30, className, children }: {
  titulo: string; desc?: string; Icone: LucideIcon; cor?: string;
  /** o chip cresce no card que ocupa a largura toda, para não ficar perdido nela */
  tamanhoIcone?: number;
  className?: string; children?: ReactNode;
}) {
  return (
    <section className={cn("surface flex flex-col p-4 md:p-5", className)}>
      <div className="flex items-start gap-3">
        <IconChip Icone={Icone} cor={cor ?? "hsl(var(--primary))"} tamanho={tamanhoIcone} />
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-semibold leading-tight">{titulo}</h2>
          {desc && <p className="mt-1 txt-corpo leading-relaxed text-muted-foreground">{desc}</p>}
        </div>
      </div>
      {children && <div className="mt-3.5">{children}</div>}
    </section>
  );
}

/**
 * A CONTA DO MODO NUVEM (Fase 2): quem entrou e o Sair, o mínimo até a Config de conta do
 * celular ser desenhada (DEC-O-0015). No modo local não existe conta, e a seção nem nasce.
 */
function SecaoDaConta() {
  const conta = useContaDaNuvem();
  const [saindo, setSaindo] = useState(false);
  if (!conta) return null;
  const sair = async () => {
    setSaindo(true);
    try {
      await conta.sair();
    } finally {
      setSaindo(false);
    }
  };
  return (
    <Secao titulo="Conta"
      desc={conta.email ? `Você entrou com o Google como ${conta.email}.` : "Você entrou com o Google."}
      Icone={UserRound}>
      <Button size="sm" variant="secondary" className="rounded-full" disabled={saindo} onClick={() => void sair()}>
        <LogOut size={16} aria-hidden />
        Sair
      </Button>
    </Secao>
  );
}

/**
 * AS CONEXÕES COM OS BANCOS (Fase 4, T34): titulares, bancos, o link e o aviso da chave. O miolo
 * vem por `import()` só no MODE "nuvem", como a raiz da nuvem no main.tsx: no build padrão o
 * Rollup apaga o ramo e o pedaço com o texto da conexão nem é gerado.
 */
const ConexoesDaConfig = import.meta.env.MODE === "nuvem" ? lazy(() => import("@/components/nuvem/ConexoesDaConfig")) : null;

function SecaoDasConexoes() {
  const { doBanco } = useOutliers();
  if (!ConexoesDaConfig || !doBanco) return null;
  return (
    <Secao titulo="Conexões com os bancos" Icone={PlugZap}>
      <Suspense fallback={null}><ConexoesDaConfig /></Suspense>
    </Secao>
  );
}

/**
 * AS CONTAS DO BANCO (Fase 4, corte 1): quantas o dono já ligou ao plano e a folha para
 * ligar ou trocar. Só existe com a fonte do banco (a nuvem). É a única entrada da Config para
 * a folha de ligação: a seção de conexões, logo acima, cuida de bancos, titulares e links.
 */
function SecaoContasDoBanco() {
  const { doBanco, estado } = useOutliers();
  const [ligando, setLigando] = useState(false);
  if (!doBanco?.bruto) return null;
  const total = doBanco.bruto.contas.length;
  // a mesma régua do Início: ignorada e ligação a algo apagado não contam como ligadas
  const ligadas = doBanco.bruto.contas.filter(c => {
    const l = ligacaoValida(estado, c.id);
    return l && l.para.tipo !== "ignorar";
  }).length;
  return (
    <Secao titulo="Contas do banco" Icone={Landmark}
      desc={total === 0 ? "Nenhum banco conectado ainda."
        : `${ligadas} de ${porExtenso(total, "conta ligada", "contas ligadas")} ao plano.`}>
      <div className="flex flex-wrap gap-2">
        {total > 0 && (
          <Button size="sm" variant="secondary" className="rounded-full" onClick={() => setLigando(true)}>Ligar contas</Button>
        )}
        {/* a tela de regras não existe no build padrão (App.tsx): o link sai junto */}
        {import.meta.env.MODE !== "production" && (
          <Button asChild size="sm" variant="secondary" className="rounded-full"><Link to="/regras">Regras do banco</Link></Button>
        )}
      </div>
      <FolhaDeLigacao aberta={ligando} aoFechar={() => setLigando(false)} />
    </Secao>
  );
}

/** Subtítulo dentro de uma seção, para o card que junta dois assuntos irmãos. */
function Divisao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="mt-4 border-t border-border/70 pt-3.5">
      <p className="eyebrow mb-2">{titulo}</p>
      {children}
    </div>
  );
}

/**
 * Quando foi a última cópia, COM HORA (pedido dele, 08/08).
 *
 * O carimbo sempre teve a hora: `marcarBackup` grava `toISOString()` inteiro. A tela é
 * que jogava fora e mostrava só a data, o que deixava "última cópia hoje, 08/08/2026"
 * dizendo menos do que o app sabia. Num arquivo que se reescreve a cada mudança, a hora
 * é justamente a informação útil: ela responde "o que eu acabei de fazer já foi salvo?".
 */
function textoDaIdade(ultimo: Date | null, dias: number): string {
  if (!ultimo) return "nenhuma cópia guardada ainda";
  const hora = ultimo.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (dias <= 0) return `hoje às ${hora}`;
  if (dias === 1) return `ontem às ${hora}`;
  const data = ultimo.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${data} às ${hora}, há ${dias} dias`;
}

/**
 * A PASTA, ESCRITA À MÃO (pedido dele, 11/08): "coloca o caminho da pasta vinculada,
 * não só o arquivo".
 *
 * O app não tem como descobrir isso sozinho. O navegador entrega um handle e mais nada:
 * `handle.name` é o nome do arquivo, e caminho não existe na API, escondido de propósito
 * para uma página não ler o disco de quem a abriu. Como a informação é real e útil (ele
 * mantém o plano numa pasta sincronizada, e saber QUAL muda o diagnóstico quando algo
 * dá errado), a saída é ele anotar uma vez.
 *
 * É texto solto de propósito: nada aqui é validado nem usado para gravar, então uma
 * letra errada não custa um arquivo. A anotação morre junto com o arquivo, no
 * `desligarPasta`.
 */
function LinhaDaPasta({ local, anotar }: { local: string | null; anotar: (c: string) => void }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(local ?? "");

  useEffect(() => { setTexto(local ?? ""); }, [local]);

  const salvar = () => { anotar(texto); setEditando(false); };

  if (editando) {
    return (
      <dd className="w-full">
        <Input
          autoFocus
          value={texto}
          onChange={e => setTexto(e.target.value)}
          onBlur={salvar}
          onKeyDown={e => {
            if (e.key === "Enter") salvar();
            if (e.key === "Escape") { setTexto(local ?? ""); setEditando(false); }
          }}
          placeholder="C:\Users\voce\Documentos\Settle"
          aria-label="Pasta onde o arquivo fica"
          className="h-8 txt-corpo"
        />
        <p className="mt-1 txt-secundario leading-relaxed text-muted-foreground">
          O navegador não conta ao app em que pasta o arquivo está, por privacidade. Escreva
          aqui só para você se localizar; não muda onde o plano é gravado.
        </p>
      </dd>
    );
  }

  return (
    <dd className="flex w-full min-w-0 items-center gap-1.5">
      <FolderCheck size={13} className="shrink-0 text-muted-foreground/70" aria-hidden />
      <span
        className={cn("min-w-0 flex-1 truncate txt-secundario", local ? "text-muted-foreground" : "italic text-muted-foreground/70")}
        title={local ?? undefined}
      >
        {local ?? "pasta ainda não anotada"}
      </span>
      <Button
        size="sm" variant="ghost"
        className="h-6 shrink-0 rounded-full px-2 txt-secundario text-muted-foreground"
        onClick={() => setEditando(true)}
      >
        {local ? "Editar" : "Anotar a pasta"}
      </Button>
    </dd>
  );
}

/**
 * O BACKUP DEIXOU DE SER CARD PRÓPRIO (spec 08/08). Ele fala do mesmo assunto do
 * importar/exportar: por onde o plano entra e sai. Separados, a tela repetia duas
 * vezes a mesma explicação sobre arquivo, e a frase "use o Importar JSON aqui do
 * lado" só fazia sentido enquanto os dois estivessem lado a lado, o que a coluna
 * já não garantia. Juntos, viram uma coisa só: o arquivo do plano.
 */
function BlocoBackup() {
  const {
    ultimo, dias, arquivo, local, ocupado, vencido, suportaPasta, erro,
    escolherPasta, anotarLocal, backupAgora, baixarAgora,
  } = useBackup();
  const [seloSalvo, setSeloSalvo] = useState(false);
  const sumirSelo = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => { clearTimeout(sumirSelo.current); }, []);

  const salvarManual = async () => {
    const resultado = await backupAgora();
    setSeloSalvo(resultado === "arquivo" || resultado === "download");
    clearTimeout(sumirSelo.current);
    sumirSelo.current = setTimeout(() => setSeloSalvo(false), 2200);
  };

  return (
    <Divisao titulo="Cópia de segurança">
      {erro && <p role="alert" className="txt-corpo text-destructive">{erro}</p>}
      {/* DUAS LINHAS, DUAS PERGUNTAS: "quando foi a última?" e "onde ela é gravada?".
          Antes as duas respostas vinham misturadas em quatro parágrafos corridos, e um
          deles contradizia o outro: a linha de cima dizia o nome do arquivo REAL e a de
          baixo prometia gravar num `dados-outliers-backup.json` fixo, que só é o nome
          SUGERIDO no seletor. Quem tinha trocado o nome lia duas verdades diferentes. */}
      <dl className="overflow-hidden rounded-xl hairline">
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3.5 py-2.5"
          style={{
            background: vencido ? "hsl(var(--warning) / .10)" : "hsl(var(--secondary) / .4)",
          }}
          role="status"
        >
          {vencido
            ? <AlertTriangle size={15} className="shrink-0 text-warning-fg" aria-hidden />
            : <CheckCircle2 size={15} className="shrink-0 text-positive" aria-hidden />}
          <dt className="txt-corpo text-muted-foreground">Última cópia</dt>
          <dd className="nums ml-auto flex items-center gap-2 txt-corpo font-medium">
            <span>{textoDaIdade(ultimo, dias)}</span>
            {seloSalvo && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-positive/10 px-2 py-0.5 txt-secundario font-semibold text-positive animate-in fade-in zoom-in-95 duration-200"
                role="status"
              >
                <CheckCircle2 size={12} aria-hidden />
                Salvo
              </span>
            )}
          </dd>
          {vencido && (
            <dd className="nums w-full txt-secundario text-warning-fg">
              passou de {DIAS_LIMITE} dias sem salvar
            </dd>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-border/70 px-3.5 py-2.5">
          <FileJson size={15} className={cn("shrink-0", arquivo ? "text-positive" : "text-muted-foreground")} aria-hidden />
          <dt className="txt-corpo text-muted-foreground">
            {suportaPasta ? "Gravando em" : "Sem gravação direta"}
          </dt>
          {suportaPasta && arquivo && (
            <>
              <dd className="min-w-0 flex-1 truncate text-right txt-corpo font-medium" title={arquivo}>
                {arquivo}
              </dd>
              <Button size="sm" variant="ghost" className="h-7 shrink-0 rounded-full txt-corpo"
                onClick={() => void escolherPasta()} disabled={ocupado}>
                Trocar arquivo
              </Button>
              <LinhaDaPasta local={local} anotar={anotarLocal} />
            </>
          )}
          {suportaPasta && !arquivo && (
            <>
              <dd className="txt-corpo text-muted-foreground">nenhum arquivo escolhido</dd>
              <Button size="sm" className={cn(BOTAO_GRADIENTE, "ml-auto h-7 txt-corpo")}
                onClick={() => void escolherPasta()} disabled={ocupado}>
                <FolderCheck size={15} aria-hidden />
                Escolher arquivo
              </Button>
            </>
          )}
          {!suportaPasta && (
            <dd className="txt-corpo text-muted-foreground">
              este navegador só permite download
            </dd>
          )}
        </div>
      </dl>

      {/* O TEXTO DIZ "ARQUIVO", e não "pasta", porque é o que o app faz: `escolherArquivo`
          abre um `showSaveFilePicker`, que aponta UM arquivo. Chamar de pasta era promessa
          de outra coisa, e foi a confusão que ele relatou. */}
      <p className="mt-2.5 txt-corpo leading-relaxed text-muted-foreground">
        {suportaPasta
          ? "Você aponta o arquivo uma vez, e o Settle reescreve ele sozinho a cada mudança, sem perguntar de novo. Pode ser numa pasta sincronizada com a nuvem, se quiser a cópia fora do PC."
          : `Este navegador não deixa o app gravar direto num arquivo. No lugar disso, o Settle baixa o ${NOME_BACKUP} uma vez por semana, na pasta de downloads.`}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" className="rounded-full" onClick={() => void salvarManual()} disabled={ocupado}>
          <Download size={16} aria-hidden />
          Salvar agora
        </Button>
        {suportaPasta && arquivo && (
          <Button size="sm" variant="ghost" className="rounded-full" onClick={baixarAgora}>
            Baixar uma cópia
          </Button>
        )}
      </div>

      <p className="mt-2.5 txt-corpo leading-relaxed text-muted-foreground">
        Para restaurar, use o <b className="text-foreground">Importar</b> aqui de cima: o backup tem
        exatamente o formato do export.
      </p>

      <ResgateDaPonte />
    </Divisao>
  );
}

/**
 * RESGATE DA PONTE: enquanto "Aplicar" trocava o estado inteiro, a execução do
 * navegador (ticks, avulsas, movimentos) ia junto. O backup daquele instante ainda
 * está aqui, e este botão soma tudo de volta sem duplicar.
 */
function ResgateDaPonte() {
  const { recuperarDoBackup } = useOutliers();
  const [temBackup] = useState(() => lerBackupPrePonte() !== null);
  if (!temBackup) return null;

  const resgatar = () => {
    const r = recuperarDoBackup();
    if (r.ok) toast.success("Execução recuperada", { description: r.resumo });
    else toast.error("Não deu para recuperar", { description: r.erro });
  };

  // Só aparece para quem tem o que resgatar, então é uma oferta pontual e não parte da
  // rotina do backup. O `details` deixa isso claro: fechado, é uma linha; aberto, explica.
  return (
    <details className="mt-3 rounded-xl px-3.5 py-2.5 hairline" style={{ background: "hsl(var(--secondary) / .40)" }}>
      <summary className="flex cursor-pointer items-center gap-2 txt-corpo font-medium">
        <RotateCcw size={15} className="shrink-0 text-warning-fg" aria-hidden />
        Faltou algo depois de aplicar a ponte?
      </summary>
      <p className="mt-2 txt-corpo leading-relaxed text-muted-foreground">
        Aplicar dados novos troca o plano inteiro, e os gastos rápidos, ticks e movimentos de
        caixinha daquele momento ficaram guardados no backup automático. Este botão devolve tudo,
        sem duplicar o que já existe.
      </p>
      <Button size="sm" variant="secondary" className="mt-2.5 rounded-full" onClick={resgatar}>
        <RotateCcw size={16} aria-hidden />
        Recuperar execução do backup
      </Button>
    </details>
  );
}

const CartoesEmbutidos = lazy(() => import("@/pages/ContasCartoesPage"));

/** As contas do plano, separadas dos cartões: o Pluggy alimenta, aqui só se confere. */
function SecaoContasDoPlano() {
  const { estado } = useOutliers();
  if (estado.contas.length === 0) return null;
  return (
    <Secao titulo="Contas" desc="as contas ligadas ao seu plano" Icone={Wallet}>
      <ul className="divide-y divide-border/70">
        {estado.contas.map(c => (
          <li key={c.id} className="flex items-center gap-3 py-2.5">
            <Landmark size={16} className="shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1 truncate txt-corpo font-medium">{c.nome}</span>
            <span className="txt-secundario text-muted-foreground">{c.tipo === "investimento" ? "Investimento" : "Conta"}</span>
          </li>
        ))}
      </ul>
    </Secao>
  );
}

export default function ConfiguracoesPage() {
  const { estado, ehSeed, setConfig, importar, exportar, modoLocal } = useOutliers();
  const { arquivo: arquivoDaCopia } = useBackup();
  const inputArquivo = useRef<HTMLInputElement>(null);

  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [importPendente, setImportPendente] = useState<ImportPendente | null>(null);

  const [nome, setNome] = useState(estado.config.nome ?? "");
  // Horizonte padrão do Settle: rolante de 60 meses, sem configuração (decisão do Meykson).
  useEffect(() => {
    const h = estado.config.horizonte;
    if (!h?.rolante || h.anos !== 5) setConfig({ horizonte: { rolante: true, anos: 5 } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pixChave, setPixChave] = useState(estado.config.cobranca?.chave ?? "");
  const [pixNome, setPixNome] = useState(estado.config.cobranca?.nome ?? "");
  const [pixCidade, setPixCidade] = useState(estado.config.cobranca?.cidade ?? "");

  /**
   * Os três gravam JUNTOS, no blur de qualquer um deles: o código Pix precisa dos três, e
   * salvar campo a campo deixaria o plano com uma cobrança pela metade entre um clique e
   * outro. `trim` porque a chave quase sempre chega colada do app do banco, com espaço nas
   * pontas, e espaço numa chave é um código que o banco recusa sem explicar.
   */
  const gravarCobranca = () => setConfig({
    cobranca: { chave: pixChave.trim(), nome: pixNome.trim(), cidade: pixCidade.trim() },
  });

  // importar um JSON troca o plano inteiro por baixo da tela: o campo tem que seguir o
  // que passou a valer, senão o nome do plano antigo ficaria pendurado ali esperando um
  // blur para ser gravado por cima do novo
  useEffect(() => {
    setNome(estado.config.nome ?? "");
  }, [estado.config.nome]);

  // mesma razão do nome logo acima: importar um JSON troca o plano por baixo da tela, e a
  // cobrança do plano antigo não pode ficar pendurada nos campos esperando um blur
  useEffect(() => {
    setPixChave(estado.config.cobranca?.chave ?? "");
    setPixNome(estado.config.cobranca?.nome ?? "");
    setPixCidade(estado.config.cobranca?.cidade ?? "");
  }, [estado.config.cobranca]);

  /** O import de verdade, chamado só depois do "sim" (ou quando nem há troca a confirmar). */
  const aplicarImport = (bruto: unknown, texto: string) => {
    // o texto ainda viaja junto porque `importar` o recebe; o hash que ele alimentava
    // era da ponte de um clique, removida em 08/08
    const res = importar(bruto, texto);
    if (res.ok) {
      setStatus({ ok: true, msg: `Importado: ${res.resumo}` });
      toast.success("Dados importados", { description: res.resumo });
    } else {
      setStatus({ ok: false, msg: res.erro });
      toast.error("Não deu para importar", { description: res.erro });
    }
  };

  const lerArquivo = (arquivo: File) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      let bruto: unknown;
      try {
        bruto = JSON.parse(String(leitor.result));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setStatus({ ok: false, msg: `o arquivo não é um JSON válido: ${msg}` });
        toast.error("Arquivo inválido", { description: msg });
        return;
      }
      /**
       * IMPORTAR PEDE CONFIRMAÇÃO (P1-8): com cara de plano, o arquivo espera o "sim"
       * do diálogo, com as contagens dele à vista. Sem cara de plano não há troca
       * nenhuma a confirmar: `importar` recusa, explica o que faltou e nada muda.
       */
      const e = bruto as { linhas?: unknown; cartoes?: unknown; metas?: unknown } | null;
      const conta = (x: unknown) => (Array.isArray(x) ? x.length : 0);
      if (e && typeof e === "object" && Array.isArray(e.linhas)) {
        setImportPendente({
          bruto,
          texto: String(leitor.result),
          linhas: conta(e.linhas),
          cartoes: conta(e.cartoes),
          metas: conta(e.metas),
        });
        return;
      }
      aplicarImport(bruto, String(leitor.result));
    };
    leitor.onerror = () => {
      setStatus({ ok: false, msg: "não foi possível ler o arquivo neste navegador" });
      toast.error("Falha ao ler o arquivo");
    };
    leitor.readAsText(arquivo);
  };

  const baixarJSON = () => {
    baixarArquivo("dados-outliers.json", exportar(), "application/json");
    toast.success("dados-outliers.json baixado");
  };


  return (
    <div className="space-y-4">
      <div className="mb-4">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold tracking-tight md:text-[26px]">Configurações</h1>
          <LogoOutliers curta alturaClasse="h-8" className="opacity-90" />
        </div>
        <p className="mt-0.5 txt-corpo text-muted-foreground">
          o arquivo do seu plano, a cara do app e as palavras que você usa para organizar tudo
        </p>
      </div>

      <SecaoDaConta />
      <SecaoDasConexoes />
      <SecaoContasDoBanco />
      <SecaoContasDoPlano />
      <Secao titulo="Cartões" desc="faturas, limites e ciclos dos seus cartões" Icone={CreditCard}>
        <Suspense fallback={null}><CartoesEmbutidos embutida /></Suspense>
      </Secao>

      {ehSeed && (
        <div className="flex items-start gap-2.5 surface px-4 py-3 txt-corpo leading-relaxed">
          <FileJson size={16} className="mt-0.5 shrink-0 text-warning-fg" aria-hidden />
          <span className="text-muted-foreground">
            Você está vendo <b className="text-foreground">dados de demonstração</b>. Eles existem para passear
            pelo app sem compromisso: importe um backup em JSON para ver os seus números de verdade.
          </span>
        </div>
      )}

      {/* GRADE 2x2 DE VERDADE (spec 08/08), e é o que faz os cards baterem.
          Antes eram duas COLUNAS de conteúdo desigual: a esquerda com um card e a direita
          com dois empilhados, numa proporção `1.25fr 1fr` herdada de quando o backup ainda
          era card separado. Resultado: "Importar e exportar" saía 658x436 e "Tema" 526x290,
          sem nenhuma chance de se alinharem, e sobrava um rasgo em branco embaixo da
          esquerda. Agora os quatro são IRMÃOS na mesma grade: mesma largura por serem
          colunas iguais, e mesma altura por linha porque o grid estica os irmãos. */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Secao
          titulo="Importar e exportar"
          desc="o plano inteiro cabe num arquivo, e ele é seu: leve para outro computador, guarde onde quiser"
          Icone={FileJson}
          className="self-start"
        >
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputArquivo}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                if (arquivo) lerArquivo(arquivo);
                e.target.value = "";
              }}
            />
            <Button size="sm" className={BOTAO_GRADIENTE} onClick={() => inputArquivo.current?.click()}>
              <Upload size={16} aria-hidden />
              Importar
            </Button>
            <Button size="sm" variant="secondary" className="rounded-full" onClick={baixarJSON}>
              <Download size={16} aria-hidden />
              Exportar
            </Button>
          </div>

          {status && (
            <div
              className="mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 txt-corpo leading-relaxed"
              style={{
                background: status.ok ? "hsl(var(--positive) / .10)" : "hsl(var(--negative) / .10)",
                borderColor: status.ok ? "hsl(var(--positive) / .40)" : "hsl(var(--negative) / .40)",
              }}
              role="status"
            >
              {status.ok
                ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-positive" aria-hidden />
                : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-negative" aria-hidden />}
              <span className={status.ok ? "text-muted-foreground" : "text-foreground"}>{status.msg}</span>
            </div>
          )}

          <p className="mt-3 txt-corpo leading-relaxed text-muted-foreground">
            Importar <b className="text-foreground">substitui</b> todo o plano atual. Antes de trocar, vale exportar
            o que está aqui: é o seu backup.
          </p>

          {/* O "FORMATO ESPERADO DO ARQUIVO" SAIU (spec 08/08), e por dois motivos. O
              primeiro é que ninguém escreve esse JSON à mão: o arquivo nasce do próprio
              Exportar, e o caminho de quem está começando é o onboarding. O segundo é que
              o exemplo já estava mentindo: ele mostrava `saldoInicial` no config como se
              fosse ali que se declara o caixa, e desde a mudança do onboarding esse número
              nasce numa CONTA, no Patrimônio. Documentação que ensina o obsoleto é pior
              que documentação nenhuma. */}

          {/* na nuvem o plano se salva lá, com histórico: cópia em arquivo não tem papel (14/12) */}
          {modoLocal && <BlocoBackup />}
        </Secao>

          <Secao
            titulo="Tema"
            desc="escolha a cor da casa: ela repinta os números, os ícones e os destaques do app inteiro"
            Icone={Palette}
          >
            <SeletorTema />
            <p className="mt-2.5 txt-corpo leading-relaxed text-muted-foreground">
              A escolha fica guardada neste navegador.
            </p>
          </Secao>

          <Secao
            titulo="Seu plano"
            desc="o nome do plano e a cobrança da família"
            Icone={Wallet}
          >
            <div className="grid gap-3.5">
              {/* NOME DO PLANO (onda DD-F): o onboarding da DD-C pergunta isso na
                  primeira tela, mas quem já tinha plano salvo nunca viu o onboarding e
                  ficou sem campo nenhum para escrever o nome. Aqui ele existe: em
                  branco, o app mostra só a própria identidade; escrito, o nome aparece
                  na sidebar e no palco da reunião. Devolver a escolha, não apagá-la. */}
              <div className="grid gap-1.5">
                <Label htmlFor="cfg-nome" className="eyebrow">Nome do plano</Label>
                <Input
                  id="cfg-nome"
                  value={nome}
                  placeholder="como você chama isso aqui"
                  onChange={(e) => setNome(e.target.value)}
                  onBlur={() => setConfig({ nome: nome.trim() })}
                />
                <p className="txt-secundario leading-relaxed text-muted-foreground">
                  aparece no rodapé do menu e no topo da reunião. Em branco, fica só o Settle.
                </p>
              </div>

              {/* A COBRANÇA DA FAMÍLIA (pedido dele, 14/08): "gostaria de deixar uma opção
                  de deixar já um pix quando eu clicar em relatório".

                  OS TRÊS CAMPOS ANDAM JUNTOS porque o padrão do Banco Central exige os
                  três no mesmo código: chave sem nome e cidade gera um Pix que o banco do
                  familiar recusa, e o erro que ele vê do outro lado não diz o que faltou.

                  FICA EM CONFIGURAÇÕES, e não na tela de Família, porque é CONFIGURAÇÃO:
                  preenche uma vez e vale para todo relatório de todo familiar. A Família é
                  a tela que ele abre para conferir contas do mês, e misturar cadastro com
                  operação ali cobraria atenção na hora errada. */}
              <div className="grid gap-1.5 rounded-xl px-3.5 py-3 hairline"
                style={{ background: "hsl(var(--secondary) / .40)" }}>
                <div className="eyebrow">Cobrança da Família</div>
                <p className="txt-secundario leading-relaxed text-muted-foreground">
                  entra no relatório de cobrança como Pix, para o familiar pagar sem digitar
                  nada. Em branco, o relatório sai como sempre foi.
                </p>
                <div className="mt-1 grid gap-2.5 sm:grid-cols-2">
                  <div className="grid gap-1.5 sm:col-span-2">
                    <Label htmlFor="cfg-pix-chave" className="txt-micro text-muted-foreground">
                      Chave Pix
                    </Label>
                    <Input
                      id="cfg-pix-chave"
                      value={pixChave}
                      placeholder="e-mail, telefone, CPF ou chave aleatória"
                      onChange={(e) => setPixChave(e.target.value)}
                      onBlur={gravarCobranca}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="cfg-pix-nome" className="txt-micro text-muted-foreground">
                      Nome de quem recebe
                    </Label>
                    <Input
                      id="cfg-pix-nome"
                      value={pixNome}
                      placeholder="como está no banco"
                      onChange={(e) => setPixNome(e.target.value)}
                      onBlur={gravarCobranca}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="cfg-pix-cidade" className="txt-micro text-muted-foreground">
                      Cidade
                    </Label>
                    <Input
                      id="cfg-pix-cidade"
                      value={pixCidade}
                      placeholder="a da sua conta"
                      onChange={(e) => setPixCidade(e.target.value)}
                      onBlur={gravarCobranca}
                    />
                  </div>
                </div>
              </div>

              {/* O AVISO SOBRE O SALDO INICIAL SAIU (spec 08/08): ele explicava que o
                  número mora no Patrimônio e repetia o valor aqui. Virou ruído depois que
                  a Conta Principal passou a mostrar e editar esse saldo na própria tela do
                  Patrimônio. Configurações é sobre as regras do plano, não sobre dinheiro. */}

              {/* MESADA SAIU DAQUI (spec 31/07, item 2): os dois campos só serviam para
                  criar os budgets na migração do arquivo antigo e, depois disso, editá-los
                  não fazia efeito nenhum. Um teto, um lugar: a tela de Budgets. */}

            </div>
          </Secao>

        {/* A PRIVACIDADE FECHA A GRADE, embaixo do Tema e ao lado das Regras: ela responde
            à pergunta que paira sobre a tela toda ("meus números vão para onde?"), e é ela
            que completa o 2x2 em vez de deixar um buraco na quarta célula. */}
        {/* O TEXTO DA NUVEM SÓ NASCE NO BUILD `--mode nuvem`: no padrão o MODE vira
            "production" e o Rollup apaga este ramo, como o da raiz em main.tsx (14/12). */}
        {modoLocal && (
          <Secao
            titulo="100% no seu navegador"
            desc="Seus dados ficam só neste navegador; nada é enviado para servidor nenhum. Limpar os dados do site apaga o plano, então mantenha o backup em dia aqui em cima."
            Icone={ShieldCheck}
            cor="hsl(var(--positive))"
            tamanhoIcone={40}
          />
        )}
      </div>

      {/* O CARD DE BUDGETS SAIU DAQUI (spec 08/08). O gerenciador já tinha mudado para a
          tela própria em 28/07 e o que sobrou aqui era uma placa apontando o caminho: um
          card inteiro para dizer "é ali". Quem procura budget acha no menu, e a tela de
          Budgets é o lugar dele. */}

      {/* Categoria é dado do plano, editável aqui (spec 31/07, item 3), e avisa o que
          vai mudar antes de mudar. Largura inteira de propósito: espremido em meia
          tela, o nome, a contagem e os dois botões quebravam em duas linhas e a lista
          virava um serrilhado. A seção "Etiquetas" que morava logo abaixo morreu com o
          sistema de etiquetas (frente E, 08/08): categoria, budget e familiar são os
          três eixos, e não há mais rótulo paralelo para gerenciar. */}
      <div className="grid gap-3">
        <Secao
          titulo="Categorias"
          desc="toque numa categoria para ver e editar as subcategorias dela"
          Icone={Layers}
        >
          <GerenciadorCategorias />
        </Secao>
      </div>

      {/* P1-8: importar troca o plano inteiro, então confirma antes, como o exemplo já fazia */}
      <AlertDialog
        open={importPendente !== null}
        onOpenChange={(o) => { if (!o) setImportPendente(null); }}
      >
        <AlertaDaCasa marca="importar dados">
          <AlertDialogHeader>
            <AlertDialogTitle>Trocar o plano pelo do arquivo?</AlertDialogTitle>
            <AlertDialogDescription>
              {importPendente && (
                <>
                  Entram {porExtenso(importPendente.linhas, "linha", "linhas")},{" "}
                  {porExtenso(importPendente.cartoes, "cartão", "cartões")} e{" "}
                  {porExtenso(importPendente.metas, "meta", "metas")} do arquivo no lugar de
                  todo o plano atual{modoLocal && " deste navegador"}. Não dá para desfazer; se ainda não
                  exportou o JSON, cancele e exporte antes: é o seu backup.
                  {modoLocal && (arquivoDaCopia
                    ? <> O próximo salvamento também substituirá o conteúdo de <strong>{arquivoDaCopia}</strong> pelo plano importado. O destino permanece o mesmo.</>
                    : <> Os próximos downloads de cópia de segurança levarão o plano importado.</>)}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (importPendente) aplicarImport(importPendente.bruto, importPendente.texto);
                setImportPendente(null);
              }}
            >
              Importar o arquivo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>
    </div>
  );
}
