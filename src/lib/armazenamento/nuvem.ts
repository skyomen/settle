// O PLANO NA NUVEM (Fase 2; ADR-0005, ADR-0006, DEC-O-0015): uma linha de `planos` por
// login, lida pela consulta e gravada só pela salvar_plano (supabase/migrations). Cada
// aparelho guarda uma CÓPIA do plano por login, para abrir sem rede e para não perder o
// que foi lançado offline.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { EstadoOutliers } from "@/types/outliers";
import type { Armazenamento, Carregado, ResultadoSalvar, Revisao } from "@/lib/armazenamento/tipos";
import { validar } from "@/lib/armazenamento/validar";

/** Só o que o armazenamento usa do cliente da nuvem: é o que o teste troca por um falso. */
export type ClienteDaNuvem = Pick<SupabaseClient, "from" | "rpc" | "channel" | "removeChannel">;

/** A cópia deste aparelho: o plano, a revisão de onde ele parte e, se a nuvem ainda não o tem, a marca. */
interface Copia { estado: unknown; revisao: Revisao; pendente?: true }

const chaveDaCopia = (dono: string) => `outliers-copia-${dono}`;

/**
 * NO SAIR, o plano não fica em claro neste aparelho (computador compartilhado): a cópia que a
 * nuvem já tem vai embora. A pendente fica, porque só ela tem o que não subiu, e sobe na próxima
 * entrada deste login.
 */
export function esquecerCopia(dono: string): void {
  try {
    if (!JSON.parse(localStorage.getItem(chaveDaCopia(dono)) ?? "{}").pendente) localStorage.removeItem(chaveDaCopia(dono));
  } catch { /* a cópia que não abre fica como está: pode ser a única com o que não subiu */ }
}

/** Cada assinatura num canal próprio: o cliente devolve o canal existente de mesmo nome, já inscrito. */
let assinaturas = 0;

export class ArmazenamentoNuvem implements Armazenamento {
  /** A revisão mais nova que este aparelho sabe que a nuvem tem. Aviso que não passa dela é eco ou atraso. */
  private conhecida: Revisao = 0;
  /** A gravação em andamento: o aviso que chega durante ela só é julgado depois dela. */
  private gravando: Promise<unknown> | null = null;
  /**
   * O último plano que ESTA instância escreveu na cópia (ou com que abriu), e o texto exato: a
   * cópia é do login, e não da aba, e o texto diz se quem a escreveu por último foi outra aba.
   */
  private ultimaCopia: { estado: EstadoOutliers; texto: string } | null = null;
  /**
   * POR LOGIN, E NUNCA `outliers-v4`: aquela chave é o plano local da 4599, que segue sagrado
   * até a troca (ADR-0006, DEC-O-0016). Dois logins no mesmo navegador, duas cópias.
   */
  private readonly chave: string;

  constructor(private readonly cliente: ClienteDaNuvem, private readonly dono: string) {
    this.chave = chaveDaCopia(dono);
  }

  /**
   * A nuvem primeiro; sem rede, a cópia. Nada é apagado aqui: o plano que o app não abre volta
   * como `ilegivel`, e a cópia e a linha da nuvem ficam como estavam.
   */
  async carregar(): Promise<Carregado> {
    const copia = this.lerCopia();
    // O QUE FICOU SEM SUBIR ABRE PRIMEIRO, marcado: ler a nuvem por cima apagaria da vista o que
    // foi lançado offline. Quem abre sobe a cópia, e a trava da revisão acusa se outro aparelho
    // gravou nesse meio tempo.
    // O aparelho que sabe estar offline também abre pela cópia: perguntar à nuvem seria
    // esperar a renovação do token tentar por até 30 s (cliente.ts), com a tela parada.
    if (copia && (copia.pendente || !navigator.onLine)) return this.daCopia(copia);
    // A REDE QUE DIZ QUE ESTÁ E NÃO RESPONDE (wi-fi sem internet): com cópia, ela abre depois de
    // um prazo curto, e o observar confere a nuvem ao entrar no canal. Sem cópia, espera.
    let prazo: ReturnType<typeof setTimeout> | undefined;
    const lido = copia
      ? await Promise.race([this.lerNuvem(), new Promise<null>(r => { prazo = setTimeout(() => r(null), PRAZO_DA_LEITURA_MS); })])
      : await this.lerNuvem();
    clearTimeout(prazo);
    if (!lido) return copia ? this.daCopia(copia) : { tipo: "ilegivel", motivo: "Sem internet, e este aparelho ainda não tem uma cópia do plano." };
    if (lido.tipo === "plano") {
      this.conhecida = lido.revisao;
      this.escreverCopia({ estado: lido.estado, revisao: lido.revisao });
    }
    return lido;
  }

  salvar(estado: EstadoOutliers, revisaoEsperada: Revisao): Promise<ResultadoSalvar> {
    // marcada ANTES da chamada: o aviso da própria gravação pode chegar antes da resposta dela
    let terminou!: () => void;
    this.gravando = new Promise<void>(r => { terminou = r; });
    return this.gravar(estado, revisaoEsperada).finally(terminou);
  }

  private async gravar(estado: EstadoOutliers, revisaoEsperada: Revisao): Promise<ResultadoSalvar> {
    // A CÓPIA PRIMEIRO: se a rede cair no meio, o que foi lançado continua neste aparelho, e
    // a marca diz de que revisão ele parte para a próxima abertura subir o que ficou
    const guardou = this.escreverCopia({ estado, revisao: revisaoEsperada, pendente: true });
    // offline declarado nem chama: a chamada esperaria a renovação do token, até 30 s
    const resposta = navigator.onLine
      ? await this.cliente.rpc("salvar_plano", { estado, revisao_esperada: revisaoEsperada })
      : null;
    // ENVIADA E SEM RESPOSTA: o status 0 (o fetch que lançou, postgrest-js) e o 5xx do caminho podem
    // ter vindo depois do commit. O 5xx com código veio do PostgREST, que desfez a transação: recusa
    // certa. A sincronização confere no histórico antes de reaplicar o incerto.
    const incerta = resposta && (resposta.status === 0 || (resposta.status >= 500 && !resposta.error?.code))
      ? { incerta: true as const } : {};
    // status 0 é o fetch que lançou (postgrest-js): a rede, e não a nuvem, falhou
    if (!resposta || resposta.status === 0) {
      return guardou ? { tipo: "pendente", revisaoEsperada, ...incerta } : { tipo: "erro", mensagem: NEM_AQUI_NEM_LA, ...incerta };
    }
    if (resposta.error) {
      // a mensagem do servidor fica de fora: ela pode trazer pedaço do plano (ADR-0005)
      return { tipo: "erro", mensagem: guardou ? RECADOS[resposta.error.code] ?? RECADO_GERAL : NEM_AQUI_NEM_LA, ...incerta };
    }
    const { data } = resposta;
    this.conhecida = Number(data.revisao);
    if (data.tipo === "salvo") {
      // só tira a marca se a cópia ainda for o plano que subiu: o que veio depois segue pendente,
      // e pendente a partir da revisão nova, que é de onde ele parte agora
      const ultima = this.ultimaCopia;
      if (ultima) this.escreverCopia({ estado: ultima.estado, revisao: this.conhecida, ...(ultima.estado !== estado && { pendente: true as const }) });
      return { tipo: "salvo", revisao: this.conhecida };
    }
    // estado nulo é "não há plano lá" (revisão 0): o app decide o que fazer, não há o que validar
    if (data.estado === null) return { tipo: "conflito", estado: null, revisao: this.conhecida };
    // o que a nuvem tem entra no app como qualquer plano: pela porta do validar
    const v = validar(data.estado);
    return v.ok
      ? { tipo: "conflito", estado: v.estado!, revisao: this.conhecida }
      : { tipo: "erro", mensagem: "O plano guardado na nuvem não pôde ser lido, e nada foi gravado por cima dele. Suas alterações seguem neste aparelho." };
  }

  /**
   * O EVENTO É SÓ SINAL (comentário no fim da migração): acima de 1.024 KB o realtime perde o
   * estado, e DELETE não passa pela RLS. Por isso só INSERT e UPDATE da linha deste login, e o
   * plano novo vem pela consulta, pela mesma porta do validar.
   */
  observar(aoMudar: (estado: EstadoOutliers, revisao: Revisao) => void): () => void {
    /** Sem revisão do aviso, confere sempre: é a entrada no canal. */
    const conferir = async (revisaoDoAviso = Infinity) => {
      // a própria gravação também avisa, às vezes antes de a resposta dela chegar: só depois
      // dela dá para saber se a revisão do aviso é a nossa
      await this.gravando;
      if (revisaoDoAviso <= this.conhecida) return;
      const lido = await this.lerNuvem();
      if (lido?.tipo !== "plano" || lido.revisao <= this.conhecida) return;
      this.conhecida = lido.revisao;
      aoMudar(lido.estado, lido.revisao);
    };
    const aoEvento = (p: unknown) => void conferir(Number((p as { new: { revisao: number } }).new.revisao));
    const filtro = { schema: "public", table: "planos", filter: `dono=eq.${this.dono}` };
    const canal = this.cliente.channel(`planos:${this.dono}:${++assinaturas}`)
      .on("postgres_changes", { event: "INSERT", ...filtro }, aoEvento)
      .on("postgres_changes", { event: "UPDATE", ...filtro }, aoEvento)
      // O REALTIME NÃO REPETE O QUE NINGUÉM OUVIU: o que outro aparelho gravou entre a leitura
      // e a assinatura, ou com a rede caída (o canal reentra sozinho), só aparece conferindo
      .subscribe(status => { if (status === "SUBSCRIBED") void conferir(); });
    return () => { void this.cliente.removeChannel(canal); };
  }

  guardarCopia(estado: EstadoOutliers, revisao: Revisao, pendente: boolean): void {
    this.escreverCopia({ estado, revisao, ...(pendente && { pendente: true as const }) });
  }

  guardarConflito(estado: EstadoOutliers): boolean {
    // uma chave por conflito, com a hora: o segundo nunca apaga o primeiro
    try {
      localStorage.setItem(`outliers-conflito-${this.dono}-${new Date().toISOString()}`, JSON.stringify(estado));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * A REVISÃO QUE JÁ SAIU DA LINHA: a salvar_plano empurra o estado anterior para o histórico
   * com a revisão que ele tinha. Sem resposta, sem a revisão (a poda guarda 50) ou com um plano
   * que o app não abre, null: quem pergunta não adivinha.
   */
  async lerRevisao(revisao: Revisao): Promise<EstadoOutliers | null> {
    const { data } = await this.cliente.from("planos_historico").select("estado").eq("dono", this.dono).eq("revisao", revisao).maybeSingle();
    const v = validar(data?.estado);
    return v.ok ? v.estado! : null;
  }

  /** A linha deste login, já pela porta do validar; null quando a nuvem não respondeu. */
  private async lerNuvem(): Promise<Carregado | null> {
    const { data, error } = await this.cliente.from("planos").select("estado, revisao").eq("dono", this.dono).maybeSingle();
    if (error) return null;
    if (!data) return { tipo: "vazio" };
    const v = validar(data.estado);
    return v.ok ? { tipo: "plano", estado: v.estado!, revisao: Number(data.revisao) } : { tipo: "ilegivel", motivo: v.erro!, revisao: Number(data.revisao) };
  }

  /** A cópia que não abre é como cópia nenhuma: a nuvem tem o plano, e a próxima leitura a refaz. */
  private lerCopia(): Copia | null {
    try {
      return JSON.parse(localStorage.getItem(this.chave) ?? "null");
    } catch {
      return null;
    }
  }

  private daCopia(copia: Copia): Carregado {
    const v = validar(copia.estado);
    if (!v.ok) {
      // ILEGÍVEL CAI NO ONBOARDING, que grava a cópia: a que tem o que não subiu sai da frente antes
      if (copia.pendente) {
        try {
          localStorage.setItem(`${this.chave}-ilegivel-${new Date().toISOString()}`, localStorage.getItem(this.chave)!);
          localStorage.removeItem(this.chave);
        } catch { /* sem lugar para mudá-la, fica onde está */ }
      }
      return { tipo: "ilegivel", motivo: v.erro! };
    }
    this.conhecida = copia.revisao;
    // a cópia com que esta aba abriu é dela: o que estava pendente nela vai para a fila daqui
    this.ultimaCopia = { estado: v.estado!, texto: JSON.stringify(copia) };
    return { tipo: "plano", estado: v.estado!, revisao: copia.revisao, ...(copia.pendente && { pendente: true }) };
  }

  /**
   * Diz se guardou: o navegador sem lugar recusa, e quem grava precisa saber. TODA escrita da
   * cópia passa por aqui.
   *
   * A PENDENTE DE OUTRA ABA (a cópia é do login, e não da aba) é o único lugar do que ela lançou e
   * não subiu. A cópia sem marca não passa por cima dela, porque a nuvem já tem o que ela levaria
   * e a próxima abertura sobe a pendente. A pendente desta aba passa, e antes a muda intacta para
   * uma chave própria, como a ilegível.
   */
  private escreverCopia(copia: Copia & { estado: EstadoOutliers }): boolean {
    try {
      const atual = localStorage.getItem(this.chave);
      if (atual !== this.ultimaCopia?.texto && this.lerCopia()?.pendente) {
        if (!copia.pendente) return true;
        localStorage.setItem(`${this.chave}-pendente-${new Date().toISOString()}`, atual!);
      }
      const texto = JSON.stringify(copia);
      localStorage.setItem(this.chave, texto);
      this.ultimaCopia = { estado: copia.estado, texto };
      return true;
    } catch {
      return false;
    }
  }
}

/** Quanto a abertura espera a nuvem quando há cópia para abrir no lugar dela. */
const PRAZO_DA_LEITURA_MS = 5_000;

const RECADO_GERAL = "Não deu para gravar o plano na nuvem agora. Suas alterações seguem neste aparelho.";
const NEM_AQUI_NEM_LA = "Suas últimas alterações estão abertas nesta tela, mas não foram salvas neste aparelho nem na nuvem. Baixe uma cópia antes de sair.";

/**
 * As duas recusas que o plano pode provocar sozinho (dívida registrada no commit do banco):
 * o teto de 2 MB da salvar_plano e o caractere que o Postgres não guarda em jsonb.
 */
const RECADOS: Record<string, string> = {
  "54000": "O plano passou do tamanho que a nuvem aceita e não foi gravado lá. Suas alterações seguem neste aparelho.",
  "22P05": "O plano tem um caractere que a nuvem não aceita e não foi gravado lá. Suas alterações seguem neste aparelho.",
};
