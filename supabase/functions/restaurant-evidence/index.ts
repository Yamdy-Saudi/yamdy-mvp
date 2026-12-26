import { timingSafeEqual } from "node:crypto";
import { evidenceImage, googleToken, sheetRanges, sheetTabs } from "./google.ts";
import {
  isPlatformCaseTab,
  parseClaimPage,
  parseOrderPage,
  parsePlatformCasePage,
  type Row,
} from "./sheets.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, x-restaurant-sync-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "X-Evidence-Content-Type",
};
const PAGE_SIZE = 500;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { ...cors, "Cache-Control": "no-store" } });
}

async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
  authorization: string,
  service = false,
) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get(service ? "SUPABASE_SERVICE_ROLE_KEY" : "SUPABASE_ANON_KEY");
  if (!url || !key) throw new RequestError(503, "Evidence service is not configured.");
  const response = await fetch(url + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: service ? "Bearer " + key : authorization,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new RequestError(response.status, "Evidence access denied.");
    throw new RequestError(502, "The evidence database could not complete this request.");
  }
  return (await response.json()) as T;
}

function identifier(value: unknown) {
  if (typeof value !== "string" || !uuid.test(value))
    throw new RequestError(400, "Invalid record ID.");
  return value;
}

function monthlyCellRow(left: Row, right: Row) {
  // Read A:T and Y:Z only. Customer names and phone numbers are outside these ranges.
  return [...Array.from({ length: 20 }, (_, index) => left[index] ?? null), ...right];
}

function schedulerAuthorized(request: Request) {
  const submitted = request.headers.get("x-restaurant-sync-key");
  const expected = Deno.env.get("RESTAURANT_SYNC_KEY");
  if (!submitted || !expected || expected.length < 32) return false;
  const encoder = new TextEncoder();
  const actualBytes = encoder.encode(submitted);
  const expectedBytes = encoder.encode(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

async function sync(input: Record<string, unknown>, authorization: string, scheduled: boolean) {
  const workspace = identifier(input["workspace"]);
  const source = await rpc<{ sheetId: string; timeZone: string } | null>(
    scheduled ? "restaurant_sync_source" : "restaurant_source",
    { p_workspace: workspace },
    authorization,
    scheduled,
  );
  if (!source) throw new RequestError(409, "Connect the evidence workbook first.");
  const observed = new Date();
  const defaultTab = new Intl.DateTimeFormat("sv-SE", {
    timeZone: source.timeZone,
    year: "numeric",
    month: "2-digit",
  }).format(observed);
  const tab = input["tab"] ?? defaultTab;
  if (
    typeof tab !== "string" ||
    (tab !== "Appeals" && !isPlatformCaseTab(tab) && !/^\d{4}-(0[1-9]|1[0-2])$/.test(tab))
  ) {
    throw new RequestError(400, "Choose a YYYY-MM month, Appeals, or a platform Cases tab.");
  }
  const start = scheduled
    ? await rpc<number>(
        "restaurant_sync_cursor",
        { p_workspace: workspace, p_tab: tab },
        authorization,
        true,
      )
    : (input["startRow"] ?? 2);
  if (typeof start !== "number" || !Number.isInteger(start) || start < 2 || start > 1000000) {
    throw new RequestError(400, "Invalid workbook row.");
  }
  const token = await googleToken("sheets");
  const sheet = (await sheetTabs(source.sheetId, token)).find((item) => item.title === tab);
  if (!sheet || sheet.rows < start) return { tab, nextRow: null, imported: 0, skipped: 0 };
  const end = Math.min(start + PAGE_SIZE - 1, sheet.rows);
  const kind = tab === "Appeals" || isPlatformCaseTab(tab) ? "claims" : "orders";
  const prefix = "'" + tab + "'!";
  let rows: Row[];
  let parsed: Array<Record<string, unknown>>;
  if (kind === "orders") {
    const [head = [], headTail = [], body = [], tail = []] = await sheetRanges(
      source.sheetId,
      [
        prefix + "A1:T1",
        prefix + "Y1:Z1",
        prefix + "A" + start + ":T" + end,
        prefix + "Y" + start + ":Z" + end,
      ],
      token,
    );
    rows = Array.from({ length: Math.max(body.length, tail.length) }, (_, index) =>
      monthlyCellRow(body[index] ?? [], tail[index] ?? []),
    );
    parsed = parseOrderPage(monthlyCellRow(head[0] ?? [], headTail[0] ?? []), rows);
  } else {
    const lastColumn = isPlatformCaseTab(tab) ? (tab === "Jahez Cases" ? "H" : "K") : "I";
    const [head = [], body = []] = await sheetRanges(
      source.sheetId,
      [prefix + "A1:" + lastColumn + "1", prefix + "A" + start + ":" + lastColumn + end],
      token,
    );
    if (!head[0]?.length && !body.length) return { tab, nextRow: null, imported: 0, skipped: 0 };
    rows = body;
    parsed = isPlatformCaseTab(tab)
      ? parsePlatformCasePage(tab, head[0] ?? [], rows)
      : parseClaimPage(head[0] ?? [], rows);
  }
  const observedRows = rows.filter((row) => row.some((value) => String(value ?? "").trim())).length;
  const nextRow = rows.length === PAGE_SIZE && end < sheet.rows ? end + 1 : null;
  const importArgs = {
    p_workspace: workspace,
    p_sheet: source.sheetId,
    p_observed_at: observed.toISOString(),
    p_rows: parsed,
  };
  type ImportResult = { applied: number; unmapped: number; cursorChanged?: boolean };
  const result = scheduled
    ? await rpc<ImportResult>(
        "restaurant_commit_sync_page",
        {
          ...importArgs,
          p_tab: tab,
          p_start: start,
          p_next: kind === "claims" ? (nextRow ?? 2) : start + rows.length,
        },
        authorization,
        true,
      )
    : parsed.length
      ? await rpc<ImportResult>(
          "restaurant_import_evidence",
          {
            ...importArgs,
            p_kind: kind,
          },
          authorization,
          true,
        )
      : { applied: 0, unmapped: 0 };
  return {
    tab,
    nextRow,
    cursorChanged: result.cursorChanged ?? false,
    imported: result.applied,
    skipped: result.cursorChanged ? 0 : observedRows - parsed.length + result.unmapped,
  };
}

async function asset(input: Record<string, unknown>, authorization: string) {
  const upload = identifier(input["upload"]);
  const kind = input["kind"];
  if (kind !== "photo" && kind !== "receipt")
    throw new RequestError(400, "Invalid evidence image type.");
  const file = await rpc<{ fileId: string | null; folderId: string } | null>(
    "restaurant_evidence_file",
    { p_upload: upload, p_kind: kind },
    authorization,
  );
  if (!file?.fileId) throw new RequestError(404, "Evidence image is unavailable.");
  const image = await evidenceImage(file.fileId, file.folderId, await googleToken("drive"));
  if (!image)
    throw new RequestError(404, "The image is no longer available from the evidence folder.");
  return new Response(image.body, {
    headers: {
      ...cors,
      "Content-Type": "application/octet-stream",
      "X-Evidence-Content-Type": image.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json({ message: "Use POST." }, 405);
  const authorization = request.headers.get("Authorization") ?? "";
  const scheduled = schedulerAuthorized(request);
  if (!scheduled && !authorization.startsWith("Bearer "))
    return json({ message: "Sign in to Yamdy." }, 401);
  try {
    let input: Record<string, unknown>;
    try {
      const body = await request.text();
      if (body.length > 4096) throw new Error();
      const value: unknown = JSON.parse(body);
      if (!value || Array.isArray(value) || typeof value !== "object") throw new Error();
      input = value as Record<string, unknown>;
    } catch {
      return json({ message: "Invalid evidence request." }, 400);
    }
    if (input["action"] === "asset" && authorization.startsWith("Bearer "))
      return await asset(input, authorization);
    if (input["action"] === "sync") return json(await sync(input, authorization, scheduled));
    return json({ message: "Unknown evidence action." }, 400);
  } catch (error) {
    if (error instanceof RequestError) return json({ message: error.message }, error.status);
    if (
      error instanceof Error &&
      /^(Google evidence |The evidence workbook |Could not read the evidence |Missing required workbook column: )/.test(
        error.message,
      )
    ) {
      return json({ message: error.message }, 502);
    }
    return json({ message: "The evidence service is temporarily unavailable." }, 502);
  }
});
