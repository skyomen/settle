-- Settle 2.0: apagar as tabelas do Settle antigo (Next/Prisma).
-- RODAR SOMENTE depois de: backup verificado em
-- ~/workspace/backups/settle-pre-2.0-2026-12-17/ E migrations novas
-- (supabase/migrations/*.sql) aplicadas e conferidas no DB_SETTLE.
-- As tabelas novas (planos, pluggy_itens, etc.) nao sao tocadas.
begin;
drop table if exists public.bootstrap_snapshots cascade;
drop table if exists public.data_versions cascade;
drop table if exists public.investment_positions cascade;
drop table if exists public.pluggy_items cascade;
drop table if exists public.sessions cascade;
drop table if exists public.suggestion_resolutions cascade;
drop table if exists public.tx_flags cascade;
drop table if exists public.tx_overrides cascade;
drop table if exists public.transactions cascade;
drop table if exists public.installments cascade;
drop table if exists public.fixed_bill_payments cascade;
drop table if exists public.deleted_fixed_bills cascade;
drop table if exists public.fixed_bills cascade;
drop table if exists public.category_goals cascade;
drop table if exists public.categories cascade;
drop table if exists public.physical_assets cascade;
drop table if exists public.recurrence_rules cascade;
drop table if exists public.revenues cascade;
drop table if exists public.cards cascade;
drop table if exists public.accounts cascade;
drop table if exists public.users cascade;
commit;
