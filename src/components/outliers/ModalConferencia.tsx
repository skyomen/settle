// O MODAL DA CONFERÊNCIA DE FATURA (pedido dele, 11/08): "gostaria de abrir um modal
// central mais largo, onde nele tivesse algumas KPIs e a TABELA de lançamentos para ir
// conferindo, e seguir tudo o que eu pedi anteriormente".
//
// POR QUE UM MODAL, se a tabela de Lançamentos já dava para marcar: porque a tarefa é
// COMPARAR COM O EXTRATO DO BANCO, e a tela de Lançamentos é a tela de trabalhar o
// plano. Ali as marcas dividiam espaço com filtro, paginação, ordenação, revisão em
// massa e o rodapé de totais, e os três números que importam na conferência (conferido,
// falta, quantas) moravam em cantos diferentes. Aqui eles são o cabeçalho, e a lista é
// só a lista.
//
// A CONTA NÃO MUDA DE DONO. Nada é somado aqui: `resumoDaConferencia` continua sendo a
// única fonte dos números, e é a mesma instância que a página monta. Um modal que
// recalculasse por conta própria seria a segunda verdade que a spec §4.5 proíbe, e a
// invariante `conferido + falta = saídas do mês` deixaria de valer no dia em que as duas
// contas divergissem por um centavo.
//
// ---------------------------------------------------------------------------------
// A REFORMA DE 12/08, com o print dele na mesa. Ele pediu: "a tabela dele está quebrada,
// preciso que arrume esse modal para ficar estruturado e correto, preciso de filtro lá
// dentro também de contas/cartões". Cinco coisas mudaram, e cada uma tinha um defeito
// visível atrás:
//
//  1. A TABELA VAZAVA PARA FORA DO MODAL. `DialogoDaCasa` é um `grid`, e linha de grid
//     nasce com altura automática: o `max-h` da janela não segurava a segunda linha, e as
//     últimas linhas seguiam desenhadas para fora da borda arredondada. A trava é o
//     `grid-rows-[auto_minmax(0,1fr)]` mais o `overflow-hidden`, aqui e não na pele: ela
//     veste 23 diálogos, e um deles é o alerta de apagar linha.
//
//  2. O TÍTULO APARECIA DUAS VEZES, uma no wordmark da faixa e outra logo abaixo. Quem
//     ficou foi o wordmark, que é a identidade da casa; o `DialogTitle` continua no DOM
//     para o leitor de tela, mas invisível. A linha visível passou a dizer o RECORTE, que
//     é a informação que muda.
//
//  3. NÃO DAVA PARA SABER DE QUE CARTÃO ERA CADA LINHA. Com «Conta e todos os cartões» são
//     86 itens misturados, e conferir fatura é uma tarefa POR cartão. Entrou a coluna Onde
//     e, mais importante, o filtro aqui dentro: é o mesmo estado da página, então mexer
//     aqui muda o recorte lá e os números nunca divergem.
//
//  4. A LISTA TRAZIA ENTRADA. O salário do mês aparecia para ser conferido contra uma
//     fatura, e o KPI ao lado dizia um total a bater MENOR, porque só somava saída: o
//     contador contava as entradas, o dinheiro não. Quem filtra é a página, e
//     agora manda para cá só o que é saída (decisão dele, 12/08).
//
//     EMENDA DE 13/08: entrada de CARTÃO voltou, e só ela. O corte por tipo era grosso
//     demais e escondia o estorno, que é da fatura: compra de 500 com devolução de 200
//     listava só os 500 e cobrava 500 de um banco que ia cobrar 300. O que ficou de fora
//     é o que sempre foi o problema, a entrada de CONTA CORRENTE. Agora o dinheiro da
//     janela sai líquido, e o progresso fecha em 100% numa fatura com devolução.
//
//  5. A ORDEM NÃO ERA A DO EXTRATO. A lista herdava a ordenação da tabela de trás, que ele
//     escolhe por outro motivo (valor, categoria). Aqui ela é sempre por DIA, do 1 ao 31,
//     porque é assim que o banco imprime e a comparação é linha a linha.
//
// FECHAR É SAIR, desde 12/08, e isto REVERTE a decisão de 11/08 que dizia o contrário.
// Ele foi direto: "quando fecho o modal no X, na tabela da página ainda fica «sair da
// conferência», «mostrar conferidas», isso não deve existir, pois toda essa parte de
// conferência deve estar dentro do modal". A conferência deixou de ter presença na tela de
// trás, e com isso o X, o Esc e o botão de sair fazem a MESMA coisa: uma tarefa que só
// existe dentro de uma janela não pode deixar controle solto na tela de baixo.
//
// AS MARCAS NÃO MORREM NO FECHAMENTO. Sair de cena não é jogar fora: o quadro segue no
// `sessionStorage`, por escopo e por mês, e reabrir traz tudo de volta. Fechar sem querer
// no meio de uma caçada de 86 linhas não pode custar a caçada.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Eraser, Eye, EyeOff, LogOut, Plus, Search, X } from "lucide-react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { ChipOnde } from "@/components/outliers/ChipOnde";
import {
  SeletorOndesMultiplos, type OpcaoDeFiltroOnde,
} from "@/components/outliers/SeletorOndes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtBRLcent } from "@/lib/outliers";
import { CAIXA_VAZIA } from "@/components/outliers/caixaDeMarcar";
import InputMoeda from "@/components/outliers/InputMoeda";
import { ThOrdenavel } from "@/components/outliers/ThOrdenavel";
import { LancamentoRapido } from "@/components/outliers/LancamentoRapido";
import {
  casaComABusca, compararConferencia, DIRECAO_INICIAL_CONFERENCIA,
  ORDEM_PADRAO_CONFERENCIA, type ColunaConferencia, type OrdemConferencia,
  type ResumoConferencia,
} from "@/lib/conferencia";
import { proximaOrdem } from "@/lib/ordenacao";
import type { Conferencia } from "@/components/outliers/Conferencia";
import { dataCurtaComAno, type DataPostagem } from "@/lib/ciclo";
import { LegendaNatureza } from "@/components/outliers/LegendaNatureza";
import { FRISO_NATUREZA, TINTA_NATUREZA } from "@/lib/naturezaUI";
import type { NaturezaLinha } from "@/types/outliers";
import { cn } from "@/lib/utils";

/**
 * O mínimo que o modal precisa de uma linha: ele não conhece plano nem avulsa.
 *
 * OS TRÊS CAMPOS DE 14/08 CHEGAM PRONTOS, e é decisão, não preguiça. Natureza, parcela e
 * data saem de `naturezaDaLinha`, `parcelaNoMes` e `dataDaCompraNaLinha`, que precisam do
 * `EstadoOutliers` inteiro (o ciclo do cartão, o horizonte, o mês zero). Calcular aqui
 * obrigaria esta janela a conhecer o estado para desenhar três colunas, e seria a segunda
 * verdade que o cabeçalho deste arquivo já recusou para os números do resumo: no dia em
 * que as duas contas divergissem, a tabela-mãe e a janela diriam parcelas diferentes da
 * MESMA linha, com o extrato do banco na mesa.
 */
export interface LinhaDaConferencia {
  id: string;
  tipo: string;
  descricao?: string;
  categoria: string;
  /** o cartão ou a conta, para a coluna que diz de onde é cada item */
  onde?: string;
  dia?: number;
  valores: Record<number, number>;
  /** recorrente, parcelado ou pontual: a mesma leitura da tabela de trás */
  natureza?: NaturezaLinha;
  /** em qual parcela a linha está neste mês; ausente quando ela não é parcelada */
  parcela?: { atual: number; total: number };
  /** a ocorrência do mês, já resolvida por quem tem o estado (compra, ciclo ou herança) */
  data?: DataPostagem;
}

/** Um número do cabeçalho. Rótulo em cima, valor grande embaixo, nada de ícone. */
function Kpi({ rotulo, valor, cor, sub }: {
  rotulo: string;
  valor: string;
  cor?: string;
  sub?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl px-3 py-2.5 hairline" style={{ background: "hsl(var(--secondary) / .28)" }}>
      <p className="truncate txt-micro font-medium uppercase tracking-wide text-muted-foreground">
        {rotulo}
      </p>
      <p className={cn("nums mt-0.5 truncate font-display text-[19px] font-semibold leading-tight", cor)}>
        {valor}
      </p>
      {sub && <p className="nums mt-0.5 truncate txt-secundario text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function ModalConferencia({
  aberto, aoFechar, conf, linhas, resumo, mi, rotuloDoRecorte, rotuloDoMes,
  opcoesDeFiltro, ondesSelecionadas, aoFiltrarOndes, corDoOnde, aoEditarValor,
}: {
  aberto: boolean;
  /** fechar é SAIR: quem chama desliga o modo junto, e as marcas ficam guardadas */
  aoFechar: () => void;
  conf: Conferencia;
  /** o conjunto COMPLETO do filtro, só saídas: esconder é recorte de render, não de dado */
  linhas: readonly LinhaDaConferencia[];
  resumo: ResumoConferencia;
  mi: number;
  /** os nomes dos cartões escolhidos ou "Conta e todos os cartões", montado por quem filtra */
  rotuloDoRecorte: string;
  /** "setembro de 2026", montado por quem tem o estado */
  rotuloDoMes: string;
  opcoesDeFiltro: readonly OpcaoDeFiltroOnde[];
  ondesSelecionadas: readonly string[];
  aoFiltrarOndes: (v: string[]) => void;
  corDoOnde?: ReadonlyMap<string, string>;
  /**
   * Grava a correção do valor. Quem passa é a página, porque só ela sabe a diferença entre
   * corrigir uma linha de PLANO (o valor mora no mês da coluna) e uma avulsa (o valor é do
   * próprio registro). Ausente, a coluna de valor volta a ser só texto.
   */
  aoEditarValor?: (id: string, valor: number) => void;
}) {
  /**
   * ESCONDER É RECORTE DE RENDERIZAÇÃO, como na página (spec 02/08, §4.4). As KPIs leem
   * `resumo`, que vem do conjunto inteiro; só a lista abaixo encolhe. Sem essa separação
   * o "falta" cairia junto com as linhas somem, e o par de números que justifica a peça
   * viraria "0 de 0, falta R$ 0,00" com a fatura ainda pela metade.
   *
   * A ORDEM NASCE POR DIA, e não a da tabela de trás: aqui se lê ao lado do extrato do
   * banco, que imprime do dia 1 ao 31. Linha sem dia vai para o fim, como na tabela-mãe.
   *
   * DESDE 13/08 O CABEÇALHO ORDENA (item «4» dele), e isso NÃO revoga o parágrafo acima:
   * o nascimento continua sendo dia crescente, e o clique é a saída para quando a caçada
   * deixa de ser linha a linha e vira "onde está aquele valor alto". A ordem é da JANELA,
   * como a busca: ela morre ao fechar, porque ordem escolhida no meio de uma caçada é
   * caminho, não achado — e a tabela de trás tem a ordem dele, persistida, que não pode
   * ser mexida daqui.
   */
  /**
   * A BUSCA É DA JANELA, não da tela de trás (pedido dele, 12/08). Ela não pode ser o
   * `busca` da página por um motivo de número: `linhas` já chega filtrado por lá, e é
   * dele que sai o `resumo`. Compartilhar o estado faria digitar aqui encolher o «falta
   * conferir», e o par que justifica a peça viraria «0 de 0» com a fatura pela metade.
   * Local, ela é recorte de renderização, igual ao «esconder conferidas».
   *
   * O CASAMENTO É `casaComABusca`, a MESMA função da tela de Lançamentos: descrição,
   * categoria e valor. Reescrever o predicado aqui daria duas respostas diferentes para
   * "buscar 63" na primeira vez que uma das duas telas ganhasse um campo.
   */
  const [busca, setBusca] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);
  const [ordem, setOrdem] = useState<OrdemConferencia>(ORDEM_PADRAO_CONFERENCIA);
  /** a coluna de lançar está aberta? `seq` dá folha limpa a cada abertura */
  const [lancando, setLancando] = useState(false);
  const [seqLancamento, setSeqLancamento] = useState(0);
  /** qual linha está com o valor aberto para correção, e o que ele digitou até agora */
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<number | null>(null);

  /**
   * Grava só o que MUDOU. Abrir o campo, olhar e sair é o gesto mais comum de todos, e ele
   * não pode custar uma escrita no plano: `setValor` troca a referência do estado e esfria
   * os caches por WeakMap do motor, além de reescrever o arquivo do dono por nada.
   */
  const confirmarValor = useCallback((l: LinhaDaConferencia) => {
    const atual = l.valores[mi] ?? 0;
    if (rascunho !== null && rascunho !== atual) aoEditarValor?.(l.id, rascunho);
    setEditandoId(null);
  }, [aoEditarValor, mi, rascunho]);

  /* Reabrir começa limpo: busca velha grudada faria a lista nascer curta e parecer que
     sumiram linhas, e ordem velha grudada faria a lista nascer fora da ordem do extrato,
     que é a razão de a janela existir. A MARCA sobrevive às duas, porque marca é achado
     e busca e ordem são caminho. */
  useEffect(() => {
    if (!aberto) {
      setBusca("");
      setOrdem(ORDEM_PADRAO_CONFERENCIA);
      setLancando(false);
    }
  }, [aberto]);

  const ordenarPor = useCallback((coluna: ColunaConferencia) => {
    setOrdem(o => proximaOrdem(o, coluna, DIRECAO_INICIAL_CONFERENCIA));
  }, []);

  const naLista = useMemo(() => {
    const doTermo = linhas.filter(l => casaComABusca(l, busca, mi));
    const visiveis = conf.escondendo ? doTermo.filter(l => !conf.marcadas.has(l.id)) : doTermo;
    return [...visiveis].sort(compararConferencia(ordem, mi));
  }, [linhas, busca, mi, ordem, conf.escondendo, conf.marcadas]);

  const buscando = busca.trim() !== "";

  const fracao = resumo.total > 0 ? resumo.conferidas / resumo.total : 0;
  const acabou = resumo.total > 0 && resumo.conferidas === resumo.total;

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) aoFechar(); }}>
      <DialogoDaCasa
        tamanho="panoramico"
        marca="conferir fatura"
        /* a trava de altura: sem as linhas explícitas, a segunda cresce com a tabela e a
           lista vaza por baixo da borda arredondada (era o defeito do print de 12/08) */
        className="max-h-[min(88vh,900px)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
        /* `overflow-hidden` de propósito: esta janela tem rolagem PRÓPRIA na lista, com
           thead grudado no topo. Sem isto ela herdaria a rolagem nova do miolo (12/08) e
           ficariam duas barras aninhadas, com o cabeçalho da tabela deslizando junto. */
        classeDoMiolo="flex min-h-0 flex-col gap-3 overflow-hidden"
      >
        <DialogHeader className="space-y-1 text-left">
          {/* o wordmark da faixa já diz «conferir fatura» em cima: repetir a frase aqui era
              o título duplicado do print. Ele fica para quem lê por leitor de tela. */}
          <DialogTitle className="sr-only">Conferir fatura</DialogTitle>
          <DialogDescription className="txt-corpo">
            <b className="font-medium text-foreground">{rotuloDoRecorte}</b> · {rotuloDoMes}.
            {" "}Marque cada item conforme achar no extrato do banco.
          </DialogDescription>
          {/* A LEGENDA ENTRA NO CABEÇALHO, e não no rodapé como na tela de trás: aqui a
              lista rola dentro de uma altura travada, e um rodapé ficaria fora do campo de
              visão justamente enquanto ele lê as linhas coloridas. */}
          <LegendaNatureza className="txt-secundario text-muted-foreground" />
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Kpi
            rotulo="Conferido"
            valor={fmtBRLcent(resumo.valorConferido)}
            cor="text-positive"
            sub={`${resumo.conferidas} de ${resumo.total} ${resumo.total === 1 ? "item" : "itens"}`}
          />
          <Kpi
            rotulo="Falta conferir"
            valor={fmtBRLcent(resumo.valorFalta)}
            cor={resumo.valorFalta > 0 ? "text-warning-fg" : "text-muted-foreground"}
            sub={`${resumo.total - resumo.conferidas} ${resumo.total - resumo.conferidas === 1 ? "item" : "itens"}`}
          />
          <Kpi
            rotulo="Saídas do recorte"
            valor={fmtBRLcent(resumo.valorConferido + resumo.valorFalta)}
            sub="é este total que a fatura precisa bater"
          />
          <Kpi
            rotulo="Progresso"
            valor={`${Math.round(fracao * 100)}%`}
            cor={acabou ? "text-positive" : undefined}
            sub={acabou ? "fatura conferida inteira" : "clique na linha para marcar"}
          />
        </div>

        {/* a barra repete o progresso em forma, não em número: de relance ela responde
            "estou perto?" sem ler dígito nenhum */}
        <div className="h-1.5 shrink-0 overflow-hidden rounded-full bg-secondary/50" aria-hidden>
          <div
            className={cn("h-full rounded-full transition-all duration-300", acabou ? "bg-positive" : "bg-primary")}
            style={{ width: `${Math.max(fracao * 100, fracao > 0 ? 3 : 0)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* A busca vem PRIMEIRO e ocupa o resto da linha, como no balcão da tela de
              trás: quem abre esta janela com o extrato na mão está procurando, não
              configurando. Mesmo desenho lá e aqui, para o dedo não ter que reaprender. */}
          <div className="relative min-w-[180px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              ref={buscaRef}
              className={cn("h-9 pl-9 txt-corpo", buscando && "pr-9")}
              /* O RÓTULO DIZ AS TRÊS, e não só as duas que ele pediu de boca: o pedido
                 foi "valor ou descrição", mas a decisão seguinte foi "é a mesma pesquisa,
                 só reaproveitar", e a mesma pesquisa também casa categoria. Prometer
                 menos do que o campo faz é o tipo de rótulo que faz alguém jurar que a
                 busca está quebrada quando ela acertou. */
              placeholder="Buscar por descrição, categoria ou valor…"
              aria-label="Buscar por descrição, categoria ou valor"
              value={busca}
              onChange={e => setBusca(e.target.value)}
            />
            {buscando && (
              <button
                type="button"
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => { setBusca(""); buscaRef.current?.focus(); }}
              >
                <X size={14} aria-hidden />
              </button>
            )}
          </div>
          {/* O FILTRO MORA AQUI DENTRO (pedido dele, 12/08) e é o MESMO estado da página:
              uma fatura se confere por cartão, e sair da janela para trocar o recorte era
              perder o lugar da caçada. Estado único também é a garantia de que a janela e a
              tabela nunca mostram dois «falta conferir» diferentes. */}
          <SeletorOndesMultiplos
            selecionadas={ondesSelecionadas}
            opcoes={opcoesDeFiltro}
            onChange={aoFiltrarOndes}
            rotuloAcessivel="Filtrar a conferência por onde bate"
            className="h-9 w-full txt-corpo sm:w-[220px]"
          />
          {/* LANÇAR SEM SAIR DA CAÇADA (pedido dele, item «5» de 12/08). O FAB global fica
              atrás do overlay enquanto esta janela existe, então o gatilho mora aqui. É o
              MESMO miolo do FAB (`LancamentoRapido`), não uma cópia: mesma gravação e
              mesma guarda anti duplo-envio, que é justamente o detalhe que uma cópia
              esquece quando o assunto é gravar dinheiro. */}
          <Button
            size="sm"
            /* A COR DA MARCA, e é a MESMA do FAB (`bg-brand-gradient`), de propósito: é a
               mesma ação, e a mão que já aprendeu o tile verde do canto reconhece o botão
               aqui sem precisar ler. Entre os controles da barra ele é o único que
               ACRESCENTA alguma coisa; os outros (esconder, limpar, sair) só recortam ou
               saem do que já existe, e por isso seguem cinzas. Nada de `positive` ou
               `negative`: no sistema da casa esses dois são papel reservado do DINHEIRO
               (entra/sai), e lançar não é nem um nem outro. */
            className="rounded-full bg-brand-gradient txt-corpo font-medium text-primary-foreground transition-opacity hover:opacity-90"
            /* O rótulo acessível é mais longo que o texto porque o formulário que ele abre
               tem o seu próprio "Lançar", e dois botões com o mesmo nome numa janela só é
               ambiguidade que só quem navega por leitor de tela paga. Ele começa por
               "Lançar", que é o texto visível, e evita a frase "sair da conferência": ela
               é o nome do botão vizinho, e um rótulo que contém o nome do outro faz duas
               suítes casarem os dois. */
            aria-label="Lançar sem fechar a janela"
            aria-expanded={lancando}
            onClick={() => {
              setSeqLancamento(s => s + 1);
              setLancando(v => !v);
            }}
          >
            <Plus size={14} aria-hidden /> lançar
          </Button>
          <Button
            size="sm" variant="secondary" className="rounded-full txt-corpo"
            onClick={conf.alternarEsconder} aria-pressed={conf.escondendo}
          >
            {conf.escondendo
              ? <><Eye size={14} aria-hidden /> mostrar conferidas</>
              : <><EyeOff size={14} aria-hidden /> esconder conferidas</>}
          </Button>
          {conf.marcadas.size > 0 && (
            <Button
              size="sm" variant="ghost" className="rounded-full txt-corpo"
              onClick={conf.limpar}
            >
              <Eraser size={14} aria-hidden /> limpar marcas
            </Button>
          )}
          <Button
            size="sm" variant="ghost"
            className="ml-auto rounded-full txt-corpo text-muted-foreground hover:text-foreground"
            onClick={aoFechar}
          >
            <LogOut size={14} aria-hidden /> sair da conferência
          </Button>
        </div>

        {/* O MIOLO VIRA DUAS COLUNAS quando ele abre o lançamento (13/08). A primeira
            tentativa foi popover, e ele reprovou na tela: "abre no meio da tela e algumas
            informações ficam ilegíveis". A causa eram os props de posição, que são do FAB
            (canto inferior direito, abrindo para cima e para a esquerda); num botão de
            barra no TOPO do modal não há espaço acima e o Radix joga o painel para onde
            couber.

            TROCAR A POSIÇÃO NÃO RESOLVERIA O PEDIDO, e por isso virou coluna: ele pediu
            para lançar OLHANDO a conferência, e qualquer painel flutuante cobre a lista.
            Dividir o espaço em vez de disputá-lo é a única forma de as duas coisas
            estarem na tela ao mesmo tempo, que era o pedido inteiro.

            No celular a coluna vira faixa embaixo (`flex-col`): 360px de formulário ao lado
            de uma tabela de cinco colunas não cabem em 390px de tela. */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl hairline scrollbar-thin">
          <table className="w-full border-collapse txt-corpo">
            <thead className="sticky top-0 z-[1]">
              {/* O MESMO CABEÇALHO DA TABELA-MÃE (13/08), e é o mesmo componente: a coluna
                  da janela ordena pelo gesto que o dedo já aprendeu na tela de trás. A
                  borda e o fundo continuam aqui porque são desta tabela (thead grudado
                  sobre a lista que rola), não do cabeçalho. */}
              <tr className="text-muted-foreground" style={{ background: "hsl(var(--card-elevated))" }}>
                <th scope="col" className="w-9 border-b border-border/70 px-2 py-2" aria-label="Conferido" />
                {/* A COLUNA DIA VIROU DATA (pedido dele, 14/08). Ela imprimia só o número
                    do dia, o que basta enquanto se lê uma fatura de um mês só; mas uma
                    compra parcelada em cartão é POSTADA num mês e comprada em outro, e a
                    data resolvida é a que aparece no extrato do banco. Continua ordenando
                    por `dia`, que é o critério do calendário e o mesmo da tabela de trás. */}
                <ThOrdenavel coluna="dia" rotulo="Data" ordem={ordem} aoOrdenar={ordenarPor}
                  className="w-20 border-b border-border/70 px-2 text-left" />
                <ThOrdenavel coluna="descricao" rotulo="Descrição" ordem={ordem} aoOrdenar={ordenarPor}
                  className="border-b border-border/70 px-2 text-left" />
                {/* PARCELA NÃO ORDENA, e é o único cabeçalho aqui que não ordena. Ordenar
                    por «2/3» não é uma pergunta: o número diz onde a linha está na história
                    dela, e duas linhas em 2/3 não têm nada em comum. As colunas ordenáveis
                    são as que respondem "onde está aquele valor" numa caçada. */}
                <th scope="col" className="w-14 border-b border-border/70 px-2 py-2 text-left font-medium">
                  Parcela
                </th>
                <ThOrdenavel coluna="onde" rotulo="Onde" ordem={ordem} aoOrdenar={ordenarPor}
                  className="border-b border-border/70 px-2 text-left" />
                <ThOrdenavel coluna="categoria" rotulo="Categoria" ordem={ordem} aoOrdenar={ordenarPor}
                  className="border-b border-border/70 px-2 text-left" />
                <ThOrdenavel coluna="valor" rotulo="Valor" ordem={ordem} aoOrdenar={ordenarPor}
                  className="border-b border-border/70 px-2 text-right" />
              </tr>
            </thead>
            <tbody>
              {naLista.map(l => {
                const marcada = conf.marcadas.has(l.id);
                const valor = l.valores[mi] ?? 0;
                const cor = l.onde ? corDoOnde?.get(l.onde) : undefined;
                return (
                  <tr
                    key={l.id}
                    role="checkbox"
                    aria-checked={marcada}
                    aria-label={`Conferido na fatura: ${l.descricao?.trim() || "sem descrição"}`}
                    /* o contrato de diagnóstico da §5: os roteiros de QA e a suíte leem a
                       natureza por aqui, e não pela classe de cor, que é a mensagem para o
                       olho e pode trocar de token sem aviso */
                    data-natureza={l.natureza}
                    tabIndex={0}
                    /* A LINHA INTEIRA MARCA, MENOS ONDE HÁ CONTROLE PRÓPRIO. É a mesma
                       guarda da tabela-mãe, e ela nasceu obrigatória aqui em 14/08, com o
                       campo de valor: corrigir um número são três cliques DENTRO de um
                       checkbox, e sair deles com a linha marcada seria o pior resultado
                       possível. Ele confere a fatura confiando nas marcas; uma marca que
                       ele não fez é uma linha que ninguém olhou. */
                    onClick={e => {
                      if ((e.target as HTMLElement).closest("button, input")) return;
                      conf.alternar(l.id);
                    }}
                    onKeyDown={e => {
                      if ((e.target as HTMLElement).closest("button, input")) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        conf.alternar(l.id);
                      }
                    }}
                    className={cn(
                      "cursor-pointer border-b border-border/40 transition-colors last:border-0",
                      /* MESMO FRISO E MESMA TINTA DA TABELA DE TRÁS (pedido dele, 14/08).
                         A marca de conferida vem DEPOIS de propósito: no `cn` a última
                         classe vence, e ele precisa ver de relance o que já bateu com o
                         extrato. Natureza é o que a linha É; conferida é onde ele está na
                         caçada, e a caçada manda enquanto a janela está aberta. */
                      l.natureza && FRISO_NATUREZA[l.natureza],
                      l.natureza && TINTA_NATUREZA[l.natureza],
                      marcada ? "bg-positive/[.07] text-muted-foreground" : "hover:bg-accent/50",
                    )}
                  >
                    <td className="px-2 py-2">
                      <span
                        className={cn(
                          "grid h-4 w-4 place-items-center rounded border transition-colors",
                          marcada ? "border-positive bg-positive text-background" : CAIXA_VAZIA,
                        )}
                        aria-hidden
                      >
                        {marcada && <CheckCircle2 size={11} />}
                      </span>
                    </td>
                    {/* sem data resolvida sobra o dia cru, que é o que a coluna sempre
                        mostrou: linha antiga sem data continua legível em vez de vazia */}
                    <td className="nums px-2 py-2 text-muted-foreground">
                      {l.data ? dataCurtaComAno(l.data) : (l.dia ?? "")}
                    </td>
                    <td className={cn("px-2 py-2", marcada && "line-through decoration-1")}>
                      {l.descricao?.trim() || "sem descrição"}
                    </td>
                    {/* «2/3» só na linha parcelada. A célula fica VAZIA nas outras, e não
                        com um traço: a coluna é estreita e um traço em 80% das linhas vira
                        ruído numa lista que se lê correndo o olho ao lado do extrato. */}
                    <td className="nums px-2 py-2 txt-secundario text-muted-foreground">
                      {l.parcela && (
                        <span title={`parcela ${l.parcela.atual} de ${l.parcela.total}`}>
                          {l.parcela.atual}/{l.parcela.total}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {/* O MESMO CHIP DA TABELA DE TRÁS (12/08). Aqui a coluna desenhava o
                          glifo cru e pintava o NOME com a cor da marca, o que já
                          contrariava a decisão dele sobre o filtro ("o ícone com a cor do
                          banco, o texto pode ser default") e apagava marca escura no tema
                          escuro do mesmo jeito. Conferir fatura é varrer com o olho: se o
                          selo do cartão não salta, a coluna não serve para nada. */}
                      {l.onde && <ChipOnde nome={l.onde} cor={cor} />}
                    </td>
                    <td className="px-2 py-2 text-muted-foreground">{l.categoria}</td>
                    {/* O VALOR VIROU CAMPO (pedido dele, 14/08): "às vezes está com o
                        valor errado; para não sair da tela e perder a conferência, quero
                        editar na própria tabela". Sem `aoEditarValor` a célula segue só
                        texto, como sempre foi: quem monta a janela decide se ela grava. */}
                    <td className={cn("nums px-2 py-2 text-right font-medium", marcada && "line-through decoration-1")}>
                      {aoEditarValor === undefined ? fmtBRLcent(valor) : editandoId === l.id ? (
                        <InputMoeda
                          autoFocus
                          aria-label={`Valor de ${l.descricao?.trim() || "sem descrição"} na conferência`}
                          className="ml-auto h-8 w-[120px] text-right"
                          valor={rascunho}
                          onFocus={e => e.currentTarget.select()}
                          aoMudar={setRascunho}
                          onBlur={() => confirmarValor(l)}
                          onKeyDown={e => {
                            if (e.key === "Enter") { e.preventDefault(); confirmarValor(l); }
                            if (e.key === "Escape") { e.preventDefault(); setEditandoId(null); }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          aria-label={`Editar valor de ${l.descricao?.trim() || "sem descrição"}`}
                          onClick={() => {
                            setEditandoId(l.id);
                            setRascunho(valor);
                          }}
                          className="nums rounded-md px-2 py-1 font-medium decoration-dotted transition-colors hover:bg-card-elevated hover:underline"
                        >
                          {fmtBRLcent(valor)}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {naLista.length === 0 && (
            /* TRÊS VAZIOS DIFERENTES, e a busca precisou do terceiro: sem ele, procurar
               "bicicleta" numa fatura pela metade respondia «tudo conferido por aqui»,
               que é a janela mentindo sobre o trabalho que ainda falta. */
            <p className="px-3 py-10 text-center txt-corpo text-muted-foreground">
              {linhas.length === 0
                ? "Nenhuma saída neste recorte para conferir."
                : buscando
                  ? `Nada nesta busca. «${busca.trim()}» não bate com descrição, categoria nem valor neste recorte.`
                  : "Tudo conferido por aqui. Use «mostrar conferidas» para rever a lista."}
            </p>
          )}
        </div>

        {lancando && (
          /* A COLUNA, e ela é `region` com nome de propósito: quem navega por leitor de
             tela precisa saber que apareceu uma área nova ao lado da lista, e `region`
             nomeada é o que entra no índice de marcos da página. */
          <section
            aria-label="Novo lançamento"
            className="min-h-0 shrink-0 overflow-y-auto overscroll-contain rounded-xl p-3 hairline scrollbar-thin lg:w-[340px]"
            style={{ background: "hsl(var(--card-elevated))" }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="wordmark">Novo lançamento</span>
              <button
                type="button"
                onClick={() => setLancando(false)}
                aria-label="Fechar o lançamento"
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X size={14} aria-hidden />
              </button>
            </div>
            {/* a `key` reinicia o formulário a cada abertura, como no FAB: quem abre de novo
                quer folha limpa, não o rascunho de dez minutos atrás */}
            {/* `aoRegistrar` recolhe a coluna depois do salvar simples, como o FAB fecha o
                popover. Sem ele (o bug de 23/08) ninguém se fechava e a celebração ficava
                cobrindo o formulário para sempre, com cara de carregando infinito. O
                "Lançar e novo" segue sem chamar, e a rajada continua de coluna aberta. */}
            <LancamentoRapido key={seqLancamento} aoRegistrar={() => setLancando(false)} />
          </section>
        )}
        </div>
      </DialogoDaCasa>
    </Dialog>
  );
}
