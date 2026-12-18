// O MOTOR DO BANCO (Fase 4, desenho de 14/12, §2.1): funções puras, sem rede e sem React,
// que leem o bruto do banco contra o plano. Tudo o que a tela mostra sai de `lerDoBanco`;
// o que muda o plano passa por `ligar`, `aplicarDoBanco`, `responderPergunta`, `marcarVisto` e
// pelas regras (`gravarRegra`, `apagarRegra`, `aprenderComACorrecao`, `importarRegras`).

import type { EstadoOutliers } from "@/types/outliers";
import { mesFechado } from "@/lib/fechamento";
import * as motor from "./aplicar";
import type { AvisoDoBanco, NovoDoBanco, PerguntaDoBanco } from "./aplicar";
import { compararSaldos, type ComparacaoDeSaldo } from "./saldos";
import type { OrigemDaConta } from "./ligacoes";
import type { BrutoDoBanco, JanelaDoBanco } from "./tipos";

export { bancoDaOrigem, descricaoDaOrigem, destinoDoSaldo, instrumentoManual, ligacaoValida, ligar, ligarAutomaticamente, opcoesDeLigacao, origensDoBruto, proporLigacoes } from "./ligacoes";
export type { OpcaoDeLigacao, OrigemDaConta, PropostaDeLigacao } from "./ligacoes";
export type { ComparacaoDeSaldo, SaldoDaOrigem } from "./saldos";
export { faturaFechadaDoBanco } from "./saldos";
export { casarComLancado, TOLERANCIA_DO_BANCO } from "./vinculo";
export type { Casamento } from "./vinculo";
export { apagarRegra, aplicarDoBanco, aprenderComACorrecao, desfazerDoBanco, gravarRegra, importarRegras, marcarVisto, responderPergunta } from "./aplicar";
export { normalizarDescricao, previaDaImportacao, regrasDo } from "./decidir/regras";
export { exportarParaPenteFino, janelaDoPenteFino, lerArquivoDeRegras } from "./penteFino";
export type { ArquivoDoPenteFino } from "./penteFino";
export type { PreviaDaImportacao, RegraEmConflito } from "./decidir/regras";
export type { AvisoDoBanco, NovoDoBanco, PerguntaDoBanco, RespostaDoBanco } from "./aplicar";

/**
 * O MOTOR SÓ VAI PARA ONDE PODE HAVER BANCO. O build padrão (o da 4599) é o modo local, que
 * nunca lê bruto: o Vite troca o MODE por "production", o Rollup apaga o ramo e o motor nem
 * é gerado, o mesmo recurso do `main.tsx`. Testes, dev e o build da nuvem o têm. Quem aplica
 * passa por aqui; as funções soltas exportadas acima servem aos testes.
 */
/* v8 ignore next */
export const motorDoBanco = import.meta.env.MODE === "production" ? null : motor;

export interface LeituraDoBanco {
  /** por destino do plano: a soma dos bancos ligados a ele, o plano e a diferença */
  saldos: ComparacaoDeSaldo[];
  /** as contas do banco que o dono ainda não ligou a nada */
  semLigacao: OrigemDaConta[];
  /** "hoje às 23:04" ou "em 10/12 às 23:04"; ausente antes da primeira leitura do servidor */
  atualizado?: string;
  /** o empate entre lançamentos do plano (DEC-O-0019) e o "De quem é este Pix?" (DEC-O-0023) */
  perguntas: PerguntaDoBanco[];
  /** mês fechado e o que a aplicação recusou */
  avisos: AvisoDoBanco[];
  /** o que entrou sozinho e o dono ainda não viu */
  novos: NovoDoBanco[];
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Quando o servidor leu os bancos pela última vez, no relógio do aparelho. */
function quandoLeu(bruto: BrutoDoBanco, hoje: string): string | undefined {
  const ultimo = bruto.itens.map(i => i.lido_em).filter((x): x is string => !!x).sort().at(-1);
  if (!ultimo) return undefined;
  const d = new Date(ultimo);
  const hora = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
  const dia = `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
  return dia === hoje ? `hoje às ${hora}` : `em ${dia.slice(8)}/${dia.slice(5, 7)} às ${hora}`;
}

/** O que o bloco "Do banco" mostra: os saldos lado a lado e o que as transações viraram. */
export function lerDoBanco(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): LeituraDoBanco {
  const atualizado = quandoLeu(bruto, hoje);
  /* v8 ignore next */
  const transacoes = motorDoBanco ? motorDoBanco.lerTransacoes(estado, bruto, hoje) : { perguntas: [], avisos: [], novos: [] };
  return { ...compararSaldos(estado, bruto, hoje), ...(atualizado ? { atualizado } : {}), ...transacoes };
}

const DIAS_RECENTES = 40;

/**
 * A JANELA DO QUE SE LÊ (§1.7): as transações desde o 1º dia do mês anterior ao primeiro
 * mês aberto do plano, mais as criadas nos últimos 40 dias (as que chegam atrasadas viram
 * aviso), e os saldos dos últimos 40 dias. Mês fechado não recebe nada, então ler além dele
 * seria trazer do servidor o que o motor só vai descartar.
 */
export function janelaDoBanco(estado: EstadoOutliers, hoje: string): JanelaDoBanco {
  let mi = 0;
  while (mi < estado.config.totalMeses - 1 && mesFechado(estado, mi)) mi++;
  const { ano, mes } = estado.config.mesZero;
  const absoluto = ano * 12 + mes - 1 + mi - 1;
  const transacoesDesde = `${Math.floor(absoluto / 12)}-${String((absoluto % 12) + 1).padStart(2, "0")}-01`;
  const recentes = new Date(`${hoje}T12:00:00Z`);
  recentes.setUTCDate(recentes.getUTCDate() - DIAS_RECENTES);
  return { transacoesDesde, recentesDesde: recentes.toISOString().slice(0, 10) };
}
