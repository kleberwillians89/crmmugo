do $$
begin
  if exists (
    select 1 from pg_proc
    where pronamespace='public'::regnamespace
      and translate(lower(prosrc), E' \n\r\t', '') like '%onconflict(organization_id,contract_id,installment_type,reference_month)%'
  ) then
    raise exception 'Atualize os geradores de parcelas antes de alterar o índice.';
  end if;
end
$$;

create unique index if not exists invoice_installments_single_monthly_or_first_setup
  on public.invoice_installments (organization_id, contract_id, installment_type, reference_month)
  where installment_type <> 'setup' or installment_number = 1;

drop index if exists public.invoice_installments_contract_type_competence_unique;
