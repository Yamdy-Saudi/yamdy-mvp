import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

function id(suffix: number) {
  return `00000000-0000-4000-8000-${String(suffix).padStart(12, "0")}`;
}
const owner = id(101);
const outsider = id(102);
const manager = id(103);
const staff = id(104);
const bookA = "test_Workbook_XXXXXXXX_A";
const bookB = "test_Workbook_XXXXXXXX_B";
const tab = "2026-12";
const firstObservation = "2026-12-10T10:00:00Z";
const laterObservation = "2026-12-10T11:00:00Z";

test("restaurant migration enforces activation, invite identity, branch RLS, and trustworthy reconciliation", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile("supabase/test-migrations/000_auth_stub.sql", "utf8"));
    await db.exec("select set_config('app.isolated_test', 'on', false)");
    for (const migration of (await readdir("supabase/migrations"))
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      await db.exec(await readFile("supabase/migrations/" + migration, "utf8"));
    }

    async function as(role: "authenticated" | "anon" | "service_role", user = "") {
      await db.exec("set role " + role);
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    }
    function run<T = unknown>(query: string, values: unknown[] = []) {
      return db
        .query<{ value: T }>("select " + query + " as value", values)
        .then((response) => response.rows[0]!.value);
    }
    const register = (name: string, request: string) =>
      run<string>("public.restaurant_register($1, $2)", [name, request]);
    const add = (workspace: string, name: string) =>
      run<string>("public.restaurant_add_branch($1, $2, 'Riyadh')", [workspace, name]);
    const search = (
      workspace: string,
      query = "",
      branch: string | null = null,
      status: string | null = null,
    ) =>
      run<{
        rows: {
          id: string;
          branch: string;
          orderId: string;
          submissions: number;
          status: string;
        }[];
        counts: Record<string, number>;
      }>("public.restaurant_search_orders($1, $2, $3, null, $4, 0)", [
        workspace,
        query,
        branch,
        status,
      ]);
    const invitations = (workspace: string, email: string, branch: string) =>
      run<string>("public.restaurant_invite($1, $2, 'viewer', $3)", [workspace, email, branch]);
    const sync = (
      workspace: string,
      book: string,
      observed: string,
      kind: string,
      rows: object[],
    ) =>
      run("public.restaurant_import_evidence($1, $2, $3, $4, $5::jsonb)", [
        workspace,
        book,
        observed,
        kind,
        JSON.stringify(rows),
      ]);

    await db.query(
      "insert into auth.users(id, email, email_confirmed_at) values ($1,'owner@example.com',now()), ($2,'separate@example.com',now()), ($3,'manager@example.com',now()), ($4,'staff@example.com',now())",
      [owner, outsider, manager, staff],
    );
    await db.query("insert into private.restaurant_operations_staff(user_id) values ($1)", [staff]);
    await as("anon");
    await assert.rejects(() => register("Restaurant A", id(201)), /permission denied/);

    await as("authenticated", owner);
    const a = await register("Restaurant A", id(201));
    assert.equal(await register("Restaurant A", id(201)), a);
    await assert.rejects(
      () => run("public.restaurant_activate($1)", [a]),
      /Operations access required/,
    );
    await assert.rejects(
      () => run("public.restaurant_registrations()"),
      /Operations access required/,
    );
    await assert.rejects(() => add(a, "Hittin"), /must be active/);
    await assert.rejects(
      () => run("public.create_mock_connection($1)", [a]),
      /Demo connections are unavailable/,
    );
    assert.deepEqual(await search(a), { rows: [], counts: {} });
    assert.equal(
      (await run<{ workspaces: { activatedAt: string | null }[] }>("public.restaurant_context()"))
        .workspaces[0]?.activatedAt,
      null,
    );

    await as("authenticated", outsider);
    const b = await register("Restaurant B", id(202));
    await as("authenticated", staff);
    assert.equal((await run<unknown[]>("public.restaurant_registrations()")).length, 2);
    await run("public.restaurant_activate($1)", [a]);
    await run("public.restaurant_activate($1)", [a]);
    await run("public.restaurant_activate($1)", [b]);
    await run("public.restaurant_connect_source($1, $2, 'Drive_Folder_AAAAAAAA', 'Asia/Riyadh')", [
      a,
      bookA,
    ]);
    await assert.rejects(
      () =>
        run("public.restaurant_connect_source($1, $2, 'Drive_Folder_BBBBBBBB', 'Asia/Riyadh')", [
          b,
          bookA,
        ]),
      /unique constraint/,
    );
    await run("public.restaurant_connect_source($1, $2, 'Drive_Folder_BBBBBBBB', 'Asia/Riyadh')", [
      b,
      bookB,
    ]);

    await as("authenticated", owner);
    const hittin = await add(a, "Hittin");
    const rabie = await add(a, "Al Rabie");
    await assert.rejects(() => add(a, " hittin "), /already exists/);
    await assert.rejects(
      () =>
        db
          .query("update public.branches set city = 'Other' where id = $1 returning id", [hittin])
          .then((result) => {
            if (!result.rows.length) throw new Error("RLS denied update");
          }),
      /RLS denied update/,
    );
    await assert.rejects(
      () => run("public.restaurant_source($1)", [a]),
      /Operations access required/,
    );
    await assert.rejects(() => sync(a, bookA, firstObservation, "orders", []), /permission denied/);
    await as("authenticated", outsider);
    const otherBranch = await add(b, "Hittin");
    await as("authenticated", owner);
    await assert.rejects(
      () => invitations(a, "manager@example.com", otherBranch),
      /supported manager role and branch scope/,
    );
    const revoked = await invitations(a, "manager@example.com", hittin);
    const token = await invitations(a, "manager@example.com", hittin);
    await as("authenticated", outsider);
    await assert.rejects(
      () => run("public.restaurant_accept_invite($1)", [token]),
      /Invitation unavailable/,
    );
    await as("authenticated", manager);
    await assert.rejects(
      () => run("public.restaurant_accept_invite($1)", [revoked]),
      /Invitation unavailable/,
    );
    assert.equal(await run("public.restaurant_accept_invite($1)", [token]), a);
    await assert.rejects(
      () => run("public.restaurant_accept_invite($1)", [token]),
      /Invitation unavailable/,
    );
    await assert.rejects(() => run("public.restaurant_team($1)", [a]), /owner access required/);
    assert.deepEqual(
      (await run<{ id: string }[]>("public.restaurant_branches($1)", [a])).map((item) => item.id),
      [hittin],
    );

    const snapshot = {
      source_key: "photo_first_0000001",
      branch: "Hittin",
      app: "Keeta",
      order_id: "7000000000007416",
      local_time: "2026-12-10T12:15:00",
      status: "OK",
      operator_name: "Operator A",
      receipt_file_id: "receipt_file_11111",
      photo_file_id: "original_file_11111",
    };
    const previous = {
      ...snapshot,
      source_key: "photo_previous_0002",
      status: "Items mismatch",
      local_time: "2026-12-10T11:15:00",
      operator_name: "Operator B",
    };
    const other = {
      ...snapshot,
      source_key: "photo_other_0000003",
      branch: "Al Rabie",
      status: "Needs review",
    };
    await as("service_role");
    await assert.rejects(
      () => sync(a, bookB, firstObservation, "orders", [snapshot]),
      /not linked to this restaurant/,
    );
    assert.deepEqual(
      await sync(a, bookA, firstObservation, "orders", [
        snapshot,
        previous,
        other,
        { ...snapshot, source_key: "unmapped", branch: "Unknown" },
      ]),
      { applied: 3, unmapped: 1 },
    );
    assert.deepEqual(await sync(a, bookA, firstObservation, "orders", [snapshot]), {
      applied: 0,
      unmapped: 0,
    });
    assert.deepEqual(await sync(a, bookA, laterObservation, "orders", [snapshot]), {
      applied: 1,
      unmapped: 0,
    });
    assert.deepEqual(
      await sync(a, bookA, firstObservation, "orders", [
        { ...snapshot, operator_name: "Stale edit" },
      ]),
      { applied: 0, unmapped: 0 },
    );
    await sync(b, bookB, firstObservation, "orders", [snapshot]);
    assert.deepEqual(
      await run("public.restaurant_commit_sync_page($1, $2, $3, $4, 2, 5, '[]'::jsonb)", [
        a,
        bookA,
        laterObservation,
        tab,
      ]),
      { applied: 0, unmapped: 0 },
    );
    assert.equal(await run("public.restaurant_sync_cursor($1, $2)", [a, tab]), 5);
    assert.deepEqual(
      await run("public.restaurant_commit_sync_page($1, $2, $3, $4, 2, 3, '[]'::jsonb)", [
        a,
        bookA,
        laterObservation,
        tab,
      ]),
      { applied: 0, unmapped: 0, cursorChanged: true },
    );

    const caseRecord = {
      source_claim_id: "CL-101",
      branch: "Hittin",
      app: "Keeta",
      order_id: snapshot.order_id,
      local_time: "2026-12-10T16:00:00",
      reason: "Drink missing",
      status: "Open",
      charge_sar: 8,
    };
    await sync(a, bookA, laterObservation, "claims", [
      caseRecord,
      { ...caseRecord, branch: "Al Rabie", source_claim_id: "CL-102" },
    ]);

    const platformCase = {
      source_claim_id: "keeta-case:" + snapshot.order_id,
      source_case_tab: "Keeta Cases",
      branch: "Hittin",
      app: "Keeta",
      order_id: snapshot.order_id,
      order_created_at: "2026-12-10T10:00:00",
      reason: "Wrong meal",
      status: "Approved",
      platform_amount_sar: 20,
    };
    assert.deepEqual(
      await run("public.restaurant_commit_sync_page($1, $2, $3, 'Keeta Cases', 2, 2, $4)", [
        a,
        bookA,
        laterObservation,
        JSON.stringify([platformCase, { ...platformCase, branch: "Unknown" }]),
      ]),
      { applied: 1, unmapped: 1 },
    );

    const undatedCase = {
      ...platformCase,
      source_claim_id: "keeta-case:7890",
      order_id: "7890",
      order_created_at: null,
      reason: "Missing side",
    };
    assert.deepEqual(await sync(a, bookA, laterObservation, "claims", [undatedCase]), {
      applied: 1,
      unmapped: 0,
    });

    await as("authenticated", staff);
    assert.deepEqual((await search(a)).rows, []);
    await as("authenticated", owner);
    const ownerOrders = await search(a, "7416");
    assert.equal(ownerOrders.rows.length, 2);
    assert.deepEqual(ownerOrders.counts, { OK: 1, "Needs review": 1 });
    const rabieUpload = ownerOrders.rows.find((row) => row.branch === "Al Rabie")!.id;
    const ownerTeam = await run<{ members: { id: string; email: string }[] }>(
      "public.restaurant_team($1)",
      [a],
    );
    const managerId = ownerTeam.members.find(
      (member) => member.email === "manager@example.com",
    )!.id;

    await as("authenticated", manager);
    const visible = await search(a, "7416");
    assert.equal(visible.rows.length, 1);
    const managedOrder = visible.rows[0]!;
    assert.equal(managedOrder.submissions, 2);
    assert.equal(managedOrder.status, "OK");
    assert.deepEqual((await search(a, "7416", rabie)).rows, []);
    assert.deepEqual((await search(b)).rows, []);
    assert.equal(await run("public.restaurant_order_details($1)", [rabieUpload]), null);
    assert.equal(await run("public.restaurant_evidence_file($1, 'photo')", [rabieUpload]), null);
    assert.deepEqual(
      await run("public.restaurant_evidence_file($1, 'receipt')", [managedOrder.id]),
      { fileId: snapshot.receipt_file_id, folderId: "Drive_Folder_AAAAAAAA" },
    );
    const detail = await run<{ uploads: { operator: string }[] }>(
      "public.restaurant_order_details($1)",
      [managedOrder.id],
    );
    assert.deepEqual(
      detail.uploads.map((upload) => upload.operator),
      ["Operator A", "Operator B"],
    );
    const matches = await run<{ claimId: string; uploadId: string }[]>(
      "public.restaurant_search_claims($1, 'drink', null, null, 0)",
      [a],
    );
    assert.deepEqual(
      matches.map(({ claimId, uploadId }) => [claimId, uploadId]),
      [["CL-101", managedOrder.id]],
    );
    const [platformMatch] = await run<
      {
        claimId: string;
        reportedAt: string | null;
        orderCreatedAt: string;
        platformAmountSar: number;
        chargeSar: number | null;
        uploadId: string;
      }[]
    >("public.restaurant_search_claims($1, 'wrong meal', null, null, 0)", [a]);
    assert.deepEqual(
      [
        platformMatch?.claimId,
        platformMatch?.reportedAt,
        platformMatch?.orderCreatedAt,
        platformMatch?.platformAmountSar,
        platformMatch?.chargeSar,
        platformMatch?.uploadId,
      ],
      [snapshot.order_id, null, "2026-12-10T07:00:00+00:00", 20, null, managedOrder.id],
    );
    const [undatedMatch] = await run<
      { reportedAt: string | null; orderCreatedAt: string | null }[]
    >("public.restaurant_search_claims($1, '7890', null, null, 0)", [a]);
    assert.equal(undatedMatch?.reportedAt, null);
    assert.equal(undatedMatch?.orderCreatedAt, null);
    assert.equal((await db.query("select id from public.restaurant_claims")).rows.length, 3);
    assert.equal((await db.query("select id from public.restaurant_order_uploads")).rows.length, 2);
    await assert.rejects(
      () => db.query("select photo_file_id from public.restaurant_order_uploads"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.query("update public.restaurant_claims set status = 'Closed'"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.query("select * from private.restaurant_audit"),
      /permission denied/,
    );

    await as("authenticated", owner);
    await run("public.restaurant_update_manager($1, $2, 'general_manager', null, true)", [
      a,
      managerId,
    ]);
    await as("authenticated", manager);
    assert.equal((await search(a)).rows.length, 2);
    assert.equal((await db.query("select id from public.restaurant_claims")).rows.length, 4);
    await as("authenticated", owner);
    await run("public.restaurant_update_manager($1, $2, 'viewer', $3, true)", [
      a,
      managerId,
      rabie,
    ]);
    await as("authenticated", manager);
    assert.equal((await search(a)).rows[0]?.branch, "Al Rabie");
    assert.equal(await run("public.restaurant_order_details($1)", [managedOrder.id]), null);
    await as("authenticated", owner);
    await run("public.restaurant_update_manager($1, $2, 'viewer', $3, false)", [
      a,
      managerId,
      rabie,
    ]);
    await as("authenticated", manager);
    assert.deepEqual(
      (await run<{ workspaces: unknown[] }>("public.restaurant_context()")).workspaces,
      [],
    );
    assert.deepEqual((await search(a)).rows, []);
    assert.equal((await db.query("select id from public.restaurant_claims")).rows.length, 0);
    await db.exec("reset role");
    assert.equal(
      await run<number>(
        "(select count(*)::int from private.restaurant_audit where workspace_id = $1 and action = 'restaurant_activated')",
        [a],
      ),
      1,
    );
  } finally {
    await db.close();
  }
});
