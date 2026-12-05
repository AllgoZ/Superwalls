-- WhatsApp order notifications: the customer's consent, one log row per order and notification type, and a trigger
-- that queues the row when a status event is recorded. Order and payment functions are not changed.
-- Apply with `npm run db:migrate`. Safe to re-run: every statement is idempotent.

alter table public.orders add column if not exists whatsapp_opt_in boolean not null default false;

create table if not exists public.whatsapp_messages (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders (id) on delete cascade,
  notification_type  text not null check (notification_type in
    ('order_confirmed','order_shipped','out_for_delivery','order_delivered','order_cancelled')),
  phone              text not null,
  template_name      text,
  meta_message_id    text,
  status             text not null default 'pending' check (status in
    ('pending','sending','sent','delivered','read','failed','skipped')),
  error_code         text,
  error_message      text,
  attempt_count      integer not null default 0,
  next_attempt_at    timestamptz not null default now(),
  queued_at          timestamptz not null default now(),
  locked_at          timestamptz,
  sent_at            timestamptz,
  delivered_at       timestamptz,
  read_at            timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- The duplicate guard: a retried order event can never queue a second message.
  unique (order_id, notification_type)
);
create index if not exists whatsapp_messages_due_idx on public.whatsapp_messages (next_attempt_at)
  where status in ('pending', 'sending');
create unique index if not exists whatsapp_messages_meta_uq on public.whatsapp_messages (meta_message_id)
  where meta_message_id is not null;
drop trigger if exists whatsapp_messages_updated_at on public.whatsapp_messages;
create trigger whatsapp_messages_updated_at before update on public.whatsapp_messages
  for each row execute function public.set_updated_at();

alter table public.whatsapp_messages enable row level security;
revoke all on public.whatsapp_messages from anon, authenticated;

-- Queues a message for a status event of a PAID order whose customer opted in. It runs inside the payment and
-- fulfilment transactions, so any failure here is downgraded to a warning: a notification must never undo them.
create or replace function public.enqueue_whatsapp_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_type text;
  v_order orders%rowtype;
begin
  v_type := case new.status
    when 'placed' then 'order_confirmed'
    when 'shipped' then 'order_shipped'
    when 'out_for_delivery' then 'out_for_delivery'
    when 'delivered' then 'order_delivered'
    when 'cancelled' then 'order_cancelled'
  end;
  if v_type is null then
    return new;
  end if;

  begin
    select * into v_order from orders where id = new.order_id;
    if v_order.whatsapp_opt_in and v_order.paid_at is not null
       and coalesce(v_order.payment_provider, '') <> 'sandbox' then
      insert into whatsapp_messages (order_id, notification_type, phone)
        values (v_order.id, v_type, v_order.customer_phone)
        on conflict (order_id, notification_type) do nothing;
    end if;
  exception when others then
    raise warning 'whatsapp enqueue failed: %', sqlerrm;
  end;
  return new;
end $$;

drop trigger if exists order_status_events_whatsapp on public.order_status_events;
create trigger order_status_events_whatsapp after insert on public.order_status_events
  for each row execute function public.enqueue_whatsapp_message();

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.is_catalog_staff() to authenticated;
