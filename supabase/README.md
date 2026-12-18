# Banco local do Settle

Pela CLI fixada, nas portas 554xx (api 55421, db 55422, studio 55423), para não colidir com outros projetos:

    npx supabase@3.6.0 db start           # sobe o Postgres local
    npx supabase@3.6.0 db reset           # reaplica as migrações do zero
    npx supabase@3.6.0 test db            # testes pgTAP de supabase/tests
    npm run test:integracao               # o app (ArmazenamentoNuvem) contra este banco: RLS, salvar_plano, realtime
    npx supabase@3.6.0 stop --no-backup   # no fim; sem --no-backup fica o volume supabase_db_outliers

## Pluggy (Fase 4)

As Edge Functions em `functions/` falam com a Pluggy por `fetch`. No local, falam com o servidor
Pluggy falso de `tests/pluggy-falso/` (fixtures inventadas, porta 55490):

    npx supabase@3.6.0 start              # o stack inteiro, com o Edge Runtime
    npx supabase@3.6.0 functions serve --env-file supabase/tests/pluggy-falso/variaveis-de-teste.txt
    npm run test:integracao               # sobe o falso na 55490 sozinho e chama as duas funções

O `pluggy-webhook` confere a assinatura com `PLUGGY_WEBHOOK_SEGREDO`; a varredura das 23h é a
`pluggy-sincronizar` chamada pelo job `pluggy-varredura` do pg_cron (02:00 UTC) com o cabeçalho
`x-segredo-varredura`, igual a `PLUGGY_SEGREDO_VARREDURA`. O job lê a URL e o segredo dos nomes
`project_url` e `pluggy_segredo_varredura` do Vault; no local eles não existem e o job falha à
vista em `cron.job_run_details`, sem efeito.

As peças de `functions/_shared/` e o servidor falso rodam também no `npm test` (vitest no Node).
O `npm run typecheck` só olha `src`; os tipos da função, com os globais do Deno, passam no
`npm run typecheck:funcoes` (`deno check` pelo npx, sem instalar nada no repo).
O Kong local responde o preflight de CORS sozinho, com `*`; a origem exata é provada no teste de
unidade de `functions/_shared/cors.ts`.
