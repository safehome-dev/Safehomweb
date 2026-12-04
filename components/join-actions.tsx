"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { OpenInApp } from "@/components/open-in-app";
import { appLink } from "@/lib/app-links";
import { useAuth } from "@/lib/providers/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { captureReferral } from "@/lib/referrals";
import { propertyHref } from "@/lib/slug";

/**
 * The buttons on an invite page, and the bit that remembers who invited the
 * visitor. Signed out, the invite is kept in the browser and recorded once they
 * create an account or sign in (see ReferralCapture).
 */
export function JoinActions({ propertyId }: { propertyId: string | null }) {
  const { user, loading } = useAuth();
  // Read in the browser only; the invite page itself is cached for everyone.
  const [ref] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("ref")
  );

  useEffect(() => {
    if (!ref || !propertyId || loading) return;
    void captureReferral(getSupabaseBrowserClient(), !!user, ref, propertyId, "invite");
  }, [ref, propertyId, user, loading]);

  // Where to land afterwards: the property they were shown, still carrying
  // the code, or the listings if the property is gone.
  const target = propertyId
    ? `${propertyHref({ id: propertyId, title: "" })}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`
    : "/";
  const next = encodeURIComponent(target);
  const deepLink = propertyId
    ? `${appLink.property(propertyId)}?invite=1${ref ? `&ref=${encodeURIComponent(ref)}` : ""}`
    : appLink.home();

  return (
    <div className="space-y-3">
      {user ? (
        <Button asChild className="w-full" size="lg">
          <Link href={target}>Explore listings</Link>
        </Button>
      ) : (
        <>
          <Button asChild className="w-full" size="lg">
            <Link href={`/signup?next=${next}`}>Create your free account</Link>
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href={`/login?next=${next}`} className="font-medium text-primary">
              Sign in
            </Link>
          </p>
        </>
      )}
      <OpenInApp deepLink={deepLink} label="SafeHome" />
    </div>
  );
}
