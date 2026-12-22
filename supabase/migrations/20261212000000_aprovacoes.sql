begin;
create table public.rbk_aprovacoes (
  item text primary key,
  chave text unique not null check (chave ~ '^[0-9a-f]{64}$'),
  cliente text not null,
  titulo text not null,
  dia text not null,
  legenda text not null check (length(legenda)<=5000),
  midias jsonb not null check (jsonb_array_length(midias) between 1 and 10),
  expira timestamptz not null default now()+interval '47 hours',
  estado text not null default 'Aguardando aprovação' check (estado in ('Aguardando aprovação','Aprovado','Ajustes solicitados','Reprovado','Revogado')),
  comentario text not null default '',
  respondido timestamptz,
  consultas int not null default 0
);
alter table public.rbk_aprovacoes enable row level security;
revoke all on public.rbk_aprovacoes from public,anon,authenticated;
grant select,insert,update,delete on public.rbk_aprovacoes to authenticated;
create policy equipe on public.rbk_aprovacoes for all to authenticated
using ((select auth.jwt())->'app_metadata'->>'central_rbk'='true')
with check ((select auth.jwt())->'app_metadata'->>'central_rbk'='true');

create function public.rbk_revisar(token text, decisao text default null, nota text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.rbk_aprovacoes; d jsonb;
begin
  if token is null or token !~ '^[0-9a-f]{64}$' or nota is null or length(nota)>1500 then return null; end if;
  if decisao is not null and (decisao not in ('Aprovado','Ajustes solicitados','Reprovado') or
    (decisao <> 'Aprovado' and btrim(nota)='')) then return null; end if;
  update public.rbk_aprovacoes set consultas=consultas+1,
    estado=coalesce(decisao,estado),
    comentario=case when decisao is null then comentario else btrim(nota) end,
    respondido=case when decisao is null then respondido else now() end
  where chave=encode(sha256(convert_to(token,'UTF8')),'hex') and expira>now()
    and estado <> 'Revogado' and consultas<200
    and (decisao is null or estado='Aguardando aprovação')
  returning * into r;
  if not found then return null; end if;
  select dados into d from public."RBK DADOS" where colecao='itens' and id=r.item and dados->>'clientId'=r.cliente
    and coalesce(dados->>'titulo','')=r.titulo and coalesce(dados->>'dataPost','')=r.dia;
  if not found then return null; end if;
  return jsonb_build_object('titulo',d->>'titulo','data',d->>'dataPost','legenda',r.legenda,'midias',r.midias,'estado',r.estado);
end $$;
revoke all on function public.rbk_revisar(text,text,text) from public;
grant execute on function public.rbk_revisar(text,text,text) to anon;

create function public.rbk_invalidar_revisao() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.colecao='itens' then
    if tg_op='DELETE' then delete from public.rbk_aprovacoes where item=old.id;
    elsif (old.dados->'titulo',old.dados->'dataPost',old.dados->'clientId',old.dados->'tipo')
      is distinct from (new.dados->'titulo',new.dados->'dataPost',new.dados->'clientId',new.dados->'tipo') then
      delete from public.rbk_aprovacoes where item=old.id;
    end if;
  end if;
  return null;
end $$;
create trigger invalidar_revisao after update or delete on public."RBK DADOS"
for each row execute function public.rbk_invalidar_revisao();
commit;
