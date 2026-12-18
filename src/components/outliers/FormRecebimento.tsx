// O REGISTRO DE UM PIX DE FAMILIAR, numa peça só (spec 03/08).
//
// DUAS TELAS REGISTRAM O MESMO PIX: o cartão da Família e o diálogo do checklist. Elas
// nasceram com o formulário copiado, e o campo novo ("caiu em") seria a terceira coisa a
// escrever duas vezes. Agora o miolo mora aqui e cada tela veste a peça na moldura que já
// tinha; colocar o campo em cada cópia é garantir que um dia só uma delas mude.
//
// A DIFERENÇA QUE A PEÇA PRESERVA: a tela Família abre o campo VAZIO, porque ali ele
// registra o parcial que chegou, e o diálogo do checklist abre com o que FALTA já
// preenchido, porque ali o caso comum é o acerto fechado e confirmar vira um clique.
//
// A CONTA É OBRIGATÓRIA, E É O PONTO DA ONDA. A queixa dele: o recebimento de um familiar
// estava caindo como 'a classificar'. O Pix voltava para o bolo
// enquanto a conta que tinha pagado o gasto seguia baixa. O campo nasce com a conta do
// gasto já escolhida (`contaSugeridaDoRecebimento`), mas SUGERIDA é a palavra: quem
// declara é ele, e sem conta o botão não registra.
//
// SEM CONTA CORRENTE CADASTRADA O CAMPO NÃO EXISTE, e o registro funciona como sempre
// funcionou: um app que exige escolher entre zero opções é um app que não registra nada.

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { hojeISO } from "@/lib/avulsas";
import { recebimentosDoFamiliar } from "@/lib/familia";
import { mascaraContabil, valorDaMascara } from "@/lib/relatorio";
import { contaSugeridaDoRecebimento, contasCorrentes } from "@/lib/contas";
import { Recebimento } from "@/types/outliers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** Os dígitos crus da máscara para um valor: os centavos inteiros, sem separador. */
function digitosDe(valor: number): string {
  const centavos = Math.round(valor * 100);
  return centavos > 0 ? String(centavos) : "";
}

/** Onde a peça está vestida: a linha do cartão da Família ou o diálogo do checklist. */
type VarianteDoForm = "linha" | "dialogo";

/** "pela <conta> e pela <conta>", do jeito que a frase da dica fala. */
function listarContas(nomes: string[]): string {
  const cada = nomes.map(n => `pela ${n}`);
  return cada.length > 1 ? `${cada.slice(0, -1).join(", ")} e ${cada[cada.length - 1]}` : cada[0];
}

export function FormRecebimento({
  mi, familiarId, familiarNome, variante = "linha", valorInicial, aoCancelar, aoRegistrar,
}: {
  mi: number;
  familiarId: string;
  familiarNome: string;
  variante?: VarianteDoForm;
  /** o diálogo do checklist abre com o que falta; a tela Família abre vazio */
  valorInicial?: number;
  /** o Cancelar do diálogo; na linha da Família não há o que cancelar */
  aoCancelar?: () => void;
  /**
   * O que cada tela faz depois de gravar: o toast com Desfazer, fechar o diálogo. Recebe
   * a posição que o Pix novo ocupou (é por ela que o Desfazer tira o certo) e o próprio
   * registro, porque o toast do checklist diz o valor de volta para ele.
   */
  aoRegistrar?: (indice: number, gravado: Recebimento) => void;
}) {
  const { estado, addRecebimento } = useOutliers();
  const contas = contasCorrentes(estado);
  const sugestao = useMemo(
    () => contaSugeridaDoRecebimento(estado, mi, familiarId),
    [estado, mi, familiarId],
  );

  const [digitos, setDigitos] = useState(() => digitosDe(valorInicial ?? 0));
  const [data, setData] = useState(hojeISO);
  const [conta, setConta] = useState(sugestao.conta ?? "");
  const valor = valorDaMascara(digitos);

  const noDialogo = variante === "dialogo";
  const exigeConta = contas.length > 0;
  const podeRegistrar = valor > 0 && !!data && (!exigeConta || conta !== "");

  const registrar = () => {
    if (!podeRegistrar) return;
    // a posição que o Pix novo vai ocupar na lista do mês: é por ela que o Desfazer tira
    const indice = recebimentosDoFamiliar(estado, mi, familiarId).length;
    const gravado: Recebimento = { data, valor, ...(conta ? { conta } : {}) };
    addRecebimento(mi, familiarId, gravado);
    setDigitos("");
    aoRegistrar?.(indice, gravado);
  };

  const campoValor = (
    <div className={cn("relative", !noDialogo && "min-w-[110px] max-w-[190px] flex-1")}>
      {!noDialogo && (
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 txt-secundario text-muted-foreground">
          R$
        </span>
      )}
      <Input
        id={noDialogo ? "pix-valor" : undefined}
        aria-label={`valor recebido de ${familiarNome}`}
        inputMode="numeric"
        placeholder="0,00"
        autoFocus={noDialogo}
        className={noDialogo
          ? "nums h-11 text-right font-display text-xl font-semibold"
          : "nums h-9 w-full bg-card pl-8 text-right"}
        value={digitos ? mascaraContabil(digitos) : ""}
        onFocus={noDialogo ? (e) => e.currentTarget.select() : undefined}
        onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, 12))}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); registrar(); } }}
      />
    </div>
  );

  const campoData = (
    <Input
      id={noDialogo ? "pix-data" : undefined}
      type="date"
      aria-label={`data do recebimento de ${familiarNome}`}
      className={noDialogo ? "nums h-10" : "nums h-9 w-[152px] shrink-0 bg-card"}
      value={data}
      onChange={(e) => setData(e.target.value)}
    />
  );

  const seletorDaConta = (
    <Select value={conta} onValueChange={setConta}>
      <SelectTrigger
        id={noDialogo ? "pix-conta" : undefined}
        aria-label={`conta em que o Pix de ${familiarNome} caiu`}
        className={noDialogo ? "h-10" : "h-9 w-[142px] shrink-0 bg-card"}>
        <SelectValue placeholder="escolha a conta" />
      </SelectTrigger>
      <SelectContent>
        {contas.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  // ele deve por mais de uma conta neste mês: a dominante já vem escolhida e a frase diz
  // por quais, discreta, para a confirmação dele ser informada em vez de automática
  const aviso = sugestao.ambiguo && (
    <p className={cn("txt-secundario text-muted-foreground", noDialogo ? "mt-0" : "mt-1.5")}>
      {`${familiarNome} deve ${
        listarContas(sugestao.contas.map(id => contas.find(c => c.id === id)?.nome ?? id))
      } neste mês.`}
    </p>
  );

  if (noDialogo) {
    return (
      <>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="pix-valor" className="eyebrow">valor que chegou (R$)</Label>
            {campoValor}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pix-data" className="eyebrow">dia em que caiu</Label>
            {campoData}
          </div>
          {exigeConta && (
            <div className="grid gap-1.5">
              <Label htmlFor="pix-conta" className="eyebrow">caiu em</Label>
              {seletorDaConta}
              {aviso}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={aoCancelar}>Cancelar</Button>
          {/* sem aria-label próprio: o texto já nomeia o botão, e repetir o rótulo da
              linha deixaria duas coisas diferentes com o mesmo nome na mesma tela */}
          <Button onClick={registrar} disabled={!podeRegistrar}>
            Registrar Pix
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {campoValor}
        {campoData}
        {exigeConta && (
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="txt-secundario text-muted-foreground">caiu em</span>
            {seletorDaConta}
          </div>
        )}
        <Button
          size="sm" className="h-9 shrink-0"
          aria-label={`registrar recebimento de ${familiarNome}`}
          disabled={!podeRegistrar}
          onClick={registrar}>
          <Plus aria-hidden /> Registrar
        </Button>
      </div>
      {aviso}
    </>
  );
}
