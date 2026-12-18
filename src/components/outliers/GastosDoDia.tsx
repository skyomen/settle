// GASTOS DO DIA A DIA (AJ-F2, revisto em 30/07): os lançamentos que JÁ ACONTECERAM no
// mês selecionado, visíveis na Visão Geral. Dá para editar e excluir; o botão "Promover
// a plano" morreu com a spec do lançamento único, porque a promoção não existe mais:
// quem converte um registro no outro é a DATA, em silêncio, dentro do editor.
// O comprometido do mês usa o percentual travado em 100 do motor: o que passa
// aparece em reais, como texto, nunca como uma barra de 113%.
//
// O RESGATE "AINDA NÃO PAGUEI ISSO" (P0-4, auditoria de 01/08): a conta que VENCE hoje
// lançada pelo "+" caía aqui como se estivesse paga e sumia do checklist (uma conta fixa
// que vence todo dia 1º). Cada gasto de conta corrente ganha a ação discreta que o devolve
// ao lugar certo: vira linha do plano na data dele, tickável, pelo MESMO conversor que
// o editor já usa (`gravarLancamento` com `substitui`), com Desfazer no aviso.

import { useMemo, useState } from "react";
import { CalendarClock, Coffee, Pencil, ReceiptText, Trash2 } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { useItensQueSurgem } from "@/components/outliers/useDesenhoDeEntrada";
import { cn } from "@/lib/utils";
import {
  DistribuicaoAvulsa, distribuirAvulsas, novoId, percentualComprometido,
} from "@/lib/avulsas";
import { mesDeCaixa } from "@/lib/fechamento";
import { cicloParaGastoEmCartao } from "@/lib/ciclo";
import { dataCurta, fmtBRL, mesLongo, partesDaData, resumoMes } from "@/lib/outliers";
import { textoDeMoeda } from "@/lib/moeda";
import { Avulsa, CONTA_CORRENTE, EstadoOutliers, Linha } from "@/types/outliers";
import FormLancamento, { rotuloOnde } from "@/components/outliers/FormLancamento";
import { Bloco, EstadoVazio } from "@/components/outliers/primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { toast } from "@/components/ui/sonner";

/** No dia a dia o centavo importa: "R$ 89,90", não o "R$ 90" arredondado do plano. */
const moeda = (v: number) => "R$ " + textoDeMoeda(v);

/**
 * O mês em que o gasto ACONTECEU: cartão pelo ciclo do fechamento, conta corrente
 * pelo MÊS DE CAIXA da data (24/08). O mês de caixa entra aqui por praticidade dele:
 * quem lança o iFood de hoje na tela de setembro, com agosto já selado, precisa VER o
 * gasto na lista de setembro, que é onde o dinheiro desceu; deixá-lo preso na lista
 * de um mês fechado leria como sumiço. Sem mês selado, é o mês da data de sempre.
 */
export function cicloDoGasto(estado: EstadoOutliers, a: Avulsa): number {
  return a.onde === CONTA_CORRENTE
    ? mesDeCaixa(estado, a.data)
    : cicloParaGastoEmCartao(estado, a.onde, a.data);
}

/** O nome do lançamento na lista; sem descrição, um rótulo honesto no lugar do vazio. */
export function rotuloDoGasto(a: Avulsa): string {
  return a.descricao?.trim() || "Gasto do dia a dia";
}

/**
 * A LINHA DO PLANO que resgata um gasto marcado como pago por engano (P0-4): mesma
 * data, mesmo valor, mesma conta, mesmo budget; o dia do checklist é o dia da própria
 * data, então uma conta que venceu ontem volta VENCIDA, pendente, como deve. Nada é
 * deduzido além do que a avulsa já dizia; o que ela não dizia continua sem existir.
 */
export function linhaDoResgate(estado: EstadoOutliers, a: Avulsa): Linha {
  return {
    id: novoId("li"),
    ...(a.dono ? { dono: a.dono } : {}),
    tipo: "Saida",
    categoria: a.categoria ?? "Outros",
    descricao: rotuloDoGasto(a),
    onde: a.onde,
    ...(a.conta ? { conta: a.conta } : {}),
    dia: partesDaData(a.data)?.dia,
    compra: a.data,
    budget: a.budgetId,
    natureza: "pontual",
    // no MÊS DE CAIXA (24/08): linha resgatada para um mês selado seria intickável
    valores: { [mesDeCaixa(estado, a.data)]: a.valor },
  };
}

function LinhaDoDia({ d, aoEditar, surgindo = false }: {
  d: DistribuicaoAvulsa; aoEditar: (a: Avulsa) => void; surgindo?: boolean;
}) {
  const { estado, removerAvulsa, addAvulsa, salvarLancamento } = useOutliers();
  const a = d.avulsa;
  const budget = a.budgetId ? estado.budgets.find(b => b.id === a.budgetId) : undefined;
  const rotulo = rotuloDoGasto(a);

  const excluir = () => {
    const { id: _id, ...dados } = a;
    removerAvulsa(a.id);
    toast(`${moeda(a.valor)} de "${rotulo}" excluído`, {
      action: { label: "Desfazer", onClick: () => addAvulsa(dados) },
    });
  };

  /**
   * O RESGATE (P0-4): "ainda não paguei isso" converte a avulsa em linha do plano na
   * data dela, pelo conversor que já existe (`gravarLancamento` via `substitui`). O
   * Desfazer roda o MESMO conversor no sentido contrário e devolve a avulsa idêntica,
   * com o próprio id: nenhum valor fica nas duas listas em momento nenhum.
   */
  const aindaNaoPaguei = () => {
    const linha = linhaDoResgate(estado, a);
    salvarLancamento({ forma: "plano", linha, substitui: a.id });
    toast(`${moeda(a.valor)} de "${rotulo}" foi para o checklist de ${mesLongo(estado, mesDeCaixa(estado, a.data))}`, {
      description: "aparece como conta a pagar e espera o seu tique",
      action: {
        label: "Desfazer",
        onClick: () => salvarLancamento({ forma: "execucao", avulsa: a, substitui: linha.id }),
      },
    });
  };

  return (
    <li className={cn("flex items-center gap-2.5 rounded-xl py-1.5 pl-2.5 pr-1 surface-2",
      surgindo && "linha-surgindo")}>
      {/* a data no formato do extrato (28/07): é por ela que o dono concilia com o banco */}
      <span className="nums w-[40px] shrink-0 txt-secundario text-muted-foreground">{dataCurta(a.data)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate txt-corpo font-medium">{rotulo}</span>
          {budget && (
            <span className="rounded-full px-1.5 py-0.5 txt-micro font-medium"
              style={{
                background: `color-mix(in srgb, ${budget.cor ?? "hsl(var(--primary))"} 15%, transparent)`,
                color: "hsl(var(--foreground))",
              }}>
              {budget.nome}
            </span>
          )}
        </div>
        <div className="txt-secundario text-muted-foreground">
          {rotuloOnde(a.onde)}
          {d.transbordo > 0 && budget && ` · ${moeda(d.transbordo)} passou da reserva do budget`}
        </div>
      </div>
      <span className="nums shrink-0 txt-corpo font-semibold">{moeda(a.valor)}</span>

      {/* só na conta corrente: compra de cartão não vence, quem vence é a fatura */}
      {a.onde === CONTA_CORRENTE && (
        <Button variant="ghost" size="icon" className="h-7 w-7"
          title="ainda não paguei isso"
          aria-label={`Ainda não paguei ${rotulo}: mandar de volta para o checklist`}
          onClick={aindaNaoPaguei}>
          <CalendarClock size={14} aria-hidden />
        </Button>
      )}
      <Button variant="ghost" size="icon" className="h-7 w-7"
        aria-label={`Editar o gasto ${rotulo}`} onClick={() => aoEditar(a)}>
        <Pencil size={14} aria-hidden />
      </Button>
      <Button variant="ghost" size="icon" className="h-7 w-7"
        aria-label={`Excluir o gasto ${rotulo}`} onClick={excluir}>
        <Trash2 size={14} aria-hidden />
      </Button>
    </li>
  );
}

export default function GastosDoDia({ mi }: { mi: number }) {
  const { estado, salvarLancamento } = useOutliers();
  const [emEdicao, setEmEdicao] = useState<Avulsa | null>(null);

  /**
   * A lista anda pelo CICLO, de mãos dadas com a barra do budget (pedido do dono,
   * 30/07). Ela é indicativa: conta o que se gastou no mês, não quando a fatura vai
   * ser paga. Antes filtrava pelo mês-alvo (o do dinheiro), e aí uma compra de 29/07
   * no cartão principal aparecia em setembro enquanto o budget já a contava no ciclo de
   * agosto: a mesma compra em dois meses diferentes, na mesma tela.
   */
  const doMes = useMemo(
    () => distribuirAvulsas(estado)
      .filter(d => cicloDoGasto(estado, d.avulsa) === mi)
      .sort((x, y) => y.avulsa.data.localeCompare(x.avulsa.data)),
    [estado, mi],
  );
  const r = useMemo(() => resumoMes(estado, mi), [estado, mi]);
  const { pct, excedente } = percentualComprometido(r.sai, r.ent);
  const total = doMes.reduce((s, d) => s + d.avulsa.valor, 0);
  // lançou pelo "+": a linha nova nasce animada em vez de aparecer seca
  const surgindo = useItensQueSurgem(doMes.map(d => d.avulsa.id));

  return (
    <Bloco Icone={Coffee} corIcone="hsl(var(--primary))"
      titulo="Gastos do dia a dia"
      desc="iFood, farmácia, mercadinho: o que já saiu, sem virar item de checklist"
      acao={doMes.length > 0
        ? <span className="nums txt-corpo text-muted-foreground">{moeda(total)} no mês</span>
        : undefined}>

      {/* comprometido do mês, travado em 100: o excedente sai em reais, por extenso */}
      <div className="mb-3">
        <div className="flex items-baseline justify-between gap-3 txt-secundario text-muted-foreground">
          <span>{Math.round(pct)}% das entradas de {mesLongo(estado, mi)} comprometidas</span>
          {excedente > 0 && (
            <span className="nums font-medium text-neg">{fmtBRL(excedente)} além do plano</span>
          )}
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full"
          style={{ background: "hsl(var(--secondary))" }}>
          <div className="h-full rounded-full transition-[width]"
            style={{
              width: `${pct}%`,
              background: excedente > 0 ? "hsl(var(--negative))" : "hsl(var(--primary))",
            }} />
        </div>
      </div>

      {doMes.length > 0 ? (
        <ul className="space-y-1.5">
          {doMes.map(d => (
            <LinhaDoDia key={d.avulsa.id} d={d} aoEditar={setEmEdicao}
              surgindo={surgindo.has(d.avulsa.id)} />
          ))}
        </ul>
      ) : (
        <EstadoVazio compacto Icone={ReceiptText}
          titulo="Nenhum gasto do dia a dia neste mês"
          dica={'iFood, farmácia, mercadinho: o botão brilhante no canto (ou a tecla "n") lança um em segundos.'} />
      )}

      <Dialog open={!!emEdicao} onOpenChange={(o) => { if (!o) setEmEdicao(null); }}>
        <DialogoDaCasa tamanho="estreito" marca="gasto do dia" className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar lançamento</DialogTitle>
            <DialogDescription>o valor, o cartão, o budget e a data do que já aconteceu</DialogDescription>
          </DialogHeader>
          {emEdicao && (
            <FormLancamento
              inicial={{ avulsa: emEdicao }}
              aoSalvar={(g) => {
                salvarLancamento(g);
                setEmEdicao(null);
                toast.success("Lançamento salvo");
              }}
            />
          )}
        </DialogoDaCasa>
      </Dialog>
    </Bloco>
  );
}
