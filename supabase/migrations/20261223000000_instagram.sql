begin;
create table public.rbk_ig_contas (
 cliente text primary key, conta text unique not null, usuario text not null,
 segredo text not null, validade timestamptz not null
);
create table public.rbk_ig_tickets (
 chave uuid primary key default gen_random_uuid(), cliente text,
 validade timestamptz not null default now()+interval '2 minutes'
);
alter table public.rbk_ig_contas enable row level security;
alter table public.rbk_ig_tickets enable row level security;
revoke all on public.rbk_ig_contas,public.rbk_ig_tickets from public,anon,authenticated;
grant all on public.rbk_ig_contas,public.rbk_ig_tickets to service_role;
grant select(cliente,conta,usuario,validade) on public.rbk_ig_contas to authenticated;
create policy equipe on public.rbk_ig_contas for select to authenticated using
 ((select auth.jwt())->'app_metadata'->>'central_rbk'='true');

alter table public.rbk_aprovacoes add column ig jsonb, add column fase text, add column processamento jsonb;
grant select,update on public.rbk_aprovacoes,public."RBK DADOS" to service_role;
alter function public.rbk_revisar(text,text,text) rename to rbk_revisar_interno;
revoke all on function public.rbk_revisar_interno(text,text,text) from anon,authenticated,public;
create function public.rbk_revisar(token text, decisao text default null, nota text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare resposta jsonb; agenda jsonb;
begin
 resposta:=public.rbk_revisar_interno(token,decisao,nota);
 if resposta is null then return null; end if;
 select ig into agenda from public.rbk_aprovacoes where chave=encode(sha256(convert_to(token,'UTF8')),'hex');
 if agenda is null then return resposta; end if;
 return resposta||jsonb_build_object('agenda',jsonb_build_object('usuario',agenda->>'usuario','quando',agenda->>'quando'));
end $$;
revoke all on function public.rbk_revisar(text,text,text) from public,authenticated;
grant execute on function public.rbk_revisar(text,text,text) to anon;
create function rbk_limpeza.instagram() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.fase='Enviando' and new.fase is not distinct from old.fase and
    (new.chave<>old.chave or new.estado<>old.estado) then raise exception 'Envio em curso'; end if;
  if old.chave=new.chave then
   if new.estado='Revogado' then new.fase=null; new.ig=null;
   elsif old.estado='Aguardando aprovação' and new.estado<>old.estado and old.ig is not null then
    if new.estado='Aprovado' then
     new.fase=case when (old.ig->>'quando')::timestamptz>now() then 'Agendado' else 'Horário vencido' end;
    else new.fase=null; new.ig=null; end if;
   end if;
   return new;
  end if;
 end if;
 new.fase=null; new.processamento=null;
 if new.ig is not null then
  if not exists(select from public.rbk_ig_contas where cliente=new.cliente and conta=new.ig->>'conta' and usuario=new.ig->>'usuario'
      and validade>(new.ig->>'quando')::timestamptz)
    or (new.ig->>'quando')::timestamptz<=now()
    or to_char((new.ig->>'quando')::timestamptz at time zone 'America/Sao_Paulo','YYYY-MM-DD')<>new.dia
    or length(new.legenda)>2200 then raise exception 'Confira a conta e a data'; end if;
  new.fase='Aguardando aprovação';
 end if;
 return new;
end $$;
create trigger rbk_ig before insert or update on public.rbk_aprovacoes for each row execute function rbk_limpeza.instagram();

create function public.rbk_ig_finalizar(versao text, postagem text) returns void language plpgsql security definer set search_path='' as $$
declare alvo text;
begin
 update public.rbk_aprovacoes set fase='Publicado',processamento=jsonb_build_object('post',postagem)
 where chave=versao and fase='Enviando' returning item into alvo;
 if alvo is null then raise exception 'Versão indisponível'; end if;
 update public."RBK DADOS" set dados=dados||'{"status":"publicado"}'::jsonb,atualizado=now()
 where colecao='itens' and id=alvo;
end $$;
revoke all on function public.rbk_ig_finalizar(text,text) from public,anon,authenticated;
grant execute on function public.rbk_ig_finalizar(text,text) to service_role;

create function rbk_limpeza.disparar_ig() returns void language plpgsql set search_path='' as $$
declare ticket uuid;
begin
 delete from public.rbk_ig_tickets where validade<now();
 if exists(select from public.rbk_aprovacoes where fase in ('Agendado','Preparando')
  and (ig->>'quando')::timestamptz<=now()+interval '5 minutes')
  or (extract(minute from now())=0 and (exists(select from storage.objects where bucket_id='anexos' and name like 'instagram/%')
   or exists(select from public.rbk_ig_contas where validade between now() and now()+interval '10 days'))) then
  insert into public.rbk_ig_tickets default values returning chave into ticket;
  perform net.http_post('https://central-rbk.vercel.app/api/instagram?acao=fila',jsonb_build_object('ticket',ticket),timeout_milliseconds:=55000);
 end if;
end $$;
select cron.schedule('rbk-instagram','* * * * *','select rbk_limpeza.disparar_ig()');
commit;
