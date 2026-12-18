// TICK FALANTE (pedido do dono na validação de 28/07): "o tick é mudo, eu marco e
// não sei o que acabei de confirmar".
//
// As peças, uma voz só:
//   toastTick        um toque num item comum segue marcando na hora, mas o aviso diz
//                    o valor ("<item> pago: R$ X") e oferece Desfazer;
//   DialogoValorReal a caixinha de valor real, com a DIFERENÇA em relação ao previsto
//                    escrita por extenso assim que o número diverge;
//   DialogoFatura    o diálogo da fatura ("Pagou quanto?"), usado pelo checklist e
//                    pelo botão "Paguei" dos cartões. Desde os refinamentos 10/10
//                    (item 6), valor diferente do previsto PERGUNTA NA HORA: o painel
//                    da diferença abre com três saídas (virar lançamento, só ajuste
//                    com nota, resolver no fechamento). Nada de diferença silenciosa.
//   EscolhaPropagacao a pergunta que aparece quando o valor real diverge numa linha
//                    recorrente: vale só neste mês ou vira a previsão dos próximos?
//
// Nenhuma frase aqui cobra nada de ninguém: informar um valor diferente do plano é o
// uso normal do app, não um erro a ser corrigido.
//
// Pele RV-F4B, pela styleguide: o previsto vira número em display com eyebrow, a
// diferença fala num chip mint (a menos) ou âmbar (a mais), e o confirmar veste o
// gradient da casa. A conciliação das avulsas segue collapse, agora na pele nova.

import { ReactNode, useEffect, useState } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { dataCurta, fmtBRL } from "@/lib/outliers";
import { textoDeMoeda } from "@/lib/moeda";
import { hojeISO } from "@/lib/avulsas";
import { chaveFatura, estaFechado, execucaoDoMes, faturaPrevista } from "@/lib/fechamento";
import { useOutliers } from "@/contexts/OutliersContext";
import { Avulsa, EstadoOutliers } from "@/types/outliers";
import InputMoeda from "@/components/outliers/InputMoeda";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { toast } from "@/components/ui/sonner";

/** O confirmar dos diálogos do tick: gradient da casa, pílula cheia. */
const CLASSE_CONFIRMAR =
  "rounded-full bg-brand-gradient font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] hover:bg-brand-gradient active:scale-95";

/**
 * Diferença entre o pago e o previsto, arredondada ao centavo (ponto flutuante deixa
 * resíduo) e sem -0: é ela que decide se o painel das três saídas abre.
 */
export function diferencaDaFatura(valor: number, previsto: number): number {
  const d = Math.round((valor - previsto) * 100) / 100;
  return d === 0 ? 0 : d;
}

/** Diferença por extenso: "R$ X a mais que o previsto". Vazio quando o número bate. */
export function textoDiferenca(valor: number, previsto: number): string {
  const d = diferencaDaFatura(valor, previsto);
  if (d === 0) return "";
  return `${fmtBRL(Math.abs(d))} a ${d > 0 ? "mais" : "menos"} que o previsto`;
}

/**
 * O número que o campo entrega. Campo vazio, texto que não vira número e valor
 * negativo devolvem null: marcar por engano é pior que não marcar, porque o item
 * entra no realizado do mês.
 */
export function paraValor(bruto: string): number | null {
  const t = bruto.trim();
  if (t === "") return null;
  const v = Number(t.replace(",", "."));
  if (isNaN(v) || v < 0) return null;
  return Math.round(v * 100) / 100;
}

/**
 * O mês de execução a que a fatura deste diálogo pertence: é nele que a nota de
 * justificativa da saída (b) precisa cair para aparecer no wizard certo.
 *
 * Quem chama o diálogo não passa o índice, então ele é deduzido: o mês selecionado
 * ganha quando está em aberto e a fatura dele bate com o previsto da caixinha (o
 * caso do checklist, que sempre mostra o mês da tela); senão vale o primeiro mês em
 * aberto cuja fatura ainda não foi tickada e bate no valor (o ciclo vigente do
 * rollover, inclusive atrasado); no empate total, o primeiro pendente.
 */
export function miDaFatura(
  estado: EstadoOutliers, mesSel: number, cartao: string, previsto: number,
): number {
  const bate = (mi: number) => Math.abs(faturaPrevista(estado, mi, cartao) - previsto) < 0.005;
  if (!estaFechado(execucaoDoMes(estado, mesSel)) && bate(mesSel)) return mesSel;
  let vigente: number | null = null;
  for (let mi = 0; mi < estado.config.totalMeses; mi++) {
    const ex = execucaoDoMes(estado, mi);
    if (estaFechado(ex) || ex.ticks[chaveFatura(cartao)]) continue;
    if (faturaPrevista(estado, mi, cartao) <= 0) continue;
    if (bate(mi)) return mi;
    if (vigente === null) vigente = mi;
  }
  return vigente ?? mesSel;
}

/**
 * Caixa de valor real. Nasce com o previsto preenchido e selecionado, então Enter
 * sozinho confirma o previsto e digitar substitui, como numa planilha.
 */
export function DialogoValorReal({
  aberto, titulo, descricao, rotuloCampo, previsto, inicial, textoConfirmar,
  detalhe, aoConfirmar, aoFechar,
}: {
  aberto: boolean;
  titulo: string;
  descricao: string;
  rotuloCampo: string;
  previsto: number;
  /** valor que abre o campo, quando diferente do previsto (item já tickado) */
  inicial?: number;
  textoConfirmar: string;
  /** conteúdo extra entre o campo e os botões (a listinha da conciliação, por exemplo) */
  detalhe?: ReactNode;
  aoConfirmar: (valor: number) => void;
  aoFechar: () => void;
}) {
  const abertura = inicial ?? previsto;
  const [rascunho, setRascunho] = useState<number | null>(abertura);

  // cada abertura recomeça do valor de partida: o rascunho da vez anterior não sobra
  useEffect(() => {
    if (aberto) setRascunho(abertura);
  }, [aberto, abertura]);

  const valor = rascunho;

  const confirmar = () => {
    if (valor !== null) aoConfirmar(valor);
    aoFechar();
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca="valor real">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>

        <CampoValorComPrevisto
          rotulo={rotuloCampo} previsto={previsto} valor={rascunho}
          aoMudar={setRascunho} aoConfirmar={confirmar}
        />

        {detalhe}

        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={aoFechar}>Cancelar</Button>
          <Button onClick={confirmar} className={CLASSE_CONFIRMAR}>{textoConfirmar}</Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

/**
 * O miolo compartilhado das caixinhas de valor: o previsto em display (o número de
 * referência do diálogo), o campo com autofoco e a diferença falando sozinha num
 * chip, sem precisar confirmar para descobrir.
 */
function CampoValorComPrevisto({ rotulo, previsto, valor, aoMudar, aoConfirmar }: {
  rotulo: string;
  previsto: number;
  valor: number | null;
  aoMudar: (v: number | null) => void;
  aoConfirmar: () => void;
}) {
  const diferenca = valor === null ? "" : textoDiferenca(valor, previsto);
  const aMais = valor !== null && valor > previsto;
  return (
    <>
      <div>
        <p className="eyebrow mb-0.5">previsto</p>
        <div className="nums font-display text-2xl font-semibold tracking-tight">
          {fmtBRL(previsto)}
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="tick-valor" className="eyebrow">{rotulo}</Label>
        <InputMoeda id="tick-valor"
          className="nums h-11 text-right font-display text-xl font-semibold"
          autoFocus valor={valor} aoMudar={aoMudar}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aoConfirmar(); } }} />
        <div className="min-h-[26px]">
          {diferenca && (
            <span className={cn(
              "nums inline-flex items-center rounded-lg px-2.5 py-1 txt-corpo font-medium",
              aMais ? "bg-warning/10 text-warning-fg" : "bg-positive/10 text-positive",
            )}>
              {diferenca}
            </span>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * A CONCILIAÇÃO da fatura: as avulsas do ciclo, escondidas atrás de um collapse
 * discreto. Aberto, ele lista data (formato do extrato), descrição e valor com
 * centavos, mais o total: é o pedaço da fatura que não está no plano, para o dono
 * bater com o extrato do banco linha a linha antes de confirmar o pagamento.
 */
export function AvulsasDoCiclo({ avulsas }: { avulsas: Avulsa[] }) {
  const [aberto, setAberto] = useState(false);
  const total = avulsas.reduce((s, a) => s + a.valor, 0);
  return (
    <div className="rounded-xl hairline" style={{ background: "hsl(var(--secondary) / .4)" }}>
      <button type="button" aria-expanded={aberto} onClick={() => setAberto(o => !o)}
        className="flex w-full items-center gap-1.5 rounded-xl px-3 py-2 text-left txt-corpo font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronDown size={13} aria-hidden
          className={cn("transition-transform", aberto && "rotate-180")} />
        ver lançamentos do ciclo ({avulsas.length})
      </button>
      {aberto && (
        <div className="px-3 pb-2.5">
          <ul className="max-h-[160px] space-y-1 overflow-y-auto">
            {avulsas.map(a => (
              <li key={a.id} className="flex items-baseline gap-2 txt-corpo">
                <span className="nums w-[40px] shrink-0 text-muted-foreground">{dataCurta(a.data)}</span>
                <span className="min-w-0 flex-1 truncate">{a.descricao ?? "Lançamento"}</span>
                <span className="nums shrink-0 font-medium">R$ {textoDeMoeda(a.valor)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-1.5 flex items-baseline justify-between border-t border-border pt-1.5 txt-corpo">
            <span className="eyebrow">lançamentos no ciclo</span>
            <span className="nums font-display font-semibold">R$ {textoDeMoeda(total)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Uma das saídas do painel da diferença: título forte, explicação curta embaixo. */
function SaidaDaDiferenca({ titulo, sub, onClick }: {
  titulo: string; sub: string; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick}
      className="w-full rounded-xl px-3 py-2.5 text-left hairline item-hover transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ background: "hsl(var(--secondary) / .4)" }}>
      <div className="txt-corpo font-semibold">{titulo}</div>
      <div className="mt-0.5 txt-secundario text-muted-foreground">{sub}</div>
    </button>
  );
}

const SEM_BUDGET = "sem-budget";

type FaseFatura = "valor" | "diferenca" | "avulsa" | "nota";

const DESCRICAO_POR_FASE: Record<Exclude<FaseFatura, "valor">, string> = {
  diferenca: "O valor pago não bate com o previsto. Escolhe agora o destino da diferença: nada de diferença silenciosa.",
  avulsa: "A diferença vira um lançamento no cartão, e o tick guarda o valor que você pagou de verdade.",
  nota: "A diferença fica registrada como nota de justificativa no fechamento do mês, sem mexer no caixa.",
};

/**
 * A fatura NUNCA fecha com um toque só: o valor da fatura é o número que mais varia
 * no mês, então o tick sempre passa por aqui, com o previsto já preenchido para quem
 * só quer confirmar (Enter) e editável para quem pagou outro valor. As avulsas do
 * ciclo, quando existem, entram como collapse de conciliação.
 *
 * FATURA COM DIFERENÇA PERGUNTA NA HORA (refinamentos 10/10, item 6): confirmar um
 * valor diferente do previsto abre o painel "diferença de R$ X" com três saídas:
 *   (a) Virar lançamento: mini-form de avulsa pré-preenchido (valor = diferença,
 *       onde = o cartão, data = hoje, budget opcional) e o tick grava o valor real;
 *   (b) Só ajuste com nota: justificativa curta obrigatória no fechamento do mês;
 *   (c) Resolver no fechamento: só o tick com o valor real, como sempre foi.
 *
 * DIFERENÇA NEGATIVA (pagou menos): as mesmas saídas, menos a (a). Avulsa negativa
 * não existe no schema (valor é sempre positivo), e um ajuste de lançamento moveria
 * o caixa DUAS vezes: o tick com o valor real já conta o que de fato saiu da conta.
 * Então o painel explica e orienta para a nota (b) ou para o fechamento (c).
 */
export function DialogoFatura({ aberto, cartao, previsto, avulsas, aoConfirmar, aoFechar }: {
  aberto: boolean;
  cartao: string;
  previsto: number;
  /** avulsas que caem neste ciclo: viram a listinha de conciliação com o extrato */
  avulsas?: Avulsa[];
  aoConfirmar: (valor: number) => void;
  aoFechar: () => void;
}) {
  const { estado, mesSel, addAvulsa, addAjuste } = useOutliers();
  const [fase, setFase] = useState<FaseFatura>("valor");
  const [rascunho, setRascunho] = useState<number | null>(previsto);
  // mini-form da avulsa (saída a): já nasce preenchido com a diferença e hoje
  const [descAvulsa, setDescAvulsa] = useState("");
  const [valorAvulsa, setValorAvulsa] = useState<number | null>(null);
  const [dataAvulsa, setDataAvulsa] = useState(hojeISO);
  const [budgetAvulsa, setBudgetAvulsa] = useState(SEM_BUDGET);
  // nota da justificativa (saída b)
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState("");

  // cada abertura recomeça do zero: o rascunho e o painel da vez anterior não sobram
  useEffect(() => {
    if (!aberto) return;
    setFase("valor");
    setRascunho(previsto);
    setDescAvulsa("");
    setValorAvulsa(null);
    setDataAvulsa(hojeISO());
    setBudgetAvulsa(SEM_BUDGET);
    setNota("");
    setErro("");
  }, [aberto, previsto]);

  const valor = rascunho;
  const dif = valor === null ? 0 : diferencaDaFatura(valor, previsto);
  const aMais = dif > 0;
  const corDif = aMais ? "hsl(var(--warning))" : "hsl(var(--positive))";

  /** O desfecho de toda saída: o tick guarda o valor real e o diálogo se recolhe. */
  const pagarEFechar = (v: number) => {
    aoConfirmar(v);
    aoFechar();
  };

  const confirmarValor = () => {
    if (valor === null) return;
    // CENTAVOS NÃO PERGUNTAM (B5 da auditoria de 26/11): a maioria das notas de
    // diferença era "arredondamento" abaixo de R$ 1. O tique grava o valor real, que
    // é a saída (c) de sempre: o caixa fica exato e ninguém digita nota por centavo.
    if (Math.abs(dif) < 1) { pagarEFechar(valor); return; }
    setValorAvulsa(Math.abs(dif));
    setErro("");
    setFase("diferenca");
  };

  const lancarAvulsa = () => {
    if (valor === null) return;
    const v = valorAvulsa;
    if (v === null || v <= 0) { setErro("informe o valor do lançamento"); return; }
    addAvulsa({
      valor: v,
      onde: cartao,
      data: dataAvulsa,
      descricao: descAvulsa.trim() || `Diferença da fatura ${cartao}`,
      budgetId: budgetAvulsa === SEM_BUDGET ? undefined : budgetAvulsa,
    });
    toast.success(`Lançamento criado: ${fmtBRL(v)} no ${cartao}`, {
      description: "a diferença da fatura agora tem nome no extrato do ciclo",
    });
    pagarEFechar(valor);
  };

  const registrarNota = () => {
    if (valor === null) return;
    const t = nota.trim();
    if (t === "") { setErro("escreve a nota, senão o histórico fica mudo"); return; }
    addAjuste(miDaFatura(estado, mesSel, cartao, previsto), {
      descricao: `Fatura ${cartao}: ${t}`,
      valor: dif,
      tipo: "justificativa",
    });
    toast.success("Nota registrada para o fechamento", {
      description: `${fmtBRL(Math.abs(dif))} ${aMais ? "a mais" : "a menos"} com justificativa guardada`,
    });
    pagarEFechar(valor);
  };

  const voltar = (para: FaseFatura) => { setErro(""); setFase(para); };

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca="fatura do cartão">
        <DialogHeader>
          <DialogTitle>{`Fatura ${cartao}`}</DialogTitle>
          <DialogDescription>
            {fase === "valor"
              ? `Prevista em ${fmtBRL(previsto)}. Pagou quanto?`
              : DESCRICAO_POR_FASE[fase]}
          </DialogDescription>
        </DialogHeader>

        {fase === "valor" && (
          <>
            <CampoValorComPrevisto
              rotulo="Valor pago (R$)" previsto={previsto} valor={rascunho}
              aoMudar={setRascunho} aoConfirmar={confirmarValor}
            />
            {avulsas && avulsas.length > 0 && <AvulsasDoCiclo avulsas={avulsas} />}
            <DialogFooter>
              <Button variant="ghost" className="rounded-full" onClick={aoFechar}>Cancelar</Button>
              <Button onClick={confirmarValor} className={CLASSE_CONFIRMAR}>Confirmar pagamento</Button>
            </DialogFooter>
          </>
        )}

        {fase === "diferenca" && valor !== null && (
          <>
            {/* a diferença em display, na cor da direção: âmbar a mais, mint a menos */}
            <div className="rounded-xl px-3.5 py-3"
              style={{
                background: `color-mix(in srgb, ${corDif} 8%, transparent)`,
                border: `1px solid color-mix(in srgb, ${corDif} 32%, transparent)`,
              }}>
              <p className="eyebrow mb-0.5">{aMais ? "veio a mais" : "veio a menos"}</p>
              <div className={cn("nums font-display text-[24px] font-bold tracking-tight",
                aMais ? "text-warning-fg" : "text-positive")}>
                diferença de {fmtBRL(Math.abs(dif))}
              </div>
              <p className="nums mt-0.5 txt-corpo text-muted-foreground">
                pagou {fmtBRL(valor)} numa fatura prevista em {fmtBRL(previsto)}
              </p>
            </div>

            <div className="grid gap-2" role="group" aria-label="destino da diferença">
              {aMais ? (
                <SaidaDaDiferenca
                  titulo="Virar lançamento"
                  sub={`cria o lançamento da compra que faltava no plano, já no ${cartao}`}
                  onClick={() => voltar("avulsa")}
                />
              ) : (
                /* pagou menos: sem lançamento. Avulsa negativa não existe e um ajuste
                   de lançamento contaria o dinheiro duas vezes (o tick real já conta). */
                <div className="rounded-xl px-3 py-2.5 hairline txt-secundario text-muted-foreground"
                  style={{ background: "hsl(var(--secondary) / .4)" }}>
                  <span className="font-semibold text-foreground">Pagar menos não vira gasto novo.</span>{" "}
                  Estorno ou desconto na fatura se registra como nota aqui embaixo,
                  ou se resolve no fechamento do mês.
                </div>
              )}
              <SaidaDaDiferenca
                titulo="Só ajuste com nota"
                sub="uma justificativa curta fica guardada no fechamento, sem mexer no caixa"
                onClick={() => voltar("nota")}
              />
              <SaidaDaDiferenca
                titulo="Resolver no fechamento"
                sub="só o tick com o valor real: a diferença espera você no wizard"
                onClick={() => pagarEFechar(valor)}
              />
            </div>

            <DialogFooter>
              <Button variant="ghost" className="rounded-full" onClick={() => voltar("valor")}>
                Voltar ao valor
              </Button>
            </DialogFooter>
          </>
        )}

        {fase === "avulsa" && valor !== null && (
          <>
            <div className="grid gap-2.5">
              <div className="grid gap-1.5">
                <Label htmlFor="dif-desc">Descrição</Label>
                <Input id="dif-desc" value={descAvulsa} maxLength={60}
                  placeholder={`Diferença da fatura ${cartao}`}
                  onChange={(e) => setDescAvulsa(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="grid gap-1.5">
                  <Label htmlFor="dif-valor">Valor (R$)</Label>
                  <InputMoeda id="dif-valor" className="text-right"
                    valor={valorAvulsa} aoMudar={setValorAvulsa} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="dif-data">Data da compra</Label>
                  <Input id="dif-data" type="date" value={dataAvulsa}
                    onChange={(e) => setDataAvulsa(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="grid gap-1.5">
                  <span className="eyebrow">onde</span>
                  <span className="nums inline-flex h-10 items-center rounded-lg px-3 txt-corpo font-medium hairline"
                    style={{ background: "hsl(var(--secondary) / .4)" }}>
                    {cartao}
                  </span>
                </div>
                {estado.budgets.length > 0 && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="dif-budget">Budget</Label>
                    <Select value={budgetAvulsa} onValueChange={setBudgetAvulsa}>
                      <SelectTrigger id="dif-budget"><SelectValue /></SelectTrigger>
                      <SelectContent className="max-h-[280px]">
                        <SelectItem value={SEM_BUDGET}>Sem budget</SelectItem>
                        {estado.budgets.map(b => (
                          <SelectItem key={b.id} value={b.id}>{b.nome}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            {erro && (
              <p role="alert" className="flex items-center gap-1.5 txt-corpo text-warn">
                <AlertTriangle size={13} aria-hidden /> {erro}
              </p>
            )}

            <DialogFooter>
              <Button variant="ghost" className="rounded-full" onClick={() => voltar("diferenca")}>
                Voltar
              </Button>
              <Button onClick={lancarAvulsa} className={CLASSE_CONFIRMAR}>Lançar e pagar</Button>
            </DialogFooter>
          </>
        )}

        {fase === "nota" && valor !== null && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="dif-nota">
                Nota da diferença ({fmtBRL(Math.abs(dif))} {aMais ? "a mais" : "a menos"})
              </Label>
              <Input id="dif-nota" value={nota} maxLength={80} autoFocus
                placeholder={aMais ? "ex.: iof da compra internacional" : "ex.: estorno da loja caiu na fatura"}
                onChange={(e) => { setNota(e.target.value); if (erro) setErro(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); registrarNota(); } }} />
              <p className="txt-secundario text-muted-foreground">
                vira justificativa no fechamento do mês: não move o caixa, só explica
              </p>
            </div>

            {erro && (
              <p role="alert" className="flex items-center gap-1.5 txt-corpo text-warn">
                <AlertTriangle size={13} aria-hidden /> {erro}
              </p>
            )}

            <DialogFooter>
              <Button variant="ghost" className="rounded-full" onClick={() => voltar("diferenca")}>
                Voltar
              </Button>
              <Button onClick={registrarNota} className={CLASSE_CONFIRMAR}>Registrar e pagar</Button>
            </DialogFooter>
          </>
        )}
      </DialogoDaCasa>
    </Dialog>
  );
}

/**
 * Valor real diferente do previsto numa linha que se repete: a pergunta é se foi um
 * mês fora da curva ou se a conta subiu de vez. "Só neste mês" é o padrão, porque
 * mexer no plano inteiro é a escolha mais cara de desfazer.
 */
export function EscolhaPropagacao({ aberto, descricao, valor, previsto, meses, aoPropagar, aoFechar }: {
  aberto: boolean;
  descricao: string;
  valor: number;
  previsto: number;
  /** quantos meses futuros da linha têm valor e receberiam o número novo */
  meses: number;
  aoPropagar: () => void;
  aoFechar: () => void;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca="daqui pra frente">
        <DialogHeader>
          <DialogTitle>Vale só neste mês ou daqui pra frente?</DialogTitle>
          <DialogDescription>
            <span className="nums">{descricao} ficou em {fmtBRL(valor)}</span>, {textoDiferenca(valor, previsto)}.
            {" "}
            <span className="nums">
              Essa linha ainda tem valor em {meses} {meses === 1 ? "mês" : "meses"} do plano.
            </span>
            {" "}
            Dá para levar o valor novo para eles agora, ou deixar a previsão como está.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="gap-2">
          {/* o padrão continua sendo o caminho barato de desfazer: só este mês */}
          <Button variant="secondary" className="rounded-full" autoFocus onClick={aoFechar}>
            Só neste mês
          </Button>
          <Button className="rounded-full" onClick={() => { aoPropagar(); aoFechar(); }}>
            Atualizar os próximos {meses}
          </Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}

/** O aviso do tick de um toque: diz o valor confirmado e devolve o caminho de volta. */
export function toastTick(descricao: string, feito: string, valor: number, desfazer: () => void): void {
  toast.success(`${descricao} ${feito}: ${fmtBRL(valor)}`, {
    action: { label: "Desfazer", onClick: desfazer },
  });
}
