"use client";

import { useEffect, useState } from "react";
import { Gift, Loader2, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin-shell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { avatarFallback } from "@/lib/fallback-image";
import type { Profile } from "@/lib/types/database";

/** One £30 referral commission, as admin_referral_commissions returns it. */
type Commission = {
  id: string;
  referrer_id: string;
  referrer_email: string | null;
  amount: number;
  status: "unpaid" | "requested" | "paid";
  property_title: string | null;
  referred_user_name: string | null;
  created_at: string;
  paid_at: string | null;
};

const isOwed = (c: Commission) => c.status !== "paid";

/** One host's live-gift earnings, as admin_gift_earnings returns it. */
type GiftPayout = {
  id: string;
  amount: number;
  gift_count: number;
  status: "requested" | "paid";
  created_at: string;
  paid_at: string | null;
  refunded_gbp: number;
};

type GiftHost = {
  host_id: string;
  host_email: string | null;
  unrequested_gbp: number;
  refunded_gbp: number;
  payouts: GiftPayout[];
};

const gbp = (n: number) => `£${Number(n || 0).toFixed(2)}`;

export default function AdminUsersPage() {
  const supabase = getSupabaseBrowserClient();
  const [rows, setRows] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [owedFilter, setOwedFilter] = useState<"none" | "referral" | "gift">("none");
  const [open, setOpen] = useState<string | null>(null);
  const [giftHosts, setGiftHosts] = useState<GiftHost[]>([]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [{ data }, { data: owed, error }, { data: gifts, error: giftError }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300),
        supabase.rpc("admin_referral_commissions"),
        supabase.rpc("admin_gift_earnings"),
      ]);
      setRows((data ?? []) as Profile[]);
      if (error) toast.error(`Referral commissions: ${error.message}`);
      setCommissions((owed ?? []) as Commission[]);
      if (giftError) toast.error(`Live gift earnings: ${giftError.message}`);
      setGiftHosts((gifts ?? []) as unknown as GiftHost[]);
      setLoading(false);
    })();
  }, [supabase]);

  const commissionsFor = (userId: string) => commissions.filter((c) => c.referrer_id === userId);
  const owedTo = (userId: string) =>
    commissionsFor(userId)
      .filter(isOwed)
      .reduce((total, c) => total + Number(c.amount), 0);
  const owedIds = new Set(commissions.filter(isOwed).map((c) => c.referrer_id));
  const totalOwed = commissions.filter(isOwed).reduce((t, c) => t + Number(c.amount), 0);

  const giftHostFor = (userId: string) => giftHosts.find((h) => h.host_id === userId);
  /** Withdrawals a host has requested and not yet been paid. */
  const giftOwedTo = (userId: string) =>
    (giftHostFor(userId)?.payouts ?? [])
      .filter((p) => p.status === "requested")
      .reduce((total, p) => total + Number(p.amount), 0);
  const giftOwedIds = new Set(giftHosts.filter((h) => giftOwedTo(h.host_id) > 0).map((h) => h.host_id));
  const totalGiftOwed = giftHosts.reduce((t, h) => t + giftOwedTo(h.host_id), 0);

  async function setGiftPaid(hostId: string, payout: GiftPayout, paid: boolean) {
    setBusy(payout.id);
    const { error } = await supabase.rpc("admin_set_gift_payout_paid", {
      p_payout_id: payout.id,
      p_paid: paid,
    });
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    setGiftHosts((prev) =>
      prev.map((h) =>
        h.host_id !== hostId
          ? h
          : {
              ...h,
              payouts: h.payouts.map((p) =>
                p.id === payout.id
                  ? { ...p, status: paid ? "paid" : "requested", paid_at: paid ? new Date().toISOString() : null }
                  : p
              ),
            }
      )
    );
    toast.success(paid ? "Marked as paid" : "Marked as not paid");
  }

  async function setPaid(c: Commission, paid: boolean) {
    setBusy(c.id);
    const { error } = await supabase.rpc("admin_set_referral_paid", {
      p_earning_id: c.id,
      p_paid: paid,
    });
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    setCommissions((prev) =>
      prev.map((x) =>
        x.id === c.id
          ? { ...x, status: paid ? "paid" : "unpaid", paid_at: paid ? new Date().toISOString() : null }
          : x
      )
    );
    toast.success(paid ? "Marked as paid" : "Marked as not paid");
  }

  async function toggleSuspend(p: Profile) {
    setBusy(p.id);
    const next = !p.is_suspended;
    const { error } = await supabase
      .from("profiles")
      .update({
        is_suspended: next,
        suspended_at: next ? new Date().toISOString() : null,
        suspension_reason: next ? "Suspended by admin" : null,
      })
      .eq("id", p.id);
    setBusy(null);
    if (error) toast.error(error.message);
    else {
      setRows((prev) =>
        prev.map((r) => (r.id === p.id ? { ...r, is_suspended: next } : r))
      );
      toast.success(next ? "User suspended" : "User unsuspended");
    }
  }

  async function toggleAdmin(p: Profile) {
    setBusy(p.id);
    const next = p.role === "admin" ? "user" : "admin";
    const { error } = await supabase.from("profiles").update({ role: next }).eq("id", p.id);
    setBusy(null);
    if (error) toast.error(error.message);
    else {
      setRows((prev) =>
        prev.map((r) => (r.id === p.id ? { ...r, role: next as Profile["role"] } : r))
      );
      toast.success(`Role set to ${next}.`);
    }
  }

  const filtered = rows.filter(
    (r) =>
      (owedFilter === "none" ||
        (owedFilter === "referral" && owedIds.has(r.id)) ||
        (owedFilter === "gift" && giftOwedIds.has(r.id))) &&
      (!q ||
        // Payout emails arrive from the user's address, so it is searchable too.
        `${r.name ?? ""} ${r.city ?? ""} ${r.phone ?? ""} ${commissionsFor(r.id)[0]?.referrer_email ?? ""} ${giftHostFor(r.id)?.host_email ?? ""}`
          .toLowerCase()
          .includes(q.toLowerCase()))
  );

  return (
    <AdminShell title="Users">
      <Input
        placeholder="Search by name, city or phone"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setOwedFilter((v) => (v === "referral" ? "none" : "referral"))}
        className={`w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
          owedFilter === "referral"
            ? "bg-amber-700 border-amber-700 text-white"
            : "bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100"
        }`}
      >
        <Gift className="size-4" />
        <span className="flex-1 text-left">
          Owed referral commission: {owedIds.size} user{owedIds.size === 1 ? "" : "s"} · £
          {totalOwed.toLocaleString()}
        </span>
        <span className="text-xs">{owedFilter === "referral" ? "Show all" : "Show only these"}</span>
      </button>
      <button
        type="button"
        onClick={() => setOwedFilter((v) => (v === "gift" ? "none" : "gift"))}
        className={`w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
          owedFilter === "gift"
            ? "bg-amber-700 border-amber-700 text-white"
            : "bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100"
        }`}
      >
        <Sparkles className="size-4" />
        <span className="flex-1 text-left">
          Owed live gift earnings: {giftOwedIds.size} user{giftOwedIds.size === 1 ? "" : "s"} ·{" "}
          {gbp(totalGiftOwed)}
        </span>
        <span className="text-xs">{owedFilter === "gift" ? "Show all" : "Show only these"}</span>
      </button>
      {loading ? (
        <div className="text-center py-10 text-muted-foreground">
          <Loader2 className="size-5 animate-spin mx-auto" />
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((p) => (
            <li key={p.id}>
              <Card className="p-3 flex items-center gap-3">
                <Avatar className="size-10">
                  <AvatarImage src={p.avatar_url ?? undefined} />
                  <AvatarFallback>
                    <img src={avatarFallback(p.name)} alt="" />
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium line-clamp-1">
                      {p.name ?? "Unnamed"}
                    </span>
                    {p.role === "admin" && (
                      <Badge variant="default" className="gap-1">
                        <ShieldCheck className="size-3" /> Admin
                      </Badge>
                    )}
                    {p.is_suspended && (
                      <Badge variant="destructive" className="gap-1">
                        <ShieldAlert className="size-3" /> Suspended
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground line-clamp-1">
                    {p.user_type ?? "—"} · {p.city ?? ""}
                  </div>
                  {(commissionsFor(p.id).length > 0 || giftHostFor(p.id)) && (
                    <button
                      type="button"
                      onClick={() => setOpen(open === p.id ? null : p.id)}
                      className="mt-1 text-xs font-semibold text-amber-700 hover:underline"
                    >
                      {commissionsFor(p.id).length > 0 &&
                        `${owedTo(p.id) > 0 ? `Owed £${owedTo(p.id)}` : "Referrals paid"} · ${
                          commissionsFor(p.id).length
                        } commission${commissionsFor(p.id).length === 1 ? "" : "s"}`}
                      {commissionsFor(p.id).length > 0 && giftHostFor(p.id) && " · "}
                      {giftHostFor(p.id) &&
                        (giftOwedTo(p.id) > 0 ? `Gifts owed ${gbp(giftOwedTo(p.id))}` : "Live gifts")}{" "}
                      {open === p.id ? "▲" : "▼"}
                    </button>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy === p.id}
                  onClick={() => toggleAdmin(p)}
                >
                  {p.role === "admin" ? "Demote" : "Promote"}
                </Button>
                <Button
                  size="sm"
                  variant={p.is_suspended ? "default" : "destructive"}
                  disabled={busy === p.id}
                  onClick={() => toggleSuspend(p)}
                >
                  {p.is_suspended ? "Unsuspend" : "Suspend"}
                </Button>
              </Card>
              {open === p.id && (
                <Card className="mt-1 p-3 space-y-2 bg-amber-50/60">
                  {commissionsFor(p.id)[0]?.referrer_email && (
                    <div className="text-xs text-muted-foreground">
                      Pay to: <span className="font-medium">{commissionsFor(p.id)[0].referrer_email}</span>
                    </div>
                  )}
                  {commissionsFor(p.id).map((c) => (
                    <div key={c.id} className="flex items-center gap-3 border-t border-amber-200 pt-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium line-clamp-1">
                          £{Number(c.amount)} · {c.property_title ?? "Property"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(c.created_at).toLocaleDateString()}
                          {c.referred_user_name ? ` · booked by ${c.referred_user_name}` : ""}
                          {c.status === "requested" ? " · payout requested" : ""}
                          {c.paid_at ? ` · paid ${new Date(c.paid_at).toLocaleDateString()}` : ""}
                        </div>
                      </div>
                      <Badge variant={c.status === "paid" ? "default" : "outline"}>
                        {c.status === "paid" ? "Paid" : "Not paid"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === c.id}
                        onClick={() => setPaid(c, c.status !== "paid")}
                      >
                        {c.status === "paid" ? "Mark not paid" : "Mark paid"}
                      </Button>
                    </div>
                  ))}
                  {giftHostFor(p.id) && (
                    <div className="border-t border-amber-300 pt-2 space-y-2">
                      <div className="text-sm font-semibold">Live gift earnings</div>
                      {giftHostFor(p.id)!.host_email && (
                        <div className="text-xs text-muted-foreground">
                          Pay to: <span className="font-medium">{giftHostFor(p.id)!.host_email}</span>
                        </div>
                      )}
                      <div className="text-xs text-muted-foreground">
                        Not yet requested: {gbp(giftHostFor(p.id)!.unrequested_gbp)}
                        {Number(giftHostFor(p.id)!.refunded_gbp) > 0 &&
                          ` · Refunded gifts: ${gbp(giftHostFor(p.id)!.refunded_gbp)}`}
                      </div>
                      {giftHostFor(p.id)!.payouts.map((g) => (
                        <div key={g.id} className="flex items-center gap-3 border-t border-amber-200 pt-2">
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium">
                              {gbp(g.amount)} · {g.gift_count} gifts
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Requested {new Date(g.created_at).toLocaleDateString()}
                              {g.paid_at ? ` · paid ${new Date(g.paid_at).toLocaleDateString()}` : ""}
                            </div>
                            {Number(g.refunded_gbp) > 0 && (
                              <div className="text-xs text-red-600">
                                ⚠️ {gbp(g.refunded_gbp)} of this was refunded by the buyer
                              </div>
                            )}
                          </div>
                          <Badge variant={g.status === "paid" ? "default" : "outline"}>
                            {g.status === "paid" ? "Paid" : "Not paid"}
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy === g.id}
                            onClick={() => setGiftPaid(p.id, g, g.status !== "paid")}
                          >
                            {g.status === "paid" ? "Mark not paid" : "Mark paid"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
