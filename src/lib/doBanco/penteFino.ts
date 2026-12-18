// O PENTE FINO (Fase 4, nó T28; desenho de 14/12, §2.3; DEC-O-0019): uma sessão Claude na
// assinatura do dono, nunca API paga, lê o que a tela de regras exporta e escreve um arquivo
// de regras, que a mesma tela lê de volta. O roteiro da sessão e o esquema dos dois arquivos
// estão em docs/agents/pente-fino.md; o esquema executável é este módulo.

import type { EstadoOutliers, RegraDeClassificacao } from "@/types/outliers";
import { avulsasDo } from "@/lib/avulsas";
import { categoriasDoEstado } from "@/lib/categorias";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { contasDoEstado } from "@/lib/patrimonio";
import { normalizarDescricao, regrasDo } from "./decidir/regras";
import { entraNoMotor, ligacaoValida } from "./ligacoes";
import type { BrutoDoBanco, JanelaDoBanco } from "./tipos";

const MESES = 6;

/** O que se lê do servidor para exportar: 6 meses de transações; saldo nenhum além do de hoje, que nem sai. */
export function janelaDoPenteFino(hoje: string): JanelaDoBanco {
  const [ano, mes, dia] = hoje.split("-").map(Number);
  // no dia 31 o mês de 6 meses atrás pode não ter o dia: fica o último dele, sem transbordar
  const d = new Date(Date.UTC(ano, mes - 1 - MESES, 1));
  d.setUTCDate(Math.min(dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return { transacoesDesde: d.toISOString().slice(0, 10), recentesDesde: hoje };
}

/** `pente-fino-AAAA-MM-DD.json`: o que a sessão Claude lê. Sem saldo nem limite (DEC-O-0019). */
export interface ArquivoDoPenteFino {
  formato: "outliers-pente-fino";
  versao: 1;
  geradoEm: string;
  desde: string;
  categorias: string[];
  regras: { padrao: string; direcao: RegraDeClassificacao["direcao"]; categoria: string; origem: RegraDeClassificacao["origem"] }[];
  /** do banco, das contas ligadas; `instrumento` é o nome da conta ou do cartão no plano */
  transacoes: { data: string; descricao: string; valor: number; direcao: string; instrumento: string }[];
  /** os lançamentos que o dono já classificou, o exemplo que a sessão segue */
  lancamentos: { data: string; descricao: string; valor: number; categoria: string }[];
}

export function exportarParaPenteFino(estado: EstadoOutliers, bruto: BrutoDoBanco, hoje: string): ArquivoDoPenteFino {
  const desde = janelaDoPenteFino(hoje).transacoesDesde;
  const noPeriodo = (data: string) => data >= desde && data <= hoje;
  const nomeDe = (conta: string) => {
    const para = ligacaoValida(estado, conta)?.para;
    if (!para || !entraNoMotor(para)) return undefined;
    return para.tipo === "cartao" ? para.id : contasDoEstado(estado).find(c => c.id === para.id)!.nome;
  };
  const porData = <T extends { data: string }>(a: T, b: T) => a.data.localeCompare(b.data);
  return {
    formato: "outliers-pente-fino", versao: 1, geradoEm: hoje, desde,
    categorias: categoriasDoEstado(estado),
    regras: regrasDo(estado).map(r => ({ padrao: r.padrao, direcao: r.direcao, categoria: r.destino.categoria, origem: r.origem })),
    transacoes: bruto.transacoes.flatMap(t => {
      const instrumento = nomeDe(t.conta_id);
      return instrumento && t.descricao && !t.apagado_em && noPeriodo(t.data)
        ? [{ data: t.data, descricao: t.descricao, valor: t.valor, direcao: t.direcao, instrumento }] : [];
    }).sort(porData),
    lancamentos: avulsasDo(estado).flatMap(a => (a.descricao && a.categoria && a.categoria !== SEM_CATEGORIA && noPeriodo(a.data)
      ? [{ data: a.data, descricao: a.descricao, valor: a.valor, categoria: a.categoria }] : [])).sort(porData),
  };
}

const VERSAO = 1;

/**
 * O ARQUIVO DE REGRAS QUE A SESSÃO ESCREVEU (`regras-AAAA-MM-DD.json`), lido inteiro ou nada:
 * uma regra torta recusa o arquivo todo, com o motivo, para o dono nunca ver metade importada.
 * Categoria que o plano não tem é recusa, e não regra morta: a IA não inventa categoria.
 * Campos a mais são ignorados. Volta com a origem `pente-fino` e a hora desta leitura.
 */
export function lerArquivoDeRegras(estado: EstadoOutliers, texto: string, agora: string): { regras: RegraDeClassificacao[] } | { erro: string } {
  let lido: { formato?: unknown; versao?: unknown; regras?: unknown } | null;
  try {
    lido = JSON.parse(texto);
  } catch {
    return { erro: "O arquivo não é um JSON válido." };
  }
  if (lido?.formato !== "outliers-regras") return { erro: "Este não é um arquivo de regras do Settle: falta \"formato\": \"outliers-regras\"." };
  if (lido.versao !== VERSAO) return { erro: `Este arquivo de regras é da versão ${String(lido.versao)}, e o app lê a versão ${VERSAO}.` };
  if (!Array.isArray(lido.regras) || !lido.regras.length) return { erro: "O arquivo não traz nenhuma regra." };
  const categorias = new Set(categoriasDoEstado(estado));
  const regras: RegraDeClassificacao[] = [];
  for (const [i, r] of (lido.regras as { padrao?: unknown; direcao?: unknown; categoria?: unknown }[]).entries()) {
    const padrao = typeof r?.padrao === "string" ? normalizarDescricao(r.padrao) : "";
    const qual = `A regra ${i + 1} (${padrao})`;
    if (!padrao) return { erro: `A regra ${i + 1} não tem padrão: sem números e acentos, não sobrou texto.` };
    if (r.direcao !== "entrada" && r.direcao !== "saida") return { erro: `${qual} precisa da direção "entrada" ou "saida".` };
    if (typeof r.categoria !== "string" || !categorias.has(r.categoria)) return { erro: `${qual} aponta para ${JSON.stringify(r.categoria ?? "")}, que não é uma categoria do plano.` };
    const direcao = r.direcao;
    if (regras.some(x => x.padrao === padrao && x.direcao === direcao)) return { erro: `${qual} repete o padrão de outra regra na mesma direção.` };
    regras.push({ padrao, direcao, destino: { categoria: r.categoria }, origem: "pente-fino", criadaEm: agora });
  }
  return { regras };
}
