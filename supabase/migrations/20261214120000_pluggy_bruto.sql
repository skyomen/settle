-- O bruto que a Pluggy entrega (Fase 4, desenho §1.2; DEC-O-0015 e DEC-O-0018). O servidor só
-- guarda o que leu da Pluggy; quem mexe no plano é o motor, no app (ADR-0005). Escrita só pela
-- chave de serviço dentro das Edge Functions; o login lê as próprias linhas pela RLS.
--
-- O dono se repete em toda tabela para a política não precisar de join, e as chaves estrangeiras
-- compostas (id, dono) impedem que uma linha de A aponte para um item ou conta de B.
-- Não se guarda (pesquisa §7): paymentData, transferNumber, nome do titular do banco, CPF.

create table public.pluggy_titulares (
  -- O id é o clientUserId que vai para a Pluggy: opaco, nunca e-mail nem CPF.
  id uuid primary key default gen_random_uuid(),
  dono uuid not null references auth.users (id) on delete cascade,
  nome text not null,
  criado_em timestamptz not null default now(),
  unique (dono, nome),
  unique (id, dono)
);

-- No máximo dois titulares por dono (ele e um familiar). Conta os outros nomes, e não todos, para
-- regravar um titular que já existe (insert ... on conflict) não esbarrar no teto.
create function public.pluggy_titulares_teto()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Fila por dono: dois inserts juntos não passam os dois pela contagem.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.dono::text, 0));
  if (select count(*) from public.pluggy_titulares where dono = new.dono and nome <> new.nome) >= 2 then
    raise exception 'no máximo dois titulares por login' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger pluggy_titulares_teto before insert on public.pluggy_titulares
  for each row execute function public.pluggy_titulares_teto();

create table public.pluggy_itens (
  -- Chave do banco inteiro: nenhum login reivindica o item de outro.
  item_id text primary key,
  dono uuid not null references auth.users (id) on delete cascade,
  titular_id uuid not null,
  banco text,
  situacao text,
  -- Código do erro (o da Pluggy, ou "credencial"), nunca valor nem mensagem do banco.
  erro text,
  consentimento_ate timestamptz,
  atualizado_pluggy timestamptz,
  lido_em timestamptz,
  -- O maior createdAt já lido: a próxima leitura pede createdAtFrom com 1 dia de folga.
  cursor_criado_em timestamptz,
  unique (item_id, dono),
  foreign key (titular_id, dono) references public.pluggy_titulares (id, dono) on delete cascade
);

create table public.pluggy_contas (
  id text primary key,
  dono uuid not null,
  item_id text not null,
  tipo text not null check (tipo in ('conta', 'cartao', 'investimento')),
  subtipo text,
  nome text,
  final text,
  moeda text,
  limite numeric,
  unique (id, dono),
  foreign key (item_id, dono) references public.pluggy_itens (item_id, dono) on delete cascade
);

create table public.pluggy_saldos (
  conta_id text not null,
  -- O dia de Brasília da leitura; a última leitura do dia vence.
  dia date not null,
  dono uuid not null,
  saldo numeric not null,
  limite_disponivel numeric,
  lido_em timestamptz not null,
  primary key (conta_id, dia),
  foreign key (conta_id, dono) references public.pluggy_contas (id, dono) on delete cascade
);

create table public.pluggy_transacoes (
  id text primary key,
  dono uuid not null,
  item_id text not null,
  conta_id text not null,
  -- Dia de Brasília (UTC-3) da data UTC que a Pluggy manda.
  data date not null,
  descricao text,
  descricao_bruta text,
  -- Sempre positivo: quem diz entrada ou saída é o type da Pluggy, não o sinal.
  valor numeric not null check (valor >= 0),
  direcao text not null check (direcao in ('entrada', 'saida')),
  situacao text not null check (situacao in ('pendente', 'confirmada')),
  parcela integer,
  parcelas integer,
  data_compra date,
  fatura_id text,
  provider_id text,
  criado_pluggy timestamptz not null,
  atualizado_pluggy timestamptz not null,
  apagado_em timestamptz,
  foreign key (item_id, dono) references public.pluggy_itens (item_id, dono) on delete cascade,
  foreign key (conta_id, dono) references public.pluggy_contas (id, dono) on delete cascade
);

create table public.pluggy_faturas (
  id text primary key,
  dono uuid not null,
  conta_id text not null,
  fechamento date,
  vencimento date not null,
  total numeric not null,
  minimo numeric,
  foreign key (conta_id, dono) references public.pluggy_contas (id, dono) on delete cascade
);

-- As chaves estrangeiras não ganham índice sozinhas: sem eles, o cascade do item e as leituras
-- do app por dono varrem a tabela inteira.
create index on public.pluggy_itens (dono);
create index on public.pluggy_contas (item_id, dono);
create index on public.pluggy_saldos (dono, dia);
create index on public.pluggy_transacoes (item_id, dono);
create index on public.pluggy_transacoes (conta_id, dono);
create index on public.pluggy_transacoes (dono, data);
create index on public.pluggy_faturas (conta_id, dono);

alter table public.pluggy_titulares enable row level security;
alter table public.pluggy_itens enable row level security;
alter table public.pluggy_contas enable row level security;
alter table public.pluggy_saldos enable row level security;
alter table public.pluggy_transacoes enable row level security;
alter table public.pluggy_faturas enable row level security;

-- O mesmo padrão da planos_por_login: o Supabase dá ALL nas tabelas novas para anon e
-- authenticated; o login fica só com leitura e o anon sem nada. O service_role segue com o padrão.
revoke all on table public.pluggy_titulares, public.pluggy_itens, public.pluggy_contas,
  public.pluggy_saldos, public.pluggy_transacoes, public.pluggy_faturas from anon, authenticated;
grant select on table public.pluggy_titulares, public.pluggy_itens, public.pluggy_contas,
  public.pluggy_saldos, public.pluggy_transacoes, public.pluggy_faturas to authenticated;

-- A função do gatilho não é chamada por ninguém de fora.
revoke all on function public.pluggy_titulares_teto() from public, anon, authenticated;

create policy "o dono lê os próprios titulares" on public.pluggy_titulares
  for select to authenticated using (dono = (select auth.uid()));
create policy "o dono lê os próprios itens" on public.pluggy_itens
  for select to authenticated using (dono = (select auth.uid()));
create policy "o dono lê as próprias contas do banco" on public.pluggy_contas
  for select to authenticated using (dono = (select auth.uid()));
create policy "o dono lê os próprios saldos do banco" on public.pluggy_saldos
  for select to authenticated using (dono = (select auth.uid()));
create policy "o dono lê as próprias transações do banco" on public.pluggy_transacoes
  for select to authenticated using (dono = (select auth.uid()));
create policy "o dono lê as próprias faturas do banco" on public.pluggy_faturas
  for select to authenticated using (dono = (select auth.uid()));
