import { FunctionsHttpError } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";
import type { Database } from "../types/database.generated";

export const RESTAURANT_AUTH_RETURN = "yamdy.restaurant-auth-return";
export const RESTAURANT_INVITE = "yamdy.restaurant-invite";

export type RestaurantWorkspace = {
  id: string;
  name: string;
  role: "owner" | "general_manager" | "viewer";
  activatedAt: string | null;
};

export type RestaurantContext = { isStaff: boolean; workspaces: RestaurantWorkspace[] };
export type Branch = { id: string; name: string; city: string };
export type ManagerRole = "general_manager" | "viewer";
export type Member = {
  id: string;
  email: string;
  name: string | null;
  role: "owner" | ManagerRole;
  branchId: string | null;
  status: "active" | "suspended";
};
export type Invitation = {
  id: string;
  email: string;
  role: ManagerRole;
  branchId: string | null;
  expiresAt: string;
};
export type Team = { members: Member[]; invitations: Invitation[] };
export type Registration = {
  id: string;
  name: string;
  email: string;
  ownerName: string | null;
  activatedAt: string | null;
  createdAt: string;
};
export type Source = { sheetId: string; folderId: string; timeZone: string };

export const uploadStatuses = ["OK", "Items mismatch", "Needs review"] as const;
export type UploadStatus = (typeof uploadStatuses)[number];
export type Order = {
  id: string;
  app: string;
  orderId: string | null;
  branchId: string;
  branch: string;
  receivedAt: string;
  status: UploadStatus;
  photoExpired: boolean;
  submissions: number;
};
export type OrderResults = { rows: Order[]; counts: Partial<Record<UploadStatus, number>> };
export type Upload = {
  id: string;
  receivedAt: string;
  status: UploadStatus;
  operator: string | null;
  invoiceBranch: string | null;
  photoQuality: string | null;
  items: string | null;
  notes: string | null;
  photoExpired: boolean;
  hasPhoto: boolean;
  hasReceipt: boolean;
};
export type OrderDetails = Pick<Order, "id" | "app" | "orderId" | "branch"> & { uploads: Upload[] };
export type Claim = {
  id: string;
  claimId: string;
  app: string;
  orderId: string | null;
  branch: string;
  reason: string;
  reportedAt: string | null;
  orderCreatedAt: string | null;
  status: string;
  chargeSar: number | null;
  platformAmountSar: number | null;
  notes: string | null;
  uploadId: string | null;
};
export type SyncPage = { tab: string; nextRow: number | null; imported: number; skipped: number };

export function restaurantClient() {
  const client = getSupabase();
  if (!client) throw new Error("Supabase is not configured for this application.");
  return client;
}

type Rpc = Database["public"]["Functions"];
type RestaurantRpc = Extract<keyof Rpc, `restaurant_${string}`>;

export async function restaurantRpc<Name extends RestaurantRpc>(
  name: Name,
  args: Rpc[Name]["Args"],
) {
  const { data, error } = await restaurantClient().rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

export async function evidenceFunction<T>(body: Record<string, unknown>) {
  const { data, error, response } = await restaurantClient().functions.invoke<T>(
    "restaurant-evidence",
    {
      body,
    },
  );
  if (error instanceof FunctionsHttpError) {
    const reply = (await error.context.json().catch(() => null)) as { message?: string } | null;
    throw new Error(reply?.message ?? "The evidence service is unavailable.");
  }
  if (error) throw new Error("The evidence service is unavailable.");
  if (!data) throw new Error("The evidence service returned no response.");
  if (data instanceof Blob) {
    const mime = response?.headers.get("X-Evidence-Content-Type");
    if (mime && ["image/jpeg", "image/png", "image/webp"].includes(mime)) {
      return data.slice(0, data.size, mime) as T;
    }
  }
  return data;
}

export function restaurantTime(value: string | null) {
  if (!value) return "Unavailable";
  return new Intl.DateTimeFormat("en-SA", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
