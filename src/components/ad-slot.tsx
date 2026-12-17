import { adImageUrl, type Ad } from "@/lib/ads";

/**
 * The team's advertisement: a 300px rectangle beside the content on wide
 * screens ("side"), a banner under it on phones ("bottom"); CSS shows one of
 * the two. Rendered only when an active ad exists; otherwise AdPromo takes
 * the same place.
 */
export function AdSlot({ ad, label, place }: { ad: Ad; label: string; place: "side" | "bottom" }) {
  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={adImageUrl(ad.image_path)} alt={ad.name} style={{ display: "block", width: "100%", height: "auto", maxHeight: 600, objectFit: "contain", borderRadius: 18, border: "2px solid #F0E2D8", background: "#FFFFFF" }} />
  );
  const Tag = place === "side" ? "aside" : "div";
  return (
    <Tag className={place === "side" ? "ad-side" : "ad-bottom"} data-testid={`ad-${place}`} aria-label={label}>
      <span style={{ display: "block", fontSize: 12, color: "#9A7F8C", marginBottom: 4, letterSpacing: 0.3 }}>{label}</span>
      {ad.link_url ? (
        <a href={`/ad/${ad.id}`} target="_blank" rel="noopener sponsored" aria-label={ad.name} style={{ display: "block" }}>
          {img}
        </a>
      ) : (
        img
      )}
    </Tag>
  );
}

export interface AdPromoCopy {
  title: string;
  text: string;
  cta: string;
  mail: string;
  subject: string;
}

/**
 * The invitation to advertise, shown in the ad slot while no ad is active
 * (the team can switch it off in admin › פרסומות). Gently animated; the
 * button opens a mail to the business address with a ready subject.
 */
export function AdPromo({ place, copy }: { place: "side" | "bottom"; copy: AdPromoCopy }) {
  const Tag = place === "side" ? "aside" : "div";
  const href = `mailto:${copy.mail.trim()}?subject=${encodeURIComponent(copy.subject)}`;
  return (
    <Tag className={place === "side" ? "ad-side" : "ad-bottom"} data-testid={`ad-promo-${place}`} aria-label={copy.title}>
      <div className="ad-promo">
        <span className="hand" style={{ fontSize: 24, lineHeight: 1.1, color: "#A3304A" }}>{copy.title}</span>
        <strong style={{ fontSize: 24, lineHeight: 1.25, color: "#3A1530" }}>{copy.text}</strong>
        <a className="ad-promo-cta" href={href}>
          {copy.cta}
        </a>
      </div>
    </Tag>
  );
}
