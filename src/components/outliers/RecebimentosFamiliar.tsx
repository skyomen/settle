// Cartão de contas a receber de UM familiar no mês: o devido, o que já chegou, o que
// falta e o registro de cada Pix. O caso que guiou o desenho: o familiar paga o mês em
// mais de um Pix, em dias diferentes. Tom acolhedor sempre: aqui ninguém cobra, acompanha.
//
// Pele RV-F3B, 1:1 com o FamiliarCard da referência: monograma de duas letras no
// avatar, "Relatório" como chip no topo do cartão, stat-pills elevadas com número em
// display, parcela em lime e os Pix confirmados com o check da casa. A lógica ficou
// exatamente onde estava: recebimentos parciais, status e máscara contábil.

import { Check, HandCoins, Landmark, MessageCircle, Trash2 } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
// centavos, e não real inteiro (pedido dele, 14/08): o que se lê aqui é quanto o familiar
// deve, e esse acerto acontece no Pix até o último centavo
import { fmtBRLcent } from "@/lib/outliers";
import {
  ContaFamiliar, dividaDoFamiliar, ItemAReceber, ItemDaDivida,
  recebimentosDoFamiliar, saldoAbertoFamiliar, statusFamiliar, StatusFamiliar,
  totalRecebidoDoFamiliar,
} from "@/lib/familia";
import { fmtDataCurta, rotuloParcela } from "@/lib/relatorio";
import { contasCorrentes } from "@/lib/contas";
import { Badge, IconChip, TomBadge } from "@/components/outliers/primitives";
import { SeloBanco } from "@/components/outliers/logosBancos";
import { FormRecebimento } from "@/components/outliers/FormRecebimento";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { CONTA_CORRENTE } from "@/types/outliers";
import { cn } from "@/lib/utils";

/** Badge por status, no tom da casa: cores dos badges existentes, rótulo próprio. */
export const BADGE_STATUS: Record<StatusFamiliar, { tone: TomBadge; rotulo: string }> = {
  aberto: { tone: "esperando", rotulo: "Em aberto" },
  parcial: { tone: "atrasado", rotulo: "Parcial" },
  quitado: { tone: "equilibrado", rotulo: "Quitado" },
};

/** Paleta de identidade dos familiares: acolhedora, sem tom de alerta. */
const CORES_FAMILIAR = [
  "hsl(var(--primary))",
  "hsl(var(--info))",
  "hsl(var(--success))",
  "var(--bank-nubank)",
  "var(--bank-itau)",
  "var(--bank-neon)",
] as const;

/** A cor de um familiar sai do próprio id: a mesma pessoa, a mesma cor, sempre. */
export function corDoFamiliar(id: string): string {
  let s = 0;
  for (let i = 0; i < id.length; i++) s = (s + id.charCodeAt(i)) % 997;
  return CORES_FAMILIAR[s % CORES_FAMILIAR.length];
}

/** Monograma do familiar (duas letras, como na referência) num chip colorido. */
export function AvatarFamiliar({ nome, cor, tamanho = 36 }: {
  nome: string; cor: string; tamanho?: number;
}) {
  const monograma = (nome.trim().slice(0, 2) || "?").toUpperCase();
  return (
    <span aria-hidden
      className="grid shrink-0 select-none place-items-center rounded-xl font-display font-bold"
      style={{
        width: tamanho, height: tamanho,
        fontSize: Math.max(9, Math.round(tamanho * 0.34)), letterSpacing: "-0.02em",
        background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor,
      }}>
      {monograma}
    </span>
  );
}

/**
 * Um gasto do familiar na lista do card.
 *
 * A BADGE «35/48» É A HISTÓRIA INTEIRA que esta linha precisa contar (decisão dele,
 * 27/08): sabendo em que parcela o gasto está e quanto ele custa no total, dá para saber
 * de que fatura se trata sem abrir carnê nenhum. O mini carnê que morava aqui embaixo
 * listava as parcelas vizinhas de cada gasto, cada um com a sua janela de meses, e três
 * gastos empilhavam três linhas do tempo diferentes num card cujo título é UM mês.
 *
 * `divida` é opcional porque a lista do RELATÓRIO usa o mesmo item sem esse contexto: lá o
 * assunto é o mês que está sendo cobrado.
 */
function LinhaItem({ item, corCartao, divida }: {
  item: ItemAReceber;
  corCartao?: string;
  divida?: ItemDaDivida;
}) {
  // a parcela vem da DÍVIDA quando ela existe: a do item é a do mês, e a da dívida sabe
  // ler o parcelamento declarado, que aguenta compra começada antes do plano
  const parcela = rotuloParcela(divida?.parcela ?? item.parcela);
  const noCartao = item.onde !== CONTA_CORRENTE;
  return (
    <li className="rounded-lg px-1.5 py-2 transition-colors hover:bg-secondary/40">
      <div className="flex items-center gap-2.5">
      {noCartao
        ? <SeloBanco nome={item.onde} tamanho={26} cor={corCartao ?? "hsl(var(--primary))"} />
        : <IconChip Icone={Landmark} cor="hsl(var(--primary))" tamanho={26} />}
      <div className="min-w-0 grow">
        <div className="truncate txt-corpo font-medium">{item.descricao}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 txt-secundario text-muted-foreground">
          {parcela && (
            <span className="nums rounded-full px-1.5 py-0.5 font-semibold text-primary surface-2">
              parcela {parcela}
            </span>
          )}
          {divida && divida.total !== item.valor && (
            <span className="nums">{fmtBRLcent(divida.total)} no total</span>
          )}
          <span>{noCartao ? `no cartão ${item.onde}` : "na conta"}</span>
        </div>
      </div>
      <span className="nums shrink-0 pr-1 txt-corpo font-semibold tracking-tight">
        {fmtBRLcent(item.valor)}
      </span>
      </div>
    </li>
  );
}

/**
 * OS NÚMEROS DO MÊS, de volta ao topo do card (decisão dele, 27/08).
 *
 * ELES SAÍRAM EM 14/08 pelo motivo certo e com a solução errada. O print da queixa
 * mostrava um "em aberto" negativo, porque o recebido passava do devido, e o defeito
 * estava na PALAVRA, não na fileira: quem adianta parcela não fica com "em aberto
 * negativo", fica ADIANTADO. Apagar os três números resolveu o negativo tirando do card
 * a única resposta que serve na hora de cobrar, que é quanto a pessoa deve NESTE mês. Sem
 * ela, apresentar a conta ao familiar virava somar os itens de cabeça.
 *
 * O SALDO NEGATIVO VIRA OUTRO RÓTULO, e é essa a correção que faltava: o mesmo número, com
 * o nome do que ele de fato é, em verde, porque estar adiantado é boa notícia.
 */
function FileiraDoMes({ devido, recebido, saldo }: {
  devido: number; recebido: number; saldo: number;
}) {
  const adiantado = saldo < 0;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <MiniCard rotulo="Devido no mês" valor={fmtBRLcent(devido)} />
      <MiniCard rotulo="Recebido" valor={fmtBRLcent(recebido)}
        cls={recebido > 0 ? "text-pos" : undefined} />
      {/* «Falta», e não «Em aberto»: o badge do topo já usa essas duas palavras para o
          STATUS do familiar, e repeti-las aqui como VALOR poria a mesma frase no card
          querendo dizer duas coisas. */}
      <MiniCard
        rotulo={adiantado ? "Adiantado" : "Falta"}
        valor={fmtBRLcent(Math.abs(saldo))}
        cls={saldo > 0 ? "text-warn" : "text-pos"} />
    </div>
  );
}

/* A DÍVIDA DO PLANO INTEIRO SAIU DO CARD (decisão dele, 27/08), e com ela a barra de
   andamento e o par pago/restante. Ela entrou em 14/08 como manchete, foi rebaixada a tira
   de rodapé nesta mesma conversa e acabou descontinuada por inteiro no fim dela: «o valor
   de plano inteiro, essa linha aí teria que sair mesmo, tá estranho».

   O CARD RESPONDE UMA PERGUNTA, e ela é do mês: é sobre o mês que se conversa com o
   familiar na hora de cobrar, e é o mês que o Relatório de Cobrança leva para o WhatsApp.
   Duas réguas no mesmo cartão se contradiziam em voz alta, com um «Pago» do plano inteiro
   dentro dele enquanto o cabeçalho da página dizia «já recebido R$ 0,00», os dois certos,
   cada um no seu tempo.

   O TAMANHO DA COMPRA NÃO SUMIU: ele continua por gasto, ao lado da badge, em «R$ X no
   total», que é onde ele responde alguma coisa (se vale a pena cobrar ESTE item). O que
   saiu foi o agregado do familiar, que era a segunda régua.

   DE QUEBRA, ISSO ENCERROU UMA ASSIMETRIA: `divida.pago` somava todo Pix do familiar
   enquanto `divida.total` só contava Saída, então o Pix que quitava um ganho direto do
   familiar (Entrada vinculada) abatia uma dívida que nunca incluiu aquele item. Ver a nota em `lib/familia.ts` antes
   de voltar a desenhar `pago`, `falta` ou `andamento` em qualquer tela. */

/** Um número num quadro, do jeito da referência: rótulo pequeno em cima, valor em display. */
function MiniCard({ rotulo, valor, cls }: { rotulo: string; valor: string; cls?: string }) {
  return (
    <div className="min-w-0 flex-1 basis-36 rounded-xl border border-border/70 px-2.5 py-2"
      style={{ background: "hsl(var(--card-elevated))" }}>
      <div className="txt-micro font-medium text-muted-foreground">{rotulo}</div>
      <div className={cn("nums mt-0.5 font-display text-[16px] font-semibold tracking-tight [overflow-wrap:anywhere]", cls)}>
        {valor}
      </div>
    </div>
  );
}

/**
 * O cartão do familiar: números do mês, itens que formam o devido, Pix já registrados
 * (com lixeira) e o formulário de recebimento parcial com máscara contábil.
 */
export function RecebimentosFamiliar({ conta, mi, aoGerarRelatorio }: {
  conta: ContaFamiliar;
  mi: number;
  aoGerarRelatorio: (familiarId: string) => void;
}) {
  const { estado, removerRecebimento, definirContaDoRecebimento } = useOutliers();
  const fid = conta.familiar.id;
  const nome = conta.familiar.nome;
  const cor = corDoFamiliar(fid);

  const status = statusFamiliar(estado, mi, fid);
  /** a leitura principal do card: o mês, que é sobre o que se conversa com o familiar */
  const recebidoNoMes = totalRecebidoDoFamiliar(estado, mi, fid);
  const saldoDoMes = saldoAbertoFamiliar(estado, mi, fid);
  /* A DÍVIDA ENTRA SÓ PELOS ITENS, e nenhum agregado dela chega à tela: o que se usa aqui
     é `itens`, para dar a cada gasto a parcela declarada (que aguenta compra começada antes
     do plano) e o tamanho total dele. Os campos `pago`, `falta` e `andamento` saíram do card
     junto com a tira do rodapé. */
  const divida = dividaDoFamiliar(estado, mi, fid);
  const dividaPorLinha = new Map(divida.itens.map(i => [i.linhaId, i]));
  const recebimentos = recebimentosDoFamiliar(estado, mi, fid);
  const badge = BADGE_STATUS[status];
  const corDoCartao = (onde: string) => estado.cartoes.find(c => c.nome === onde)?.cor;
  const contas = contasCorrentes(estado);
  const nomeDaConta = (id?: string) => contas.find(c => c.id === id)?.nome;

  return (
    <section className="flex min-w-0 flex-col rounded-2xl bg-card p-4 hairline card-hover md:p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <AvatarFamiliar nome={nome} cor={cor} tamanho={40} />
        <div className="min-w-0 grow basis-32">
          <h3 className="truncate font-display text-[17px] font-semibold tracking-tight">{nome}</h3>
          <p className="txt-secundario text-muted-foreground">
            {conta.itens.length} {conta.itens.length === 1 ? "item" : "itens"} no mês
          </p>
        </div>
        <Badge tone={badge.tone}>{badge.rotulo}</Badge>
        {/* O relatório mora no topo do cartão, como na referência: um chip, não um botão
            pesado.

            O ÍCONE SAIU DO MAGENTA em 14/08 ("creio que não seguiu o tema da página"). Ele
            usava `accent2`, que o index.css reserva para a CELEBRAÇÃO (marcos, confete), e
            era a única cor da página fora do papel dela. Cobrar um familiar não é celebrar:
            o chip veste o primário da casa, como as outras ações desta tela, e a mensagem
            de "isto abre alguma coisa" continua inteira. */}
        <button
          type="button"
          className="chip item-hover text-muted-foreground transition-colors hover:text-foreground"
          aria-label={`gerar relatorio de ${nome}`}
          onClick={() => aoGerarRelatorio(fid)}>
          <MessageCircle size={13} className="text-primary" aria-hidden /> Relatório
        </button>
      </div>

      <FileiraDoMes devido={conta.totalDevido} recebido={recebidoNoMes} saldo={saldoDoMes} />

      <ul className="mt-2.5 divide-y divide-border/70">
        {conta.itens.map(i => (
          <LinhaItem key={i.linhaId} item={i} corCartao={corDoCartao(i.onde)}
            divida={dividaPorLinha.get(i.linhaId)} />
        ))}
      </ul>

      {recebimentos.length > 0 && (
        <div className="mt-2.5 rounded-xl px-3 py-2.5 surface-2">
          <div className="txt-micro font-medium uppercase tracking-[0.08em] text-muted-foreground">
            Pix recebidos no mês
          </div>
          <ul className="mt-1.5 space-y-1">
            {recebimentos.map((r, i) => (
              <li key={`${r.data}-${r.valor}-${i}`} className="flex flex-wrap items-center gap-2">
                <Check size={13} className="shrink-0 text-pos" aria-hidden />
                <span className="nums min-w-0 grow txt-corpo">
                  <span className="font-semibold text-pos">{fmtBRLcent(r.valor)}</span>
                  <span className="text-muted-foreground">
                    {` em ${fmtDataCurta(r.data)}`}
                    {nomeDaConta(r.conta) ? ` · ${nomeDaConta(r.conta)}` : ""}
                  </span>
                </span>
                {/* O PIX GRAVADO ANTES DA REGRA (spec 03/08): ele não tem conta porque o
                    app nunca perguntou, e é por isso que o dinheiro do familiar ficava preso no
                    "não classificado". O selo convida, nunca cobra, e o seletor abre VAZIO
                    de propósito: pré-escolher aqui seria carimbar nas costas dele um dado
                    que ele não declarou, que é o oposto da decisão que ele tomou. */}
                {contas.length > 0 && r.conta === undefined && (
                  <>
                    <Badge tone="esperando">sem conta</Badge>
                    <Select value="" onValueChange={v => definirContaDoRecebimento(mi, fid, i, v)}>
                      <SelectTrigger
                        aria-label={`apontar a conta do Pix de ${nome} em ${fmtDataCurta(r.data)}`}
                        className="h-7 w-[130px] shrink-0 bg-card txt-secundario">
                        <SelectValue placeholder="apontar conta" />
                      </SelectTrigger>
                      <SelectContent>
                        {contas.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </>
                )}
                <button
                  type="button"
                  aria-label={`remover o recebimento de ${fmtBRLcent(r.valor)} de ${nome}`}
                  className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:text-destructive"
                  onClick={() => removerRecebimento(mi, fid, i)}>
                  <Trash2 size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* registrar um Pix parcial: grupo coeso num banho de lime, máscara contábil + data */}
      <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5">
        <div className="txt-micro font-medium uppercase tracking-[0.08em] text-muted-foreground">
          Registrar Pix recebido
        </div>
        <FormRecebimento mi={mi} familiarId={fid} familiarNome={nome} />
      </div>

      {/* fecho acolhedor só quando o mês quitou: preso embaixo pra alinhar entre vizinhos */}
      {status === "quitado" && (
        <p className="mt-3 flex min-w-0 items-center gap-1.5 border-t border-border/70 pt-3 txt-secundario text-muted-foreground">
          <HandCoins size={13} className="shrink-0 text-pos" aria-hidden />
          Mês em dia com {nome}. Tudo certo por aqui.
        </p>
      )}
    </section>
  );
}
