-- O plano mora na nuvem, um por login (ADR-0005; DEC-O-0015: o tenant é o login, sem casa com
-- membros nem papel de leitor). O servidor guarda, versiona e protege o documento inteiro; nunca
-- recalcula dinheiro. Toda escrita passa pela salvar_plano: o login só tem leitura nas tabelas.

-- Um plano por login: o dono é a chave. Apagar o login leva o plano e o histórico junto.
create table public.planos (
  dono uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Um JSON.stringify a mais no app chegaria aqui como string JSON e trocaria o plano por um
  -- texto que o validar() não abre. Recusar na entrada é mais barato que restaurar depois.
  estado jsonb not null check (jsonb_typeof(estado) = 'object'),
  -- Trava otimista: sobe 1 a cada gravação aceita, e só aceita quem chega com a revisão atual.
  revisao bigint not null,
  atualizado_em timestamptz not null default now()
);

-- O histórico pertence ao plano, não ao login: some junto com ele. Quando a Fase 3 tirar os dados
-- reais do dev, o apagamento tem de levar esta tabela também, senão o plano real fica nas fotos.
create table public.planos_historico (
  dono uuid not null references public.planos (dono) on delete cascade,
  revisao bigint not null,
  estado jsonb not null,
  -- A hora em que aquela revisão foi gravada, não a hora em que saiu do plano: é o que faz a
  -- "foto do dia" ser o plano como ele estava no fim daquele dia.
  gravado_em timestamptz not null,
  primary key (dono, revisao)
);

-- RLS em toda tabela do public (o teste de RLS falha se alguma ficar sem). Mesmo sem escrita,
-- é a RLS que impede outro login de ler, e é por ela que o realtime filtra quem recebe o evento.
alter table public.planos enable row level security;
alter table public.planos_historico enable row level security;

-- O Supabase dá ALL nas tabelas novas do public para anon e authenticated. Escrita direta
-- deixaria o app forjar a revisão ou apagar o próprio histórico, então o login fica só com
-- leitura e o anon (a chave pública sem login) com nada. O service_role segue com o padrão.
revoke all on table public.planos, public.planos_historico from anon, authenticated;
grant select on table public.planos, public.planos_historico to authenticated;

-- (select auth.uid()) em vez de auth.uid(): o Postgres avalia uma vez por consulta, não por linha.
create policy "o dono lê o próprio plano" on public.planos
  for select to authenticated
  using (dono = (select auth.uid()));

create policy "o dono lê o próprio histórico" on public.planos_historico
  for select to authenticated
  using (dono = (select auth.uid()));

-- Devolve {"tipo":"salvo","revisao":n} ou {"tipo":"conflito","estado":...,"revisao":...}, os
-- mesmos tipos do ResultadoSalvar do app (docs/propostas/armazenamento-20261211/desenho.md).
-- security definer porque o login não tem escrita nas tabelas. Com isso a função passa por cima
-- da RLS, então cada comando aqui filtra pelo dono do JWT; o search_path vazio impede que um
-- objeto com o mesmo nome em outro schema seja chamado no lugar do de verdade.
create function public.salvar_plano(estado jsonb, revisao_esperada bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dono uuid := auth.uid();
  v_atual public.planos;
begin
  if v_dono is null then
    raise exception 'salvar_plano exige login' using errcode = '42501';
  end if;

  -- Recusa antes de tocar na tabela. O check de estado da tabela também recusaria, mas o erro
  -- dele traz no DETAIL a linha inteira, e o plano iria para o log do Postgres e para o erro que
  -- o PostgREST devolve ao app (ADR-0005: logs sem número financeiro). O check fica como última
  -- barreira para quem grava sem a função (service_role). Cobre também o estado nulo.
  if jsonb_typeof(salvar_plano.estado) is distinct from 'object' then
    raise exception 'salvar_plano exige o plano como objeto JSON' using errcode = '22023';
  end if;

  -- Teto de 2 MB, quase 10 vezes o plano real. Qualquer conta Google cria plano (ADR-0006), e
  -- cada plano guarda até 50 revisões e 30 fotos: sem teto, um cliente com bug enche o banco
  -- grátis. Mede o texto do jsonb, um pouco maior que o JSON.stringify do app (põe espaço
  -- depois de cada dois-pontos e vírgula).
  if octet_length(salvar_plano.estado::text) > 2097152 then
    raise exception 'plano acima de 2 MB' using errcode = '54000';
  end if;

  -- Trava a linha: dois aparelhos do mesmo login gravando juntos viram fila, e o segundo
  -- compara a revisão já com a gravação do primeiro.
  select * into v_atual from public.planos where dono = v_dono for update;

  if not found then
    -- Sem plano na nuvem a revisão atual é 0, e o app recebe estado nulo para saber disso.
    if revisao_esperada is distinct from 0 then
      return jsonb_build_object('tipo', 'conflito', 'estado', null, 'revisao', 0);
    end if;
    -- Não há linha para travar no primeiro plano: se outro aparelho criou entre o select e o
    -- insert, o insert não faz nada e a gravação cai no conflito logo abaixo.
    insert into public.planos (dono, estado, revisao) values (v_dono, salvar_plano.estado, 1)
      on conflict (dono) do nothing;
    if found then
      return jsonb_build_object('tipo', 'salvo', 'revisao', 1);
    end if;
    select * into v_atual from public.planos where dono = v_dono;
  end if;

  -- "is distinct from" e não "<>": revisão nula daria nulo, o if leria como falso e a
  -- gravação passaria sem trava.
  if revisao_esperada is distinct from v_atual.revisao then
    return jsonb_build_object('tipo', 'conflito', 'estado', v_atual.estado, 'revisao', v_atual.revisao);
  end if;

  insert into public.planos_historico (dono, revisao, estado, gravado_em)
  values (v_dono, v_atual.revisao, v_atual.estado, v_atual.atualizado_em);

  update public.planos
     set estado = salvar_plano.estado, revisao = v_atual.revisao + 1, atualizado_em = now()
   where dono = v_dono;

  -- Poda (ADR-0005): ficam as 50 revisões mais novas e, das outras, a última de cada dia dos
  -- últimos 30 dias. Cada toque grava o plano inteiro, então só as 50 cobririam minutos de uma
  -- conferência. Roda aqui dentro para não depender de agendador.
  -- atalho: o dia da foto é o dia em UTC; se o dono quiser o dia do fuso dele, trocar aqui.
  delete from public.planos_historico h
   using (
     select revisao,
            gravado_em,
            row_number() over (order by revisao desc) as posicao,
            row_number() over (partition by (gravado_em at time zone 'UTC')::date
                               order by revisao desc) as no_dia
       from public.planos_historico
      where dono = v_dono
   ) o
   where h.dono = v_dono
     and h.revisao = o.revisao
     and o.posicao > 50
     and (o.no_dia > 1 or o.gravado_em < now() - interval '30 days');

  return jsonb_build_object('tipo', 'salvo', 'revisao', v_atual.revisao + 1);
end;
$$;

-- Função nova no public nasce executável por PUBLIC e, pelo padrão do Supabase, pelo anon.
revoke all on function public.salvar_plano(jsonb, bigint) from public, anon;
grant execute on function public.salvar_plano(jsonb, bigint) to authenticated;

-- A sincronização usa a linha de planos como sinal de que outro aparelho gravou; a revisão basta
-- para o app decidir se relê. Não conte com o estado no evento: acima de 1.024 KB o Realtime
-- manda só os campos de até 64 bytes, e o estado some. O Realtime também não aplica RLS a DELETE
-- (a linha já não existe para conferir), e o old do DELETE traz só a chave, o uuid do dono:
-- assinar DELETE pode entregar o uuid de outro login. Por isso o app assina só INSERT e UPDATE,
-- com o filtro dono=eq.<uid>, e ignora DELETE cujo old.dono não seja o dele. Fonte: supabase.com,
-- docs/guides/realtime/postgres-changes e docs/guides/realtime/limits, lidas em 2026-12-13.
alter publication supabase_realtime add table public.planos;
