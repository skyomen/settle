// A PORTA DE TODO PLANO QUE ENTRA: o que o armazenamento carrega e o arquivo que o dono
// importa passam pelas mesmas validação e migrações. Morava no OutliersContext; saiu
// para cá quando o carregamento virou parte da costura de armazenamento, porque o
// navegador (e a nuvem, depois) precisa dele sem depender do contexto. Não mora em
// validacaoPlano.ts porque investimentos.ts importa de lá e o validar precisa de
// fixarVinculosDeInvestimento: seria um ciclo de import.

import type { Aporte, Cartao, ConfigOutliers, EstadoOutliers, Linha, Meta } from "@/types/outliers";
import { extenderHorizonte, migrarParaV3 } from "@/lib/fechamento";
import { adotarTaxonomiaDeFabrica } from "@/lib/categorias";
import { migrarParaV4 } from "@/lib/migracaoV4";
import { migrarRecorrenciasEncerradas } from "@/lib/recorrencias";
import { validarEstruturaDoPlano } from "@/lib/validacaoPlano";
import { fixarVinculosDeInvestimento } from "@/lib/investimentos";

export function validar(raw: unknown): { ok: boolean; estado?: EstadoOutliers; erro?: string } {
  const erro = validarEstruturaDoPlano(raw);
  if (erro) return { ok: false, erro };
  const e = raw as Partial<EstadoOutliers>;
  try {
    return {
      ok: true,
      // as duas migrações são idempotentes: arquivo antigo ganha o mapa de execuções na
      // v3 (budget nenhum: o app não tem vocabulário de planilha), e naturezas sugeridas,
      // familiares e ciclo de budget na v4; arquivo novo passa direto pelas duas.
      //
      // HORIZONTE ROLANTE por cima das migrações: todo estado que entra por aqui (load
      // do localStorage, autoload/aplicar da ponte, importar) sai garantindo 5 anos à
      // frente de hoje. Só no load/import de propósito: um estado por sessão já garante
      // os 60 meses, então mutação nenhuma reaplica a extensão. Com `horizonte.rolante`
      // desligado a chamada devolve o estado como veio (fim fixo de sempre, sem encolher
      // o que já foi esticado).
      // A TAXONOMIA POR ÚLTIMO, depois das migrações de schema: ela lê
      // `config.categoriaRepasses`, e é a v4 que garante que esse ponteiro existe.
      estado: fixarVinculosDeInvestimento(adotarTaxonomiaDeFabrica(extenderHorizonte(migrarRecorrenciasEncerradas(migrarParaV4(migrarParaV3({
        config: e.config as ConfigOutliers,
        linhas: e.linhas as Linha[],
        cartoes: e.cartoes as Cartao[],
        metas: e.metas as Meta[],
        aportes: (e.aportes as Aporte[]) ?? [],
        budgets: e.budgets,
        familiares: e.familiares,
        // estado v4 antigo não tem o campo: segue undefined e `avulsasDo` devolve []
        avulsas: e.avulsas,
        // as contas do patrimônio passam INTEIRAS por aqui, como as avulsas: este objeto
        // é montado campo a campo, então o que não for citado nele some no primeiro
        // reload. Ausente segue ausente, e `contasDoEstado` responde com a Principal.
        contas: e.contas,
        transferencias: e.transferencias,
        importacoesExtrato: e.importacoesExtrato,
        // Fase 4: as ligações com o banco; ausente segue ausente
        doBanco: e.doBanco,
        execucoes: e.execucoes,
      })))))),
    };
  } catch {
    return { ok: false, erro: "Não foi possível atualizar este plano. O estado atual foi preservado." };
  }
}
