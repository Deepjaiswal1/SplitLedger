# SplitLedger — Group Expenses Manager (Next.js + Clerk Auth + NeonDB)

A responsive Next.js (App Router + TypeScript + Tailwind CSS) Group Expenses Manager with:
- **Clerk Authentication (`@clerk/nextjs`)**: Supports Google, Email, or Allowlist restrictions directly from your Clerk Dashboard.
- **NeonDB Serverless Postgres (`@neondatabase/serverless`)**: Auto-creates the `ledgers` table and exposes `/api/ledgers` (`GET`, `POST`, `DELETE`) with a **Save Record** button and **New Record** switcher so old records are never erased.
- **INR (`₹`) Exact Paise Splitting**, per-member spending & share audit, direct pairwise vs. simplified settlements, and **jsPDF** report export.

## Setup

1. Copy `.env.example` to `.env.local` and fill in your credentials:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` & `CLERK_SECRET_KEY` from [Clerk Dashboard](https://dashboard.clerk.com).
   - `DATABASE_URL` (Pooled connection string) from [Neon Console](https://console.neon.tech).

2. Install and run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
