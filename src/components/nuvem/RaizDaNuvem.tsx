import { criarClienteDaNuvem } from "@/lib/nuvem/cliente";
import { criarServicoDeConexoes } from "@/lib/nuvem/conexoes";
import { lerModoNuvem } from "@/lib/nuvem/modo";
import { AppDaNuvem } from "./AppDaNuvem";
import { PortaDaNuvem } from "./PortaDaNuvem";

// UM CLIENTE SÓ, criado quando este pedaço carrega (o main.tsx só o pede depois que o
// lerModoNuvem disse sim). Dentro de um componente, o StrictMode do dev criaria dois, e os
// dois tentariam trocar o mesmo ?code= da volta do Google, que só vale uma vez.
const config = lerModoNuvem(import.meta.env)!;
const cliente = criarClienteDaNuvem(config);
// o modo (a) da pluggy-conectar leva o JWT do login, que o cliente renova quando vence
const conexoes = criarServicoDeConexoes(config, async () => (await cliente.auth.getSession()).data.session?.access_token);

export default function RaizDaNuvem() {
  return (
    <PortaDaNuvem auth={cliente.auth}>
      <AppDaNuvem cliente={cliente} conexoes={conexoes} />
    </PortaDaNuvem>
  );
}
