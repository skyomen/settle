// Exportação de arquivos do Settle: CSV do plano mensal e o gatilho de download.
// pt-BR de verdade: separador ";" e vírgula decimal, para o Excel abrir sem mexer nada.

import { EstadoOutliers } from "@/types/outliers";
// Imports de motor num arquivo de exportação, de olhos abertos: ninguém no motor
// importa `csv`, então nenhuma destas arestas cria ciclo. O bloco de conferência lê as
// MESMAS funções que o forecast usa, de propósito: memória de cálculo que sai de outra
// conta não confere nada.
import { escadaDeSaldos, mesLabel, resumoMes } from "@/lib/outliers";
import { faturaPrevista } from "@/lib/fechamento";
import { composicaoReservasNoMes } from "@/lib/ciclo";
import { distribuirAvulsas } from "@/lib/avulsas";
import { caixaTransferenciasNoMes, transferenciasDo } from "@/lib/transferencias";

const COLUNAS = ["mes", "entradas", "saidas", "sobra", "saldo"] as const;

export interface LinhaPlanoCSV {
  mes: string; entradas: number; saidas: number; sobra: number; saldo: number;
}

/** 1234.5 → "1234,50" (sem separador de milhar: quebraria o ";" do CSV). */
export function numCSV(v: number): string {
  return (Object.is(v, -0) ? 0 : v).toFixed(2).replace(".", ",");
}

/** Texto entre aspas só quando precisa (";", aspas ou quebra de linha). */
export function textoCSV(s: string): string {
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV completo do plano: cabeçalho + uma linha por mês do horizonte. */
export function planoCSV(linhas: LinhaPlanoCSV[]): string {
  const corpo = linhas.map(l => [
    textoCSV(l.mes), numCSV(l.entradas), numCSV(l.saidas), numCSV(l.sobra), numCSV(l.saldo),
  ].join(";"));
  return [COLUNAS.join(";"), ...corpo].join("\r\n") + "\r\n";
}

/**
 * Memória do caixa por competência. Saída total é linhas efetivas + avulsas +
 * ajustes financeiros de saída + diferença da fatura paga + reservas temporais.
 * Fatura é detalhe das compras, nunca saída adicional. Cada budget explica seu
 * teto, comprometimento da janela, ciclo, pagamento, status e residual canônico.
 * Janela encerrada não reabre reserva; cadastro calendário permanece calendário.
 * Crédito de lançamento integra entradas; justificativa não integra dinheiro.
 */
export function conferenciaCSV(estado: EstadoOutliers): string {
  const escada = escadaDeSaldos(estado);
  const transferencias = transferenciasDo(estado).slice().sort((a, b) =>
    a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
  const linhas: string[] = ["Conferência", "mes;campo;detalhe;valor"];
  for (let mi = 0; mi < estado.config.totalMeses; mi++) {
    const r = resumoMes(estado, mi);
    const mes = textoCSV(mesLabel(estado, mi));
    const linha = (campo: string, detalhe: string, v: number) =>
      linhas.push([mes, textoCSV(campo), textoCSV(detalhe), numCSV(v)].join(";"));
    const reservas = composicaoReservasNoMes(estado, mi);
    const somaReservas = reservas.reduce((s, x) => s + x.valor, 0);
    const ajustesSaida = (estado.execucoes?.[mi]?.ajustes ?? []).reduce((s, a) =>
      s + (a.tipo === "lancamento" ? Math.max(-a.valor, 0) : 0), 0);
    // Categoria não identifica mais a forma de entrada. A memória de cálculo precisa
    // somar os registros, senão uma avulsa classificada seria chamada de saída do plano.
    const avulsasDoMes = distribuirAvulsas(estado)
      .reduce((s, d) => s + (d.mesAlvo === mi ? d.avulsa.valor : 0), 0);
    linha("entradas", "", r.ent);
    linha("saidas de plano", "", r.sai - avulsasDoMes - somaReservas - r.ajusteFatura - ajustesSaida);
    linha("avulsas", "", avulsasDoMes);
    if (ajustesSaida) linha("ajustes de lançamento", "débitos registrados sem data", ajustesSaida);
    linha("ajuste de fatura", "pago menos previsto", r.ajusteFatura);
    for (const c of estado.cartoes) {
      const fatura = faturaPrevista(estado, mi, c.nome);
      if (fatura) linha("fatura", c.nome, fatura);
    }
    for (const reserva of reservas) {
      const { budget: b } = reserva;
      linha("reserva", `${b.nome}: teto`, reserva.teto);
      linha("reserva", `${b.nome}: comprometido no ciclo`, reserva.comprometido);
      linha("reserva", `${b.nome}: janela ${reserva.janela.rotulo}; ciclo ${mesLabel(estado, reserva.cicloMi)}; pagamento ${mesLabel(estado, reserva.mesCaixa)}; ${reserva.status}`, reserva.valor);
      linha("reserva", `${b.nome}: reserva final`, reserva.valor);
    }
    linha("saidas totais", `plano + avulsas${ajustesSaida ? " + ajustes de lançamento" : ""} + ajuste de fatura + reservas finais; faturas são detalhe`, r.sai);
    linha("repasses entram", "", r.repEntra);
    linha("repasses saem", "", r.repSai);
    linha("sobra", "", r.sobra);
    linha("saldo", "", escada[mi]);
    if (transferencias.length) {
      linha("transferências de/para investimentos (delta do caixa)", "projeção; não é receita nem despesa",
        caixaTransferenciasNoMes(estado, mi, true));
    }
  }
  if (transferencias.length) {
    const nomeConta = (id: string) => estado.contas?.find(c => c.id === id)?.nome ?? id;
    linhas.push("", "Transferências", "id;data;origem;destino;descrição;valor");
    for (const t of transferencias) {
      linhas.push([textoCSV(t.id), textoCSV(t.data), textoCSV(nomeConta(t.contaOrigem)),
        textoCSV(nomeConta(t.contaDestino)), textoCSV(t.descricao ?? ""), numCSV(t.valor)].join(";"));
    }
  }
  return linhas.join("\r\n") + "\r\n";
}

/** U+FEFF montado em código: literal no fonte vira "irregular whitespace" no lint. */
const BOM = String.fromCharCode(0xfeff);

/**
 * Dispara o download de um arquivo gerado na memória. Aceita texto (CSV, JSON) e
 * binário (o ArrayBuffer do .xlsx): um caminho só de download para todo export.
 * O BOM só entra em texto (é o que faz o Excel ler UTF-8 e não quebrar os acentos);
 * em binário ele corromperia o arquivo, e o tipo já diz quem é quem.
 */
export function baixarArquivo(nome: string, conteudo: string | ArrayBuffer, tipo: string): void {
  const comBom = typeof conteudo === "string" && tipo.startsWith("text/") ? BOM + conteudo : conteudo;
  const url = URL.createObjectURL(new Blob([comBom], { type: tipo }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
