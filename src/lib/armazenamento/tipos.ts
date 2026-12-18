// A COSTURA DE ARMAZENAMENTO: o OutliersContext fala só com esta interface, e não mais com
// o localStorage (desenho em docs/propostas/armazenamento-20261211; ADR-0005; DEC-O-0015).
// Duas implementações: o navegador (`local.ts`) e a nuvem (`nuvem.ts`, Fase 2).
// Arquivo .ts sem JSX de propósito (AGENTS.md §4).

import type { EstadoOutliers } from "@/types/outliers";

/** O número de versão do plano onde ele mora. Sobe a cada gravação aceita (CONTEXT.md). */
export type Revisao = number;

/** O que o armazenamento tem agora. `carregar` nunca rejeita: o que não dá para ler é `ilegivel`. */
export type Carregado =
  // `pendente`: a cópia deste aparelho tem o que ainda não subiu, a partir de `revisao`
  | { tipo: "plano"; estado: EstadoOutliers; revisao: Revisao; pendente?: true }
  // navegador limpo, ou login sem plano na nuvem
  | { tipo: "vazio" }
  // havia algo e não deu para ler: NUNCA apaga o que estava lá
  | { tipo: "ilegivel"; motivo: string; revisao?: Revisao };

/**
 * A resposta de uma gravação. `salvar` nunca lança: a falha volta como `erro`. `incerta`: a
 * gravação saiu e a resposta se perdeu (status 0 ou 5xx), então ela pode ter entrado, e a
 * sincronização confere no histórico antes de reaplicar o que ela levava.
 */
export type ResultadoSalvar =
  | { tipo: "salvo"; revisao: Revisao }
  // outro aparelho gravou antes: o que está lá agora. Estado nulo é "não há plano lá,
  // revisão 0": o plano foi apagado onde mora com este aparelho ainda na revisão N
  | { tipo: "conflito"; estado: EstadoOutliers | null; revisao: Revisao }
  // sem rede: ficou só na cópia local
  | { tipo: "pendente"; revisaoEsperada: Revisao; incerta?: true }
  // `causa` é a exceção original, quando houve uma. A troca de arquivo a relança para
  // mostrar a mesma mensagem que mostrava antes da costura.
  | { tipo: "erro"; mensagem: string; causa?: unknown; incerta?: true };

/**
 * NA HORA OU DEPOIS, e aqui o desenho de 11/12 mudou: ele pedia `Promise` sempre.
 *
 * O navegador responde na hora, e o app depende disso desde o primeiro render: o plano
 * salvo já aparece na abertura, sem piscar o onboarding, e um erro de gravação aparece
 * no mesmo clique que o causou. Uma `Promise` só entrega a resposta no tick seguinte,
 * então forçar todo mundo a ser assíncrono mudaria a abertura e a gravação do modo local,
 * que esta costura promete deixar intactas. A nuvem, que só sabe responder depois,
 * devolve a `Promise` normalmente; quem chama trata os dois casos.
 */
type NaHoraOuDepois<T> = T | Promise<T>;

export interface Armazenamento {
  carregar(): NaHoraOuDepois<Carregado>;
  salvar(estado: EstadoOutliers, revisaoEsperada: Revisao): NaHoraOuDepois<ResultadoSalvar>;
  /** Avisa quando OUTRO aparelho gravou; a própria gravação não volta como aviso. Devolve a função que desliga. */
  observar(aoMudar: (estado: EstadoOutliers, revisao: Revisao) => void): () => void;
  /**
   * Só quem guarda o plano longe deste aparelho: a cópia local, na hora, enquanto a gravação
   * lá espera a janela (sincronizacao.ts). `pendente` diz que ela ainda não subiu.
   */
  guardarCopia?(estado: EstadoOutliers, revisao: Revisao, pendente: boolean): void;
  /**
   * O plano deste aparelho que não coube no da nuvem, numa chave que nada sobrescreve: o download
   * fora de gesto pode não acontecer. Diz se guardou.
   */
  guardarConflito?(estado: EstadoOutliers): boolean;
  /**
   * O plano que a revisão `revisao` teve, já substituído por outra gravação (o histórico da
   * nuvem). Null quando a leitura falha ou a revisão não está mais lá (poda).
   */
  lerRevisao?(revisao: Revisao): Promise<EstadoOutliers | null>;
}
