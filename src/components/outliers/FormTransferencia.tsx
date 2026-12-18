import { FormEvent, useId, useState } from "react";
import { ArrowRight, ArrowRightLeft } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import type { Aporte, Conta, TransferenciaInterna } from "@/types/outliers";
import { contasParaTransferencia, pendenciasDeSaldoDaTransferencia, validarTransferencia } from "@/lib/transferencias";
import { previaDaTransferencia, movimentosCompativeisComTransferencia } from "@/lib/previaTransferencia";
import { nomeDaMetaDoMovimento } from "@/lib/caixinhas";
import { hojeISO } from "@/lib/avulsas";
import { fmtBRLcent, mesLabel } from "@/lib/outliers";
import { cn } from "@/lib/utils";
import InputMoeda from "@/components/outliers/InputMoeda";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DecisoesDeSaldo = Record<string, boolean>;

function nomeDaConta(conta: Conta): string {
  return [conta.nome, conta.instituicao, conta.moeda].filter(Boolean).join(" · ");
}

function OpcoesDeConta({
  contas, todas, valor, outraPonta, mudar, id, testId,
}: {
  contas: Conta[]; todas: Conta[]; valor: string; outraPonta: string;
  mudar: (id: string) => void; id: string; testId: string;
}) {
  const correntes = contas.filter(c => c.tipo === "corrente");
  const investimentos = contas.filter(c => c.tipo === "investimento");
  const usd = todas.filter(c => (c.tipo === "corrente" || c.tipo === "investimento")
    && c.moeda === "USD" && !c.principal);
  return (
    <select id={id} data-testid={testId} value={valor} onChange={e => mudar(e.target.value)}
      className="h-11 w-full min-w-0 rounded-xl border border-input bg-background/40 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <option value="">Escolha a conta</option>
      {correntes.length > 0 && <optgroup label="Contas correntes em reais">
        {correntes.map(c => <option key={c.id} value={c.id} disabled={c.id === outraPonta}>{nomeDaConta(c)}</option>)}
      </optgroup>}
      {investimentos.length > 0 && <optgroup label="Investimentos em reais">
        {investimentos.map(c => <option key={c.id} value={c.id} disabled={c.id === outraPonta}>{nomeDaConta(c)}</option>)}
      </optgroup>}
      {usd.length > 0 && <optgroup label="Dólar, ainda não disponível">
        {usd.map(c => <option key={c.id} value={c.id} disabled title="Transferências em dólar ainda não estão disponíveis.">
          {nomeDaConta(c)} · indisponível
        </option>)}
      </optgroup>}
    </select>
  );
}

function textoDaPonta(ponta: ReturnType<typeof previaDaTransferencia>["origem"], verbo: string) {
  if (!ponta) return null;
  const quantia = fmtBRLcent(Math.abs(ponta.delta));
  if (ponta.aguardaConfirmacao) {
    return `${ponta.conta.nome}: confirme se a transferência já está incluída no saldo informado para ver o saldo depois.`;
  }
  if (ponta.saldoAntes !== undefined && ponta.saldoDepois === undefined) {
    return `${ponta.conta.nome}: ${verbo} ${quantia}. A prévia depende da conferência deste registro.`;
  }
  if (ponta.saldoAntes === undefined || ponta.saldoDepois === undefined) {
    return `${ponta.conta.nome}: ${verbo} ${quantia}. Saldo total desconhecido até informar uma referência.`;
  }
  return `${ponta.conta.nome}: ${fmtBRLcent(ponta.saldoAntes)} antes, ${fmtBRLcent(ponta.saldoDepois)} depois.`;
}

export function FormTransferencia({ inicial, aoConcluir, aoCancelar, focarValor = true, compacto = false }: {
  inicial?: TransferenciaInterna;
  aoConcluir?: () => void;
  aoCancelar?: () => void;
  /** Alternar pela cápsula mantém o foco no seletor. */
  focarValor?: boolean;
  /** O popover do + é estreito mesmo no desktop. */
  compacto?: boolean;
}) {
  const { estado, upsertTransferencia } = useOutliers();
  const id = useId();
  const contas = contasParaTransferencia(estado);
  const [valor, setValor] = useState<number | null>(inicial?.valor ?? null);
  const [data, setData] = useState(inicial?.data ?? hojeISO());
  const [origem, setOrigem] = useState(inicial?.contaOrigem ?? "");
  const [destino, setDestino] = useState(inicial?.contaDestino ?? "");
  const [descricao, setDescricao] = useState(inicial?.descricao ?? "");
  const [erro, setErro] = useState<string>();
  const [confirmacoes, setConfirmacoes] = useState<DecisoesDeSaldo>({});
  const aporteVinculado = inicial
    ? (estado.aportes ?? []).find(a => a.transferenciaId === inicial.id)
    : undefined;
  const [movimentoId, setMovimentoId] = useState("");
  const reiniciarConferencia = () => {
    setConfirmacoes({});
    setMovimentoId("");
    setErro(undefined);
  };
  const dados = { ...(inicial ? { id: inicial.id } : {}), data, valor: valor ?? 0,
    contaOrigem: origem, contaDestino: destino, ...(descricao.trim() ? { descricao: descricao.trim() } : {}) };
  const erroAtual = validarTransferencia(estado, dados);
  const pendencias = erroAtual ? [] : pendenciasDeSaldoDaTransferencia(estado, dados as TransferenciaInterna);
  const movimentos = erroAtual ? [] : movimentosCompativeisComTransferencia(estado, dados);
  const vinculoEscolhido = movimentos.some(m => m.id === movimentoId) ? movimentoId : undefined;
  const previa = previaDaTransferencia(estado, dados as TransferenciaInterna, confirmacoes, vinculoEscolhido);
  const precisaConfirmar = pendencias.some(p => confirmacoes[p.chave] === undefined);

  function salvar(e: FormEvent) {
    e.preventDefault();
    if (erroAtual) { setErro(erroAtual); return; }
    if (precisaConfirmar) {
      setErro("Confira se cada transferência anterior já está incluída no saldo informado.");
      return;
    }
    const resultado = upsertTransferencia(dados, confirmacoes, inicial ? undefined : vinculoEscolhido);
    if (!resultado.ok) { setErro(resultado.erro ?? "Não foi possível salvar a transferência."); return; }
    setErro(undefined);
    aoConcluir?.();
  }

  const estiloSelect = "h-11 w-full min-w-0 rounded-xl border border-input bg-background/40 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const origemTexto = textoDaPonta(previa.origem, "sai");
  const destinoTexto = textoDaPonta(previa.destino, "entra");
  const caixaTexto = previa.caixa === 0 ? "O caixa disponível não muda."
    : `O caixa disponível ${previa.caixa > 0 ? "aumenta" : "diminui"} ${fmtBRLcent(Math.abs(previa.caixa))}.`;
  return (
    <form data-testid="form-transferencia" onSubmit={salvar} className="grid min-w-0 gap-4">
      {contas.length < 2 && <p role="status" className="rounded-lg border border-border p-3 txt-corpo">
        Cadastre duas contas individuais em reais para registrar uma transferência.
      </p>}
      <div className="grid min-w-0 gap-2 border-b border-border/70 pb-5 pt-1 text-center">
        <Label htmlFor={`${id}-valor`} className="text-sm text-muted-foreground">Valor (R$)</Label>
        <InputMoeda id={`${id}-valor`} data-testid="transferencia-valor" valor={valor} aoMudar={v => {
          setValor(v);
          reiniciarConferencia();
        }}
          autoFocus={focarValor} onFocus={e => e.currentTarget.select()}
          className="h-auto w-full rounded-none border-0 bg-transparent p-0 text-center font-display text-5xl font-bold leading-none tracking-tight placeholder:text-muted-foreground/40 focus-visible:ring-0 focus-visible:ring-offset-0 md:text-5xl" />
      </div>
      <div className={cn("grid min-w-0 gap-3", !compacto && "sm:grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)]")}>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={`${id}-origem`}>Conta de origem</Label>
          <OpcoesDeConta id={`${id}-origem`} testId="transferencia-origem" contas={contas} todas={estado.contas ?? []}
            valor={origem} outraPonta={destino} mudar={v => { setOrigem(v); reiniciarConferencia(); }} />
        </div>
        {!compacto && <ArrowRight size={20} aria-hidden className="mb-3 hidden self-end text-muted-foreground sm:block" />}
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={`${id}-destino`}>Conta de destino</Label>
          <OpcoesDeConta id={`${id}-destino`} testId="transferencia-destino" contas={contas} todas={estado.contas ?? []}
            valor={destino} outraPonta={origem} mudar={v => { setDestino(v); reiniciarConferencia(); }} />
        </div>
      </div>
      {estado.contas?.some(c => c.moeda === "USD" && !c.principal) && <p className="-mt-2 txt-secundario text-muted-foreground">
        Contas em dólar aparecem indisponíveis. Transferências em USD ainda não são suportadas.
      </p>}
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={`${id}-data`}>Data da transferência</Label>
        <Input id={`${id}-data`} data-testid="transferencia-data" type="date" value={data} onChange={e => {
          setData(e.target.value);
          reiniciarConferencia();
        }} className={estiloSelect} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-descricao`}>Descrição opcional</Label>
        <Input id={`${id}-descricao`} value={descricao} onChange={e => setDescricao(e.target.value)} placeholder="Ex.: divisão do saldo entre contas" className={estiloSelect} />
      </div>
      {pendencias.length > 0 && <fieldset className="grid gap-3 rounded-xl border border-border p-3" data-testid="transferencia-confirmacoes-saldo">
        <legend className="px-1 txt-corpo font-medium">Confira os saldos informados</legend>
        <p className="txt-secundario text-muted-foreground">A transferência pode já estar incluída em um saldo informado. Confirme em cada conta.</p>
        {pendencias.map(p => {
          const referencia = p.data
            ? new Date(`${p.data}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
            : `referência de ${mesLabel(estado, p.mi)}`;
          return <div key={p.chave} className="grid gap-2 border-t border-border/70 pt-2">
          <p className="txt-corpo">{p.nome}, saldo de {fmtBRLcent(p.saldo)} em {referencia}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 txt-corpo">
              <input type="radio" name={`${id}-${p.chave}`} value="sim" checked={confirmacoes[p.chave] === true}
                onChange={() => setConfirmacoes(s => ({ ...s, [p.chave]: true }))} />
              Já está incluída
            </label>
            <label className="flex items-center gap-2 txt-corpo">
              <input type="radio" name={`${id}-${p.chave}`} value="nao" checked={confirmacoes[p.chave] === false}
                onChange={() => setConfirmacoes(s => ({ ...s, [p.chave]: false }))} />
              Ainda não está incluída
            </label>
          </div>
        </div>;
        })}
      </fieldset>}
      {aporteVinculado && <p className="rounded-lg border border-border p-3 txt-secundario text-muted-foreground">
        Esta transferência está vinculada ao movimento da caixinha {nomeDaMetaDoMovimento(estado, aporteVinculado)}.
        Para alterar ou excluir esta transferência, remova primeiro o movimento vinculado na caixinha.
        A transferência continuará registrada.
      </p>}
      {movimentos.length > 0 && !inicial && <div className="grid gap-1.5">
        <Label htmlFor={`${id}-caixinha`}>Movimento em caixinha</Label>
        <select id={`${id}-caixinha`} className={estiloSelect} value={movimentoId} onChange={e => setMovimentoId(e.target.value)}>
          <option value="">É uma transferência independente</option>
          {movimentos.map((m: Aporte) => <option key={m.id} value={m.id}>
            {nomeDaMetaDoMovimento(estado, m)}, {m.data}, {fmtBRLcent(m.valor)}
          </option>)}
        </select>
        <p className="txt-secundario text-muted-foreground">Escolha apenas se esta transferência é o mesmo movimento já registrado na caixinha.</p>
      </div>}
      <div data-testid="transferencia-previa" className="grid gap-1 txt-secundario text-muted-foreground" aria-live="polite">
        <p className="flex items-center gap-2"><ArrowRightLeft size={18} aria-hidden className="shrink-0" />Impacto nas contas</p>
        {origemTexto && <p>{origemTexto}</p>}
        {destinoTexto && <p>{destinoTexto}</p>}
        <p>{caixaTexto} A transferência não gera ganho nem perda de patrimônio.</p>
        {!erroAtual && <p>{previa.agendada ? "Agendada. " : ""}Movimento de caixa em {mesLabel(estado, previa.mes)}.</p>}
        {previa.origem?.saldoAntes !== undefined && valor !== null && previa.origem.saldoAntes < valor
          && <p className="text-warn">O valor supera o saldo esperado da conta de origem. Confira o saldo informado; o fato ainda pode ser registrado.</p>}
        {pendencias.length > 0 && precisaConfirmar && <p>Escolha uma resposta para cada saldo antes de registrar.</p>}
      </div>
      {erro && <p role="alert" className="txt-corpo text-destructive">{erro}</p>}
      <div className="flex items-center justify-end gap-2 pt-1">
        {aoCancelar && <Button type="button" variant="ghost" className="h-11 rounded-xl px-3" onClick={aoCancelar}>Cancelar</Button>}
        <Button type="submit" data-testid="transferencia-salvar" disabled={contas.length < 2}
          className="h-11 min-w-0 flex-1 gap-2 rounded-xl bg-brand-gradient px-3 font-semibold text-primary-foreground">
          {inicial ? "Salvar transferência" : "Registrar transferência"}<ArrowRight size={16} aria-hidden className="hidden shrink-0 sm:block" />
        </Button>
      </div>
    </form>
  );
}
