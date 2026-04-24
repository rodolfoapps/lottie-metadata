# lottie·metadata

Tag and (optionally) compress Lottie JSON files in the browser.

- **Metadata-first**: inject `meta.a` (author), `meta.d` (description), `meta.g` (generator), `meta.tc` (theme color), `meta.k` (keywords) into any Lottie file.
- **Optional compression**: minify, round floats, strip `nm`/`mn`/`cl`/`ln`, drop hidden layers, collapse redundant keyframes, re-encode embedded PNG/JPEG (with optional PNG→JPEG and resize-to-canvas), and optionally zip into `.lottie`.
- **100% client-side**: files never leave your machine. No server, no uploads.

Built with Next.js 16 (Turbopack) + Tailwind 4 + JSZip, deployable on Vercel.

## Local development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy

Push to GitHub, then import the repo at [vercel.com/new](https://vercel.com/new). No env vars or build config needed — Vercel auto-detects Next.js.
