import type { MetadataRoute } from "next";
import { SITE_URL } from "./lib/site";
import { getAllThoughts } from "./lib/thoughts";

export default function sitemap(): MetadataRoute.Sitemap {
  const thoughts = getAllThoughts().map((thought) => ({
    url: `${SITE_URL}/thoughts/${thought.slug}`,
    lastModified: new Date(`${thought.date}T00:00:00Z`),
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  return [
    {
      url: `${SITE_URL}/portfolio`,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/resume`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/thoughts`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...thoughts,
    {
      url: `${SITE_URL}/working`,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/people`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];
}
