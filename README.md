# THE BAKE BOX — Artisanal Bakery Storefront & Baker Admin

Full-stack storefront and store-management application for **THE BAKE BOX**, built with React, TypeScript, Vite, Tailwind CSS, Express, Firebase Auth/Firestore, and multimodal menu search powered by Gemini embeddings.

## Features

- **Editorial Bento Storefront**: Studio patisserie photography, featured bake quick-order tile, live opening hours, category filtering, and responsive desktop/mobile navigation.
- **Smart Craving & Photo Search**: Natural-language craving search and inspiration cake photo upload routed through a server-side Express endpoint (`POST /api/search/match`) using `gemini-embedding-2` and cosine similarity ranking.
- **WhatsApp-Only Ordering & Custom Cake Studio**: Live customization sheet (sizes, flavours, eggless toggle, add-ons, real-time total) and Custom Cake Studio inquiry builder that open pre-filled WhatsApp messages with zero customer order storage.
- **Authorized Baker Admin Workspace**: Protected by Firebase Authentication (Google Sign-In and Email/Password) restricted to verified admin access (`thebakebox08@gmail.com`) with three tabs:
  - **Products & Menu**: Create, edit, toggle visibility/availability/featured status, or delete menu items.
  - **Custom Studio**: Live editor for headlines, highlights, occasions, flavours, cake sizes, and minimum notice days.
  - **Store Settings**: Live WhatsApp order number, opening hours, pickup/delivery note, and currency symbol.
- **SEO & Social Cards**: OpenGraph, Twitter/X metadata, dynamic canonical URLs, and Bakery Schema.org JSON-LD.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React
- **Backend**: Express, `@google/genai` (`gemini-embedding-2`)
- **Database & Auth**: Firebase Firestore (named database configured in `firebase-applet-config.json`) & Firebase Authentication
- **Security & Testing**: Firestore Security Rules (`firestore.rules`), `@firebase/eslint-plugin-security-rules`, `node:test` via `tsx`

## Prerequisites

- Node.js 22+
- A Firebase project with Firestore and Authentication enabled
- A Gemini API key for Smart Search (`/api/search/match`)

## Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your environment variables in `.env`:
   - `GEMINI_API_KEY`: Server-side Gemini API key (never exposed to browser clients).
   - `APP_URL`: Public URL where the app is hosted (optional for local development).

## Firebase Configuration & Security Rules

1. Ensure `firebase-applet-config.json` in the project root contains your Firebase web app configuration and `firestoreDatabaseId`.
2. In the **Firebase Console → Authentication → Sign-in method**:
   - Ensure **Google** sign-in is enabled.
   - Optionally enable **Email/Password** if you want to sign into Baker Admin with an email and password.
   - Add your hosting domain under **Authentication → Settings → Authorized domains**.
3. Review `firestore.rules` before going live. By default, `products`, `settings/store`, and `settings/customStudio` are publicly readable, while writes are restricted to the verified authorized admin email (`thebakebox08@gmail.com`).
4. Lint and deploy Firestore rules using Firebase CLI (targeting your configured project/database):
   ```bash
   npx eslint firestore.rules
   firebase deploy --only firestore:rules
   ```

## Local Development

Install dependencies and start the full-stack Express + Vite development server on port `3000`:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Testing & Verification

Run unit tests, TypeScript checks, and Firestore rules linting:

```bash
npx tsx --test src/bakeBoxLogic.test.ts src/lib/similarity.test.ts
npm run lint
npx eslint firestore.rules
```

## Production Build & Start

Build the bundled frontend into `dist/` (including static assets under `src/assets/`) and start the production Express server on port `3000`:

```bash
npm run build
NODE_ENV=production npm start
```
