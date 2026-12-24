# Mainak Dey Website

Personal portfolio and project website built with Next.js, React, TypeScript, and Tailwind CSS.

## Prerequisites

- [Node.js](https://nodejs.org/) 20.9 or newer
- npm (included with Node.js)

Check your installed versions:

```bash
node --version
npm --version
```

## Setup

1. Clone the repository:

```bash
git clone https://github.com/Mainakdey1/made.git
cd made
```

2. Install the dependencies:

```bash
npm install
```

3. Optional: enable visitor chibis in the People space (Neon Postgres). Copy `.env.example` to `.env.local` and fill in:

   - `DATABASE_URL`: your Neon connection string.
   - `IP_HASH_SALT`: a random secret (for example from `openssl rand -hex 32`) used to hash IPs for the registration rate limit.

   Then create the table by either running `npm run db:migrate` or pasting `db/schema.sql` into the Neon SQL editor.

   Without `DATABASE_URL`, the People space still shows the host chibi; visitor registration is disabled.

## Development

Start the local development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The page updates automatically when source files are changed.

### People room: 3D prop & character convention

When adding or changing 3D props or chibi parts in the People room, **design
them as separate meshes first** (readable primitives in the builder) and
**merge when the design is settled**:

- Static props: call `mergePropGroup(group)` at the end of the builder in
  `app/lib/room/world.ts`.
- Characters: build each animated group through `ShapeSet` in
  `app/lib/room/character.ts`.
- Keep animated/toggled pieces separate (`userData.keep = true` before
  merging), and leave invisible click hit boxes as their own meshes.
- Reuse the shared vertex-coloured materials in `SHARED_MATERIALS`; don't
  create a new material per mesh or per frame.

This keeps the mirror floor's render pass cheap. Full rules are in
[`AGENTS.md`](./AGENTS.md).

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Next.js development server |
| `npm run build` | Creates an optimized production build |
| `npm run start` | Runs the production build locally |
| `npm run lint` | Runs ESLint |
| `npm run db:migrate` | Applies `db/schema.sql` to `DATABASE_URL` |

## Production Build

Build and start the application:

```bash
npm run build
npm run start
```

The production site will be available at [http://localhost:3000](http://localhost:3000) by default.

## Tech Stack

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS 4
- ESLint

