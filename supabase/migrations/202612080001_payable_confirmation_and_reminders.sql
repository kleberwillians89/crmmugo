alter table public.expense_installments
  add column if not exists confirmed_for_payment_at timestamptz;

create table if not exists public.payable_reminder_subscriptions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  team_member_id uuid not null references public.team_members(id) on delete cascade,
  conversation_id uuid not null references public.whatsapp_conversations(id) on delete cascade,
  primary key (organization_id, team_member_id)
);

alter table public.payable_reminder_subscriptions enable row level security;
revoke all on public.payable_reminder_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.payable_reminder_subscriptions to service_role;
