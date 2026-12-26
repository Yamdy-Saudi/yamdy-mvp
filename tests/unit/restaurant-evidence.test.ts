import assert from "node:assert/strict";
import { test } from "node:test";
import {
  driveId,
  parseClaimPage,
  parseOrderPage,
  parsePlatformCasePage,
} from "../../supabase/functions/restaurant-evidence/sheets.ts";

test("the evidence adapter preserves the sheet operator, original ID, status, and retention markers", () => {
  const headers = [
    "Received At",
    "Operator Branch",
    "App",
    "Full Order ID",
    "Status",
    "Operator",
    "Drive File ID",
    "Photo Link",
    "Receipt Image Link",
    "Customer Phone",
  ];
  const rows = [
    [
      "2026-12-10 14:55:21",
      "Hittin",
      "Kita",
      "0012345678901234",
      "Items mismatch",
      "Operator A",
      "file_first_ABCDEFGHIJ",
      "Photo deleted (retention)",
      "",
      "0500000000",
    ],
    [
      "2026-12-10 14:59:23",
      "Hittin",
      "Keeta",
      "0012345678901234",
      "OK",
      "Operator B",
      "",
      "https://drive.google.com/file/d/file_second_ABCDEFGHIJ/view",
      "https://drive.google.com/open?id=crop_second_ABCDEFGHIJ",
    ],
    ["2026-02-31 13:15", "Hittin", "Keeta", "0123", "OK", "", "file_third_ABCDEFGHIJ"],
  ];
  const result = parseOrderPage(headers, rows);
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((row) => [row.order_id, row.app, row.operator_name, row.photo_expired]),
    [
      ["0012345678901234", "Keeta", "Operator A", true],
      ["0012345678901234", "Keeta", "Operator B", false],
    ],
  );
  assert.equal(result[1]?.receipt_file_id, "crop_second_ABCDEFGHIJ");
  assert.doesNotMatch(JSON.stringify(result), /0500000000/);
  assert.equal(driveId("https://example.com/file/d/file_second_ABCDEFGHIJ/view"), null);
});

test("claims use source statuses and preserve an unknown charge", () => {
  const headers = [
    "Claim ID",
    "Order ID",
    "App",
    "Branch",
    "Reported At",
    "Reason",
    "Status",
    "Charge (SAR)",
  ];
  const row = [
    "CL-1",
    "1234",
    "Hunger Station",
    "Hittin",
    "2026-12-10 14:00",
    "Drink missing",
    "Appeal in review",
    "",
  ];
  assert.deepEqual(parseClaimPage(headers, [row]), [
    {
      source_claim_id: "CL-1",
      branch: "Hittin",
      app: "HungerStation",
      order_id: "1234",
      local_time: "2026-12-10T14:00",
      reason: "Drink missing",
      status: "Appeal in review",
      charge_sar: null,
      notes: null,
    },
  ]);
  assert.throws(() => parseClaimPage(["Claim ID"], [row]), /Missing required workbook column/);
});

test("platform case adapters preserve the stored order ID, date basis, and source result", () => {
  const platformColumns = [
    "order_created_at",
    "order_id",
    "compensation_reason",
    "branch_name",
    "Missing item Name",
    "Proof",
    "Note",
    "Results ",
    "Amount (SAR)",
    "Rejection Reason",
  ];
  const [hs] = parsePlatformCasePage("HungerStation Cases", platformColumns, [
    [
      "12/14/26 12:15 AM",
      "0012345678",
      "Item missing",
      "Hittin",
      "",
      "https://drive.google.com/private",
      "",
      "Rejected",
      "SAR 44.00",
      "Invalid proof",
    ],
  ]);
  assert.equal(hs?.order_created_at, "2026-12-14T00:15:00");
  assert.equal(hs?.order_id, "0012345678");
  assert.equal(hs?.platform_amount_sar, 44);
  assert.equal(hs?.status, "Rejected");
  assert.doesNotMatch(JSON.stringify(hs), /drive.google|local_time|charge_sar/);

  const [keeta, undated] = parsePlatformCasePage("Keeta Cases", platformColumns, [
    ["2026-12-14 08:15", "0000012345678901", "Item missing", "Hittin", "", "", "", "Pending"],
    ["2026-02-31 08:15", "0000098765432101", "Item missing", "Hittin"],
    ["", "0000012345678902", "Item missing", "Hittin"],
  ]);
  assert.equal(keeta?.source_claim_id, "keeta-case:0000012345678901");
  assert.equal(keeta?.platform_amount_sar, null);
  assert.equal(undated?.source_case_tab, "Keeta Cases");
  assert.equal(undated?.order_created_at, null);

  const jahezColumns = ["Branch", "Order #", "Order Creation Date", "Comments", "Results "];
  const jahez = parsePlatformCasePage("Jahez Cases", jahezColumns, [
    ["Hittin", "0012345678", "12/1/2026 9:09", "Missing item"],
    ["Hittin", "0012345678", "12/2/2026 0:09", "Missing item", "perfect"],
  ]);
  assert.equal(jahez[0]?.status, "No result recorded");
  assert.equal(jahez[1]?.status, "perfect");
  assert.notEqual(jahez[0]?.source_claim_id, jahez[1]?.source_claim_id);
});
