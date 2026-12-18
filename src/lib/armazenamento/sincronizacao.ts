// A SINCRONIZAÇÃO DO PLANO COM A NUVEM (Fase 2; desenho de 11/12, itens 2 a 4; ADR-0005).
// O OutliersContext entrega cada mudança da tela aqui, e daqui ela sai para o armazenamento:
// a cópia deste aparelho na hora, a nuvem agrupada numa janela, uma gravação por vez. Quando
// outro aparelho gravou antes, as mesmas ações são reaplicadas sobre o plano de lá; só quando
// isso não dá, o plano deste aparelho é baixado como arquivo e o da nuvem abre. Nunca grava
// por cima calado. Arquivo .ts sem JSX (AGENTS.md §4): quem mostra o aviso é o contexto.

import type { EstadoOutliers } from "@/types/outliers";
import type { Armazenamento, Carregado, ResultadoSalvar, Revisao } from "@/lib/armazenamento/tipos";
import { validarEstruturaDoPlano } from "@/lib/validacaoPlano";
import { validar } from "@/lib/armazenamento/validar";

/** Uma mudança da tela como função pura do plano anterior: é o que dá para reaplicar. */
export type Acao = (s: EstadoOutliers) => EstadoOutliers;

/** O que a tela precisa saber. Nenhum deles leva número do plano para log (ADR-0005). */
export interface AoSincronizar {
  /** O plano que a tela passa a mostrar: o da nuvem, ou a fila reaplicada sobre ele. */
  trocarPlano(estado: EstadoOutliers): void;
  /** A mensagem da última gravação recusada; null quando uma gravação deu certo. */
  erro(mensagem: string | null): void;
  /**
   * A fila não coube no plano da nuvem: este é o plano deste aparelho, para baixar. `guardado`
   * diz se ele também ficou neste aparelho (guardarConflito), caso o download não aconteça.
   * `semConfirmar`: não deu para saber se a última gravação, que ficou sem resposta, entrou.
   */
  planoMudouEmOutroAparelho(desteAparelho: EstadoOutliers, guardado: boolean, semConfirmar?: true): void;
}

/** Quanto a nuvem espera os toques seguintes antes de subir o plano inteiro. */
export const JANELA_DA_NUVEM_MS = 1_000;

const SEM_PLANO_NA_NUVEM = "O plano não existe mais na nuvem, e nada foi gravado lá. Suas alterações seguem neste aparelho: baixe uma cópia antes de sair.";

/**
 * O plano como a nuvem o devolve: pelo JSON do jsonb e pela porta do validar, com as chaves em
 * ordem, porque o jsonb as reordena. Dois planos iguais aqui são o mesmo plano lá.
 */
function comoNaNuvem(estado: EstadoOutliers): string {
  return JSON.stringify(validar(JSON.parse(JSON.stringify(estado))).estado, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
}

/** Uma ação na fila, com o estado que ela produziu. Sem `acao` ela troca o plano inteiro. */
interface Pendencia { acao: Acao | null; estado: EstadoOutliers }

export class Sincronizacao {
  /** A revisão que a nuvem confirmou para o plano de onde a fila parte. */
  private revisaoConfirmada: Revisao = 0;
  private fila: Pendencia[] = [];
  private janela: ReturnType<typeof setTimeout> | null = null;
  /** A corrente das gravações: cada uma começa quando a anterior terminou. */
  private corrente: Promise<unknown> = Promise.resolve();
  private gravando = false;
  /** O aviso que chegou com uma gravação no ar: só depois dela dá para saber de onde ele parte. */
  private avisoEmEspera: { estado: EstadoOutliers; revisao: Revisao } | null = null;
  /**
   * AS GRAVAÇÕES SEM RESPOSTA desde a revisão confirmada: o plano enviado e quantos itens da
   * fila ele levava. Todas partiram da mesma revisão, então no máximo uma entrou, e se entrou
   * ocupou a revisão seguinte (salvar_plano).
   */
  private incertas: { estado: EstadoOutliers; n: number }[] = [];

  constructor(private readonly armazenamento: Armazenamento, private readonly avisos: AoSincronizar) {}

  /**
   * O que o armazenamento abriu: a revisão de onde o plano parte. A cópia que ficou pendente
   * na última abertura entra na fila como plano inteiro: as ações que a fizeram ficaram na
   * aba que fechou, e sem elas não há o que reaplicar num conflito.
   */
  abriu(c: Carregado): void {
    // plano ilegível na nuvem: parte da revisão dele, senão toda gravação conflita para
    // sempre e o banco conectado nunca entra; o histórico guarda o ilegível ao salvar
    if (c.tipo === "ilegivel" && c.revisao !== undefined) { this.revisaoConfirmada = c.revisao; return; }
    if (c.tipo !== "plano") return;
    this.revisaoConfirmada = c.revisao;
    if (!c.pendente) return;
    this.fila = [{ acao: null, estado: c.estado }];
    this.agendar();
  }

  /**
   * Uma mudança da tela. A cópia deste aparelho vai na hora, porque é ela que segura o que
   * foi lançado se a aba fechar; a nuvem espera a janela, porque cada gravação leva o plano
   * inteiro e um toque por segundo encheria o histórico de lá.
   */
  registrar(acao: Acao | null, estado: EstadoOutliers): void {
    this.fila.push({ acao, estado });
    this.armazenamento.guardarCopia?.(estado, this.revisaoConfirmada, true);
    this.agendar();
  }

  /** A janela conta do primeiro toque, e não do último: digitar sem parar não adia a nuvem. */
  private agendar(): void {
    this.janela ??= setTimeout(() => {
      this.janela = null;
      void this.subir();
    }, JANELA_DA_NUVEM_MS);
  }

  /** Sobe a fila agora. Diz se o plano ficou guardado (na nuvem, ou na cópia sem rede). */
  subir(): Promise<boolean> {
    return this.naVez(() => this.gravarAFila());
  }

  /**
   * O plano inteiro, agora, fora da janela: a troca de arquivo só muda o destino com o
   * armazenamento tendo aceitado. O que ele confirma vira o ponto de partida da fila; a
   * recusa por conflito não grava nada, e a tela recebe o plano que a nuvem tem. `aberto` é o
   * plano na tela, que a cópia volta a ter quando a troca é recusada.
   */
  trocarTudo(estado: EstadoOutliers, aberto: EstadoOutliers): Promise<ResultadoSalvar> {
    return this.naVez(async () => {
      const r = await this.armazenamento.salvar(estado, this.revisaoConfirmada);
      // a fila de antes sai, e com ela as gravações incertas que levavam os itens dela
      if (r.tipo === "salvo") {
        this.revisaoConfirmada = r.revisao;
        this.fila = [];
        this.incertas = [];
        return r;
      }
      // SEM RESPOSTA, O ARQUIVO PODE TER ENTRADO (status 0 ou 5xx): fica na fila como plano
      // inteiro, incerto como qualquer gravação, e a troca conta como feita. Dizer que não trocou
      // abriria o arquivo na tela quando o eco dele chegasse.
      if (r.tipo === "pendente" || (r.tipo === "erro" && r.incerta)) {
        this.fila = [{ acao: null, estado }];
        this.incertas = r.incerta ? [{ estado, n: 1 }] : [];
        return r.tipo === "pendente" ? r : { tipo: "pendente", revisaoEsperada: this.revisaoConfirmada, incerta: true };
      }
      // a cópia foi gravada antes da rpc, com o arquivo pendente: a recusa a devolve ao aberto
      this.armazenamento.guardarCopia?.(aberto, this.revisaoConfirmada, this.fila.length > 0);
      if (r.tipo === "conflito" && r.estado) this.avisoEmEspera = { estado: r.estado, revisao: r.revisao };
      return r;
    });
  }

  /** UMA GRAVAÇÃO POR VEZ: cada uma começa quando a anterior terminou, e o aviso que chegou no meio vem depois. */
  private naVez<T>(trabalho: () => Promise<T>): Promise<T> {
    const vez = this.corrente.then(async () => {
      this.gravando = true;
      try {
        return await trabalho();
      } finally {
        this.gravando = false;
        const aviso = this.avisoEmEspera;
        this.avisoEmEspera = null;
        if (aviso) this.receber(aviso.estado, aviso.revisao);
      }
    });
    // salvar nunca lança (tipos.ts), mas uma corrente rejeitada pararia toda gravação seguinte
    this.corrente = vez.catch(() => {});
    return vez;
  }

  private async gravarAFila(): Promise<boolean> {
    const n = this.fila.length;
    if (!n) return true;
    const r = await this.armazenamento.salvar(this.fila[n - 1].estado, this.revisaoConfirmada);
    if (r.tipo === "salvo") {
      this.revisaoConfirmada = r.revisao;
      this.fila.splice(0, n);
      // aceita na revisão de partida: nenhuma das incertas, que partiram dela, entrou
      this.incertas = [];
      this.avisos.erro(null);
      return true;
    }
    if (r.tipo === "conflito") {
      // SEM PLANO NA NUVEM, com este aparelho na revisão N, alguém o apagou lá de propósito (a
      // Fase 3 apaga o plano real do dev, DEC-O-0015). Subir a cópia o ressuscitaria e trocar a
      // tela pelo nada perderia o lançado: fica como erro, com a fila e a revisão de antes.
      if (!r.estado) {
        this.avisos.erro(SEM_PLANO_NA_NUVEM);
        return false;
      }
      // reaplicada (ou já lá), tenta de novo com a revisão nova; sem saída, o aviso já foi dado
      return (await this.conciliar(r.estado, r.revisao)) && this.gravarAFila();
    }
    if (r.incerta) this.incertas.push({ estado: this.fila[n - 1].estado, n });
    // O PENDENTE CONTA COMO GUARDADO: o plano está na cópia deste aparelho, e a fila fica para
    // subir quando a rede voltar. O erro não conta, e a mensagem fica até uma gravação dar certo.
    this.avisos.erro(r.tipo === "erro" ? r.mensagem : null);
    return r.tipo === "pendente";
  }

  /**
   * O CONFLITO: o plano da nuvem é de outro aparelho, ou o daqui que voltou. Diz se a fila ficou
   * pronta para subir por cima dele.
   *
   * A GRAVAÇÃO SEM RESPOSTA PODE TER ENTRADO, e outro aparelho pode ter gravado por cima antes de
   * este ouvir o eco: aí a igualdade não acha nada, e reaplicar contaria cada gasto duas vezes.
   * Se ela entrou, ocupou a revisão seguinte à de partida, que o histórico guarda: lá está o
   * plano enviado, e os itens que ele levava saem da fila sem reaplicar.
   */
  private async conciliar(nuvem: EstadoOutliers, revisao: Revisao): Promise<boolean> {
    const incertas = this.incertas;
    this.incertas = [];
    if (this.eco(nuvem, revisao)) return true;
    // na revisão seguinte à de partida o eco já respondeu: o plano de lá não é nenhum enviado
    const seguinte = this.revisaoConfirmada + 1;
    if (!incertas.length || revisao === seguinte) return this.reaplicar(nuvem, revisao);
    const la = await this.armazenamento.lerRevisao?.(seguinte);
    if (!la) {
      // SEM A REVISÃO (poda, ou a leitura falhou), NÃO ADIVINHA: reaplicar pode contar duas vezes,
      // e largar pode perder. O plano daqui fica guardado e vai para o arquivo; abre o da nuvem.
      this.revisaoConfirmada = revisao;
      return this.desistir(nuvem, true);
    }
    const doHistorico = comoNaNuvem(la);
    const entrou = incertas.find(t => comoNaNuvem(t.estado) === doHistorico);
    return this.reaplicar(nuvem, revisao, entrou ? entrou.n : 0);
  }

  /**
   * O PRÓPRIO PLANO DE VOLTA: a nuvem gravou e a resposta se perdeu (status 0, ou 5xx depois do
   * commit), ou outra aba deste login subiu a cópia que esta escreveu. Se o plano de lá é o de um
   * item da fila, até ele a nuvem já tem: sai da fila sem reaplicar (um gasto viraria dois), e o
   * resto sobe por cima. Diz se era eco.
   */
  private eco(nuvem: EstadoOutliers, revisao: Revisao): boolean {
    const la = comoNaNuvem(nuvem);
    let k = this.fila.length - 1;
    while (k >= 0 && comoNaNuvem(this.fila[k].estado) !== la) k--;
    if (k < 0) return false;
    const naTela = this.fila[this.fila.length - 1].estado;
    this.fila.splice(0, k + 1);
    this.revisaoConfirmada = revisao;
    this.armazenamento.guardarCopia?.(naTela, revisao, this.fila.length > 0);
    this.avisos.erro(null);
    return true;
  }

  /**
   * A fila, na ordem, sobre o plano da nuvem, menos os `jaLa` primeiros itens (a nuvem já os
   * tem), e o resultado pela mesma validação de estrutura de todo plano. Diz se deu. Não dá
   * quando uma ação troca o plano inteiro (refazer o importar gravaria o arquivo por cima do que
   * o outro aparelho lançou), quando uma ação lança (o item que ela mexia já não existe lá) ou
   * quando o plano refeito não passa na validação.
   */
  private reaplicar(nuvem: EstadoOutliers, revisao: Revisao, jaLa = 0): boolean {
    this.revisaoConfirmada = revisao;
    const refeita: Pendencia[] = [];
    let estado = nuvem;
    try {
      for (const { acao } of this.fila.slice(jaLa)) {
        if (!acao) return this.desistir(nuvem);
        estado = acao(estado);
        refeita.push({ acao, estado });
      }
    } catch {
      return this.desistir(nuvem);
    }
    if (validarEstruturaDoPlano(estado)) return this.desistir(nuvem);
    this.fila = refeita;
    this.armazenamento.guardarCopia?.(estado, revisao, refeita.length > 0);
    this.avisos.trocarPlano(estado);
    return true;
  }

  /**
   * O plano daqui fica guardado e vai para o arquivo antes de a cópia e a tela trocarem: o que
   * foi lançado nunca some calado.
   */
  private desistir(nuvem: EstadoOutliers, semConfirmar?: true): false {
    const desteAparelho = this.fila[this.fila.length - 1].estado;
    const guardado = this.armazenamento.guardarConflito?.(desteAparelho) ?? false;
    this.fila = [];
    this.armazenamento.guardarCopia?.(nuvem, this.revisaoConfirmada, false);
    this.avisos.planoMudouEmOutroAparelho(desteAparelho, guardado, semConfirmar);
    this.avisos.trocarPlano(nuvem);
    return false;
  }

  /** Começa a ouvir a nuvem. Devolve a função que desliga. */
  ligar(): () => void {
    const voltou = () => void this.subir();
    window.addEventListener("online", voltou);
    const desligar = this.armazenamento.observar((estado, revisao) => this.receber(estado, revisao));
    return () => {
      window.removeEventListener("online", voltou);
      desligar();
    };
  }

  /**
   * Outro aparelho gravou. Com a fila vazia a tela troca pelo plano dele; com fila, é o mesmo
   * conflito de uma gravação recusada, e a fila sobe sem esperar a janela.
   */
  private receber(estado: EstadoOutliers, revisao: Revisao): void {
    if (revisao <= this.revisaoConfirmada) return;
    if (this.gravando) {
      this.avisoEmEspera = { estado, revisao };
      return;
    }
    if (this.fila.length) {
      // o conflito pode ler o histórico: vai na vez, como uma gravação, e o aviso que ficou velho
      // enquanto esperava (uma gravação que já estava na corrente o superou) não conta mais
      void this.naVez(async () => {
        if (revisao > this.revisaoConfirmada && await this.conciliar(estado, revisao)) await this.gravarAFila();
      });
      return;
    }
    this.revisaoConfirmada = revisao;
    this.armazenamento.guardarCopia?.(estado, revisao, false);
    this.avisos.trocarPlano(estado);
  }
}
