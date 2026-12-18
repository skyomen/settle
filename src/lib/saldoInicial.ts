// Saldo inicial: o Patrimônio é a interface; `config.saldoInicial` espelha o total das
// contas correntes cadastradas para o motor continuar lendo um número só.
//
// O NÚMERO PRECISA DE UMA CASA, e a falta dela era um bug de verdade (achado da
// auditoria de 08/08). Quando o saldo inicial saiu de Configurações para o Patrimônio, a saída não foi
// ligada em lugar nenhum para quem já tinha plano: o campo virou parágrafo de leitura em
// Configurações, o formulário do Patrimônio RECUSA saldo inicial na Conta Principal
// (ela é implícita, não é cadastro) e o `setSaldoInicialConta` mapeia sobre `contas ?? []`,
// que estando vazia devolve o estado igualzinho.
//
// O resultado era um `config.saldoInicial` ÓRFÃO: comandando todo saldo do app
// (`saldoAte`, `fechamento`, `vivida`, `saldoPorConta`, Fluxo de Caixa) e sem nenhuma tela
// capaz de alterá-lo. Quem chegava depois do onboarding novo não sentia, porque ele já
// cria a conta corrente de verdade; quem tinha plano de antes ficava preso no número velho.
//
// `definirSaldoInicial` fecha esse buraco: a Conta Principal, que o Patrimônio JÁ mostra,
// passa a aceitar o valor e escreve direto no config. A conta vira a interface, como a
// spec do Patrimônio sempre disse que seria, sem inventar cadastro para quem não pediu.

import { EstadoOutliers } from "@/types/outliers";
import { contasCorrentes } from "@/lib/contas";
import { ID_CONTA_PRINCIPAL } from "@/lib/patrimonio";

function centavos(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Soma os saldos iniciais declarados nas contas correntes em real (ausente = zero). */
export function totalSaldoInicialContas(estado: EstadoOutliers): number {
  return centavos(
    contasCorrentes(estado).reduce((s, c) => s + (c.saldoInicial ?? 0), 0),
  );
}

/**
 * Espelha o total das contas em `config.saldoInicial` quando há conta corrente
 * cadastrada. Sem cadastro, o config continua valendo (Conta Principal implícita).
 */
export function espelharSaldoInicialConfig(estado: EstadoOutliers): EstadoOutliers {
  const correntes = contasCorrentes(estado);
  if (correntes.length === 0) return estado;
  // A PRINCIPAL RESPONDE PELO CAIXA INTEIRO, e as outras correntes são RECORTE dela (a
  // regra que decide todo empate em lib/contas.ts). Somar as duas coisas contaria o mesmo
  // dinheiro duas vezes: havendo Principal cadastrada, o total do plano é o dela, ponto.
  // Antes de 08/08 o formulário recusava saldo inicial na Principal, então ela entrava
  // como zero e a soma passava batido; agora que o campo grava, a trava precisa existir.
  const principal = correntes.find(c => c.principal);
  const total = principal
    ? centavos(principal.saldoInicial ?? 0)
    : totalSaldoInicialContas(estado);
  if (total === estado.config.saldoInicial) return estado;
  return { ...estado, config: { ...estado.config, saldoInicial: total } };
}

/**
 * O ESCRITOR ÚNICO do saldo inicial, seja a conta cadastrada ou a Conta Principal.
 *
 * O caminho da Principal é a correção do bug. Ela NÃO É CADASTRO: é o nome do caixa que
 * o app já acompanha, e o saldo inicial dela É o `config.saldoInicial`, por definição.
 * Como ela não está em `estado.contas`, o `.map()` do caminho de baixo não encontrava
 * ninguém e o gesto morria em silêncio. Aqui ele escreve no config, que é onde aquele
 * número mora de verdade.
 *
 * POR QUE NÃO CRIAR UMA CONTA DE VERDADE PARA ELA, que seria o conserto óbvio: cadastrar
 * uma corrente sem a marca de principal liga o modo REPARTIDO do app inteiro
 * (`caixaRepartido`, lib/patrimonio.ts). O Patrimônio troca de leitura, o Wizard de
 * Fechamento ganha o passo das contas e o saldo passa a ser conferido conta a conta. É
 * comportamento certo para quem tem duas contas de verdade, e desproporcional para quem
 * só quer dizer com quanto o plano começou. Medido: a tentativa quebrou 45 testes em 13
 * arquivos, todos legítimos. Quem quiser o modo repartido cadastra as contas na tela, que
 * é o gesto que sempre ligou isso.
 *
 * O saldo ausente vira zero de propósito: apagar o campo é dizer "não tenho nada
 * declarado", e o motor não sabe ler `undefined` como início de caixa.
 */
export function definirSaldoInicial(
  estado: EstadoOutliers,
  contaId: string,
  saldoInicial?: number,
): EstadoOutliers {
  const cadastradas = estado.contas ?? [];
  if (contaId === ID_CONTA_PRINCIPAL && !cadastradas.some(c => c.id === ID_CONTA_PRINCIPAL)) {
    const valor = centavos(saldoInicial ?? 0);
    if (valor === estado.config.saldoInicial) return estado;
    return { ...estado, config: { ...estado.config, saldoInicial: valor } };
  }
  return espelharSaldoInicialConfig({
    ...estado,
    contas: cadastradas.map(c => (c.id === contaId ? { ...c, saldoInicial } : c)),
  });
}
