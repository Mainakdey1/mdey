import type { Metadata } from "next";
import StardewPortfolio from "../components/StardewPortfolio";
import { profile } from "../lib/content";
import { SITE_URL } from "../lib/site";

const TITLE = "Mainak Dey — Applied AI Engineer";
const DESCRIPTION =
  "The portfolio of Mainak Dey, an applied AI engineer in Bengaluru building RAG ingestion pipelines, hybrid vector search systems and backend services — drawn as a cosy pixel-art farm valley.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/portfolio" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/portfolio",
    siteName: "Mainak Dey",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

const PERSON_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: profile.name,
  jobTitle: profile.role,
  url: `${SITE_URL}/portfolio`,
  email: `mailto:${profile.links.email}`,
  address: {
    "@type": "PostalAddress",
    addressLocality: "Bengaluru",
    addressCountry: "IN",
  },
  sameAs: [profile.links.github, profile.links.linkedin],
  knowsAbout: profile.skills.flatMap((group) => group.items),
};

export default function PortfolioPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(PERSON_JSON_LD).replace(/</g, "\\u003c"),
        }}
      />
      <StardewPortfolio />
    </>
  );
}
