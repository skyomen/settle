import { Cartao, Conta, CONTA_CORRENTE } from "@/types/outliers";

/** O rótulo curto do "onde": a conta corrente vira só "Conta". */
export function rotuloOnde(onde: string): string {
  return onde === CONTA_CORRENTE ? "Conta" : onde;
}

/**
 * Marca e dono separados ("<banco> <dono>" vira banco + dono): dois cartões da mesma
 * bandeira só se distinguem pelo dono, e num chip estreito o truncate comia
 * justamente essa parte. Nome de uma palavra só devolve dono vazio.
 */
export function marcaEDono(onde: string): { marca: string; dono: string } {
  const rotulo = rotuloOnde(onde);
  const partes = rotulo.split(" ");
  if (partes.length < 2) return { marca: rotulo, dono: "" };
  return { marca: partes[0], dono: partes.slice(1).join(" ") };
}

/**
 * UMA OPÇÃO DO "ONDE BATEU". `conta` só existe nos chips do grupo Contas, e é ela que
 * vai para o campo `conta` do lançamento. O `onde` NÃO MUDA DE VOCABULÁRIO: continua
 * sendo CONTA_CORRENTE ou o nome de um cartão, porque oito lugares de lib/*.ts decidem
 * por `onde === CONTA_CORRENTE` o que é item de checklist, o que é compra de cartão,
 * ciclo e fatura. Enfiar o nome de uma conta no `onde` faria o motor ler a conta como se fosse
 * um cartão novo. A TELA mostra as contas; o DADO continua exatamente como está.
 */
export interface OpcaoOnde {
  chave: string;
  onde: string;
  conta?: string;
  rotulo: string;
  deConta: boolean;
}

/**
 * O PREFIXO TEM UM DONO SÓ, DESDE 12/08. Ele nasceu aqui, mas estava reescrito à mão em
 * mais três lugares: a chave da órfã em `LancamentosPage`, o `startsWith`/`slice` do
 * predicado do filtro e o `onde` do `FormLancamento`. Quatro cópias de um vocabulário que
 * só existe para casar chave com linha, e trocar o prefixo em um deles quebraria o filtro
 * calado, sem erro de tipo, porque tudo aqui é `string`.
 *
 * Não vira tipo próprio de propósito: a chave viaja por `value` de `<option>` e por
 * `sessionStorage`, onde ela é string mesmo. O que dá para centralizar é quem SABE montar
 * e quem sabe LER, e é isso que está abaixo.
 */
const PREFIXO_CONTA = "conta:";

/** A chave de uma conta corrente específica na lista do "onde". */
export function chaveDaConta(id: string): string {
  return `${PREFIXO_CONTA}${id}`;
}

/**
 * A chave da opção «Conta, sem banco definido»: as linhas que batem na corrente sem dizer
 * em qual. `__sem__` é seguro como id porque nenhuma conta de verdade usa esse nome.
 */
export const SEM_CONTA_DEFINIDA = chaveDaConta("__sem__");

/** O mínimo que o casamento precisa saber de uma linha: onde bateu e, se conta, qual. */
export interface OndeDaLinha {
  onde: string;
  conta?: string;
}

/**
 * A linha cai nesta opção do filtro? É aqui que a chave da lista vira predicado, e é o
 * único lugar que desmonta o prefixo.
 *
 * SEM HERANÇA DE CARTÃO, de propósito (decisão dele, 12/08): filtrar uma conta traz o
 * que bate direto na conta, e não a compra do cartão que aquela conta paga. A alternativa
 * responderia "quanto sai desta conta no mês", mas encheria a tabela de linhas cujo chip
 * da coluna Onde mostra um cartão, e um filtro que contradiz a coluna que ele filtra é o
 * tipo de tela que faz o dono desconfiar do número certo.
 */
export function casaComAChaveDeOnde(l: OndeDaLinha, chave: string): boolean {
  if (chave === SEM_CONTA_DEFINIDA) {
    return l.onde === CONTA_CORRENTE && l.conta === undefined;
  }
  if (chave.startsWith(PREFIXO_CONTA)) {
    return l.onde === CONTA_CORRENTE && l.conta === chave.slice(PREFIXO_CONTA.length);
  }
  // conta única (a chave é o próprio CONTA_CORRENTE) e cartão caem no mesmo teste
  return l.onde === chave;
}

/** Monta as opções do seletor, separando contas de cartões quando há duas correntes. */
export function opcoesDeOnde(cartoes: Cartao[], correntes: Conta[]): {
  contas: OpcaoOnde[]; cartoes: OpcaoOnde[]; dividindo: boolean;
} {
  const dividindo = correntes.length >= 2;
  return {
    contas: dividindo
      ? correntes.map(c => ({
        chave: chaveDaConta(c.id), onde: CONTA_CORRENTE, conta: c.id, rotulo: c.nome, deConta: true,
      }))
      : [{
        chave: CONTA_CORRENTE, onde: CONTA_CORRENTE,
        rotulo: rotuloOnde(CONTA_CORRENTE), deConta: true,
      }],
    cartoes: cartoes.map(c => ({
      chave: c.nome, onde: c.nome, rotulo: c.nome, deConta: false,
    })),
    dividindo,
  };
}
