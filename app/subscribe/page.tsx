import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { SiteShell } from "@/components/site-shell";
import { OpenInApp } from "@/components/open-in-app";
import { Button } from "@/components/ui/button";
import { appLink } from "@/lib/app-links";
import { LISTING_PLANS } from "@/lib/plans";

/**
 * The page behind a shared subscription link.
 *
 * With the app installed this is usually never seen: /subscribe is a
 * Universal Link / App Link, so the OS opens the app's plans page directly.
 * Everyone else sees the plans here, can open the app, or pay on the web.
 */

const TITLE = "Subscribe to SafeHome";
const DESCRIPTION =
  "Message room owners, match with roommates and book trusted services. Monthly £50 · Premium £100.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/subscribe" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/subscribe",
    siteName: "SafeHome",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const SHOWN = ["standard-monthly", "premium"];

export default function SubscribePage() {
  const plans = LISTING_PLANS.filter((p) => SHOWN.includes(p.id));

  return (
    <SiteShell>
      <div className="container mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-3xl font-bold text-slate-900">{TITLE}</h1>
        <p className="mt-2 text-muted-foreground">
          Choose a plan to message room owners, match with roommates and book trusted services.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-2xl border bg-white p-5 shadow-sm ${plan.popular ? "border-amber-400" : ""}`}
            >
              <div className="text-sm font-semibold text-muted-foreground">{plan.name}</div>
              <div className="mt-1 text-3xl font-bold text-slate-900">
                £{plan.price}
                <span className="text-base font-normal text-muted-foreground"> / month</span>
              </div>
              <ul className="mt-4 space-y-2 text-sm text-slate-700">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="size-4 shrink-0 text-primary mt-0.5" /> {f}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 space-y-4">
          <OpenInApp deepLink={`${appLink.home()}subscribe`} label="the plans" />
          <Button asChild variant="outline" className="w-full">
            <Link href="/listing-payment">Subscribe on the web</Link>
          </Button>
        </div>
      </div>
    </SiteShell>
  );
}
