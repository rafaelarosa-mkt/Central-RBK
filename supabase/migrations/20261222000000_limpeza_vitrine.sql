begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create schema rbk_limpeza;
revoke all on schema rbk_limpeza from public,anon,authenticated;
create table rbk_limpeza.fila(id uuid primary key, limite timestamptz not null);
alter table rbk_limpeza.fila enable row level security;

create function rbk_limpeza.registrar(ms jsonb, aprovado boolean) returns void
language sql security definer set search_path='' as $$
insert into rbk_limpeza.fila
select o.id, case when aprovado then now() else o.created_at+interval '48 hours' end
from storage.objects o where o.bucket_id='anexos'
and o.name ~ '^(vitrine/|[0-9]{13}-)[0-9a-f-]{36}[.](mp4|jpeg|png|webp)$'
and exists(select from jsonb_array_elements(ms) m where split_part(m->>'url','?',1)='https://tbwtafqviaptcxcnmsey.supabase.co/storage/v1/object/sign/anexos/'||o.name)
on conflict(id) do update set limite=least(excluded.limite,rbk_limpeza.fila.limite);
$$;
select rbk_limpeza.registrar(midias,estado='Aprovado') from public.rbk_aprovacoes;
create function rbk_limpeza.capturar() returns trigger language plpgsql security definer set search_path='' as $$
begin
if tg_op='UPDATE' and old.estado=new.estado and old.midias=new.midias then return null; end if;
perform rbk_limpeza.registrar(new.midias,new.estado='Aprovado');
return null;
end $$;
create trigger rbk_midia after insert or update of midias,estado on public.rbk_aprovacoes
for each row when (new.estado in ('Aguardando aprovação','Aprovado')) execute function rbk_limpeza.capturar();

create function rbk_limpeza.elegivel(obj uuid, caminho text, criado timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
select (exists(select from rbk_limpeza.fila where id=obj and limite<=now())
or (caminho ~ '^vitrine/[0-9a-f-]{36}[.](mp4|jpeg|png|webp)$' and criado<=now()-interval '48 hours'))
and not exists(select from public."RBK DADOS" where strpos(dados::text,caminho)>0)
$$;
revoke all on all functions in schema rbk_limpeza from public,anon,authenticated;
grant execute on function rbk_limpeza.elegivel(uuid,text,timestamptz) to anon;
create policy rbk_somente_remocao on storage.objects for select to anon using
(bucket_id='anexos' and storage.allow_only_operation('storage.object.delete') and rbk_limpeza.elegivel(id,name,created_at));
create policy rbk_remover_vencidos on storage.objects for delete to anon using
(bucket_id='anexos' and storage.allow_only_operation('storage.object.delete') and rbk_limpeza.elegivel(id,name,created_at));

create function rbk_limpeza.executar() returns void language plpgsql set search_path='' as $$
begin
delete from rbk_limpeza.fila f where not exists(select from storage.objects where id=f.id);
perform net.http_delete('https://tbwtafqviaptcxcnmsey.supabase.co/storage/v1/object/anexos/'||o.name,
headers:=jsonb_build_object('apikey','sb_publishable_Cwe6oDwYmlaA6iJ0EiUHsw_25fIjBOS'),timeout_milliseconds:=15000)
from storage.objects o where bucket_id='anexos' and rbk_limpeza.elegivel(o.id,o.name,o.created_at)
order by o.created_at limit 100;
end $$;
select cron.schedule('rbk-limpeza-vitrine','* * * * *','select rbk_limpeza.executar()');
commit;
