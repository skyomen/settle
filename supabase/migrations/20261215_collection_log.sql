-- Migração — acompanhamento do horário da coleta da fonte (§8.20, 2026-12-15)
--
-- O sync diário do app mudou das 17h para as 12h (America/Sao_Paulo),
-- para copiar logo depois da coleta diária da fonte Open Finance
-- (fim da manhã) e trazer o dia anterior completo. Para saber se 12h
-- tem margem suficiente, cada sync registra uma observação na própria
-- conexão: quando o app sincronizou, qual era a hora da coleta na
-- fonte (sourceUpdatedAt) e o gatilho (cron/app/webhook).
--
-- COMO APLICAR: rodar no editor SQL do painel do Supabase (projeto
-- DB_SETTLE): SQL Editor → New query → colar tudo → Run.
-- Idempotente, pode rodar mais de uma vez. NÃO aplicar da VM.
--
-- ANTES de aplicar: o app funciona igual; o registro é best-effort
-- (coluna ausente = não grava, sem erro) e a observação também sai
-- numa linha de log estruturado [coleta-fonte]. DEPOIS: o histórico
-- (últimas 60 observações por conexão) fica durável no banco.
-- Nenhum dado financeiro novo, nada no celular.

ALTER TABLE "pluggy_items" ADD COLUMN IF NOT EXISTS "collectionLog" JSONB;
