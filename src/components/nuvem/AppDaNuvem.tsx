import { useMemo } from "react";
import App from "@/App";
import { ArmazenamentoNuvem, type ClienteDaNuvem } from "@/lib/armazenamento/nuvem";
import { BancoDaNuvem, type ClienteDoBanco } from "@/lib/nuvem/banco";
import type { ServicoDeConexoes } from "@/lib/nuvem/conexoes";
import { ContextoDasConexoes } from "./conexoes";
import { PluggyPrimeiro } from "./PluggyPrimeiro";
import { useContaDaNuvem } from "./sessao";

/**
 * O APP COM O PLANO DO LOGIN (Fase 2; ADR-0006): só aparece atrás da PortaDaNuvem, que só
 * mostra o que tem atrás dela com uma conta. A chave é o login: o provider escolhe onde o
 * plano mora uma vez, na montagem, então trocar de login remonta o app inteiro, e o plano de
 * um nunca fica na tela do outro.
 */
export function AppDaNuvem({ cliente, conexoes }: { cliente: ClienteDaNuvem & ClienteDoBanco; conexoes: ServicoDeConexoes }) {
  const { id } = useContaDaNuvem()!;
  const armazenamento = useMemo(() => new ArmazenamentoNuvem(cliente, id), [cliente, id]);
  // Fase 4: o bruto do banco, pela RLS do mesmo login
  const fonteDoBanco = useMemo(() => new BancoDaNuvem(cliente), [cliente]);
  // e as conexões do dono (T34, T35): a Config e a tela inicial falam com a pluggy-conectar por aqui
  return (
    <ContextoDasConexoes.Provider value={conexoes}>
      <App key={id} armazenamento={armazenamento} fonteDoBanco={fonteDoBanco} daNuvem={<PluggyPrimeiro />} />
    </ContextoDasConexoes.Provider>
  );
}
