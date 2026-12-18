-- A hora em que o item entrou (M9; DEC-O-0023). A tentativa de conexão que fica esperando o dono,
-- que venceu sem a resposta dele ou cuja leitura falhou, e não trouxe conta nenhuma 1 hora depois de entrar sai da
-- Pluggy e daqui pela leitura (varredura e webhook, sincronizar.ts); o app mostra "conectando"
-- só dentro dessa hora. O item entra pelo pluggy_registrar_item, e a hora vem do default.
-- Os itens que já existem ficam com a hora desta migração: todos já trouxeram conta.
alter table public.pluggy_itens add column criado_em timestamptz not null default now();
