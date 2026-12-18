/**
 * O FILTRO DE ONDE BATEU PASSA A ACEITAR VÁRIOS (pedido dele, 12/08): "tenho um filtro de
 * contas e cartões que permite filtrar apenas um ou outro, preciso conseguir filtrar mais
 * de um".
 *
 * A PERGUNTA QUE ELE NÃO CONSEGUIA FAZER era "quanto saiu nos DOIS cartões da mesma pessoa
 * neste mês". Com um lugar por vez, a resposta exigia duas passadas na tela e uma soma de
 * cabeça, que é exatamente o tipo de conta que o app existe para não deixar ninguém
 * fazer. O rodapé soma o recorte, então com dois cartões marcados o total já é a resposta.
 *
 * E ELE TRAZ AS CONTAS UMA A UMA (mesmo dia, defeito que ele viu logo depois): "não está
 * trazendo todos os bancos/cartões cadastrados". Não estava mesmo. A lista era
 * `[CONTA_CORRENTE, ...cartões]`, e todas as contas correntes dele colapsavam na palavra
 * «Conta Corrente», porque é isso, literalmente, que mora no campo `onde` de toda linha
 * que não é de cartão (a razão está no `ondeBateu.ts`, e é do MOTOR: oito lugares de
 * `lib/*.ts` decidem por `onde === CONTA_CORRENTE`). Qual conta foi mora em `conta`, um
 * campo à parte. O formulário já mostrava as contas separadas; o filtro não. Quem monta a
 * lista das duas telas agora é o mesmo `opcoesDeOnde`.
 *
 * NENHUM MARCADO É "TODOS", e não "nenhum": é a mesma leitura do filtro de categoria e a
 * que o sentinela `__todos__` já tinha aqui. A diferença para o de categoria é que
 * «Conta e todos os cartões» CONTINUA sendo uma opção da lista, em vez de virar só um
 * botão de limpar: são poucos lugares, a frase é o nome que o estado normal desta tela
 * sempre teve, e os roteiros de QA a escolhem pelo texto para devolver a lista cheia.
 *
 * SEM BUSCA, ao contrário do de categoria: lá são 104 nomes e rolar virou caçada; aqui
 * são as contas e os cartões cadastrados, uma lista que cabe na tela inteira.
 */
import { useMemo, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Layers } from "lucide-react";
import { CAIXA, CAIXA_CHEIA, CAIXA_VAZIA } from "@/components/outliers/caixaDeMarcar";
import { SeloComDisco, SeloDaConta } from "@/components/outliers/logosBancos";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** O rótulo do estado normal: sem nada marcado, a tela mostra tudo. */
const TODOS_OS_LUGARES = "Conta e todos os cartões";

/**
 * A marcação de item, irmã da do SeletorCategoria. O respiro é maior aqui porque a linha
 * carrega um selo de 22px: com o `py` do outro painel os discos ficariam encostados.
 */
const ITEM = "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left txt-corpo "
  + "transition-colors hover:bg-accent";

/* A caixa vazia precisa aparecer no tema escuro, e a dose vem de `caixaDeMarcar.ts`:
   `border-input` era 1,14:1 sobre o painel, ou seja nada. Quem mede é o
   `SeletorCategoria.contraste.test.ts`. */

/**
 * O que o painel precisa saber de um lugar, e nada além disso. Ele não conhece
 * `CONTA_CORRENTE`, id de conta nem herança de fatura: quem traduz `chave` em predicado é
 * a página, que é quem tem o estado. Aqui só entra o que vira pixel.
 */
export interface OpcaoDeFiltroOnde {
  /** identidade estável, e é ela que sai no `onChange` */
  chave: string;
  rotulo: string;
  grupo: "conta" | "cartao";
  /**
   * A tinta da MARCA: a cor do cartão, ou a da conta. Ela veste o selo, e só ele.
   * Sem cor, o selo cai no tom neutro de conta da casa.
   */
  cor?: string;
  /** só para conta: o banco onde ela vive, que decide o logo do selo */
  instituicao?: string;
  /** a segunda linha, para a opção que precisa se explicar */
  dica?: string;
}

/** O tom neutro das contas, o mesmo que o seletor do formulário usa. */
const TINTA_DE_CONTA = "var(--bank-conta)";

function abrirComTeclado(e: KeyboardEvent<HTMLButtonElement>, setAberto: (v: boolean) => void) {
  if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    setAberto(true);
  }
}

/** O cabeçalho de «Contas» e «Cartões», que só existe quando há os dois grupos. */
function RotuloGrupo({ texto }: { texto: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 px-2.5 pb-1 pt-2" aria-hidden>
      {/* mesmo caso do SeletorCategoria: eyebrow de grupo é MICRO, não secundário */}
      <span className="shrink-0 txt-micro font-semibold uppercase tracking-wide text-muted-foreground">
        {texto}
      </span>
      <span className="h-px min-w-0 flex-1" style={{ background: "hsl(var(--foreground) / 0.09)" }} />
    </div>
  );
}

export function SeletorOndesMultiplos({
  id,
  selecionadas,
  opcoes,
  onChange,
  className,
  rotuloAcessivel = "Filtrar por onde bate",
  textoDeTodos = TODOS_OS_LUGARES,
}: {
  id?: string;
  /** as chaves marcadas; vazio é "todos" */
  selecionadas: readonly string[];
  /** contas primeiro, cartões depois, na ordem em que o dono os cadastrou */
  opcoes: readonly OpcaoDeFiltroOnde[];
  onChange: (v: string[]) => void;
  className?: string;
  rotuloAcessivel?: string;
  /** o que o botão diz sem nada marcado; no celular a frase inteira não cabe */
  textoDeTodos?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const marcadas = useMemo(() => new Set(selecionadas), [selecionadas]);

  const contas = opcoes.filter(o => o.grupo === "conta");
  const cartoes = opcoes.filter(o => o.grupo === "cartao");
  /* uma conta só não é um "grupo": o cabeçalho só ganha sentido quando há o que separar */
  const separando = contas.length > 1 && cartoes.length > 0;

  /**
   * A saída sai SEMPRE na ordem da lista, nunca na ordem do clique: é ela que o rótulo do
   * painel de conferência lê, e "Inter, Nubank" virar "Nubank, Inter" só porque ele clicou
   * ao contrário seria a tela mudando sem nada ter mudado.
   */
  const alternar = (chave: string) => {
    const nova = new Set(marcadas);
    if (nova.has(chave)) nova.delete(chave);
    else nova.add(chave);
    onChange(opcoes.filter(o => nova.has(o.chave)).map(o => o.chave));
  };

  const texto = marcadas.size === 0
    ? textoDeTodos
    : marcadas.size === 1
      ? opcoes.find(o => marcadas.has(o.chave))?.rotulo ?? textoDeTodos
      : `${marcadas.size} selecionados`;

  /**
   * A COR É DO SELO, O TEXTO É DO TEXTO (pedido dele, 12/08): "o ícone preciso que tenha
   * as cores dos seus respectivos bancos, os textos nesse filtro podem ser cor default".
   *
   * Ele tem razão e o motivo é de leitura, não de gosto: o nome do cartão pintado de roxo
   * ou de laranja compete com a lista inteira e ainda cai em contraste, porque cor de
   * marca é escolhida para caber num cartão de plástico, não para ser texto de 13px sobre
   * o cinza do painel. O selo é o lugar certo da tinta: ele é redondo, é grande e é o que
   * o olho procura primeiro quando a pergunta é "qual banco".
   */
  const linha = (o: OpcaoDeFiltroOnde) => {
    const cor = o.cor ?? TINTA_DE_CONTA;
    return (
      <button
        key={o.chave}
        type="button"
        role="option"
        aria-selected={marcadas.has(o.chave)}
        /**
         * O CONTRATO DE DIAGNÓSTICO DESTA OPÇÃO (AGENTS.md §5), e ele existe por um
         * defeito de verdade: enquanto o filtro era um Select do Radix, a opção era só
         * texto, e os roteiros de `qa/` a achavam com `textContent.trim()` igual ao nome
         * do cartão. Quando ela ganhou selo e uma segunda linha de dica, o `textContent`
         * deixou de ser o rótulo: passou a somar a dica e, em marca sem vetor, as letras
         * do monograma que o `LogoBanco` desenha como TEXTO. O roteiro não quebra com
         * erro nesse caso, ele simplesmente não acha a opção e segue medindo outra coisa.
         *
         * `data-onde` carrega a CHAVE, que é o vocabulário estável (nome do cartão, ou
         * `conta:<id>`), e `data-rotulo` carrega o que o olho lê. Redesenhar esta linha
         * de novo não pode levar os dois junto.
         */
        data-onde={o.chave}
        data-rotulo={o.rotulo}
        onClick={() => alternar(o.chave)}
        className={cn(ITEM, marcadas.has(o.chave) && "bg-accent/60 font-medium")}
      >
        <span className={cn(CAIXA, marcadas.has(o.chave) ? CAIXA_CHEIA : CAIXA_VAZIA)} aria-hidden>
          {marcadas.has(o.chave) && <Check size={11} />}
        </span>
        {o.grupo === "cartao"
          /* DISCO CHEIO, e não os 22% de tinta de antes (relato dele, 12/08: "a logo de
             algum cartão não está seguindo essa lógica de contraste"). Estava certo, e a
             medição achou seis marcas reprovando: ver o comentário do `SeloComDisco`. */
          ? <SeloComDisco nome={o.rotulo} tamanho={22} cor={cor} />
          : (
            <SeloDaConta
              conta={{ nome: o.rotulo, tipo: "corrente", instituicao: o.instituicao }}
              tamanho={22}
              cor={cor}
            />
          )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-foreground">{o.rotulo}</span>
          {o.dica && (
            <span className="block truncate txt-secundario font-normal text-muted-foreground">
              {o.dica}
            </span>
          )}
        </span>
      </button>
    );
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
        className="w-[min(92vw,20rem)] p-2"
        onOpenAutoFocus={e => e.preventDefault()}
      >
        {/* o mesmo balcão do filtro de categoria: quantos estão marcados e o caminho de
            volta, que aqui também existe como primeira opção da lista */}
        {marcadas.size > 0 && (
          <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg bg-secondary/40 px-2.5 py-1.5">
            <span className="nums txt-corpo text-muted-foreground">
              {marcadas.size === 1 ? "1 marcado" : `${marcadas.size} marcados`}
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
          aria-label="Contas e cartões"
          aria-multiselectable
          className="max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain scrollbar-thin"
          /* a roda do mouse era engolida pela trava de rolagem do Dialog quando este
             seletor abre DENTRO de um (a janela de conferir fatura, a gaveta de
             lançamento): sem isto a lista não rolava. Ver SeletorDeMarca.tsx. */
          onWheel={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
        >
          {/* o jeito de NÃO filtrar, e por isso ele não tem caixa: marcar «todos» não é
              marcar as contas e os oito cartões, é apagar o recorte */}
          <button
            type="button"
            role="option"
            aria-selected={marcadas.size === 0}
            onClick={() => onChange([])}
            className={cn(ITEM, marcadas.size === 0 && "bg-accent/60 font-medium")}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {marcadas.size === 0 && <Check size={14} aria-hidden />}
            </span>
            <span
              className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full"
              style={{
                background: `color-mix(in srgb, ${TINTA_DE_CONTA} 16%, transparent)`,
                color: TINTA_DE_CONTA,
              }}
              aria-hidden
            >
              <Layers size={12} />
            </span>
            <span className="min-w-0 flex-1 truncate text-foreground">{TODOS_OS_LUGARES}</span>
          </button>

          {separando && <RotuloGrupo texto="Contas" />}
          {contas.map(linha)}
          {separando && <RotuloGrupo texto="Cartões" />}
          {cartoes.map(linha)}
        </div>
      </PopoverContent>
    </Popover>
  );
}
