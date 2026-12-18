// A PÁGINA DO LINK (Fase 4, desenho §1.5 e §3, nó T33): quem recebeu o link do dono abre no
// celular, vindo do WhatsApp, sem login e sem plano, e conecta os bancos dela pelo Meu Pluggy.
//
// MESMO MUNDO DA ENTRADA (EntradaComGoogle): a marca no céu, a ação numa folha no alcance do
// polegar; no PC, a marca à esquerda e o painel à direita. Sem a cena da chegada: ela nasce do
// splash do PWA, e este link abre no navegador. O botão é o da casa, e não o do Google.
//
// ABRIR NÃO CONSOME: o WhatsApp visita o link antes da pessoa, e um link de uso único que se
// gastasse na visita chegaria morto. Só o toque no botão consome, e daí em diante a página segue
// pela sessão de 60 min guardada na aba (lib/nuvem/link.ts).

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";
import {
  esquecerSessaoDoLink, guardarSessaoDoLink, ItemRecusado, lerSessaoDoLink, SessaoVencida, VOLTA_DO_OAUTH,
  type Conexao, type MotivoDoLink, type ServicoDoLink, type SessaoDoLink,
} from "@/lib/nuvem/link";
import { useCeuQuandoEmpilhada } from "./ceu";
import { WidgetDaPluggy } from "./WidgetDaPluggy";
import "./entrada.css";

// "sessao": a função disse que ela acabou; "aba": a volta do OAuth chegou sem ela, e a página não
// sabe se acabou ou se o Meu Pluggy devolveu numa aba nova, com a de antes ainda aberta
type Parada = MotivoDoLink | "sessao" | "aba";

type Etapa =
  | { tipo: "lendo" }
  | { tipo: "parado"; motivo: Parada }
  | { tipo: "pronta" }
  | { tipo: "widget"; conexao: Conexao }
  | { tipo: "erro"; repetir: () => void; recado?: string };

const PARADO: Record<Parada, { titulo: string; texto: string }> = {
  // pode ser ela mesma, tocando de novo no link do WhatsApp para o segundo banco
  usado: {
    titulo: "Este link já foi usado.",
    texto: "Se foi você, neste aparelho, volte para a aba onde começou: por uma hora, ela conecta outros bancos. Se não, peça um link novo a quem mandou.",
  },
  aba: {
    titulo: "A conexão não está nesta aba.",
    texto: "Se o Meu Pluggy abriu esta aba, a conexão segue na anterior: volte para ela. Se aquela foi fechada, ou já passou uma hora, peça um link novo a quem mandou.",
  },
  vencido: { titulo: "Este link venceu.", texto: "O link vale por 24 horas. Peça um link novo a quem mandou." },
  invalido: { titulo: "Este link não abre.", texto: "Confira se ele chegou inteiro na mensagem, ou peça um link novo a quem mandou." },
  sessao: {
    titulo: "A conexão por este link terminou.",
    texto: "Ela fica aberta por uma hora depois do primeiro toque. Para conectar mais um banco, peça um link novo a quem mandou.",
  },
};

export function PaginaDoLink({ servico, link }: { servico: ServicoDoLink; link: string }) {
  useCeuQuandoEmpilhada();
  const volta = link === VOLTA_DO_OAUTH;
  // na volta do OAuth a aba traz a sessão; sem ela (outra aba, sessão vencida) não há o que retomar
  const [sessao, setSessao] = useState<SessaoDoLink | null>(() => (volta ? lerSessaoDoLink() : null));
  const [titular, setTitular] = useState(sessao?.titular ?? "");
  // "pronto" só com prova: um item que a função registrou por esta aba (a volta pode ser recarga ou OAuth cancelado)
  const [conectou, setConectou] = useState(!!sessao?.conectou);
  const [ocupado, setOcupado] = useState<"abrindo" | "registrando" | null>(null);
  const [etapa, setEtapa] = useState<Etapa>(() =>
    !volta ? { tipo: "lendo" } : sessao ? { tipo: "pronta" } : { tipo: "parado", motivo: "aba" });

  /** cada pedido à função: sessão vencida para a página; queda vira recado com tentar de novo */
  const executar = useCallback(function rodar(tipo: "abrindo" | "registrando" | null, passo: () => Promise<void>) {
    setOcupado(tipo);
    passo().catch((e) => {
      if (e instanceof SessaoVencida) {
        esquecerSessaoDoLink();
        setEtapa({ tipo: "parado", motivo: "sessao" });
      } else setEtapa({ tipo: "erro", repetir: () => rodar(tipo, passo) });
    }).finally(() => setOcupado(null));
  }, []);

  const lerLink = useCallback(() => executar(null, async () => {
    setEtapa({ tipo: "lendo" });
    const leitura = await servico.ler(link);
    if ("motivo" in leitura) return setEtapa({ tipo: "parado", motivo: leitura.motivo });
    setTitular(leitura.titular);
    setEtapa({ tipo: "pronta" });
  }), [executar, servico, link]);

  useEffect(() => {
    if (!volta) lerLink();
  }, [volta, lerLink]);

  const conectar = () => executar("abrindo", async () => {
    if (sessao) return setEtapa({ tipo: "widget", conexao: await servico.pedirConexao(sessao.sessao) });
    const aberto = await servico.abrir(link);
    if ("motivo" in aberto) return setEtapa({ tipo: "parado", motivo: aberto.motivo });
    const nova = { titular: aberto.titular, sessao: aberto.sessao, sessaoAte: aberto.sessaoAte };
    guardarSessaoDoLink(nova);
    // o token já foi gasto: a barra de endereço passa a dizer o caminho por onde esta aba volta
    window.history.replaceState(null, "", `?conectar=${VOLTA_DO_OAUTH}`);
    setSessao(nova);
    setEtapa({ tipo: "widget", conexao: { connectToken: aberto.connectToken, conectorId: aberto.conectorId } });
  });

  // o item vai para a aba antes de cada pedido: se o OAuth do celular levar a aba embora no meio,
  // a volta (?conectar=retorno) registra o que ficou a caminho
  const anotar = useCallback((p: Pick<SessaoDoLink, "pendente" | "conectou">) =>
    sessao && guardarSessaoDoLink({ ...(lerSessaoDoLink() ?? sessao), ...p }), [sessao]);
  const registrou = useCallback(() => {
    anotar({ pendente: undefined, conectou: true });
    setConectou(true);
  }, [anotar]);

  // o widget segue mostrando a confirmação dele até a pessoa fechar; o registro corre por baixo
  // e, se cair, a página pede para tentar de novo, porque perder o item na criação é perdê-lo de
  // vez (o webhook item/created é a outra via, desenho §1.5, passo 5)
  const registrar = useCallback((itemId: string) => executar("registrando", async () => {
    anotar({ pendente: itemId });
    try {
      await servico.registrarItem(sessao!.sessao, itemId);
      registrou();
    } catch (e) {
      if (!(e instanceof ItemRecusado)) throw e;
      // 403 sai da aba sem afirmar nada; 404 é o item ainda não visível antes de autorizar e o
      // pendente fica, para a volta do OAuth registrar (o webhook segue como a outra via)
      if (e.definitivo) anotar({ pendente: undefined });
    }
    // com o widget aberto, ele segue; no tentar de novo, a página volta para o "pronto"
    setEtapa((e) => (e.tipo === "widget" ? e : { tipo: "pronta" }));
  }), [executar, anotar, registrou, servico, sessao]);

  // o primeiro evento com o item registra cedo, porque no celular o onSuccess pode nunca vir; é
  // calado: cair no meio da conexão não fecha o widget, e o onSuccess (ou a volta) tenta de novo
  const registrarCedo = (itemId: string) => {
    anotar({ pendente: itemId });
    servico.registrarItem(sessao!.sessao, itemId).then(registrou, () => {});
  };

  const pendente = volta ? sessao?.pendente : undefined;
  useEffect(() => {
    if (pendente) registrar(pendente);
  }, [pendente, registrar]);

  let titulo: string;
  let texto: string | null = null;
  let rodape: string | null = null;
  let botao: { rotulo: string; acao: () => void } | null = null;
  if (etapa.tipo === "lendo") titulo = "Abrindo o link…";
  else if (etapa.tipo === "parado") ({ titulo, texto } = PARADO[etapa.motivo]);
  else if (etapa.tipo === "erro") {
    // o título já diz o que falhou: o recado vermelho da entrada aqui repetiria o "não deu"
    titulo = etapa.recado ?? "Não deu para falar com o Settle agora.";
    texto = "Confira a internet e tente de novo.";
    botao = { rotulo: "Tentar de novo", acao: etapa.repetir };
  } else if (conectou) {
    titulo = `Pronto, ${titular}.`;
    texto = "Quando o Meu Pluggy confirma, o banco aparece no Settle sozinho. Tem conta em outro banco? Conecte agora.";
    rodape = "Pode fechar esta página quando terminar.";
    botao = { rotulo: "Conectar outro banco", acao: conectar };
  } else {
    titulo = `Oi, ${titular}.`;
    texto = "Este link conecta as suas contas ao Settle pelo Meu Pluggy: você entra com a sua conta de lá e escolhe o banco.";
    rodape = "O Settle não vê as suas senhas.";
    botao = { rotulo: `Conectar as contas de ${titular}`, acao: conectar };
  }

  return (
    <div className="entrada-raiz flex min-h-dvh flex-col selection:bg-primary/25 lg:flex-row">
      <div className="entrada-ceu flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-8 pt-[max(3rem,calc(env(safe-area-inset-top)+2rem))] md:gap-7 lg:p-16">
        <img src="/icone-settle.svg"
          sizes="(min-width: 768px) 136px, 104px" alt=""
          className="entrada-icone h-[104px] w-[104px] rounded-[26px] md:h-[136px] md:w-[136px] md:rounded-[34px]" />
        <span className="entrada-nome"><LogoOutliers alturaClasse="h-6 md:h-8" /></span>
      </div>

      {/* a folha da entrada, sem a cena: a mesma pele, os mesmos cantos e o mesmo painel no PC */}
      <main aria-busy={etapa.tipo === "lendo" || undefined}
        className="entrada-folha rounded-t-[28px] border-t border-border bg-popover px-6 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))] pt-8 md:flex md:min-h-[42dvh] md:flex-col md:justify-center md:px-[max(1.5rem,calc(50%-220px))] lg:w-[520px] lg:shrink-0 lg:rounded-none lg:rounded-l-[32px] lg:border-t-0 lg:px-14 lg:shadow-[-16px_0_48px_-24px_rgb(0_0_0/.22)] lg:py-16 max-lg:bg-[linear-gradient(180deg,hsl(var(--primary)/.05),transparent_180px)] max-lg:shadow-[0_-12px_40px_-16px_rgb(0_0_0/.22)]">
        <h1 className="font-display text-[32px] font-bold leading-[1.06] tracking-[-0.03em] [text-wrap:balance] md:text-[40px]">
          {titulo}
        </h1>
        {texto ? (
          <p role={etapa.tipo === "erro" ? "alert" : undefined}
            className="mt-3 txt-corpo leading-relaxed text-muted-foreground [text-wrap:pretty]">{texto}</p>
        ) : null}

        {etapa.tipo === "lendo" ? (
          <Loader2 className="mt-8 h-6 w-6 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
        ) : botao ? (
          <div className="mt-8 grid gap-3">
            <button type="button" onClick={botao.acao} disabled={!!ocupado} aria-busy={ocupado ? true : undefined}
              className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-glow-brand transition-transform duration-150 [transition-timing-function:var(--ease-saida)] active:scale-[0.97] disabled:cursor-default disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover">
              {/* o rótulo troca desfocando, como o da entrada, e o nome do botão segue o de repouso */}
              <span key={ocupado ?? "repouso"} data-trocou={ocupado ? "" : undefined} className="entrada-rotulo inline-flex items-center gap-3">
                {ocupado ? <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                {ocupado === "abrindo" ? "Abrindo o Meu Pluggy…" : ocupado === "registrando" ? "Guardando a conexão…" : botao.rotulo}
              </span>
            </button>
            {rodape ? <p className="text-center txt-secundario text-muted-foreground md:txt-corpo">{rodape}</p> : null}
          </div>
        ) : null}
      </main>

      {etapa.tipo === "widget" ? (
        <WidgetDaPluggy conexao={etapa.conexao} aoVerItem={registrarCedo} aoConectar={registrar}
          // fechar não apaga o recado de um registro que caiu enquanto o widget estava aberto
          aoFechar={() => setEtapa((e) => (e.tipo === "widget" ? { tipo: "pronta" } : e))}
          aoFalharAoAbrir={() => setEtapa({ tipo: "erro", repetir: conectar, recado: "Não deu para abrir o Meu Pluggy agora." })}
        />
      ) : null}
    </div>
  );
}
