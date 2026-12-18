/**
 * Dropdown de categorias agrupadas. O Select do Radix prende a viewport na altura do
 * gatilho e dispara botões de scroll que brigam com o mouse; aqui a lista rola num
 * painel fixo, no mesmo espírito do SeletorOndeBateu.
 *
 * ELE GANHOU BUSCA (pedido dele, 11/08): "ao abrir o filtro de categoria, preciso
 * conseguir pesquisar rápido uma categoria, deixe esse drop mais inteligente e um pouco
 * mais espaçado/maior". Com 19 categorias rolar a lista era o gesto natural; com 104
 * virou caçada, e caçada no meio de um lançamento é atrito na hora errada.
 *
 * A BUSCA CASA SEM ACENTO E POR PEDAÇO SOLTO: "farmacia" acha "Farmácia", e "sup mer"
 * acha "Supermercado", porque cada palavra do que ele digitou é procurada em separado.
 * Quem digita rápido não digita acento, e quem lembra do nome pela metade lembra de
 * pedaços fora de ordem.
 *
 * O GRUPO ENTRA NA BUSCA junto com a subcategoria: digitar "transporte" traz as doze de
 * dentro, e não só a subcategoria que se chama igual.
 */
import {
  useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode,
} from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CAIXA, CAIXA_CHEIA, CAIXA_VAZIA } from "@/components/outliers/caixaDeMarcar";
import { categoriasAgrupadas, type GrupoCategorias } from "@/lib/categorias";
import { casaComTermos, termosDaBusca } from "@/lib/busca";
import { ICONE_DO_GRUPO } from "@/lib/categoriasPadrao";
import { cn } from "@/lib/utils";

/* `achatar` e a regra de casamento mudaram de casa em 14/08, para `lib/busca.ts`: o
   seletor de MARCA passou a ter busca também, e duas caixas de escolha que se parecem não
   podem responder diferente para o mesmo termo. */

/** A marcação de um item da lista. O seletor de ondes tem a dele: o selo de 22px pede
    menos `py`, então PARECEM iguais e não são. */
const ITEM = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left txt-corpo "
  + "transition-colors hover:bg-accent hover:text-accent-foreground";

/**
 * A CAIXA VAZIA SUMIA NO TEMA ESCURO (pedido dele, 12/08: "a cor do checkbox está muito
 * escura no tema escuro, vale conferir o contraste"). Ela nasceu com `border-input`, que
 * é a borda de campo do tema: 14% de luz. O painel do popover é 9%. No papel isso é uma
 * borda; na tela dá 1,2:1, que é o mesmo que não desenhar nada, e a lista de 104
 * categorias virava uma coluna de rótulos sem onde clicar.
 *
 * `--muted-foreground` a 75% resolve nos DOIS temas de uma vez, porque o token já muda de
 * lado sozinho (62% no escuro, 40% no claro): dá 4,2:1 no escuro e 3,5:1 no claro, contra
 * o piso de 3:1 da WCAG para contorno de controle. Não é o mesmo que `border-input` mais
 * forte: um valor fixo que serve ao escuro apaga no claro.
 *
 * A dose é 75% e não 70% porque o tema CLARO é quem manda aqui: a 70% ele entregava
 * 3,16:1, passando por 0,16 de margem. Quem mede é o `SeletorCategoria.contraste.test.ts`.
 *
 * As três strings moram em `caixaDeMarcar.ts` desde 12/08: o conserto tinha sido copiado
 * para três telas, e só duas eram medidas.
 */

/** Filtra os grupos pela busca, achatando acento e aceitando pedaço solto. */
function useGruposFiltrados(
  todos: readonly GrupoCategorias[], busca: string,
): GrupoCategorias[] {
  return useMemo(() => {
    const termos = termosDaBusca(busca);
    if (!termos.length) return [...todos];
    const casa = (s: string) => casaComTermos(s, termos);
    const out: GrupoCategorias[] = [];
    for (const g of todos) {
      // grupo que casa traz as filhas todas; senão, só as filhas que casam
      const filtradas = casa(g.rotulo) ? g.categorias : g.categorias.filter(casa);
      if (filtradas.length) out.push({ ...g, categorias: filtradas });
    }
    return out;
  }, [todos, busca]);
}

/**
 * UM GRUPO QUE ABRE E FECHA (pedido dele, 11/08): "faça um mini drop dentro da Categoria
 * para que ela abra as subcategorias; por padrão quando abrir, abra a que foi
 * selecionada; caso seja um novo lançamento, todas abrem compactadas".
 *
 * É a mesma regra do gerenciador, e pela mesma razão: 104 subcategorias numa lista
 * corrida não são uma lista, são uma parede. O que muda aqui é o padrão de abertura, e
 * ele codifica a diferença entre EDITAR e CRIAR. Editando um lançamento que já tem
 * categoria, o grupo dela abre: ele veio ver ou trocar aquilo, e a alternativa seria
 * fazê-lo procurar o que já estava escolhido. Num lançamento novo não há o que abrir, e
 * a lista compacta mostra os 16 grupos de uma vez, que é o índice.
 *
 * Buscando, todos abrem: filtrar e ainda ter que abrir um por um seria pedir a mesma
 * coisa duas vezes.
 */
function GrupoDaLista({
  grupo, buscando, comSelecionada, aoMarcarTudo, tudoMarcado, marcadasNoGrupo, children,
}: {
  grupo: GrupoCategorias;
  buscando: boolean;
  /** alguma subcategoria deste grupo está escolhida */
  comSelecionada: boolean;
  /** só no modo múltiplo: marca ou desmarca o grupo inteiro */
  aoMarcarTudo?: () => void;
  tudoMarcado?: boolean;
  /** só no modo múltiplo: quantas deste grupo estão marcadas, para o «2/12» */
  marcadasNoGrupo?: number;
  children: ReactNode;
}) {
  const forcado = buscando || comSelecionada;
  const [aberto, setAberto] = useState(forcado);
  useEffect(() => { if (forcado) setAberto(true); }, [forcado]);

  const icone = ICONE_DO_GRUPO[grupo.id];
  const multiplo = aoMarcarTudo !== undefined;
  return (
    <div>
      <div className="flex items-center gap-1 rounded-lg pr-1 transition-colors hover:bg-accent/40">
        {/* A CAIXA DO GRUPO É BOTÃO SEPARADO do que abre a lista, e não o mesmo. Marcar
            «Transporte» inteiro e espiar o que tem dentro são intenções diferentes; um
            controle só obrigaria a escolher qual delas o clique significa. */}
        {multiplo && (
          <button
            type="button"
            onClick={aoMarcarTudo}
            aria-pressed={tudoMarcado}
            aria-label={`Marcar todas de ${grupo.rotulo}`}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md"
          >
            <span
              className={cn(CAIXA, tudoMarcado ? CAIXA_CHEIA : CAIXA_VAZIA)}
              aria-hidden
            >
              {tudoMarcado && <Check size={11} />}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setAberto(!aberto)}
          aria-expanded={aberto}
          className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-2 text-left"
        >
          {icone && <span className="shrink-0 txt-corpo leading-none" aria-hidden>{icone}</span>}
          {/* cabeçalho de grupo é eyebrow, logo MICRO: veio de 11px, que a faixa mandaria
              para secundário, mas o papel aqui é CAIXA ALTA e não legenda */}
          <span className="min-w-0 flex-1 truncate txt-micro font-semibold uppercase tracking-wide text-muted-foreground">
            {grupo.rotulo}
          </span>
          <span className="nums shrink-0 txt-secundario text-muted-foreground/70">
            {multiplo ? `${marcadasNoGrupo ?? 0}/${grupo.categorias.length}` : grupo.categorias.length}
          </span>
          <ChevronDown
            size={14}
            className={cn(
              "shrink-0 text-muted-foreground transition-transform duration-200",
              aberto && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </div>
      {aberto && <div className="pl-1.5">{children}</div>}
    </div>
  );
}

export interface OpcaoExtraCategoria {
  valor: string;
  rotulo: string;
}

interface Props {
  id?: string;
  valor: string;
  categorias: readonly string[];
  onValueChange: (valor: string) => void;
  /** rótulo quando `valor` está vazio ou é só o extra */
  placeholder?: string;
  className?: string;
  /** aria-label do gatilho (filtros usam texto próprio) */
  rotuloAcessivel?: string;
  extra?: OpcaoExtraCategoria;
  /**
   * OS GRUPOS DE VERDADE, quando quem chama tem o estado à mão (11/08).
   *
   * Sem eles a lista cai em `categoriasAgrupadas`, que é HEURÍSTICA: sete grupos fixos e
   * um regex para adivinhar onde cada rótulo mora. Isso servia para 19 categorias de
   * fábrica, mas a taxonomia de 104 nasce COM hierarquia própria, e passá-la pela
   * heurística jogaria a maior parte em «Outros». Quem tem `categoriasAgrupadasDoEstado`
   * deve mandar daqui.
   */
  grupos?: readonly GrupoCategorias[];
}

function abrirComTeclado(e: KeyboardEvent<HTMLButtonElement>, setAberto: (v: boolean) => void) {
  if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    setAberto(true);
  }
}

export function SeletorCategoria({
  id,
  valor,
  categorias,
  onValueChange,
  placeholder = "Escolha a categoria",
  className,
  rotuloAcessivel = "Categoria",
  extra,
  grupos: gruposDados,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const campoBusca = useRef<HTMLInputElement>(null);

  // fechou: a próxima abertura começa limpa, e não no meio da caçada anterior
  useEffect(() => { if (!aberto) setBusca(""); }, [aberto]);

  const todos = useMemo(
    () => gruposDados ?? categoriasAgrupadas(categorias),
    [gruposDados, categorias],
  );

  const grupos = useGruposFiltrados(todos, busca);
  const achados = useMemo(() => grupos.flatMap(g => g.categorias), [grupos]);
  const texto = extra && valor === extra.valor ? extra.rotulo : valor || placeholder;

  const escolher = (v: string) => {
    onValueChange(v);
    setAberto(false);
  };

  /** Enter com busca ativa escolhe o primeiro achado: o caminho de quem sabe o nome. */
  const teclaNaBusca = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && achados.length > 0) {
      e.preventDefault();
      escolher(achados[0]);
    }
  };

  /**
   * ESCAPE COM BUSCA ATIVA LIMPA A BUSCA, e só o segundo fecha o painel: um passo atrás,
   * não dois. Precisa morar AQUI, no `onEscapeKeyDown` do Radix, e não no `onKeyDown` do
   * input: quem fecha é a camada de dismiss, que escuta no documento, e um
   * `preventDefault` no evento do campo nunca chega nela. O `preventDefault` deste
   * callback é o contrato do Radix para cancelar o fechamento.
   */
  const escapeNoPainel = (e: globalThis.KeyboardEvent) => {
    if (!busca) return;
    e.preventDefault();
    setBusca("");
    campoBusca.current?.focus();
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto} modal={false}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={aberto}
          aria-haspopup="listbox"
          aria-label={rotuloAcessivel}
          onKeyDown={e => abrirComTeclado(e, setAberto)}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3",
            "text-left ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
            !valor || (extra && valor === extra.valor && !categorias.includes(valor))
              ? "text-muted-foreground"
              : "text-foreground",
            className,
          )}
        >
          <span className="min-w-0 truncate">{texto}</span>
          <ChevronDown
            size={14}
            className={cn("shrink-0 opacity-50 transition-transform duration-200", aberto && "rotate-180")}
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={8}
        /* MAIOR DE PROPÓSITO: o painel não segue mais a largura do gatilho, que na gaveta
           é estreita. Ele pede 20rem e vai até 26rem, porque "Taxas sobre transferências
           e caixa eletrônico" truncado não ajuda ninguém a escolher. */
        className="w-[min(92vw,26rem)] min-w-[min(92vw,20rem)] p-2"
        onEscapeKeyDown={escapeNoPainel}
        onOpenAutoFocus={e => {
          // o foco vai para a BUSCA, não para o primeiro item: abrir e já digitar é o
          // gesto que ele pediu
          e.preventDefault();
          campoBusca.current?.focus();
        }}
      >
        <div className="relative mb-1.5">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            ref={campoBusca}
            value={busca}
            onChange={e => setBusca(e.target.value)}
            onKeyDown={teclaNaBusca}
            placeholder="Buscar categoria"
            aria-label="Buscar categoria"
            className={cn(
              "h-9 w-full rounded-lg border border-input bg-background pl-8 txt-corpo",
              "placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
              busca ? "pr-8" : "pr-2.5",
            )}
          />
          {busca && (
            <button
              type="button"
              onClick={() => { setBusca(""); campoBusca.current?.focus(); }}
              aria-label="Limpar a busca"
              className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </div>

        <div
          role="listbox"
          aria-label="Categorias"
          className="max-h-[min(420px,calc(var(--radix-popover-content-available-height,60vh)_-_64px))] overflow-y-auto overscroll-contain scrollbar-thin"
          /* a roda do mouse era engolida pela trava de rolagem do Dialog quando este
             seletor abre DENTRO de um (a janela de conferir fatura, a gaveta de
             lançamento): sem isto a lista não rolava. Ver SeletorDeMarca.tsx.
             E o teto da lista lê a altura que o Radix diz caber na viewport, com folga
             para a busca: gatilho perto de uma borda (o ajuste do wizard, 23/08) faz o
             painel encolher e rolar, em vez de nascer cortado fora da tela. */
          onWheel={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
        >
          {/* o extra ("Todas as categorias", "Sem categoria") só faz sentido sem busca:
              ele é o jeito de NÃO escolher, e quem digitou está escolhendo */}
          {extra && !busca && (
            <button
              type="button"
              role="option"
              aria-selected={valor === extra.valor}
              onClick={() => escolher(extra.valor)}
              className={cn(ITEM, valor === extra.valor && "bg-accent/90 font-medium text-accent-foreground")}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                {valor === extra.valor && <Check size={14} aria-hidden />}
              </span>
              <span className="min-w-0 truncate">{extra.rotulo}</span>
            </button>
          )}

          {grupos.map(g => (
            <GrupoDaLista
              key={g.id}
              grupo={g}
              buscando={busca.trim() !== ""}
              comSelecionada={g.categorias.includes(valor)}
            >
              {g.categorias.map(c => (
                <button
                  key={c}
                  type="button"
                  role="option"
                  aria-selected={valor === c}
                  onClick={() => escolher(c)}
                  className={cn(ITEM, valor === c && "bg-accent/90 font-medium text-accent-foreground")}
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {valor === c && <Check size={14} aria-hidden />}
                  </span>
                  <span className="min-w-0 truncate">{c}</span>
                </button>
              ))}
            </GrupoDaLista>
          ))}

          {grupos.length === 0 && (
            <p className="px-2.5 py-6 text-center txt-corpo text-muted-foreground">
              Nenhuma categoria com «{busca.trim()}».
              <br />
              Crie em Configurações, ou procure por outro pedaço do nome.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * O MESMO PAINEL, MAS ESCOLHENDO VÁRIAS (pedido dele, 11/08): "no filtro que temos fora,
 * preciso conseguir selecionar mais de uma categoria para filtrar, e siga o mesmo layout
 * de drop".
 *
 * POR QUE MÚLTIPLA SÓ AQUI, e não no formulário: um lançamento tem UMA categoria, e
 * checkbox lá prometeria uma coisa que o dado não aceita. Filtrar é a pergunta oposta,
 * "me mostra estas", e com 104 categorias ela deixou de ser luxo: comparar mercado com
 * delivery e restaurante exigia três passadas na tela.
 *
 * NENHUMA MARCADA É "TODAS", e não "nenhuma". É a leitura que o filtro já tinha antes de
 * virar múltiplo, e a única que não obriga o dono a marcar 104 caixas para voltar ao
 * estado normal da tela. Por isso «Todas as categorias» não é uma opção na lista: é o
 * botão de limpar, que aparece quando há o que limpar.
 */
export function SeletorCategoriasMultiplas({
  id,
  selecionadas,
  categorias,
  onChange,
  className,
  rotuloAcessivel = "Filtrar por categoria",
  grupos: gruposDados,
}: {
  id?: string;
  selecionadas: readonly string[];
  categorias: readonly string[];
  onChange: (v: string[]) => void;
  className?: string;
  rotuloAcessivel?: string;
  grupos?: readonly GrupoCategorias[];
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const campoBusca = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!aberto) setBusca(""); }, [aberto]);

  const todos = useMemo(
    () => gruposDados ?? categoriasAgrupadas(categorias),
    [gruposDados, categorias],
  );
  const grupos = useGruposFiltrados(todos, busca);
  const marcadas = useMemo(() => new Set(selecionadas), [selecionadas]);

  const alternar = (c: string) => {
    const nova = new Set(marcadas);
    if (nova.has(c)) nova.delete(c);
    else nova.add(c);
    onChange([...nova]);
  };

  /** Marca ou desmarca o grupo inteiro: com 12 subcategorias, uma a uma é castigo. */
  const alternarGrupo = (g: GrupoCategorias) => {
    const todasMarcadas = g.categorias.every(c => marcadas.has(c));
    const nova = new Set(marcadas);
    for (const c of g.categorias) {
      if (todasMarcadas) nova.delete(c);
      else nova.add(c);
    }
    onChange([...nova]);
  };

  const texto = marcadas.size === 0
    ? "Todas as categorias"
    : marcadas.size === 1
      ? [...marcadas][0]
      : `${marcadas.size} categorias`;

  const escapeNoPainel = (e: globalThis.KeyboardEvent) => {
    if (!busca) return;
    e.preventDefault();
    setBusca("");
    campoBusca.current?.focus();
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto} modal={false}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={aberto}
          aria-haspopup="listbox"
          aria-label={rotuloAcessivel}
          onKeyDown={e => abrirComTeclado(e, setAberto)}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3",
            "text-left ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
            marcadas.size === 0 ? "text-muted-foreground" : "text-foreground",
            className,
          )}
        >
          <span className="min-w-0 truncate">{texto}</span>
          <ChevronDown
            size={14}
            className={cn("shrink-0 opacity-50 transition-transform duration-200", aberto && "rotate-180")}
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={8}
        className="w-[min(92vw,26rem)] min-w-[min(92vw,20rem)] p-2"
        onEscapeKeyDown={escapeNoPainel}
        onOpenAutoFocus={e => { e.preventDefault(); campoBusca.current?.focus(); }}
      >
        <div className="relative mb-1.5">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            ref={campoBusca}
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar categoria"
            aria-label="Buscar categoria"
            className={cn(
              "h-9 w-full rounded-lg border border-input bg-background pl-8 txt-corpo",
              "placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring",
              busca ? "pr-8" : "pr-2.5",
            )}
          />
          {busca && (
            <button
              type="button"
              onClick={() => { setBusca(""); campoBusca.current?.focus(); }}
              aria-label="Limpar a busca"
              className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <X size={13} aria-hidden />
            </button>
          )}
        </div>

        {marcadas.size > 0 && (
          <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg bg-secondary/40 px-2.5 py-1.5">
            <span className="nums txt-corpo text-muted-foreground">
              {marcadas.size === 1 ? "1 marcada" : `${marcadas.size} marcadas`}
            </span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="rounded-full px-2 py-0.5 txt-secundario font-medium text-primary hover:bg-primary/10"
            >
              Limpar
            </button>
          </div>
        )}

        <div
          role="listbox"
          aria-label="Categorias"
          aria-multiselectable
          className="max-h-[min(420px,calc(var(--radix-popover-content-available-height,60vh)_-_64px))] overflow-y-auto overscroll-contain scrollbar-thin"
          /* a roda do mouse era engolida pela trava de rolagem do Dialog quando este
             seletor abre DENTRO de um (a janela de conferir fatura, a gaveta de
             lançamento): sem isto a lista não rolava. Ver SeletorDeMarca.tsx.
             E o teto da lista lê a altura que o Radix diz caber na viewport, com folga
             para a busca: gatilho perto de uma borda (o ajuste do wizard, 23/08) faz o
             painel encolher e rolar, em vez de nascer cortado fora da tela. */
          onWheel={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
        >
          {grupos.map(g => (
            <GrupoDaLista
              key={g.id}
              grupo={g}
              buscando={busca.trim() !== ""}
              comSelecionada={g.categorias.some(c => marcadas.has(c))}
              aoMarcarTudo={() => alternarGrupo(g)}
              tudoMarcado={g.categorias.every(c => marcadas.has(c))}
              marcadasNoGrupo={g.categorias.filter(c => marcadas.has(c)).length}
            >
              {g.categorias.map(c => (
                <button
                  key={c}
                  type="button"
                  role="option"
                  aria-selected={marcadas.has(c)}
                  onClick={() => alternar(c)}
                  className={cn(ITEM, marcadas.has(c) && "font-medium text-accent-foreground")}
                >
                  <span
                    className={cn(CAIXA, marcadas.has(c) ? CAIXA_CHEIA : CAIXA_VAZIA)}
                    aria-hidden
                  >
                    {marcadas.has(c) && <Check size={11} />}
                  </span>
                  <span className="min-w-0 truncate">{c}</span>
                </button>
              ))}
            </GrupoDaLista>
          ))}

          {grupos.length === 0 && (
            <p className="px-2.5 py-6 text-center txt-corpo text-muted-foreground">
              Nenhuma categoria com «{busca.trim()}».
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
