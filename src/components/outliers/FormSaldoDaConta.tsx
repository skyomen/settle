// O FORMULÁRIO DE SALDO DE UMA CONTA, e existe UM SÓ na casa inteira.
//
// O buraco que ele achou usando a tela de Patrimônio: "não vi a opção de lançar o
// rendimento kkkk". Ele tinha razão. O gesto existia num lugar só, o passo "Contas" do
// wizard de fechamento, e aquele passo nem sequer aparece para quem ainda não cadastrou
// uma conta além da Principal. Quem entrava pela tela de Patrimônio não achava.
//
// A resposta NÃO foi copiar o formulário para a tela: campo repetido é campo que diverge
// na próxima onda, e o dono já pagou esse preço com as nove larguras de diálogo. O
// formulário mudou de casa para cá, e o wizard e a tela de Patrimônio passaram a
// consumir exatamente o mesmo componente. Muda a moldura, nunca o miolo.
//
// A FRONTEIRA CONTINUA A MESMA (spec 31/07, item 1): é movimentação de saldo. Nada aqui
// vira lançamento, entra no forecast ou mexe na sobra. Quem calcula é
// `lib/patrimonio.ts`; aqui só se pergunta e se escreve o que ele devolveu.

import { useState } from "react";
import { AlertTriangle, Landmark, TrendingUp } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { AporteLiquido, aporteLiquido, saldoDaContaNoMes } from "@/lib/patrimonio";
import { dataPadraoDoSaldo } from "@/lib/investimentos";
import { transferenciasDo } from "@/lib/transferencias";
import { fmtBRL, fmtBRLcent, mesLongo } from "@/lib/outliers";
import { fmtUSD, textoDeMoeda } from "@/lib/moeda";
import { Conta, MoedaConta } from "@/types/outliers";
import { Badge, IconChip } from "@/components/outliers/primitives";
import InputMoeda from "@/components/outliers/InputMoeda";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Abaixo de meio centavo a conta bateu: resíduo de ponto flutuante não é movimento. */
export const LIMIAR_BATIDO = 0.5;

/** R$ 1.000 e US$ 1.000 na mesma régua: a de `lib/moeda`, sem câmbio automático, só o símbolo certo. */
export function fmtDaConta(v: number, moeda: MoedaConta): string {
  return moeda === "USD" ? fmtUSD(v) : fmtBRL(v);
}

/**
 * A CONTA QUE ELE NÃO FAZ, por extenso: "subiu tanto, dos quais uma parte rendeu e o
 * resto entrou de fora".
 *
 * SEM RENDIMENTO A FRASE DO DERIVADO NÃO APARECE. Dizer que tudo que subiu entrou de
 * fora seria mentira, e assumir zero seria a mesma mentira com outro nome: a tela diz,
 * com todas as letras, que branco é "não sei ainda".
 */
export function DerivadoDaConta({ ap, moeda, de }: {
  ap: AporteLiquido; moeda: MoedaConta; de: string;
}) {
  const f = (v: number) => fmtDaConta(Math.abs(v), moeda);
  const movimento = Math.abs(ap.variacao) < LIMIAR_BATIDO
    ? `ficou igual ao saldo de ${de}`
    : `${ap.variacao > 0 ? "subiu" : "caiu"} ${f(ap.variacao)} desde ${de}`;
  const { rendimento, aporte } = ap;

  if (rendimento === undefined || aporte === undefined) {
    return (
      <p className="mt-2 txt-corpo text-muted-foreground">
        <b className="nums text-foreground">{movimento}</b>. Sem o rendimento não dá para
        separar o que rendeu do que entrou de fora: em branco quer dizer{" "}
        <b className="text-foreground">não sei ainda</b>, e nunca zero.
      </p>
    );
  }
  return (
    <p className="nums mt-2 txt-corpo text-muted-foreground">
      <b className="text-foreground">{movimento}</b>, dos quais{" "}
      <b className="text-positive">{f(rendimento)}</b> renderam e{" "}
      <b className="text-foreground">{f(aporte)}</b>{" "}
      {aporte < 0 ? "saíram" : "entraram de fora"}.
    </p>
  );
}

/** O que ele digitou antes de mandar gravar. Nulo é campo vazio, nunca zero. */
export interface RascunhoDeSaldo {
  saldo: number | null;
  rendimento: number | null;
  data?: string;
  confirmacoesTransferencias?: Record<string, boolean>;
}

export const SALDO_EM_BRANCO: RascunhoDeSaldo = { saldo: null, rendimento: null };

/** O aviso do formulário, no mesmo tom nos dois lugares que o usam. */
export function AvisoDoSaldo({ texto }: { texto: string }) {
  return (
    <p role="alert" className="flex items-center gap-1.5 txt-corpo text-warn">
      <AlertTriangle size={13} aria-hidden /> {texto}
    </p>
  );
}

function transferenciasAntesDoSaldo(estado: ReturnType<typeof useOutliers>["estado"], contaId: string, data: string) {
  return transferenciasDo(estado).filter(t => (t.contaOrigem === contaId || t.contaDestino === contaId) && t.data <= data);
}

export function ConfirmacoesDasTransferencias({ contaId, data, confirmacoes, onChange }: {
  contaId: string;
  data: string;
  confirmacoes?: Record<string, boolean>;
  onChange: (confirmacoes: Record<string, boolean>) => void;
}) {
  const { estado } = useOutliers();
  const transferencias = transferenciasAntesDoSaldo(estado, contaId, data);
  if (transferencias.length === 0) return null;
  return <fieldset className="mt-3 grid gap-3 rounded-xl border border-border p-3"
    data-testid={`saldo-confirmacoes-transferencias-${contaId}`}>
    <legend className="px-1 txt-corpo font-medium">Transferências antes deste saldo</legend>
    <p className="txt-secundario text-muted-foreground">
      Diga quais movimentos já estão dentro do valor informado em {data.split("-").reverse().join("/")}.
    </p>
    {transferencias.map(t => {
      const outraId = t.contaOrigem === contaId ? t.contaDestino : t.contaOrigem;
      const outra = estado.contas?.find(c => c.id === outraId)?.nome ?? "outra conta";
      return <div key={t.id} className="grid gap-2 border-t border-border/70 pt-2">
        <p className="nums txt-corpo">{fmtBRLcent(t.valor)} em {t.data.split("-").reverse().join("/")} com {outra}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 txt-corpo">
            <input type="radio" name={`saldo-${contaId}-${t.id}`} value="sim"
              checked={confirmacoes?.[t.id] === true}
              onChange={() => onChange({ ...confirmacoes, [t.id]: true })} />
            Já está incluída
          </label>
          <label className="flex items-center gap-2 txt-corpo">
            <input type="radio" name={`saldo-${contaId}-${t.id}`} value="nao"
              checked={confirmacoes?.[t.id] === false}
              onChange={() => onChange({ ...confirmacoes, [t.id]: false })} />
            Ainda não está incluída
          </label>
        </div>
      </div>;
    })}
  </fieldset>;
}

export interface PropsFormSaldoDaConta {
  conta: Conta;
  mi: number;
  rascunho: RascunhoDeSaldo;
  aoMudar: (r: RascunhoDeSaldo) => void;
  /** grava o rascunho; o Enter em qualquer campo chama o mesmo caminho */
  aoRegistrar: () => void;
  /** o botão inline do ritual; a tela grava pelo rodapé do diálogo e pede `false` */
  comBotao?: boolean;
  /** o cabeçalho com o selo e o nome; o diálogo já diz de qual conta se trata no título */
  comCabecalho?: boolean;
}

/**
 * Uma conta e o saldo dela: o número de hoje, o rendimento opcional e a conta derivada
 * logo abaixo, que é o presente da funcionalidade.
 *
 * O campo do saldo nasce VAZIO mesmo quando já existe número conhecido, e o conhecido
 * fica de placeholder. É de propósito: preencher o campo com um saldo previsto pelo
 * plano convidaria a clicar em gravar sem olhar o banco, e uma projeção confirmada por
 * distração viraria fato no arquivo dele.
 */
export function FormSaldoDaConta({
  conta, mi, rascunho, aoMudar, aoRegistrar, comBotao = true, comCabecalho = true,
}: PropsFormSaldoDaConta) {
  const { estado } = useOutliers();
  const atual = saldoDaContaNoMes(estado, conta.id, mi);
  const ap = aporteLiquido(estado, conta.id, mi);
  const dataReferencia = rascunho.data ?? dataPadraoDoSaldo(estado, mi);
  const transferenciasAnteriores = !conta.principal && conta.moeda === "BRL"
    ? transferenciasAntesDoSaldo(estado, conta.id, dataReferencia)
    : [];
  const faltaConferirTransferencia = transferenciasAnteriores.some(t =>
    rascunho.confirmacoesTransferencias?.[t.id] === undefined);
  const [erroConferencia, setErroConferencia] = useState("");
  const legenda = [
    conta.tipo === "investimento" ? "investimento" : "conta corrente",
    conta.instituicao,
    conta.moeda === "USD" ? "em dólar" : "em reais",
  ].filter(Boolean).join(", ");
  const registrar = () => {
    if (faltaConferirTransferencia) {
      setErroConferencia("Confira se cada transferência já está incluída no saldo informado.");
      return;
    }
    setErroConferencia("");
    aoRegistrar();
  };
  const teclado = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); registrar(); }
  };

  return (
    <div
      className="rounded-xl p-3 hairline item-hover"
      style={{ background: "hsl(var(--secondary) / .4)" }}
    >
      {comCabecalho && (
        <div className="flex flex-wrap items-center gap-2.5">
          <IconChip
            Icone={conta.tipo === "investimento" ? TrendingUp : Landmark}
            cor="hsl(var(--primary))" tamanho={30}
          />
          <div className="min-w-0 grow basis-40">
            <div className="txt-corpo font-medium">{conta.nome}</div>
            <div className="txt-secundario text-muted-foreground">{legenda}</div>
          </div>
          {atual?.doMes && atual.origem === "informado" && <Badge tone="equilibrado">Atualizada</Badge>}
        </div>
      )}

      <div className={`flex flex-wrap items-end gap-2 ${comCabecalho ? "mt-2.5" : ""}`}>
        {!conta.principal && conta.moeda === "BRL" && (
          <label className="grid gap-1 txt-secundario text-muted-foreground">
            Data do saldo no banco
            <Input type="date" className="h-8 w-40 text-foreground"
              aria-label={`data do saldo da conta ${conta.nome}`}
              value={dataReferencia}
              onChange={e => aoMudar({ ...rascunho, data: e.target.value, confirmacoesTransferencias: {} })}
              onKeyDown={teclado} />
          </label>
        )}
        <div className="grid gap-1">
          <span className="txt-secundario text-muted-foreground">Saldo na data informada</span>
          <InputMoeda
            className="h-8 w-[130px] text-right" permitirNegativo
            aria-label={`saldo de hoje da conta ${conta.nome}`}
            placeholder={atual ? textoDeMoeda(atual.saldo) : "0,00"}
            valor={rascunho.saldo}
            onFocus={(e) => e.currentTarget.select()}
            aoMudar={(v) => aoMudar({ ...rascunho, saldo: v })}
            onKeyDown={teclado}
          />
        </div>
        <div className="grid gap-1">
          <span className="txt-secundario text-muted-foreground">Rendeu no mês, se souber</span>
          <InputMoeda
            className="h-8 w-[130px] text-right" permitirNegativo
            aria-label={`rendimento do mês da conta ${conta.nome}`}
            placeholder="não sei"
            valor={rascunho.rendimento}
            onFocus={(e) => e.currentTarget.select()}
            aoMudar={(v) => aoMudar({ ...rascunho, rendimento: v })}
            onKeyDown={teclado}
          />
        </div>
        {comBotao && (
          <Button
            size="sm" variant="secondary" onClick={registrar}
            aria-label={`registrar o saldo da conta ${conta.nome}`}
          >
            Registrar
          </Button>
        )}
      </div>
      {!conta.principal && conta.moeda === "BRL" && (
        <p className="mt-2 txt-secundario text-muted-foreground">
          Informe o saldo total da conta nessa data. Os movimentos já registrados até ela
          ficam incluídos; os posteriores atualizam o saldo esperado.
        </p>
      )}
      {!conta.principal && conta.moeda === "BRL" && <ConfirmacoesDasTransferencias
        contaId={conta.id}
        data={dataReferencia}
        confirmacoes={rascunho.confirmacoesTransferencias}
        onChange={confirmacoesTransferencias => aoMudar({ ...rascunho, confirmacoesTransferencias })}
      />}
      {faltaConferirTransferencia && <p className="mt-2 txt-secundario text-muted-foreground">
        Escolha uma resposta para cada transferência antes de registrar o saldo.
      </p>}
      {erroConferencia && <p role="alert" className="mt-2 txt-corpo text-destructive">{erroConferencia}</p>}

      {/* o presente da funcionalidade fica logo abaixo do que ele acabou de digitar */}
      {ap
        ? <DerivadoDaConta ap={ap} moeda={conta.moeda} de={mesLongo(estado, ap.miAnterior)} />
        : <SemDerivado atual={atual} conta={conta} />}
    </div>
  );
}

/**
 * O que se diz quando não há aporte a apurar, e cada caso tem um motivo diferente. O
 * PREVISTO é o que nasceu no conserto do primeiro buraco: a Conta Principal mostra o
 * número do próprio plano quando ninguém informou nada, e a frase diz que é projeção
 * para ele não confundir com extrato.
 */
function SemDerivado({ atual, conta }: {
  atual: ReturnType<typeof saldoDaContaNoMes>; conta: Conta;
}) {
  const { estado } = useOutliers();
  const f = (v: number) => fmtDaConta(v, conta.moeda);
  const texto = !atual
    ? "esta conta ainda não tem saldo nenhum informado."
    : atual.investimento
      ? `base de ${f(atual.investimento.saldoBase)}${atual.investimento.fechamento ? " no fechamento" : " informada"}, com ${f(atual.investimento.movimentacao)} em movimentos posteriores de caixinhas. O saldo esperado é ${f(atual.saldo)}.`
    : atual.origem === "esperado"
      ? `hoje o app conta ${f(atual.saldo)} aqui: o saldo inicial mais o que já foi lançado. Digite o do banco e ele passa a valer como informado.`
      : atual.doMes
        ? `saldo de ${f(atual.saldo)} registrado. Sem uma leitura anterior para comparar, a conta do que rendeu começa no mês que vem.`
        : `último saldo conhecido: ${f(atual.saldo)}, de ${mesLongo(estado, atual.mi)}. O Settle não extrapola: ele espera o número de hoje.`;
  return <p className="nums mt-2 txt-corpo text-muted-foreground">{texto}</p>;
}

/**
 * A COTAÇÃO DO DIA, também compartilhada. Ela mora no mês (spec 31/07): o app é offline
 * e não finge que busca cotação, e sem ela o patrimônio convertido não aparece, porque
 * chutar com a cotação de outro mês seria inventar o total.
 *
 * O componente é de vidro: quem manda no valor e no gravar é quem chama, porque o ritual
 * pergunta uma vez para todas as contas em dólar e a tela pergunta dentro da conta.
 */
export function CampoCotacao({ valor, aoMudar, aoGravar, gravada }: {
  valor: number | null;
  aoMudar: (v: number | null) => void;
  aoGravar: () => void;
  gravada?: number;
}) {
  return (
    <div className="rounded-xl p-3.5 hairline">
      <div className="txt-corpo font-semibold">Cotação do dólar de hoje</div>
      <p className="mt-1 txt-corpo text-muted-foreground">
        O Settle é offline e não finge que busca cotação: digite a do dia e ela fica
        gravada neste mês. Sem ela o patrimônio convertido não aparece, porque chutar
        com a cotação de outro mês seria inventar o total.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <InputMoeda
          className="h-8 w-[110px] text-right"
          aria-label="cotação do dólar de hoje"
          valor={valor}
          aoMudar={aoMudar}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aoGravar(); } }}
        />
        <Button size="sm" variant="secondary" onClick={aoGravar}>
          Registrar cotação
        </Button>
        {gravada != null && (
          <span className="nums txt-corpo text-muted-foreground">
            gravada: 1 dólar = {fmtBRLcent(gravada)}
          </span>
        )}
      </div>
    </div>
  );
}
