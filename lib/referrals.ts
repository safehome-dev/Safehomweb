import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Property referrals: links carry ?ref=CODE, and when the visitor books, the
 * sharer earns £30. The server decides the commission from visits recorded
 * through record_referral_visit; nothing here can credit anyone.
 *
 * A visit can only be recorded against an account, but invite links mostly
 * reach people who don't have one yet. So a signed-out visit is kept in the
 * browser and recorded by <ReferralCapture /> once they sign in or sign up,
 * including after the confirmation email brings them back.
 */

export type ReferralScope = "property" | "invite";

export const INVITE_HEADLINE = "🏡 Click here to register and explore available property listings!";
export const INVITE_BODY =
  "Join Safe Homes Worldwide today and earn £30 for every successful referral you make. Share, refer, and earn!";

const KEY = "safehome:pendingReferral";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type Pending = { code: string; propertyId: string; scope: ReferralScope; at: number };

export async function captureReferral(
  supabase: SupabaseClient,
  signedIn: boolean,
  code: string,
  propertyId: string,
  scope: ReferralScope
): Promise<void> {
  if (signedIn) {
    await supabase.rpc("record_referral_visit", {
      p_code: code,
      p_property_id: propertyId,
      p_scope: scope,
    });
    return;
  }
  try {
    const pending: Pending = { code, propertyId, scope, at: Date.now() };
    localStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    // Storage blocked: the visit is only recorded if they come back signed in.
  }
}

/** Records a visit saved while signed out. Call once a user is signed in. */
export async function flushPendingReferral(supabase: SupabaseClient): Promise<void> {
  let pending: Pending | null = null;
  try {
    const raw = localStorage.getItem(KEY);
    pending = raw ? (JSON.parse(raw) as Pending) : null;
    localStorage.removeItem(KEY);
  } catch {
    return;
  }
  if (!pending || Date.now() - pending.at > MAX_AGE_MS) return;
  await supabase.rpc("record_referral_visit", {
    p_code: pending.code,
    p_property_id: pending.propertyId,
    p_scope: pending.scope,
  });
}
