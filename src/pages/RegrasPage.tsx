// AS REGRAS DO BANCO (Fase 4, nós T27 e T28; desenho de 14/12, §2.3 e §3; DEC-O-0019): como o
// app classifica o que chega do banco. Uma lista por categoria de destino; cada regra abre na
// FolhaDoItem para trocar o padrão ou a categoria, ou apagar. Editar vale para o que chegar
// depois e não reescreve o que já entrou; apagar faz o que a regra decidiria entrar em A
// classificar. O pente fino mora aqui: exportar os 6 meses para a sessão Claude do dono e
// importar o arquivo de regras que ela devolve, com prévia, inteiro ou nada.
//
// Só existe onde há banco: a rota e o link da Config saem do build padrão (App.tsx).

import { useId, useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Download, FileJson, ListChecks, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  exportarParaPenteFino, janelaDoPenteFino, lerArquivoDeRegras, normalizarDescricao, previaDaImportacao, regrasDo,
  type PreviaDaImportacao,
} from "@/lib/doBanco";
import { hojeISO } from "@/lib/avulsas";
import { categoriasAgrupadasDoEstado, categoriasDoEstado } from "@/lib/categorias";
import { baixarArquivo } from "@/lib/csv";
import type { RegraDeClassificacao } from "@/types/outliers";
import { toast } from "@/components/ui/sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { EstadoVazio, IconChip } from "@/components/outliers/primitives";
import { SeletorCategoria } from "@/components/outliers/SeletorCategoria";
import { cn } from "@/lib/utils";

const DIRECAO = { saida: "Saída", entrada: "Entrada" } as const;
const ORIGEM = { correcao: "aprendida", "pente-fino": "pente fino" } as const;
const chave = (r: RegraDeClassificacao) => `${r.direcao} ${r.padrao}`;
const contagem = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const PILULA = "pressionavel inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 txt-corpo font-medium";
const CTA = "pressionavel h-12 w-full rounded-full bg-[hsl(var(--acao-mais))] text-[15px] font-semibold text-[hsl(var(--acao-mais-ink))] disabled:opacity-50";
const DISCRETO = "pressionavel h-12 w-full rounded-full txt-corpo font-medium";
const LARGURA = "md:mx-auto md:max-w-[560px]";

/** O FileReader, e não `File.text()`: é o que todo navegador do dono tem, e o jsdom dos testes também. */
const lerTexto = (arquivo: File) => new Promise<string>((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result));
  leitor.onerror = () => falha(leitor.error);
  leitor.readAsText(arquivo);
});

export default function RegrasPage() {
  const { estado, doBanco, gravarRegra, apagarRegra, importarRegras } = useOutliers();
  const categorias = useMemo(() => categoriasDoEstado(estado), [estado]);
  const grupos = useMemo(() => {
    const porCategoria = new Map<string, RegraDeClassificacao[]>();
    for (const r of regrasDo(estado)) porCategoria.set(r.destino.categoria, [...(porCategoria.get(r.destino.categoria) ?? []), r]);
    // a categoria que saiu do plano vem primeiro: é a única coisa aqui que pede o dono
    return [...porCategoria].map(([categoria, regras]) => ({
      categoria, saiu: !categorias.includes(categoria), regras: regras.sort((a, b) => a.padrao.localeCompare(b.padrao, "pt-BR")),
    })).sort((a, b) => Number(b.saiu) - Number(a.saiu) || a.categoria.localeCompare(b.categoria, "pt-BR"));
  }, [estado, categorias]);

  // a folha guarda a última regra aberta para o conteúdo não sumir enquanto ela desce
  const [regraAberta, setRegraAberta] = useState(false);
  const [emEdicao, setEmEdicao] = useState<RegraDeClassificacao | null>(null);
  const [arquivoAberto, setArquivoAberto] = useState(false);
  // a prévia é a foto da hora em que o arquivo foi lido: recalculada, a folha que desce depois de
  // importar diria "Nada muda"
  const [doArquivo, setDoArquivo] = useState<{ nome: string; regras: RegraDeClassificacao[]; previa: PreviaDaImportacao } | null>(null);
  const [erroDoArquivo, setErroDoArquivo] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const previa = doArquivo?.previa;

  const apagar = (regra: RegraDeClassificacao) => {
    apagarRegra(regra);
    setRegraAberta(false);
    toast.success("Regra apagada", {
      description: "O que ela casaria passa a entrar em A classificar, ou na categoria de outra regra que case.",
      action: { label: "Desfazer", onClick: () => gravarRegra(regra) },
    });
  };

  const exportar = async () => {
    setExportando(true);
    try {
      const hoje = hojeISO();
      const bruto = await doBanco!.lerJanela(janelaDoPenteFino(hoje));
      const nome = `pente-fino-${hoje}.json`;
      baixarArquivo(nome, JSON.stringify(exportarParaPenteFino(estado, bruto, hoje), null, 2), "application/json");
      toast.success(`${nome} baixado`, { description: "Leve para a pasta do pente fino e rode o roteiro." });
    } catch {
      toast.error("Não deu para ler o banco agora. Tente de novo.");
    } finally {
      setExportando(false);
    }
  };

  const escolherArquivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    // o mesmo arquivo escolhido de novo também tem de disparar
    e.target.value = "";
    if (!arquivo) return;
    let texto: string;
    try {
      texto = await lerTexto(arquivo);
    } catch {
      setErroDoArquivo("Não deu para ler o arquivo neste aparelho.");
      return;
    }
    const lido = lerArquivoDeRegras(estado, texto, new Date().toISOString());
    if ("erro" in lido) {
      setErroDoArquivo(lido.erro);
      return;
    }
    setErroDoArquivo(null);
    setDoArquivo({ nome: arquivo.name, regras: lido.regras, previa: previaDaImportacao(estado, lido.regras) });
    setArquivoAberto(true);
  };

  const confirmarImportacao = (p: PreviaDaImportacao) => {
    importarRegras(doArquivo!.regras);
    setArquivoAberto(false);
    const entram = p.novas.length + p.trocadas.length;
    toast.success(entram === 1 ? "1 regra importada" : `${entram} regras importadas`,
      p.resolvidos ? { description: `${contagem(p.resolvidos, "lançamento saiu", "lançamentos saíram")} de A classificar.` } : undefined);
  };

  const idPente = useId();
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <div>
        <Link to="/configuracoes"
          className="-ml-1 inline-flex min-h-11 items-center gap-1 txt-corpo font-medium text-[hsl(var(--primary-ink))]">
          <ChevronLeft size={18} aria-hidden /> Configurações
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-[26px]">Regras do banco</h1>
        <p className="mt-0.5 max-w-[60ch] txt-corpo text-muted-foreground">
          Como o app classifica o que chega do banco. O que nenhuma regra reconhece entra em A classificar.
        </p>
      </div>

      <section aria-labelledby={idPente} className="surface p-4 md:p-5">
        <div className="flex items-start gap-3">
          <IconChip Icone={FileJson} cor="hsl(var(--primary))" tamanho={30} />
          <div className="min-w-0">
            <h2 id={idPente} className="font-display text-[15px] font-semibold leading-tight">Pente fino</h2>
            <p className="mt-1 max-w-[60ch] txt-corpo leading-relaxed text-muted-foreground">
              Exporte os últimos 6 meses, sem saldos, para a sessão do pente fino. Ela devolve um arquivo
              de regras, e nada entra antes de você conferir a prévia.
            </p>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2">
          {doBanco && (
            <button type="button" className={PILULA} disabled={exportando} aria-busy={exportando} onClick={() => void exportar()}>
              <Download size={16} aria-hidden />
              Exportar para o pente fino
            </button>
          )}
          <label className={cn(PILULA, "cursor-pointer focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background")}>
            <Upload size={16} aria-hidden />
            Importar regras
            <input type="file" accept=".json,application/json" className="sr-only" onChange={e => void escolherArquivo(e)} />
          </label>
        </div>
        {erroDoArquivo && (
          <p role="alert" className="mt-3 flex items-start gap-2 txt-corpo leading-relaxed text-destructive">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span>Nada foi importado. {erroDoArquivo}</span>
          </p>
        )}
      </section>

      {grupos.length === 0 ? (
        <EstadoVazio Icone={ListChecks} titulo="Nenhuma regra ainda"
          dica="Quando você corrige a categoria de algo que veio do banco, o app aprende e a regra aparece aqui. O pente fino monta várias de uma vez." />
      ) : grupos.map(g => <GrupoDeRegras key={g.categoria} {...g} aoAbrir={r => { setEmEdicao(r); setRegraAberta(true); }} />)}

      <FolhaDoItem aberta={regraAberta} aoFechar={() => setRegraAberta(false)} className={LARGURA}
        titulo={emEdicao?.padrao ?? ""} sub={emEdicao ? `${DIRECAO[emEdicao.direcao]}, ${ORIGEM[emEdicao.origem]}` : undefined}>
        {emEdicao && (
          <EdicaoDaRegra key={chave(emEdicao)} regra={emEdicao} categorias={categorias}
            aoSalvar={nova => { gravarRegra(nova, emEdicao); setRegraAberta(false); }}
            aoApagar={() => apagar(emEdicao)} />
        )}
      </FolhaDoItem>

      <FolhaDoItem aberta={arquivoAberto} aoFechar={() => setArquivoAberto(false)} className={LARGURA}
        titulo="Importar regras" sub={doArquivo?.nome}>
        {previa && <PreviaDoArquivo previa={previa} aoConfirmar={() => confirmarImportacao(previa)} aoCancelar={() => setArquivoAberto(false)} />}
      </FolhaDoItem>
    </div>
  );
}

function GrupoDeRegras({ categoria, saiu, regras, aoAbrir }: {
  categoria: string; saiu: boolean; regras: RegraDeClassificacao[]; aoAbrir: (r: RegraDeClassificacao) => void;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
        <h2 id={id} className="min-w-0 break-words text-[15px] font-semibold tracking-tight">{categoria}</h2>
        <span className="shrink-0 txt-micro text-muted-foreground nums">{contagem(regras.length, "regra", "regras")}</span>
      </div>
      {saiu && (
        <p className="mb-2 flex items-start gap-2 px-1 txt-corpo leading-relaxed text-warning-fg [text-wrap:pretty]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            Esta categoria saiu do plano: o que {regras.length === 1 ? "esta regra casaria" : "estas regras casariam"} entra
            em A classificar. Escolha outra categoria ou apague a regra.
          </span>
        </p>
      )}
      <ul className={cn("overflow-hidden rounded-[18px] border bg-card", saiu ? "border-warning/40" : "border-border")}>
        {regras.map(r => (
          <li key={chave(r)} className="border-t border-border first:border-t-0">
            <button type="button" onClick={() => aoAbrir(r)}
              className="pressionavel flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[14px] font-medium leading-snug">{r.padrao}</span>
                <span className="block txt-micro text-muted-foreground">{DIRECAO[r.direcao]}, {ORIGEM[r.origem]}</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A REGRA NA FOLHA. O dono vê o que o app compara (o padrão normalizado) e como a regra casa.
 * Trocar o padrão de uma aprendida a faz casar por palavras, como as do pente fino: a aprendida
 * é o texto inteiro que o banco mandou, e outro texto inteiro escrito à mão quase nunca chega.
 */
function EdicaoDaRegra({ regra, categorias, aoSalvar, aoApagar }: {
  regra: RegraDeClassificacao; categorias: string[];
  aoSalvar: (nova: RegraDeClassificacao) => void; aoApagar: () => void;
}) {
  const { estado } = useOutliers();
  const grupos = useMemo(() => categoriasAgrupadasDoEstado(estado), [estado]);
  const [padrao, setPadrao] = useState(regra.padrao);
  const [categoria, setCategoria] = useState(regra.destino.categoria);
  const idPadrao = useId();
  const idCategoria = useId();
  const normalizado = normalizarDescricao(padrao);
  const trocouPadrao = normalizado !== regra.padrao;
  const origem = trocouPadrao ? "pente-fino" : regra.origem;
  const outra = trocouPadrao ? regrasDo(estado).find(r => r.padrao === normalizado && r.direcao === regra.direcao) : undefined;
  const saiu = !categorias.includes(categoria);
  const pode = !!normalizado && !saiu && (trocouPadrao || categoria !== regra.destino.categoria);

  let comoCasa: ReactNode;
  if (!normalizado) comoCasa = <span className="text-destructive">O padrão precisa de letras: números e acentos saem da comparação.</span>;
  else if (origem === "correcao") comoCasa = "Vale só para a descrição do banco inteira, igual a esta.";
  else if (regra.origem === "correcao") comoCasa = "Com o padrão trocado, a regra passa a valer para toda descrição do banco com estas palavras.";
  else comoCasa = "Vale para toda descrição do banco que tenha estas palavras.";

  return (
    <div>
      <Label htmlFor={idPadrao} className="txt-corpo font-medium">Padrão</Label>
      <Input id={idPadrao} value={padrao} onChange={e => setPadrao(e.target.value)} autoComplete="off" spellCheck={false}
        className="mt-1.5 h-11 text-[15px]" />
      <div className="mt-2 space-y-1 txt-corpo leading-relaxed text-muted-foreground">
        {normalizado && <p>O app compara: <span className="font-medium text-foreground">{normalizado}</span></p>}
        <p>{comoCasa}</p>
        {outra && <p className="text-warning-fg">Já existe uma regra com este padrão, para {outra.destino.categoria}. Salvar fica só com esta.</p>}
      </div>

      <Label htmlFor={idCategoria} className="mt-4 block txt-corpo font-medium">Categoria</Label>
      <SeletorCategoria id={idCategoria} valor={categoria} categorias={categorias} grupos={grupos}
        onValueChange={setCategoria} className="mt-1.5 h-11 txt-corpo" />
      {saiu && (
        <p className="mt-2 flex items-start gap-2 txt-corpo leading-relaxed text-warning-fg">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span>{categoria} saiu do plano. Escolha outra categoria ou apague a regra; até lá, o que ela casaria entra em A classificar.</span>
        </p>
      )}

      <button type="button" disabled={!pode} className={cn(CTA, "mt-6")}
        onClick={() => aoSalvar({ ...regra, padrao: normalizado, destino: { ...(categoria === regra.destino.categoria ? regra.destino : {}), categoria }, origem })}>
        Salvar
      </button>
      <button type="button" onClick={aoApagar} className={cn(DISCRETO, "mt-1.5 text-destructive")}>Apagar regra</button>
      <p className="mt-1.5 text-center txt-micro text-muted-foreground">
        Vale para o que chegar daqui em diante; o que já entrou fica como está.
      </p>
    </div>
  );
}

function PreviaDoArquivo({ previa, aoConfirmar, aoCancelar }: { previa: PreviaDaImportacao; aoConfirmar: () => void; aoCancelar: () => void }) {
  const { novas, trocadas, mantidas, resolvidos } = previa;
  const entram = novas.length + trocadas.length;
  const linha = (titulo: string, detalhes: string[] = []) => (
    <li key={titulo} className="border-t border-border px-4 py-3 first:border-t-0">
      <p className="text-[14px] font-medium leading-snug nums">{titulo}</p>
      {detalhes.map(d => <p key={d} className="mt-0.5 break-words txt-corpo text-muted-foreground">{d}</p>)}
    </li>
  );
  return (
    <div>
      {entram + mantidas.length > 0 && (
        <ul className="overflow-hidden rounded-[18px] border border-border bg-card">
          {novas.length > 0 && linha(contagem(novas.length, "regra nova", "regras novas"),
            novas.map(r => `${r.padrao}${r.direcao === "entrada" ? " (entrada)" : ""}: ${r.destino.categoria}`))}
          {trocadas.length > 0 && linha(contagem(trocadas.length, "troca de categoria", "trocas de categoria"),
            trocadas.map(t => `${t.atual.padrao}: ${t.atual.destino.categoria} para ${t.doArquivo.destino.categoria}`))}
          {mantidas.length > 0 && linha(`${mantidas.length} ${mantidas.length === 1 ? "fica" : "ficam"} como você corrigiu`,
            mantidas.map(m => `${m.atual.padrao}: fica ${m.atual.destino.categoria}, o arquivo dizia ${m.doArquivo.destino.categoria}`))}
          {resolvidos > 0 && linha(`${contagem(resolvidos, "lançamento", "lançamentos")} de A classificar ${resolvidos === 1 ? "ganha" : "ganham"} categoria`)}
        </ul>
      )}
      {entram === 0 && (
        <p className="txt-corpo text-muted-foreground">
          {mantidas.length ? "Nada muda: a sua correção vence em todas." : "Nada muda: o plano já tem estas regras."}
        </p>
      )}
      {entram > 0 && (
        <button type="button" onClick={aoConfirmar} className={cn(CTA, "mt-5")}>
          {entram === 1 ? "Importar 1 regra" : `Importar ${entram} regras`}
        </button>
      )}
      <button type="button" onClick={aoCancelar} className={cn(DISCRETO, "mt-1.5 text-muted-foreground")}>Cancelar</button>
    </div>
  );
}
