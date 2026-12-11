-- Read-only dashboard records copied from the existing capture workflow.
create table private.restaurant_evidence_sources (
  workspace_id uuid primary key references private.restaurant_registrations(workspace_id),
  sheet_id text not null unique check (sheet_id ~ '^[A-Za-z0-9_-]{20,100}$'),
  folder_id text not null unique check (folder_id ~ '^[A-Za-z0-9_-]{10,150}$'),
  time_zone text not null,
  created_at timestamptz not null default now()
);
alter table private.restaurant_evidence_sources enable row level security;
revoke all on private.restaurant_evidence_sources from public, anon, authenticated, service_role;

create table public.restaurant_order_uploads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references private.restaurant_registrations(workspace_id),
  branch_id uuid not null,
  source_key text not null check (length(source_key) between 1 and 150),
  app text not null check (length(app) between 1 and 80),
  order_id text check (length(order_id) between 1 and 120),
  received_at timestamptz not null,
  status text not null check (status in ('OK', 'Items mismatch', 'Needs review')),
  operator_name text check (length(operator_name) <= 150),
  invoice_branch text,
  photo_quality text,
  receipt_items text,
  ai_notes text,
  photo_file_id text check (photo_file_id ~ '^[A-Za-z0-9_-]{10,150}$'),
  receipt_file_id text check (receipt_file_id ~ '^[A-Za-z0-9_-]{10,150}$'),
  photo_expired boolean not null default false,
  source_observed_at timestamptz not null,
  unique (workspace_id, source_key),
  foreign key (branch_id, workspace_id) references public.branches(id, workspace_id)
);
create index restaurant_uploads_branch_time_idx
  on public.restaurant_order_uploads(workspace_id, branch_id, received_at desc, id);
create index restaurant_uploads_order_idx
  on public.restaurant_order_uploads(workspace_id, order_id, app, branch_id, received_at desc);
create index restaurant_uploads_short_code_idx
  on public.restaurant_order_uploads(workspace_id, right(order_id, 4))
  where order_id is not null;

create table public.restaurant_claims (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references private.restaurant_registrations(workspace_id),
  branch_id uuid not null,
  source_claim_id text not null check (length(source_claim_id) between 1 and 120),
  app text not null check (length(app) between 1 and 80),
  order_id text,
  reason text not null,
  reported_at timestamptz not null,
  status text not null,
  charge_sar numeric(12,2) check (charge_sar >= 0),
  notes text,
  source_observed_at timestamptz not null,
  unique (workspace_id, app, source_claim_id),
  foreign key (branch_id, workspace_id) references public.branches(id, workspace_id)
);
create index restaurant_claims_branch_time_idx
  on public.restaurant_claims(workspace_id, branch_id, reported_at desc, id);

alter table public.restaurant_order_uploads enable row level security;
alter table public.restaurant_claims enable row level security;
revoke all on public.restaurant_order_uploads, public.restaurant_claims from public, anon, authenticated, service_role;
-- Give invoker RPCs only the columns required to display records. Media IDs stay server-side.
grant select (id, workspace_id, branch_id, app, order_id, received_at, status, operator_name,
  invoice_branch, photo_quality, receipt_items, ai_notes, photo_expired)
  on public.restaurant_order_uploads to authenticated;
grant select (id, workspace_id, branch_id, source_claim_id, app, order_id, reason, reported_at,
  status, charge_sar, notes) on public.restaurant_claims to authenticated;

create function private.restaurant_readable_branches()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select b.id
  from public.workspace_memberships m
  join private.restaurant_registrations r on r.workspace_id = m.workspace_id
  join public.branches b on b.workspace_id = r.workspace_id
  where m.user_id = (select auth.uid()) and m.status = 'active'
    and r.activated_at is not null and b.archived_at is null
    and (m.scope_all_branches or exists (
      select 1 from public.membership_branch_access a
      where a.membership_id = m.id and a.branch_id = b.id
    ))
$$;
revoke all on function private.restaurant_readable_branches() from public, anon, authenticated, service_role;
grant execute on function private.restaurant_readable_branches() to authenticated;

create policy restaurant_upload_scope on public.restaurant_order_uploads for select to authenticated
  using (branch_id = any (array(select private.restaurant_readable_branches())));
create policy restaurant_claim_scope on public.restaurant_claims for select to authenticated
  using (branch_id = any (array(select private.restaurant_readable_branches())));

create function public.restaurant_source(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_restaurant_staff() then
    raise exception 'Yamdy Operations access required' using errcode = '42501';
  end if;
  return (select jsonb_build_object('sheetId', s.sheet_id, 'folderId', s.folder_id, 'timeZone', s.time_zone)
    from private.restaurant_evidence_sources s where workspace_id = p_workspace);
end
$$;

create function public.restaurant_connect_source(p_workspace uuid, p_sheet text, p_folder text, p_time_zone text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_existing private.restaurant_evidence_sources;
begin
  if not private.is_restaurant_staff() then
    raise exception 'Yamdy Operations access required' using errcode = '42501';
  end if;
  if coalesce(p_sheet, '') !~ '^[A-Za-z0-9_-]{20,100}$'
    or coalesce(p_folder, '') !~ '^[A-Za-z0-9_-]{10,150}$' or not exists (
    select 1 from pg_catalog.pg_timezone_names where name = p_time_zone
  ) then raise exception 'Enter a valid spreadsheet ID, Drive folder ID, and IANA time zone' using errcode = '22023'; end if;
  perform 1 from private.restaurant_registrations where workspace_id = p_workspace and activated_at is not null for update;
  if not found then raise exception 'Activate the restaurant before connecting evidence' using errcode = '42501'; end if;
  select * into v_existing from private.restaurant_evidence_sources where workspace_id = p_workspace;
  if found and (v_existing.sheet_id <> p_sheet or v_existing.folder_id <> p_folder) then
    raise exception 'This restaurant already has a different evidence workbook or folder' using errcode = '22023';
  end if;
  insert into private.restaurant_evidence_sources(workspace_id, sheet_id, folder_id, time_zone)
    values (p_workspace, p_sheet, p_folder, p_time_zone)
    on conflict (workspace_id) do update set time_zone = excluded.time_zone;
  insert into private.restaurant_audit(workspace_id, actor_id, action)
    values (p_workspace, auth.uid(), 'evidence_source_configured');
end
$$;

create function public.restaurant_sync_source(p_workspace uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sheetId', sheet_id, 'folderId', folder_id, 'timeZone', time_zone)
  from private.restaurant_evidence_sources where workspace_id = p_workspace
$$;

create function public.restaurant_import_evidence(
  p_workspace uuid, p_sheet text, p_observed_at timestamptz, p_kind text, p_rows jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_total integer; v_mapped integer; v_applied integer; v_zone text;
begin
  if p_kind is null or p_kind not in ('orders', 'claims') or p_observed_at is null
    or p_observed_at > now() + interval '5 minutes'
    or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Invalid evidence page' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total > 500 then raise exception 'Invalid evidence page size' using errcode = '22023'; end if;
  select s.time_zone into v_zone
    from private.restaurant_evidence_sources s
    join private.restaurant_registrations r on r.workspace_id = s.workspace_id
    where s.workspace_id = p_workspace and s.sheet_id = p_sheet and r.activated_at is not null;
  if not found then raise exception 'Evidence workbook is not linked to this restaurant' using errcode = '42501'; end if;

  if p_kind = 'orders' then
    with data as materialized (
      select distinct on (x.source_key) b.id as branch_id, x.*
      from jsonb_to_recordset(p_rows) as x(
        source_key text, branch text, app text, order_id text, local_time timestamp,
        status text, operator_name text, invoice_branch text, photo_quality text,
        receipt_items text, ai_notes text, photo_file_id text, receipt_file_id text, photo_expired boolean
      )
      join public.branches b on b.workspace_id = p_workspace and b.archived_at is null
        and lower(trim(b.name)) = lower(trim(x.branch))
      where length(x.source_key) between 1 and 150 and x.local_time is not null
        and length(x.app) between 1 and 80 and x.status in ('OK', 'Items mismatch', 'Needs review')
      order by x.source_key, x.local_time desc, b.id
    ), written as (
      insert into public.restaurant_order_uploads(
        workspace_id, branch_id, source_key, app, order_id, received_at, status, operator_name,
        invoice_branch, photo_quality, receipt_items, ai_notes, photo_file_id, receipt_file_id,
        photo_expired, source_observed_at
      )
      select p_workspace, branch_id, source_key, app, nullif(trim(order_id), ''), local_time at time zone v_zone,
        status, operator_name, invoice_branch, photo_quality, receipt_items, ai_notes, photo_file_id,
        receipt_file_id, coalesce(photo_expired, false), p_observed_at
      from data
      on conflict (workspace_id, source_key) do update set
        branch_id = excluded.branch_id, app = excluded.app, order_id = excluded.order_id,
        received_at = excluded.received_at, status = excluded.status, operator_name = excluded.operator_name,
        invoice_branch = excluded.invoice_branch, photo_quality = excluded.photo_quality,
        receipt_items = excluded.receipt_items, ai_notes = excluded.ai_notes,
        photo_file_id = excluded.photo_file_id, receipt_file_id = excluded.receipt_file_id,
        photo_expired = excluded.photo_expired, source_observed_at = excluded.source_observed_at
      where public.restaurant_order_uploads.source_observed_at < excluded.source_observed_at
      returning 1
    )
    select (select count(*) from data), (select count(*) from written) into v_mapped, v_applied;
  else
    with data as materialized (
      select distinct on (x.app, x.source_claim_id) b.id as branch_id, x.*
      from jsonb_to_recordset(p_rows) as x(
        source_claim_id text, branch text, app text, order_id text, local_time timestamp,
        reason text, status text, charge_sar numeric, notes text
      )
      join public.branches b on b.workspace_id = p_workspace and b.archived_at is null
        and lower(trim(b.name)) = lower(trim(x.branch))
      where length(x.source_claim_id) between 1 and 120 and length(x.app) between 1 and 80
        and x.local_time is not null and length(x.reason) between 1 and 240 and length(x.status) between 1 and 80
      order by x.app, x.source_claim_id, x.local_time desc, b.id
    ), written as (
      insert into public.restaurant_claims(workspace_id, branch_id, source_claim_id, app, order_id,
        reported_at, reason, status, charge_sar, notes, source_observed_at)
      select p_workspace, branch_id, source_claim_id, app, nullif(trim(order_id), ''),
        local_time at time zone v_zone, reason, status, charge_sar, notes, p_observed_at
      from data
      on conflict (workspace_id, app, source_claim_id) do update set
        branch_id = excluded.branch_id, order_id = excluded.order_id, reported_at = excluded.reported_at,
        reason = excluded.reason, status = excluded.status, charge_sar = excluded.charge_sar,
        notes = excluded.notes, source_observed_at = excluded.source_observed_at
      where public.restaurant_claims.source_observed_at < excluded.source_observed_at
      returning 1
    )
    select (select count(*) from data), (select count(*) from written) into v_mapped, v_applied;
  end if;
  if v_applied > 0 then
    insert into private.restaurant_audit(workspace_id, action, details)
      values (p_workspace, 'evidence_page_imported',
        jsonb_build_object('kind', p_kind, 'observed_at', p_observed_at, 'applied', v_applied, 'unmapped_or_duplicate', v_total - v_mapped));
  end if;
  return jsonb_build_object('applied', v_applied, 'unmapped', v_total - v_mapped);
end
$$;

create function public.restaurant_search_orders(
  p_workspace uuid, p_q text, p_branch uuid, p_app text, p_status text, p_offset integer
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with matching as (
    select distinct on (u.branch_id, u.app, coalesce(u.order_id, u.id::text))
      u.id, u.app, u.order_id as "orderId", u.branch_id as "branchId", b.name as branch,
      u.received_at as "receivedAt", u.status, u.photo_expired as "photoExpired",
      count(*) over (partition by u.branch_id, u.app, coalesce(u.order_id, u.id::text)) as submissions
    from public.restaurant_order_uploads u
    join public.branches b on b.id = u.branch_id and b.workspace_id = u.workspace_id
    where u.workspace_id = p_workspace
      and (p_branch is null or p_branch = u.branch_id)
      and (p_app is null or p_app = u.app)
      and (
        coalesce(trim(p_q), '') = '' or u.order_id = trim(p_q)
        or (length(trim(p_q)) = 4 and right(u.order_id, 4) = trim(p_q))
      )
    order by u.branch_id, u.app, coalesce(u.order_id, u.id::text), u.received_at desc, u.id desc
  ), filtered as (
    select * from matching where p_status is null or status = p_status
    order by "receivedAt" desc, id desc
    offset greatest(coalesce(p_offset, 0), 0) limit 51
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(q) order by q."receivedAt" desc, q.id desc) from filtered q), '[]'::jsonb),
    'counts', coalesce((select jsonb_object_agg(status, total) from (
      select status, count(*) as total from matching group by status
    ) q), '{}'::jsonb)
  )
$$;

create function public.restaurant_order_details(p_upload uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', base.id, 'app', base.app, 'orderId', base.order_id, 'branch', b.name,
    'uploads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'receivedAt', u.received_at, 'status', u.status, 'operator', u.operator_name,
        'invoiceBranch', u.invoice_branch, 'photoQuality', u.photo_quality,
        'items', u.receipt_items, 'notes', u.ai_notes, 'photoExpired', u.photo_expired,
        'hasPhoto', u.photo_file_id is not null, 'hasReceipt', u.receipt_file_id is not null
      ) order by u.received_at desc, u.id desc)
      from (
        select u.* from public.restaurant_order_uploads u
        where u.workspace_id = base.workspace_id and u.branch_id = base.branch_id and u.app = base.app
          and ((base.order_id is not null and u.order_id = base.order_id) or u.id = base.id)
        order by u.received_at desc, u.id desc limit 100
      ) u
    ), '[]'::jsonb)
  )
  from public.restaurant_order_uploads base
  join public.branches b on b.id = base.branch_id and b.workspace_id = base.workspace_id
  where base.id = p_upload and private.restaurant_can_read(base.workspace_id, base.branch_id)
$$;

create function public.restaurant_evidence_file(p_upload uuid, p_kind text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'fileId', case p_kind when 'photo' then photo_file_id when 'receipt' then receipt_file_id end,
    'folderId', s.folder_id
  )
  from public.restaurant_order_uploads u
  join private.restaurant_evidence_sources s on s.workspace_id = u.workspace_id
  where u.id = p_upload and not u.photo_expired and private.restaurant_can_read(u.workspace_id, u.branch_id)
$$;

create function public.restaurant_search_claims(
  p_workspace uuid, p_q text, p_branch uuid, p_app text, p_offset integer
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q."reportedAt" desc, q.id desc), '[]'::jsonb) from (
    select c.id, c.source_claim_id as "claimId", c.app, b.name as branch, c.order_id as "orderId",
      c.reason, c.reported_at as "reportedAt", c.status, c.charge_sar as "chargeSar", c.notes,
      (select u.id from public.restaurant_order_uploads u
        where u.workspace_id = c.workspace_id and u.branch_id = c.branch_id and u.app = c.app
          and u.order_id = c.order_id order by u.received_at desc, u.id desc limit 1) as "uploadId"
    from public.restaurant_claims c
    join public.branches b on b.id = c.branch_id and b.workspace_id = c.workspace_id
    where c.workspace_id = p_workspace and (p_branch is null or c.branch_id = p_branch)
      and (p_app is null or c.app = p_app)
      and (coalesce(trim(p_q), '') = ''
        or strpos(lower(c.source_claim_id), lower(left(trim(p_q), 120))) > 0
        or strpos(lower(coalesce(c.order_id, '')), lower(left(trim(p_q), 120))) > 0
        or strpos(lower(c.reason), lower(left(trim(p_q), 120))) > 0)
    order by c.reported_at desc, c.id desc offset greatest(coalesce(p_offset, 0), 0) limit 51
  ) q
$$;

revoke all on function public.restaurant_source(uuid), public.restaurant_connect_source(uuid, text, text, text),
  public.restaurant_sync_source(uuid), public.restaurant_import_evidence(uuid, text, timestamptz, text, jsonb),
  public.restaurant_search_orders(uuid, text, uuid, text, text, integer), public.restaurant_order_details(uuid),
  public.restaurant_evidence_file(uuid, text), public.restaurant_search_claims(uuid, text, uuid, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.restaurant_source(uuid), public.restaurant_connect_source(uuid, text, text, text),
  public.restaurant_search_orders(uuid, text, uuid, text, text, integer), public.restaurant_order_details(uuid),
  public.restaurant_evidence_file(uuid, text), public.restaurant_search_claims(uuid, text, uuid, text, integer)
  to authenticated;
grant execute on function public.restaurant_sync_source(uuid),
  public.restaurant_import_evidence(uuid, text, timestamptz, text, jsonb) to service_role;

-- The scheduler can resume an append-only monthly tab without rescanning the workbook.
create table private.restaurant_evidence_cursors (
  workspace_id uuid not null references private.restaurant_evidence_sources(workspace_id),
  tab text not null check (tab = 'Appeals' or tab ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  next_row integer not null check (next_row >= 2),
  primary key (workspace_id, tab)
);
alter table private.restaurant_evidence_cursors enable row level security;
revoke all on private.restaurant_evidence_cursors from public, anon, authenticated, service_role;

create function public.restaurant_sync_cursor(p_workspace uuid, p_tab text)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select next_row from private.restaurant_evidence_cursors
    where workspace_id = p_workspace and tab = p_tab), 2)
$$;

create function public.restaurant_commit_sync_page(
  p_workspace uuid, p_sheet text, p_observed_at timestamptz, p_tab text,
  p_start integer, p_next integer, p_rows jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cursor integer; v_result jsonb;
begin
  if p_start is null or p_start < 2 or p_next is null
    or p_next not between 2 and p_start + 500
    or (p_tab <> 'Appeals' and p_next < p_start) then
    raise exception 'Invalid sync cursor' using errcode = '22023';
  end if;
  insert into private.restaurant_evidence_cursors(workspace_id, tab, next_row)
    values (p_workspace, p_tab, 2) on conflict do nothing;
  select next_row into v_cursor from private.restaurant_evidence_cursors
    where workspace_id = p_workspace and tab = p_tab for update;
  if v_cursor <> p_start then
    return jsonb_build_object('applied', 0, 'unmapped', 0, 'cursorChanged', true);
  end if;
  v_result := public.restaurant_import_evidence(p_workspace, p_sheet, p_observed_at,
    case p_tab when 'Appeals' then 'claims' else 'orders' end,
    p_rows);
  update private.restaurant_evidence_cursors set next_row = p_next
    where workspace_id = p_workspace and tab = p_tab;
  return v_result;
end
$$;

revoke all on function public.restaurant_sync_cursor(uuid, text),
  public.restaurant_commit_sync_page(uuid, text, timestamptz, text, integer, integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.restaurant_sync_cursor(uuid, text),
  public.restaurant_commit_sync_page(uuid, text, timestamptz, text, integer, integer, jsonb) to service_role;
