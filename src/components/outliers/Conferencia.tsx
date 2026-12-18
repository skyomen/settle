// O MARCA-PÁGINA DA CAÇADA (spec 02/08, "Modo Conferência"). A fatura do banco de um
// lado, Lançamentos filtrado no cartão e no mês do outro: aqui mora só o que diz por
// onde ele já passou. A conta é toda de `lib/conferencia.ts`, pura; o que este arquivo
// acrescenta é a sessão (`sessionStorage`) e as pílulas, que vestem a marcação exata da
// "limpar filtros" porque a ordem foi "não quero nada grotesco".

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, X } from "lucide-react";
import {
  alternarMarca, CHAVE_CONFERENCIA, chaveDoEscopo, lerQuadro, limparEscopo,
  marcasDoEscopo, QuadroDeConferencia,
} from "@/lib/conferencia";

/** O que a página consome. Tudo derivado do quadro da sessão, nada do `EstadoOutliers`. */
export interface Conferencia {
  ativo: boolean;
  alternarModo: () => void;
  escondendo: boolean;
  alternarEsconder: () => void;
  marcadas: Set<string>;
  alternar: (id: string) => void;
  limpar: () => void;
}

/**
 * Casa as funções puras com `sessionStorage`: lê UMA vez na montagem e grava a cada
 * mudança. `marcadas` é DERIVADO do escopo (`onde` + mês), nunca um efeito que limpa
 * estado: é isso que faz trocar de mês e voltar trazer as marcas daquele escopo de
 * volta, em vez de um clique errado na régua apagar 40 marcas.
 */
export function useConferencia(onde: string, mes: number): Conferencia {
  const [quadro, setQuadro] = useState<QuadroDeConferencia>(() => {
    try {
      return lerQuadro(sessionStorage.getItem(CHAVE_CONFERENCIA));
    } catch {
      return lerQuadro(null); /* storage bloqueado: a sessão nasce limpa */
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(CHAVE_CONFERENCIA, JSON.stringify(quadro));
    } catch {
      /* cota estourada ou storage bloqueado: a lente some, a TELA fica. Um
         marca-página nunca pode derrubar uma tela de dinheiro. */
    }
  }, [quadro]);

  const chave = chaveDoEscopo(onde, mes);
  const marcadas = useMemo(() => marcasDoEscopo(quadro, chave), [quadro, chave]);

  // desligar NÃO apaga marca nenhuma: o quadro fica guardado, só sai da tela
  const alternarModo = useCallback(() => setQuadro(q => ({ ...q, ativo: !q.ativo })), []);
  const alternarEsconder = useCallback(
    () => setQuadro(q => ({ ...q, escondendo: !q.escondendo })), [],
  );
  const alternar = useCallback((id: string) => setQuadro(q => alternarMarca(q, chave, id)), [chave]);
  const limpar = useCallback(() => setQuadro(q => limparEscopo(q, chave)), [chave]);

  return {
    ativo: quadro.ativo, alternarModo,
    escondendo: quadro.escondendo, alternarEsconder,
    marcadas, alternar, limpar,
  };
}

/**
 * O GATILHO DA CONFERÊNCIA GANHOU CARA PRÓPRIA (pedido dele, 11/08): "está muito sutil".
 *
 * Ele nasceu vestindo a marcação exata da "limpar filtros", porque a ordem de 02/08 era
 * "não quero nada grotesco", e a leitura de hoje corrigiu a dose: ao lado de pílulas
 * cinzas de mesmo tamanho, a ENTRADA de um modo de trabalho virava mais uma opção de
 * ajuste, e quem não sabia que o modo existia não o encontrava. As outras duas seguem
 * cinzas de propósito, porque elas só existem DENTRO do modo: uma coisa é a porta, outra
 * é o que tem na sala.
 *
 * Ligado, ele fica sólido em vez de crescer: modo em curso é ESTADO, e estado se lê pelo
 * preenchimento, não por outro tamanho de fonte pulando na linha a cada clique.
 */
const GATILHO_DESLIGADO =
  "inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 "
  + "txt-corpo font-semibold text-primary transition-colors hover:border-primary/60 hover:bg-primary/20";
const GATILHO_LIGADO =
  "inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 txt-corpo font-semibold "
  + "text-primary-foreground shadow-glow-brand transition-opacity hover:opacity-90";

/**
 * A PORTA DA CONFERÊNCIA, e desde 12/08 SÓ a porta.
 *
 * Ela nasceu carregando as ferramentas junto (esconder conferidas, limpar marcas, sair),
 * porque a conferência acontecia na tabela desta tela. Depois a tarefa mudou de casa: ela
 * virou uma janela, e ele viu o que sobrou. "Quando fecho o modal no X, na tabela da
 * página ainda fica «sair da conferência», «mostrar conferidas», isso não deve existir."
 *
 * Estava certo, e o defeito era conceitual: controle de uma tarefa que mora noutro lugar,
 * na tela de baixo, promete um estado que o dono não consegue mais ver nem operar. As três
 * ferramentas voltaram para dentro do modal. Aqui fica o convite para entrar, que é a
 * única coisa que a tela de trás ainda tem a dizer sobre conferir fatura.
 *
 * Ligado, o botão fica sólido: modo em curso é ESTADO, e estado se lê pelo preenchimento.
 * Como fechar a janela passou a desligar o modo, esse estado hoje dura o tempo do modal
 * aberto, e é ele que dá ao gatilho a cara de "você está aqui dentro".
 */
export function PortaDaConferencia({ conf }: { conf: Conferencia }) {
  return (
    <button
      type="button" onClick={conf.alternarModo} aria-pressed={conf.ativo}
      className={conf.ativo ? GATILHO_LIGADO : GATILHO_DESLIGADO}
    >
      {conf.ativo
        ? <><X size={13} aria-hidden /> sair da conferência</>
        : <><ClipboardCheck size={13} aria-hidden /> conferir fatura</>}
    </button>
  );
}

/* AQUI MORAVAM `PilulaDeEsconder` E `ContadorDaConferencia`, apagadas em 12/08.
   Elas serviam à conferência da época em que ela acontecia na TABELA desta tela. Quando a
   tarefa virou janela, as duas foram reconstruídas dentro do modal (o botão de esconder e
   as KPIs do cabeçalho) e estas ficaram exportadas sem um único chamador em `src/`, `qa/`
   ou teste. Código morto que compila é o pior tipo: ele passa no lint, passa no build,
   e a próxima pessoa não sabe se é peça de reposição ou lixo. Se a tela de trás um dia
   voltar a precisar de contador, o `resumoDaConferencia` continua lá para montar um. */
