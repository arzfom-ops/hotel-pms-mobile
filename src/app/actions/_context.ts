import { can } from "@/lib/permissions";
import { getViewer, type Viewer } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ActionState {
  ok: boolean;
  message: string;
}

export const DEMO_MESSAGE =
  "Demo mode is read-only. Add your Supabase keys in .env.local (see .env.example) to persist changes.";

export type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type ActionContext =
  | { error: string }
  | { viewer: Viewer; supabase: Supabase; userId: string };

export async function actionContext(permission?: string): Promise<ActionContext> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Your session expired. Please sign in again." };
  if (viewer.isDemo) return { error: DEMO_MESSAGE };
  if (permission && !can(viewer.permissions, permission)) {
    return { error: "Your role does not allow this action." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your session expired. Please sign in again." };

  return { viewer, supabase, userId: user.id };
}

export function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function readNumber(formData: FormData, key: string, fallback = 0): number {
  const raw = readText(formData, key).replace(/[^\d.,-]/g, "");
  if (!raw) return fallback;

  let normalized = raw;
  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  if (hasComma && hasDot) {
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      // Indonesian convention: dots group thousands, the comma is the decimal.
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      // US convention: commas group thousands, the dot is the decimal.
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasComma) {
    normalized = normalized.replace(",", ".");
  } else if (hasDot) {
    const parts = normalized.split(".");
    // More than one dot, or exactly three trailing digits (e.g. 150.000), is a
    // thousands separator; a single dot like 1.5 stays a decimal point.
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      normalized = parts.join("");
    }
  }

  const value = Number(normalized);
  return Number.isFinite(value) ? value : fallback;
}

export function readList(formData: FormData, key: string): string[] {
  return formData
    .getAll(key)
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function randomCode(prefix: string, length = 6): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${prefix}-${code}`;
}
