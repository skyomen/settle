-- O link do familiar e o registro do item novo (Fase 4, desenho §1.5, nós T30, T31 e T32; DEC-O-0015 e
-- DEC-O-0018). O dono gera, logado, um link de uso único com o nome do titular; quem recebe conecta
-- o próprio Meu Pluggy sem login no Outliers, pela pluggy-conectar. O banco guarda só o sha256 do
-- token e da sessão: o token cru existe uma vez, na resposta da RPC, e depois só no link.

create table public.links_conexao (
  token_hash text primary key,
  dono uuid not null references auth.users (id) on delete cascade,
  titular_id uuid not null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usado_em timestamptz,
  -- A sessão de 60 min que o POST do link abre: o widget pede connect token e registra o item com
  -- ela, e ela sobrevive ao redirecionamento do OAuth no celular (pesquisa §3).
  sessao_hash text unique,
  sessao_ate timestamptz,
  foreign key (titular_id, dono) references public.pluggy_titulares (id, dono) on delete cascade
);
create index on public.links_conexao (titular_id, dono);

alter table public.links_conexao enable row level security;
-- O login lê o próprio link, para a Config mostrar "link vale até"; os hashes não revelam o token.
revoke all on table public.links_conexao from anon, authenticated;
grant select on table public.links_conexao to authenticated;
create policy "o dono lê os próprios links" on public.links_conexao
  for select to authenticated using (dono = (select auth.uid()));

-- security definer porque o login não escreve nas tabelas da Pluggy. Devolve {token, expiraEm}.
create function public.criar_link_conexao(titular text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dono uuid := (select auth.uid());
  v_nome text := pg_catalog.btrim(titular);
  v_titular uuid;
  v_token text;
  v_expira timestamptz := now() + interval '24 hours';
begin
  if v_dono is null then
    raise exception 'sem login' using errcode = '42501';
  end if;
  if coalesce(v_nome, '') = '' then
    raise exception 'titular sem nome' using errcode = '22023';
  end if;
  -- Cria o titular se faltar; o gatilho do teto recusa o terceiro (23514).
  insert into public.pluggy_titulares (dono, nome) values (v_dono, v_nome) on conflict (dono, nome) do nothing;
  -- A trava na linha do titular: dois cliques juntos não deixam dois links valendo.
  select id into v_titular from public.pluggy_titulares where dono = v_dono and nome = v_nome for update;
  update public.links_conexao set expira_em = now()
   where titular_id = v_titular and usado_em is null and expira_em > now();
  -- 24 bytes dão 32 caracteres base64 sem "=", e o base64url cabe na query do link sem escape.
  v_token := pg_catalog.translate(pg_catalog.encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.links_conexao (token_hash, dono, titular_id, expira_em)
  values (pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')), 'hex'), v_dono, v_titular, v_expira);
  return pg_catalog.jsonb_build_object('token', v_token, 'expiraEm', v_expira);
end;
$$;

revoke all on function public.criar_link_conexao(text) from public, anon;
grant execute on function public.criar_link_conexao(text) to authenticated;

-- O item/created do webhook traz o clientUserId (só os item/* trazem, pesquisa §5); guardado no
-- evento, a varredura refaz o registro se o primeiro processamento falhou.
alter table public.pluggy_eventos add column client_user_id text;

-- O registro do item novo, pelo webhook (clientUserId do item/created) ou pelo widget (titular da
-- sessão ou do login). Atômico: o que chegar primeiro grava, o segundo lê o que ficou. Devolve
-- registrado, ja-registrado, de-outro-titular ou titular-desconhecido.
create function public.pluggy_registrar_item(item_id text, titular text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_titular public.pluggy_titulares%rowtype;
  v_atual uuid;
begin
  -- Comparação como texto: o clientUserId que a Pluggy devolve pode não ser um uuid nosso, e a
  -- tabela tem no máximo dois titulares por login.
  select * into v_titular from public.pluggy_titulares t where t.id::text = titular;
  if not found then
    return 'titular-desconhecido';
  end if;
  insert into public.pluggy_itens (item_id, dono, titular_id)
  values (pluggy_registrar_item.item_id, v_titular.dono, v_titular.id)
  on conflict on constraint pluggy_itens_pkey do nothing;
  if found then
    return 'registrado';
  end if;
  select i.titular_id into v_atual from public.pluggy_itens i where i.item_id = pluggy_registrar_item.item_id;
  return case when v_atual = v_titular.id then 'ja-registrado' else 'de-outro-titular' end;
end;
$$;

revoke all on function public.pluggy_registrar_item(text, text) from public, anon, authenticated;
grant execute on function public.pluggy_registrar_item(text, text) to service_role;
