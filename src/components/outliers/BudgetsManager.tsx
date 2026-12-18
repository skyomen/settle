// Gerenciador de budgets (spec §4.6): budget é ENVELOPE de acompanhamento, não
// empenho do plano. Aqui se cria, se ajusta o teto, se escolhe a cor e se exclui,
// e a exclusão limpa o vínculo das linhas (removerBudget do contexto), para não
// sobrar budget órfão em lançamento nenhum.
//
// A LISTA DEIXOU DE EDITAR EM LINHA (pedido do dono, 01/08: "hoje ele tá em linha
// e fica meio feio"). Era um formulário deitado dentro de cada item, nome e teto
// editáveis no próprio trilho da lista. Virou a gramática da lista de contas do
// Patrimônio: linha limpa com identidade, nome e infos, ações por botão, e o
// criar/editar num DialogoDaCasa com a mesma pele dos diálogos de lá. As ações do
// contexto são EXATAMENTE as mesmas (upsertBudget/removerBudget); mudou a moldura,
// nunca a mecânica.

import { useState } from "react";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { janelaDoCiclo } from "@/lib/ciclo";
import { fmtBRL } from "@/lib/outliers";
import { Budget, CicloBudget } from "@/types/outliers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertaDaCasa, DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { COR_BUDGET_PADRAO as COR_PADRAO, CORES_BUDGET, corDoBudget } from "@/components/outliers/paletaBudgets";
import { EstadoVazio, Segmented } from "@/components/outliers/primitives";
import InputMoeda from "@/components/outliers/InputMoeda";
import { cn } from "@/lib/utils";

/** O rascunho do diálogo. `id` ausente é budget novo; nulo no teto é campo vazio. */
interface FormBudget {
  id?: string;
  nome: string;
  teto: number | null;
  cor: string;
  /** o ciclo escolhido no seletor; espelha o CicloBudget que já existe no tipo */
  segueCartao: boolean;
  cartao: string;
  /** preservado quando o seletor de ciclo nem é oferecido (sem cartão cadastrado) */
  cicloOriginal?: CicloBudget;
}

export default function BudgetsManager() {
  const { estado, mesSel, upsertBudget, removerBudget } = useOutliers();
  const [form, setForm] = useState<FormBudget | null>(null);
  const [aExcluir, setAExcluir] = useState<string | null>(null);

  const budgets = estado.budgets;
  const alvo = budgets.find(b => b.id === aExcluir) ?? null;
  const vinculadas = (id: string) => estado.linhas.filter(l => l.budget === id).length;

  // O seletor de ciclo só aparece com cartão cadastrado: oferecer "seguir o cartão"
  // sem nenhum cartão seria uma lista vazia. Escondido, o ciclo antigo fica intocado,
  // porque campo invisível não apaga dado que o dono não teve como ver.
  const cartoes = estado.cartoes;
  const ofereceCiclo = cartoes.length > 0;

  const abrirNovo = () => setForm({
    nome: "", teto: null, cor: COR_PADRAO,
    segueCartao: false, cartao: cartoes[0]?.nome ?? "",
  });

  const editar = (b: Budget, i: number) => setForm({
    id: b.id, nome: b.nome, teto: b.teto, cor: corDoBudget(b, i),
    segueCartao: b.ciclo?.tipo === "cartao",
    cartao: b.ciclo?.tipo === "cartao" ? b.ciclo.cartao : (cartoes[0]?.nome ?? ""),
    cicloOriginal: b.ciclo,
  });

  const salvar = () => {
    if (!form || !form.nome.trim()) return;
    const nome = form.nome.trim();
    const ciclo: CicloBudget | undefined = ofereceCiclo
      ? (form.segueCartao && form.cartao ? { tipo: "cartao", cartao: form.cartao } : undefined)
      : form.cicloOriginal;
    upsertBudget({
      id: form.id ?? "bg-" + Date.now().toString(36),
      nome,
      teto: Math.max(form.teto ?? 0, 0),
      cor: form.cor,
      ...(ciclo ? { ciclo } : {}),
    });
    toast.success(form.id ? "Budget salvo" : "Budget criado", { description: nome });
    setForm(null);
  };

  const botaoNovo = (
    <Button
      size="sm"
      className="h-9 rounded-full border-0 text-primary-foreground shadow-glow-brand"
      style={{ background: "var(--gradient-brand)" }}
      onClick={abrirNovo}
    >
      <Plus size={16} aria-hidden />
      Novo budget
    </Button>
  );

  // a janela que o rascunho teria NESTE mês, dita por extenso: a frase derivada do
  // diálogo, no mesmo espírito da conta que o formulário de saldo faz para o dono
  const janelaDoRascunho = form && ofereceCiclo && form.segueCartao && form.cartao
    ? janelaDoCiclo(
      estado,
      { id: "previa", nome: "", teto: 0, ciclo: { tipo: "cartao", cartao: form.cartao } },
      mesSel,
    )
    : null;

  return (
    <div className="space-y-3">
      {budgets.length === 0 ? (
        <EstadoVazio Icone={Tag} compacto
          titulo="Nenhum budget ainda"
          dica="Crie o primeiro: ele vira uma opção que você escolhe no dropdown de cada lançamento e ganha barra de acompanhamento na Visão Geral."
          acao={botaoNovo} />
      ) : (
        <>
          <div className="flex justify-end">{botaoNovo}</div>

          {/* duas colunas em telas largas: as linhas param de esticar num trilho comprido */}
          <ul className="grid gap-2 xl:grid-cols-2">
            {budgets.map((b, i) => {
              const linhas = vinculadas(b.id);
              const cor = corDoBudget(b, i);
              const segueCartao = b.ciclo?.tipo === "cartao";
              return (
                <li key={b.id} className="rounded-xl px-3 py-2.5 hairline item-hover"
                  style={{ background: "hsl(var(--secondary) / .4)" }}>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* a identidade do budget, agora só identidade: quem pinta é o diálogo */}
                    <span
                      aria-hidden
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full ring-1 ring-border"
                      style={{ background: `color-mix(in srgb, ${cor} 22%, transparent)` }}
                    >
                      <span className="block h-2.5 w-2.5 rounded-full" style={{ background: cor }} />
                    </span>

                    <div className="min-w-0 grow basis-40">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="min-w-0 truncate font-display txt-corpo font-semibold tracking-tight">
                          {b.nome}
                        </span>
                        {b.ciclo?.tipo === "cartao" && (
                          <span className="chip">segue o cartão {b.ciclo.cartao}</span>
                        )}
                      </div>
                      <div className="txt-secundario leading-snug text-muted-foreground">
                        {linhas === 0
                          ? "nenhuma linha usa esse budget ainda"
                          : linhas === 1 ? "1 linha com esse budget no plano" : `${linhas} linhas com esse budget no plano`}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="nums font-display text-[17px] font-semibold tracking-tight">
                        {fmtBRL(b.teto)}
                      </div>
                      <div className="txt-micro text-muted-foreground">
                        {segueCartao ? "teto por ciclo" : "teto por mês"}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center">
                      <Button
                        size="icon" variant="ghost" aria-label={`Editar o budget ${b.nome}`}
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => editar(b, i)}
                      >
                        <Pencil size={15} aria-hidden />
                      </Button>
                      <Button
                        size="icon" variant="ghost" aria-label={`Excluir budget ${b.nome}`}
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => setAExcluir(b.id)}
                      >
                        <Trash2 size={15} aria-hidden />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <p className="flex items-start gap-2 txt-corpo leading-relaxed text-muted-foreground">
        <Tag size={14} className="mt-0.5 shrink-0" aria-hidden />
        Budget é acompanhamento, não trava: estourar o teto muda a cor da barra e nada mais. O plano
        segue valendo pelos lançamentos.
      </p>

      {/* O CRIAR/EDITAR NA MESMA PELE DOS DIÁLOGOS DO PATRIMÔNIO: cabeçalho que diz de
          quem se trata, campos com rótulo, e o rodapé com o cancelar e a ação. */}
      <Dialog open={form != null} onOpenChange={aberto => { if (!aberto) setForm(null); }}>
        <DialogoDaCasa tamanho="padrao" marca="budget"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }}>
          <DialogHeader>
            <DialogTitle>{form?.id ? `Budget ${form.nome}` : "Novo budget"}</DialogTitle>
            <DialogDescription>
              O envelope que a barra acompanha: nome, teto e a cor de identidade. Nada aqui
              vira lançamento nem trava gasto.
            </DialogDescription>
          </DialogHeader>

          {form && (
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="budget-nome">Nome</Label>
                <Input
                  id="budget-nome"
                  placeholder="ex.: Streaming"
                  value={form.nome}
                  onChange={e => setForm({ ...form, nome: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="budget-teto">Teto (R$)</Label>
                <InputMoeda
                  id="budget-teto"
                  valor={form.teto}
                  onFocus={e => e.currentTarget.select()}
                  aoMudar={v => setForm({ ...form, teto: v })}
                />
                <p className="txt-corpo text-muted-foreground">
                  O teto vale por ciclo do budget. Estourar muda a cor da barra e nada mais.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label>Cor</Label>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cores do budget">
                  {CORES_BUDGET.map(c => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Usar a cor ${c}`}
                      aria-pressed={form.cor === c}
                      onClick={() => setForm({ ...form, cor: c })}
                      className={cn(
                        "h-6 w-6 rounded-full border-2 border-transparent transition-transform hover:scale-110",
                        form.cor === c && "scale-110 border-foreground",
                      )}
                      style={{ background: c }}
                    />
                  ))}
                </div>
                <p className="txt-corpo text-muted-foreground">
                  Identifica o budget na rosca e no ponto ao lado do nome, nunca o status.
                </p>
              </div>

              {/* O CICLO, calendário ou cartão, como o tipo já conhece: budget que segue
                  cartão mede a janela da fatura, e é isso que a barra mostra nos chips. */}
              {ofereceCiclo && (
                <div className="space-y-1.5">
                  <Label>Ciclo</Label>
                  <div>
                    <Segmented
                      ariaLabel="ciclo do budget"
                      opcoes={[
                        { valor: "calendario", rotulo: "mês-calendário" },
                        { valor: "cartao", rotulo: "ciclo do cartão" },
                      ]}
                      valor={form.segueCartao ? "cartao" : "calendario"}
                      onChange={v => setForm({ ...form, segueCartao: v === "cartao" })}
                    />
                  </div>
                  {form.segueCartao && (
                    <Select
                      value={form.cartao}
                      onValueChange={v => setForm({ ...form, cartao: v })}
                    >
                      <SelectTrigger aria-label="cartão que dá o ciclo">
                        <SelectValue placeholder="escolha o cartão" />
                      </SelectTrigger>
                      <SelectContent>
                        {cartoes.map(c => (
                          <SelectItem key={c.nome} value={c.nome}>{c.nome}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <p className="nums txt-corpo text-muted-foreground">
                    {janelaDoRascunho
                      ? `A janela deste mês vira a da fatura: ${janelaDoRascunho.rotulo}.`
                      : "No mês-calendário a janela é o próprio mês, do dia 1 ao último."}
                  </p>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={salvar} disabled={!form?.nome.trim()}>
              {form?.id ? "Salvar budget" : "Criar budget"}
            </Button>
          </DialogFooter>
        </DialogoDaCasa>
      </Dialog>

      <AlertDialog open={alvo != null} onOpenChange={aberto => { if (!aberto) setAExcluir(null); }}>
        <AlertaDaCasa marca="budget">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o budget {alvo?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              {alvo && vinculadas(alvo.id) > 0
                ? `${vinculadas(alvo.id)} linha(s) perdem esse budget. Os valores e o plano não mudam: some só o acompanhamento.`
                : "Nenhuma linha usa esse budget, então nada no plano muda."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!alvo) return;
                removerBudget(alvo.id);
                toast("Budget excluído", { description: alvo.nome });
                setAExcluir(null);
              }}
            >
              Excluir budget
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>
    </div>
  );
}
