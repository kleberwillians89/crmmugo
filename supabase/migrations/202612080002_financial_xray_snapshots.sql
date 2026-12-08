-- Raio-X financeiro: uma "foto" (JSON) por carga, lida pela aba Financeiro > Raio-X e previsão.
-- Só administradores da organização leem, gravam ou apagam. Os dados não ficam no repositório.
create table if not exists public.financial_xray_snapshots(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_organization_id() references public.organizations(id),
  data jsonb not null check (data->>'kind' = 'mugo-raio-x'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id)
);
create index if not exists financial_xray_snapshots_org_created on public.financial_xray_snapshots(organization_id, created_at desc);
alter table public.financial_xray_snapshots enable row level security;
drop policy if exists financial_xray_snapshots_admin on public.financial_xray_snapshots;
create policy financial_xray_snapshots_admin on public.financial_xray_snapshots for all to authenticated
  using (organization_id = public.current_organization_id() and public.is_admin())
  with check (organization_id = public.current_organization_id() and public.is_admin());
revoke all on public.financial_xray_snapshots from anon;
grant select, insert, delete on public.financial_xray_snapshots to authenticated;
