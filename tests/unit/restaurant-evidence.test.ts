import assert from "node:assert/strict";
import { test } from "node:test";
import {
  driveId,
  parseClaimPage,
  parseOrderPage,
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
