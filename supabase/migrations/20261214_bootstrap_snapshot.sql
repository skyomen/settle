-- Migração — snapshot do bootstrap no servidor (§8.19, 2026-12-14)
--
-- Cria duas tabelas novas, sem tocar em nenhum dado existente:
--   * `data_versions`: contador monotônico por usuário. Toda escrita que
--     pode mudar os números (edição manual, categorização, meta, cartão,
--     conta fixa, patrimônio, conexão, sync das 17h/manual/ao abrir)
--     incrementa a versão depois de gravar.
--   * `bootstrap_snapshots`: o payload do bootstrap (o que a Home e as
--     demais telas leem) pré-calculado por usuário+mês, com a versão de
--     dados, a versão de formato e a data do cálculo. Abrir o app com
--     snapshot válido passa a custar 2 consultas (sessão + snapshot) em
--     vez de ~16 + recálculo; versão diferente recalcula, grava e serve.
--     Número anterior à última edição/sync nunca é servido.
--
-- COMO APLICAR: rodar este arquivo no editor SQL do painel do Supabase
-- (projeto DB_SETTLE): SQL Editor → New query → colar tudo → Run.
-- Idempotente (IF NOT EXISTS), pode rodar mais de uma vez. NÃO aplicar
-- a partir da VM.
--
-- ANTES de aplicar: o app novo já funciona exatamente como hoje —
-- cálculo direto a cada abertura, sem erro na tela (o código detecta a
-- tabela ausente e cai para o caminho atual). DEPOIS de aplicar: o
-- snapshot passa a valer sozinho, sem novo deploy — a primeira abertura
-- de cada mês recalcula e grava; as seguintes servem o guardado até a
-- próxima edição/sync, e o sync das 17h já deixa o mês corrente (e
-- vizinhos já visitados) recalculado. Nada é guardado no celular.
--
-- Os GRANTs são explícitos porque o app roda com o role restrito
-- `dashboard_app`, que só enxerga as tabelas liberadas uma a uma
-- (ver supabase/least-privilege-role.sql).

CREATE TABLE IF NOT EXISTS "data_versions" (
    "userId" TEXT NOT NULL,
    "version" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_versions_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "bootstrap_snapshots" (
    "userId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "dataVersion" BIGINT NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "computedDate" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bootstrap_snapshots_pkey" PRIMARY KEY ("userId", "month")
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'data_versions_userId_fkey'
    ) THEN
        ALTER TABLE "data_versions"
            ADD CONSTRAINT "data_versions_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "users"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'bootstrap_snapshots_userId_fkey'
    ) THEN
        ALTER TABLE "bootstrap_snapshots"
            ADD CONSTRAINT "bootstrap_snapshots_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "users"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "data_versions" TO dashboard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bootstrap_snapshots" TO dashboard_app;
