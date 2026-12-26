import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ThoughtsApp from "../../components/ThoughtsApp";
import { getAllThoughts, getThought } from "../../lib/thoughts";

/** Allow the slug to resolve on the server before the page streams. */
export const instant = false;

interface ThoughtPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getAllThoughts().map((thought) => ({ slug: thought.slug }));
}

export async function generateMetadata({
  params,
}: ThoughtPageProps): Promise<Metadata> {
  const { slug } = await params;
  const thought = getThought(slug);
  if (!thought) {
    return { title: "Thought not found — Mainak Dey" };
  }
  return {
    title: `${thought.title} — My thoughts — Mainak Dey`,
    description: thought.excerpt,
  };
}

export default async function ThoughtPage({ params }: ThoughtPageProps) {
  const { slug } = await params;
  const thought = getThought(slug);
  if (!thought) notFound();
  return <ThoughtsApp initialSlug={thought.slug} />;
}
