-- Restaurant operations use existing workspace identities and branch memberships.
alter table public.workspaces drop constraint workspaces_reporting_mode_check;
alter table public.workspaces add constraint workspaces_reporting_mode_check
  check (reporting_mode in ('demo', 'client_export', 'restaurant_operations'));

create table private.restaurant_registrations (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  brand_id uuid not null,
  requested_by uuid not null references auth.users(id),
  request_id uuid not null,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  activated_by uuid references auth.users(id),
  unique (requested_by, request_id),
  foreign key (brand_id, workspace_id) references public.brands(id, workspace_id)
);

create table private.restaurant_operations_staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table private.restaurant_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references private.restaurant_registrations(workspace_id) on delete cascade,
  email text not null,
  role public.workspace_role not null,
  branch_id uuid,
  token_hash bytea not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint restaurant_invite_scope check (
    (role = 'general_manager' and branch_id is null) or (role = 'viewer' and branch_id is not null)
  ),
  foreign key (branch_id, workspace_id) references public.branches(id, workspace_id)
);
create unique index restaurant_invitations_pending_idx
  on private.restaurant_invitations(workspace_id, email)
  where revoked_at is null and accepted_at is null;

create table private.restaurant_audit (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references private.restaurant_registrations(workspace_id),
  actor_id uuid references auth.users(id),
  action text not null,
  target_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index restaurant_audit_workspace_idx on private.restaurant_audit(workspace_id, id);

alter table private.restaurant_registrations enable row level security;
alter table private.restaurant_operations_staff enable row level security;
alter table private.restaurant_invitations enable row level security;
alter table private.restaurant_audit enable row level security;
revoke all on private.restaurant_registrations, private.restaurant_operations_staff,
  private.restaurant_invitations, private.restaurant_audit from public, anon, authenticated, service_role;

create function private.is_restaurant_workspace(p_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.restaurant_registrations r where r.workspace_id = p_workspace)
$$;

create function private.is_restaurant_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.restaurant_operations_staff s where s.user_id = (select auth.uid()))
$$;

create function private.restaurant_can_read(p_workspace uuid, p_branch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from private.restaurant_registrations r
    join public.branches b on b.workspace_id = r.workspace_id and b.id = p_branch
    where r.workspace_id = p_workspace and r.activated_at is not null and b.archived_at is null
  ) and private.can_access_branch(p_workspace, p_branch)
$$;

create function private.require_restaurant_owner(p_workspace uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.member_role(p_workspace) is distinct from 'owner' then
    raise exception 'Restaurant owner access required' using errcode = '42501';
  end if;
  perform 1 from private.restaurant_registrations
    where workspace_id = p_workspace and activated_at is not null for update;
  if not found then
    raise exception 'Restaurant must be active' using errcode = '42501';
  end if;
end
$$;

revoke all on function private.is_restaurant_workspace(uuid), private.is_restaurant_staff(),
  private.restaurant_can_read(uuid, uuid), private.require_restaurant_owner(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.is_restaurant_workspace(uuid),
  private.restaurant_can_read(uuid, uuid) to authenticated;

-- The existing demo policies remain applicable to their existing workspaces.
create policy restaurant_workspace_rpc_update on public.workspaces as restrictive for update to authenticated
  using (not private.is_restaurant_workspace(id))
  with check (not private.is_restaurant_workspace(id));
create policy restaurant_branch_rpc_insert on public.branches as restrictive for insert to authenticated
  with check (not private.is_restaurant_workspace(workspace_id));
create policy restaurant_branch_rpc_update on public.branches as restrictive for update to authenticated
  using (not private.is_restaurant_workspace(workspace_id))
  with check (not private.is_restaurant_workspace(workspace_id));
create policy restaurant_brand_rpc_insert on public.brands as restrictive for insert to authenticated
  with check (not private.is_restaurant_workspace(workspace_id));
create policy restaurant_brand_rpc_update on public.brands as restrictive for update to authenticated
  using (not private.is_restaurant_workspace(workspace_id))
  with check (not private.is_restaurant_workspace(workspace_id));

create function private.reject_demo_connection_for_restaurant()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_restaurant_workspace(new.workspace_id) then
    raise exception 'Demo connections are unavailable for restaurant operations' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function private.reject_demo_connection_for_restaurant() from public, anon, authenticated, service_role;
create trigger reject_demo_connection_for_restaurant before insert on public.aggregator_connections
  for each row when (new.mode = 'mock') execute function private.reject_demo_connection_for_restaurant();

create function public.restaurant_context()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'isStaff', private.is_restaurant_staff(),
    'workspaces', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'name', w.name, 'role', m.role, 'activatedAt', r.activated_at
      ) order by w.created_at, w.id)
      from public.workspace_memberships m
      join public.workspaces w on w.id = m.workspace_id
      join private.restaurant_registrations r on r.workspace_id = w.id
      where m.user_id = (select auth.uid()) and m.status = 'active'
    ), '[]'::jsonb)
  )
$$;

create function public.restaurant_register(p_name text, p_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_workspace uuid;
  v_brand uuid;
begin
  if v_user is null then raise exception 'Sign in to register' using errcode = '28000'; end if;
  if p_request_id is null or length(coalesce(trim(p_name), '')) not between 2 and 120 then
    raise exception 'Enter a restaurant name between 2 and 120 characters' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  select workspace_id into v_workspace from private.restaurant_registrations
    where requested_by = v_user and request_id = p_request_id;
  if found then return v_workspace; end if;
  insert into public.workspaces(name, created_by, onboarding_stage, reporting_mode)
    values (trim(p_name), v_user, 'complete', 'restaurant_operations') returning id into v_workspace;
  insert into public.brands(workspace_id, name) values (v_workspace, trim(p_name)) returning id into v_brand;
  insert into private.restaurant_registrations(workspace_id, brand_id, requested_by, request_id)
    values (v_workspace, v_brand, v_user, p_request_id);
  insert into public.workspace_memberships(workspace_id, user_id, role)
    values (v_workspace, v_user, 'owner');
  insert into private.restaurant_audit(workspace_id, actor_id, action)
    values (v_workspace, v_user, 'registration_requested');
  return v_workspace;
end
$$;

create function public.restaurant_registrations()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_restaurant_staff() then
    raise exception 'Yamdy Operations access required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(q)) from (
      select w.id, w.name, u.email, p.full_name as "ownerName", r.created_at as "createdAt",
        r.activated_at as "activatedAt"
      from private.restaurant_registrations r
      join public.workspaces w on w.id = r.workspace_id
      join auth.users u on u.id = r.requested_by
      left join public.profiles p on p.user_id = u.id
      order by (r.activated_at is not null), r.created_at desc, w.id
      limit 200
    ) q
  ), '[]'::jsonb);
end
$$;

create function public.restaurant_activate(p_workspace uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_restaurant_staff() then
    raise exception 'Yamdy Operations access required' using errcode = '42501';
  end if;
  update private.restaurant_registrations
    set activated_at = now(), activated_by = auth.uid()
    where workspace_id = p_workspace and activated_at is null;
  if found then
    insert into private.restaurant_audit(workspace_id, actor_id, action)
      values (p_workspace, auth.uid(), 'restaurant_activated');
  end if;
end
$$;

create function public.restaurant_branches(p_workspace uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'city', b.city)
    order by b.name, b.id), '[]'::jsonb)
  from public.branches b
  where b.workspace_id = p_workspace and b.archived_at is null
    and private.restaurant_can_read(b.workspace_id, b.id)
$$;

create function public.restaurant_add_branch(p_workspace uuid, p_name text, p_city text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_branch uuid;
begin
  perform private.require_restaurant_owner(p_workspace);
  if length(coalesce(trim(p_name), '')) not between 2 and 120
    or length(coalesce(trim(p_city), '')) not between 2 and 120 then
    raise exception 'Enter a branch name and city between 2 and 120 characters' using errcode = '22023';
  end if;
  if exists (select 1 from public.branches where workspace_id = p_workspace
    and lower(trim(name)) = lower(trim(p_name))) then
    raise exception 'A branch with this name already exists' using errcode = '23505';
  end if;
  insert into public.branches(workspace_id, brand_id, code, name, city)
    select p_workspace, r.brand_id, gen_random_uuid()::text, trim(p_name), trim(p_city)
    from private.restaurant_registrations r where r.workspace_id = p_workspace returning id into v_branch;
  insert into private.restaurant_audit(workspace_id, actor_id, action, target_id)
    values (p_workspace, auth.uid(), 'branch_created', v_branch);
  return v_branch;
end
$$;

create function private.restaurant_validate_scope(p_workspace uuid, p_role public.workspace_role, p_branch uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_role = 'general_manager' and p_branch is null then return; end if;
  if p_role = 'viewer' and exists (
    select 1 from public.branches where id = p_branch and workspace_id = p_workspace and archived_at is null
  ) then return; end if;
  raise exception 'Choose a supported manager role and branch scope' using errcode = '22023';
end
$$;
revoke all on function private.restaurant_validate_scope(uuid, public.workspace_role, uuid)
  from public, anon, authenticated, service_role;

create function public.restaurant_team(p_workspace uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_restaurant_owner(p_workspace);
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(to_jsonb(q)) from (
        select m.id, u.email, p.full_name as name, m.role, m.status, a.branch_id as "branchId"
        from public.workspace_memberships m
        join auth.users u on u.id = m.user_id
        left join public.profiles p on p.user_id = u.id
        left join public.membership_branch_access a on a.membership_id = m.id
        where m.workspace_id = p_workspace order by m.created_at, m.id
      ) q
    ), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(to_jsonb(q)) from (
        select i.id, i.email, i.role, i.branch_id as "branchId", i.expires_at as "expiresAt"
        from private.restaurant_invitations i
        where i.workspace_id = p_workspace and i.revoked_at is null and i.accepted_at is null
        order by i.created_at desc, i.id
      ) q
    ), '[]'::jsonb)
  );
end
$$;

create function public.restaurant_invite(p_workspace uuid, p_email text, p_role public.workspace_role, p_branch uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text := gen_random_uuid()::text; v_invite uuid; v_email text := lower(trim(p_email));
begin
  perform private.require_restaurant_owner(p_workspace);
  perform private.restaurant_validate_scope(p_workspace, p_role, p_branch);
  if length(coalesce(v_email, '')) not between 3 and 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid work email' using errcode = '22023';
  end if;
  if exists (select 1 from public.workspace_memberships m join auth.users u on u.id = m.user_id
    where m.workspace_id = p_workspace and lower(u.email) = v_email) then
    raise exception 'This person already belongs to the restaurant. Edit their access in Team.' using errcode = '23505';
  end if;
  update private.restaurant_invitations set revoked_at = now()
    where workspace_id = p_workspace and email = v_email and revoked_at is null and accepted_at is null;
  insert into private.restaurant_invitations(workspace_id, email, role, branch_id, token_hash, created_by)
    values (p_workspace, v_email, p_role, p_branch, sha256(convert_to(v_token, 'UTF8')), auth.uid())
    returning id into v_invite;
  insert into private.restaurant_audit(workspace_id, actor_id, action, target_id)
    values (p_workspace, auth.uid(), 'manager_invited', v_invite);
  return v_token;
end
$$;

create function public.restaurant_revoke_invite(p_workspace uuid, p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_restaurant_owner(p_workspace);
  update private.restaurant_invitations set revoked_at = now()
    where id = p_invite and workspace_id = p_workspace and revoked_at is null and accepted_at is null;
  if found then
    insert into private.restaurant_audit(workspace_id, actor_id, action, target_id)
      values (p_workspace, auth.uid(), 'invitation_revoked', p_invite);
  end if;
end
$$;

create function public.restaurant_accept_invite(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_invite private.restaurant_invitations;
  v_email text;
  v_membership uuid;
begin
  if v_user is null or length(coalesce(p_token, '')) <> 36 then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select * into v_invite from private.restaurant_invitations where token_hash = sha256(convert_to(p_token, 'UTF8'));
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  perform 1 from private.restaurant_registrations where workspace_id = v_invite.workspace_id
    and activated_at is not null for update;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  select * into v_invite from private.restaurant_invitations where id = v_invite.id;
  select lower(email) into v_email from auth.users where id = v_user and email_confirmed_at is not null;
  if v_email is distinct from v_invite.email or v_invite.revoked_at is not null
    or v_invite.accepted_at is not null or v_invite.expires_at <= now() then
    raise exception 'Invitation unavailable for this account' using errcode = '42501';
  end if;
  perform private.restaurant_validate_scope(v_invite.workspace_id, v_invite.role, v_invite.branch_id);
  insert into public.workspace_memberships(workspace_id, user_id, role, scope_all_branches)
    values (v_invite.workspace_id, v_user, v_invite.role, v_invite.branch_id is null)
    returning id into v_membership;
  if v_invite.branch_id is not null then
    insert into public.membership_branch_access(membership_id, workspace_id, branch_id)
      values (v_membership, v_invite.workspace_id, v_invite.branch_id);
  end if;
  update private.restaurant_invitations set accepted_at = now() where id = v_invite.id;
  insert into private.restaurant_audit(workspace_id, actor_id, action, target_id)
    values (v_invite.workspace_id, v_user, 'invitation_accepted', v_invite.id);
  return v_invite.workspace_id;
end
$$;

create function public.restaurant_update_manager(
  p_workspace uuid, p_member uuid, p_role public.workspace_role, p_branch uuid, p_active boolean
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_restaurant_owner(p_workspace);
  perform private.restaurant_validate_scope(p_workspace, p_role, p_branch);
  update public.workspace_memberships set role = p_role, scope_all_branches = p_branch is null,
    status = case when p_active then 'active'::public.membership_status else 'suspended'::public.membership_status end
    where id = p_member and workspace_id = p_workspace and role in ('general_manager', 'viewer');
  if not found then raise exception 'Manager unavailable' using errcode = '42501'; end if;
  delete from public.membership_branch_access where membership_id = p_member and workspace_id = p_workspace;
  if p_branch is not null then
    insert into public.membership_branch_access(membership_id, workspace_id, branch_id)
      values (p_member, p_workspace, p_branch);
  end if;
  insert into private.restaurant_audit(workspace_id, actor_id, action, target_id, details)
    values (p_workspace, auth.uid(), 'manager_access_updated', p_member,
      jsonb_build_object('role', p_role, 'branch_id', p_branch, 'active', p_active));
end
$$;

revoke all on function public.restaurant_context(), public.restaurant_register(text, uuid),
  public.restaurant_registrations(), public.restaurant_activate(uuid), public.restaurant_branches(uuid),
  public.restaurant_add_branch(uuid, text, text), public.restaurant_team(uuid),
  public.restaurant_invite(uuid, text, public.workspace_role, uuid), public.restaurant_revoke_invite(uuid, uuid),
  public.restaurant_accept_invite(text), public.restaurant_update_manager(uuid, uuid, public.workspace_role, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.restaurant_context(), public.restaurant_register(text, uuid),
  public.restaurant_registrations(), public.restaurant_activate(uuid), public.restaurant_branches(uuid),
  public.restaurant_add_branch(uuid, text, text), public.restaurant_team(uuid),
  public.restaurant_invite(uuid, text, public.workspace_role, uuid), public.restaurant_revoke_invite(uuid, uuid),
  public.restaurant_accept_invite(text), public.restaurant_update_manager(uuid, uuid, public.workspace_role, uuid, boolean)
  to authenticated;
