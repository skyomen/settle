import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "@/components/ui/sonner";
import { useOutliers } from "@/contexts/OutliersContext";
import type { ServicoDeConexoes } from "@/lib/nuvem/conexoes";
import { ItemRecusado, type Conexao } from "@/lib/nuvem/link";

/**
 * O DONO CONECTA OS BANCOS PELO APP (Fase 4, desenho §1.3 modo a, §3; nós T34 e T35): o serviço
 * da `pluggy-conectar` com o JWT do login, que o `AppDaNuvem` põe aqui, e o caminho do widget
 * que a Config e a tela inicial dividem. Num `.ts`, sem JSX: quem desenha o widget é a tela.
 */
export const ContextoDasConexoes = createContext<ServicoDeConexoes | null>(null);

/**
 * O BANCO A CAMINHO MORA NA ABA (`sessionStorage`), como o da página do link: no celular o OAuth
 * do Meu Pluggy leva a aba embora e a devolve em `?pluggy=retorno` (o `oauthRedirectUri` do
 * modo a na pluggy-conectar). `voltarPara` é a tela de onde o dono saiu.
 */
const CHAVE_DO_PENDENTE = "outliers-pluggy-pendente";
interface Pendente { titular: string; itemId?: string; voltarPara: string; registrado?: boolean }

function lerPendente(): Pendente | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(CHAVE_DO_PENDENTE) ?? "null");
    return typeof p?.titular === "string" ? p : null;
  } catch {
    return null;
  }
}
const guardarPendente = (p: Pendente) => sessionStorage.setItem(CHAVE_DO_PENDENTE, JSON.stringify(p));
const esquecerPendente = () => sessionStorage.removeItem(CHAVE_DO_PENDENTE);

const CONECTOU = "Banco conectado. Os dados dele chegam em alguns minutos.";
const NAO_GUARDOU = "Não deu para guardar a conexão com o banco agora.";

/** o widget aberto: o connect token, o titular e, ao reconectar, o banco que ele atualiza */
export interface WidgetAberto { conexao: Conexao; titular: string; atualizar?: string }

/**
 * O CAMINHO DO WIDGET NO MODO (a): pede o connect token, abre, registra o item que volta e relê o
 * banco. O item é registrado cedo, no primeiro evento que o traz (no celular o onSuccess pode
 * nunca vir), calado; o do onSuccess fala se cair. Recusa definitiva (403, de outro titular) sai
 * sem afirmar nada; 404 guarda o pendente para a volta tentar de novo. O webhook é a outra via.
 */
export function useConectarBanco() {
  const servico = useContext(ContextoDasConexoes);
  const { doBanco } = useOutliers();
  const [widget, setWidget] = useState<WidgetAberto | null>(null);
  // a chave do botão que espera a função: o titular, o item ou "link:<titular>"
  const [ocupado, setOcupado] = useState<string | null>(null);
  // `chave`: de quem é o recado, a mesma chave do `ocupado`, para a tela pô-lo junto do botão
  const [erro, setErro] = useState<{ texto: string; chave?: string; repetir?: () => void } | null>(null);

  const executar = useCallback(async <T>(chave: string, passo: () => Promise<T>): Promise<T | undefined> => {
    setOcupado(chave);
    setErro(null);
    try {
      return await passo();
    } catch (e) {
      setErro({ texto: (e as Error).message, chave });
      return undefined;
    } finally {
      setOcupado(null);
    }
  }, []);

  /** sem `item`, um banco novo no titular; com ele, reconecta aquele banco */
  const conectar = (titular: string, item?: string) => servico && executar(item ?? titular, async () => {
    const conexao = await servico.pedirConexao(item ? { itemId: item } : { titular });
    guardarPendente({ titular, voltarPara: window.location.pathname });
    setWidget({ conexao, titular, ...(item ? { atualizar: item } : {}) });
    return true;
  });

  const atualizar = doBanco?.atualizar;
  const reler = doBanco?.reler;
  const registrar = useCallback(function tentar(titular: string, itemId: string, calado: boolean) {
    if (!servico) return;
    const pendente = { voltarPara: lerPendente()?.voltarPara ?? window.location.pathname, titular, itemId };
    guardarPendente(pendente);
    servico.registrarItem(titular, itemId).then(() => {
      // o registro cedo só garante o item, e quem avisa e relê é o do onSuccess. Se o OAuth levar
      // a aba antes dele, a volta acha `registrado` e diz pronto na tela de onde o dono saiu.
      if (calado) return guardarPendente({ ...pendente, registrado: true });
      esquecerPendente();
      setErro(null);
      toast.success(CONECTOU);
      void atualizar?.();
    }, (e) => {
      // 403 apaga; 404 é o item ainda não visível antes de autorizar: o pendente fica guardado
      // para a volta do OAuth tentar de novo, senão a autorização se perde (2026-12-18)
      if (e instanceof ItemRecusado && e.definitivo) esquecerPendente();
      else if (!calado) setErro({ texto: NAO_GUARDOU, chave: titular, repetir: () => tentar(titular, itemId, false) });
    });
  }, [servico, atualizar]);

  const eventos = widget && {
    aoVerItem: (id: string) => registrar(widget.titular, id, true),
    aoConectar: (id: string) => registrar(widget.titular, id, false),
    aoFechar: () => setWidget(null),
    aoFalharAoAbrir: () => {
      setWidget(null);
      setErro({ texto: "Não deu para abrir o Meu Pluggy agora. Confira a internet e tente de novo.", chave: widget.titular });
    },
  };

  /** a RPC do link e o compartilhar do aparelho; devolve até quando ele vale, ou nada se falhou */
  const mandarLink = (titular: string) => servico && executar(`link:${titular}`, async () => {
    const { link, expiraEm } = await servico.gerarLink(titular);
    // a RPC cria o titular se faltar: relido o bruto, o cartão dele aparece na Config. Só reler: pedir
    // leitura à Pluggy armaria a trava de 5 min da pluggy-sincronizar para o próximo Reconectar
    void reler?.();
    const como = await compartilhar(link, titular);
    if (como === "pronto") oferecerDeNovo(link, titular);
    return { titular, expiraEm, como, link };
  });

  return { widget, eventos, ocupado, erro, conectar, mandarLink, servico };
}

/**
 * O compartilhar do aparelho (WhatsApp, no caso do dono); sem ele, ou se ele falhar, copia. Quem
 * fecha o compartilhar sem escolher não ganha uma cópia que não pediu. "pronto": nenhum dos dois
 * aceitou, o que acontece no Safari quando a RPC demora e o toque que pediu o link já venceu.
 */
async function compartilhar(link: string, titular: string): Promise<"compartilhado" | "copiado" | "cancelado" | "pronto"> {
  if (navigator.share) {
    try {
      await navigator.share({
        title: "Conectar os bancos ao Settle",
        text: `${titular}, este link conecta os seus bancos ao Settle pelo Meu Pluggy. Vale por 24 horas, para um uso.`,
        url: link,
      });
      return "compartilhado";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelado";
    }
  }
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    return "pronto";
  }
  return "copiado";
}

/**
 * O link já existe e vale: o botão do aviso é um toque novo, e o compartilhar chamado direto dele
 * não espera rede nenhuma. Gerar outro venceria este (a RPC vence os não usados do titular).
 */
function oferecerDeNovo(link: string, titular: string) {
  toast(`O link de ${titular} está pronto.`, {
    duration: Infinity,
    action: {
      label: "Compartilhar",
      onClick: () => void compartilhar(link, titular).then(como => {
        if (como === "copiado") toast.success("Link copiado.");
        else if (como === "pronto") toast.error("Este aparelho não deixou compartilhar nem copiar o link.");
      }),
    },
  });
}

/**
 * A VOLTA DO OAUTH (`?pluggy=retorno`): o app abre de novo na aba que o Meu Pluggy devolveu. O
 * banco que ficou a caminho é registrado, o endereço volta para a tela de onde o dono saiu e o
 * banco é relido. Mora num componente que está sempre montado no app da nuvem.
 */
export function useVoltaDoOAuth() {
  const servico = useContext(ContextoDasConexoes);
  const { doBanco } = useOutliers();
  const navegar = useNavigate();
  const feito = useRef(false);
  const atualizar = doBanco?.atualizar;

  useEffect(() => {
    if (feito.current || new URLSearchParams(window.location.search).get("pluggy") !== "retorno") return;
    feito.current = true;
    const pendente = lerPendente();
    navegar(pendente?.voltarPara ?? "/", { replace: true });
    if (!pendente?.itemId || !servico) return;
    const { titular, itemId } = pendente;
    const pronto = () => {
      esquecerPendente();
      toast.success(CONECTOU);
      void atualizar?.();
    };
    // a função já confirmou este banco antes de o OAuth levar a aba: é a prova, não precisa outra
    if (pendente.registrado) return pronto();
    // na volta o item pode levar segundos para ficar visível à função (404): tenta algumas
    // vezes antes de desistir, e o pendente só sai no sucesso ou numa recusa definitiva (403)
    const tentar = (vez = 0): Promise<void> => servico.registrarItem(titular, itemId).then(pronto, (e) => {
      if (e instanceof ItemRecusado && e.definitivo) return esquecerPendente();
      if (e instanceof ItemRecusado && vez < 5) {
        return new Promise<void>((resolve) => setTimeout(() => resolve(tentar(vez + 1)), 3000));
      }
      toast.error(NAO_GUARDOU, { action: { label: "Tentar de novo", onClick: () => void tentar() }, duration: Infinity });
    });
    void tentar();
  }, [servico, navegar, atualizar]);
}
