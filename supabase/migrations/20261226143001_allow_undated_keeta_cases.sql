-- Keeta can record a claim by order ID before an order date is available.
alter table public.restaurant_claims
  add column source_case_tab text check (
    source_case_tab in ('Keeta Cases', 'Jahez Cases', 'HungerStation Cases')
  );

update public.restaurant_claims c
set source_case_tab = case app when 'Keeta' then 'Keeta Cases'
    when 'Jahez' then 'Jahez Cases' when 'HungerStation' then 'HungerStation Cases' end,
  source_claim_id = case when app = 'Keeta' then 'keeta-case:' || order_id else source_claim_id end
from private.restaurant_evidence_sources s
where c.workspace_id = s.workspace_id and c.reported_at is null and c.order_created_at is not null
  and app in ('Keeta', 'Jahez', 'HungerStation')
  and c.source_claim_id = c.order_id || ':' || to_char(
    c.order_created_at at time zone s.time_zone, 'YYYY-MM-DD"T"HH24:MI:SS'
  );

alter table public.restaurant_claims
  drop constraint restaurant_claims_has_event_time,
  add constraint restaurant_claims_has_event_time check (
    reported_at is not null or order_created_at is not null
    or (source_case_tab is not distinct from 'Keeta Cases' and order_id is not null)
  );
grant select (source_case_tab) on public.restaurant_claims to authenticated;

drop index public.restaurant_claims_branch_time_idx;
create index restaurant_claims_branch_time_idx on public.restaurant_claims
  (workspace_id, branch_id, coalesce(reported_at, order_created_at) desc nulls last, id);

create or replace function public.restaurant_import_evidence(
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
      from rows from (jsonb_to_recordset(p_rows) as (
        source_claim_id text, branch text, app text, order_id text, local_time timestamp,
        order_created_at timestamp, source_case_tab text, reason text, status text, charge_sar numeric,
        platform_amount_sar numeric, notes text
      )) with ordinality as x
      left join private.restaurant_case_branch_aliases a on a.workspace_id = p_workspace
        and x.source_case_tab is not null and a.alias = lower(trim(x.branch))
      join lateral (
        select id from public.branches
        where workspace_id = p_workspace and archived_at is null
          and (lower(trim(name)) = lower(trim(x.branch)) or id = a.branch_id)
        order by (lower(trim(name)) = lower(trim(x.branch))) desc, id
        limit 1
      ) b on true
      where length(x.source_claim_id) between 1 and 120 and length(x.app) between 1 and 80
        and (
          coalesce(x.local_time, x.order_created_at) is not null
          or (x.source_case_tab = 'Keeta Cases' and length(trim(x.order_id)) > 0)
        )
        and length(x.reason) between 1 and 240 and length(x.status) between 1 and 80
      order by x.app, x.source_claim_id, coalesce(x.local_time, x.order_created_at) desc nulls last, x.ordinality desc
    ), written as (
      insert into public.restaurant_claims(workspace_id, branch_id, source_claim_id, app, order_id,
        reported_at, order_created_at, reason, status, charge_sar, platform_amount_sar, notes,
        source_case_tab, source_observed_at)
      select p_workspace, branch_id, source_claim_id, app, nullif(trim(order_id), ''),
        local_time at time zone v_zone, order_created_at at time zone v_zone,
        reason, status, charge_sar, platform_amount_sar, notes, source_case_tab, p_observed_at
      from data
      on conflict (workspace_id, app, source_claim_id) do update set
        branch_id = excluded.branch_id, order_id = excluded.order_id, reported_at = excluded.reported_at,
        order_created_at = coalesce(excluded.order_created_at, public.restaurant_claims.order_created_at),
        source_case_tab = excluded.source_case_tab, reason = excluded.reason, status = excluded.status,
        charge_sar = excluded.charge_sar, platform_amount_sar = excluded.platform_amount_sar,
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

create or replace function public.restaurant_search_claims(
  p_workspace uuid, p_q text, p_branch uuid, p_app text, p_offset integer
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by coalesce(q."reportedAt", q."orderCreatedAt") desc nulls last, q.id desc), '[]'::jsonb) from (
    select c.id, c.app, b.name as branch, c.order_id as "orderId",
      case when c.source_case_tab is not null then c.order_id
        else c.source_claim_id end as "claimId",
      c.reason, c.reported_at as "reportedAt", c.order_created_at as "orderCreatedAt", c.status,
      c.charge_sar as "chargeSar", c.platform_amount_sar as "platformAmountSar", c.notes,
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
    order by coalesce(c.reported_at, c.order_created_at) desc nulls last, c.id desc offset greatest(coalesce(p_offset, 0), 0) limit 51
  ) q
$$;
