// Single source of truth for the portfolio's content.

export interface Project {
  title: string;
  period: string;
  description: string;
  tags: string[];
}

export interface Role {
  company: string;
  role: string;
  location: string;
  period: string;
  bullets: string[];
}

export interface EducationEntry {
  school: string;
  credential: string;
  location: string;
  year: string;
  detail: string;
}

export interface SkillGroup {
  label: string;
  items: string[];
}

export const profile = {
  name: "Mainak Dey",
  role: "Engineer",
  headline: "RAG pipelines, vector search, and the backend around them.",
  bio: "I’m Mainak, prounounced Moinak, an engineer from a city called Kolkata and I’m currently based in Bengaluru. Professionally, I work with RAG, AI agents and backend engineering stuff. My language of preference is Python followed by “pls fix this deepseek”.",
  about:
    "This is obviously my personal website, inspired primarily by Stardew Valley, I LOVE gaming and play all sorts of games. I reached diamond in Valorant, although I’m Radiant from heart. I'm also a huge League nerd, and main Yone/Irelia/Yasuo. This website is still a work in progress and I'll keep adding all the cool stuff I will find here :)",
  contactBlurb:
    "I'm open to backend, AI and platform engineering roles. Email is the quickest way to reach me.",
  location: "Bengaluru, India",
  skills: [
    {
      label: "Languages",
      items: ["Python", "Go", "TypeScript", "Dart"],
    },
    {
      label: "Backend",
      items: ["FastAPI", "Node.js", "Django", "Redis", "Temporal"],
    },
    {
      label: "Retrieval & AI",
      items: [
        "RAG ingestion",
        "Hybrid (sparse + dense) retrieval",
        "Vector search",
        "Qdrant",
      ],
    },
    {
      label: "Cloud & infra",
      items: [
        "AWS",
        "ElastiCache",
        "Docker",
        "Cloudflare",
        "Render",
        "Firebase",
        "Neon",
        "Upstash",
        "New Relic",
      ],
    },
    {
      label: "Data",
      items: ["PostgreSQL", "SQL"],
    },
    {
      label: "Foundations",
      items: [
        "Data structures & algorithms",
        "OOP",
        "Operating systems",
        "Computer networks",
      ],
    },
  ] satisfies SkillGroup[],
  links: {
    github: "https://github.com/Mainakdey1",
    email: "mainakde02@gmail.com",
    linkedin: "https://www.linkedin.com/in/mainak-dey-846b88344/",
  },
  experience: [
    {
      company: "Truedax Studio Private Limited",
      role: "Python Intern",
      location: "Bengaluru, India",
      period: "Nov 2026 – Present",
      bullets: [
        "Build Python-based industrial RAG document-ingestion pipelines, replacing Qdrant with a custom vector search engine that supports sparse and dense retrieval.",
        "Integrate AWS storage services and Temporal for ingestion workflows, alongside Alembic migrations, Cloudflare tunnels and remote access networking.",
        "Ship features across Tdragapp and its admin console.",
      ],
    },
    {
      company: "BetaTest Solutions Pvt. Ltd.",
      role: "Software Engineer Intern",
      location: "Remote",
      period: "Jan 2026 – Oct 2026",
      bullets: [
        "Built TypeScript and Node.js backend features for the YouTuneIn platform, tuning connection pooling and granular caching to improve API response times.",
        "Introduced Redis Pub/Sub between two microservices and versioned caching, reducing API response latency by 90%.",
        "Contributed to the YouTuneIn React Native app and to Warrior's Python/Django data processing and recalculation workflows.",
        "Worked with AWS, New Relic and Firestore, and integrated Nura — an internal AI recommendation engine — to power tier-based music recommendations.",
      ],
    },
    {
      company: "DevFusion",
      role: "Software Engineer Intern",
      location: "Remote",
      period: "Jan 2025 – Mar 2025",
      bullets: [
        "Built a Python Telegram bot for a new marketplace product, using Perplexity AI to create an agent that answers questions from users and prospective customers.",
      ],
    },
  ] satisfies Role[],
  education: [
    {
      school: "St Thomas' College of Engineering and Technology",
      credential: "B.Tech",
      location: "Kolkata, West Bengal",
      year: "2025",
      detail: "CGPA 8.0 / 10",
    },
    {
      school: "B.D.M. International",
      credential: "Higher Secondary (XII) · Secondary (X)",
      location: "Kolkata, West Bengal",
      year: "2021",
      detail: "XII 91% · X 95%",
    },
  ] satisfies EducationEntry[],
  achievements: [
    "CBSE school subject topper in Computer Science (2018) — perfect marks.",
  ],
  projects: [
    {
      title: "HashEnv",
      period: "May 2026 – Present",
      description:
        "Automatic environment-variable injection for every app type, so nobody has to pass .env files around by hand. A FastAPI server and Typer CLI share a Redis-backed cache in front of Neon Postgres, with Firebase Realtime Database auth, Render hosting and Better Stack uptime checks.",
      tags: ["FastAPI", "Typer", "Redis", "Neon", "Firebase", "Render"],
    },
  ] satisfies Project[],
};
