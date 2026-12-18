// GERENCIADOR DE CATEGORIAS (spec 31/07, item 3): a lista deixa de ser lei do código.
//
// Categoria pai agrupa; subcategoria é o rótulo que o lançamento grava. A tela não faz
// NADA na mão: mutações passam pelas ações do contexto, que delegam ao motor
// (lib/categorias.ts). O papel de repasse da família continua valendo na subcategoria.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown, FolderPlus, Layers, Pencil, Plus, Search, ShieldCheck, Trash2, X,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  PreviaDaCategoria, categoriasAgrupadasDoEstado, gruposCategoriasDoEstado, previaDaCategoria,
} from "@/lib/categorias";
import { SeletorCategoria } from "@/components/outliers/SeletorCategoria";
import { catRepasses } from "@/lib/outliers";
import { GrupoCategoriaPlano } from "@/types/outliers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa } from "@/components/outliers/DialogoDaCasa";
import { toast } from "@/components/ui/sonner";
import {
  AcoesDoNome, Aviso, CampoNomeNovo, ItemDeNome, NomeDaLinha, fraseLinhas,
} from "@/components/outliers/nomesUI";
import { ICONE_DO_GRUPO } from "@/lib/categoriasPadrao";
import { cn } from "@/lib/utils";

function fraseAvulsas(n: number): string {
  return n === 1 ? "1 lançamento" : `${n} lançamentos`;
}

function contagem(p: PreviaDaCategoria): string {
  return [p.linhas > 0 ? fraseLinhas(p.linhas) : "", p.avulsas > 0 ? fraseAvulsas(p.avulsas) : ""]
    .filter(Boolean)
    .join(" e ");
}

function fraseDoRename(p: PreviaDaCategoria, destino: string): string {
  if (p.linhas + p.avulsas === 0) {
    return "Nenhum lançamento usa essa subcategoria hoje: muda só o nome da lista.";
  }
  return `${contagem(p)} ${p.linhas + p.avulsas === 1 ? "passa" : "passam"} a se chamar «${destino}».`;
}

/**
 * O TEXTO DEIXOU DE PROMETER O QUE NÃO ACONTECIA (defeito de 14/08). Ele dizia que a
 * subcategoria "sai de vez quando o último lançamento deixar de usá-la", e para a órfã
 * isso nunca chegava: `removerCategoria` devolvia o estado idêntico e a tela mesmo assim
 * anunciava a remoção. Agora a frase do caso com lançamento é uma PERGUNTA, e a resposta
 * dela é o destino que ele escolhe logo abaixo.
 */
function fraseDoRemove(p: PreviaDaCategoria): string {
  if (p.linhas + p.avulsas === 0) {
    return "Nenhum lançamento usa essa subcategoria: ela sai da lista de escolhas e pronto.";
  }
  const um = p.linhas + p.avulsas === 1;
  return `${contagem(p)} ${um ? "usa" : "usam"} essa subcategoria. Escolha para onde ${um ? "ela vai" : "elas vão"}: nenhum valor muda, nada é apagado, só o rótulo passa a ser o novo. A subcategoria antiga sai da lista no mesmo passo.`;
}

function SeloDePapel() {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-[3px] txt-secundario font-medium"
      style={{
        background: "color-mix(in srgb, hsl(var(--primary)) 16%, transparent)",
        color: "hsl(var(--primary))",
      }}
    >
      <ShieldCheck size={12} aria-hidden />
      a família lê esta subcategoria
    </span>
  );
}

type GrupoFiltrado = { grupo: GrupoCategoriaPlano; subs: string[] };

function filtrarGrupos(grupos: GrupoCategoriaPlano[], busca: string): GrupoFiltrado[] {
  const q = busca.trim().toLowerCase();
  if (!q) return grupos.map(grupo => ({ grupo, subs: grupo.subcategorias }));

  const out: GrupoFiltrado[] = [];
  for (const grupo of grupos) {
    const grupoMatch = grupo.nome.toLowerCase().includes(q);
    const subsMatch = grupo.subcategorias.filter(sub => sub.toLowerCase().includes(q));
    if (grupoMatch) out.push({ grupo, subs: grupo.subcategorias });
    else if (subsMatch.length > 0) out.push({ grupo, subs: subsMatch });
  }
  return out;
}

function LinhaSubcategoria({ nome, ehPapel, bloqueado, aoRenomear, aoRemover }: {
  nome: string;
  /** esta subcategoria é a que `config.categoriaRepasses` aponta */
  ehPapel: boolean;
  /** é o papel E tem lançamento em cima: tirar da lista está travado no motor */
  bloqueado: boolean;
  aoRenomear: (c: string) => void;
  aoRemover: (c: string) => void;
}) {
  return (
    // A CONTAGEM SAIU DA LISTA (pedido dele, 11/08): "possui um informativo de gasto
    // avulso e quantidade, pode retirar, temos isso em outro lugar; deixe apenas as
    // categorias e subcategorias". Eram duas pílulas por linha, e com 104 subcategorias
    // a lista virava uma tabela de números onde ele só queria ler nomes. Os mesmos
    // números continuam onde decidem alguma coisa: nos diálogos de renomear e remover,
    // que é onde ele precisa saber o tamanho do estrago ANTES de confirmar.
    //
    // O SELO DE PAPEL FICA, e ele não é contagem: é o aviso de que aquela subcategoria é
    // a que a família lê. Sem ele, a linha mais perigosa da lista fica com a mesma cara
    // das outras 103.
    //
    // TIRAR A CONTAGEM TAMBÉM TIROU UMA VARREDURA POR LINHA. Cada item chamava
    // `previaDaCategoria`, que percorre TODAS as linhas e TODAS as avulsas do plano; com
    // 104 subcategorias na tela isso era O(104 × lançamentos) a cada render, e apareceu
    // como suíte de Configurações estourando os 20s de timeout. O selo só precisa de uma
    // comparação de string, e ela é feita UMA vez no grupo, não uma por item.
    <ItemDeNome elemento="div">
      <NomeDaLinha nome={nome} />
      {ehPapel && <SeloDePapel />}
      <AcoesDoNome>
        <Button
          size="icon" variant="ghost" aria-label={`Renomear a subcategoria ${nome}`}
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => aoRenomear(nome)}
        >
          <Pencil size={15} aria-hidden />
        </Button>
        <Button
          size="icon" variant="ghost" aria-label={`Remover a subcategoria ${nome}`}
          disabled={bloqueado}
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => aoRemover(nome)}
        >
          <Trash2 size={15} aria-hidden />
        </Button>
      </AcoesDoNome>
      {bloqueado && (
        <p className="basis-full txt-secundario leading-relaxed text-muted-foreground">
          a família conta com estes lançamentos: mova-os para outra subcategoria antes de tirar
          esta da lista
        </p>
      )}
    </ItemDeNome>
  );
}

function CardGrupo({ item, estado, buscando, subNova, setSubNova, mostrarAdd, aoRenomearGrupo, aoRemoverGrupo, aoRenomearSub, aoRemoverSub, aoCriarSub, todasSubs }: {
  item: GrupoFiltrado;
  /** há busca ativa: o grupo que passou pelo filtro já nasce aberto */
  buscando: boolean;
  estado: ReturnType<typeof useOutliers>["estado"];
  subNova: Record<string, string>;
  setSubNova: (v: Record<string, string>) => void;
  mostrarAdd: boolean;
  aoRenomearGrupo: (g: GrupoCategoriaPlano) => void;
  aoRemoverGrupo: (g: GrupoCategoriaPlano) => void;
  aoRenomearSub: (c: string) => void;
  aoRemoverSub: (c: string) => void;
  aoCriarSub: (grupoId: string) => void;
  todasSubs: string[];
}) {
  const { grupo, subs } = item;
  const rascunho = subNova[grupo.id] ?? "";
  const limpo = rascunho.trim();
  const podeSub = limpo !== "" && !todasSubs.includes(limpo);
  const idCampo = `sub-nova-${grupo.id}`;
  const rotuloSubs = subs.length === 1 ? "1 subcategoria" : `${subs.length} subcategorias`;
  // UMA varredura por grupo, e não uma por subcategoria: só o papel de repasse precisa
  // da prévia, e ele é no máximo um nome na lista inteira
  const papel = catRepasses(estado);
  const papelBloqueado = subs.includes(papel) && previaDaCategoria(estado, papel).removerBloqueado;
  const icone = ICONE_DO_GRUPO[grupo.id];
  // buscando, o grupo que sobreviveu ao filtro já nasce aberto: filtrar e ter que abrir
  // um por um seria pedir a mesma coisa duas vezes
  const [aberto, setAberto] = useState(buscando);
  useEffect(() => { if (buscando) setAberto(true); }, [buscando]);

  return (
    <section
      aria-labelledby={`grupo-cat-${grupo.id}`}
      className="surface overflow-hidden rounded-2xl"
    >
      <header
        className="flex flex-wrap items-center gap-3 border-b border-border/60 px-3.5 py-3"
        style={{ background: "hsl(var(--secondary) / .22)" }}
      >
        {/* O GRUPO ABRE E FECHA (11/08). Com 16 grupos e 104 subcategorias, a lista
            aberta era uma parede de 104 linhas: para achar "Farmácia" ele rolava a tela
            inteira, e a montagem da tela custava 104 itens toda vez, o que aparecia como
            a suíte de Configurações estourando os 20s de timeout sob carga. Recolhido, o
            que se lê primeiro é o índice; o grupo com busca ativa abre sozinho, porque
            quem digitou já disse o que procura. */}
        <button
          type="button"
          onClick={() => setAberto(!aberto)}
          aria-expanded={aberto}
          aria-controls={`subs-${grupo.id}`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
            style={{ background: "color-mix(in srgb, hsl(var(--primary)) 14%, transparent)" }}
            aria-hidden
          >
            {icone
              ? <span className="text-[16px] leading-none">{icone}</span>
              : <Layers size={16} className="text-primary" />}
          </span>
          <span className="min-w-0 flex-1">
            <h3
              id={`grupo-cat-${grupo.id}`}
              className="truncate font-display text-[14px] font-semibold leading-tight tracking-tight"
            >
              {grupo.nome}
            </h3>
            <span className="mt-0.5 block txt-secundario text-muted-foreground">
              {subs.length > 0 ? rotuloSubs : "sem subcategorias"}
            </span>
          </span>
          <ChevronDown
            size={16}
            className={cn(
              "shrink-0 text-muted-foreground transition-transform duration-200",
              aberto && "rotate-180",
            )}
            aria-hidden
          />
        </button>
        {/* 44px NO CELULAR (Fase 1): com 32px e 2px de vão, a área de toque do lápis
            invadia a da lixeira, e o dedo na borda removia em vez de renomear. A partir
            do `sm` volta o desenho de 32px, onde o ponteiro é mouse. */}
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            size="icon" variant="ghost"
            aria-label={`Renomear a categoria ${grupo.nome}`}
            className="h-11 w-11 text-muted-foreground hover:text-foreground sm:h-8 sm:w-8"
            onClick={() => aoRenomearGrupo(grupo)}
          >
            <Pencil size={15} aria-hidden />
          </Button>
          <Button
            size="icon" variant="ghost"
            aria-label={`Remover a categoria ${grupo.nome}`}
            disabled={grupo.subcategorias.length > 0}
            className="h-11 w-11 text-muted-foreground hover:text-foreground sm:h-8 sm:w-8"
            onClick={() => aoRemoverGrupo(grupo)}
          >
            <Trash2 size={15} aria-hidden />
          </Button>
        </div>
      </header>

      {/* RECOLHIDO NÃO RENDERIZA, e essa é a diferença que importa: com `hidden` o React
          continuaria criando os 104 itens e o custo seria o mesmo. */}
      <div id={`subs-${grupo.id}`} className={cn("space-y-2 p-3", !aberto && "hidden")}>
        {aberto && (subs.length > 0 ? (
          subs.map(sub => (
            <LinhaSubcategoria
              key={sub}
              nome={sub}
              ehPapel={sub === papel}
              bloqueado={sub === papel && papelBloqueado}
              aoRenomear={aoRenomearSub}
              aoRemover={aoRemoverSub}
            />
          ))
        ) : (
          <p className="rounded-xl px-3 py-2.5 txt-corpo text-muted-foreground hairline"
            style={{ background: "hsl(var(--secondary) / .18)" }}>
            Nenhuma subcategoria ainda. Crie a primeira no campo abaixo.
          </p>
        ))}
      </div>

      {mostrarAdd && (
        <footer
          className="border-t border-border/50 px-3 py-3"
          style={{ background: "hsl(var(--secondary) / .12)" }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 grow basis-40 space-y-1">
              <Label htmlFor={idCampo} className="txt-micro text-muted-foreground">
                Nova subcategoria em {grupo.nome}
              </Label>
              <Input
                id={idCampo}
                value={rascunho}
                placeholder="Ex.: Feira"
                className="h-8 bg-card txt-corpo"
                onChange={e => setSubNova({ ...subNova, [grupo.id]: e.target.value })}
                onKeyDown={e => { if (e.key === "Enter") aoCriarSub(grupo.id); }}
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 rounded-full"
              disabled={!podeSub}
              aria-label={`Adicionar subcategoria em ${grupo.nome}`}
              onClick={() => aoCriarSub(grupo.id)}
            >
              <Plus size={14} aria-hidden />
              Adicionar subcategoria
            </Button>
          </div>
        </footer>
      )}
    </section>
  );
}

export default function GerenciadorCategorias() {
  const {
    estado,
    adicionarGrupoCategoria,
    adicionarSubcategoriaNoGrupo,
    renomearCategoria,
    renomearGrupoCategoria,
    removerCategoria,
    moverSubcategoria,
    removerGrupoCategoria,
  } = useOutliers();

  const grupos = useMemo(() => gruposCategoriasDoEstado(estado), [estado]);
  const [busca, setBusca] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);
  const [novaGrupo, setNovaGrupo] = useState("");
  const [subNova, setSubNova] = useState<Record<string, string>>({});
  const [aRenomearSub, setARenomearSub] = useState<string | null>(null);
  const [nomeSubNovo, setNomeSubNovo] = useState("");
  const [aRemoverSub, setARemoverSub] = useState<string | null>(null);
  /** para onde os lançamentos vão quando a subcategoria a tirar ainda tem uso */
  const [destinoSub, setDestinoSub] = useState("");
  const [aRenomearGrupo, setARenomearGrupo] = useState<GrupoCategoriaPlano | null>(null);
  const [nomeGrupoNovo, setNomeGrupoNovo] = useState("");
  const [aRemoverGrupo, setARemoverGrupo] = useState<GrupoCategoriaPlano | null>(null);

  const limpaGrupo = novaGrupo.trim();
  const nomesGrupo = grupos.map(g => g.nome.toLowerCase());
  const podeCriarGrupo = limpaGrupo !== "" && !nomesGrupo.includes(limpaGrupo.toLowerCase());

  const limpoSubNovo = nomeSubNovo.trim();
  const renomeandoSub = aRenomearSub === null
    ? null
    : { nome: aRenomearSub, previa: previaDaCategoria(estado, aRenomearSub) };
  const previaRemSub = aRemoverSub === null ? null : previaDaCategoria(estado, aRemoverSub);
  const podeRenomearSub = aRenomearSub !== null && limpoSubNovo !== "" && limpoSubNovo !== aRenomearSub;

  /**
   * TIRAR DA LISTA VIROU DUAS PERGUNTAS, e é a prévia que decide qual delas a tela faz.
   *
   * Sem lançamento em cima, tirar é tirar: o caminho de sempre, sem destino nenhum. COM
   * lançamento, some-la da lista sozinha não funcionava, e esse era o defeito de 14/08:
   * a subcategoria voltava na hora, recolhida em «Outros», porque as linhas continuavam
   * apontando para ela. Aí a pergunta certa não é "tirar?", é "tirar, e os lançamentos vão
   * para onde?".
   */
  const precisaDestino = previaRemSub !== null && previaRemSub.linhas + previaRemSub.avulsas > 0;
  const papelDaCasa = catRepasses(estado);
  // origem e papel de repasse ficam de fora: um é de onde saímos, o outro mudaria o lado
  // do dinheiro (a trava mora em `moverSubcategoria`, aqui é só não oferecer o que ela nega)
  const gruposDeDestino = useMemo(
    () => categoriasAgrupadasDoEstado(estado)
      .map(g => ({ ...g, categorias: g.categorias.filter(c => c !== aRemoverSub && c !== papelDaCasa) }))
      .filter(g => g.categorias.length > 0),
    [estado, aRemoverSub, papelDaCasa],
  );
  const destinosPossiveis = useMemo(
    () => gruposDeDestino.flatMap(g => g.categorias),
    [gruposDeDestino],
  );

  const limpoGrupoNovo = nomeGrupoNovo.trim();
  const podeRenomearGrupo = aRenomearGrupo !== null
    && limpoGrupoNovo !== ""
    && limpoGrupoNovo !== aRenomearGrupo.nome
    && !nomesGrupo.filter(n => n !== aRenomearGrupo.nome.toLowerCase()).includes(limpoGrupoNovo.toLowerCase());

  const todasSubs = useMemo(() => grupos.flatMap(g => g.subcategorias), [grupos]);
  const temBusca = busca.trim() !== "";
  const gruposVisiveis = useMemo(() => filtrarGrupos(grupos, busca), [grupos, busca]);
  const totalSubsVisiveis = useMemo(
    () => gruposVisiveis.reduce((n, g) => n + g.subs.length, 0),
    [gruposVisiveis],
  );

  const criarGrupo = () => {
    if (!podeCriarGrupo) return;
    adicionarGrupoCategoria(limpaGrupo);
    setNovaGrupo("");
    toast.success("Categoria criada", { description: limpaGrupo });
  };

  const criarSub = (grupoId: string) => {
    const nome = (subNova[grupoId] ?? "").trim();
    if (!nome || todasSubs.includes(nome)) return;
    adicionarSubcategoriaNoGrupo(grupoId, nome);
    setSubNova({ ...subNova, [grupoId]: "" });
    toast.success("Subcategoria criada", { description: nome });
  };

  return (
    <div className="space-y-3.5">
      <div className="surface space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              ref={buscaRef}
              className={cn("h-9 bg-card pl-9", busca && "pr-9")}
              placeholder="Buscar categoria ou subcategoria…"
              aria-label="Buscar categorias"
              value={busca}
              onChange={e => setBusca(e.target.value)}
            />
            {busca && (
              <button
                type="button"
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => {
                  setBusca("");
                  buscaRef.current?.focus();
                }}
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </div>
          <span className="nums shrink-0 rounded-full px-2.5 py-1 txt-secundario text-muted-foreground hairline">
            {temBusca
              ? `${totalSubsVisiveis} de ${todasSubs.length} subcategorias`
              : `${grupos.length} categorias · ${todasSubs.length} subcategorias`}
          </span>
        </div>

        <div
          className="flex flex-wrap items-end gap-2 border-t border-border/60 pt-3"
        >
          <div className="min-w-0 max-w-[420px] grow basis-44 space-y-1.5">
            <Label htmlFor="nova-categoria" className="eyebrow">Nova categoria</Label>
            <Input
              id="nova-categoria"
              value={novaGrupo}
              placeholder="Ex.: Casa e moradia"
              className="h-9 bg-card"
              onChange={e => setNovaGrupo(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") criarGrupo(); }}
            />
          </div>
          <Button
            size="sm"
            className="h-9 rounded-full border-0 text-primary-foreground shadow-glow-brand"
            style={{ background: "var(--gradient-brand)" }}
            onClick={criarGrupo}
            disabled={!podeCriarGrupo}
          >
            <FolderPlus size={16} aria-hidden />
            Adicionar categoria
          </Button>
        </div>
      </div>

      <div className="scrollbar-thin max-h-[min(640px,70vh)] overflow-y-auto pr-0.5">
        {gruposVisiveis.length === 0 ? (
          <div className="surface px-4 py-10 text-center">
            <p className="txt-corpo font-medium text-foreground">Nenhum resultado</p>
            <p className="mt-1 txt-corpo text-muted-foreground">
              Nenhuma categoria bate com essa busca. Tente outro termo ou limpe o filtro.
            </p>
          </div>
        ) : (
          <div className={cn("grid gap-3", gruposVisiveis.length > 1 && "lg:grid-cols-2")}>
            {gruposVisiveis.map(item => (
              <CardGrupo
                key={item.grupo.id}
                item={item}
                estado={estado}
                buscando={temBusca}
                subNova={subNova}
                setSubNova={setSubNova}
                mostrarAdd={!temBusca}
                todasSubs={todasSubs}
                aoRenomearGrupo={g => { setARenomearGrupo(g); setNomeGrupoNovo(g.nome); }}
                aoRemoverGrupo={setARemoverGrupo}
                aoRenomearSub={c => { setARenomearSub(c); setNomeSubNovo(c); }}
                aoRemoverSub={setARemoverSub}
                aoCriarSub={criarSub}
              />
            ))}
          </div>
        )}
      </div>

      <p className="flex items-start gap-2 txt-corpo leading-relaxed text-muted-foreground">
        <Layers size={14} className="mt-0.5 shrink-0" aria-hidden />
        Categoria é o agrupamento; subcategoria é o que você escolhe no lançamento. Renomear
        subcategoria atualiza os lançamentos que usam o nome antigo. Tirar da lista uma
        subcategoria sem uso é direto; se houver lançamento nela, você indica para onde ele
        vai. Nenhum lançamento é apagado em nenhum dos dois casos.
      </p>

      <AlertDialog open={aRenomearSub !== null} onOpenChange={aberto => { if (!aberto) setARenomearSub(null); }}>
        <AlertaDaCasa marca="categorias">
          <AlertDialogHeader>
            <AlertDialogTitle>Renomear subcategoria «{aRenomearSub}»</AlertDialogTitle>
            <AlertDialogDescription>
              O nome novo vale para os lançamentos que já usam o antigo. Nenhum valor se mexe.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <CampoNomeNovo id="cat-nome-novo" valor={nomeSubNovo} aoMudar={setNomeSubNovo} />
            {renomeandoSub && (
              <p className="txt-corpo leading-relaxed text-muted-foreground" role="status">
                {fraseDoRename(renomeandoSub.previa, limpoSubNovo || renomeandoSub.nome)}
              </p>
            )}
            {renomeandoSub?.previa.ehPapelDeRepasse && (
              <Aviso>
                Esta é a subcategoria que a família lê. O <b>papel vai junto com o nome</b>: os repasses
                seguem sendo repasses, a família continua enxergando as mesmas linhas e nada muda de
                lado no caixa.
              </Aviso>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={!podeRenomearSub}
              onClick={() => {
                if (!aRenomearSub || !podeRenomearSub) return;
                renomearCategoria(aRenomearSub, limpoSubNovo);
                toast.success("Subcategoria renomeada", { description: `${aRenomearSub} agora é ${limpoSubNovo}` });
                setARenomearSub(null);
              }}
            >
              Renomear subcategoria
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>

      {/* fechar limpa o destino: reabrir em outra subcategoria com a escolha anterior
          engatilhada é o jeito mais curto de mover lançamento para o lugar errado */}
      <AlertDialog
        open={aRemoverSub !== null}
        onOpenChange={aberto => { if (!aberto) { setARemoverSub(null); setDestinoSub(""); } }}
      >
        <AlertaDaCasa marca="categorias">
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar «{aRemoverSub}» da lista?</AlertDialogTitle>
            <AlertDialogDescription>
              {previaRemSub && fraseDoRemove(previaRemSub)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {precisaDestino && (
            <div className="space-y-2">
              <Label htmlFor="destino-sub" className="txt-micro text-muted-foreground">
                Para onde vão os lançamentos
              </Label>
              <SeletorCategoria
                id="destino-sub"
                valor={destinoSub}
                categorias={destinosPossiveis}
                grupos={gruposDeDestino}
                onValueChange={setDestinoSub}
                placeholder="Escolha a subcategoria de destino"
                rotuloAcessivel="Subcategoria de destino"
                className="h-9 txt-corpo"
              />
              {/* O PAPEL DE REPASSE NÃO É DESTINO, e a tela diz por quê antes de ele
                  procurar na lista. O motor lê essa subcategoria para decidir o LADO do
                  dinheiro: mandar lançamentos comuns para lá os transformaria em repasse
                  da família e mexeria no caixa, que é o oposto de "só o rótulo muda". */}
              <p className="txt-secundario leading-relaxed text-muted-foreground">
                {papelDaCasa} não entra como destino: o motor lê essa subcategoria para
                separar os repasses da família, e mandar lançamento para lá mudaria o caixa
                de lugar.
              </p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={precisaDestino && destinoSub === ""}
              onClick={() => {
                if (!aRemoverSub) return;
                if (precisaDestino) {
                  if (destinoSub === "") return;
                  moverSubcategoria(aRemoverSub, destinoSub);
                  toast.success("Lançamentos movidos", {
                    description: `${aRemoverSub} saiu da lista; os lançamentos agora são ${destinoSub}`,
                  });
                } else {
                  removerCategoria(aRemoverSub);
                  toast("Subcategoria removida da lista", { description: aRemoverSub });
                }
                setARemoverSub(null);
              }}
            >
              {precisaDestino ? "Mover e tirar da lista" : "Tirar da lista"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>

      <AlertDialog open={aRenomearGrupo !== null} onOpenChange={aberto => { if (!aberto) setARenomearGrupo(null); }}>
        <AlertaDaCasa marca="categorias">
          <AlertDialogHeader>
            <AlertDialogTitle>Renomear categoria «{aRenomearGrupo?.nome}»</AlertDialogTitle>
            <AlertDialogDescription>
              Só muda o agrupamento na tela. As subcategorias e os lançamentos ficam iguais.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <CampoNomeNovo id="grupo-nome-novo" valor={nomeGrupoNovo} aoMudar={setNomeGrupoNovo} />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={!podeRenomearGrupo}
              onClick={() => {
                if (!aRenomearGrupo || !podeRenomearGrupo) return;
                renomearGrupoCategoria(aRenomearGrupo.id, limpoGrupoNovo);
                toast.success("Categoria renomeada", { description: limpoGrupoNovo });
                setARenomearGrupo(null);
              }}
            >
              Renomear categoria
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>

      <AlertDialog open={aRemoverGrupo !== null} onOpenChange={aberto => { if (!aberto) setARemoverGrupo(null); }}>
        <AlertaDaCasa marca="categorias">
          <AlertDialogHeader>
            <AlertDialogTitle>Tirar categoria «{aRemoverGrupo?.nome}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Só categorias vazias saem. Nenhuma subcategoria nem lançamento se mexe.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!aRemoverGrupo) return;
                removerGrupoCategoria(aRemoverGrupo.id);
                toast("Categoria removida", { description: aRemoverGrupo.nome });
                setARemoverGrupo(null);
              }}
            >
              Tirar categoria
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>
    </div>
  );
}
