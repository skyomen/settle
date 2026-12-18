// O BRUTO DO BANCO COMO O APP O LÊ (Fase 4, desenho de 14/12, §1.2 e §1.7): um espelho das
// tabelas `pluggy_*` do servidor, linha por linha e com os nomes das colunas, sem a coluna
// `dono` (a RLS já só devolve as do login). Os nomes ficam iguais aos do banco de propósito:
// um segundo vocabulário aqui seria uma tradução a mais para manter em dia com a migração.
//
// O servidor só guarda o que a conexão entregou; quem decide o que isso vira no plano é o
// motor (`src/lib/doBanco`), no aparelho do dono.

/** `pluggy_titulares`: quem conectou o próprio banco (o dono e um familiar); no máximo 2 por login. */
export interface TitularDoBanco {
  id: string;
  nome: string;
}

/** `pluggy_itens`: uma conexão, um banco. */
export interface ItemDoBanco {
  item_id: string;
  titular_id: string;
  /** o nome do banco como a conexão o chama */
  banco: string;
  situacao: string;
  /** código, nunca mensagem nem valor */
  erro: string | null;
  consentimento_ate: string | null;
  /** quando o servidor leu este banco pela última vez (instante ISO) */
  lido_em: string | null;
  /** quando o item entrou (instante ISO; M9): a tentativa sem conta fica "conectando" por 1 hora */
  criado_em?: string;
}

export type TipoDeContaDoBanco = "conta" | "cartao" | "investimento";

/** `pluggy_contas`: conta corrente, cartão ou a conta sintética dos investimentos de um item. */
export interface ContaDoBanco {
  id: string;
  item_id: string;
  tipo: TipoDeContaDoBanco;
  subtipo: string | null;
  nome: string;
  /** os 4 últimos dígitos */
  final: string | null;
  moeda: string;
  limite: number | null;
}

/** `pluggy_saldos`: o saldo do dia (de Brasília); a última leitura do dia vence. */
export interface SaldoDoBanco {
  conta_id: string;
  dia: string;
  /** na conta, o disponível; no cartão, o saldo da fatura aberta */
  saldo: number;
  limite_disponivel: number | null;
  lido_em: string;
}

/** `pluggy_transacoes`. O corte 1 só as lê; quem as aplica é o motor do corte 3. */
export interface TransacaoDoBanco {
  id: string;
  item_id: string;
  conta_id: string;
  data: string;
  descricao: string | null;
  descricao_bruta: string | null;
  /** sempre positivo: quem diz o sentido é `direcao` */
  valor: number;
  direcao: string;
  situacao: string;
  parcela: number | null;
  parcelas: number | null;
  data_compra: string | null;
  fatura_id: string | null;
  provider_id: string | null;
  criado_pluggy: string;
  atualizado_pluggy: string | null;
  apagado_em: string | null;
}

/** `pluggy_faturas`: só as fechadas ou vencidas; a aberta o banco não entrega. */
export interface FaturaDoBanco {
  id: string;
  conta_id: string;
  fechamento: string | null;
  vencimento: string;
  total: number;
  minimo: number | null;
}

export interface BrutoDoBanco {
  titulares: TitularDoBanco[];
  itens: ItemDoBanco[];
  contas: ContaDoBanco[];
  saldos: SaldoDoBanco[];
  transacoes: TransacaoDoBanco[];
  faturas: FaturaDoBanco[];
}

/**
 * O QUE SE LÊ DO BRUTO (§1.7): as transações com `data` desde `transacoesDesde` ou criadas
 * na conexão desde `recentesDesde` (as atrasadas, que viram aviso), e os saldos desde
 * `recentesDesde`. Datas civis AAAA-MM-DD; quem as calcula é `janelaDoBanco`.
 */
export interface JanelaDoBanco {
  transacoesDesde: string;
  recentesDesde: string;
}

/**
 * A COSTURA DO BANCO, irmã do `Armazenamento`: o app só fala com o bruto por aqui. No modo
 * local não há fonte e nada da Fase 4 aparece; na nuvem o adaptador é o `BancoDaNuvem`.
 */
export interface FonteDoBanco {
  ler(janela: JanelaDoBanco): Promise<BrutoDoBanco>;
  /** pede ao servidor uma leitura nova dos bancos agora (o botão Atualizar) */
  atualizar(): Promise<void>;
}
