# Settle 2.0 — ordem do corte (17/12/2026)

Backup verificado: ~/workspace/backups/settle-pre-2.0-2026-12-17/ (codigo + 21 tabelas/624 linhas).

## Antes do push na main (senao producao cai em modo local, sem login/banco)
1. Supabase DB_SETTLE (ref iqhjesrflaapipbvktuj): aplicar supabase/migrations/*.sql na ordem (SQL Editor ou `npx supabase@3.6.0 db push` apos link). Conferir as 10 tabelas novas com RLS.
2. Google Cloud: OAuth Web com redirect https://iqhjesrflaapipbvktuj.supabase.co/auth/v1/callback; colar Client ID/Secret em Supabase > Authentication > Providers > Google. Site URL e Redirect URLs: https://dashboard-settle-meyksons-projects.vercel.app
3. Pluggy Dashboard: conferir aplicacao + conector MeuPluggy; webhook https://iqhjesrflaapipbvktuj.supabase.co/functions/v1/pluggy-webhook evento all; guardar signing secret.
4. Supabase > Edge Functions > Secrets: PLUGGY_API_URL, PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_CLIENT_SECRET_GERADO_EM, PLUGGY_WEBHOOK_SEGREDO, PLUGGY_SEGREDO_VARREDURA (inventado, 30+ chars). Publicar as 3 funcoes (pluggy-conectar, pluggy-sincronizar, pluggy-webhook) com --no-verify-jwt.
5. Supabase SQL Editor (Vault): vault.create_secret project_url e pluggy_segredo_varredura (mesmo valor do passo 4).
6. Vercel dashboard-settle > Environment Variables: VITE_SUPABASE_URL=https://iqhjesrflaapipbvktuj.supabase.co e VITE_SUPABASE_PUBLISHABLE_KEY (Supabase > Project Settings > API). Trocar framework preset de Next.js para Vite/Other (vercel.json ja forca build:nuvem/dist-nuvem).

## Corte
7. Push do conteudo de ~/workspace/settle-2.0/ para skyomen/dashboard-financeiro main (git push real; o conector push_files nao deleta arquivos antigos nem sobe binarios — icones PNG/ICO). Deploy de producao na Vercel; conferir READY e o endereco servindo o novo app.
8. Primeiro login Google do Meykson; fechar cadastro (Authentication > desligar Allow new users to sign up); na primeira tela apos o login (sem criar conta e sem passo a passo), importar o plano inicial `~/workspace/backups/settle-pre-2.0-2026-12-17/dados-outliers-inicial.json` pelo botao "Importar meu plano" (enviado por ele em 17/12, validado no validador do app: mesZero ago/2026, 62 meses, 80 linhas, 158 avulsas, 7 cartoes, 3 contas; NUNCA commitar esse arquivo — o repo e publico); conferir os numeros na tela; so entao conectar bancos via MeuPluggy em Configuracoes.
9. So entao rodar migracao/02-apagar-tabelas-antigas.sql no SQL Editor e remover env vars antigas da Vercel (APP_PASSWORD_HASH, CRON_SECRET, DATABASE_URL, FINANCE_PROVIDER, PLUGGY_*, SESSION_SECRET).
