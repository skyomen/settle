// AS LIGAÇÕES (Fase 4, corte 1): qual conta ou cartão do plano é cada conta que o banco
// entregou. O app PROPÕE e o dono CONFIRMA uma vez (DEC-O-0015); nada aqui grava sozinho.

import type { DestinoDaLigacao, EstadoOutliers, InstrumentoExtrato, LigacaoDoBanco } from "@/types/outliers";
import { contasCorrentes } from "@/lib/contas";
import { contasDoEstado, ID_CONTA_PRINCIPAL } from "@/lib/patrimonio";
import type { BrutoDoBanco, ContaDoBanco } from "./tipos";

/** Uma conta do bruto com o banco e o titular dela, para a tela dizer de onde veio. */
export interface OrigemDaConta {
  conta: ContaDoBanco;
  banco: string;
  titular?: string;
}

/** Uma conta ou um cartão do plano que pode receber a conta do banco, ou só o saldo dela. */
export interface OpcaoDeLigacao {
  para: Exclude<DestinoDaLigacao, { tipo: "ignorar" }>;
  nome: string;
  /** a instituição da conta ou a marca do cartão, quando ele cadastrou */
  banco?: string;
}

export interface PropostaDeLigacao {
  origem: OrigemDaConta;
  /** a ligação confirmada; sem ela, a proposta; ausente quando o app não sabe escolher */
  para?: DestinoDaLigacao;
  confirmada: boolean;
}

const TIPO = { conta: "Conta corrente", cartao: "Cartão", investimento: "Investimentos" } as const;

/**
 * O `desde` da ligação é um INSTANTE ISO, e a validação do plano o exige assim.
 * A ligação automática nasceu recebendo só a data de hoje ("2026-12-18"): o plano
 * ficava inválido e cada compra do banco era recusada com esse erro, então a
 * fatura aberta nunca recebia as transações. Data pura vira o meio-dia UTC dela;
 * o que já foi gravado assim se cura na próxima leitura, sem perder o dia.
 */
const instanteDe = (v: string): string =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v) ? v
    : /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00.000Z`
      : new Date().toISOString();

/** "Conta corrente, final 1111, Ana": o que a conexão diz desta conta, para a tela. */
export function descricaoDaOrigem(o: OrigemDaConta): string {
  // cartão do MeuPluggy: o banco sozinho não separa dois cartões dele; o nome do produto separa, se não só repete o banco
  const nome = o.conta.tipo === "cartao" && o.conta.nome && !o.conta.nome.toLowerCase().startsWith((o.banco || "\u0000").toLowerCase()) ? o.conta.nome : null;
  const rotulo = !nome ? TIPO[o.conta.tipo] : /^cart[aã]o\b/i.test(nome) ? nome : `${TIPO[o.conta.tipo]} ${nome}`;
  return [rotulo, o.conta.final && `final ${o.conta.final}`, o.titular].filter(Boolean).join(", ");
}

/** "Banco Ficticio A, final 1111": de qual conta do banco vem cada parte de uma soma. */
export function bancoDaOrigem(o: OrigemDaConta): string {
  return `${o.banco || "Banco"}${o.conta.final ? `, final ${o.conta.final}` : ""}`;
}

export function origensDoBruto(bruto: BrutoDoBanco): OrigemDaConta[] {
  const itens = new Map(bruto.itens.map(i => [i.item_id, i]));
  const titulares = new Map(bruto.titulares.map(t => [t.id, t.nome]));
  return bruto.contas.map(conta => {
    const item = itens.get(conta.item_id);
    return { conta, banco: item?.banco ?? "", titular: item && titulares.get(item.titular_id) };
  });
}

/**
 * O que a conta do banco pode ser no plano: cartão vira cartão; conta corrente vira conta
 * corrente da mesma moeda; investimento vira conta de investimento.
 *
 * A Conta Principal implícita só entra quando é ela que acompanha o caixa: com Conta Ana e
 * Conta Beto cadastradas o caixa está repartido entre elas (`saldoPorConta`), e ligar o
 * banco à Principal seria comparar com um total que nenhum extrato tem.
 *
 * SÓ O SALDO (M8; DEC-O-0023): a conta corrente também pode dar só o saldo a uma conta de
 * investimento, como o dinheiro parado da corretora, que soma no patrimônio dela.
 */
export function opcoesDeLigacao(estado: EstadoOutliers, conta: ContaDoBanco): OpcaoDeLigacao[] {
  if (conta.tipo === "cartao") {
    return estado.cartoes.map(c => ({ para: { tipo: "cartao", id: c.nome }, nome: c.nome, banco: c.marca }));
  }
  const tipo = conta.tipo === "conta" ? "corrente" : "investimento";
  const repartido = contasCorrentes(estado).length > 0;
  const mesmaMoeda = contasDoEstado(estado).filter(c => c.moeda === conta.moeda);
  return [
    ...mesmaMoeda.filter(c => c.tipo === tipo && !(repartido && c.id === ID_CONTA_PRINCIPAL))
      .map((c): OpcaoDeLigacao => ({ para: { tipo: "conta", id: c.id }, nome: c.nome, banco: c.instituicao })),
    ...mesmaMoeda.filter(c => conta.tipo === "conta" && c.tipo === "investimento")
      .map((c): OpcaoDeLigacao => ({ para: { tipo: "saldo", id: c.id }, nome: c.nome, banco: c.instituicao })),
  ];
}

// OS APELIDOS (M6; DEC-O-0021): o dono chama o banco de um jeito no plano e a conexão, de outro.
// Os dois lados passam por aqui, e "MLivre" no plano casa com "Mercado Pago" no banco.
const APELIDOS: [RegExp, string][] = [
  [/\b(mercado livre|mlivre)\b/g, "mercado pago"],
  [/\bbradescard\b/g, "bradesco"],
  [/\bnu pagamentos\b/g, "nubank"],
  [/\bultraviolet\b/g, "ultravioleta"],
];

/** "Itaú Unibanco" contém "itau": sem acento, sem caixa, palavra inteira, e o apelido vira o nome do banco. */
function normalizar(t: string): string {
  return APELIDOS.reduce((s, [apelido, banco]) => s.replace(apelido, banco), semAcento(t));
}
function semAcento(t: string): string {
  return ` ${t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}
function contem(texto: string, termo: string): boolean {
  const t = normalizar(termo);
  return t.trim() !== "" && normalizar(texto).includes(t);
}

const SO_TIPO = new Set(["banco", "conta", "corrente", "cartao", "credito", "debito", "de", "da", "do", "e"]);

/**
 * A instituição ou a marca casa com o banco e o nome da conta. Sem elas, o nome do plano; e com
 * o titular nele ("Banco Ficticio B Ana") o resto tem de estar no nome do banco: contra o nome da
 * conta, "Investimentos Ana" casaria com os investimentos de qualquer banco da Ana. O resto só de
 * tipo ("Cartão Ana") não diz banco nenhum.
 */
function casaComOBanco(op: OpcaoDeLigacao, o: OrigemDaConta, titulares: string[]): boolean {
  const doBanco = `${o.banco} ${o.conta.nome}`;
  if (op.banco) return contem(doBanco, op.banco);
  const inteiro = normalizar(op.nome);
  const resto = titulares.reduce((t, n) => t.split(normalizar(n)).join(" "), inteiro);
  if (resto === inteiro) return contem(doBanco, op.nome);
  return resto.trim().split(" ").some(p => !SO_TIPO.has(p)) && contem(o.banco, resto);
}

// por tipo e id, nunca pela ordem das chaves: o jsonb da nuvem devolve {"id", "tipo"}
const chave = (p: { tipo: string; id: string }) => `${p.tipo}:${p.id}`;

/** Onde o saldo desta ligação soma: a conta ou o cartão; só o saldo, a conta de investimento; ignorada, em nenhum. */
export function destinoDoSaldo(para: DestinoDaLigacao): InstrumentoExtrato | undefined {
  if (para.tipo === "ignorar") return undefined;
  return para.tipo === "saldo" ? { tipo: "conta", id: para.id } : para;
}

/** Só a conta e o cartão levam as transações ao motor; "só o saldo" e "não acompanhar", não (M8). */
export const entraNoMotor = (para: DestinoDaLigacao): para is InstrumentoExtrato => para.tipo === "conta" || para.tipo === "cartao";

const mesmoDestino = (a: DestinoDaLigacao, b: DestinoDaLigacao) =>
  a.tipo === b.tipo && (a.tipo === "ignorar" || a.id === (b as { id: string }).id);

/** A ligação que ainda aponta para algo do plano; a de cartão ou conta apagada não vale. */
export function ligacaoValida(estado: EstadoOutliers, contaDoBanco: string): LigacaoDoBanco | undefined {
  const l = estado.doBanco?.ligacoes.find(x => x.contaDoBanco === contaDoBanco);
  if (!l || l.para.tipo === "ignorar") return l;
  const { tipo, id } = l.para;
  const existe = tipo === "cartao" ? estado.cartoes.some(c => c.nome === id) : contasDoEstado(estado).some(c => c.id === id);
  return existe ? l : undefined;
}

/**
 * O SELO "MANUAL" (desenho §3; DEC-O-0015): a conta ou o cartão do plano que nenhuma conta do
 * banco alimenta, por uma ligação válida, segue à mão. Sem banco conectado nenhum, nada é manual:
 * o selo só distingue quando há o que distinguir.
 */
export function instrumentoManual(estado: EstadoOutliers, bruto: BrutoDoBanco): (para: InstrumentoExtrato) => boolean {
  if (bruto.contas.length === 0) return () => false;
  const alimentados = new Set(bruto.contas.flatMap(c => {
    const l = ligacaoValida(estado, c.id);
    const para = l && destinoDoSaldo(l.para);
    return para ? [chave(para)] : [];
  }));
  return para => !alimentados.has(chave(para));
}

/**
 * A PROPOSTA casa pela instituição da conta ou pela marca do cartão, contra o nome do banco
 * e o da conta que a conexão entregou, e NUNCA escolhe entre dois iguais: dois cartões do
 * mesmo banco, ou duas contas do banco disputando o mesmo destino, ficam em branco para o
 * dono escolher. O que já está ligado não é proposto de novo: duas contas no mesmo destino
 * somam (DEC-O-0020), e somar é escolha do dono na folha, nunca palpite do app.
 *
 * E UM TITULAR NÃO GANHA A CONTA DO OUTRO: o destino que tem o nome de um titular ("Conta
 * Ana") só é proposto para as contas desse titular. O plano não guarda de quem é cada
 * conta; o nome é o único sinal, e na dúvida a linha fica em branco.
 *
 * O NOME DO PLANO (M6; DEC-O-0023): sem marca, "Banco Ficticio B Ana" é o banco mais o
 * titular, e sem o titular o nome casa com o banco. Entre destinos que casaram todos pela
 * instituição, o que leva o nome do titular desta conta desempata ("Conta Ana" contra a
 * "Conta Bia" de quem ainda não conectou); contra o nome do produto do cartão, não.
 */
export function proporLigacoes(estado: EstadoOutliers, bruto: BrutoDoBanco): PropostaDeLigacao[] {
  const origens = origensDoBruto(bruto);
  const nomes = bruto.titulares.map(t => t.nome);
  const ocupados = new Set<string>();
  for (const o of origens) {
    const l = ligacaoValida(estado, o.conta.id);
    const para = l && destinoDoSaldo(l.para);
    if (para) ocupados.add(chave(para));
  }

  const candidatos = new Map<string, OpcaoDeLigacao["para"][]>();
  const disputa = new Map<string, number>();
  for (const o of origens) {
    if (ligacaoValida(estado, o.conta.id)) continue;
    const donos = (op: OpcaoDeLigacao) => nomes.filter(n => contem(op.nome, n));
    // só o saldo é escolha do dono, nunca proposta: as transações daquela conta deixariam de entrar
    const casam = opcoesDeLigacao(estado, o.conta)
      .filter(op => op.para.tipo !== "saldo" && !ocupados.has(chave(op.para)) && casaComOBanco(op, o, nomes))
      .filter(op => donos(op).length === 0 || (o.titular !== undefined && donos(op).includes(o.titular)));
    const dele = casam.filter(op => o.titular !== undefined && donos(op).includes(o.titular));
    const achados = (dele.length && casam.every(op => op.banco) ? dele : casam).map(op => op.para);
    candidatos.set(o.conta.id, achados);
    if (achados.length === 1) disputa.set(chave(achados[0]), (disputa.get(chave(achados[0])) ?? 0) + 1);
  }

  return origens.map(origem => {
    const l = ligacaoValida(estado, origem.conta.id);
    if (l) return { origem, para: l.para, confirmada: true };
    const achados = candidatos.get(origem.conta.id)!;
    const unico = achados.length === 1 && disputa.get(chave(achados[0])) === 1;
    return { origem, ...(unico ? { para: achados[0] } : {}), confirmada: false };
  });
}

/**
 * Grava as escolhas do dono de uma vez. A ligação que não mudou de destino guarda o `desde`
 * de quando foi confirmada; a nova ou a trocada nasce `agora`. Nada mudou, o MESMO estado
 * volta, e a tela não gera revisão à toa na nuvem.
 */
export function ligar(
  estado: EstadoOutliers,
  escolhas: { contaDoBanco: string; para: DestinoDaLigacao }[],
  agora: string,
): EstadoOutliers {
  const porConta = new Map((estado.doBanco?.ligacoes ?? []).map(l => [l.contaDoBanco, l]));
  let mudou = false;
  for (const { contaDoBanco, para } of escolhas) {
    const antiga = porConta.get(contaDoBanco);
    if (antiga && mesmoDestino(antiga.para, para)) {
      const desde = instanteDe(antiga.desde);
      if (desde !== antiga.desde) { porConta.set(contaDoBanco, { ...antiga, desde }); mudou = true; }
      continue;
    }
    porConta.set(contaDoBanco, { contaDoBanco, para, desde: instanteDe(agora) });
    mudou = true;
  }
  return mudou ? { ...estado, doBanco: { ...estado.doBanco, ligacoes: [...porConta.values()] } } : estado;
}

/**
 * LIGAÇÃO AUTOMÁTICA (decisão do Meykson, 18/12): conta do banco sem ligação não espera
 * confirmação nem vira card na Home. Se a proposta reconhece um destino único do plano,
 * liga nele; senão cria a conta/cartão no plano com o nome do banco e liga. O motor de
 * cálculo não muda: só nasce o cadastro que faltava.
 */

/** cor da marca do banco, igual à aba Cartões antiga */
function corDaMarcaBanco(nome: string): string {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (n.includes("ultravioleta")) return "var(--bank-nubank-ultravioleta)";
  if (n.includes("nubank")) return "var(--bank-nubank)";
  if (n.includes("itau")) return "var(--bank-itau)";
  if (n.includes("santander")) return "var(--bank-santander)";
  if (n.includes("bradesco")) return "var(--bank-bradesco)";
  if (n.includes("neon")) return "var(--bank-neon)";
  if (n.includes("mercado")) return "var(--bank-mlivre)";
  if (n.includes("amazon")) return "var(--bank-amazon)";
  if (n.includes("porto")) return "var(--bank-porto)";
  if (n.includes("inter")) return "var(--bank-inter)";
  if (n.includes("btg")) return "var(--bank-btg)";
  return "var(--bank-conta)";
}

/** cor genérica/inválida gravada pela ligação automática antiga (não é escolha do dono) */
function corGenerica(cor: string | undefined): boolean {
  const c = (cor ?? "").trim().toLowerCase();
  return !c || c === "var(--primary)" || c === "hsl(var(--primary))" || c === "var(--bank-conta)";
}

export function ligarAutomaticamente(estado: EstadoOutliers, bruto: BrutoDoBanco, agora: string): EstadoOutliers {
  let atual = estado;
  // Cartão já gravado com a cor genérica antiga se cura aqui, SEM depender de fatura
  // nem de faltar fecha/vence (era o furo: com o ciclo já preenchido, a cura nunca
  // rodava e o Nubank seguia verde no bloco e preto no ciclo — `var(--primary)` nem
  // é cor válida sozinho). Cor escolhida pelo dono (hex/outro token) não se toca.
  if (atual.cartoes.some(c => corGenerica(c.cor))) {
    let mudou = false;
    const cartoes = atual.cartoes.map(c => {
      if (!corGenerica(c.cor)) return c;
      const daMarca = corDaMarcaBanco(c.marca ?? "");
      const cor = daMarca !== "var(--bank-conta)" ? daMarca : corDaMarcaBanco(c.nome);
      if (cor === "var(--bank-conta)" || cor === c.cor) return c;
      mudou = true;
      return { ...c, cor };
    });
    if (mudou) atual = { ...atual, cartoes };
  }
  // Ligações já confirmadas com `desde` só-data (a automática antiga) se curam aqui:
  // sem isso o plano segue inválido e o motor recusa cada transação do banco.
  const ligacoes = atual.doBanco?.ligacoes ?? [];
  if (ligacoes.some(l => instanteDe(l.desde) !== l.desde)) {
    atual = { ...atual, doBanco: { ...atual.doBanco, ligacoes: ligacoes.map(l => ({ ...l, desde: instanteDe(l.desde) })) } };
  }
  // Cartão ligado sem fechamento/vencimento recebe os dias da fatura mais recente
  // do banco: sem eles o mês-alvo erra e a fatura soma o ciclo errado.
  for (const f of [...bruto.faturas].sort((a,b)=>b.vencimento.localeCompare(a.vencimento))) {
    const para = ligacaoValida(atual, f.conta_id)?.para;
    if (para?.tipo !== "cartao") continue;
    const vence = Number(f.vencimento.slice(8,10));
    const fecha = f.fechamento ? Number(f.fechamento.slice(8,10)) : undefined;
    if (atual.cartoes.some(c => c.nome === para.id && (!c.vence || (fecha && !c.fecha)))) {
      atual = { ...atual, cartoes: atual.cartoes.map(c => c.nome === para.id && (!c.vence || (fecha && !c.fecha))
        ? { ...c, vence: c.vence ?? vence, ...(fecha && !c.fecha ? { fecha } : {}) } : c) };
    }
  }
  for (const p of proporLigacoes(atual, bruto)) {
    if (p.confirmada) continue;
    if (p.para && p.para.tipo !== "ignorar") {
      atual = ligar(atual, [{ contaDoBanco: p.origem.conta.id, para: p.para }], agora);
      continue;
    }
    const { conta, banco, titular } = p.origem;
    // MeuPluggy é o conector, não o banco: o nome do produto é quem separa
    const base = ((banco && !/^meupluggy$/i.test(banco.trim()) ? banco : conta.nome) || banco || "Banco").trim();
    if (conta.tipo === "cartao") {
      let nome = base;
      if (atual.cartoes.some(c => c.nome === nome)) nome = `${base}${conta.final ? ` ··${conta.final}` : titular ? ` ${titular}` : ""}`;
      if (atual.cartoes.some(c => c.nome === nome)) nome = `${nome} ${conta.id.slice(0, 4)}`;
      const fatura = bruto.faturas.filter(f => f.conta_id === conta.id).sort((a,b)=>b.vencimento.localeCompare(a.vencimento))[0];
      atual = { ...atual, cartoes: [...atual.cartoes, { nome, marca: base, cor: corDaMarcaBanco(base), ...(conta.limite ? { limite: conta.limite } : {}), ...(fatura ? { vence: Number(fatura.vencimento.slice(8,10)), ...(fatura.fechamento ? { fecha: Number(fatura.fechamento.slice(8,10)) } : {}) } : {}) }] };
      atual = ligar(atual, [{ contaDoBanco: conta.id, para: { tipo: "cartao", id: nome } }], agora);
    } else {
      const id = `banco-${conta.id}`;
      const nome = conta.tipo === "investimento" ? `${base} Investimentos` : base;
      const contas = atual.contas ?? [];
      if (!contas.some(c => c.id === id)) {
        atual = { ...atual, contas: [...contas, { id, nome, tipo: conta.tipo === "investimento" ? "investimento" : "corrente", moeda: conta.moeda === "USD" ? "USD" : "BRL", instituicao: base }] };
      }
      atual = ligar(atual, [{ contaDoBanco: conta.id, para: { tipo: "conta", id } }], agora);
    }
  }
  return atual;
}
