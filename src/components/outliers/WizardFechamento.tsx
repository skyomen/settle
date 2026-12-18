// WIZARD DE FECHAMENTO (spec 28/07, item 11): o ritual mensal em três passos.
//
// 1 FATURAS: o total real de cada cartão, com a diferença contra o previsto e o tick
//   que marca a fatura como paga.
// 2 SALDO: o extrato manda. Abre o app do banco, confere o saldo real, e o campo já
//   vem preenchido com o esperado: "Bateu com o banco" resolve em um clique. Quando
//   diverge, a DIFERENÇA se resolve por lançamento (vira caixa) ou justificativa.
// 3 REVISÃO: o retrato que vai ser gravado (entradas, saídas, sobra, saldo final,
//   budgets consumidos, ajustes) e o botão que fecha.
//
// PATRIMÔNIO (spec 31/07, item 1): quem cadastrou contas ganha um passo A MAIS entre o
// saldo e a revisão, o "Contas", que é o momento que ele descreveu: "tô aqui fechando o
// mês, vou atualizar o saldo das contas, lanço o valor do rendimento, atualiza saldo
// final". Ele só EXISTE quando há conta cadastrada além da Principal: sem cadastro, a
// trilha continua sendo exatamente os três passos de sempre, e ninguém que não usa
// patrimônio fica preso num passo que não tem o que perguntar. É movimentação de saldo
// e nada mais: não vira lançamento, não entra no forecast, não mexe na sobra.
//
// RESOLUÇÃO OBRIGATÓRIA (refinamentos 10/10, item 7, regra literal do dono: "não
// pode carregar diferença"): com saldo informado divergente, o fechar só habilita
// quando a diferença está 100% coberta por lançamentos (que movem o esperado) ou
// notas justificadas; enquanto não cobre, a copy diz quanto falta explicar. O
// snapshot e o histórico não mudam de schema: o bloqueio é do ritual, não do motor.
//
// Nada aqui calcula: quem decide é o motor de `lib/fechamento.ts`.
//
// Pele RV-F4B: stepper na gramática da styleguide (bolinha com check mint, conector
// hairline), números do ritual em display, e o "R$ 0 de diferença" CELEBRADO em mint
// com um toque de magenta e confete contido (tokens confetti da F1).

import { CSSProperties, Fragment, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, CreditCard, Landmark, ListChecks, Lock,
  Wallet,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  diferenca as calcularDiferenca, execucaoDoMes, fecharMes as snapshotDoMes,
  ItemExecutavel, itensExecutaveis, pendentesDoMes, podeFechar, realizadoDoItem,
  saldoEsperado,
} from "@/lib/fechamento";
import { fmtBRL, mesLabel, mesLongo } from "@/lib/outliers";
import { liquidoCaixinhasNoMes } from "@/lib/caixinhas";
import { textoDeMoeda } from "@/lib/moeda";
import { SeletorCategoria } from "@/components/outliers/SeletorCategoria";
import { categoriasAgrupadasDoEstado, categoriasDoEstado } from "@/lib/categorias";
import { contasCorrentes, saldoPorConta } from "@/lib/contas";
import { contasDoEstado } from "@/lib/patrimonio";
import { dataPadraoDoSaldo } from "@/lib/investimentos";
import { caixaTransferenciasNoMes, referenciaDasTransferenciasNoSaldo } from "@/lib/transferencias";
import { Conta, EstadoOutliers, TipoAjuste } from "@/types/outliers";
import { Badge, IconChip, Segmented } from "@/components/outliers/primitives";
import InputMoeda from "@/components/outliers/InputMoeda";
import {
  AvisoDoSaldo, CampoCotacao, ConfirmacoesDasTransferencias, FormSaldoDaConta, LIMIAR_BATIDO, RascunhoDeSaldo,
  SALDO_EM_BRANCO,
} from "@/components/outliers/FormSaldoDaConta";
import {
  dataCurta, ListaAjustes, NumerosDoSnapshot, tituloAjustes,
} from "@/components/outliers/fechamentoUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { cn } from "@/lib/utils";

/** O gradient do ritual: veste o fechar liberado, o "Bateu com o banco" e o concluído. */
const CLASSE_RITUAL =
  "rounded-full bg-brand-gradient font-semibold text-primary-foreground shadow-glow-brand transition-transform hover:scale-[1.02] hover:bg-brand-gradient active:scale-95";

/**
 * Abaixo de meio real o fmtBRL mostraria "R$ 0": para o ritual, é conta batida.
 *
 * A régua mora em `FormSaldoDaConta` desde que o formulário de saldo virou casa própria,
 * e sai daqui de novo para quem já a importava: uma constante, um valor, sem cópia.
 */
export { LIMIAR_BATIDO };

export interface PendenciaDeSaldo {
  /** diferença atual entre o informado e o esperado (lançamentos já movem o esperado) */
  dif: number;
  /** o pedaço da diferença ainda sem lançamento nem nota: o que a copy cobra */
  faltaExplicar: number;
  /** true = o mês não fecha: diferença descoberta é dívida de explicação */
  bloqueia: boolean;
}

/**
 * A REGRA DO DONO, literal: "não pode carregar diferença". Saldo informado
 * divergindo do esperado só deixa fechar quando cada real está coberto: ajuste de
 * lançamento move o próprio esperado (a diferença recalcula menor) e justificativa
 * cobre pelo valor que carrega. Sobrou cobertura a mais, não bloqueia: explicado
 * demais não é diferença descoberta. Sem saldo informado não há divergência
 * conhecida: devolve null e o fechar segue nas regras de sempre do motor.
 */
export function pendenciaDeSaldo(estado: EstadoOutliers, mi: number): PendenciaDeSaldo | null {
  const ex = execucaoDoMes(estado, mi);
  if (!ex.saldoInformado) return null;
  const dif = calcularDiferenca(ex.saldoInformado.valor, saldoEsperado(estado, mi));
  const notas = ex.ajustes.reduce((s, a) => (a.tipo === "justificativa" ? s + a.valor : s), 0);
  const falta = Math.round((dif - notas) * 100) / 100;
  const descoberta = Math.abs(dif) >= LIMIAR_BATIDO
    && Math.abs(falta) >= LIMIAR_BATIDO
    && Math.sign(falta) === Math.sign(dif);
  return { dif, faltaExplicar: descoberta ? falta : 0, bloqueia: descoberta };
}

/** "R$ X a mais que o previsto" / "a menos" / "bateu com o previsto". */
function FraseDiferenca({ dif }: { dif: number }) {
  // menos de meio real arredondaria para "R$ 0 de diferença": é conta batida
  if (Math.abs(dif) < LIMIAR_BATIDO) return <span className="text-muted-foreground">bateu com o previsto</span>;
  return (
    <span className={dif > 0 ? "text-warning-fg" : "text-positive"}>
      {fmtBRL(Math.abs(dif))} {dif > 0 ? "a mais" : "a menos"} que o previsto
    </span>
  );
}

/**
 * Confete CONTIDO da conta batida: explode uma vez dentro da caixa da diferença,
 * com as cores da casa (mint, magenta de celebração e o par do gradiente).
 * Determinístico de propósito: nada de sorteio, o desenho é sempre o mesmo.
 */
function ConfeteContido() {
  const cores = [
    "hsl(var(--positive))", "hsl(var(--accent2))",
    "hsl(var(--primary))", "hsl(var(--primary-glow))",
  ];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="confetti-piece" style={{
          left: "50%", top: "45%",
          background: cores[i % cores.length],
          transform: `rotate(${i * 30}deg)`,
          "--dx": `${Math.cos((i / 12) * Math.PI * 2) * (48 + (i % 3) * 18)}px`,
          "--dy": `${Math.sin((i / 12) * Math.PI * 2) * (40 + ((i + 1) % 3) * 14)}px`,
          animationDelay: `${i * 25}ms`,
        } as CSSProperties} />
      ))}
    </div>
  );
}

// ---------- trilha dos passos ----------

interface PassoDaTrilha {
  n: number;
  rotulo: string;
  Icone: typeof CreditCard;
}

/**
 * A trilha do ritual. Os três passos de sempre MAIS o "Contas", e só quando existe
 * conta cadastrada para perguntar: a numeração de quem não usa patrimônio continua
 * sendo 1, 2 e 3, com a revisão no fim, exatamente como sempre foi.
 */
function passosDoRitual(temContas: boolean): PassoDaTrilha[] {
  return [
    { rotulo: "Faturas", Icone: CreditCard },
    { rotulo: "Saldo", Icone: Landmark },
    ...(temContas ? [{ rotulo: "Contas", Icone: Wallet }] : []),
    { rotulo: "Revisão", Icone: ListChecks },
  ].map((p, i) => ({ ...p, n: i + 1 }));
}

function Trilha({ passos, passo, ir }: {
  passos: PassoDaTrilha[]; passo: number; ir: (n: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      {passos.map((p, i) => {
        const feito = p.n < passo;
        const atual = p.n === passo;
        return (
          <Fragment key={p.n}>
            {i > 0 && <span aria-hidden className="h-px min-w-2 flex-1 bg-border sm:max-w-8" />}
            <button
              type="button"
              onClick={() => ir(p.n)}
              aria-current={atual ? "step" : undefined}
              aria-label={`passo ${p.n}, ${p.rotulo}`}
              className={cn(
                // min-w-0 no lugar do shrink-0: com o passo das contas a trilha tem
                // quatro paradas, e em 390px o rótulo precisa poder truncar em vez de
                // empurrar a linha para fora do diálogo. Onde já cabia, nada muda.
                "group inline-flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
            >
              {/* a bolinha do passo, na gramática da styleguide: feito vira check mint,
                  o atual acende no lime, o futuro espera quieto na hairline */}
              <span
                className={cn(
                  "nums grid h-6 w-6 shrink-0 place-items-center rounded-full border txt-secundario font-semibold transition-colors sm:h-7 sm:w-7",
                  feito ? "border-positive/40 bg-positive/15 text-positive"
                    : atual ? "border-primary/40 bg-primary/15 text-foreground"
                      : "border-border text-muted-foreground group-hover:text-foreground",
                )}
              >
                {feito ? <Check size={12} strokeWidth={3} aria-hidden /> : p.n}
              </span>
              <span className={cn(
                "truncate txt-corpo transition-colors",
                atual ? "font-medium text-foreground" : "text-muted-foreground group-hover:text-foreground",
              )}>
                {p.rotulo}
              </span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

// ---------- passo 1: faturas ----------

function PassoFaturas({ mi }: { mi: number }) {
  const { estado, tickar, destickar } = useOutliers();
  const ex = execucaoDoMes(estado, mi);
  const faturas = useMemo(
    () => itensExecutaveis(estado, mi).filter(i => i.cartao),
    [estado, mi],
  );
  const [rascunho, setRascunho] = useState<Record<string, number | null>>({});

  const confirmar = (item: ItemExecutavel) => {
    const v = rascunho[item.chave] ?? null;
    // Campo em branco envia "veio como previsto"; o contexto materializa esse valor
    // na fatura para uma edição futura das compras não reescrever o que foi pago.
    if (v === null) tickar(mi, item.chave);
    else tickar(mi, item.chave, v);
  };

  if (faturas.length === 0) {
    return (
      <p className="py-4 txt-corpo text-muted-foreground">
        Nenhum cartão com fatura prevista neste mês. Pode seguir direto para o saldo da conta.
      </p>
    );
  }

  const pagas = faturas.filter(i => ex.ticks[i.chave]).length;

  return (
    <div className="space-y-2.5">
      <p className="nums txt-corpo text-muted-foreground">
        {pagas} de {faturas.length} {faturas.length === 1 ? "fatura conferida" : "faturas conferidas"}.
        Digite o total que de fato veio; em branco, o Settle assume o previsto.
      </p>

      {faturas.map(item => {
        const tick = ex.ticks[item.chave];
        const cor = estado.cartoes.find(c => c.nome === item.cartao)?.cor ?? "hsl(var(--primary))";
        const digitado = rascunho[item.chave] ?? null;
        const real = tick ? realizadoDoItem(item, tick) : digitado;

        return (
          <div key={item.chave} className="rounded-xl p-3 hairline item-hover"
            style={{ background: "hsl(var(--secondary) / .4)" }}>
            <div className="flex flex-wrap items-center gap-2.5">
              <IconChip Icone={CreditCard} cor={cor} tamanho={30} />
              <div className="min-w-0 grow basis-40">
                <div className="txt-corpo font-medium">{item.cartao}</div>
                <div className="nums txt-secundario text-muted-foreground">
                  prevista {fmtBRL(item.previsto)}
                  {item.dia != null ? `, vence dia ${item.dia}` : ""}
                </div>
              </div>

              {tick ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="nums font-display text-[15px] font-semibold tracking-tight">{fmtBRL(real ?? 0)}</span>
                  <Badge tone="equilibrado">Paga</Badge>
                  <Button size="sm" variant="ghost"
                    aria-label={`desmarcar a fatura ${item.cartao}`}
                    onClick={() => destickar(mi, item.chave)}>
                    Desmarcar
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <InputMoeda
                    className="h-8 w-[130px] text-right"
                    aria-label={`total real da fatura ${item.cartao}`}
                    placeholder={textoDeMoeda(item.previsto)}
                    valor={rascunho[item.chave] ?? null}
                    onFocus={(e) => e.currentTarget.select()}
                    aoMudar={(v) => setRascunho(r => ({ ...r, [item.chave]: v }))}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmar(item); } }}
                  />
                  <Button size="sm" onClick={() => confirmar(item)}>Marcar como paga</Button>
                </div>
              )}
            </div>

            {real !== null && (
              <div className="nums mt-1.5 pl-[42px] txt-corpo">
                <FraseDiferenca dif={real - item.previsto} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- passo 2: saldo e diferença ----------

// valor-sentinela dos selects de categoria e budget do ajuste ("Sem categoria" /
// "Sem budget"); nunca chega ao estado, vira undefined na gravação
const SEM_ESCOLHA = "sem-escolha";

/**
 * AS CONTAS QUE O PASSO DO SALDO PERGUNTA UMA POR UMA (spec 01/08, item 6).
 *
 * Consequência declarada no brainstorm e aceita por ele: com duas contas correntes
 * cadastradas o ritual muda, porque são dois extratos diferentes e um número só não
 * responde por eles. O `saldoInformado` continua sendo o TOTAL, agora somado das duas, e
 * cada conta guarda o seu em `saldosContas`, que já existe e que o motor lê no mês
 * fechado para reancorar a divisão.
 *
 * A PARTIR DE DUAS, e não de uma: com uma conta corrente cadastrada o saldo dela não é o
 * caixa inteiro (o resto fica no "não classificado"), então somar um campo só e chamar
 * de total seria inventar que não há mais nada. Nesse caso o passo continua sendo o de
 * sempre, e aquela conta segue sendo perguntada no passo "Contas", como sempre foi.
 */
function contasDoSaldoReal(estado: EstadoOutliers): Conta[] {
  const correntes = contasCorrentes(estado);
  return correntes.length >= 2 ? correntes : [];
}

function PassoSaldo({ mi, aoAvancar }: { mi: number; aoAvancar: () => void }) {
  const { estado, setSaldoInformado, setSaldoConta, addAjuste, removerAjuste } = useOutliers();
  const ex = execucaoDoMes(estado, mi);
  const esperado = saldoEsperado(estado, mi);
  // líquido dos movimentos de caixinha com efeito de caixa no mês: resgates - aportes.
  // Tom neutro de propósito: guardar dinheiro não é erro, é o plano acontecendo.
  const liquidoCaixinhas = liquidoCaixinhasNoMes(estado, mi);
  const liquidoTransferencias = caixaTransferenciasNoMes(estado, mi);
  const dataDoSaldo = dataPadraoDoSaldo(estado, mi);
  const [confirmacoesPorConta, setConfirmacoesPorConta] = useState<Record<string, Record<string, boolean>>>({});
  const informado = ex.saldoInformado;
  const dif = informado ? calcularDiferenca(informado.valor, esperado) : null;
  const pend = pendenciaDeSaldo(estado, mi);
  const justificada = ex.ajustes.some(a => a.tipo === "justificativa");

  // com duas contas correntes cadastradas o passo pergunta uma por uma; sem cadastro
  // nenhum ele continua sendo, letra por letra, o passo de sempre
  const contasDivididas = useMemo(() => contasDoSaldoReal(estado), [estado]);
  const dividido = contasDivididas.length > 0;
  const divisao = useMemo(
    () => (dividido ? saldoPorConta(estado, mi) : null),
    [dividido, estado, mi],
  );
  // o CÁLCULO do app, nunca o `saldo` já reancorado no extrato: desde que a divisão passou
  // a obedecer o `saldosContas` de qualquer mês, ler `g.saldo` aqui devolveria de volta o
  // número que ele acabou de digitar, e o passo existe para ele achar a diferença entre os
  // dois. Ver `SaldoDeContaCorrente.calculado` em lib/contas.ts.
  const esperadoDa = new Map((divisao?.contas ?? []).map(g => [g.conta.id, g.calculado]));

  // o campo já abre com o número na mão: o informado da vez, ou o esperado (o caso
  // comum é bater, então confirmar é um clique, não uma digitação)
  const [saldo, setSaldo] = useState<number | null>(() => informado?.valor ?? esperado);
  /**
   * O extrato de cada conta, e ele abre com o que ELE já informou, nunca com a divisão
   * que o app calculou: repartir o esperado entre as duas contas encheria os dois campos
   * com um chute, e confirmar por distração gravaria o chute como fato.
   */
  const [porConta, setPorConta] = useState<Record<string, number | null>>(
    () => Object.fromEntries(
      contasDivididas.map(c => [c.id, ex.saldosContas?.[c.id]?.saldo ?? null]),
    ),
  );
  const [tipo, setTipo] = useState<TipoAjuste>("lancamento");
  const [desc, setDesc] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [categoria, setCategoria] = useState(SEM_ESCOLHA);
  const [budget, setBudget] = useState(SEM_ESCOLHA);
  const [erro, setErro] = useState("");
  /**
   * O VEREDITO ESPERA O GESTO (P1-9 da auditoria de 01/08). Com um informado ANTIGO
   * gravado, o passo abria já celebrando "R$ 0 de diferença / o mês fechou redondo" e
   * medindo o resto das contas divididas antes de qualquer digitação desta visita. A
   * celebração e a leitura do resto só nascem depois de um gesto AQUI DENTRO (digitou
   * um saldo, registrou, "Bateu com o banco"); até lá a caixa convida a informar. A
   * DIFERENÇA DESCOBERTA continua aparecendo de cara, de propósito: dívida de
   * explicação é pendência real, e é ela que o botão da revisão manda resolver aqui.
   * Nada muda na gravação nem na conciliação: é só o momento em que as frases nascem.
   */
  const [gesto, setGesto] = useState(false);

  const gravarSaldo = () => {
    if (saldo === null) { setErro("informe o saldo que está no extrato hoje"); return; }
    setSaldoInformado(mi, saldo);
    setGesto(true);
    setErro("");
  };

  /** a soma do que ele já digitou; conta em branco vale zero só para esta leitura */
  const somaDigitada = Math.round(
    contasDivididas.reduce((s, c) => s + (porConta[c.id] ?? 0), 0) * 100,
  ) / 100;

  /**
   * OS DOIS EXTRATOS DE UMA VEZ: cada conta guarda o seu em `saldosContas` e a SOMA vira
   * o `saldoInformado` do mês, que é o total de sempre. A ordem importa pouco, mas a
   * regra importa muito: nenhum dos dois números é derivado do outro por rateio, os dois
   * saem do banco.
   */
  const gravarSaldos = () => {
    const faltando = contasDivididas.find(c => porConta[c.id] == null);
    if (faltando) { setErro(`informe o saldo de hoje da conta ${faltando.nome}`); return; }
    // Confere o lote antes da primeira gravação para não deixar só uma ponta informada.
    for (const c of contasDivididas) {
      const referencia = referenciaDasTransferenciasNoSaldo(estado, c.id, dataDoSaldo, confirmacoesPorConta[c.id]);
      if (referencia.erro) { setErro(referencia.erro); return; }
    }
    for (const c of contasDivididas) setSaldoConta(mi, c.id, porConta[c.id] as number, undefined, dataDoSaldo, confirmacoesPorConta[c.id]);
    setSaldoInformado(mi, somaDigitada);
    setGesto(true);
    setErro("");
  };

  /** O caminho feliz em UM clique: informado = esperado, gravado, próximo passo. */
  const bateuComOBanco = () => {
    setSaldoInformado(mi, esperado);
    setSaldo(esperado);
    setGesto(true);
    setErro("");
    aoAvancar();
  };

  const registrar = () => {
    const d = desc.trim();
    if (d === "") { setErro("descreva o ajuste, senão o histórico fica mudo"); return; }
    if (tipo === "lancamento") {
      const v = valor;
      if (v === null || v === 0) {
        setErro("informe o valor do lançamento: positivo entrou na conta, negativo saiu");
        return;
      }
      addAjuste(mi, {
        descricao: d, valor: v, tipo,
        categoria: categoria === SEM_ESCOLHA ? undefined : categoria,
        budget: budget === SEM_ESCOLHA ? undefined : budget,
      });
    } else {
      addAjuste(mi, { descricao: d, valor: dif ?? 0, tipo });
    }
    setDesc("");
    setValor(null);
    setErro("");
  };

  // abaixo de meio real a tela mostraria "R$ 0": isso é conta batida, nunca alarme
  const contaBatida = dif !== null && Math.abs(dif) < 0.5;
  // a celebração é do gesto DESTA visita (P1-9): informado velho não fecha mês nenhum
  const bateu = contaBatida && gesto;
  // sem gesto, conta batida velha volta ao convite; diferença descoberta segue à vista
  const neutro = dif === null || (contaBatida && !gesto);
  const corDif = neutro || bateu
    ? "hsl(var(--positive))"
    : "hsl(var(--warning))";

  return (
    <div className="space-y-3">
      {/* o papel do passo, curto e direto (item 7): o banco é a fonte da verdade */}
      <p className="txt-corpo">
        <span className="font-semibold">Abre o app do banco e confere o saldo real da conta.</span>{" "}
        <span className="text-muted-foreground">bateu, é um clique; divergiu, a diferença se explica aqui</span>
      </p>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl p-3.5 hairline" style={{ background: "hsl(var(--secondary) / .4)" }}>
          <div className="flex items-center gap-2.5">
            <IconChip Icone={Landmark} cor="hsl(var(--primary))" tamanho={28} />
            <span className="txt-corpo text-muted-foreground">Saldo esperado pelo Settle</span>
          </div>
          <div className={cn("nums mt-1 font-display text-[26px] font-semibold tracking-tight",
            esperado >= 0 ? "text-foreground" : "text-negative")}>
            {fmtBRL(esperado)}
          </div>
          <p className="mt-0.5 txt-secundario text-muted-foreground">
            último mês fechado mais tudo que foi marcado neste
          </p>
          {liquidoCaixinhas !== 0 && (
            <p className="nums mt-1 txt-secundario text-muted-foreground">
              Movimentos de caixinhas: <b className="text-foreground">{fmtBRL(liquidoCaixinhas, true)}</b>
            </p>
          )}
          {liquidoTransferencias !== 0 && <p className="nums mt-1 txt-secundario text-muted-foreground">
            Transferências entre caixa e investimentos: <b className="text-foreground">{fmtBRL(liquidoTransferencias, true)}</b>
          </p>}
        </div>

        <div className="rounded-xl p-3.5 hairline" style={{ background: "hsl(var(--secondary) / .4)" }}>
          <div className="txt-corpo text-muted-foreground">
            {dividido ? "Saldo real de cada conta" : "Saldo real da conta"}
          </div>

          {dividido ? (
            <div className="mt-1.5 space-y-2.5">
              {contasDivididas.map(c => (
                <div key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <div className="min-w-0 flex-1 basis-24">
                    <div className="truncate txt-corpo font-medium">{c.nome}</div>
                    <div className="nums txt-secundario text-muted-foreground">
                      o Settle conta {fmtBRL(esperadoDa.get(c.id) ?? 0)} aqui
                    </div>
                  </div>
                  <InputMoeda
                    className="h-9 w-[140px] text-right" permitirNegativo
                    aria-label={`saldo real da conta ${c.nome}`}
                    placeholder="saldo do extrato"
                    valor={porConta[c.id] ?? null}
                    aoMudar={(v) => { setPorConta(p => ({ ...p, [c.id]: v })); setGesto(true); }}
                    onFocus={(e) => e.currentTarget.select()}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); gravarSaldos(); } }}
                  />
                  <div className="w-full">
                    <ConfirmacoesDasTransferencias contaId={c.id} data={dataDoSaldo}
                      confirmacoes={confirmacoesPorConta[c.id]}
                      onChange={confirmacoes => setConfirmacoesPorConta(atual => ({ ...atual, [c.id]: confirmacoes }))} />
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={gravarSaldos}>
                  Registrar os saldos
                </Button>
                <span className="nums txt-corpo text-muted-foreground">
                  soma: <b className="text-foreground">{fmtBRL(somaDigitada)}</b>
                </span>
              </div>
              {/* por que o atalho de um clique não existe aqui: repartir o esperado entre
                  as duas contas seria o app escolhendo por ele, e é isso que a spec proíbe */}
              <p className="txt-secundario leading-relaxed text-muted-foreground">
                A soma das contas é o saldo do mês, e é ela que o Settle compara com o esperado.
                São extratos diferentes, então não há atalho de um clique: repartir o
                esperado sozinho seria o app escolhendo por você.
              </p>
              {divisao && divisao.naoClassificado >= LIMIAR_BATIDO && (
                <p className="nums txt-secundario leading-relaxed text-muted-foreground">
                  Do que o Settle espera, {fmtBRL(divisao.naoClassificado)} ainda não
                  têm conta declarada. Diga de qual conta sai cada linha em Lançamentos e essa
                  parte encolhe até sumir.
                </p>
              )}
              {/* o resto negativo tem sinal e significado próprios: as contas somam MAIS do
                  que o Settle calculou, e chamar isso de "falta classificar" seria cobrar um
                  trabalho que não existe. Ver `naoClassificado` em lib/contas.ts. Só nasce
                  depois de um gesto desta visita (P1-9): medido sobre saldos velhos, o
                  veredito chegava antes de qualquer digitação. */}
              {gesto && divisao && divisao.naoClassificado <= -LIMIAR_BATIDO && (
                <p className="nums txt-secundario leading-relaxed text-muted-foreground">
                  As contas somam {fmtBRL(-divisao.naoClassificado)} a mais do que o Settle
                  calculou para elas. Não é erro: é a diferença que o fechamento deste passo
                  existe para registrar.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <InputMoeda
                  className="h-9 w-[150px] text-right" permitirNegativo
                  aria-label="Saldo real da conta"
                  placeholder="saldo do extrato"
                  valor={saldo}
                  aoMudar={(v) => { setSaldo(v); setGesto(true); }}
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); gravarSaldo(); } }}
                />
                <Button size="sm" variant="secondary" onClick={gravarSaldo}>Registrar saldo</Button>
              </div>
              {/* o atalho do caso comum: o banco confirmou o número que o Settle esperava */}
              <div className="mt-2">
                <Button size="sm" onClick={bateuComOBanco} className={CLASSE_RITUAL}>
                  Bateu com o banco
                </Button>
              </div>
            </>
          )}

          <p className="nums mt-1.5 txt-secundario text-muted-foreground">
            {informado
              ? `informado ${fmtBRL(informado.valor)} em ${dataCurta(informado.em)}`
              : "nenhum saldo informado ainda neste mês"}
          </p>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl px-3.5 py-3"
        style={{
          background: `color-mix(in srgb, ${corDif} ${bateu ? 10 : 8}%, transparent)`,
          border: `1px solid color-mix(in srgb, ${corDif} ${bateu ? 40 : 32}%, transparent)`,
        }}>
        {dif === null || (contaBatida && !gesto) ? (
          <p className="txt-corpo text-muted-foreground">
            {dividido
              ? "Informe o saldo de cada conta e o Settle aponta a diferença aqui."
              : "Informe o saldo do extrato acima e o Settle aponta a diferença aqui."}
          </p>
        ) : bateu ? (
          /* conta batida é MARCO: mint em display, toque de magenta e confete contido */
          <div className="py-1 text-center">
            <ConfeteContido />
            <div className="nums font-display text-[26px] font-bold tracking-tight text-positive">
              🎉 R$ 0 de diferença
            </div>
            <p className="mt-0.5 txt-corpo">
              <span className="font-semibold text-accent2">o mês fechou redondo.</span>{" "}
              <span className="text-muted-foreground">
                a conta bate com o extrato: pode seguir para a revisão
              </span>
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="txt-corpo text-muted-foreground">Diferença</span>
              <span className="nums font-display text-[28px] font-bold tracking-tight text-warning-fg">
                {fmtBRL(dif, true)}
              </span>
            </div>
            <p className="mt-0.5 txt-corpo text-muted-foreground">
              {dif > 0
                ? "o extrato tem mais do que o Settle esperava: falta registrar algo que entrou"
                : "o extrato tem menos do que o Settle esperava: falta registrar algo que saiu"}
            </p>
            {/* a copy viva da resolução obrigatória: cobre, e o número abaixa até liberar */}
            {pend?.bloqueia ? (
              <p className="nums mt-1.5 txt-corpo font-semibold text-warning-fg">
                falta explicar {fmtBRL(Math.abs(pend.faltaExplicar))}: o mês não fecha carregando diferença
              </p>
            ) : (
              <p className="mt-1.5 txt-corpo font-medium text-positive">
                diferença coberta pelos ajustes: pode seguir para a revisão
              </p>
            )}
          </>
        )}
      </div>

      <div className="rounded-xl p-3.5 hairline">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="txt-corpo font-semibold">Resolver a diferença</div>
          <Segmented
            ariaLabel="tipo do ajuste"
            valor={tipo}
            onChange={(v) => { setTipo(v); setErro(""); }}
            opcoes={[
              { valor: "lancamento" as TipoAjuste, rotulo: "Lançar movimento" },
              { valor: "justificativa" as TipoAjuste, rotulo: "Justificar" },
            ]}
          />
        </div>

        <p className="mt-1.5 txt-corpo text-muted-foreground">
          {tipo === "lancamento"
            ? "o lançamento entra no caixa do mês e move o saldo esperado, com categoria e budget para o acompanhamento"
            : "a justificativa fica só como nota: não move o caixa, mas libera o fechamento"}
        </p>

        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="aj-desc">Descrição</Label>
            <Input id="aj-desc" value={desc} onChange={(e) => setDesc(e.target.value)}
              placeholder={tipo === "lancamento" ? "ex.: taxa do banco" : "ex.: conferido no extrato, sem pendência"} />
          </div>

          {tipo === "lancamento" && (
            <div className="grid gap-1.5">
              <Label htmlFor="aj-valor">Valor (positivo entrou, negativo saiu)</Label>
              <div className="flex items-center gap-2">
                <InputMoeda id="aj-valor" className="text-right" permitirNegativo
                  valor={valor} aoMudar={setValor} />
                {dif !== null && dif !== 0 && (
                  <Button type="button" size="sm" variant="secondary" className="shrink-0"
                    onClick={() => setValor(dif)}>
                    usar {fmtBRL(dif, true)}
                  </Button>
                )}
              </div>
            </div>
          )}

          {tipo === "lancamento" && (
            <div className="grid gap-1.5">
              <Label htmlFor="aj-categoria">Categoria</Label>
              {/* as categorias do PLANO (spec 31/07, item 3), não mais a constante:
                  quem renomeou uma categoria em Configurações precisa ver o nome novo
                  aqui também, senão o ajuste do fechamento recriaria o antigo */}
              <SeletorCategoria
                id="aj-categoria"
                valor={categoria}
                categorias={categoriasDoEstado(estado)}
                grupos={categoriasAgrupadasDoEstado(estado)}
                onValueChange={setCategoria}
                className="h-10 text-sm"
                extra={{ valor: SEM_ESCOLHA, rotulo: "Sem categoria" }}
              />
            </div>
          )}

          {tipo === "lancamento" && estado.budgets.length > 0 && (
            <div className="grid gap-1.5">
              <Label htmlFor="aj-budget">Budget</Label>
              <Select value={budget} onValueChange={setBudget}>
                <SelectTrigger id="aj-budget"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  <SelectItem value={SEM_ESCOLHA}>Sem budget</SelectItem>
                  {estado.budgets.map(b => <SelectItem key={b.id} value={b.id}>{b.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {erro && (
          <p role="alert" className="mt-2 flex items-center gap-1.5 txt-corpo text-warn">
            <AlertTriangle size={13} aria-hidden /> {erro}
          </p>
        )}

        <div className="mt-2.5">
          {/* rótulo diferente do rótulo da aba de propósito: dois controles com o mesmo
              nome, um ao lado do outro, é convite a errar o clique. */}
          <Button size="sm" onClick={registrar}>
            {tipo === "lancamento" ? "Registrar lançamento" : "Registrar justificativa"}
          </Button>
        </div>
      </div>

      {ex.ajustes.length > 0 && (
        <div className="space-y-1.5">
          <div className="eyebrow">ajustes deste mês</div>
          <ListaAjustes ajustes={ex.ajustes} aoRemover={(id) => removerAjuste(mi, id)} />
          {justificada && (
            <p className="txt-secundario text-muted-foreground">
              com uma justificativa registrada, o fechamento libera mesmo com item em aberto
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- passo das contas: atualize os saldos (spec 31/07, item 1) ----------

/**
 * As contas que ESTE passo pergunta: as cadastradas, sem a Principal. O saldo dela é o
 * do extrato, que o passo do saldo já perguntou, e perguntar o mesmo número duas vezes
 * seria pedir a ele que escolhesse em qual dos dois acreditar.
 *
 * Pelo MESMO motivo saem daqui as contas correntes da divisão (spec 01/08, item 6):
 * quando são duas ou mais, quem as pergunta é o passo do saldo, uma por uma. Sozinhas no
 * cadastro elas continuam sendo perguntadas aqui, como sempre foram.
 */
function contasParaPerguntar(estado: EstadoOutliers): Conta[] {
  const noSaldo = new Set(contasDoSaldoReal(estado).map(c => c.id));
  return contasDoEstado(estado).filter(c => !c.principal && !noSaldo.has(c.id));
}

function PassoContas({ mi, aoAvancar }: { mi: number; aoAvancar: () => void }) {
  const { estado, setSaldoConta, setCotacaoDolar } = useOutliers();
  const ex = execucaoDoMes(estado, mi);
  const contas = useMemo(() => contasParaPerguntar(estado), [estado]);
  const principal = contasDoEstado(estado).find(c => c.principal);
  /** as contas correntes que o passo do saldo já perguntou, e que por isso não estão aqui */
  const daDivisao = useMemo(() => contasDoSaldoReal(estado), [estado]);
  const temDolar = contas.some(c => c.moeda === "USD");

  const [rascunhos, setRascunhos] = useState<Record<string, RascunhoDeSaldo>>({});
  const [cotacao, setCotacao] = useState<number | null>(() => ex.cotacaoDolar ?? null);
  const [erro, setErro] = useState("");

  const rascunhoDe = (id: string) => rascunhos[id] ?? SALDO_EM_BRANCO;

  const registrar = (conta: Conta) => {
    const r = rascunhoDe(conta.id);
    if (r.saldo === null) {
      setErro(`informe o saldo de hoje da conta ${conta.nome}`);
      return;
    }
    // rendimento em branco vai em branco: o motor guarda a AUSÊNCIA, não um zero
    const resultado = setSaldoConta(mi, conta.id, r.saldo, r.rendimento ?? undefined, r.data, r.confirmacoesTransferencias);
    if (!resultado.ok) { setErro(resultado.erro!); return; }
    setErro("");
  };

  const gravarCotacao = () => {
    if (cotacao === null || cotacao <= 0) {
      setErro("informe a cotação do dólar de hoje, ou siga sem ela");
      return;
    }
    setCotacaoDolar(mi, cotacao);
    setErro("");
  };

  return (
    <div className="space-y-2.5">
      <p className="txt-corpo">
        <span className="font-semibold">Atualize o saldo das suas contas.</span>{" "}
        <span className="text-muted-foreground">
          é só movimentação de saldo: nada aqui vira lançamento, entra na previsão ou mexe na sobra
        </span>
      </p>

      {contas.map(conta => (
        <FormSaldoDaConta key={conta.id} conta={conta} mi={mi}
          rascunho={rascunhoDe(conta.id)}
          aoMudar={(r) => setRascunhos(rs => ({ ...rs, [conta.id]: r }))}
          aoRegistrar={() => registrar(conta)} />
      ))}

      {temDolar && (
        <CampoCotacao
          valor={cotacao} aoMudar={setCotacao} aoGravar={gravarCotacao}
          gravada={ex.cotacaoDolar}
        />
      )}

      {erro && <AvisoDoSaldo texto={erro} />}

      {principal && (
        <p className="txt-secundario text-muted-foreground">
          A {principal.nome} não entra nesta lista: o saldo dela é o do extrato, que você
          já conferiu no passo do saldo{daDivisao.length > 0 ? ", junto do de cada conta corrente" : ""}.
        </p>
      )}

      {/* PULÁVEL, e dito na tela: quem não quiser atualizar hoje não fica preso aqui */}
      <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
        <Button size="sm" variant="ghost" onClick={aoAvancar}>Pular este passo</Button>
        <span className="txt-corpo text-muted-foreground">
          nada aqui é obrigatório: o mês fecha do mesmo jeito
        </span>
      </div>
    </div>
  );
}

// ---------- passo 3: revisão ----------

function PassoRevisao({ mi, aoFechar, irParaSaldo }: {
  mi: number; aoFechar: () => void; irParaSaldo: () => void;
}) {
  const { estado } = useOutliers();
  const ex = execucaoDoMes(estado, mi);
  const snap = useMemo(() => snapshotDoMes(estado, mi), [estado, mi]);
  const pendentes = useMemo(() => pendentesDoMes(estado, mi), [estado, mi]);
  const pendSaldo = pendenciaDeSaldo(estado, mi);
  // as regras de sempre do motor MAIS a resolução obrigatória do item 7: diferença
  // com o banco descoberta trava o fechar até cada real ter lançamento ou nota
  const liberado = podeFechar(estado, mi) && !pendSaldo?.bloqueia;

  return (
    <div className="space-y-3">
      <NumerosDoSnapshot snap={snap} />

      {estado.budgets.length > 0 && (
        <div className="rounded-xl p-3.5 hairline">
          <div className="txt-corpo font-semibold">Budgets consumidos</div>
          <ul className="mt-2 space-y-1.5">
            {estado.budgets.map(b => {
              const c = snap.budgetsConsumidos[b.id] ?? 0;
              return (
                <li key={b.id} className="flex items-baseline justify-between gap-3 txt-corpo">
                  <span>{b.nome}</span>
                  <span className="nums">
                    <b className={cn("font-semibold", b.teto > 0 && c > b.teto && "text-warning-fg")}>{fmtBRL(c)}</b>
                    <span className="text-muted-foreground"> de {fmtBRL(b.teto)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="rounded-xl p-3.5 hairline">
        <div className="txt-corpo font-semibold">
          {tituloAjustes(ex.ajustes.length, "Nenhum ajuste registrado")}
        </div>
        <div className="mt-2">
          <ListaAjustes ajustes={ex.ajustes} />
          {ex.ajustes.length === 0 && (
            <p className="txt-corpo text-muted-foreground">
              {!liberado
                ? "A revisão ainda tem pendências. Confira os avisos abaixo antes de fechar."
                : ex.saldoInformado
                  ? "O extrato informado está conciliado. Revise os dados antes de fechar."
                  : "Confira o saldo do extrato antes de concluir a revisão."}
            </p>
          )}
        </div>
      </div>

      {pendSaldo?.bloqueia && (
        <div role="alert" className="rounded-xl px-3.5 py-3"
          style={{
            background: "color-mix(in srgb, hsl(var(--warning)) 8%, transparent)",
            border: "1px solid color-mix(in srgb, hsl(var(--warning)) 32%, transparent)",
          }}>
          <div className="flex items-center gap-2 txt-corpo font-semibold">
            <AlertTriangle size={14} className="text-warning-fg" aria-hidden />
            <span className="nums">falta explicar {fmtBRL(Math.abs(pendSaldo.faltaExplicar))} da diferença com o banco</span>
          </div>
          <p className="mt-1 txt-corpo text-muted-foreground">
            O mês não fecha carregando diferença: cada real vira lançamento ou nota
            justificada no passo do saldo, e este botão libera sozinho.
          </p>
          <div className="mt-2">
            <Button size="sm" variant="secondary" onClick={irParaSaldo}>
              Resolver no passo do saldo
            </Button>
          </div>
        </div>
      )}

      {!podeFechar(estado, mi) && (
        <div role="alert" className="rounded-xl px-3.5 py-3"
          style={{
            background: "color-mix(in srgb, hsl(var(--warning)) 8%, transparent)",
            border: "1px solid color-mix(in srgb, hsl(var(--warning)) 32%, transparent)",
          }}>
          <div className="flex items-center gap-2 txt-corpo font-semibold">
            <AlertTriangle size={14} className="text-warning-fg" aria-hidden />
            {pendentes.length} {pendentes.length === 1 ? "item ainda em aberto" : "itens ainda em aberto"}
          </div>
          <p className="mt-1 txt-corpo text-muted-foreground">
            {pendentes.some(p => p.cartao)
              ? "Fatura sem pagamento não fecha o mês: marque como paga no passo das faturas."
              : "Marque no checklist da Visão Geral, ou registre uma justificativa no passo do saldo."}
            {" "}Em aberto: {pendentes.slice(0, 5).map(p => p.descricao).join(", ")}
            {pendentes.length > 5 ? ` e mais ${pendentes.length - 5}` : ""}.
          </p>
        </div>
      )}

      {liberado && pendentes.length > 0 && (
        <p className="nums txt-corpo text-muted-foreground">
          {pendentes.length} {pendentes.length === 1 ? "item segue" : "itens seguem"} em aberto, cobertos pela
          justificativa registrada. Ao fechar, {pendentes.length === 1 ? "ele passa" : "eles passam"} para{" "}
          {mesLabel(estado, mi + 1)} com o mesmo valor e {pendentes.length === 1 ? "espera" : "esperam"} o seu tique lá.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {/* tudo pronto, o botão veste o gradient da casa: é O momento do ritual */}
        <Button disabled={!liberado} onClick={aoFechar} className={cn(liberado && CLASSE_RITUAL)}>
          <Lock size={14} className="mr-1.5" aria-hidden /> Fechar o mês
        </Button>
        <span className="txt-corpo text-muted-foreground">
          o retrato fica gravado e vira a base do saldo dos próximos meses
        </span>
      </div>
    </div>
  );
}

// ---------- o wizard ----------

export default function WizardFechamento({ mi, open, onOpenChange }: {
  mi: number; open: boolean; onOpenChange: (o: boolean) => void;
}) {
  const { estado, fecharMes } = useOutliers();
  const [passo, setPasso] = useState(1);
  const [concluido, setConcluido] = useState(false);
  const rotulo = mesLongo(estado, mi);
  // sem conta cadastrada não há o que perguntar, e o ritual segue com os três passos de
  // sempre: o passo das contas nasce da existência do cadastro, não de uma opção
  const temContas = contasParaPerguntar(estado).length > 0;
  const passos = useMemo(() => passosDoRitual(temContas), [temContas]);
  const ultimo = passos.length;

  const mudar = (o: boolean) => {
    onOpenChange(o);
    if (!o) { setPasso(1); setConcluido(false); }
  };

  const confirmarFechamento = () => {
    // cinto e suspensório da regra do dono: mesmo que o botão escape, diferença
    // descoberta não fecha (o disabled do PassoRevisao é a primeira barreira)
    if (pendenciaDeSaldo(estado, mi)?.bloqueia) return;
    fecharMes(mi);
    setConcluido(true);
  };

  const saldoFinal = execucaoDoMes(estado, mi).fechado?.saldoFinal ?? 0;

  return (
    <Dialog open={open} onOpenChange={mudar}>
      {/* A ANATOMIA DO RITUAL (24/08, o "tá tudo zoado" dele): cabeçalho e trilha
          FIXOS, o passo rolando no meio, e o rodapé Voltar/Avançar SEMPRE à vista. O
          precedente é a janela de conferir fatura: miolo em coluna com overflow-hidden,
          e a rolagem mora só na região do passo. Antes disso o rodapé vivia no fim de
          uma rolagem de 900px, e abrir o wizard era procurar os botões. */}
      <DialogoDaCasa tamanho="largo" marca="fechamento do mês"
        classeDoMiolo="flex min-h-0 flex-col gap-4 overflow-hidden">
        <DialogHeader className="shrink-0">
          <p className="eyebrow">ritual de fechamento</p>
          <DialogTitle>
            {concluido ? `${rotulo} está fechado` : `Fechamento de ${rotulo}`}
          </DialogTitle>
          <DialogDescription>
            {concluido
              ? "o retrato do mês foi gravado e vira a base do saldo daqui pra frente"
              : "confira as faturas, acerte o saldo da conta e grave o retrato do mês"}
          </DialogDescription>
        </DialogHeader>

        {concluido ? (
          <div className="py-2">
            <div className="flex items-center gap-3">
              <IconChip Icone={Check} cor="hsl(var(--positive))" tamanho={40} />
              <div>
                <div className="text-[14px] font-semibold">Fechado com o saldo do extrato.</div>
                <div className="nums mt-0.5 txt-corpo text-muted-foreground">
                  saldo final gravado: {fmtBRL(saldoFinal)}
                </div>
              </div>
            </div>
            <p className="mt-3 txt-corpo text-muted-foreground">
              A Visão Geral de {rotulo} passa a mostrar o real ao lado do plano. Dá para reabrir
              quando quiser: o registro do fechamento não se perde.
            </p>
            <div className="mt-3.5">
              <Button onClick={() => mudar(false)} className={CLASSE_RITUAL}>
                Ver o histórico do mês
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="shrink-0">
              <Trilha passos={passos} passo={passo} ir={setPasso} />
            </div>

            {/* SÓ ESTA REGIÃO ROLA (o atributo é contrato de diagnóstico, §5): o passo
                comprido desce sem levar a trilha junto nem esconder a navegação */}
            <div data-regiao-do-passo
              className="min-h-[220px] flex-1 overflow-y-auto overscroll-contain pr-1 pt-1 scrollbar-thin">
              {passo === 1 && <PassoFaturas mi={mi} />}
              {passo === 2 && <PassoSaldo mi={mi} aoAvancar={() => setPasso(3)} />}
              {passo === 3 && temContas && (
                <PassoContas mi={mi} aoAvancar={() => setPasso(ultimo)} />
              )}
              {passo === ultimo && (
                <PassoRevisao mi={mi} aoFechar={confirmarFechamento} irParaSaldo={() => setPasso(2)} />
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/70 pt-3">
              <Button variant="ghost" disabled={passo === 1} onClick={() => setPasso(passo - 1)}>
                <ArrowLeft size={14} className="mr-1.5" aria-hidden /> Voltar
              </Button>
              {passo < ultimo ? (
                <Button variant="secondary" onClick={() => setPasso(passo + 1)}>
                  Avançar <ArrowRight size={14} className="ml-1.5" aria-hidden />
                </Button>
              ) : (
                <span className="nums txt-corpo text-muted-foreground">
                  passo {ultimo} de {ultimo}
                </span>
              )}
            </div>
          </>
        )}
      </DialogoDaCasa>
    </Dialog>
  );
}
