// A CONFIG DE CONEXÕES (Fase 4, desenho §3, Config; nó T34): por titular, os bancos que ele
// conectou pelo Meu Pluggy, cada um com a situação lida do bruto e a contagem regressiva da
// autorização; "N de 5"; Conectar banco (o widget, modo a da pluggy-conectar), Reconectar no banco
// vencido, a 15 dias de vencer ou que pediu para entrar de novo; o link de 24 h para a pessoa
// conectar no aparelho dela, e o que ainda vale lido de `links_conexao`; e o aviso da chave do app
// 15 dias antes. O mesmo lembrete, de bancos e chave, aparece no Início (DEC-O-0020).
//
// A TENTATIVA PELA METADE (M9; DEC-O-0023): banco é o que já trouxe conta, ou a entrada recusada,
// que pede o Reconectar. O item sem conta é a tentativa de conexão, que aparece como "conectando"
// por 1 hora, fora do "N de 5", e depois some; a que esperava o dono, a leitura do servidor apaga.
//
// SÓ NO BUILD DA NUVEM: a Config e o Início carregam este pedaço por `import()` atrás do MODE
// "nuvem", como o main.tsx faz com a raiz da nuvem. O build padrão não o ganha, nem o texto da Pluggy.

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { AlertTriangle, Hourglass, Loader2 } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { corDaMarca, SeloComDisco } from "@/components/outliers/logosBancos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { instrumentoManual } from "@/lib/doBanco";
import type { BrutoDoBanco, ItemDoBanco, TitularDoBanco } from "@/lib/doBanco/tipos";
import {
  avisoDoSegredo, linkDoTitular, quandoVenceOLink, separarTentativas, situacaoDoItem, TETO_DE_BANCOS,
  type LinkGerado, type ServicoDeConexoes, type Tom,
} from "@/lib/nuvem/conexoes";
import { cn } from "@/lib/utils";
import { useConectarBanco } from "./conexoes";
import { useContaDaNuvem } from "./sessao";
import { WidgetDaPluggy } from "./WidgetDaPluggy";

/** Logo oficial da Pluggy, a mesma da aba de Cartões do Settle v2 (pastilha branca). */
const LOGO_PLUGGY = "data:image/png;base64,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";

/** o CTA da Config: a pílula no gradiente da marca */
const CTA = "rounded-full bg-brand-gradient font-semibold text-primary-foreground shadow-glow-brand hover:bg-brand-gradient";
const BOTAO = "min-h-11 md:min-h-9";
const TOM: Record<Tom, string> = { normal: "text-muted-foreground", aviso: "font-medium text-warning-fg", erro: "font-medium text-destructive" };

type Conectar = ReturnType<typeof useConectarBanco>;

/**
 * O que a tela pede ao servidor além do bruto: em quantos dias vence a chave do app e os links que
 * o login gerou. Calado se cair: sem o número a tela só não avisa, e sem os links cada banco
 * oferece Reconectar e nenhum "link vale até".
 */
function useDoServidor(servico: ServicoDeConexoes | null) {
  const [segredo, setSegredo] = useState<number | null>(null);
  const [links, setLinks] = useState<LinkGerado[]>([]);
  const relerLinks = useCallback(() => { servico?.links().then(setLinks, () => {}); }, [servico]);
  useEffect(() => {
    servico?.segredoVenceEmDias().then(setSegredo, () => {});
    relerLinks();
  }, [servico, relerLinks]);
  return { segredo, links, relerLinks };
}

/** o link e o compartilhar; copiado, um recado diz, e a linha "vale até" sai de `links_conexao` */
function useMandarLink(c: Conectar, relerLinks: () => void) {
  return async (titular: string) => {
    const feito = await c.mandarLink(titular);
    if (!feito) return false;
    if (feito.como === "copiado") toast.success(`Link de ${titular} copiado. Vale por 24 horas, para um uso.`);
    relerLinks();
    return true;
  };
}

export default function ConexoesDaConfig() {
  const { estado, doBanco } = useOutliers();
  const c = useConectarBanco();
  const [outra, setOutra] = useState("");
  const [mostrarOutra, setMostrarOutra] = useState(false);
  const conta = useContaDaNuvem();
  const meuNome = (conta?.nome ?? "").trim().split(/\s+/)[0] || "Você";
  const servico = c.servico;
  const { segredo, links, relerLinks } = useDoServidor(servico);
  const mandarLink = useMandarLink(c, relerLinks);

  const bruto = doBanco?.bruto;
  if (!servico || !doBanco) return null;
  if (!bruto) {
    return <p className="txt-corpo text-muted-foreground">{doBanco.erro ?? "Lendo as conexões..."}</p>;
  }

  const aviso = avisoDoSegredo(segredo);
  const nomes = bruto.titulares.map(t => t.nome);
  // de quem é o pedido que falhou: o titular, o link dele ou um banco dele
  const deQuem = (chave?: string) => {
    const item = bruto.itens.find(i => i.item_id === chave);
    return item ? bruto.titulares.find(t => t.id === item.titular_id)?.nome : chave?.replace(/^link:/, "");
  };
  const erroDe = (nome: string) => (c.erro && deQuem(c.erro.chave) === nome ? c.erro : null);
  const mandar = async (titular: string) => {
    // o nome novo vira cartão quando o banco relê: o campo fica livre
    if (await mandarLink(titular) && titular === outra.trim()) setOutra("");
  };
  const agora = new Date();
  const manual = instrumentoManual(estado, bruto);
  const manuais = [
    ...(estado.contas ?? []).filter(x => manual({ tipo: "conta", id: x.id })).map(x => x.nome),
    ...estado.cartoes.filter(x => manual({ tipo: "cartao", id: x.nome })).map(x => x.nome),
  ];
  const nova = outra.trim();
  const erroDaNova = c.erro && !nomes.includes(deQuem(c.erro.chave) ?? "") ? c.erro : null;

  return (
    <>
      {/* O CARD DA ABA DE CARTÕES DO SETTLE V2: pastilha branca com a logo, "N de 5" grande
          e as barrinhas verdes das conexões usadas. */}
      <div className="flex items-center gap-3.5 rounded-2xl hairline px-4 py-3.5 animate-in fade-in slide-in-from-bottom-2 duration-500"
        style={{ background: "hsl(var(--secondary) / .35)" }}>
        <span className="grid h-12 w-[66px] shrink-0 place-items-center rounded-[15px] bg-white shadow-[inset_0_0_0_1px_rgba(0,0,0,.06)]">
          <img src={LOGO_PLUGGY} alt="Pluggy" className="h-auto w-[54px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2.5">
            <p className="text-sm font-semibold text-muted-foreground">Conexões Pluggy</p>
            <p className="font-display text-[21px] font-extrabold leading-none nums">
              {Math.min(bruto.itens.length, TETO_DE_BANCOS)} de {TETO_DE_BANCOS}
            </p>
          </div>
          <div className="mt-3 flex gap-[7px]" aria-hidden>
            {Array.from({ length: TETO_DE_BANCOS }, (_, i) => (
              <span key={i} className="h-[9px] flex-1 rounded-full transition-all duration-700"
                style={{ background: i < bruto.itens.length ? "#2ee6a8" : "hsl(var(--muted-foreground) / .25)" }} />
            ))}
          </div>
        </div>
      </div>
      <p className="mt-2.5 txt-corpo leading-relaxed text-muted-foreground">
        Conecte pelo Open Finance: você autoriza no banco e o Settle lê contas, cartões e
        lançamentos todo dia às 23h. A senha do banco nunca passa por aqui.
      </p>

      {aviso && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-xl px-3.5 py-2.5 txt-corpo leading-relaxed text-warning-fg hairline"
          style={{ background: "hsl(var(--warning) / .10)" }}>
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden />
          {aviso}
        </p>
      )}

      <div className="mt-3 space-y-3">
        {bruto.titulares.map(t => (
          <CartaoDoTitular key={t.id} titular={t} bruto={bruto} c={c} link={linkDoTitular(links, t.id, agora)} erro={erroDe(t.nome)}
            aoMandar={() => void mandar(t.nome)} />
        ))}

        {bruto.titulares.length === 0 && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
            {erroDaNova && <Recado erro={erroDaNova} />}
            <Button size="sm" disabled={!!c.ocupado} onClick={() => void c.conectar(meuNome)}
              className={cn("mt-1 w-full rounded-full font-semibold text-white hover:opacity-95", BOTAO)}
              style={{ background: "#EF294B" }}>
              {c.ocupado === meuNome && <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden />}
              Conectar meu banco
            </Button>
          </div>
        )}
        {bruto.titulares.length < 2 && (
          mostrarOutra ? (
            <div className="rounded-xl px-3.5 py-3 hairline animate-in fade-in slide-in-from-bottom-2 duration-300">
              <Label htmlFor="conexoes-outra" className="txt-corpo font-medium">Nome de outra pessoa da casa</Label>
              <Input id="conexoes-outra" value={outra} onChange={e => setOutra(e.target.value)} autoComplete="given-name"
                placeholder="Como o app vai chamar" className="mt-1.5 h-11 txt-corpo md:h-9" />
              {erroDaNova && bruto.titulares.length > 0 && <Recado erro={erroDaNova} />}
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" className={cn("rounded-full", BOTAO)} disabled={!nova || !!c.ocupado}
                  aria-label={nova ? `Mandar link para ${nova}` : undefined} onClick={() => void mandar(nova)}>
                  Mandar link para ela conectar
                </Button>
                <Button size="sm" variant="ghost" className={cn("rounded-full", BOTAO)} onClick={() => setMostrarOutra(false)}>Cancelar</Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setMostrarOutra(true)}
              className="min-h-11 text-left txt-corpo font-medium text-muted-foreground underline-offset-4 hover:underline md:min-h-0">
              Mandar link para outra pessoa da casa conectar
            </button>
          )
        )}
      </div>

      {manuais.length > 0 && (
        <p className="mt-3 txt-corpo leading-relaxed text-muted-foreground">
          Sem banco conectado, seguem manuais: <span className="text-foreground">{manuais.join(", ")}</span>.
        </p>
      )}

      {c.widget && c.eventos && <WidgetDaPluggy conexao={c.widget.conexao} atualizar={c.widget.atualizar} {...c.eventos} />}
    </>
  );
}

function Recado({ erro }: { erro: { texto: string; repetir?: () => void } }) {
  return (
    <p role="alert" className="mt-2 txt-corpo text-destructive">
      {erro.texto}
      {erro.repetir && (
        <> <button type="button" onClick={erro.repetir} className="min-h-11 font-medium underline underline-offset-4 md:min-h-0">Tentar de novo</button></>
      )}
    </p>
  );
}

function CartaoDoTitular({ titular, bruto, c, link, erro, aoMandar }: {
  titular: TitularDoBanco; bruto: BrutoDoBanco; c: Conectar; link: ReturnType<typeof linkDoTitular>;
  erro: { texto: string; repetir?: () => void } | null; aoMandar: () => void;
}) {
  const { bancos, conectando } = separarTentativas(bruto.itens.filter(i => i.titular_id === titular.id), bruto, new Date());
  const cheio = bancos.length >= TETO_DE_BANCOS;
  return (
    <div role="group" aria-label={`Bancos de ${titular.nome}`} className="overflow-hidden rounded-2xl hairline animate-in fade-in slide-in-from-bottom-2 duration-500">
      <div className="flex items-baseline justify-between gap-3 px-3.5 py-2.5" style={{ background: "hsl(var(--secondary) / .4)" }}>
        <span className="min-w-0 truncate font-display text-[15px] font-semibold tracking-tight">{titular.nome}</span>
        <span className="shrink-0 txt-corpo text-muted-foreground nums">{bancos.length} de {TETO_DE_BANCOS} bancos</span>
      </div>
      {bancos.length + conectando.length > 0 ? (
        <ul>
          {bancos.map(i => <LinhaDoBanco key={i.item_id} item={i} titular={titular.nome} usouLink={link.usouLink} c={c} aoMandar={aoMandar} />)}
          {conectando.map(i => <LinhaConectando key={i.item_id} item={i} />)}
        </ul>
      ) : (
        <p className="border-t border-border/70 px-3.5 py-2.5 txt-corpo text-muted-foreground">Nenhum banco conectado ainda.</p>
      )}
      <div className="border-t border-border/70 px-3.5 py-2.5">
        {link.valeAte && <p className="mb-2 txt-corpo text-muted-foreground">Link vale até {quandoVenceOLink(link.valeAte)}, ainda não usado.</p>}
        {erro && <div className="mb-2"><Recado erro={erro} /></div>}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" className={cn("rounded-full", BOTAO)} disabled={cheio || !!c.ocupado}
            aria-label={`Conectar banco de ${titular.nome}`} onClick={() => void c.conectar(titular.nome)}>
            {c.ocupado === titular.nome && <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden />}
            Conectar banco
          </Button>
          <Button size="sm" variant="secondary" className={cn("rounded-full", BOTAO)} disabled={!!c.ocupado}
            aria-label={`Mandar link para ${titular.nome}`} onClick={aoMandar}>
            {c.ocupado === `link:${titular.nome}` && <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden />}
            Mandar link
          </Button>
        </div>
        {cheio && (
          <p className="mt-2 txt-corpo text-muted-foreground">
            O Meu Pluggy conecta até {TETO_DE_BANCOS} bancos por pessoa. Para outro, desconecte um no Meu Pluggy.
          </p>
        )}
      </div>
    </div>
  );
}

function LinhaDoBanco({ item, titular, usouLink, c, aoMandar }: {
  item: ItemDoBanco; titular: string; usouLink: boolean; c: Conectar; aoMandar: () => void;
}) {
  const s = situacaoDoItem(item, new Date());
  const nome = item.banco || "Banco";
  return (
    <li aria-label={nome} className="flex items-start gap-3 border-t border-border/70 px-3.5 py-3 transition-colors hover:bg-secondary/30">
      <SeloComDisco nome={nome} tamanho={32} cor={corDaMarca(item.banco)} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-[14px] font-medium leading-snug">{nome}</p>
        <p className={cn("txt-corpo leading-snug", TOM[s.leitura.tom])}>{s.leitura.texto}</p>
        {s.validade && <p className={cn("txt-corpo leading-snug", TOM[s.validade.tom])}>{s.validade.texto}</p>}
        {s.reconectar && (
          // a ação embaixo do texto, e não ao lado: no celular, ao lado, ela espremia a situação
          <div className="mt-1.5"><Renovar item={item} titular={titular} usouLink={usouLink} c={c} aoMandar={aoMandar} /></div>
        )}
      </div>
    </li>
  );
}

/**
 * A tentativa ainda sem conta: nada a fazer, só esperar; a ampulheta não gira, porque pode ser o
 * dono que parou. "Sai sozinha" só vale para a que espera o dono, a única que o servidor apaga;
 * as outras dizem o que a leitura diz delas.
 */
function LinhaConectando({ item }: { item: ItemDoBanco }) {
  const { texto, tom } = item.situacao === "WAITING_USER_INPUT"
    ? { texto: "esperando o Meu Pluggy; se não terminar em 1 hora, sai sozinha", tom: "normal" as const }
    : situacaoDoItem(item, new Date()).leitura;
  return (
    <li aria-label="Conectando um banco" className="flex items-start gap-3 border-t border-border/70 px-3.5 py-3 transition-colors hover:bg-secondary/30">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground">
        <Hourglass size={16} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium leading-snug">Conectando um banco</p>
        <p className={cn("txt-corpo leading-snug", TOM[tom])}>{texto}</p>
      </div>
    </li>
  );
}

/**
 * Renovar um banco: quem conecta neste aparelho reconecta pelo widget; quem conectou pelo link,
 * no Meu Pluggy do aparelho dela (DEC-O-0018), recebe outro link, porque o widget aqui pediria a
 * entrada no Meu Pluggy de outra pessoa.
 */
function Renovar({ item, titular, usouLink, c, aoMandar }: {
  item: ItemDoBanco; titular: string; usouLink: boolean; c: Conectar; aoMandar: () => void;
}) {
  const nome = item.banco || "Banco";
  const espera = usouLink ? `link:${titular}` : item.item_id;
  return (
    <Button size="sm" variant="secondary" className={cn("shrink-0 rounded-full", BOTAO)} disabled={!!c.ocupado}
      aria-label={usouLink ? `Mandar link para ${titular}` : `Reconectar ${nome}`}
      onClick={usouLink ? aoMandar : () => void c.conectar(titular, item.item_id)}>
      {c.ocupado === espera && <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden />}
      {usouLink ? "Mandar link" : "Reconectar"}
    </Button>
  );
}

/**
 * O LEMBRETE NO INÍCIO (DEC-O-0020): os bancos vencidos, a 15 dias de vencer ou que pediram para
 * entrar de novo, e a chave do app a 15 dias, cada um com a ação dele ali mesmo. Nada a renovar,
 * nada aparece: o Início não ganha um bloco vazio. A pele do aviso de mês aberto do PC, numa
 * superfície só com uma linha por assunto: quatro cartões âmbar empilhados gritavam no celular.
 */
export function AvisoDeRenovacao({ className }: { className?: string }) {
  const { doBanco } = useOutliers();
  const c = useConectarBanco();
  const { segredo, links, relerLinks } = useDoServidor(c.servico);
  const mandarLink = useMandarLink(c, relerLinks);
  const bruto = doBanco?.bruto;
  if (!c.servico || !bruto) return null;

  const agora = new Date();
  const chave = avisoDoSegredo(segredo);
  // a tentativa sem conta não é banco: não tem o que renovar
  const vencendo = separarTentativas(bruto.itens, bruto, agora).bancos
    .map(item => ({ item, s: situacaoDoItem(item, agora) })).filter(x => x.s.reconectar);
  if (!chave && vencendo.length === 0) return null;
  const nomeDe = (id: string) => bruto.titulares.find(t => t.id === id)?.nome ?? "";

  return (
    <section aria-label="Renovar as conexões" className={className}>
      <div className="divide-y divide-border/70 overflow-hidden rounded-xl hairline" style={{ background: "hsl(var(--warning) / .10)" }}>
        {chave && <Aviso>{chave}</Aviso>}
        {vencendo.map(({ item, s }) => {
          const titular = nomeDe(item.titular_id);
          // o motivo: o prazo, quando é ele; senão o banco que pediu para entrar de novo
          const motivo = s.validade && s.validade.tom !== "normal" ? s.validade.texto : s.leitura.texto;
          return (
            <Aviso key={item.item_id} acao={
              <Renovar item={item} titular={titular} usouLink={linkDoTitular(links, item.titular_id, agora).usouLink}
                c={c} aoMandar={() => void mandarLink(titular)} />
            }>
              {item.banco || "Banco"}, de {titular}: {motivo}
            </Aviso>
          );
        })}
      </div>
      {c.erro && <Recado erro={c.erro} />}
      {c.widget && c.eventos && <WidgetDaPluggy conexao={c.widget.conexao} atualizar={c.widget.atualizar} {...c.eventos} />}
    </section>
  );
}

/** uma linha do lembrete: a ação fica ao lado do texto no PC e embaixo dele, alinhada, no celular */
function Aviso({ children, acao }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="flex gap-2.5 px-3.5 py-2.5 md:items-center">
      <AlertTriangle size={15} className="mt-[3px] shrink-0 md:mt-0" style={{ color: "hsl(var(--warning))" }} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="min-w-0 grow basis-56 txt-corpo leading-snug">{children}</p>
        {acao}
      </div>
    </div>
  );
}
