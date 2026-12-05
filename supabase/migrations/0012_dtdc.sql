-- DTDC shipments: one consignment per order, and a way for courier tracking to move a paid order forward.
-- Order, payment and stock functions are not changed. Apply with `npm run db:migrate`. Safe to re-run.

create table if not exists public.shipments (
  id                         uuid primary key default gen_random_uuid(),
  -- One per order: the duplicate guard against booking the same parcel twice.
  order_id                   uuid not null unique references public.orders (id) on delete cascade,
  state                      text not null check (state in ('booking', 'booked', 'failed', 'cancelled')),
  source                     text not null check (source in ('api', 'manual')),
  tracking_number            text,
  booked_at                  timestamptz,
  -- Typed by staff; wins over the courier's date in the customer message.
  expected_delivery          text,
  courier_expected_delivery  text,
  courier_status             text,
  needs_attention            boolean not null default false,
  error_message              text,
  -- DTDC's raw replies (truncated), kept to diagnose an undocumented API.
  booking_response           text,
  tracking_response          text,
  last_checked_at            timestamptz,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);
create unique index if not exists shipments_tracking_uq on public.shipments (tracking_number)
  where tracking_number is not null and state <> 'cancelled';
create index if not exists shipments_due_idx on public.shipments (last_checked_at nulls first) where state = 'booked';
drop trigger if exists shipments_updated_at on public.shipments;
create trigger shipments_updated_at before update on public.shipments
  for each row execute function public.set_updated_at();

alter table public.shipments enable row level security;
revoke all on public.shipments from anon, authenticated;

-- Moves a PAID order forward to what the courier reports. Never backwards, never a cancelled order, and only when
-- the order has a booked consignment. Each step is recorded, so the WhatsApp trigger queues its messages.
create or replace function public.advance_order_from_courier(p_order_id uuid, p_stage text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_order orders%rowtype;
  v_rank constant text[] := array['placed', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered'];
  v_from integer;
  v_to integer;
begin
  if p_stage is null or p_stage not in ('shipped', 'out_for_delivery', 'delivered') then
    raise exception 'VALIDATION:stage' using errcode = 'P0001';
  end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;

  v_from := array_position(v_rank, v_order.order_status);
  v_to := array_position(v_rank, p_stage);
  if v_from is null or v_order.payment_status <> 'paid' or v_to <= v_from
     or not exists (select 1 from shipments where order_id = p_order_id and state = 'booked' and tracking_number is not null) then
    return jsonb_build_object('advanced', false, 'status', v_order.order_status);
  end if;

  for i in v_from + 1 .. v_to loop
    update orders set order_status = v_rank[i] where id = p_order_id;
    insert into order_status_events (order_id, status, note) values (p_order_id, v_rank[i], 'Updated from DTDC tracking');
  end loop;

  -- Already delivered: "it has shipped" arriving afterwards would be wrong. created_at = now() limits this to the
  -- messages queued by this very call.
  if p_stage = 'delivered' then
    update whatsapp_messages set status = 'skipped', error_message = 'Already delivered when DTDC reported this step.'
      where order_id = p_order_id and status = 'pending' and created_at = now()
        and notification_type in ('order_shipped', 'out_for_delivery');
  end if;

  return jsonb_build_object('advanced', true, 'status', p_stage);
end $$;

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
