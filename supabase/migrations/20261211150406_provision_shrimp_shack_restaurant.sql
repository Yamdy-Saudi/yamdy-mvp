-- Initial Shrimp Shack workspace, approved owner and existing read-only evidence source.
-- The branch names come from the Operators roster. Management is an operator group.
do $$
declare
  v_owner uuid;
  v_workspace uuid;
  v_brand uuid;
  v_sheet constant text := '1ZmvnBrtIAA_lejKKYGI0zaGEbWlmfGMhnwCSSOzf-Ec';
  v_folder constant text := '11pcwFb048FhOorXyGOY3NwX9HVwwPGb8';
begin
  select id into strict v_owner from auth.users
  where lower(email) = 'ahmad.agha@yamdy.net' and email_confirmed_at is not null;

  if not exists (select 1 from private.restaurant_operations_staff where user_id = v_owner) then
    raise exception 'Approved Shrimp Shack owner was not provisioned';
  end if;
  if exists (select 1 from public.workspaces where lower(trim(name)) = 'shrimp shack') then
    raise exception 'An existing Shrimp Shack workspace requires a scoped migration';
  end if;

  insert into public.workspaces(name, created_by, onboarding_stage, reporting_mode)
    values ('Shrimp Shack', v_owner, 'complete', 'restaurant_operations') returning id into v_workspace;
  insert into public.brands(workspace_id, name) values (v_workspace, 'Shrimp Shack') returning id into v_brand;
  insert into private.restaurant_registrations(workspace_id, brand_id, requested_by, request_id, activated_at)
    values (v_workspace, v_brand, v_owner, gen_random_uuid(), now());
  insert into public.workspace_memberships(workspace_id, user_id, role)
    values (v_workspace, v_owner, 'owner');
  insert into private.restaurant_evidence_sources(workspace_id, sheet_id, folder_id, time_zone)
    values (v_workspace, v_sheet, v_folder, 'Asia/Riyadh');

  insert into private.restaurant_audit(workspace_id, action, details) values
    (v_workspace, 'registration_requested', '{"source":"provisioning_migration"}'),
    (v_workspace, 'restaurant_activated', '{"source":"provisioning_migration"}'),
    (v_workspace, 'evidence_source_configured', '{"source":"provisioning_migration"}');

  with roster(branch_name) as (
    values ('Hittin'), ('Rabie'), ('Dabab'), ('Rabwa'), ('Takhassusi'), ('Hamra'),
      ('Badia'), ('Shifa'), ('Laban'), ('Dammam'), ('Al Munsiyah'), ('An Nahdah'),
      ('Narjis'), ('Al Sahara'), ('Tuwiq'), ('Yarmouk'), ('Al-Hasa'), ('Abha'), ('Azizya')
  ), created as (
    insert into public.branches(workspace_id, brand_id, code, name)
    select v_workspace, v_brand, regexp_replace(lower(branch_name), '[^a-z0-9]+', '-', 'g'), branch_name
    from roster returning id
  )
  insert into private.restaurant_audit(workspace_id, action, target_id, details)
    select v_workspace, 'branch_created', id, '{"source":"provisioning_migration"}'
    from created;
exception when no_data_found then
  -- Isolated installs may intentionally omit the live Auth identities.
  if current_setting('app.isolated_test', true) is distinct from 'on' then
    raise exception 'The approved Shrimp Shack owner must have a confirmed Auth account';
  end if;
end
$$;
