// O PRIMEIRO PLANO DE ALGUÉM (spec 31/07, item 6).
//
// Até a despersonalização, quem abria o app sem nada salvo caía direto nos dados do
// plano: os budgets e as contas da casa, de presente. Agora o app nasce
// VAZIO e pergunta o mínimo para o motor funcionar: como o plano se chama, de que mês
// ele parte, com quanto no caixa, quais cartões (com fechamento e vencimento, que é o
// que decide em qual mês a fatura cai) e quais budgets.
//
// Cartões e budgets são OPCIONAIS de propósito: dá para chegar no app com o mês zero e
// o saldo e cadastrar o resto no ritmo de cada um. Espiar sem digitar deixou de existir:
// a demonstração perdeu a porta de entrada em 08/08 (decisão do dono); quem quer ver o
// app populado importa o exemplo público pelas Configurações.
//
// Pele da casa: uma surface só, eyebrow, CTA em gradiente e o resto em pílula. Empilha
// inteiro em 390px, os dois temas saem dos tokens.

import { ReactNode, useState } from "react";
import { CreditCard, Plus, Trash2, Wallet } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import InputMoeda from "@/components/outliers/InputMoeda";
import { CORES_BUDGET } from "@/components/outliers/paletaBudgets";
import { novoId } from "@/lib/avulsas";

import { LogoOutliers } from "@/components/outliers/LogoOutliers";

/** 5 anos à frente, o mesmo horizonte que o rolante garante depois. */
const MESES_DO_PLANO = 60;
/** Nome de reserva: ninguém fica preso num campo obrigatório logo na primeira tela. */
export const PLANO_SEM_NOME = "Meu plano";
/** Cor neutra do cartão: a lista de bancos da casa cuida do logo pelo nome. */
const COR_CARTAO = "var(--bank-conta)";

const PASSOS = ["O plano", "Cartões", "Budgets"];

interface CartaoNovo { nome: string; fecha: string; vence: string }
interface BudgetNovo { nome: string; teto: number | null }

/** O mês de hoje no formato do `<input type="month">`. */
function mesDeHoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "2026-08" por extenso, para a pessoa conferir o que escolheu antes de criar. */
function porExtenso(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

/** Dia do mês digitado à mão, preso na faixa que um calendário aceita. */
function dia(texto: string, padrao: number): number {
  const n = Number(texto);
  if (!Number.isFinite(n) || n < 1) return padrao;
  return Math.min(Math.round(n), 31);
}

/** Uma linha da lista de cartões ou de budgets, com o botão de tirar da lista. */
function LinhaDaLista({ children, rotulo, aoRemover }: {
  children: ReactNode; rotulo: string; aoRemover: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2 surface px-3 py-2.5">
      {children}
      <button type="button" onClick={aoRemover} aria-label={rotulo}
        className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Trash2 size={15} aria-hidden />
      </button>
    </div>
  );
}

/** Cabeçalho de um passo: diz o que se pede ali e por que aquilo importa. */
function Passo({ titulo, desc, children }: { titulo: string; desc: string; children: ReactNode }) {
  return (
    <div className="grid gap-3">
      <div>
        <h2 className="text-[15px] font-semibold">{titulo}</h2>
        <p className="mt-0.5 txt-corpo leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      {children}
    </div>
  );
}

export default function Onboarding() {
  const { iniciarPlano, upsertCartao, upsertBudget, upsertConta } = useOutliers();
  const [passo, setPasso] = useState(0);
  const [nome, setNome] = useState("");
  const [mes, setMes] = useState(mesDeHoje);
  const [saldo, setSaldo] = useState<number | null>(null);
  const [cartoes, setCartoes] = useState<CartaoNovo[]>([]);
  const [budgets, setBudgets] = useState<BudgetNovo[]>([]);

  const mesValido = /^\d{4}-\d{2}$/.test(mes);

  const saldoInformado = saldo !== null;
  const passo0Ok = mesValido && saldoInformado;

  const criar = () => {
    const [ano, m] = mes.split("-").map(Number);
    iniciarPlano({
      nome: nome.trim() || PLANO_SEM_NOME,
      saldoInicial: 0,
      mesZero: { ano, mes: m },
      totalMeses: MESES_DO_PLANO,
    });
    upsertConta({
      id: novoId("ct"),
      nome: "Conta principal",
      tipo: "corrente",
      moeda: "BRL",
      saldoInicial: saldo ?? 0,
    });
    // ORDEM IMPORTA e é garantida: `iniciarPlano` troca o estado inteiro e estes
    // upserts usam atualização por função, então cada um recebe o estado do passo
    // anterior. Cartão e budget sem nome são descartados sem drama: linha em branco é
    // linha que a pessoa abriu e desistiu de preencher.
    cartoes.filter(c => c.nome.trim()).forEach(c => upsertCartao({
      nome: c.nome.trim(), cor: COR_CARTAO, fecha: dia(c.fecha, 1), vence: dia(c.vence, 10),
    }));
    budgets.filter(b => b.nome.trim()).forEach((b, i) => upsertBudget({
      id: novoId("bud"), nome: b.nome.trim(), teto: b.teto ?? 0,
      cor: CORES_BUDGET[i % CORES_BUDGET.length],
    }));
  };

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto grid w-full max-w-[560px] gap-4">
        <header className="grid gap-1.5">
          <LogoOutliers alturaClasse="h-[26px]" />
          <p className="txt-corpo text-muted-foreground">Suas contas, resolvidas.</p>
          <h1 className="font-display text-2xl font-bold tracking-tight">Vamos montar seu plano</h1>
          <p className="txt-corpo leading-relaxed text-muted-foreground">
            três perguntas curtas e o app já sabe calcular o seu mês. Nada aqui vem de
            ninguém: o plano nasce em branco, do seu jeito.
          </p>
        </header>

        {/* onde a pessoa está: o passo atual acende, os outros ficam em traço fino */}
        <ol className="flex items-center gap-2" aria-label="passos do cadastro">
          {PASSOS.map((p, i) => (
            <li key={p} className="grid flex-1 gap-1.5" aria-current={i === passo ? "step" : undefined}>
              <span className={`h-1 rounded-full ${i <= passo ? "bg-brand-gradient" : "bg-border"}`} />
              <span className={`eyebrow ${i === passo ? "text-foreground" : ""}`}>{p}</span>
            </li>
          ))}
        </ol>

        <div className="surface p-4">
          {passo === 0 && (
            <Passo titulo="O plano"
              desc="o mês inicial é o marco zero do horizonte; o saldo vira sua primeira conta no Patrimônio.">
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="onb-nome">Nome do plano</Label>
                  <Input id="onb-nome" value={nome} placeholder={PLANO_SEM_NOME}
                    onChange={(e) => setNome(e.target.value)} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="onb-mes">Mês inicial</Label>
                    <Input id="onb-mes" type="month" className="nums" value={mes}
                      onChange={(e) => setMes(e.target.value)} />
                    {mesValido && (
                      <span className="txt-corpo text-muted-foreground">começa em {porExtenso(mes)}</span>
                    )}
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="onb-saldo">Saldo inicial</Label>
                    <InputMoeda id="onb-saldo" valor={saldo} aoMudar={setSaldo} permitirNegativo />
                    <span className="txt-corpo text-muted-foreground">
                      quanto você tinha na conta no começo do mês; pode ser negativo
                    </span>
                  </div>
                </div>
              </div>
            </Passo>
          )}

          {passo === 1 && (
            <Passo titulo="Cartões"
              desc="fechamento e vencimento são o que decide em qual mês a fatura cai. Dá para pular e cadastrar depois.">
              <div className="grid gap-2">
                {cartoes.map((c, i) => (
                  <LinhaDaLista key={i} rotulo={`remover o cartão ${i + 1}`}
                    aoRemover={() => setCartoes(l => l.filter((_, j) => j !== i))}>
                    <div className="grid min-w-[150px] grow gap-1.5">
                      <Label htmlFor={`onb-cartao-${i}`}>Nome</Label>
                      <Input id={`onb-cartao-${i}`} value={c.nome} placeholder="Nubank"
                        onChange={(e) => setCartoes(l => l.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
                    </div>
                    <div className="grid w-[84px] gap-1.5">
                      <Label htmlFor={`onb-fecha-${i}`}>Fecha</Label>
                      <Input id={`onb-fecha-${i}`} type="number" min={1} max={31} className="nums" value={c.fecha}
                        onChange={(e) => setCartoes(l => l.map((x, j) => (j === i ? { ...x, fecha: e.target.value } : x)))} />
                    </div>
                    <div className="grid w-[84px] gap-1.5">
                      <Label htmlFor={`onb-vence-${i}`}>Vence</Label>
                      <Input id={`onb-vence-${i}`} type="number" min={1} max={31} className="nums" value={c.vence}
                        onChange={(e) => setCartoes(l => l.map((x, j) => (j === i ? { ...x, vence: e.target.value } : x)))} />
                    </div>
                  </LinhaDaLista>
                ))}
                <Button type="button" variant="outline" className="justify-self-start rounded-full"
                  onClick={() => setCartoes(l => [...l, { nome: "", fecha: "1", vence: "10" }])}>
                  <Plus size={15} aria-hidden /> Adicionar cartão
                </Button>
                {cartoes.length === 0 && (
                  <p className="flex items-center gap-2 txt-corpo text-muted-foreground">
                    <CreditCard size={14} aria-hidden /> nenhum cartão ainda, e tudo bem
                  </p>
                )}
              </div>
            </Passo>
          )}

          {passo === 2 && (
            <Passo titulo="Budgets"
              desc="o teto de um assunto no mês (mercado, lazer, o seu dinheiro livre). O app reserva o que falta gastar e avisa quando aperta.">
              <div className="grid gap-2">
                {budgets.map((b, i) => (
                  <LinhaDaLista key={i} rotulo={`remover o budget ${i + 1}`}
                    aoRemover={() => setBudgets(l => l.filter((_, j) => j !== i))}>
                    <div className="grid min-w-[150px] grow gap-1.5">
                      <Label htmlFor={`onb-budget-${i}`}>Nome</Label>
                      <Input id={`onb-budget-${i}`} value={b.nome} placeholder="Mercado"
                        onChange={(e) => setBudgets(l => l.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
                    </div>
                    <div className="grid w-[130px] gap-1.5">
                      <Label htmlFor={`onb-teto-${i}`}>Teto do mês</Label>
                      <InputMoeda id={`onb-teto-${i}`} valor={b.teto}
                        aoMudar={(v) => setBudgets(l => l.map((x, j) => (j === i ? { ...x, teto: v } : x)))} />
                    </div>
                  </LinhaDaLista>
                ))}
                <Button type="button" variant="outline" className="justify-self-start rounded-full"
                  onClick={() => setBudgets(l => [...l, { nome: "", teto: null }])}>
                  <Plus size={15} aria-hidden /> Adicionar budget
                </Button>
                {budgets.length === 0 && (
                  <p className="flex items-center gap-2 txt-corpo text-muted-foreground">
                    <Wallet size={14} aria-hidden /> nenhum budget ainda, e tudo bem
                  </p>
                )}
              </div>
            </Passo>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {passo > 0 && (
              <button type="button" onClick={() => setPasso(p => p - 1)}
                className="rounded-full px-3 py-2 txt-corpo text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Voltar
              </button>
            )}
            {passo < PASSOS.length - 1 ? (
              <button type="button" onClick={() => setPasso(p => p + 1)} disabled={!passo0Ok}
                className="ml-auto rounded-full bg-brand-gradient px-5 py-2 txt-corpo font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] active:scale-95 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Continuar
              </button>
            ) : (
              <button type="button" onClick={criar} disabled={!passo0Ok}
                className="ml-auto rounded-full bg-brand-gradient px-5 py-2 txt-corpo font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] active:scale-95 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Criar meu plano
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
