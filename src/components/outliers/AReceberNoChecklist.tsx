// A RECEBER DA FAMÍLIA dentro do checklist do mês: o quanto falta receber do acerto
// precisa aparecer aqui. O mês inteiro mostrava o dinheiro saindo para os familiares e
// nada voltando, porque a entrada de familiar é excluída de propósito de `itensExecutaveis` (anti dupla
// contagem com o Pix que o dono registra de verdade).
//
// Esta seção NÃO é checklist. Nada aqui é tickável, nada entra na contagem "N de M itens
// feitos" e nada soma no "faltam R$ X em saídas": recebimento não é saída. Ela responde
// uma pergunta só, a que faltava na tela: quanto o combinado devolve neste mês e quanto
// já chegou.
//
// Tom da casa, regra permanente: família nunca é pauta de alarme nem de cobrança. Quem
// já acertou ganha um selo discreto e acolhedor; quem ainda não mandou aparece com o que
// falta, sem bronca e sem contagem regressiva.

import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, HandCoins } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  aReceberDoMes, saldoAbertoFamiliar, statusFamiliar, totalRecebidoDoFamiliar,
} from "@/lib/familia";
import { fmtBRL } from "@/lib/outliers";
import { EstadoOutliers } from "@/types/outliers";
import { AvatarFamiliar, corDoFamiliar } from "@/components/outliers/RecebimentosFamiliar";
import { FormRecebimento } from "@/components/outliers/FormRecebimento";
import { toast } from "@/components/ui/sonner";
import {
  Dialog, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { cn } from "@/lib/utils";

/** Um familiar do mês já resolvido em números: o devido, o que chegou e o que falta. */
export interface ContaDoMes {
  id: string;
  nome: string;
  devido: number;
  recebido: number;
  falta: number;
  quitado: boolean;
}

/**
 * Os familiares com valor no mês `mi`. Quem não tem nada a devolver fica de fora, e é
 * isso que faz a seção inteira sumir num mês sem acerto nenhum.
 */
export function contasAReceberDoMes(estado: EstadoOutliers, mi: number): ContaDoMes[] {
  return aReceberDoMes(estado, mi)
    .filter(c => c.totalDevido > 0)
    .map(c => ({
      id: c.familiar.id,
      nome: c.familiar.nome,
      devido: c.totalDevido,
      recebido: totalRecebidoDoFamiliar(estado, mi, c.familiar.id),
      falta: saldoAbertoFamiliar(estado, mi, c.familiar.id),
      quitado: statusFamiliar(estado, mi, c.familiar.id) === "quitado",
    }));
}

/**
 * O registro do Pix pelo checklist: a MESMA peça da tela Família (`FormRecebimento`),
 * num diálogo em vez de um formulário embutido, porque aqui ele é um desvio curto e não
 * a tarefa principal da tela.
 *
 * O campo abre com o que falta preenchido: o caso comum é o familiar mandar o acerto
 * fechado, então confirmar vira um clique.
 */
function DialogoPixFamiliar({ conta, mi, aoFechar }: {
  conta: ContaDoMes; mi: number; aoFechar: () => void;
}) {
  const { removerRecebimento } = useOutliers();

  return (
    <Dialog open onOpenChange={(o) => { if (!o) aoFechar(); }}>
      <DialogoDaCasa tamanho="padrao" marca="a receber">
        <DialogHeader>
          <DialogTitle>{`Recebimento de ${conta.nome}`}</DialogTitle>
          <DialogDescription>
            {conta.quitado
              ? `O mês já está em dia com ${conta.nome}. Se veio mais alguma coisa, registre aqui.`
              : `Faltam ${fmtBRL(conta.falta)} do acerto deste mês. Registre o que já caiu na conta.`}
          </DialogDescription>
        </DialogHeader>

        <FormRecebimento
          mi={mi}
          familiarId={conta.id}
          familiarNome={conta.nome}
          variante="dialogo"
          valorInicial={conta.falta}
          aoCancelar={aoFechar}
          aoRegistrar={(indice, gravado) => {
            toast.success(`Pix de ${conta.nome} registrado: ${fmtBRL(gravado.valor)}`, {
              action: { label: "Desfazer", onClick: () => removerRecebimento(mi, conta.id, indice) },
            });
            aoFechar();
          }}
        />
      </DialogoDaCasa>
    </Dialog>
  );
}

/** Uma pessoa na lista: devido, recebido e o que falta, num toque que abre o registro. */
function LinhaFamiliar({ conta, aoRegistrar }: {
  conta: ContaDoMes; aoRegistrar: () => void;
}) {
  const cor = corDoFamiliar(conta.id);
  return (
    <li>
      <button
        type="button"
        onClick={aoRegistrar}
        aria-label={`registrar recebimento de ${conta.nome}`}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl py-2 pl-2.5 pr-3 text-left hairline item-hover",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
        )}
        style={{ background: "hsl(var(--secondary) / .4)" }}>
        <AvatarFamiliar nome={conta.nome} cor={cor} tamanho={30} />

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate txt-corpo font-medium">{conta.nome}</span>
            {conta.quitado && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-positive/10 px-1.5 py-[1px] txt-micro font-medium text-positive">
                <Check size={10} strokeWidth={3} aria-hidden /> em dia
              </span>
            )}
          </div>
          <div className="nums txt-secundario text-muted-foreground">
            {conta.quitado
              ? `${fmtBRL(conta.devido)} do mês, tudo devolvido`
              : conta.recebido > 0
                ? `${fmtBRL(conta.recebido)} de ${fmtBRL(conta.devido)} já chegaram`
                : `${fmtBRL(conta.devido)} combinados no mês`}
          </div>
        </div>

        <span className="shrink-0 text-right">
          <span className={cn("nums block font-display txt-corpo font-semibold tracking-tight",
            conta.quitado ? "text-positive" : "text-foreground")}>
            {conta.quitado ? fmtBRL(0) : fmtBRL(conta.falta)}
          </span>
          <span className="block txt-micro text-muted-foreground">
            {conta.quitado ? "nada em aberto" : "ainda por vir"}
          </span>
        </span>
      </button>
    </li>
  );
}

/**
 * A seção "A receber da família" do checklist. Some inteira quando nenhum familiar tem
 * valor no mês: mês sem acerto não precisa de bloco vazio explicando que está vazio.
 */
export default function AReceberNoChecklist({ mi }: { mi: number }) {
  const { estado } = useOutliers();
  const contas = contasAReceberDoMes(estado, mi);
  const [registrando, setRegistrando] = useState<string | null>(null);

  if (contas.length === 0) return null;

  const aVir = contas.reduce((s, c) => s + Math.max(c.falta, 0), 0);
  const emAberto = contas.find(c => c.id === registrando);

  return (
    <div className="border-t border-border/70 pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="eyebrow flex items-center gap-1.5">
          <HandCoins size={12} className="text-primary" aria-hidden />
          a receber da família
        </span>
        <span className="nums txt-corpo text-muted-foreground">
          {aVir > 0 ? `${fmtBRL(aVir)} a caminho` : "acerto do mês em dia"}
        </span>
      </div>

      <p className="mt-1 txt-secundario text-muted-foreground">
        o que volta do acerto, fora da conta de saídas acima
      </p>

      <ul className="mt-1.5 space-y-1.5">
        {contas.map(c => (
          <LinhaFamiliar key={c.id} conta={c} aoRegistrar={() => setRegistrando(c.id)} />
        ))}
      </ul>

      <div className="mt-2 flex justify-end">
        <Link to="/familia"
          className="inline-flex items-center gap-1 txt-secundario font-medium text-primary hover:underline">
          ver a Família completa <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>

      {emAberto && (
        <DialogoPixFamiliar conta={emAberto} mi={mi} aoFechar={() => setRegistrando(null)} />
      )}
    </div>
  );
}
