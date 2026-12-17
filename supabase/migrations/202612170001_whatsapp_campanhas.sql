-- Campanhas pelo WhatsApp oficial (modelo de Marketing aprovado na Meta) + descadastro ("SAIR").
-- Aplicar pelo SQL Editor; depois: npx supabase migration repair --status applied 202612170001

-- 1. Descadastro de campanhas: quem responde SAIR/PARAR nunca mais entra em campanha.
alter table public.whatsapp_contacts add column if not exists marketing_opt_out_at timestamptz;

-- 2. Campanhas -------------------------------------------------------------------------------------
create table if not exists public.whatsapp_campaigns(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) default public.current_organization_id(),
  name text not null check(length(trim(name)) between 1 and 160),
  template_name text not null check(template_name ~ '^[a-z0-9_]{1,100}$'),
  template_language text not null default 'pt_BR',
  -- Valores das variáveis do modelo. "{{nome}}" é trocado pelo nome de cada contato na hora do envio.
  variable_values jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check(status in('draft','sending','paused','done','cancelled')),
  consent_confirmed boolean not null default false,
  created_by uuid default auth.uid(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_campaigns_org_idx on public.whatsapp_campaigns(organization_id,created_at desc);

create table if not exists public.whatsapp_campaign_recipients(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) default public.current_organization_id(),
  campaign_id uuid not null references public.whatsapp_campaigns(id) on delete cascade,
  phone text not null check(phone ~ '^[1-9][0-9]{11,14}$'),
  name text,
  status text not null default 'pending' check(status in('pending','sending','sent','failed','skipped')),
  provider_message_id text,
  error_message text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(campaign_id,phone)
);
create index if not exists whatsapp_campaign_recipients_campaign_idx on public.whatsapp_campaign_recipients(campaign_id,status);

-- 3. RLS: só a própria organização; envio e edição para admin/manager (mesmo perfil que envia modelos).
alter table public.whatsapp_campaigns enable row level security;
alter table public.whatsapp_campaign_recipients enable row level security;

drop policy if exists whatsapp_campaigns_read on public.whatsapp_campaigns;
create policy whatsapp_campaigns_read on public.whatsapp_campaigns for select to authenticated using(
  organization_id=public.current_organization_id() and public.current_user_role() in('admin','manager','commercial')
);
drop policy if exists whatsapp_campaigns_write on public.whatsapp_campaigns;
create policy whatsapp_campaigns_write on public.whatsapp_campaigns for all to authenticated using(
  organization_id=public.current_organization_id() and public.current_user_role() in('admin','manager')
) with check(
  organization_id=public.current_organization_id() and public.current_user_role() in('admin','manager')
);

drop policy if exists whatsapp_campaign_recipients_read on public.whatsapp_campaign_recipients;
create policy whatsapp_campaign_recipients_read on public.whatsapp_campaign_recipients for select to authenticated using(
  organization_id=public.current_organization_id() and public.current_user_role() in('admin','manager','commercial')
);
drop policy if exists whatsapp_campaign_recipients_write on public.whatsapp_campaign_recipients;
create policy whatsapp_campaign_recipients_write on public.whatsapp_campaign_recipients for all to authenticated using(
  organization_id=public.current_organization_id() and public.current_user_role() in('admin','manager')
) with check(
  organization_id=public.current_organization_id() and public.current_user_role() in('admin','manager')
  and exists(select 1 from public.whatsapp_campaigns c where c.id=campaign_id and c.organization_id=public.current_organization_id())
);

grant select,insert,update,delete on public.whatsapp_campaigns to authenticated;
grant select,insert,update,delete on public.whatsapp_campaign_recipients to authenticated;

-- 4. Telefones descadastrados (para a campanha pular), sem expor o resto do contato.
create or replace function public.whatsapp_marketing_opt_outs()
returns table(wa_id text) language sql stable security definer set search_path='' as $$
  select c.wa_id from public.whatsapp_contacts c
  where c.organization_id=public.current_organization_id() and c.marketing_opt_out_at is not null
    and public.current_user_role() in('admin','manager','commercial')
$$;
revoke all on function public.whatsapp_marketing_opt_outs() from public,anon;
grant execute on function public.whatsapp_marketing_opt_outs() to authenticated;
