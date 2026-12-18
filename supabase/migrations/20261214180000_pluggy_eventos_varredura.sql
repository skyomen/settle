-- Os eventos do webhook da Pluggy e a varredura das 23h (Fase 4, desenho §1.2 e §1.4; DEC-O-0018 e
-- DEC-O-0019). Só as Edge Functions, pela chave de serviço, mexem aqui: nenhum login lê evento.

create table public.pluggy_eventos (
  -- O eventId da Pluggy: a mesma entrega duas vezes não reprocessa.
  event_id text primary key,
  evento text not null,
  -- Só os ids que o evento traz (pesquisa §5), para a varredura refazer o que falhou. Sem chave
  -- estrangeira: o item/created chega antes de o item ter dono, e o evento sobrevive ao item/deleted.
  item_id text,
  conta_id text,
  transacao_ids text[],
  recebido_em timestamptz not null default now(),
  processado_em timestamptz,
  tentativas integer not null default 0,
  -- Código, nunca valor nem mensagem do banco.
  erro text
);

alter table public.pluggy_eventos enable row level security;
revoke all on table public.pluggy_eventos from anon, authenticated;

-- A poda (DEC-O-0019): o bruto fica 13 meses, contados no dia de Brasília; o evento, 30 dias.
-- Roda dentro da varredura, pela chave de serviço; o cascade do item não precisa dela.
create function public.pluggy_podar()
returns void
language sql
set search_path = ''
as $$
  delete from public.pluggy_eventos where recebido_em < now() - interval '30 days';
  delete from public.pluggy_transacoes where data < (now() at time zone 'America/Sao_Paulo')::date - interval '13 months';
  delete from public.pluggy_saldos where dia < (now() at time zone 'America/Sao_Paulo')::date - interval '13 months';
  delete from public.pluggy_faturas where vencimento < (now() at time zone 'America/Sao_Paulo')::date - interval '13 months';
$$;

revoke all on function public.pluggy_podar() from public, anon, authenticated;
grant execute on function public.pluggy_podar() to service_role;

-- A varredura das 23h de Brasília (02:00 UTC) pelo padrão "Scheduling Edge Functions" do Supabase:
-- o pg_cron enfileira no pg_net um POST para a pluggy-sincronizar. A URL do projeto e o segredo da
-- varredura moram no Vault (passo humano do T13); sem eles o job falha à vista em
-- cron.job_run_details. O segredo é só da varredura, e não a chave de serviço: enquanto o pedido
-- espera na fila do pg_net, quem entra no banco o lê (aviso da doc do Supabase).
-- 120 s de espera: a varredura responde quando termina, e o pg_net desiste em 2 s por padrão.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('pluggy-varredura', '0 2 * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/pluggy-sincronizar',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-segredo-varredura', (select decrypted_secret from vault.decrypted_secrets where name = 'pluggy_segredo_varredura')
    ),
    timeout_milliseconds := 120000
  );
$job$);
