type Cell = string | number | boolean | null;
export type Row = Cell[];

const text = (value: Cell | undefined) => String(value ?? "").trim();
const limited = (value: Cell | undefined, max: number) => text(value).slice(0, max) || null;

const APP_NAMES: Record<string, string> = {
  hungerstation: "HungerStation",
  keeta: "Keeta",
  kita: "Keeta",
  jahez: "Jahez",
};

function platform(raw: string) {
  return APP_NAMES[raw.toLowerCase().replace(/\s/g, "")] ?? raw.slice(0, 80);
}

function localTime(raw: string) {
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(raw)) return null;
  const iso = raw.replace(" ", "T");
  const parsed = new Date(iso + "Z");
  return Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, iso.length) !== iso
    ? null
    : iso;
}

export function headerMap(header: Row, required: string[]) {
  const positions = new Map(header.map((value, index) => [text(value).toLowerCase(), index]));
  for (const name of required) {
    if (!positions.has(name.toLowerCase()))
      throw new Error("Missing required workbook column: " + name);
  }
  return (row: Row, name: string) => text(row[positions.get(name.toLowerCase()) ?? -1]);
}

export function driveId(raw: string) {
  if (/^[A-Za-z0-9_-]{10,150}$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "drive.google.com") return null;
    const id =
      url.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]{10,150})(?:\/|$)/)?.[1] ??
      url.searchParams.get("id");
    return id && /^[A-Za-z0-9_-]{10,150}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

const PLATFORM_CASE_TABS = {
  "Keeta Cases": "Keeta",
  "Jahez Cases": "Jahez",
  "HungerStation Cases": "HungerStation",
} as const;

type PlatformCaseTab = keyof typeof PLATFORM_CASE_TABS;

export function isPlatformCaseTab(tab: string): tab is PlatformCaseTab {
  return Object.hasOwn(PLATFORM_CASE_TABS, tab);
}

function caseTime(raw: string, app: (typeof PLATFORM_CASE_TABS)[PlatformCaseTab]) {
  const iso = localTime(raw);
  if (iso) return iso;
  if (app === "Keeta") return null;
  const match = raw.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?(?: (AM|PM))?$/i,
  );
  if (!match) return null;
  const [, month, day, rawYear, hour, minute, seconds = "00", period] = match;
  const year = rawYear.length === 2 ? "20" + rawYear : rawYear;
  const hours = Number(hour);
  if (period && (hours < 1 || hours > 12)) return null;
  const clock = period ? (hours % 12) + (period.toUpperCase() === "PM" ? 12 : 0) : hours;
  return localTime(
    year +
      "-" +
      month.padStart(2, "0") +
      "-" +
      day.padStart(2, "0") +
      "T" +
      String(clock).padStart(2, "0") +
      ":" +
      minute +
      ":" +
      seconds,
  );
}

function money(raw: string) {
  const amount = raw
    .replace(/,/g, "")
    .replace(/^SAR\s*|\s*SAR$/gi, "")
    .trim();
  return /^\d{1,10}(\.\d{1,2})?$/.test(amount) ? Number(amount) : null;
}

function orderId(value: string) {
  return /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,119}$/u.test(value) ? value : null;
}

export function parseOrderPage(header: Row, rows: Row[]) {
  const cell = headerMap(header, [
    "Received At",
    "Operator Branch",
    "App",
    "Full Order ID",
    "Status",
    "Operator",
    "Drive File ID",
  ]);
  return rows.flatMap((row) => {
    const time = localTime(cell(row, "Received At"));
    const status = cell(row, "Status");
    const photoLink = cell(row, "Photo Link");
    const photo = driveId(photoLink);
    const source = driveId(cell(row, "Drive File ID")) ?? photo;
    if (!time || !source || !["OK", "Items mismatch", "Needs review"].includes(status)) return [];
    return [
      {
        source_key: source,
        local_time: time,
        branch: cell(row, "Operator Branch").slice(0, 120),
        invoice_branch: limited(cell(row, "Invoice Branch"), 120),
        app: platform(cell(row, "App")) || "Unknown",
        order_id: orderId(cell(row, "Full Order ID")),
        status,
        operator_name: limited(cell(row, "Operator"), 150),
        photo_quality: limited(cell(row, "Photo Quality"), 120),
        receipt_items: limited(cell(row, "Items"), 6000),
        ai_notes: limited(cell(row, "AI Notes"), 4000),
        photo_file_id: photo ?? source,
        receipt_file_id: driveId(cell(row, "Receipt Image Link")),
        photo_expired: /^photo deleted\b/i.test(photoLink),
      },
    ];
  });
}

export function parseClaimPage(header: Row, rows: Row[]) {
  const cell = headerMap(header, [
    "Claim ID",
    "Order ID",
    "App",
    "Branch",
    "Reported At",
    "Reason",
    "Status",
  ]);
  return rows.flatMap((row) => {
    const time = localTime(cell(row, "Reported At"));
    const id = limited(cell(row, "Claim ID"), 120);
    const amount = cell(row, "Charge (SAR)")
      .replace(/,/g, "")
      .replace(/^SAR\s*|\s*SAR$/gi, "")
      .trim();
    if (!time || !id || (amount && !/^\d{1,10}(\.\d{1,2})?$/.test(amount))) return [];
    return [
      {
        source_claim_id: id,
        branch: cell(row, "Branch").slice(0, 120),
        app: platform(cell(row, "App")),
        order_id: orderId(cell(row, "Order ID")),
        local_time: time,
        reason: cell(row, "Reason").slice(0, 240),
        status: cell(row, "Status").slice(0, 80),
        charge_sar: amount ? Number(amount) : null,
        notes: limited(cell(row, "Notes"), 4000),
      },
    ];
  });
}

export function parsePlatformCasePage(tab: PlatformCaseTab, header: Row, rows: Row[]) {
  const app = PLATFORM_CASE_TABS[tab];
  const columns =
    app === "Jahez"
      ? { branch: "Branch", id: "Order #", date: "Order Creation Date", reason: "Comments" }
      : {
          branch: "branch_name",
          id: "order_id",
          date: "order_created_at",
          reason: "compensation_reason",
        };
  const cell = headerMap(header, [...Object.values(columns), "Results"]);
  return rows.flatMap((row) => {
    const id = orderId(cell(row, columns.id));
    const rawDate = cell(row, columns.date);
    const time = caseTime(rawDate, app);
    const branch = limited(cell(row, columns.branch), 120);
    const reason =
      limited(cell(row, columns.reason), 240) ?? limited(cell(row, "Missing item Name"), 240);
    if (!id || id.length > 100 || !branch || !reason) return [];
    if (!time && (app !== "Keeta" || rawDate)) return [];
    const orderCreatedAt = time?.length === 16 ? time + ":00" : time;
    const notes = [
      cell(row, "Missing item Name") && "Missing item: " + cell(row, "Missing item Name"),
      cell(row, "Note"),
      cell(row, "Rejection Reason") && "Rejection reason: " + cell(row, "Rejection Reason"),
    ]
      .filter(Boolean)
      .join("\n");
    return [
      {
        source_claim_id: app === "Keeta" ? "keeta-case:" + id : id + ":" + orderCreatedAt,
        source_case_tab: tab,
        branch,
        app,
        order_id: id,
        order_created_at: orderCreatedAt,
        reason,
        status: limited(cell(row, "Results"), 80) ?? "No result recorded",
        platform_amount_sar: money(cell(row, "Amount (SAR)")),
        notes: limited(notes, 4000),
      },
    ];
  });
}
