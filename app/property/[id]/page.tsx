"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BedDouble,
  Bath,
  Home as HomeIcon,
  MapPin,
  MessageCircle,
  Heart,
  Calendar,
  Share2,
  Gift,
  ChevronLeft,
  ChevronRight,
  Video as VideoIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { SiteShell } from "@/components/site-shell";
import { OpenInApp } from "@/components/open-in-app";
import { appLink, openAppOrStore } from "@/lib/app-links";
import { usePlatform } from "@/lib/use-platform";
import { captureReferral, INVITE_BODY, INVITE_HEADLINE } from "@/lib/referrals";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuth } from "@/lib/providers/auth-provider";
import { useCurrency } from "@/lib/providers/currency-provider";
import { formatPrice } from "@/lib/currency";
import { avatarFallback, propertyFallbackImage } from "@/lib/fallback-image";
import { extractIdFromParam, propertyHref } from "@/lib/slug";
import type { Profile, Property, Review } from "@/lib/types/database";
import { cached } from "@/lib/cache";

export default function PropertyDetailPage() {
  const params = useParams<{ id: string }>();
  const id = useMemo(() => extractIdFromParam(params?.id), [params?.id]);
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();
  const { user, loading: authLoading } = useAuth();
  const { convert, display } = useCurrency();
  const [property, setProperty] = useState<Property | null>(null);
  const [lister, setLister] = useState<Profile | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [loading, setLoading] = useState(true);
  const platform = usePlatform();
  // Referral code of whoever shared the link this page was opened from. Read
  // in the browser only; it never changes the rendered markup, just where the
  // app button points and what gets recorded.
  const [refCode] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("ref")
  );

  // Recorded against the account (or kept until they sign in), so a booking
  // made later in the app still credits whoever shared the link.
  useEffect(() => {
    if (!refCode || !id || authLoading) return;
    void captureReferral(supabase, !!user, refCode, id, "property");
  }, [refCode, id, user, authLoading, supabase]);

  /** Opens this listing in the app, carrying the referral code along. */
  const propertyDeepLink = (propertyId: string) =>
    refCode
      ? `${appLink.property(propertyId)}?ref=${encodeURIComponent(refCode)}`
      : appLink.property(propertyId);

  useEffect(() => {
    // Listings are for signed-in users only; the gate below asks them to sign in.
    if (!id || !user) return;
    let ignore = false;
    (async () => {
      setLoading(true);
      const [p, reviewRows] = await Promise.all([
        cached(
          `property:${id}`,
          async () => {
            const { data } = await supabase
              .from("properties")
              .select("*")
              .eq("id", id)
              .maybeSingle();
            return data as Property | null;
          },
          60_000
        ),
        cached(
          `reviews:${id}`,
          async () => {
            const { data } = await supabase
              .from("reviews")
              .select("*")
              .eq("property_id", id)
              .order("created_at", { ascending: false });
            return (data ?? []) as Review[];
          },
          60_000
        ),
      ]);
      if (ignore) return;
      setProperty(p);
      setReviews(reviewRows);
      if (p?.lister_id) {
        const listerData = await cached(
          `profile:${p.lister_id}`,
          async () => {
            const { data } = await supabase
              .from("profiles")
              .select("*")
              .eq("id", p.lister_id)
              .maybeSingle();
            return data as Profile | null;
          },
          60_000
        );
        if (!ignore) setLister(listerData);
      }
      if (!ignore) setLoading(false);
    })();
    return () => {
      ignore = true;
    };
  }, [id, supabase, user]);

  useEffect(() => {
    if (!user || !property) return;
    (async () => {
      const { data } = await supabase
        .from("wishlists")
        .select("id")
        .eq("user_id", user.id)
        .eq("property_id", property.id)
        .maybeSingle();
      setFavorite(!!data);
    })();
  }, [user, property, supabase]);

  async function toggleFavorite() {
    if (!user) {
      toast.error("Please login to save properties");
      return;
    }
    if (!property) return;
    if (favorite) {
      await supabase
        .from("wishlists")
        .delete()
        .eq("user_id", user.id)
        .eq("property_id", property.id);
      setFavorite(false);
    } else {
      await supabase.from("wishlists").insert({ user_id: user.id, property_id: property.id });
      setFavorite(true);
      toast.success("Saved to wishlist");
    }
  }

  /** "Invite friends & earn £30": the /join page for this property, with the sharer's code. */
  async function shareInvite() {
    if (!property) return;
    const { data: code } = user ? await supabase.rpc("my_referral_code") : { data: null };
    const query = code ? `?ref=${encodeURIComponent(code as string)}` : "";
    const url = `${window.location.origin}${propertyHref(property).replace(/^\/property\//, "/join/")}${query}`;
    const text = `${INVITE_HEADLINE}\n\n${INVITE_BODY}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Join SafeHome", text, url });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n\n${url}`);
      toast.success("Invite link copied to clipboard");
    } catch {
      toast.error("Could not copy the invite link.");
    }
  }

  async function share() {
    if (!property) return;
    // The sharer's own code, so a booking through this link earns them £30.
    const { data: code } = user ? await supabase.rpc("my_referral_code") : { data: null };
    const query = code ? `?ref=${encodeURIComponent(code as string)}` : "";
    const url = `${window.location.origin}${propertyHref(property)}${query}`;
    const data = {
      title: property.title,
      text: `${property.title} — ${property.location_city}, ${property.location_country}`,
      url,
    };
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (typeof navigator.canShare !== "function" || navigator.canShare(data))
    ) {
      try {
        await navigator.share(data);
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard");
    } catch {
      toast.error("Could not share. Long-press the URL bar to copy.");
    }
  }

  const goPrev = useCallback(() => {
    setActiveImage((i) => {
      const total = property?.images?.length ?? 0;
      if (total <= 1) return i;
      return (i - 1 + total) % total;
    });
  }, [property?.images?.length]);

  const goNext = useCallback(() => {
    setActiveImage((i) => {
      const total = property?.images?.length ?? 0;
      if (total <= 1) return i;
      return (i + 1) % total;
    });
  }, [property?.images?.length]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(false);
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, goPrev, goNext]);

  if (!authLoading && !user) {
    // Keep ?ref= so the referral survives the trip through sign-in.
    const here =
      typeof window !== "undefined" ? window.location.pathname + window.location.search : "/";
    return (
      <SiteShell>
        <div className="container mx-auto max-w-md px-4 py-20 text-center">
          <h1 className="text-2xl font-bold text-slate-900">Sign in to view this property</h1>
          <p className="mt-2 text-muted-foreground">
            Create a free account or sign in to see photos, prices and contact the lister.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href={`/login?next=${encodeURIComponent(here)}`}>
              <Button>Sign in</Button>
            </Link>
            <Link href="/signup">
              <Button variant="outline">Create account</Button>
            </Link>
          </div>
        </div>
      </SiteShell>
    );
  }

  if (loading || authLoading) {
    return (
      <SiteShell>
        <div className="container mx-auto px-4 py-8 space-y-4">
          <Skeleton className="aspect-video w-full" />
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </SiteShell>
    );
  }

  if (!property) {
    return (
      <SiteShell>
        <div className="container mx-auto px-4 py-20 text-center text-muted-foreground">
          Property not found.
          <div className="mt-4">
            <Link href="/"><Button variant="outline">Back home</Button></Link>
          </div>
        </div>
      </SiteShell>
    );
  }

  const images = (property.images ?? []) as string[];
  const videoUrls = (Array.isArray(property.video_urls) ? property.video_urls : []) as string[];
  const fallbackHero = propertyFallbackImage(property.title, property.location_city);
  const hero = images[activeImage] ?? fallbackHero;
  const priceTarget = convert(Number(property.price), property.currency ?? "GBP");
  const avgRating = reviews.length
    ? reviews.reduce((sum, r) => sum + (r.rating ?? 0), 0) / reviews.length
    : null;

  return (
    <SiteShell>
      <div className="container mx-auto px-4 py-6 grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6 min-w-0">
          <Card className="p-0 overflow-hidden">
            <div className="relative aspect-video bg-muted group">
              <button
                type="button"
                onClick={() => setLightbox(true)}
                aria-label="View larger image"
                className="absolute inset-0 cursor-zoom-in"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={hero} alt={property.title} className="size-full object-cover" />
              </button>
              <Badge className="absolute top-4 left-4 bg-primary pointer-events-none">
                {property.rental_type === "rent"
                  ? "For Rent"
                  : property.rental_type === "sale"
                    ? "For Sale"
                    : "Available"}
              </Badge>
              {images.length > 1 && (
                <>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={goPrev}
                    aria-label="Previous image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 hover:bg-white shadow"
                  >
                    <ChevronLeft className="size-5" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={goNext}
                    aria-label="Next image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/90 hover:bg-white shadow"
                  >
                    <ChevronRight className="size-5" />
                  </Button>
                  <div className="absolute bottom-3 right-3 px-2 py-1 rounded-md bg-black/60 text-white text-xs pointer-events-none">
                    {activeImage + 1} / {images.length}
                  </div>
                </>
              )}
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto p-2">
                {images.map((src, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveImage(i)}
                    className={`relative size-20 shrink-0 cursor-pointer rounded-md overflow-hidden border-2 ${
                      i === activeImage ? "border-primary" : "border-transparent"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" className="size-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </Card>

          {lightbox && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
              onClick={() => setLightbox(false)}
            >
              <Button
                variant="secondary"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox(false);
                }}
                aria-label="Close"
                className="absolute top-4 right-4 rounded-full bg-white/90 hover:bg-white shadow"
              >
                <X className="size-5" />
              </Button>
              {images.length > 1 && (
                <>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      goPrev();
                    }}
                    aria-label="Previous image"
                    className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-white/90 hover:bg-white shadow"
                  >
                    <ChevronLeft className="size-6" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    aria-label="Next image"
                    className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-white/90 hover:bg-white shadow"
                  >
                    <ChevronRight className="size-6" />
                  </Button>
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-black/70 text-white text-sm">
                    {activeImage + 1} / {images.length}
                  </div>
                </>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={hero}
                alt={property.title}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[90vh] max-w-[95vw] object-contain"
              />
            </div>
          )}

          <div className="space-y-2 min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold break-words">{property.title}</h1>
            <div className="flex items-start text-muted-foreground gap-1 min-w-0">
              <MapPin className="size-4 shrink-0 mt-0.5" />
              <span className="break-words min-w-0">
                {property.location_address}, {property.location_city}
                {property.location_state ? `, ${property.location_state}` : ""}, {property.location_country}
              </span>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              <Badge variant="secondary" className="gap-1">
                <BedDouble className="size-3.5" /> {property.bedrooms} bedrooms
              </Badge>
              <Badge variant="secondary" className="gap-1">
                <Bath className="size-3.5" /> {property.bathrooms} bathrooms
              </Badge>
              <Badge variant="secondary" className="gap-1 capitalize">
                <HomeIcon className="size-3.5" /> {property.property_type}
              </Badge>
            </div>
          </div>

          <Separator />

          <section>
            <h2 className="font-semibold mb-2">About this property</h2>
            <p className="text-sm whitespace-pre-line leading-relaxed break-words">{property.description}</p>
          </section>

          {(property.amenities ?? []).length > 0 && (
            <section>
              <h2 className="font-semibold mb-2">Amenities</h2>
              <div className="flex flex-wrap gap-2">
                {(property.amenities ?? []).map((a) => (
                  <Badge key={a} variant="outline" className="capitalize">{a}</Badge>
                ))}
              </div>
            </section>
          )}

          {property.rules && (
            <section>
              <h2 className="font-semibold mb-2">House rules</h2>
              <p className="text-sm whitespace-pre-line break-words">{property.rules}</p>
            </section>
          )}

          {videoUrls.length > 0 && (
            <section>
              <h2 className="font-semibold mb-2 flex items-center gap-2">
                <VideoIcon className="size-4" /> Property videos
              </h2>
              <div className="space-y-3">
                {videoUrls.map((url, i) => (
                  <video
                    key={i}
                    src={url}
                    controls
                    preload="metadata"
                    playsInline
                    className="w-full rounded-lg bg-black aspect-video"
                  />
                ))}
              </div>
            </section>
          )}

          {(property.available_from || property.available_to) && (
            <section>
              <h2 className="font-semibold mb-2 flex items-center gap-2">
                <Calendar className="size-4" /> Availability
              </h2>
              <p className="text-sm text-muted-foreground">
                {property.available_from ?? "—"} → {property.available_to ?? "—"}
              </p>
            </section>
          )}

          <Separator />

          <section>
            <h2 className="font-semibold mb-3">
              Reviews{avgRating !== null && (
                <span className="text-sm text-muted-foreground ml-2">
                  {avgRating.toFixed(1)} · {reviews.length}
                </span>
              )}
            </h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-muted-foreground">No reviews yet.</p>
            ) : (
              <div className="space-y-3">
                {reviews.slice(0, 5).map((r) => (
                  <Card key={r.id} className="p-3 text-sm">
                    <div className="font-medium">{"★".repeat(r.rating ?? 0)}</div>
                    {r.comment && (
                      <div className="text-muted-foreground mt-1 break-words">
                        {r.comment}
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <Card className="p-5 space-y-4 sticky top-20">
            <div className="text-3xl font-bold text-primary">
              {formatPrice(priceTarget, display)}
              {property.rental_type === "rent" && (
                <span className="text-sm text-muted-foreground font-normal"> /month</span>
              )}
            </div>
            {lister && (
              <Link
                href={`/u/${lister.id}`}
                className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent transition"
              >
                <Avatar>
                  <AvatarImage src={lister.avatar_url ?? undefined} />
                  <AvatarFallback>
                    <img src={avatarFallback(lister.name)} alt="" />
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">Listed by</div>
                  <div className="font-medium line-clamp-1">{lister.name ?? "Lister"}</div>
                </div>
              </Link>
            )}
            <Button
              onClick={() => {
                if (!user) {
                  toast.error("Please sign in to message");
                  router.push("/login");
                  return;
                }
                if (lister) router.push(`/messages/${lister.id}`);
              }}
              className="w-full gap-2"
            >
              <MessageCircle className="size-4" /> Message lister
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={toggleFavorite}
                className="gap-2"
              >
                <Heart className={`size-4 ${favorite ? "fill-red-500 text-red-500" : ""}`} />
                {favorite ? "Saved" : "Save"}
              </Button>
              <Button variant="outline" onClick={share} className="gap-2">
                <Share2 className="size-4" /> Share
              </Button>
            </div>
            {/* Booking and payment happen in the app, so this opens it there. */}
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => openAppOrStore(propertyDeepLink(property.id), platform)}
            >
              Book in the app
            </Button>
            {user?.id !== property.lister_id && (
              <button
                type="button"
                onClick={shareInvite}
                className="w-full text-left rounded-lg border border-amber-200 bg-amber-50 p-3 flex gap-3 items-start hover:bg-amber-100 transition"
              >
                <Gift className="size-5 text-amber-700 shrink-0 mt-0.5" />
                <span className="text-sm text-amber-900">
                  <span className="font-semibold block">Invite friends &amp; earn £30</span>
                  Share an invite with this property. If someone signs up through it and
                  books any property through SafeHome within 30 days, you earn £30.
                </span>
              </button>
            )}
          </Card>

          <OpenInApp
            deepLink={propertyDeepLink(property.id)}
            label="this listing"
            className="mt-4"
          />
        </aside>
      </div>
    </SiteShell>
  );
}
