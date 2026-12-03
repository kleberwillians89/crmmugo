-- Cofrinhos (reservas e metas com onde o dinheiro está e quanto rende), "guardar primeiro",
-- perfil Contador (só leitura, só Mugô) e novos lançamentos pelo WhatsApp interno.
-- Aplicar pelo SQL Editor; depois: npx supabase migration repair --status applied 202612030002

-- 1. Cofrinhos ---------------------------------------------------------------------------------
alter table public.financial_goals add column if not exists kind text not null default 'goal';
alter table public.financial_goals add column if not exists institution text;
alter table public.financial_goals add column if not exists product text;
alter table public.financial_goals add column if not exists liquidity text not null default 'daily';
alter table public.financial_goals add column if not exists cdi_percentage numeric(6,2);
alter table public.financial_goals add column if not exists maturity_date date;
alter table public.financial_goals add column if not exists is_default_reserve boolean not null default false;
alter table public.financial_goals add column if not exists notes text;
alter table public.financial_goals drop constraint if exists financial_goals_kind_check;
alter table public.financial_goals add constraint financial_goals_kind_check check(kind in('emergency','goal','investment')) not valid;
alter table public.financial_goals drop constraint if exists financial_goals_liquidity_check;
alter table public.financial_goals add constraint financial_goals_liquidity_check check(liquidity in('daily','at_maturity','other')) not valid;
alter table public.financial_goals drop constraint if exists financial_goals_cdi_check;
alter table public.financial_goals add constraint financial_goals_cdi_check check(cdi_percentage is null or (cdi_percentage>=0 and cdi_percentage<=300)) not valid;
-- Um único cofrinho padrão por escopo: é para ele que vai a sugestão de "guardar X%" ao receber.
create unique index if not exists financial_goals_default_reserve_uidx on public.financial_goals(organization_id,scope) where is_default_reserve and status='active';

-- Movimentos: aporte (+), retirada (-) e rendimento (+), sempre com origem registrada.
alter table public.financial_goal_movements drop constraint if exists financial_goal_movements_source_type_check;
alter table public.financial_goal_movements add constraint financial_goal_movements_source_type_check check(source_type in('manual','freelance_cash','financial_account','receipt','yield','withdrawal','whatsapp')) not valid;
alter table public.financial_goal_movements drop constraint if exists financial_goal_movements_amount_nonzero;
alter table public.financial_goal_movements add constraint financial_goal_movements_amount_nonzero check(amount<>0) not valid;

-- Percentual de "guardar primeiro" (antes fixo em 10% no código).
alter table public.organization_settings add column if not exists reserve_percentage numeric(5,2) not null default 10;
alter table public.organization_settings drop constraint if exists organization_settings_reserve_percentage_check;
alter table public.organization_settings add constraint organization_settings_reserve_percentage_check check(reserve_percentage>=0 and reserve_percentage<=100) not valid;

create or replace function public.register_goal_movement_v2(p_goal_id uuid,p_amount numeric,p_occurred_on date,p_notes text,p_idempotency_key text,p_source_type text default 'manual',p_source_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare movement_id uuid;goal_scope text;balance numeric;
begin
  if not public.has_financial_permission('finance.manage_goals') then raise exception 'Sem permissão para movimentar cofrinhos.';end if;
  if coalesce(public.current_user_role(),'')='accountant' then raise exception 'Perfil Contador é só leitura.';end if;
  if p_amount is null or p_amount=0 then raise exception 'Informe um valor diferente de zero.';end if;
  if p_source_type not in('manual','receipt','yield','withdrawal','freelance_cash','financial_account') then raise exception 'Origem de movimento inválida.';end if;
  if (p_source_type='withdrawal')<>(p_amount<0) then raise exception 'Retirada deve ter valor negativo e só retirada pode ser negativa.';end if;
  select scope into goal_scope from public.financial_goals where id=p_goal_id and organization_id=public.current_organization_id();
  if not found or not public.can_view_financial_scope(goal_scope) then raise exception 'Cofrinho não encontrado.';end if;
  if p_amount<0 then
    select coalesce(sum(amount),0) into balance from public.financial_goal_movements where goal_id=p_goal_id and organization_id=public.current_organization_id();
    if balance+p_amount<0 then raise exception 'A retirada é maior que o saldo do cofrinho.';end if;
  end if;
  insert into public.financial_goal_movements(organization_id,goal_id,amount,occurred_on,competence,source_type,source_id,notes,idempotency_key,created_by)
  values(public.current_organization_id(),p_goal_id,p_amount,p_occurred_on,date_trunc('month',p_occurred_on)::date,p_source_type,p_source_id,p_notes,p_idempotency_key,auth.uid())
  on conflict(organization_id,idempotency_key) do update set notes=excluded.notes returning id into movement_id;
  return movement_id;
end$$;
revoke all on function public.register_goal_movement_v2(uuid,numeric,date,text,text,text,uuid) from public,anon;
grant execute on function public.register_goal_movement_v2(uuid,numeric,date,text,text,text,uuid) to authenticated;

-- 2. WhatsApp interno: aporte em cofrinho também passa por confirmação explícita ("sim").
alter table public.financial_command_confirmations drop constraint if exists financial_command_action_type_check;
alter table public.financial_command_confirmations add constraint financial_command_action_type_check check(action_type in('expense','receipt','freelance_income','goal_contribution')) not valid;

-- 3. Perfil Contador ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check(role in('admin','manager','finance','commercial','operations','viewer','accountant'));

create or replace function public.has_financial_permission(p_permission text) returns boolean language sql stable security definer set search_path='' as $$
  select case
    when public.current_user_role() in('admin','owner') then true
    -- Contador: só o que é da Mugô, só leitura. Permissão individual nunca libera Casa/Privado para ele.
    when public.current_user_role()='accountant' then p_permission in('finance.view_business','finance.export')
    when exists(select 1 from public.financial_permissions p where p.organization_id=public.current_organization_id() and p.profile_id=auth.uid() and p.permission=p_permission) then coalesce((select allowed from public.financial_permissions p where p.organization_id=public.current_organization_id() and p.profile_id=auth.uid() and p.permission=p_permission),false)
    when public.current_user_role()='manager' then true
    when public.current_user_role()='finance' then p_permission in('finance.view_business','finance.create_expense','finance.confirm_expense','finance.confirm_receipt','finance.view_debts','finance.manage_debts','finance.view_reserves','finance.manage_goals','finance.export')
    else false end
$$;

create or replace function public.is_accountant() returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(public.current_user_role(),'')='accountant'
$$;
grant execute on function public.is_accountant() to authenticated;

-- Leitura do contador: receitas, clientes (nome na nota/receita), pagamentos e fechamentos.
drop policy if exists invoice_installments_accountant_read on public.invoice_installments;
create policy invoice_installments_accountant_read on public.invoice_installments for select to authenticated using(organization_id=public.current_organization_id() and public.is_accountant());
drop policy if exists clients_accountant_read on public.clients;
create policy clients_accountant_read on public.clients for select to authenticated using(organization_id=public.current_organization_id() and public.is_accountant());
drop policy if exists financial_closings_accountant_read on public.financial_month_closings;
create policy financial_closings_accountant_read on public.financial_month_closings for select to authenticated using(organization_id=public.current_organization_id() and public.is_accountant());
do $$begin
  if to_regclass('public.payments') is not null then
    execute 'drop policy if exists payments_accountant_read on public.payments';
    execute 'create policy payments_accountant_read on public.payments for select to authenticated using(organization_id=public.current_organization_id() and public.is_accountant())';
  end if;
end$$;

-- Escrita bloqueada para o contador em tudo que é financeiro/comercial, mesmo onde uma policy
-- "for all" antiga só checa o escopo. Policies RESTRICTIVE somam com as existentes (AND).
do $$
declare t text;
begin
  foreach t in array array['invoice_installments','payments','contracts','contract_services','clients','proposals','proposal_services','expenses','expense_installments','financial_debts','debt_payments','freelance_cash_movements','financial_goals','financial_goal_movements','financial_monthly_budgets','financial_monthly_plans','financial_month_closings','financial_accounts','financial_permissions','commercial_opportunities','crm_tasks','organization_settings','expense_categories','cost_centers'] loop
    if to_regclass('public.'||t) is not null then
      execute format('drop policy if exists accountant_no_insert on public.%I',t);
      execute format('drop policy if exists accountant_no_update on public.%I',t);
      execute format('drop policy if exists accountant_no_delete on public.%I',t);
      execute format('create policy accountant_no_insert on public.%I as restrictive for insert to authenticated with check(not public.is_accountant())',t);
      execute format('create policy accountant_no_update on public.%I as restrictive for update to authenticated using(not public.is_accountant())',t);
      execute format('create policy accountant_no_delete on public.%I as restrictive for delete to authenticated using(not public.is_accountant())',t);
    end if;
  end loop;
end$$;
