// BUDGETS: tela própria (onda de 28/07). O gerenciador saiu de Configurações, que era
// onde ninguém olhava no dia a dia, e ganhou por cima a VISÃO DO MÊS: a rosca do que
// já aconteceu e as barras de consumido contra orçado.
//
// Desde o spec de 30/07 o budget também RESERVA no forecast (`reservaBudgetNoCiclo`):
// o mês separa o que falta para o teto e essa parte deixa de contar como sobra. Nada
// disso vira linha, então esta tela segue medindo consumo, e é aqui que a leitura da
// reserva é escrita para o dono.
//
// DUAS ABAS DESDE 08/08. "Por budget" é esta tela como sempre foi. "Por categoria" é a
// casa que faltava para a classificação: dava para escolher a categoria em cada um dos
// 136 lançamentos do dono e nenhuma tela do app somava aquilo, embora o motor já
// calculasse `porCategoria` em todo mês e jogasse fora. São perguntas irmãs e diferentes,
// e por isso viram abas: budget é "quanto posso gastar em quê", categoria é "em que foi".
//
// Pele RV-F3B, 1:1 com a referência: eyebrow "Acompanhar", chips da janela do ciclo
// no topo ("25 jul a 24 ago" e "vira em N dias") e a grade em três colunas com as
// barras largas e a rosca ao lado. As duas peças NÃO medem mais a mesma coisa desde a
// Frente A (spec de 08/08): a ROSCA segue no REALIZADO do ciclo (ticks, ajustes e
// avulsas tickadas; decisão de 30/07), e as BARRAS passaram ao COMPROMETIDO, o maior
// entre realizado e marcado até hoje. Foi o caso de um budget que decidiu: a barra dizia
// só o realizado, uma fração pequena do teto, com a linha falando do marcado, e o dono
// lia duas réguas na mesma peça. O marcado continua sem pintar fatia na rosca, e avulsa
// em cartão conta na hora da compra, quem paga é a fatura.

import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMemoriaNavegacao } from "@/contexts/memoriaNavegacao";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { CalendarClock, Gauge, PiggyBank, Tags } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { consumoBudgetCicloRealizado, janelaDoCiclo } from "@/lib/ciclo";
import { composicaoPorCategoria } from "@/lib/composicao";
import { fmtBRL, mesLongo } from "@/lib/outliers";
import { Bloco, Segmented, TelaHeader } from "@/components/outliers/primitives";
import { Donut, FatiaDonut } from "@/components/outliers/charts";
import { corDoBudget } from "@/components/outliers/paletaBudgets";
import BudgetBars, { diasParaVirada } from "@/components/outliers/BudgetBars";
import BudgetsManager from "@/components/outliers/BudgetsManager";
import ComposicaoPorCategoria from "@/components/outliers/ComposicaoPorCategoria";
import DetalheBudget from "@/components/outliers/DetalheBudget";
import BudgetsCelular from "@/components/budgets/BudgetsCelular";
import { useIsMobile } from "@/hooks/use-mobile";

/**
 * As duas perguntas que esta tela responde, e que NÃO são a mesma:
 *   budget    "quanto posso gastar em quê", envelope que o dono cria quando quer;
 *   categoria "em que isto foi", o carimbo que toda linha do plano já carrega.
 * Por isso são abas irmãs em vez de mais um bloco embaixo do outro.
 */
type Aba = "budget" | "categoria";

export default function BudgetsPage() {
  const location = useLocation();
  // no celular a página é outra peça, mais enxuta (Fase 1b); tablet e desktop seguem aqui
  const celular = useIsMobile();
  return celular ? <BudgetsCelular /> : <ConteudoBudgets key={location.key} />;
}

function ConteudoBudgets() {
  const { estado, mesSel } = useOutliers();
  const location = useLocation();
  const memoria = useMemoriaNavegacao();
  const [budgetAberto, setBudgetAberto] = useState<string | null>(() => {
    const salvo = memoria.ler<string | null>("budget-aberto");
    return salvo !== undefined ? salvo : typeof location.state?.budgetId === "string" ? location.state.budgetId : null;
  });

  /** Só budget com consumo REALIZADO vira fatia: fatia de zero grau não é informação, é ruído. */
  const fatias = useMemo<FatiaDonut[]>(
    () => estado.budgets
      .map((b, i) => ({ label: b.nome, valor: consumoBudgetCicloRealizado(estado, b, mesSel), cor: corDoBudget(b, i) }))
      .filter(f => f.valor > 0)
      .sort((a, b) => b.valor - a.valor),
    [estado, mesSel],
  );

  const total = fatias.reduce((s, f) => s + f.valor, 0);
  const mes = mesLongo(estado, mesSel);

  /**
   * QUAL ABA APARECE, e quando existe aba. Sem budget nenhum a chave não faz sentido:
   * mostra a composição direto, que é a leitura que não depende de ele ter configurado
   * nada. Sem saída no mês, o contrário. As duas com conteúdo é que viram escolha.
   */
  const temBudgets = estado.budgets.length > 0;
  const composicao = composicaoPorCategoria(estado, mesSel);
  const temSaidas = composicao.totalPositivo > 0 || composicao.abatimentos.length > 0;
  const [aba, setAba] = useState<Aba>(() => memoria.ler<Aba>("aba-budgets") ?? (temBudgets ? "budget" : "categoria"));
  const comAbas = temBudgets && temSaidas;
  const mostrando: Aba = comAbas ? aba : temBudgets ? "budget" : "categoria";
  useEffect(() => { memoria.guardar("aba-budgets", aba); memoria.guardar("budget-aberto", budgetAberto); }, [aba, budgetAberto, memoria]);
  const selecionado = estado.budgets.find(b => b.id === budgetAberto);

  // a janela do ciclo no topo, como na referência: quem segue cartão dá o tom
  // ("25 jul a 24 ago"); sem cartão, vale o mês-calendário do primeiro budget.
  const cicloRef = estado.budgets.find(b => b.ciclo?.tipo === "cartao") ?? estado.budgets[0];
  const janela = cicloRef ? janelaDoCiclo(estado, cicloRef, mesSel) : null;
  const virada = cicloRef ? diasParaVirada(estado, cicloRef, mesSel, new Date()) : null;

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow mb-1">Acompanhar</p>
        <TelaHeader
          titulo="Budgets"
          sub="a barra enche com o comprometido do ciclo; o fim dela é o teto"
          acao={janela && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip nums">
                <CalendarClock size={13} className="text-primary" aria-hidden />
                ciclo de referência: {janela.rotulo}
              </span>
              {virada != null && (
                <span className="chip nums">
                  {virada === 1 ? "vira amanhã" : `vira em ${virada} dias`}
                </span>
              )}
            </div>
          )}
        />
      </div>

      {comAbas && (
        <Segmented
          ariaLabel="o que a visão do mês mostra"
          valor={aba}
          // o Segmented fala `string`, e as opções abaixo são as duas únicas que ele
          // recebe: o cast é o encontro entre a peça genérica e a união desta tela
          onChange={v => setAba(v as Aba)}
          opcoes={[
            { valor: "budget", rotulo: "Por budget" },
            { valor: "categoria", rotulo: "Por categoria" },
          ]}
        />
      )}

      {mostrando === "categoria" && <ComposicaoPorCategoria estado={estado} mi={mesSel} />}

      {mostrando === "budget" && (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Bloco className="lg:col-span-2" Icone={Gauge} corIcone="hsl(var(--warning))"
            titulo="Comprometido contra orçado"
            desc="a barra enche com o comprometido do ciclo, o maior entre o gasto real e o marcado até hoje; a cor de atenção só acende quando o gasto real passa o teto">
            <BudgetBars estado={estado} mi={mesSel} aoAbrir={b => setBudgetAberto(b.id)} />
          </Bloco>

          <Bloco Icone={PiggyBank} corIcone="hsl(var(--primary))"
            titulo={`Consumido em ${mes}`}
            desc="consumo já registrado no ciclo de cada budget; compromissos ainda previstos aparecem nas barras">
            <Donut
              fatias={fatias}
              total={total}
              rotuloCentro="realizado"
              rotuloTooltip="consumido no ciclo"
              vazio={`Nada consumido nos ciclos de ${mes} ainda. Tique um item ou registre um lançamento e ele aparece aqui.`}
            />
          </Bloco>
        </div>
      )}

      {mostrando === "budget" && selecionado && <DetalheBudget estado={estado} budget={selecionado} mi={mesSel} aoFechar={() => {
        setBudgetAberto(null);
        document.getElementById(`abrir-budget-${selecionado.id}`)?.focus();
      }} />}

      {/* a leitura do mês fecha junto da visão, antes do gerenciador: um grupo só */}
      {mostrando === "budget" && (
        <p className="px-1 txt-corpo leading-relaxed text-muted-foreground">
          {/* o total do mês é RESUMO, e resumo conta (regra de 08/08: número que se
              olha conta, número que se varre fica parado). As barras logo acima são
              lista: sete envelopes que o olho percorre, e ali o movimento atrapalha. */}
          Total consumido em {mes}: <b className="text-foreground"><NumeroQueConta valor={total} /></b>, só o que
          de fato aconteceu no ciclo. A reserva do que ainda pode ser consumido aparece no mês do pagamento.
          Ciclo encerrado não reserva novo gasto. Toque no nome de um budget para ver as datas e os valores.
        </p>
      )}

      <Bloco Icone={Tags} corIcone="hsl(var(--info))"
        titulo="Gerenciar budgets"
        desc="nome, teto e cor de cada budget; a cor daqui identifica o budget na rosca e no ponto ao lado do nome, nunca o status">
        <BudgetsManager />
      </Bloco>
    </div>
  );
}
