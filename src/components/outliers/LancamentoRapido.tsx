// O MIOLO DO LANÇAMENTO RÁPIDO: o formulário, a gravação e o feedback, sem opinião sobre
// onde isso aparece na tela.
//
// NASCEU DE UMA SEGUNDA CASA (13/08). Isto morava inteiro dentro do `QuickAdd`, que é o
// FAB, e servia bem enquanto havia um lugar só. Quando a janela de conferir fatura pediu o
// mesmo gesto por dentro (item «5» dele), a escolha era copiar as trinta linhas de gravação
// ou separá-las da moldura. Copiar seria duas verdades sobre LANÇAR DINHEIRO, divergindo no
// primeiro campo novo, e a guarda anti duplo-envio é justamente o tipo de detalhe que uma
// cópia esquece.
//
// O QUE ELE NÃO SABE é se está num popover, numa coluna ou numa gaveta. Quem monta a
// moldura decide; daqui saem só dois avisos: `aoMudarTipo`, para quem pinta o feixe vivo, e
// `aoRegistrar`, para quem precisa se fechar depois do salvar simples.
//
// REINICIAR É POR `key`, e não por prop: quem abre uma janela nova quer o formulário limpo,
// e trocar a `key` é o jeito do React de dizer exatamente isso, sem um efeito espiando
// abertura.

import { useEffect, useRef, useState } from "react";
import { useOutliers } from "@/contexts/OutliersContext";
import { GravacaoLancamento } from "@/lib/avulsas";
import { textoDeMoeda } from "@/lib/moeda";
import FormLancamento, { rotuloOnde } from "@/components/outliers/FormLancamento";
import { toast } from "@/components/ui/sonner";
import { TipoLinha } from "@/types/outliers";

/**
 * O que o aviso conta depois de gravar: o valor, o onde e o destino da data.
 *
 * Veio junto do miolo em 13/08, e não ficou no `QuickAdd`: é quem grava que precisa dele,
 * e deixá-lo lá faria este arquivo importar o FAB só para escrever um toast, fechando um
 * ciclo entre os dois.
 */
export function resumoDoLancamento(g: GravacaoLancamento): { titulo: string; destino: string } {
  const dados = g.forma === "plano"
    ? { valor: Object.values(g.linha.valores).find(v => v !== 0) ?? 0, onde: g.linha.onde }
    : { valor: g.avulsa.valor, onde: g.avulsa.onde };
  return {
    titulo: `R$ ${textoDeMoeda(dados.valor)} em ${rotuloOnde(dados.onde)}`,
    destino: g.forma === "plano"
      ? "ainda vai acontecer: fica te esperando"
      : "já entrou no extrato do mês",
  };
}

export function LancamentoRapido({ aoMudarTipo, aoRegistrar }: {
  /** o tipo corrente do formulário, para quem pinta o feixe de entrada/saída */
  aoMudarTipo?: (t: TipoLinha) => void;
  /** chamado depois do salvar SIMPLES, já com a celebração na tela; o "e novo" não chama */
  aoRegistrar?: () => void;
}) {
  const { salvarLancamento } = useOutliers();
  // micro-celebração magenta: pisca "registrado" e se apaga sozinha; quem hospeda pode
  // se fechar antes disso, mas não é obrigado a existir para o véu morrer
  const [celebrar, setCelebrar] = useState(0);
  // no modo metralhadora o feedback é um selo curto que some sozinho
  const [flash, setFlash] = useState(0);
  const enviando = useRef(false);
  const flashTimer = useRef<number | undefined>(undefined);
  const celebrarTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(flashTimer.current);
    window.clearTimeout(celebrarTimer.current);
  }, []);

  /** o registro comum aos dois gatilhos, com a guarda anti duplo-envio */
  const registrar = (g: GravacaoLancamento): boolean => {
    if (enviando.current) return false;
    enviando.current = true;
    salvarLancamento(g);
    return true;
  };

  const lancar = (g: GravacaoLancamento) => {
    if (!registrar(g)) return;
    setCelebrar(c => c + 1);
    const { titulo, destino } = resumoDoLancamento(g);
    toast.success(titulo, { description: destino });
    window.setTimeout(() => { enviando.current = false; aoRegistrar?.(); }, 320);
    // O VÉU TEM RELÓGIO PRÓPRIO (bug de 23/08): a celebração cobria o formulário e só
    // morria quando o hospedeiro se fechava via `aoRegistrar`. A coluna da conferência
    // não passava o callback, e o salvar simples virava um "carregando" eterno por cima
    // do formulário. Hospedeiro que se fecha desmonta antes e o timer é limpo; o que
    // ficar aberto recebe o formulário de volta sozinho.
    window.clearTimeout(celebrarTimer.current);
    celebrarTimer.current = window.setTimeout(() => setCelebrar(0), 900);
  };

  // o tiro do modo metralhadora: a moldura fica aberta, o toast encurta e sobe pro topo
  // da tela (o Toaster global vive embaixo, onde cobriria o formulário)
  const lancarENovo = (g: GravacaoLancamento): boolean => {
    if (!registrar(g)) return false;
    setFlash(f => f + 1);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(0), 700);
    const { titulo, destino } = resumoDoLancamento(g);
    toast.success(titulo, { description: destino, duration: 1500, position: "top-center" });
    window.setTimeout(() => { enviando.current = false; }, 160);
    return true;
  };

  return (
    <div className="relative">
      <FormLancamento
        aoMudarTipo={aoMudarTipo}
        aoSalvar={lancar}
        aoSalvarENovo={lancarENovo}
      />
      {celebrar > 0 && (
        <div key={`c${celebrar}`}
          className="animate-fade-in absolute inset-0 z-10 grid place-items-center"
          style={{ background: "hsl(var(--card-elevated) / 0.85)", backdropFilter: "blur(2px)" }}>
          <span className="font-display text-lg font-semibold text-accent2">✨ registrado</span>
        </div>
      )}
      {flash > 0 && (
        // o selo da rajada: não cobre o formulário nem rouba clique ou foco
        <div key={`f${flash}`} aria-hidden
          className="animate-fade-in pointer-events-none absolute inset-x-0 top-0 z-10 grid place-items-center">
          <span className="rounded-full px-3 py-1 font-display text-sm font-semibold text-accent2"
            style={{
              background: "hsl(var(--card-elevated) / 0.94)",
              boxShadow: "0 0 0 1px hsl(var(--accent2) / 0.3), 0 8px 20px -8px hsl(var(--accent2) / 0.35)",
            }}>
            ✨ registrado
          </span>
        </div>
      )}
    </div>
  );
}
