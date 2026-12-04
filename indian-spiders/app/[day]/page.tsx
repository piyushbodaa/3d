import { notFound } from "next/navigation";
import { BASE_PATH, dayFromSlug, days, daySlug } from "@/shared/days";

export function generateStaticParams() {
  return days.filter((day) => day.live).map((day) => ({ day: daySlug(day) }));
}

type DayPageProps = {
  params: Promise<{ day: string }>;
};

export async function generateMetadata({ params }: DayPageProps) {
  const { day: slug } = await params;
  const day = dayFromSlug(slug);
  if (!day) return {};

  const title = `${String(day.day).padStart(2, "0")} ${day.species} (${day.commonName}) | Arachnida Indica`;
  const description = day.blurb;
  const canonical = `/3d/indian-spiders/${slug}`;
  const poster = `${BASE_PATH || "/3d/indian-spiders"}/posters/${slug}.jpg`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      siteName: "Piyush Bodaa",
      locale: "en_IN",
      url: canonical,
      title,
      description,
      images: day.live ? [{ url: poster, alt: `${day.species} — ${day.commonName}` }] : undefined
    },
    twitter: {
      card: "summary_large_image",
      creator: "@piyushbodaa",
      title,
      description,
      images: day.live ? [poster] : undefined
    }
  };
}

export default async function DayPage({ params }: DayPageProps) {
  const { day: slug } = await params;
  const day = dayFromSlug(slug);
  if (!day || !day.live) notFound();

  return (
    <noscript>
      <h1>
        {day.species} — {day.commonName}
      </h1>
      <p>{day.blurb} This experience needs JavaScript and a GPU.</p>
    </noscript>
  );
}
