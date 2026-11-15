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
  return {
    title,
    description,
    openGraph: { title, description, images: day.live ? [`${BASE_PATH}/posters/${slug}.jpg`] : undefined }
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
