import { importPKCS8, SignJWT } from "npm:jose@6.1.3";
import type { Row } from "./sheets.ts";

const tokenEndpoint = "https://oauth2.googleapis.com/token";
const scopes = {
  sheets: "https://www.googleapis.com/auth/spreadsheets.readonly",
  drive: "https://www.googleapis.com/auth/drive.readonly",
};

export async function googleToken(service: keyof typeof scopes) {
  const account = Deno.env.get("RESTAURANT_GOOGLE_SERVICE_ACCOUNT");
  if (!account) throw new Error("Google evidence credentials are not configured.");
  const { client_email, private_key } = JSON.parse(account) as {
    client_email: string;
    private_key: string;
  };
  const key = await importPKCS8(private_key, "RS256");
  const assertion = await new SignJWT({ scope: scopes[service] })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(client_email)
    .setAudience(tokenEndpoint)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Google evidence authorization failed.");
  const { access_token } = (await response.json()) as { access_token?: string };
  if (!access_token) throw new Error("Google evidence authorization returned no token.");
  return access_token;
}

function googleFetch(url: URL, token: string) {
  return fetch(url, {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
}

export async function sheetTabs(sheetId: string, token: string) {
  const url = new URL(
    "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(sheetId),
  );
  url.searchParams.set("fields", "sheets(properties(title,gridProperties(rowCount)))");
  const response = await googleFetch(url, token);
  if (!response.ok)
    throw new Error("The evidence workbook is unavailable. Check its sharing settings.");
  const data = (await response.json()) as {
    sheets: {
      properties: {
        title: string;
        gridProperties?: { rowCount?: number };
      };
    }[];
  };
  return data.sheets.map(({ properties }) => ({
    title: properties.title,
    rows: properties.gridProperties?.rowCount ?? 0,
  }));
}

export async function sheetRanges(
  sheetId: string,
  ranges: string[],
  token: string,
): Promise<Row[][]> {
  const url = new URL(
    "https://sheets.googleapis.com/v4/spreadsheets/" +
      encodeURIComponent(sheetId) +
      "/values:batchGet",
  );
  for (const range of ranges) url.searchParams.append("ranges", range);
  url.searchParams.set("valueRenderOption", "FORMATTED_VALUE");
  const response = await googleFetch(url, token);
  if (!response.ok) throw new Error("Could not read the evidence workbook.");
  const data = (await response.json()) as { valueRanges: { values?: Row[] }[] };
  return data.valueRanges.map((item) => item.values ?? []);
}

function driveUrl(fileId: string) {
  const url = new URL("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId));
  url.searchParams.set("supportsAllDrives", "true");
  return url;
}

async function metadata(id: string, token: string) {
  const url = driveUrl(id);
  url.searchParams.set("fields", "mimeType,parents,trashed,size");
  const response = await googleFetch(url, token);
  if (!response.ok) return null;
  return (await response.json()) as {
    mimeType?: string;
    parents?: string[];
    trashed?: boolean;
    size?: string;
  };
}

export async function evidenceImage(fileId: string, folderId: string, token: string) {
  const file = await metadata(fileId, token);
  if (
    !file ||
    file.trashed ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.mimeType ?? "")
  )
    return null;
  if (!file.size || Number(file.size) > 20_000_000) return null;
  const directParent = file.parents?.[0];
  if (!directParent) return null;
  if (directParent !== folderId) {
    const parent = await metadata(directParent, token);
    if (!parent || parent.trashed || !parent.parents?.includes(folderId)) return null;
  }
  const url = driveUrl(fileId);
  url.searchParams.set("alt", "media");
  const response = await googleFetch(url, token);
  return response.ok ? { body: response.body, type: file.mimeType! } : null;
}
