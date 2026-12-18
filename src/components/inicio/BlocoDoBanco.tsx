// O QUE O BANCO PEDE NO INÍCIO (Fase 4; 15/12, pedido do dono): o saldo do banco ao lado do
// plano saiu da tela, porque o plano é acertado para bater com o banco e as contas mostram o
// saldo. Fica só o que há a fazer, uma linha cada, e só quando há: revisar o que chegou (o
// empate, o aviso e o que entrou sozinho) e ligar a conta do banco que ainda não tem lugar no
// plano. Sem pendência, nada aparece. O mesmo componente mora no Início do celular e na Visão
// Geral do PC; rever as ligações já feitas é em Configurações, Contas do banco.
//
// NENHUMA CONTA NASCE AQUI: a leitura sai de `lerDoBanco` (src/lib/doBanco). Sem fonte do
// banco (o modo local) o bloco nem existe.
//
// O QUE CHEGOU (T18): a linha diz quantas perguntas e avisos há. O que entrou sozinho aparece
// sem número: A classificar não é um contador que cobra o dono (DEC-O-0019).
//
// A LIGAÇÃO SUGERIDA (M6; DEC-O-0023): a linha de ligar diz quantas contas o app reconheceu, e a
// folha abre com elas marcadas. Nada liga sem o Confirmar do dono.

import { useMemo, useState } from "react";
import { ChevronRight, Inbox, Link2, type LucideIcon } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { lerDoBanco, proporLigacoes, type LeituraDoBanco } from "@/lib/doBanco";
import { hojeISO } from "@/lib/avulsas";
import { FolhaDeLigacao } from "./FolhaDeLigacao";
import { FolhaDeRevisao } from "./FolhaDeRevisao";
import { cn } from "@/lib/utils";

export function BlocoDoBanco({ className }: { className?: string }) {
  const { estado, doBanco } = useOutliers();
  const [ligando, setLigando] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const bruto = doBanco?.bruto;
  const hoje = hojeISO();
  const leitura = useMemo(() => (bruto ? lerDoBanco(estado, bruto, hoje) : null), [estado, bruto, hoje]);
  const chegou = leitura && resumoDoQueChegou(leitura);
  const semLugar = leitura?.semLigacao.length ?? 0;
  const sugeridas = useMemo(() => (bruto ? proporLigacoes(estado, bruto).filter(p => !p.confirmada && p.para).length : 0), [estado, bruto]);
  // a folha aberta segura o bloco: a última resposta tira a pendência, e a folha ainda mostra o Desfazer
  if (!doBanco || (!chegou && !semLugar && !ligando && !revisando)) return null;

  return (
    <section aria-label="Do banco" className={cn("mt-7", className)}>
      {(chegou || semLugar > 0) && (
        <div className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
          {chegou && <LinhaDePendencia Icone={Inbox} titulo="Revisar o que chegou" detalhe={chegou} aoTocar={() => setRevisando(true)} />}
          {semLugar > 0 && (
            <LinhaDePendencia Icone={Link2} titulo="Ligar contas do banco"
              detalhe={`${semLugar} ${semLugar === 1 ? "conta do banco" : "contas do banco"} sem lugar no plano${comSugestao(semLugar, sugeridas)}`}
              aoTocar={() => setLigando(true)} />
          )}
        </div>
      )}
      <FolhaDeLigacao aberta={ligando} aoFechar={() => setLigando(false)} />
      {leitura && <FolhaDeRevisao aberta={revisando} aoFechar={() => setRevisando(false)} leitura={leitura} />}
    </section>
  );
}

function LinhaDePendencia({ Icone, titulo, detalhe, aoTocar }: {
  Icone: LucideIcon; titulo: string; detalhe: string; aoTocar: () => void;
}) {
  return (
    <button type="button" onClick={aoTocar} className="pressionavel flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-[hsl(var(--primary-ink))]">
        <Icone size={16} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium leading-snug">{titulo}</span>
        <span className="block txt-micro text-muted-foreground">{detalhe}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

/** ", 2 com sugestão", ", todas com sugestão"; nada quando o app não reconheceu nenhuma. */
function comSugestao(semLugar: number, sugeridas: number): string {
  if (!sugeridas) return "";
  if (sugeridas < semLugar) return `, ${sugeridas} com sugestão`;
  return semLugar === 1 ? ", com sugestão" : ", todas com sugestão";
}

/** "1 pergunta, 2 avisos e o que entrou sozinho"; vazio quando não há nada a revisar. */
function resumoDoQueChegou({ perguntas, avisos, novos }: LeituraDoBanco): string {
  const partes = [
    perguntas.length ? `${perguntas.length} ${perguntas.length === 1 ? "pergunta" : "perguntas"}` : "",
    avisos.length ? `${avisos.length} ${avisos.length === 1 ? "aviso" : "avisos"}` : "",
    novos.length ? "o que entrou sozinho" : "",
  ].filter(Boolean);
  const frase = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes.join("");
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}
