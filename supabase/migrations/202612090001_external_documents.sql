begin;
create table public.document_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index document_categories_name_unique on public.document_categories(lower(name));
insert into public.document_categories(name) values ('Comprovante'),('Recibos'),('Informativo'),('Holerite');
alter table public.document_categories enable row level security;
create policy categories_read on public.document_categories for select to authenticated using (
  public.is_receipts_admin() or exists(select 1 from public.employees where user_id=auth.uid() and active)
);
revoke all on public.document_categories from anon,authenticated;
grant select on public.document_categories to authenticated;
grant all on public.document_categories to service_role;

alter table public.receipts drop constraint receipts_kind_check;
alter table public.receipts add constraint receipts_kind_check check(kind in ('participation','benefits','external'));
alter table public.receipts alter column amount_cents drop not null;
alter table public.receipts add column category_id uuid references public.document_categories(id);
alter table public.receipts add column document_title text;
alter table public.receipts add constraint receipts_document_metadata_check check (
  (kind='external' and category_id is not null and document_title is not null and char_length(trim(document_title)) between 1 and 180 and amount_cents is null)
  or (kind<>'external' and amount_cents is not null and category_id is null and document_title is null)
);

-- External documents acknowledge the document, without asserting payment of a value.
create function public.external_document_declaration() returns text language sql immutable set search_path='' as $$
  select 'Declaro que li e conferi este documento e confirmo seu recebimento. Confirmo meu CPF e a data e hora apresentadas para registrar minha assinatura.'::text;
$$;
revoke all on function public.external_document_declaration() from public,anon,authenticated;
create or replace function public.prepare_receipt_signature(p_receipt_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.receipts; result jsonb;
begin
  select * into r from public.receipts where id=p_receipt_id and status='sent' for update;
  if not found then raise exception 'Documento indisponível.'; end if;
  result := public.prepare_receipt_signature_internal(p_receipt_id);
  if r.kind='external' then result := result || jsonb_build_object('declaration',public.external_document_declaration()); end if;
  return result;
end; $$;
create or replace function public.sign_receipt(p_receipt_id uuid,p_token uuid,p_cpf text,p_consent boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.receipts; result jsonb;
begin
  select * into r from public.receipts where id=p_receipt_id and status='sent' for update;
  if not found then raise exception 'Documento indisponível.'; end if;
  result := public.sign_receipt_internal(p_receipt_id,p_token,p_cpf,p_consent);
  if r.kind='external' and result ? 'signed_at' then
    update public.receipt_signatures set declaration=public.external_document_declaration(),declaration_version='external-1' where receipt_id=p_receipt_id;
  end if;
  return result;
end; $$;
commit;
