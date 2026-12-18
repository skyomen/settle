# Settle

**Suas contas, resolvidas.**

App de fluxo de caixa da família: projeta o caixa meses à frente, confere mês a mês o que aconteceu contra o plano e lê contas e cartões pelo Open Finance (Pluggy).

O repositório traz só o sistema. Não vem dado nenhum, nem de exemplo: o app começa vazio e você alimenta com o seu plano, o seu extrato (OFX ou CSV) ou o seu arquivo JSON.

Este guia leva do clone ao app no ar, com login pelo Google e os bancos chegando sozinhos. Faça na ordem: cada passo usa um endereço ou um segredo do anterior.

## O que tem aqui

- `src/`: o app (React, Vite, TypeScript e Tailwind), instalável no celular como PWA.
- `supabase/migrations/`: o banco, com RLS: cada plano pertence ao login que o criou.
- `supabase/functions/`: três funções que falam com a Pluggy: `pluggy-conectar` (abre a conexão), `pluggy-sincronizar` (lê o banco) e `pluggy-webhook` (recebe o aviso da Pluggy).
- `public/` e `pwa/`: ícones, manifesto e service worker.
- `vercel.json`: o build, as rotas do app e o cabeçalho que tira o site dos buscadores.

## 0. O que você precisa

- Node 22 ou mais novo e o Git.
- Contas grátis no GitHub, no Supabase, na Vercel, no Google Cloud (só para o login) e na Pluggy.
- O Supabase CLI roda pelo `npx`, sem instalar: os comandos abaixo usam `npx supabase@3.6.0`.

Guarde os segredos que aparecerem ao longo do guia num arquivo fora do repositório (por exemplo `C:\segredos\settle.env`). Nenhum deles entra no git.

## 1. Clonar e ter o seu repositório

    git clone ENDERECO-DESTE-REPOSITORIO settle
    cd settle

(O endereço aparece no botão **Code** desta página do GitHub.)

Crie um repositório vazio e privado na sua conta do GitHub e aponte o clone para ele:

    git remote set-url origin https://github.com/SEU-USUARIO/settle.git
    git push -u origin master

A Vercel vai publicar a partir desse repositório seu.

## 2. Rodar no computador (modo local)

    npm install
    npm run dev

Abre em http://localhost:8080. No modo local o plano fica guardado no próprio navegador, sem login nem banco. Serve para conhecer o app e para quem quer usar só com extrato importado.

## 3. Supabase: banco e login

1. Crie um projeto no Supabase (região São Paulo). Anote o **Project ref** (o pedaço antes de `.supabase.co`), a **Project URL** e a **Publishable key** (em Project Settings, API).
2. Ligue o CLI ao projeto e aplique as migrações:

        npx supabase@3.6.0 login
        npx supabase@3.6.0 link --project-ref SEU-REF
        npx supabase@3.6.0 db push

   As migrações criam as tabelas do plano e do banco, ligam as extensões `pg_cron` e `pg_net` e agendam a varredura noturna (23h de Brasília).
3. Login com Google:
   - No Google Cloud Console, em APIs e serviços, Credenciais, crie um ID do cliente OAuth do tipo **Aplicativo da Web**. Em URIs de redirecionamento autorizados, ponha `https://SEU-REF.supabase.co/auth/v1/callback`.
   - No Supabase, em Authentication, Sign In / Providers, ligue o **Google** e cole o Client ID e o Client Secret do Google.
   - Em Authentication, URL Configuration: **Site URL** com o endereço do app na Vercel (passo 6; enquanto não tiver, use `http://localhost:8080`) e, em Redirect URLs, o endereço do app e `http://localhost:8080`.
4. Depois do seu primeiro login no app (passo 7), feche o cadastro: em Authentication, desligue **Allow new users to sign up**. Quem já entrou continua entrando; ninguém mais cria plano no seu projeto.

## 4. Pluggy: a aplicação e o webhook

1. No Dashboard da Pluggy, em Applications, crie uma aplicação. Anote o **Client ID**, o **Client Secret** e o dia em que gerou o segredo (formato `AAAA-MM-DD`). O segredo tem validade: o app avisa nas Configurações quando estiver perto de vencer, e aí você gera outro e troca nos segredos das funções.
2. O app conecta os bancos pelo **Meu Pluggy**: cada pessoa da família conecta os bancos dela no Meu Pluggy, pelo Open Finance, e depois autoriza o Settle a ler. Confira no Dashboard que o conector MeuPluggy aparece para a sua aplicação.
3. Em Webhooks, cadastre `https://SEU-REF.supabase.co/functions/v1/pluggy-webhook` com o evento **all** e gere o **signing secret**. No plano grátis o aviso pode não chegar sempre; a varredura das 23h e o botão de atualizar do app cobrem a falta.

## 5. Funções do Supabase e segredos

1. Abra `supabase/functions/_shared/cors.ts` e troque `https://seu-app.vercel.app` em `ORIGEM_DO_APP` pelo endereço do seu app (passo 6). É a origem que as funções aceitam e o endereço para onde a conexão com o banco volta. Faça commit.
2. No seu arquivo de segredos, fora do repositório, deixe estas linhas:

        PLUGGY_API_URL=https://api.pluggy.ai
        PLUGGY_CLIENT_ID=...
        PLUGGY_CLIENT_SECRET=...
        PLUGGY_CLIENT_SECRET_GERADO_EM=AAAA-MM-DD
        PLUGGY_WEBHOOK_SEGREDO=...
        PLUGGY_SEGREDO_VARREDURA=...

   `PLUGGY_SEGREDO_VARREDURA` é um texto longo e aleatório que você inventa (30 caracteres ou mais). O Supabase já entrega `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` às funções.
3. Grave os segredos e publique as três funções:

        npx supabase@3.6.0 secrets set --env-file C:\segredos\settle.env
        npx supabase@3.6.0 functions deploy pluggy-conectar pluggy-sincronizar pluggy-webhook --no-verify-jwt

   As três conferem quem chama por conta própria: o login do app, a assinatura da Pluggy ou o segredo da varredura.
4. A varredura noturna lê dois valores do **Vault** do banco. No Supabase, em SQL Editor, rode (com os seus valores):

        select vault.create_secret('https://SEU-REF.supabase.co', 'project_url');
        select vault.create_secret('O-MESMO-PLUGGY_SEGREDO_VARREDURA', 'pluggy_segredo_varredura');

   Sem eles o job `pluggy-varredura` falha à vista em `cron.job_run_details`, sem efeito nenhum.

## 6. Vercel: o app no ar

1. Na Vercel, importe o seu repositório. O `vercel.json` já diz o build (`npm run build:nuvem`) e a pasta (`dist-nuvem`).
2. Em Environment Variables, ponha `VITE_SUPABASE_URL` (a Project URL) e `VITE_SUPABASE_PUBLISHABLE_KEY` (a Publishable key).
3. Publique. Com o endereço do app em mãos, volte e confira três lugares: o Site URL e o Redirect URL do Supabase (passo 3), o `ORIGEM_DO_APP` do `cors.ts` com as funções publicadas de novo (passo 5) e as variáveis da Vercel.

Para rodar o modo nuvem no computador, crie `.env.nuvem.local` na raiz com as mesmas duas variáveis e use `npm run dev:nuvem`. Esse arquivo nunca entra no git.

## 7. Primeiro uso

1. Abra o app e entre com o Google. Feche o cadastro (passo 3.4).
2. Monte o plano: contas, cartões, entradas e saídas fixas, budgets e categorias. Se você já tem um plano em JSON, traga em Configurações, Importar e exportar, Importar JSON.
3. Em Configurações, Conexões com os bancos, toque em **Conectar meus bancos** e autorize o Meu Pluggy. Para outra pessoa da família, use **Mandar link**: ela conecta os bancos dela pelo celular dela.
4. Em Configurações, **Contas do banco**, diga para onde vai cada conta e cada cartão que chegou (o próximo passo).

## 8. Macetes para bater a conta

- **Ligue tudo o que chegou.** Em Contas do banco, cada conta e cada cartão do banco vai para uma conta ou um cartão do plano. "Não acompanhar esta conta" deixa aquela conta do plano parada no último saldo informado: só use para o que não entra no plano.
- **Investimento soma as partes.** A corretora costuma chegar em pedaços: os investimentos e uma ou mais contas correntes. Ligue os investimentos na conta de investimento do plano e cada conta corrente da mesma corretora em "NOME DA CONTA, só o saldo". O app soma tudo no mesmo lugar e não traz as transações dessas contas.
- **Valor líquido.** A Pluggy manda os investimentos já descontado o imposto de renda; a tela da corretora pode mostrar o bruto. Alguns títulos, como os do Tesouro Direto, podem não vir pelo Meu Pluggy: se a corretora mostra e o app não, crie uma conta de investimento manual para eles.
- **Cartão se confere pela fatura.** O "saldo" que a Pluggy dá para o cartão é o limite usado, não a fatura. O app compara fatura com fatura.
- **Comece pelo saldo de hoje.** Informe o saldo de cada conta no Patrimônio. Com tudo ligado, o app bate o ponto com os bancos todo dia: diferença de centavos vira um ajuste automático, e diferença maior aparece para você olhar.
- **Ensine as lojas uma vez.** Em Regras do banco, **Exportar para o pente fino** baixa seis meses de transações. Classifique e traga de volta em **Importar regras** um JSON assim: `{"formato": "outliers-regras", "versao": 1, "regras": [{"padrao": "TEXTO DO BANCO", "direcao": "saida", "categoria": "UMA CATEGORIA DO SEU PLANO"}]}`. O padrão casa por palavra inteira, sem números nem acentos. Corrigir a categoria de uma compra que o banco trouxe também ensina a regra.
- **Confira a Classificação automática.** O Início mostra quantas compras do banco esperam você: as sem categoria ("o que é?") e as que o app pôs num budget sozinho. "Está tudo certo" confirma de uma vez; escolher outro budget ou "Sem budget" ensina a loja.
- **Pix de quem.** Quando cai um Pix de alguém da família, o app pergunta de quem é; a resposta fica valendo para os próximos.
- **Feche o mês.** "Fechar mês" no Início compara com o saldo real e trava o mês: mês fechado não muda mais.

## 9. Manutenção

- O consentimento do Open Finance e o segredo da Pluggy vencem. O app avisa 15 dias antes em **Renovar as conexões**.
- Os bancos chegam pelo aviso da Pluggy e pela varredura das 23h; o botão de atualizar do app lê na hora, no máximo uma vez a cada 5 minutos.
- Guarde uma cópia do plano de tempos em tempos em Configurações, Importar e exportar.

## Quando algo não funciona

- **Erro de CORS ou a conexão com o banco não volta para o app:** o `ORIGEM_DO_APP` do `cors.ts` não é o endereço do app, ou as funções não foram publicadas de novo depois da troca.
- **O login volta para o localhost ou para outro endereço:** confira o Site URL e os Redirect URLs do Supabase.
- **O banco nunca atualiza sozinho:** confira os dois valores do Vault e veja `cron.job_run_details`.
- **O webhook responde 401:** o `PLUGGY_WEBHOOK_SEGREDO` não é o signing secret do Dashboard.
- **A conexão falha com o segredo vencido:** gere outro Client Secret, troque `PLUGGY_CLIENT_SECRET` e `PLUGGY_CLIENT_SECRET_GERADO_EM` e rode o `secrets set` de novo.
