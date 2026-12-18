// A FOLHA DE LIGAÇÃO (Fase 4, corte 1): uma linha por conta que o banco entregou, já com a
// proposta do app (`proporLigacoes`). Tocar numa linha troca a escolha no lugar, dentro da
// mesma folha (duas camadas modais empilhadas é o que a FolhaDoItem evita); "Confirmar
// ligações" grava todas de uma vez. O app propõe, o dono confirma uma vez (DEC-O-0015).
//
// SÓ O SALDO (M8): a conta corrente da corretora pode só somar o saldo numa conta de
// investimento; a opção diz isso no nome e avisa que as transações dela não entram.

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  bancoDaOrigem, descricaoDaOrigem, destinoDoSaldo, opcoesDeLigacao, proporLigacoes, type OpcaoDeLigacao, type OrigemDaConta,
} from "@/lib/doBanco";
import type { DestinoDaLigacao } from "@/types/outliers";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { corDaMarca, SeloComDisco } from "@/components/outliers/logosBancos";
import { cn } from "@/lib/utils";

export function SeloDaOrigem({ origem, tamanho = 36 }: { origem: OrigemDaConta; tamanho?: number }) {
  return <SeloComDisco nome={origem.banco || "?"} tamanho={tamanho} cor={corDaMarca(origem.banco)} />;
}

const rotuloDaOpcao = (op: OpcaoDeLigacao) => (op.para.tipo === "saldo" ? `${op.nome}, só o saldo` : op.nome);

export function FolhaDeLigacao({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const { estado, doBanco, ligarContas } = useOutliers();
  const bruto = doBanco?.bruto;
  const propostas = useMemo(() => (bruto ? proporLigacoes(estado, bruto) : []), [estado, bruto]);
  // só o que o dono trocou nesta abertura; o resto é a proposta (ou a ligação que já existe)
  const [trocas, setTrocas] = useState<Record<string, DestinoDaLigacao>>({});
  const [escolhendo, setEscolhendo] = useState<string | null>(null);

  const fechar = () => {
    setTrocas({});
    setEscolhendo(null);
    aoFechar();
  };
  const destino = (id: string) => trocas[id] ?? propostas.find(p => p.origem.conta.id === id)?.para;
  const nomeDoDestino = (o: OrigemDaConta) => {
    const d = destino(o.conta.id);
    if (!d) return undefined;
    if (d.tipo === "ignorar") return "Não acompanhar";
    return opcoesDeLigacao(estado, o.conta).find(op => op.para.tipo === d.tipo && op.para.id === d.id)?.nome;
  };
  const escolhidas = propostas.flatMap(p => {
    const para = destino(p.origem.conta.id);
    return para ? [{ contaDoBanco: p.origem.conta.id, para }] : [];
  });
  const emEscolha = propostas.find(p => p.origem.conta.id === escolhendo)?.origem;

  if (emEscolha) {
    const atual = destino(emEscolha.conta.id);
    const opcoes = opcoesDeLigacao(estado, emEscolha.conta);
    // duas contas do banco no mesmo destino SOMAM (DEC-O-0020): não é conflito, a tela só diz com
    // quem; só o saldo soma no mesmo lugar que a conta de investimento
    const somaCom = (para: OpcaoDeLigacao["para"]) => {
      const alvo = destinoDoSaldo(para)!;
      return propostas.map(p => p.origem).filter(o => {
        const d = o.conta.id !== emEscolha.conta.id && destino(o.conta.id);
        const soma = d && destinoDoSaldo(d);
        return soma && soma.tipo === alvo.tipo && soma.id === alvo.id;
      });
    };
    const escolher = (para: DestinoDaLigacao) => {
      setTrocas(t => ({ ...t, [emEscolha.conta.id]: para }));
      setEscolhendo(null);
    };
    const opcao = (para: DestinoDaLigacao, rotulo: string) => {
      const outras = para.tipo === "ignorar" ? [] : somaCom(para);
      const marcada = !!atual && atual.tipo === para.tipo && (para.tipo === "ignorar" || (atual.tipo !== "ignorar" && atual.id === para.id));
      return (
        <button key={para.tipo === "ignorar" ? "ignorar" : `${para.tipo}:${para.id}`} type="button" role="radio" aria-checked={marcada}
          onClick={() => escolher(para)}
          className={cn("pressionavel flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left text-[15px]",
            "border-t border-border first:border-t-0")}>
          <span className="min-w-0 flex-1 break-words">
            {rotulo}
            {outras.length > 0 && (
              <span className="block txt-micro text-muted-foreground">
                soma com {outras.map(bancoDaOrigem).join(" e ")}
              </span>
            )}
            {para.tipo === "saldo" && (
              <span className="block txt-micro text-muted-foreground">as transações desta conta não entram no plano</span>
            )}
          </span>
          {marcada && <Check size={18} strokeWidth={2.25} className="shrink-0 text-[hsl(var(--primary-ink))]" aria-hidden />}
        </button>
      );
    };
    return (
      <FolhaDoItem aberta={aberta} aoFechar={fechar} titulo={emEscolha.banco || "Banco"}
        sub={descricaoDaOrigem(emEscolha)} visual={<SeloDaOrigem origem={emEscolha} />}>
        <p className="mb-2.5 txt-corpo text-muted-foreground">
          {emEscolha.conta.tipo === "cartao" ? "Qual cartão do plano é este?" : "Qual conta do plano é esta?"}
        </p>
        <div role="radiogroup" aria-label="Ligar a" className="overflow-hidden rounded-[18px] border border-border bg-card">
          {opcoes.map(op => opcao(op.para, rotuloDaOpcao(op)))}
          {opcao({ tipo: "ignorar" }, "Não acompanhar esta conta")}
        </div>
        {opcoes.length === 0 && (
          <p className="mt-2.5 txt-micro text-muted-foreground">
            {emEscolha.conta.tipo === "cartao"
              ? "O plano ainda não tem cartão para ligar. Cadastre em Contas e Cartões."
              : "O plano ainda não tem conta deste tipo para ligar. Cadastre no Patrimônio."}
          </p>
        )}
        <button type="button" onClick={() => setEscolhendo(null)}
          className="mt-3 inline-flex min-h-11 items-center gap-1 txt-corpo font-medium text-[hsl(var(--primary-ink))]">
          <ChevronLeft size={18} aria-hidden /> Voltar às contas
        </button>
      </FolhaDoItem>
    );
  }

  return (
    <FolhaDoItem aberta={aberta} aoFechar={fechar} titulo="Ligar as contas do banco"
      sub="O app sugeriu o que reconheceu. Confira e confirme uma vez.">
      <ul className="overflow-hidden rounded-[18px] border border-border bg-card">
        {propostas.map(({ origem, confirmada }) => {
          const nome = nomeDoDestino(origem);
          // o que o app sugeriu e o dono ainda não confirmou se diz sugestão, até o Confirmar
          const sugerida = !!nome && !confirmada && !trocas[origem.conta.id];
          const soSaldo = destino(origem.conta.id)?.tipo === "saldo";
          return (
            <li key={origem.conta.id} className="border-t border-border first:border-t-0">
              <button type="button" onClick={() => setEscolhendo(origem.conta.id)}
                className="pressionavel flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left">
                <SeloDaOrigem origem={origem} tamanho={32} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[14px] leading-snug">{origem.banco || "Banco"}</span>
                  <span className="block txt-micro text-muted-foreground">{descricaoDaOrigem(origem)}</span>
                </span>
                <span className={cn("max-w-[42%] shrink-0 break-words text-right txt-corpo",
                  nome ? "font-medium" : "text-muted-foreground")}>
                  {nome ?? "Escolher"}
                  {sugerida && <span className="block txt-micro font-normal text-muted-foreground">sugestão</span>}
                  {soSaldo && <span className="block txt-micro font-normal text-muted-foreground">só o saldo</span>}
                </span>
                <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" disabled={escolhidas.length === 0}
        onClick={() => { ligarContas(escolhidas); fechar(); }}
        className="pressionavel mt-5 h-12 w-full rounded-full bg-[hsl(var(--acao-mais))] text-[15px] font-semibold text-[hsl(var(--acao-mais-ink))] disabled:opacity-50">
        Confirmar ligações
      </button>
      <p className="mt-2.5 text-center txt-micro text-muted-foreground">
        Nenhum lançamento é criado agora: o que chegar do banco entra no plano na próxima leitura.
      </p>
    </FolhaDoItem>
  );
}
