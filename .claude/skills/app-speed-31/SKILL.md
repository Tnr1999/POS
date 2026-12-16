---
name: app-speed-31
description: "Checklist of 31 ways to make a web app fast (ทำให้แอปเร็ว 31 ข้อ): loading/UX, network and images, API and database, caching, bundle and rendering, infrastructure, measurement. Use when the user says the app is slow / ช้า / โหลดนาน / ทำให้เร็วขึ้น / optimize performance / audit speed, before adding a performance feature, or when reviewing a page, query or API route for speed. Tuned for this repo (Next.js 16 App Router, Prisma 7 + Supabase Postgres in Tokyo, Vercel, Tailwind 4)."
---
# App speed: 31 checks

Slow = people stop using the app. Use this as an **audit**, not a to-do list: measure first, pick the 3-5 items that match what is actually slow, fix those, measure again. Do not apply all 31 blindly; several only matter at scale.

Source: a Thai short-video list "31 ways to make your app fast". Titles and order come from the video; the how-to under each is standard practice written for this repo, not a transcript.

## Before touching code
1. Next.js 16 here differs from older versions. Read the relevant guide in `node_modules/next/dist/docs/` first (caching, `proxy` instead of middleware, async `params`/`cookies()`), per `AGENTS.md`.
2. Find the slow thing. Order: real users (#30) → slow-phone test (#31) → trace one slow request (#18) → then pick from the lists below.
3. Report numbers before and after (ms, KB, number of queries). No number = no claim.

## A. Feels fast (UX)
1. **Skeleton loading** show the page frame at once (`loading.tsx`, `<Suspense fallback>`) instead of a blank screen or spinner. Keep the skeleton the same size as the content so nothing jumps.
2. **Deduplicate API calls** one fetch per key even if three components ask. Server: wrap reads in `cache()` (React) per request. Client: one shared hook/store, abort the old request when a new one starts.
3. **Debounce search** wait ~250-400 ms after the last keystroke before querying; cancel the previous request.
4. **Optimistic update** change the UI first, send the request after, roll back with a message if it fails. Needs an idempotency key so a retry never double-posts (this repo already does that for orders).
5. **Stream AI replies** show tokens as they arrive, not after the whole answer.
6. **Lazy-load images** `loading="lazy"` below the fold; give width/height so layout does not shift.

## B. Send less over the network
7. **WebP / AVIF images** convert PNG/JPG; use `next/image` where possible, resize to the displayed size.
8. **Pagination** never return all rows; `take` + cursor. Applies to bills, stock history, reports.
9. **CDN for files** images, fonts, JS served from the edge, long `Cache-Control` for hashed files.
10. **Brotli / gzip** compress text responses (Vercel does this by default; check any self-hosted path).
11. **Remove unused packages** `npm ls`, check bundle size; swap heavy libs for small ones or native APIs.
12. **Code splitting per route** `next/dynamic` for heavy client components (charts, QR, editors); keep the first screen light.
13. **Third-party scripts last** analytics, chat, ads: `next/script` with `afterInteractive`/`lazyOnload`; never block first paint.
14. **Self-host fonts** (`@fontsource` or `next/font`), only the weights and subsets used, `font-display: swap`. This repo already self-hosts IBM Plex Sans Thai.

## C. API and database
15. **Fix N+1 queries** one query per row is the classic slowdown. In Prisma use `include`/`select` or a single `findMany` with `in`; count queries in a request.
16. **Add DB indexes** on columns used in `where`/`orderBy`/joins (see `@@index` in `prisma/schema.prisma`); check with `EXPLAIN ANALYZE` before adding.
17. **Select only needed columns** use `select`, not whole rows; skip large text/blob fields in lists.
18. **Parallel calls** independent awaits go in `Promise.all` (reports and boothData already do this).
19. **Connection pool** serverless must use the pooler (Supabase transaction pooler, port 6543, in `DATABASE_URL`) and a small pool per instance; direct connections run out fast.
20. **Timeout on outside APIs** always set a timeout (`AbortSignal.timeout(5000)`) and a fallback so one slow partner cannot hang the page.
21. **Move slow work to the background** PDF, email, image resize, exports: queue/cron/`after()` and return at once; show "working…" status.

## D. Caching
22. **Server cache (Redis or similar)** for expensive, shared, rarely-changing reads. Define who invalidates it. For one small shop a plain in-memory or Next cache is often enough; do not add Redis without a measured need.
23. **Browser cache** `Cache-Control` and ETag for static and rarely-changing data; service worker for offline shell (this repo has one).
24. **Static pages at build time** pages that do not depend on the user can be prerendered/ISR instead of rendered per request.

## E. Rendering
25. **Virtualize long lists** render only rows on screen (hundreds of rows → windowed list).
26. **Stop needless re-renders** keep state low, `memo`/`useMemo` only where a profiler shows waste, stable keys, split big components. Polling (`useLive`) should skip updates when the data is unchanged.

## F. Infrastructure
27. **Server near the database** function region must match the DB region (here Tokyo `hnd1` in `vercel.json` and Supabase Tokyo). A wrong region adds 100+ ms to every query.
28. **Load balancer / more instances** only when one instance is the proven bottleneck; Vercel scales functions for you.

## G. Measure
29. **Trace slow requests** timing per step (auth, db.query, external API, render); log duration and slow-query warnings; a waterfall in DevTools Network is enough to start.
30. **Real-user monitoring** measure LCP, INP, CLS from actual visitors (Vercel Speed Insights or web-vitals), not just your fast laptop.
31. **Test on slow phone and network** Chrome DevTools: CPU 4-6x slowdown + "Slow 4G/3G", on a real mid-range phone when possible. Booth Wi-Fi is bad, so this app must work there.

## Output format when auditing
- Top 3-5 findings, each: where (file:line or route), measured cost, fix, expected gain.
- What you checked and found fine, so it is not re-checked.
- Which of the 31 you skipped on purpose and why (e.g. "Redis: single shop, no measured need").
