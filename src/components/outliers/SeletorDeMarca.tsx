// ESCOLHER A MARCA, EM VEZ DE TORCER PARA O NOME CASAR (pedido dele, 12/08): "preciso
// abrir um dropdown aqui com todos os bancos que temos logos no sistema, já para deixar
// padrão isso, tanto em conta quanto em cartão".
//
// O QUE ELE ESTAVA CONSERTANDO: a marca era adivinhada por regex sobre o nome. Quem
// batiza o cartão com o nome do banco acerta por sorte de nomenclatura; quem batiza de
// "Roxinho" cai no monograma, sem logo e sem cor, e a tela não conta que existem dez logos
// prontas esperando. Uma lista visível transforma uma coincidência em escolha.
//
// NO CARTÃO ISSO APOSENTA O SELETOR DE COR. Eram duas perguntas para a mesma resposta
// ("qual banco?" e "qual cor?"), e nada impedia escolher Nubank e pintar de laranja: o
// cadastro permitia mentir sobre a própria marca. Agora a cor SAI da marca, e o nome do
// cartão volta a ser só o apelido que o dono quiser.
//
// «SEM MARCA» É UMA OPÇÃO DE VERDADE, primeira da lista: cartão de loja e banco pequeno
// não estão aqui, e obrigar a escolher um logo errado é pior que não ter logo.

import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  corDaMarca, MARCAS_COM_LOGO, SeloComDisco,
} from "@/components/outliers/logosBancos";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CAIXA, CAIXA_CHEIA, CAIXA_VAZIA } from "@/components/outliers/caixaDeMarcar";
import { casaComTermos, termosDaBusca } from "@/lib/busca";
import { cn } from "@/lib/utils";

const SEM_MARCA = "Sem marca";

const ITEM = "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left txt-corpo "
  + "transition-colors hover:bg-accent";

export function SeletorDeMarca({ valor, aoEscolher, rotuloAcessivel, className }: {
  /** o nome da marca escolhida, ou undefined para «sem marca» */
  valor?: string;
  aoEscolher: (marca: string | undefined) => void;
  rotuloAcessivel: string;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const campoBusca = useRef<HTMLInputElement>(null);
  const escolher = (marca?: string) => { aoEscolher(marca); setAberto(false); };

  // fechou: a próxima abertura começa limpa, e não no meio da caçada anterior
  useEffect(() => { if (!aberto) setBusca(""); }, [aberto]);

  const termos = useMemo(() => termosDaBusca(busca), [busca]);
  const buscando = termos.length > 0;
  const achadas = useMemo(
    () => (buscando ? MARCAS_COM_LOGO.filter(m => casaComTermos(m.nome, termos)) : MARCAS_COM_LOGO),
    [buscando, termos],
  );

  /** Enter com busca ativa escolhe o primeiro achado: o caminho de quem sabe o nome. */
  const teclaNaBusca = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && achadas.length > 0) {
      e.preventDefault();
      escolher(achadas[0].nome);
    }
  };

  /**
   * ESCAPE COM BUSCA ATIVA LIMPA A BUSCA, e só o segundo fecha o painel: um passo atrás,
   * não dois. Mora no `onEscapeKeyDown` do Radix, e não no campo, porque quem fecha é a
   * camada de dismiss, que escuta no documento. É a mesma mecânica do seletor de categoria.
   */
  const escapeNoPainel = (e: globalThis.KeyboardEvent) => {
    if (!busca) return;
    e.preventDefault();
    setBusca("");
    campoBusca.current?.focus();
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={rotuloAcessivel}
          className={cn(
            "flex h-10 w-full items-center gap-2 rounded-md border border-input bg-background",
            "px-3 txt-corpo transition-colors hover:bg-accent/40", className,
          )}
        >
          {valor
            ? <SeloComDisco nome={valor} tamanho={20} cor={corDaMarca(valor)} />
            : <span className={cn(CAIXA, CAIXA_VAZIA, "h-5 w-5")} aria-hidden />}
          <span className="min-w-0 flex-1 truncate text-left">{valor ?? SEM_MARCA}</span>
          <ChevronDown size={15} className="shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-1"
        onEscapeKeyDown={escapeNoPainel}
        onOpenAutoFocus={e => {
          // o foco vai para a BUSCA, não para o primeiro item: abrir e já digitar o nome
          // do banco é o gesto que ele pediu
          e.preventDefault();
          campoBusca.current?.focus();
        }}
      >
        <div className="relative mb-1">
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
            placeholder="Buscar banco"
            aria-label="Buscar banco"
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
        {/*
          A RODA DO MOUSE NÃO CHEGAVA AQUI (relato dele, 12/08). Este seletor vive DENTRO
          de um Dialog, e o Dialog do Radix tranca a rolagem do corpo enquanto está aberto.
          A trava é feita ouvindo o evento lá em cima, então a roda era engolida antes de
          alcançar esta lista: o dedo girava e nada acontecia, com dez marcas e só seis
          cabendo na altura.

          `stopPropagation` no wheel devolve o evento para quem deveria recebê-lo, e o
          `overscroll-contain` impede o efeito contrário, o de a rolagem vazar para a tela
          de baixo quando a lista chega ao fim. `onTouchMove` pelo mesmo motivo, porque no
          celular a trava do Dialog é feita no toque.
        */}
        <div
          role="listbox"
          aria-label={rotuloAcessivel}
          className="max-h-[300px] overflow-y-auto overscroll-contain"
          onWheel={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
        >
          {/* «SEM MARCA» SÓ SEM BUSCA: ela é o jeito de NÃO escolher marca nenhuma, e quem
              digitou o nome de um banco está escolhendo. É a mesma regra do «Todas as
              categorias» no seletor de categoria. */}
          {!buscando && (
            <button
              type="button" role="option" aria-selected={valor === undefined}
              data-marca="" data-rotulo={SEM_MARCA}
              onClick={() => escolher(undefined)}
              className={cn(ITEM, valor === undefined && "bg-accent/60 font-medium")}
            >
              <span className={cn(CAIXA, valor === undefined ? CAIXA_CHEIA : CAIXA_VAZIA)} aria-hidden>
                {valor === undefined && <Check size={11} />}
              </span>
              <span className="min-w-0 flex-1 truncate">{SEM_MARCA}</span>
            </button>
          )}

          {achadas.map(m => (
            <button
              key={m.nome} type="button" role="option" aria-selected={valor === m.nome}
              /* o contrato de diagnóstico da opção (AGENTS.md §5), igual ao do filtro de
                 onde: quem lê a tela lê por atributo, nunca por textContent */
              data-marca={m.nome} data-rotulo={m.nome}
              onClick={() => escolher(m.nome)}
              className={cn(ITEM, valor === m.nome && "bg-accent/60 font-medium")}
            >
              <SeloComDisco nome={m.nome} tamanho={20} cor={m.cor} />
              <span className="min-w-0 flex-1 truncate">{m.nome}</span>
              {valor === m.nome && <Check size={13} className="shrink-0" aria-hidden />}
            </button>
          ))}

          {/* lista vazia CALADA é a tela mentindo: sem esta linha, procurar um banco que
              não está aqui responde com um painel em branco, que se lê como defeito */}
          {buscando && achadas.length === 0 && (
            <p className="px-2.5 py-6 text-center txt-corpo text-muted-foreground">
              Nenhum banco com «{busca.trim()}».
              <br />
              Escolha «Sem marca» e dê ao cartão o nome que quiser.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
