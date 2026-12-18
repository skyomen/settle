// Validação de entrada antes de qualquer migração ou troca do plano/destino.
// Referências históricas a cadastros removidos continuam legíveis. Estrutura inválida,
// datas impossíveis, enums desconhecidos e IDs duplicados nunca entram no estado vivo.
import { ANOS_HORIZONTE } from "@/lib/fechamento";
import type { EstadoOutliers } from "@/types/outliers";
import { validarTransferencia, validarVinculoMovimentoTransferencia } from "@/lib/transferencias";

type Validador = (valor: unknown, campo: string) => void;
type Objeto = Record<string, unknown>;

function exigir(condicao: boolean, campo: string, regra: string): asserts condicao {
  if (!condicao) throw new Error(`${campo}: ${regra}`);
}

function registro(v: unknown, campo: string): asserts v is Objeto {
  exigir(v !== null && typeof v === "object" && !Array.isArray(v), campo, "deve ser um objeto");
}

const texto: Validador = (v, p) => exigir(typeof v === "string", p, "deve ser texto");
const nome: Validador = (v, p) => {
  texto(v, p);
  exigir((v as string).trim().length > 0, p, "não pode ficar vazio");
};
const chavesReservadas = new Set([...Object.getOwnPropertyNames(Object.prototype), "prototype"]);
const identificador: Validador = (v, p) => {
  nome(v, p);
  exigir(!chavesReservadas.has(v as string), p, "identificador reservado");
};
const numero: Validador = (v, p) => exigir(typeof v === "number" && Number.isFinite(v), p, "deve ser um número finito");
const naoNegativo: Validador = (v, p) => {
  numero(v, p);
  exigir((v as number) >= 0, p, "deve ser maior ou igual a zero");
};
const positivo: Validador = (v, p) => {
  numero(v, p);
  exigir((v as number) > 0, p, "deve ser maior que zero");
};
const booleano: Validador = (v, p) => exigir(typeof v === "boolean", p, "deve ser verdadeiro ou falso");
const inteiro = (min: number, max = Number.MAX_SAFE_INTEGER): Validador => (v, p) => {
  numero(v, p);
  exigir(Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max, p, `deve ser um inteiro entre ${min} e ${max}`);
};
const opcional = (validar: Validador): Validador => (v, p) => { if (v !== undefined) validar(v, p); };
const escolha = (...valores: unknown[]): Validador => (v, p) => exigir(valores.includes(v), p, "opção desconhecida");
const objeto = (campos: Record<string, Validador>): Validador => (v, p) => {
  registro(v, p);
  for (const [campo, validar] of Object.entries(campos)) validar(v[campo], `${p}.${campo}`);
};
const lista = (validar: Validador, chave?: string): Validador => (v, p) => {
  exigir(Array.isArray(v), p, "deve ser uma lista");
  const ids = new Set<unknown>();
  v.forEach((item, i) => {
    validar(item, `${p}[${i}]`);
    if (chave) {
      const id = item[chave];
      exigir(!ids.has(id), `${p}[${i}].${chave}`, "identificador duplicado");
      ids.add(id);
    }
  });
};
const mapa = (validar: Validador, meses = false, chavesPorNome = false): Validador => (v, p) => {
  registro(v, p);
  for (const [chave, valor] of Object.entries(v)) {
    exigir((chavesPorNome || !chavesReservadas.has(chave)) && chave.length > 0, p, "chave inválida");
    if (meses) exigir(/^(0|[1-9]\d*)$/.test(chave) && Number.isSafeInteger(Number(chave)), `${p}.${chave}`, "índice de mês inválido");
    validar(valor, `${p}.${chave}`);
  }
};

/** Data civil válida, sem rollover de 31 de abril ou dependência do fuso local. */
export function dataCivilValida(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const data: Validador = (v, p) => exigir(dataCivilValida(v), p, "data inválida; use AAAA-MM-DD");
const instante: Validador = (v, p) => {
  texto(v, p);
  const s = v as string;
  exigir(dataCivilValida(s.slice(0, 10)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)
    && Number.isFinite(Date.parse(s)), p, "instante ISO inválido");
};

const parcelamento: Validador = (v, p) => {
  objeto({ total: inteiro(1), parcelaReferencia: inteiro(1), mesReferencia: inteiro(0) })(v, p);
  const x = v as { total: number; parcelaReferencia: number };
  exigir(x.parcelaReferencia <= x.total, p, "a parcela de referência ultrapassa o total");
};
const ciclo: Validador = (v, p) => {
  objeto({ tipo: escolha("calendario", "cartao") })(v, p);
  if ((v as Objeto).tipo === "cartao") nome((v as Objeto).cartao, `${p}.cartao`);
};
const estruturaLinha = objeto({
  id: identificador, descricao: nome, categoria: nome, onde: nome, tipo: escolha("Entrada", "Saida"), valores: mapa(numero, true),
  dono: opcional(texto), conta: opcional(identificador), dia: opcional(inteiro(1, 31)), compra: opcional(data),
  budget: opcional(identificador), natureza: opcional(escolha("recorrente", "pontual", "parcelado")),
  naturezaSugerida: opcional(booleano), encerradaEm: opcional(inteiro(0)), parcelamento: opcional(parcelamento),
  familiar: opcional(identificador), espelhoDe: opcional(identificador), descontadaDe: opcional(identificador),
});
const linha: Validador = (v, p) => {
  estruturaLinha(v, p);
  // o sinal da linha é o tipo (Entrada/Saida): valor negativo nunca é permitido aqui
  mapa(naoNegativo, true)((v as Objeto).valores, `${p}.valores`);
};
const ajuste = objeto({
  id: identificador, descricao: texto, valor: numero, tipo: escolha("justificativa", "lancamento"), categoria: opcional(texto), budget: opcional(identificador),
});
const execucao = objeto({
  ticks: mapa(objeto({ pagoEm: data, valorReal: opcional(numero) })), ajustes: lista(ajuste, "id"),
  saldoInformado: opcional(objeto({ valor: numero, em: instante })),
  fechado: opcional(objeto({ em: instante, saldoFinal: numero, reabertoEm: opcional(instante), resumo: objeto({
    entradas: numero, saidas: numero, sobra: numero, saldoFinal: numero,
    // Nome de cartão é rótulo humano; o snapshot não deve proibir "constructor".
    faturasReais: mapa(numero, false, true), budgetsConsumidos: mapa(numero),
    investimentos: opcional(mapa(objeto({ saldo: numero, movimentosIncorporados: lista(identificador),
      transferenciasIncorporadas: opcional(lista(identificador)), transferenciasPosteriores: opcional(lista(identificador)) }))),
    movimentosCaixinhasIncorporados: opcional(lista(identificador)),
    transferenciasIncorporadas: opcional(lista(identificador)),
  }) })),
  recebimentos: opcional(mapa(lista(objeto({ data, valor: numero, conta: opcional(identificador) })))),
  saldosContas: opcional(mapa(objeto({
    saldo: numero, rendimento: opcional(numero), conciliacao: opcional(numero),
    data: opcional(data), movimentosIncorporados: opcional(lista(identificador)),
    transferenciasIncorporadas: opcional(lista(identificador)), transferenciasPosteriores: opcional(lista(identificador)),
  }))),
  cotacaoDolar: opcional(positivo),
});

// Linha usa tipo Entrada/Saida para o sinal. Avulsa, ticks, saldos, ajustes e
// snapshots conservam valores assinados. Aporte/resgate são magnitudes; zero
// legado permanece válido. Rendimentos podem registrar perdas.
const movimento: Validador = (v, p) => {
  objeto({
    id: identificador, data, meta: nome, valor: numero, quem: opcional(texto), conta: opcional(identificador),
    tipo: opcional(escolha("aporte", "rendimento", "resgate")), caixa: opcional(booleano),
    contaInvestimento: opcional((valor, campo) => { if (valor !== null) identificador(valor, campo); }),
    transferenciaId: opcional(identificador),
  })(v, p);
  if ((v as Objeto).tipo !== "rendimento") naoNegativo((v as Objeto).valor, `${p}.valor`);
};

// Fase 4: a conta do banco vai para uma conta (id) ou um cartão (nome) do plano, só o saldo
// numa conta (id), ou é ignorada.
const destinoDaLigacao: Validador = (v, p) => {
  objeto({ tipo: escolha("conta", "cartao", "saldo", "ignorar") })(v, p);
  if ((v as Objeto).tipo !== "ignorar") nome((v as Objeto).id, `${p}.id`);
};

// padrão vazio casaria com toda descrição; o que não vem normalizado só não casa com nada. O budget
// da regra (F1) é o id: o que saiu do plano fica legível, e o motor só não o usa. O "sem budget"
// (DEC-O-0025) ao lado de um budget seria uma regra que diz duas coisas: não entra
const destinoDaRegra: Validador = (v, p) => {
  objeto({ categoria: nome, budget: opcional(identificador), semBudget: opcional(escolha(true)) })(v, p);
  exigir(!((v as Objeto).budget !== undefined && (v as Objeto).semBudget), p, "não pode ter budget e sem budget ao mesmo tempo");
};
const regraDeClassificacao = objeto({ padrao: nome, direcao: escolha("entrada", "saida"), destino: destinoDaRegra,
  origem: escolha("correcao", "pente-fino"), criadaEm: instante });

// DEC-O-0023: a linha ou o familiar que o pagador paga, ou a resposta que o mandou para A classificar
const destinoDoPagador: Validador = (v, p) => {
  objeto({ tipo: escolha("linha", "familiar", "novo") })(v, p);
  if ((v as Objeto).tipo !== "novo") nome((v as Objeto).id, `${p}.id`);
};
const pagadorDoBanco = objeto({ padrao: nome, direcao: escolha("entrada", "saida"), para: destinoDoPagador });

/** O que o esquema do plano diria da regra: quem grava a recusa antes, para a regra torta não travar o plano na nuvem. */
export function erroDaRegra(regra: unknown): string | undefined {
  try {
    regraDeClassificacao(regra, "regra");
    return undefined;
  } catch (erro) {
    return (erro as Error).message;
  }
}

const camposDaConfig = objeto({
  saldoInicial: numero, mesZero: objeto({ ano: inteiro(100, 9999), mes: inteiro(1, 12) }), totalMeses: inteiro(1),
  nome: opcional(texto), horizonte: opcional(objeto({ rolante: booleano, anos: opcional(inteiro(1)) })),
  versaoRecorrencias: opcional(escolha(1)),
  cobranca: opcional(objeto({ chave: texto, nome: texto, cidade: texto })), categoriaRepasses: opcional(nome),
  categorias: opcional(lista(nome)), gruposCategorias: opcional(lista(objeto({ id: identificador, nome, subcategorias: lista(nome) }), "id")),
  taxonomia: opcional(texto),
});
const config: Validador = (v, p) => {
  camposDaConfig(v, p);
  // as mesadas do arquivo v2 (`mesada<Nome>`, ver ConfigOutliers): número quando existem
  for (const [campo, valor] of Object.entries(v as Objeto)) {
    if (campo.startsWith("mesada")) opcional(numero)(valor, `${p}.${campo}`);
  }
};

const plano = objeto({
  config,
  linhas: lista(linha, "id"),
  cartoes: lista(objeto({ nome, cor: texto, marca: opcional(texto), fecha: opcional(inteiro(1, 31)), vence: opcional(inteiro(1, 31)), limite: opcional(naoNegativo), conta: opcional(identificador) }), "nome"),
  metas: lista(objeto({ id: identificador, nome, emoji: texto, alvo: opcional(naoNegativo), concluirAte: opcional(inteiro(0)), fonte: opcional(texto), conta: opcional(identificador), arquivada: opcional(booleano) }), "id"),
  aportes: opcional(lista(movimento, "id")),
  budgets: opcional(lista(objeto({ id: identificador, nome, teto: naoNegativo, cor: opcional(texto), ciclo: opcional(ciclo) }), "id")),
  familiares: opcional(lista(objeto({ id: identificador, nome }), "id")),
  contas: opcional(lista(objeto({ id: identificador, nome, tipo: escolha("corrente", "investimento"), moeda: escolha("BRL", "USD"), instituicao: opcional(texto), principal: opcional(booleano), saldoInicial: opcional(numero) }), "id")),
  avulsas: opcional(lista(objeto({ id: identificador, data, valor: numero, onde: nome, conta: opcional(identificador), budgetId: opcional(identificador), descricao: opcional(texto), dono: opcional(texto), categoria: opcional(texto), classificadoSozinho: opcional(booleano) }), "id")),
  transferencias: opcional(lista(objeto({
    id: identificador, data, valor: positivo, contaOrigem: identificador, contaDestino: identificador, descricao: opcional(texto),
  }), "id")),
  importacoesExtrato: opcional(lista(objeto({
    instrumento: objeto({ tipo: escolha("conta", "cartao"), id: nome }), chave: nome,
    vinculos: lista(objeto({ tipo: escolha("avulsa", "linha", "transferencia", "fatura", "recebimento"), id: nome, mes: opcional(inteiro(0)) })),
    novoDoBanco: opcional(escolha(true)), pendente: opcional(escolha(true)), criado: opcional(objeto({ data, valor: positivo, descricao: opcional(texto) })),
    // DEC-O-0023: o Pix que confirmou o recebimento registrado, o tique de antes do banco e o movimento que o dono desfez
    recebido: opcional(objeto({ data, valor: positivo })), antes: opcional(objeto({ pagoEm: data, valorReal: opcional(numero) })),
    perguntar: opcional(escolha(true)),
    // DEC-O-0024: o desconto em folha que o salário do banco pagou junto
    folha: opcional(objeto({ soma: positivo, marcadas: lista(objeto({ id: identificador, valor: positivo })) })),
  }))),
  execucoes: opcional(mapa(execucao, true)),
  doBanco: opcional(objeto({
    ligacoes: lista(objeto({ contaDoBanco: identificador, para: destinoDaLigacao, desde: instante }), "contaDoBanco"),
    regras: opcional(lista(regraDeClassificacao)),
    pagadores: opcional(lista(pagadorDoBanco)),
  })),
});

/** Limite do formato civil AAAA-MM-DD, sem impor um número arbitrário de anos. */
function validarLimitesDoCalendario(config: { mesZero: { ano: number; mes: number }; totalMeses: number; horizonte?: { rolante: boolean; anos?: number } }): void {
  const inicio = config.mesZero.ano * 12 + config.mesZero.mes - 1;
  const fimExclusivo = 10000 * 12;
  exigir(config.totalMeses <= fimExclusivo - inicio, "plano.config.totalMeses", "o último mês deve ser até dezembro de 9999");
  if (config.horizonte?.rolante === false && config.horizonte.anos === undefined) return;
  const hoje = new Date();
  const ancora = Math.max(inicio, hoje.getFullYear() * 12 + hoje.getMonth());
  const anos = config.horizonte?.anos ?? ANOS_HORIZONTE;
  exigir(anos <= Math.floor((fimExclusivo - ancora) / 12), "plano.config.horizonte.anos", "a expansão deve terminar até dezembro de 9999");
}

export function validarEstruturaDoPlano(raw: unknown): string | undefined {
  try {
    plano(raw, "plano");
    const e = raw as EstadoOutliers;
    validarLimitesDoCalendario(e.config);
    const ids = new Set(e.linhas.map(l => l.id));
    for (const a of e.avulsas ?? []) exigir(!ids.has(a.id), "plano.avulsas", "um lançamento está duplicado no plano e na execução");
    for (const t of e.transferencias ?? []) {
      const erro = validarTransferencia(e, t);
      exigir(!erro, "plano.transferencias", erro ?? "transferência inválida");
    }
    for (const m of e.aportes ?? []) {
      const erroVinculo = validarVinculoMovimentoTransferencia(e, m);
      exigir(!erroVinculo, "plano.aportes.transferenciaId", erroVinculo ?? "vínculo inválido");
      if (typeof m.contaInvestimento !== "string") continue;
      exigir((e.contas ?? []).some(c => c.id === m.contaInvestimento && !c.principal),
        "plano.aportes.contaInvestimento", "o endereço capturado deve ser uma conta individual cadastrada");
    }
    const referencias = new Set<string>();
    for (const r of e.importacoesExtrato ?? []) {
      const chave = JSON.stringify([r.instrumento.tipo, r.instrumento.id, r.chave]);
      exigir(!referencias.has(chave), "plano.importacoesExtrato", "movimento de extrato duplicado para o mesmo instrumento");
      referencias.add(chave);
    }
    for (const [mi, ex] of Object.entries(e.execucoes ?? {})) {
      for (const saldo of Object.values(ex.saldosContas ?? {})) {
        if (!saldo.data) continue;
        const mes = (Number(saldo.data.slice(0, 4)) - e.config.mesZero.ano) * 12
          + Number(saldo.data.slice(5, 7)) - e.config.mesZero.mes;
        exigir(mes === Number(mi), "plano.execucoes.saldosContas.data", "a data de referência deve pertencer ao mês do informe");
      }
    }
    return undefined;
  } catch (erro) {
    return (erro as Error).message;
  }
}
