// PATRIMÔNIO EM ESPÉCIE (spec 31/07, item 1, onda PA-B): a tela em que o app deixa de
// responder só "quanto vai sobrar" e passa a responder também "quanto a gente tem".
//
// A FRONTEIRA, na voz dele: "aqui não estamos atrelando nada à tabela de lançamentos,
// apenas movimentação de saldo". Por isso esta tela é LEITURA: ela não cria linha, não
// mexe na sobra, na fatura nem no P&L. Toda a conta vem pronta de `lib/patrimonio.ts`,
// que é onde a regra mora; aqui só se escreve o que ela devolve.
//
// O QUE SE MEXE AQUI é o CADASTRO das contas (nome, tipo, moeda e instituição) e, desde
// o buraco 2 que ele achou usando a tela ("não vi a opção de lançar o rendimento kkkk"),
// TAMBÉM O SALDO. O gesto existia só no passo "Contas" do wizard de fechamento, e aquele
// passo nem aparece para quem ainda não cadastrou uma conta além da Principal: quem
// entrava por aqui não achava onde lançar. Agora cada conta tem a ação ali mesmo, e ela
// abre o MESMO formulário do ritual (`FormSaldoDaConta`), nunca uma cópia dele.

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Coins, DollarSign, HelpCircle, Landmark, Pencil, PiggyBank, Plus, RefreshCw, Trash2, Wallet,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  alocacaoDeCaixinhas, aporteLiquido, ContaNoPatrimonio, totaisDoPatrimonio,
} from "@/lib/patrimonio";
import { contasCorrentes, restoDoSaldo } from "@/lib/contas";
import { travaDeContaComTransferencias } from "@/lib/transferencias";
import { travaDeContaComInvestimentos } from "@/lib/investimentos";
import { execucaoDoMes } from "@/lib/fechamento";
import { fmtBRL, fmtBRLcent, mesLabel, mesLongo } from "@/lib/outliers";
import { fmtUSDcent } from "@/lib/moeda";
import { Conta, MoedaConta, TipoConta } from "@/types/outliers";
import { Bloco, EmojiChip, EstadoVazio, IconChip, Segmented, StatCard, TelaHeader } from "@/components/outliers/primitives";
import { SeloDaConta } from "@/components/outliers/logosBancos";
import { SeletorDeMarca } from "@/components/outliers/SeletorDeMarca";
import {
  AvisoDoSaldo, CampoCotacao, FormSaldoDaConta, RascunhoDeSaldo, SALDO_EM_BRANCO,
} from "@/components/outliers/FormSaldoDaConta";
import InputMoeda from "@/components/outliers/InputMoeda";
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
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { SeloManual } from "@/components/outliers/SeloManual";
import { instrumentoManual } from "@/lib/doBanco";
import { toast } from "@/components/ui/sonner";

/**
 * O saldo na moeda da conta: conta em dólar aparece em dólar, e ponto. O dólar não
 * vira real sozinho: ele é escrito EM DÓLAR (`fmtUSDcent`, a régua única de
 * `lib/moeda` desde a FH-E), e a conversão só existe no card do convertido, com a
 * cotação que ele digitou escrita ao lado.
 *
 * COM CENTAVOS, e isso é regra desta tela (pedido dele, 01/08: "o saldo inicial é
 * 2.854,60... lá tá sem as duas casas decimais referenciando centavos, está com 2.855").
 * Saldo de conta é número que ele CONFERE contra o banco, e conferir com o centavo
 * comido é conferir errado. O resto do app arredonda de propósito, porque lá o número é
 * leitura; aqui ele é conferência.
 */
function fmtNaMoeda(v: number, moeda: MoedaConta): string {
  return moeda === "USD" ? fmtUSDcent(v) : fmtBRLcent(v);
}

/**
 * A SOMA TEM QUE FECHAR NA FRENTE DELE.
 *
 * O convertido é reais + dólar convertido + as caixinhas sem endereço (`lib/patrimonio.ts`),
 * e essa terceira parcela não estava escrita em lugar nenhum do card: com dinheiro
 * guardado sem endereço a tela mostrava o total em reais, o em dólar e um convertido
 * que ninguém fechava de cabeça.
 *
 * O cálculo NÃO muda: somar esse dinheiro é decisão da spec, porque ele saiu da conta e
 * está em algum lugar. O que faltava era ele estar visível, e é só isso que entra aqui,
 * na mesma gramática da cotação.
 */
function legendaDoConvertido(cotacao: number, semEndereco: number, mes: string): string {
  const base = `cotação de ${fmtBRLcent(cotacao)} por dólar, informada em ${mes}`;
  return semEndereco !== 0
    ? `${base}, mais ${fmtBRL(semEndereco)} em caixinhas sem endereço`
    : base;
}

/** Arredonda ao centavo, pelo mesmo motivo do resto desta tela: aqui ele confere. */
function centavos(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * A SOMA DOS SALDOS INICIAIS CONTRA O DO PLANO, dita por extenso.
 *
 * O APP NUNCA CORRIGE O NÚMERO DELE SOZINHO, e é a decisão inteira desta parte:
 * `config.saldoInicial` continua sendo o total que o motor lê, o que mora na conta é só
 * o RECORTE declarado, e a diferença fica escrita na tela em vez de ser distribuída no
 * chute entre as contas. Enquanto ela não fechar, o que sobra aparece no grupo "não
 * classificado" do saldo, à mostra.
 */
function textoDoSaldoInicial(declarado: number, doPlano: number): string {
  const falta = centavos(doPlano - declarado);
  if (Math.abs(falta) < 0.005) {
    return `elas somam exatamente o saldo inicial do plano, ${fmtBRLcent(doPlano)}`;
  }
  return falta > 0
    ? `faltam ${fmtBRLcent(falta)} para completar o saldo inicial do plano, ${fmtBRLcent(doPlano)}`
    : `elas passam ${fmtBRLcent(-falta)} do saldo inicial do plano, ${fmtBRLcent(doPlano)}`;
}

const TIPOS: { valor: TipoConta; rotulo: string }[] = [
  { valor: "corrente", rotulo: "Corrente" },
  { valor: "investimento", rotulo: "Investimento" },
];

const MOEDAS: { valor: MoedaConta; rotulo: string }[] = [
  { valor: "BRL", rotulo: "Real" },
  { valor: "USD", rotulo: "Dólar" },
];

/** Rascunho do formulário: a conta ainda sem id, porque o id só nasce ao salvar. */
interface Rascunho {
  id: string | null;
  nome: string;
  tipo: TipoConta;
  moeda: MoedaConta;
  instituicao: string;
  principal: boolean;
  /** quanto esta conta corrente tinha no mês zero; nulo é campo vazio, nunca zero */
  saldoInicial: number | null;
}

/**
 * A CONTA NOVA NASCE SEM `principal`, e isso é regra, não descuido (achado da CC-A).
 * `saldoDaContaNoMes` devolve o consolidado do caixa para a conta principal: uma conta
 * da divisão marcada assim mostraria o total inteiro do plano dentro dela, e o `setSaldoConta`
 * se recusaria a gravar o saldo próprio dela, porque a Principal não ganha campo
 * paralelo. As duas contas da divisão são contas comuns, e a Principal segue sendo o
 * consolidado que elas repartem.
 */
const NOVA: Rascunho = {
  id: null, nome: "", tipo: "investimento", moeda: "BRL", instituicao: "",
  principal: false, saldoInicial: null,
};

function rascunhoDa(c: Conta, saldoDoPlano: number): Rascunho {
  return {
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    moeda: c.moeda,
    instituicao: c.instituicao ?? "",
    principal: c.principal === true,
    // A Principal não guarda saldo inicial próprio: o dela é o do plano inteiro, e abrir
    // o campo vazio faria o dono achar que não há número nenhum declarado.
    saldoInicial: c.saldoInicial ?? (c.principal ? saldoDoPlano : null),
  };
}

export default function PatrimonioPage() {
  const {
    estado, mesSel, upsertConta, removerConta, setSaldoConta, setSaldoInicialConta,
    setCotacaoDolar,
  } = useOutliers();
  const [form, setForm] = useState<Rascunho | null>(null);
  const [aExcluir, setAExcluir] = useState<Conta | null>(null);
  const [aAtualizar, setAAtualizar] = useState<Conta | null>(null);
  const [saldo, setSaldo] = useState<RascunhoDeSaldo>(SALDO_EM_BRANCO);
  const [cotacao, setCotacao] = useState<number | null>(null);
  const [erroSaldo, setErroSaldo] = useState("");
  const [erroConta, setErroConta] = useState("");
  const travaExclusao = aExcluir ? travaDeContaComTransferencias(estado, aExcluir.id)
    ?? travaDeContaComInvestimentos(estado, aExcluir.id) : undefined;

  const totais = useMemo(() => totaisDoPatrimonio(estado, mesSel), [estado, mesSel]);
  const alocacao = useMemo(() => alocacaoDeCaixinhas(estado, mesSel), [estado, mesSel]);
  const movimentosSemCadastro = alocacao.semCadastro ?? [];
  const caixinhasNegativas = [...alocacao.lugarProprio, ...alocacao.porConta.flatMap(conta => conta.caixinhas)]
    .map(caixinha => ({ id: caixinha.meta.id, nome: caixinha.meta.nome, guardado: caixinha.guardado }))
    .concat(movimentosSemCadastro.map(caixinha => ({ id: caixinha.referencia, nome: caixinha.nome, guardado: caixinha.guardado })))
    .filter(caixinha => caixinha.guardado < 0);

  const mes = mesLongo(estado, mesSel);
  // "Sem contas cadastradas" é o cadastro vazio, não a lista de leitura: a Conta
  // Principal existe implícita para quem nunca abriu esta tela (lib/patrimonio.ts).
  const semCadastro = (estado.contas ?? []).length === 0;
  /**
   * O VAZIO SÓ VALE QUANDO NÃO HÁ DINHEIRO PARA MOSTRAR (correção de 08/08).
   *
   * A tela caía no estado vazio olhando só o CADASTRO, e escondia junto a Conta Principal
   * que `totaisDoPatrimonio` devolve: com o saldo inicial do plano dentro dela. Quem
   * começou com saldo e nunca cadastrou conta via "cadastre suas contas de investimento"
   * numa tela que, por definição, já tinha o caixa dele: o número existia, comandava todo
   * cálculo do app e não aparecia em lugar nenhum. Foi assim que o saldo inicial ficou
   * sem tela capaz de editá-lo.
   *
   * Plano que começa do zero e não cadastrou nada continua no convite de sempre: aí não
   * há mesmo o que listar.
   */
  const vazio = semCadastro && estado.config.saldoInicial === 0
    && alocacao.lugarProprio.length === 0 && movimentosSemCadastro.length === 0;
  /** true quando algum saldo da lista é conta do app, e não extrato digitado */
  const temEsperado = totais.contas.some(c => c.saldo?.origem === "esperado");

  /** as contas correntes CADASTRADAS: as da divisão do saldo, sem a Principal implícita */
  const correntes = useMemo(() => contasCorrentes(estado), [estado]);
  const inicialDeclarado = centavos(correntes.reduce((s, c) => s + (c.saldoInicial ?? 0), 0));
  // o dinheiro das contas correntes já está dentro da Principal, e quem tira o recorte da
  // soma é o MOTOR (`totaisDoPatrimonio`), não esta tela: o último slide da Reunião lê a
  // mesma função, e a regra morando aqui deixava a TV contando o caixa dele em dobro
  const recorte = totais.recorteDasCorrentes;
  /**
   * O CAIXA REPARTIDO NAS CONTAS DELE: sem linha de Conta Principal, com o resto dito
   * pelo nome. Quem decide é o motor; a tela só pergunta se veio resto para escrever.
   */
  const resto = totais.restoDoCaixa === undefined
    ? null
    : { valor: totais.restoDoCaixa, ...restoDoSaldo(totais.restoDoCaixa) };

  const abrirNova = () => { setErroConta(""); setForm(NOVA); };
  const editar = (c: Conta) => { setErroConta(""); setForm(rascunhoDa(c, estado.config.saldoInicial)); };

  /**
   * A ação que faltava, e ela abre com os campos VAZIOS de propósito: o saldo conhecido
   * fica de placeholder. Confirmar sem olhar o banco transformaria uma projeção em fato
   * gravado no arquivo dele, e é justamente essa diferença que a tela toda protege.
   */
  const abrirSaldo = (c: Conta) => {
    setAAtualizar(c);
    setSaldo(SALDO_EM_BRANCO);
    setCotacao(execucaoDoMes(estado, mesSel).cotacaoDolar ?? null);
    setErroSaldo("");
  };

  const gravarSaldo = () => {
    if (!aAtualizar) return;
    if (saldo.saldo === null) {
      setErroSaldo(`informe o saldo de hoje da conta ${aAtualizar.nome}`);
      return;
    }
    // rendimento em branco vai em branco: o motor guarda a AUSÊNCIA, não um zero
    const resultado = setSaldoConta(mesSel, aAtualizar.id, saldo.saldo, saldo.rendimento ?? undefined, saldo.data, saldo.confirmacoesTransferencias);
    if (!resultado.ok) { setErroSaldo(resultado.erro!); return; }
    toast.success("Saldo registrado", { description: `${aAtualizar.nome}, em ${mes}` });
    setAAtualizar(null);
  };

  const gravarCotacao = () => {
    if (cotacao === null || cotacao <= 0) {
      setErroSaldo("informe a cotação do dólar de hoje, ou siga sem ela");
      return;
    }
    setCotacaoDolar(mesSel, cotacao);
    setErroSaldo("");
    toast.success("Cotação registrada", { description: `1 dólar = ${fmtBRLcent(cotacao)}` });
  };

  const salvar = () => {
    if (!form) return;
    const nome = form.nome.trim();
    if (!nome) return;
    const instituicao = form.instituicao.trim();
    const id = form.id ?? "ct-" + Date.now().toString(36);
    // corrente é o tipo da conta que a divisão do saldo reparte; a Principal continua
    // corrente por definição, e ninguém nasce principal por este formulário
    const corrente = form.principal || form.tipo === "corrente";
    const resultado = upsertConta({
      id,
      nome,
      // a Conta Principal é a que o fluxo de caixa acompanha, e ele é em real:
      // deixá-la virar investimento em dólar quebraria a leitura do próprio caixa
      tipo: corrente ? "corrente" : form.tipo,
      moeda: form.principal ? "BRL" : form.moeda,
      ...(instituicao ? { instituicao } : {}),
      ...(form.principal ? { principal: true } : {}),
    });
    if (!resultado.ok) { setErroConta(resultado.erro!); return; }
    // O SALDO INICIAL TEM UM ESCRITOR SÓ, a ação que a CC-A criou para ele. Ela roda
    // depois do cadastro de propósito: as duas são atualizações funcionais e o React as
    // aplica em ordem, então a conta recém-criada já está lá quando o saldo chega.
    //
    // A PRINCIPAL DEIXOU DE SER EXCEÇÃO (correção de 08/08). Ela era pulada aqui porque
    // "o saldo inicial dela é o `config.saldoInicial` inteiro": verdade que virou beco:
    // o campo saiu de Configurações e não sobrou tela nenhuma capaz de escrever naquele
    // número. Agora o valor passa, e `definirSaldoInicial` (lib/saldoInicial.ts) o leva
    // ao config, que é onde ele mora.
    setSaldoInicialConta(
      id,
      corrente && form.saldoInicial !== null ? form.saldoInicial : undefined,
    );
    toast.success(form.id ? "Conta salva" : "Conta criada", { description: nome });
    setForm(null);
  };

  const excluir = () => {
    if (!aExcluir) return;
    const resultado = removerConta(aExcluir.id);
    if (!resultado.ok) { toast.error("Conta preservada", { description: resultado.erro }); return; }
    toast("Conta excluída", { description: aExcluir.nome });
    setAExcluir(null);
  };

  /** quantas caixinhas apontam para a conta: o aviso honesto antes de excluir */
  const caixinhasDa = (id: string) => estado.metas.filter(m => m.conta === id).length;

  const botaoNova = (
    <Button
      size="sm"
      className="h-9 rounded-full border-0 text-primary-foreground shadow-glow-brand"
      style={{ background: "var(--gradient-brand)" }}
      onClick={abrirNova}
    >
      <Plus size={16} aria-hidden />
      Nova conta
    </Button>
  );

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow mb-1">Acompanhar</p>
        <TelaHeader
          titulo="Patrimônio"
          sub="quanto está parado hoje, conta por conta; movimentação de saldo, nunca lançamento"
          acao={botaoNova}
        />
      </div>

      {caixinhasNegativas.length > 0 && (
        <div role="alert" className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-4 txt-corpo">
          <p className="font-semibold">Patrimônio com histórico a regularizar</p>
          <p>Há caixinhas com saldo negativo. Esses valores continuam considerados no patrimônio; confira os movimentos e regularize o histórico com informações reais.</p>
          <ul className="space-y-1">
            {caixinhasNegativas.map(caixinha => (
              <li key={caixinha.id}>{caixinha.nome}: <span className="nums">{fmtBRLcent(caixinha.guardado)}</span></li>
            ))}
          </ul>
          <Link to="/metas" className="inline-block font-medium underline underline-offset-2">Conferir caixinhas e histórico</Link>
        </div>
      )}

      {movimentosSemCadastro.length > 0 && (
        <section aria-label="Caixinhas com cadastro pendente" className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-4 txt-corpo">
          <p role="status" className="font-semibold">Há movimentos de caixinhas sem cadastro correspondente</p>
          <p>Os saldos continuam no patrimônio. O cadastro da caixinha está pendente; confira o histórico e o backup de origem antes de fazer novos movimentos.</p>
          <ul className="space-y-1">
            {movimentosSemCadastro.map(caixinha => (
              <li key={`${caixinha.referencia}:${caixinha.contaId ?? "sem-conta"}`} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <span>{caixinha.nome}{caixinha.contaId && <span className="text-muted-foreground"> · já incluído em {estado.contas?.find(c => c.id === caixinha.contaId)?.nome}</span>}</span><span className="nums font-semibold">{fmtBRLcent(caixinha.guardado)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {vazio ? (
        <Bloco>
          <EstadoVazio
            Icone={Landmark}
            titulo="Cadastre suas contas de investimento e o app passa a mostrar quanto você tem, e não só quanto vai sobrar."
            dica="Cadastrar uma conta de investimento traz junto a Conta Principal, que é o caixa que o fluxo já acompanha, com o saldo que o app conhece. Cadastrar as suas contas correntes reparte esse caixa entre elas, e aí cada real aparece com o nome de quem o tem. O saldo e o rendimento você lança na própria lista ou no fechamento do mês."
            acao={botaoNova}
          />
        </Bloco>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              rotulo="Total em reais"
              valor={<NumeroQueConta valor={totais.totalBRL} formatar={fmtBRLcent} />}
              Icone={Wallet}
              sub={totais.contas.some(c => c.conta.moeda === "BRL" && !c.saldo)
                ? "Total parcial: há contas em reais sem referência de saldo. Informe os saldos para completar o patrimônio."
                : resto
                ? "o caixa repartido nas suas contas correntes, mais os investimentos em real"
                : recorte > 0
                  ? "soma dos saldos em real, com as contas correntes contadas dentro da Conta Principal"
                  : temEsperado
                    ? "soma dos saldos das contas em real, com a Conta Principal pelo que já foi lançado"
                    : "soma dos saldos das contas em real"}
            />
            <StatCard
              rotulo="Total em dólar"
              valor={<NumeroQueConta valor={totais.totalUSD} formatar={fmtUSDcent} />}
              Icone={DollarSign}
              corIcone="hsl(var(--positive))"
              sub="em dólar, do jeito que ele está: nada aqui foi convertido"
            />
            {totais.convertido != null && totais.cotacao != null ? (
              <StatCard
                rotulo="Patrimônio convertido"
                valor={<NumeroQueConta valor={totais.convertido} formatar={fmtBRLcent} />}
                Icone={Coins}
                corIcone="hsl(var(--accent2))"
                sub={legendaDoConvertido(totais.cotacao, totais.caixinhasForaDasContas, mes)}
              />
            ) : (
              <div className="rounded-2xl bg-card p-4 hairline card-hover">
                <div className="flex items-center gap-2.5">
                  <IconChip Icone={Coins} cor="hsl(var(--accent2))" tamanho={30} />
                  <div className="txt-corpo text-muted-foreground">Patrimônio convertido</div>
                </div>
                <p className="mt-2 txt-corpo leading-relaxed text-muted-foreground">
                  Sem a cotação de {mes} o convertido não aparece. Ela é digitada no fechamento do
                  mês, e chutar com a de outro mês seria inventar o total.
                </p>
              </div>
            )}
          </div>

          <Bloco
            Icone={Landmark}
            corIcone="hsl(var(--primary))"
            titulo="As contas"
            desc="atualize o saldo de qualquer uma aqui mesmo ou no fechamento do mês; mês sem notícia mostra o último saldo conhecido, com a data"
          >
            <ul className="space-y-2">
              {totais.contas.map(c => (
                <LinhaDaConta
                  key={c.conta.id}
                  info={c}
                  aoAtualizar={() => abrirSaldo(c.conta)}
                  aoEditar={() => editar(c.conta)}
                  aoExcluir={c.conta.principal ? undefined : () => setAExcluir(c.conta)}
                />
              ))}
              {/* O RESTO DO CAIXA, com nome próprio no lugar da Conta Principal fantasma.
                  É ele que garante que nada suma enquanto uma das contas está muda, que
                  era o único serviço que a linha hardcoded prestava. */}
              {resto?.visivel && <LinhaDoResto valor={resto.valor} falta={resto.falta} />}
            </ul>

            {/* A DIVISÃO DO SALDO INICIAL (spec 01/08, item 1), dita por extenso e nunca
                corrigida sozinha. Só aparece com conta corrente cadastrada: sem isso
                não há divisão nenhuma para conferir. */}
            {correntes.length > 0 && (
              <p className="nums mt-2.5 txt-corpo leading-relaxed text-muted-foreground">
                O saldo inicial declarado nas contas correntes soma{" "}
                <b className="text-foreground">{fmtBRLcent(inicialDeclarado)}</b>, e{" "}
                {textoDoSaldoInicial(inicialDeclarado, estado.config.saldoInicial)}. O app não
                acerta esse número por você: enquanto a soma não fechar, a diferença aparece
                no grupo “não classificado” do saldo, à mostra.
              </p>
            )}

            {recorte > 0 && (
              <p className="nums mt-1.5 txt-corpo leading-relaxed text-muted-foreground">
                Os {fmtBRLcent(recorte)} das contas correntes já estão dentro do saldo da Conta
                Principal, que é o caixa consolidado do plano: eles aparecem aqui como recorte
                dele, nunca somados por fora.
              </p>
            )}

            {/* POR QUE NÃO EXISTE MAIS UMA CONTA PRINCIPAL AQUI, dito na tela em que ele
                foi procurar a lixeira que não havia. */}
            {resto && (
              <p className="mt-1.5 txt-corpo leading-relaxed text-muted-foreground">
                As suas contas correntes repartem o caixa que o fluxo acompanha, e é a mesma
                divisão que a Visão Geral mostra: cada uma aparece com o nome dela, sem nenhuma
                linha por cima somando o mesmo dinheiro de novo.{" "}
                {resto.visivel
                  ? "O que ainda não tem dono aparece com nome na lista, em vez de sumir da soma."
                  : "Elas cobrem o caixa inteiro, ao centavo."}
              </p>
            )}
          </Bloco>

          <Bloco
            Icone={PiggyBank}
            corIcone="hsl(var(--accent2))"
            titulo="Caixinhas"
            desc="movimentos com endereço registrado são recorte quando a conta tem saldo conhecido; os demais entram pelo guardado"
            acao={
              <span className="chip nums shrink-0">
                {fmtBRL(totais.totalCaixinhas)} guardados
              </span>
            }
          >
            {alocacao.lugarProprio.length === 0 ? (
              <p className="txt-corpo leading-relaxed text-muted-foreground">
                {movimentosSemCadastro.length > 0
                  ? "Os valores com cadastro pendente estão no aviso acima. A identificação da caixinha e o endereço do dinheiro ainda precisam ser conferidos."
                  : totais.totalCaixinhas !== 0
                  ? "Todas as caixinhas com saldo já dizem em qual conta moram, então cada uma aparece como recorte da conta dela, ali em cima."
                  : "Nenhuma caixinha com saldo ainda. O primeiro aporte já aparece aqui e dentro da conta que receber o dinheiro."}
              </p>
            ) : (
              <div className="space-y-2.5">
                <ul className="space-y-2">
                  {alocacao.lugarProprio.map(({ meta, guardado }) => (
                    <li
                      key={meta.id}
                      className="flex flex-wrap items-center gap-2.5 rounded-xl px-3 py-2.5 hairline item-hover"
                      style={{ background: "hsl(var(--secondary) / .4)" }}
                    >
                      <EmojiChip emoji={meta.emoji} tamanho={30} />
                      <div className="min-w-0 grow basis-40">
                        <div className="truncate txt-corpo font-semibold">{meta.nome}</div>
                        <div className="txt-secundario text-muted-foreground">
                          sem endereço registrado ou saldo conhecido na conta: esta parcela entra pelo guardado
                        </div>
                      </div>
                      <span className="nums shrink-0 font-display text-[16px] font-semibold">
                        {fmtBRL(guardado)}
                      </span>
                    </li>
                  ))}
                </ul>
                {/* O vínculo do cadastro só vale para movimentos novos; o histórico é factual. */}
                <p className="txt-corpo leading-relaxed text-muted-foreground">
                  {fmtBRL(alocacao.totalLugarProprio)} fora de contas com saldo conhecido.
                  Informe o saldo da conta para reconhecer o recorte de movimentos já vinculados.{" "}
                  <Link to="/metas" className="underline underline-offset-2 hover:text-foreground">
                    Confira o endereço dos próximos movimentos
                  </Link>{" "}
                  em Caixinhas. O histórico mantém o endereço de cada registro.
                </p>
              </div>
            )}
          </Bloco>

          <p className="px-1 txt-corpo leading-relaxed text-muted-foreground">
            Nada desta tela vira lançamento: é movimentação de saldo, e por isso a sobra, as faturas,
            os budgets e o P&L da família continuam exatamente como estavam. A mesma quantia também
            nunca conta duas vezes: o que está dentro de uma conta aparece como recorte dela, nunca
            somado por fora.
          </p>
        </>
      )}

      {/* O LANÇAMENTO DO SALDO E DO RENDIMENTO, na tela em que ele foi procurar.
          O miolo é o MESMO componente do passo "Contas" do wizard: um formulário só,
          para as duas portas nunca discordarem sobre o que se pergunta. */}
      <Dialog
        open={aAtualizar != null}
        onOpenChange={aberto => { if (!aberto) setAAtualizar(null); }}
      >
        <DialogoDaCasa tamanho="padrao" marca="saldo">
          <DialogHeader>
            <DialogTitle>Saldo de {aAtualizar?.nome} em {mes}</DialogTitle>
            <DialogDescription>
              O saldo de hoje e, se você souber, quanto rendeu no mês. É movimentação de saldo:
              nada aqui vira lançamento, entra na previsão nem mexe na sobra.
            </DialogDescription>
          </DialogHeader>

          {aAtualizar && (
            <div className="space-y-3">
              <FormSaldoDaConta
                conta={aAtualizar}
                mi={mesSel}
                rascunho={saldo}
                aoMudar={setSaldo}
                aoRegistrar={gravarSaldo}
                comBotao={false}
                comCabecalho={false}
              />
              {/* a cotação vive no mês, então ela é perguntada junto da conta em dólar:
                  sem ela o patrimônio convertido não aparece, e é aqui que ele vê isso */}
              {aAtualizar.moeda === "USD" && (
                <CampoCotacao
                  valor={cotacao} aoMudar={setCotacao} aoGravar={gravarCotacao}
                  gravada={execucaoDoMes(estado, mesSel).cotacaoDolar}
                />
              )}
              {erroSaldo && <AvisoDoSaldo texto={erroSaldo} />}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setAAtualizar(null)}>Cancelar</Button>
            <Button onClick={gravarSaldo}>Salvar saldo</Button>
          </DialogFooter>
        </DialogoDaCasa>
      </Dialog>

      <Dialog open={form != null} onOpenChange={aberto => { if (!aberto) setForm(null); }}>
        <DialogoDaCasa tamanho="padrao" marca="conta">
          <DialogHeader>
            <DialogTitle>{form?.id ? `Conta ${form.nome}` : "Nova conta"}</DialogTitle>
            <DialogDescription>
              Nome, tipo, moeda e o banco para o logo. O saldo de cada mês e a cotação do dólar
              você lança pela ação de atualizar saldo, na lista, ou no fechamento.
            </DialogDescription>
          </DialogHeader>

          {form && (
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="conta-nome">Nome</Label>
                <Input
                  id="conta-nome"
                  placeholder="ex.: Investimentos XP"
                  value={form.nome}
                  onChange={e => setForm({ ...form, nome: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="conta-instituicao">Instituição, opcional</Label>
                <div className="flex items-center gap-2.5">
                  {/* a prévia mostra o selo que a conta VAI ter, prédio de banco incluído */}
                  <SeloDaConta
                    conta={{
                      nome: form.nome || "?",
                      tipo: form.principal ? "corrente" : form.tipo,
                      instituicao: form.instituicao.trim() || undefined,
                    }}
                    tamanho={34}
                    cor="hsl(var(--primary))"
                  />
                  {/* LISTA, E NÃO TEXTO LIVRE (pedido dele, 12/08). O campo aberto pedia
                      que o dono adivinhasse a grafia que o acervo reconhece: "Porto"
                      casava, "Porto Seguro Cartões" também, "PortoSeguro S.A." não, e
                      nada na tela contava quais marcas existem. Escolher de uma lista
                      acaba com a adivinhação e com a digitação. */}
                  <SeletorDeMarca
                    valor={form.instituicao.trim() || undefined}
                    aoEscolher={m => setForm({ ...form, instituicao: m ?? "" })}
                    rotuloAcessivel="Instituição da conta"
                    className="min-w-0 flex-1"
                  />
                </div>
                <p className="txt-corpo text-muted-foreground">
                  É daqui que sai o selo do banco na lista. Sem instituição, a conta fica com o
                  prédio de banco, e o investimento com o monograma da inicial.
                </p>
              </div>

              {form.principal ? (
                <>
                  <p className="txt-corpo leading-relaxed text-muted-foreground">
                    Esta é a Conta Principal, a que o fluxo de caixa acompanha. Ela é corrente e em
                    real por definição, e o saldo dela é o mesmo que o fechamento já pergunta todo
                    mês: nada de digitar o número duas vezes. Enquanto você não informar nenhum, ela
                    mostra o saldo inicial mais o que já foi lançado, e não o que o mês ainda promete.
                  </p>

                  {/* O SALDO INICIAL DO PLANO, editável aqui e só aqui (correção de 08/08).
                      Ele saiu de Configurações e a saída nunca foi ligada: o número seguia
                      comandando todo saldo do app sem nenhuma tela capaz de mudá-lo. Nesta
                      conta o campo não é recorte de nada, é o total com que o plano começa. */}
                  <div className="space-y-1.5">
                    <Label htmlFor="conta-saldo-inicial">Saldo inicial do plano</Label>
                    <InputMoeda
                      id="conta-saldo-inicial" permitirNegativo
                      aria-label="saldo inicial do plano"
                      placeholder="ex.: 1.500,00"
                      valor={form.saldoInicial}
                      aoMudar={v => setForm({ ...form, saldoInicial: v })}
                    />
                    <p className="txt-corpo leading-relaxed text-muted-foreground">
                      Com quanto o plano começou, em {mesLabel(estado, 0)}. É deste número que
                      o app parte para projetar todo mês seguinte.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label>Tipo</Label>
                    <div>
                      <Segmented
                        ariaLabel="tipo da conta"
                        opcoes={TIPOS}
                        valor={form.tipo}
                        onChange={v => setForm({ ...form, tipo: v })}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Moeda</Label>
                    <div>
                      <Segmented
                        ariaLabel="moeda da conta"
                        opcoes={MOEDAS}
                        valor={form.moeda}
                        onChange={v => setForm({ ...form, moeda: v })}
                      />
                    </div>
                    <p className="txt-corpo text-muted-foreground">
                      Conta em dólar soma no total em dólar e só entra no convertido quando a
                      cotação do mês estiver informada.
                    </p>
                  </div>

                  {/* O SALDO INICIAL, só na conta corrente: é ela que reparte o caixa do
                      plano. Conta de investimento não tem o que repartir, e por isso o
                      campo nem aparece em vez de aparecer sem efeito. */}
                  {form.tipo === "corrente" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="conta-saldo-inicial">Saldo inicial desta conta</Label>
                      <InputMoeda
                        id="conta-saldo-inicial" permitirNegativo
                        aria-label="saldo inicial desta conta"
                        placeholder="ex.: 1.500,00"
                        valor={form.saldoInicial}
                        aoMudar={v => setForm({ ...form, saldoInicial: v })}
                      />
                      <p className="txt-corpo leading-relaxed text-muted-foreground">
                        Quanto esta conta tinha no primeiro mês do plano ({mesLabel(estado, 0)}).
                        A soma das contas correntes vira o total que o app usa em tudo; o que
                        sobrar sem conta aparece como não classificado na Visão Geral.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {erroConta && <p role="alert" className="txt-corpo text-negative">{erroConta}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={salvar} disabled={!form?.nome.trim()}>
              {form?.id ? "Salvar conta" : "Criar conta"}
            </Button>
          </DialogFooter>
        </DialogoDaCasa>
      </Dialog>

      <AlertDialog open={aExcluir != null} onOpenChange={aberto => { if (!aberto) setAExcluir(null); }}>
        <AlertaDaCasa marca="patrimônio">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a conta {aExcluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              {travaExclusao ?? (aExcluir && caixinhasDa(aExcluir.id) > 0
                ? `${caixinhasDa(aExcluir.id)} caixinha(s) perdem o endereço e voltam a entrar no patrimônio pelo guardado. Os saldos já informados ficam gravados nos meses, mas param de somar.`
                : "Os saldos já informados ficam gravados nos meses, mas param de somar no patrimônio. Nenhum lançamento, fatura ou budget muda.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={excluir} disabled={!!travaExclusao}>Excluir conta</AlertDialogAction>
          </AlertDialogFooter>
        </AlertaDaCasa>
      </AlertDialog>
    </div>
  );
}

/**
 * Uma conta na lista: selo do banco, nome, moeda, saldo e o recorte de caixinhas que já
 * está DENTRO dele ("dos R$ X da conta, R$ Y são a Reserva de Emergência").
 *
 * A variação do mês vem de `aporteLiquido`, que é quem sabe que rendimento em branco não
 * é zero: a tela não refaz subtração nenhuma, só escreve o que o motor devolveu.
 *
 * E A ORIGEM DO NÚMERO É DITA SEMPRE. Saldo informado no fechamento é fato; o da Conta
 * Principal sem fechamento é o esperado (saldo inicial mais o que já foi tickado). Os
 * dois cabem na mesma lista, mas nunca sem rótulo: ele precisa saber quando o número é
 * extrato e quando é conta do app.
 */
/**
 * O RESTO DO CAIXA, com o nome que o motor deu (`restoDoSaldo` em lib/contas.ts) e NUNCA
 * com cara de conta: sem selo de banco, sem lixeira e sem a ação de atualizar saldo,
 * porque não é cadastro nenhum e não há extrato que o responda.
 *
 * É ELE QUE SUBSTITUI A CONTA PRINCIPAL FANTASMA. A linha hardcoded prestava um serviço
 * de verdade, que era não deixar o dinheiro sumir da soma enquanto uma das contas está
 * muda; o serviço fica, com um nome que diz o que a quantia é, e sem fingir que existe
 * uma terceira conta no banco.
 */
function LinhaDoResto({ valor, falta }: { valor: number; falta: boolean }) {
  return (
    <li
      className="flex flex-wrap items-center gap-2.5 rounded-xl px-3 py-2.5 hairline"
      style={{ background: "hsl(var(--secondary) / .25)" }}
    >
      <span
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full"
        style={{ background: "hsl(var(--muted-foreground) / .12)" }}
      >
        <HelpCircle size={16} className="text-muted-foreground" aria-hidden />
      </span>
      <div className="min-w-0 grow basis-40">
        <div className="font-display txt-corpo font-semibold tracking-tight">
          {falta ? "não classificado" : "a mais nas contas"}
        </div>
        <div className="txt-secundario leading-snug text-muted-foreground">
          {falta
            ? "parte do caixa que ainda não diz de qual conta é; dizer isso nos lançamentos move o valor para a conta certa"
            : "os extratos informados passam do que o app calculou: é no fechamento, com o extrato na mão, que essa diferença se resolve"}
        </div>
      </div>
      <div className="nums shrink-0 font-display text-[17px] font-semibold tracking-tight text-muted-foreground">
        {fmtBRLcent(valor)}
      </div>
    </li>
  );
}

function LinhaDaConta({ info, aoAtualizar, aoEditar, aoExcluir }: {
  info: ContaNoPatrimonio;
  aoAtualizar: () => void;
  aoEditar: () => void;
  aoExcluir?: () => void;
}) {
  const { estado, mesSel, doBanco } = useOutliers();
  const { conta, saldo, caixinhas, emCaixinhas, movimentacaoSemSaldo } = info;
  // o selo "manual": a conta que nenhum banco conectado alimenta (T34)
  const manual = !!doBanco?.bruto && instrumentoManual(estado, doBanco.bruto)({ tipo: "conta", id: conta.id });
  const variacao = useMemo(
    () => aporteLiquido(estado, conta.id, mesSel),
    [estado, conta.id, mesSel],
  );
  const investimento = conta.tipo === "investimento";

  return (
    <li
      className="rounded-xl px-3 py-2.5 hairline item-hover"
      style={{ background: "hsl(var(--secondary) / .4)" }}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SeloDaConta
          conta={conta}
          tamanho={32}
          cor={investimento ? "hsl(var(--accent2))" : "hsl(var(--primary))"}
        />
        <div className="min-w-0 grow basis-40">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 truncate font-display txt-corpo font-semibold tracking-tight">
              {conta.nome}
            </span>
            <span className="chip">{investimento ? "investimento" : "corrente"}</span>
            <span className="chip nums">{conta.moeda === "USD" ? "US$" : "R$"}</span>
            {conta.principal && <span className="chip">a do fluxo de caixa</span>}
            {manual && <SeloManual className="py-1" />}
          </div>
          <div className="txt-secundario leading-snug text-muted-foreground">
            {!saldo
              ? movimentacaoSemSaldo !== undefined
                ? `transferências registradas: ${fmtBRLcent(movimentacaoSemSaldo)} líquidos. Saldo total desconhecido: informe uma referência.`
                : "sem saldo informado ainda: atualize aqui ou no fechamento do mês"
              : saldo.investimento
                ? `base ${fmtNaMoeda(saldo.investimento.saldoBase, conta.moeda)}${saldo.investimento.fechamento ? " do fechamento" : saldo.investimento.data ? ` em ${saldo.investimento.data.split("-").reverse().join("/")}` : " informada"}; movimentos posteriores ${fmtNaMoeda(saldo.investimento.movimentacao, conta.moeda)}`
              : saldo.origem === "esperado"
                // a conta corrente que reparte o caixa continua ANDANDO depois do extrato:
                // o número é a âncora daquele mês mais o que foi lançado desde então, e
                // chamá-lo de "saldo de julho" seria dar cara de extrato para um cálculo
                ? !saldo.doMes
                  ? `ancorado no saldo de ${mesLabel(estado, saldo.mi)}, mais o que já foi lançado`
                  : "saldo inicial mais o que já foi lançado: atualize para virar informado"
                : !saldo.doMes
                  ? `saldo de ${mesLabel(estado, saldo.mi)}, o último informado no fechamento`
                  : variacao
                    ? textoDaVariacao(variacao, mesLabel(estado, variacao.miAnterior), conta.moeda)
                    : "informado no fechamento deste mês"}
          </div>
          {saldo?.investimento && variacao && (
            <p className="mt-1 txt-secundario text-muted-foreground">{textoDaVariacao(variacao, mesLabel(estado, variacao.miAnterior), conta.moeda)}</p>
          )}
        </div>
        <div className="nums shrink-0 font-display text-[17px] font-semibold tracking-tight">
          {saldo ? fmtNaMoeda(saldo.saldo, conta.moeda) : "sem saldo"}
          {saldo?.investimento && <div className="text-right font-sans txt-secundario font-normal text-muted-foreground">saldo {saldo.origem === "esperado" ? "esperado" : "informado"}</div>}
        </div>
        <div className="flex shrink-0 items-center">
          <Button
            size="icon" variant="ghost" aria-label={`Atualizar o saldo da conta ${conta.nome}`}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            onClick={aoAtualizar}
          >
            <RefreshCw size={15} aria-hidden />
          </Button>
          <Button
            size="icon" variant="ghost" aria-label={`Editar a conta ${conta.nome}`}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            onClick={aoEditar}
          >
            <Pencil size={15} aria-hidden />
          </Button>
          {aoExcluir && (
            <Button
              size="icon" variant="ghost" aria-label={`Excluir a conta ${conta.nome}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={aoExcluir}
            >
              <Trash2 size={15} aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {caixinhas.length > 0 && saldo && (
        <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
          <p className="txt-corpo leading-relaxed text-muted-foreground">
            Dos {fmtNaMoeda(saldo.saldo, conta.moeda)} da {conta.nome},{" "}
            <b className="nums text-foreground">{fmtBRL(emCaixinhas)}</b> já são caixinha. É recorte
            do saldo, nunca parcela somada por fora.
          </p>
          <ul className="space-y-1">
            {caixinhas.map(({ meta, guardado }) => (
              <li key={meta.id} className="flex items-center gap-2 txt-corpo">
                <EmojiChip emoji={meta.emoji} tamanho={22} />
                <span className="min-w-0 flex-1 truncate">{meta.nome}</span>
                <span className="nums shrink-0 font-semibold">{fmtBRL(guardado)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/**
 * A CONTA QUE ELE NÃO FAZ, em uma linha: quanto a conta subiu desde a última leitura e,
 * quando o rendimento foi informado, quanto disso entrou de fora. Rendimento em branco
 * é "não sei ainda" e a frase diz isso, porque chamar de zero seria dizer que tudo o
 * que subiu foi aporte.
 */
function textoDaVariacao(
  v: { variacao: number; rendimento?: number; aporte?: number; miAnterior: number },
  desde: string,
  moeda: MoedaConta,
): string {
  const m = (x: number) => fmtNaMoeda(Math.abs(x), moeda);
  const verbo = v.variacao < 0 ? "desceu" : "subiu";
  const base = `${verbo} ${m(v.variacao)} desde o saldo de ${desde}`;
  if (v.rendimento === undefined || v.aporte === undefined) {
    return `${base} · rendimento ainda não informado`;
  }
  return `${base} · ${m(v.rendimento)} renderam e ${m(v.aporte)} entraram de fora`;
}
