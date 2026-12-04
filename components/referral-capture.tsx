"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { flushPendingReferral } from "@/lib/referrals";

/**
 * Records a referral link opened while signed out, as soon as the visitor has
 * an account. Mounted once in the root layout so it runs wherever they land
 * after signing in or confirming their email.
 */
export function ReferralCapture() {
  const { user } = useAuth();

  useEffect(() => {
    if (user) void flushPendingReferral(getSupabaseBrowserClient());
  }, [user]);

  return null;
}
