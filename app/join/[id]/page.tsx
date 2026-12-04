import type { Metadata } from "next";
import Image from "next/image";
import { cache } from "react";
import { MapPin } from "lucide-react";

import { SiteShell } from "@/components/site-shell";
import { JoinActions } from "@/components/join-actions";
import { extractIdFromParam } from "@/lib/slug";
import { formatPrice } from "@/lib/currency";
import { INVITE_BODY, INVITE_HEADLINE } from "@/lib/referrals";
import { fetchPublicRows, firstImage, pageMetadata, previewImage } from "@/lib/seo";

/**
 * The page behind "Invite friends & earn £30".
 *
 * The link is about one property, so the preview and the page lead with its
 * photo, but the point is getting someone to register: the sharer earns £30 if
 * the person they invited books any property within 30 days.
 */

type PropertyRow = {
  id: string;
  title: string | null;
  images: unknown;
  price: number | null;
  currency: string | null;
  location_city: string | null;
  location_country: string | null;
};

const getProperty = cache(async (param: string): Promise<PropertyRow | null> => {
  const id = extractIdFromParam(param);
  if (!id) return null;
  const rows = await fetchPublicRows<PropertyRow>("properties", {
    id: `eq.${id}`,
    select: "id,title,images,price,currency,location_city,location_country",
  });
  return rows[0] ?? null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const property = await getProperty(id);

  return {
    ...pageMetadata({
      title: { absolute: INVITE_HEADLINE },
      shareTitle: INVITE_HEADLINE,
      description: INVITE_BODY,
      path: `/join/${id}`,
      image: property ? firstImage(property.images) : null,
      imageAlt: property?.title ?? "SafeHome",
      // A sign-up page that repeats a listing has nothing for search results.
      index: false,
    }),
  };
}

export default async function JoinPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const property = await getProperty(id);
  const photo = property ? firstImage(property.images) : null;
  const where = [property?.location_city?.trim(), property?.location_country?.trim()]
    .filter(Boolean)
    .join(", ");

  return (
    <SiteShell>
      <div className="container mx-auto max-w-xl px-4 py-8">
        <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
          {photo && (
            <div className="relative aspect-[1200/630] bg-muted">
              <Image
                src={previewImage(photo)}
                alt={property?.title ?? ""}
                fill
                unoptimized
                priority
                className="object-cover"
              />
            </div>
          )}

          <div className="space-y-5 p-6">
            {property && (
              <div>
                <h2 className="text-lg font-semibold text-slate-900">{property.title}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  {where && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-4" /> {where}
                    </span>
                  )}
                  {property.price != null && (
                    <span className="font-medium text-primary">
                      {formatPrice(Number(property.price), property.currency || "GBP")}/month
                    </span>
                  )}
                </div>
              </div>
            )}

            <div>
              <h1 className="text-2xl font-bold leading-snug text-slate-900">{INVITE_HEADLINE}</h1>
              <p className="mt-2 text-slate-600">{INVITE_BODY}</p>
            </div>

            <JoinActions propertyId={property?.id ?? null} />
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
