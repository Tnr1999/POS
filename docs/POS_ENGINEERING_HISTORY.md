# POS Engineering History

This document records what has actually been implemented, audited, verified,
committed, and pushed in this repository, reconstructed from Git history and
the current source — not from conversation memory. Where history cannot be
verified from Git/code/tests, this document says so explicitly rather than
guessing.

## 1. Project baseline

- **Repository**: Next.js (App Router) + Prisma/PostgreSQL restaurant POS
  (Thai-language UI) — QR-code table ordering for customers, a staff POS
  board, admin screens (menu/stock/tables/reports).
- **Branch**: `claude/pos-webapp-free-ncrttp`
- **Current pushed HEAD**: `4981ba574747735cd36322767973e13fbf0e6ac9` —
  `fix: improve staff action touch targets and pending states`. Verified via
  `git rev-parse HEAD` and `git rev-parse origin/claude/pos-webapp-free-ncrttp`
  both resolving to this same hash.
- **Remote synchronization**: local `HEAD` matches `origin` exactly
  (`git status -sb` reports no ahead/behind divergence).
- **Working tree state at the time of this reconciliation**: clean at the
  moment this update began (only this document's own edit is in progress).
- **Date**: 2026-09-05 (system clock; the underlying commits span
  2026-09-04 09:26 UTC through 2026-09-05 07:25 UTC — see §3 for exact
  per-commit timestamps from `git log`).
- **Overall project status**: The core order/payment/table-session data
  layer is stable with extensive automated regression coverage (177 passing
  tests across 17 test files at current HEAD). All four audit findings from
  Audit Round 2 (§5) that were approved for implementation are now committed
  and pushed (P1-1, P1-2, P2-1); one (P3-1) remains an open, optional
  maintainability note. A follow-up UX/QA audit's two approved findings
  (F1, F4) are also committed and pushed.

## 2. Executive summary

The project began (`533e88c` onward, outside the scope of the detailed audit
work below) as a QR-ordering POS app and went through several rounds of
visual redesign and feature build-out (payment/checkout, reports, table
sessions with per-round QR tokens, stock tracking). This document's detailed
coverage starts from the commit checkpoint `97ba9ac` (`test: verify table
session lifecycle end to end`), which this session used as the confirmed
"known-good" baseline before starting a sequence of narrowly-scoped audit →
fix cycles:

1. A UX audit-and-fix pass on the customer ordering page (`c410657`).
2. A UX audit-and-fix pass on the staff POS/admin screens (`11258ce`).
3. A strict read-only concurrency/race-condition audit of the staff POS
   workflow, followed by three rounds of iterative, user-directed hardening
   of exactly two of its findings in `PosBoard.tsx`/`NewOrderClient.tsx`
   (`7b4f9a1`).
4. A second, broader production audit (Table Session/QR lifecycle,
   concurrency, data integrity) that surfaced four findings — P1-1, P1-2,
   P2-1, and the optional P3-1 — implemented and pushed one at a time, each
   under its own audit → approval → implement → verify → commit cycle:
   - P1-1 (`advanceOrderItemStatus` lost-update race) → `26c35e7`
   - P1-2 (`addItemToOrder` silent no-op) → `3d4b366`
   - P2-1 (customer polling out-of-order response race) → `8528a44`
   - P3-1 (duplicated session-resolution logic) → still open, no commit
5. This engineering history document itself was added in `e27c790`.
6. A follow-up UX/QA audit (bottom navigation intermittent disappearance,
   plus staff touch-target/pending-state findings F1–F4) led to two
   approved, surgical fixes landing in `4981ba5`; the bottom-navigation
   root-cause hypothesis itself was not implemented (medium-high-confidence
   diagnosis only, not a confirmed reproduction — see the audit's own
   verdict, not re-litigated here since no further commit addressed it).

Every fix in this history follows the same pattern: audit first (often as
an explicitly read-only pass), get scope approval, implement the smallest
change consistent with the codebase's existing conventions (row-level
locks, atomic conditional updates, idempotency keys, result objects over
silent no-ops), add or update a regression test where the project's test
infrastructure supports it, then run the full verification suite before
committing.

## 3. Chronological change history

| Commit | Date (UTC) | Change | Files | Verification | Remote |
|---|---|---|---|---|---|
| `97ba9ac` | (baseline; not independently dated in this audit — see note) | `test: verify table session lifecycle end to end` — used as the confirmed clean starting checkpoint for this session's work | `tests/tableSessionLifecycleEndToEnd.test.ts` (+197 lines, new file) | Evidence not available in repository for the verification run performed at the time of this commit | Pushed |
| `c410657` | 2026-09-04 09:26:52 +0000 | `fix: polish customer order ux` — cart-flash fix, 44px touch targets, `prefers-reduced-motion`, category icons | `src/app/globals.css`, `src/app/order/[token]/CartFlowSheet.tsx`, `src/app/order/[token]/FoodCard.tsx`, `src/app/order/[token]/OrderClient.tsx`, `src/app/order/[token]/illustrations.tsx` | Reported in-session as passing lint/build/typecheck at commit time | Pushed |
| `11258ce` | 2026-09-04 09:41:50 +0000 | `fix: polish staff pos ux` — open-order amount + link on `/admin/tables`, "พร้อมเก็บเงิน" ready-for-payment badge on `/pos` | `src/app/(staff)/admin/tables/TableSessionPanel.tsx`, `src/app/(staff)/pos/PosBoard.tsx`, `src/lib/tables.ts` | Reported in-session as passing lint/build/typecheck at commit time | Pushed |
| `7b4f9a1` | 2026-09-04 11:19:56 +0000 | `fix: harden staff pos workflow ux` — per-item advance lock, poll-confirmed release, polling sequence guard, walk-in order error handling | `src/app/(staff)/pos/PosBoard.tsx`, `src/app/(staff)/pos/new/NewOrderClient.tsx` | tsc/lint/170 tests passing, reported in-session at commit time | Pushed |
| `26c35e7` | 2026-09-04 11:45:44 +0000 | `fix: harden order item status concurrency` — atomic conditional update for `advanceOrderItemStatus`, closing a confirmed lost-update race (**P1-1**) | `src/app/(staff)/pos/actions.ts`, `tests/advanceOrderItemStatus.test.ts` (new) | 173/173 tests, tsc clean, lint clean, build clean, `git diff --check` clean | Pushed |
| `3d4b366` | 2026-09-04 12:40:09 +0000 | `fix: report closed order when adding items` — `addItemToOrder` result contract (`{ added: boolean }`) so a rejected add (order no longer OPEN) is distinguishable from success (**P1-2**) | `src/app/(staff)/pos/actions.ts`, `src/app/(staff)/pos/PosBoard.tsx`, `tests/payOrder.test.ts` (modified), `tests/addItemToOrder.test.ts` (new, 73 lines) | 177/177 tests (17 files), tsc clean, lint clean, build clean, `git diff --check` clean | Pushed |
| `e27c790` | 2026-09-04 13:04:05 +0000 | `docs: add POS engineering history` — created this document | `docs/POS_ENGINEERING_HISTORY.md` (new, 697 lines) | Documentation-only commit; no code/test/schema change | Pushed |
| `8528a44` | 2026-09-04 20:57:34 +0000 | `fix: guard customer order polling race` — shared `pollSeqRef` sequence guard in `OrderClient.tsx`, ported from the pattern already proven in `PosBoard.tsx` (**P2-1**) | `src/app/order/[token]/OrderClient.tsx` (+18 lines) | 177/177 tests (unaffected — no test infrastructure exists for this client component, see §11), tsc clean, lint clean, build clean, `git diff --check` clean | Pushed |
| `4981ba5` | 2026-09-05 07:25:55 +0000 | `fix: improve staff action touch targets and pending states` — 44px touch targets for the staff POS cancel button and menu category delete button; `MenuItemCard` edit/delete disabled while `isPending`; `ConfirmButton` gained an optional `disabled` prop (**F1, F4** from the follow-up UX/QA audit) | `src/app/(staff)/pos/PosBoard.tsx`, `src/app/(staff)/admin/menu/MenuAdminClient.tsx`, `src/components/ConfirmButton.tsx` | 177/177 tests (unaffected), tsc clean, lint clean, build clean, `git diff --check` clean | Pushed |

Note on `97ba9ac`'s date: `git log` for this commit was not queried for an
exact timestamp beyond confirming it precedes `c410657`; treat its date as
`Evidence not available in repository` for this document rather than
inferring one.

This table is now current with `git log --oneline` for the full range
`97ba9ac..4981ba5` as of this reconciliation — every commit in that range is
represented by exactly one row, in chronological order, with no gaps.

## 4. Detailed implementation history

### `c410657` — fix: polish customer order ux

**Problem**: An audit of the customer-facing `/order/[token]` flow found:
cart totals could flash `0 รายการ / ฿0` for a frame during submission; some
tap targets were smaller than the project's own 44px standard; no
`prefers-reduced-motion` support existed anywhere in the app; category icons
were emoji rather than themed SVG icons.

**What changed** (verified directly in the commit diff):
- **Cart flash fix**: `CartFlowSheet.tsx` now takes a `snapshot` of
  `{ count, subtotal }` the instant the user confirms submission
  (`setSnapshot({ count: liveCount, subtotal: liveSubtotal })`), and the
  confirm/sending/success screens read `snapshot?.count ?? liveCount` /
  `snapshot?.subtotal ?? liveSubtotal` instead of live `entries` — because
  the parent clears the cart (`setCartEntries([])`) the moment `placeOrder`
  succeeds, which happens before this sheet's own step transitions to
  `"success"`.
- **44px touch targets**: quantity +/− buttons in `CartFlowSheet.tsx` and
  `FoodCard.tsx` changed from `w-9 h-9`/`w-8 h-8` to `w-11 h-11` (44px at the
  default Tailwind scale).
- **`prefers-reduced-motion`**: added to `src/app/globals.css` — a global
  media query collapsing all `animation-duration`, `animation-iteration-count`,
  `transition-duration` to near-zero and forcing `scroll-behavior: auto`
  when the user has this preference set.
- **Category icons**: `OrderClient.tsx`'s `categoryEmoji()` (returned raw
  emoji strings) was replaced with a `CategoryIcon` component rendering
  themed SVG icons (`RiceCategoryIcon`, `NoodleCategoryIcon`,
  `DrinkCategoryIcon`, `DessertCategoryIcon`, `SnackCategoryIcon`) newly
  added to `illustrations.tsx`.

**Still present at HEAD**: no subsequent commit touches `CartFlowSheet.tsx`,
`FoodCard.tsx`, or the reduced-motion CSS block in a way that reverts this
(`8528a44` touches `OrderClient.tsx` but only its polling logic, not the
category-icon code path).

**Tests**: No dedicated automated test was added for this commit (these are
visual/UX changes); verification at the time was lint/build/typecheck plus
manual/browser checks.

### `11258ce` — fix: polish staff pos ux

**Problem**: An audit of staff POS screens found two workflow-friction
issues: (1) `/admin/tables`'s "มีออเดอร์ค้าง" (open-order) card state showed
no amount and no way to navigate to the order; (2) `/pos` order cards did
not distinguish "still cooking" from "fully served, ready to collect
payment."

**What changed** (verified directly in the commit diff):
- **`openOrderTotal`**: `src/lib/tables.ts`'s `ActiveSessionInfo` type
  gained an `openOrderTotal: number` field (satang). `getTablesWithSessions()`'s
  query was extended to select each OPEN order's items
  (`{ price, qty, status }`) and compute
  `openOrder.items.filter(i => i.status !== "CANCELLED").reduce((sum, i) => sum + i.price * i.qty, 0)`,
  `0` when there is no open order.
- **`/admin/tables` open-order amount + direct navigation**:
  `TableSessionPanel.tsx`'s `HAS_OPEN_ORDER` branch now renders
  `{formatBaht(activeSession.openOrderTotal)} บาท` and a
  `<Button href="/pos" variant="ghost" size="sm" fullWidth>ไปที่หน้าออเดอร์ →</Button>`
  linking directly to the POS board.
- **"พร้อมเก็บเงิน" (ready-for-payment) badge**: `PosBoard.tsx` gained a pure
  helper `isReadyForPayment(items) => items.length > 0 && items.every(i =>
  i.status === "SERVED")`, and each order card now shows
  `<Badge tone="success">พร้อมเก็บเงิน</Badge>` when true (and not already
  flagged "ใหม่"/new).

**Still present at HEAD**: `isReadyForPayment` and the `openOrderTotal`
field/computation are both present, unmodified in substance, in the current
`PosBoard.tsx` and `src/lib/tables.ts`.

**Tests**: No dedicated automated test was added in this commit.

### `7b4f9a1` — fix: harden staff pos workflow ux

**Problem this addressed**: A strict, read-only concurrency audit of the
staff POS board identified — among other findings — that `PosBoard.tsx`'s
per-item "advance kitchen status" button used a single shared `isPending`
flag from `useTransition()` for every item on the board. This meant: (a)
tapping one item's advance button disabled every other item's button too (a
UX issue, not itself fixed here), and more seriously, (b) a user could
double-tap the *same* item's advance button before the next 4-second poll
reflected its new status, and since `advanceOrderItemStatus` computes "next
status" from whatever the row's *current* server-side status is, a rapid
double-tap could silently skip a kitchen stage (e.g. `PENDING` straight to
`SERVED`).

**What changed**, arrived at over three iterative rounds within this
session:

- **Per-item pending lock**: `pendingItemIds: Set<string>` (React state,
  drives the `disabled` attribute) plus `inFlightItemIdsRef:
  Map<string, string>` (a `useRef`, the actual synchronous re-entry guard —
  necessary because two calls to `handleAdvance` for the same item can occur
  before React commits a `pendingItemIds` state update, so a check against
  state alone would read the same stale value twice).
- **Poll-confirmed lock release**: the lock for an item is *not* released
  when the `advanceOrderItemStatus` server call resolves — the local
  `orders` state is fed only by the 4-second poll (`router.refresh()`
  updates the server tree but not this already-mounted client component's
  own `orders` state). Instead, the lock is released only once a
  subsequent poll response shows the item's status has actually changed
  from the status captured at submit time (or the item/order is gone),
  implemented inside the existing polling `useEffect`'s `setInterval`
  callback (a new pure helper, `findItemStatus(orderList, orderItemId)`,
  looks this up).
- **Polling sequence guard**: `pollSeqRef` (a `useRef<number>` counter)
  is incremented immediately before each poll's `fetch` is dispatched;
  the response is discarded (no `setOrders`, no lock confirmation) unless
  `seq === pollSeqRef.current` still holds after both `await fetch(...)`
  and `await res.json()` — preventing a slower, earlier-dispatched poll's
  response from overwriting a faster, later one's. (This exact pattern was
  later ported to the customer-facing `OrderClient.tsx` in `8528a44`.)
- **Walk-in order error handling**: `NewOrderClient.tsx`'s `handleCreate`
  previously had no `try/catch` around its `createWalkInOrder` call — any
  rejection (auth expiry, DB/network failure) would surface as an
  unhandled promise rejection with no user feedback. Wrapped in
  `try { ... } catch (err) { toast(...) }`, matching the toast-error
  convention already used elsewhere in the codebase.

**Still present at HEAD**: `pendingItemIds`, `inFlightItemIdsRef`,
`pollSeqRef`, and `findItemStatus` are all present in the current
`PosBoard.tsx` and match this description.

**Tests**: No dedicated automated test exists for these client-side
React/polling behaviors (this project's test suite is entirely
Node-environment Prisma integration tests — no `jsdom`/`happy-dom`, no
`@testing-library/react` — so there is no infrastructure to render or drive
`PosBoard.tsx`'s effects in a test). Verification was `npx tsc --noEmit`,
`npm run lint`, and `npm test` (170/170 at the time), plus manual/browser
checks.

### `26c35e7` — fix: harden order item status concurrency (P1-1)

**Problem**: A follow-up production audit inspected `advanceOrderItemStatus`
in `src/app/(staff)/pos/actions.ts` and found it used a classic
check-then-act pattern with **no concurrency guard**, unlike every sibling
mutation in the same file (`addItemToOrder`, `payOrder`, `cancelOrder` all
use either `SELECT ... FOR UPDATE` row locks or an atomic conditional
`updateMany`). The original code:

```ts
const item = await prisma.orderItem.findUnique({ where: { id: orderItemId } });
const next = ITEM_STATUS_ORDER[ITEM_STATUS_ORDER.indexOf(item.status) + 1];
await prisma.orderItem.update({ where: { id: orderItemId }, data: { status: next } });
```

Two concurrent calls (e.g. two staff devices tapping the same item) could
both read the same stale status, both compute the same `next`, and both
write it — losing one of the two intended transitions. This was
**empirically confirmed** before the fix, via a temporary, non-committed
test script: `Promise.all([advanceOrderItemStatus(id), advanceOrderItemStatus(id)])`
starting from `PENDING` deterministically landed at `PREPARING`, never
`SERVED`, across repeated runs.

**What changed**: replaced the plain `update` with an atomic conditional
`updateMany`, mirroring the exact pattern `cancelOrder`/`payOrder` already
use:

```ts
const result = await prisma.orderItem.updateMany({
  where: { id: orderItemId, status: item.status },
  data: { status: next },
});
if (result.count === 0) return;
```

Whichever concurrent call's `updateMany` commits first wins; the other's
`WHERE` clause no longer matches (the status has already moved) and it
safely no-ops rather than overwriting. No lock, no new state, no schema
change, no change to the state machine's transitions themselves.

**Regression tests** (`tests/advanceOrderItemStatus.test.ts`, new file, 3
tests):
1. Sequential `PENDING → PREPARING → SERVED`, then no-op past `SERVED`
   (baseline correctness).
2. Two real concurrent calls from `PENDING` land at `PREPARING` (a
   real-world smoke test via `Promise.all`).
3. **The discriminating test**: two real, sequential advances bring an item
   to `SERVED`; `prisma.orderItem.findUnique` is then mocked (via
   `vi.spyOn`, `mockImplementationOnce`) to return a stale `PENDING`
   snapshot for exactly one subsequent call to `advanceOrderItemStatus`,
   simulating a slow caller whose read predates the two real advances. The
   test asserts the item stays at `SERVED`.

**How the test distinguishes fixed vs. pre-fix behavior**: verified by
temporarily reverting `actions.ts` to the pre-fix `update` call via `git
stash`, re-running the test, then restoring the fix — test 3 **fails**
against the pre-fix code (`expected 'PREPARING' to be 'SERVED'`, i.e. the
stale write blindly regressed an already-served item backwards) and
**passes** against the fix. Tests 1 and 2 pass against both versions (a
same-value re-application of the same transition is indistinguishable by
final status alone, which is why test 3 exists).

**Verification recorded at commit time**: 173/173 tests (16 files), tsc
clean, lint clean, build clean, `git diff --check` clean.

**Still present at HEAD**: confirmed — `prisma.orderItem.updateMany` with
the `status: item.status` guard is present in the current
`src/app/(staff)/pos/actions.ts`; no subsequent commit touches
`advanceOrderItemStatus`.

### `3d4b366` — fix: report closed order when adding items (P1-2)

**Problem**: `addItemToOrder` returned `Promise<void>`, silently no-opping
(no throw, no signal) whenever the order was no longer OPEN by the time it
ran (e.g. paid or cancelled from another device between the picker opening
and the tap). `PosBoard.tsx`'s `AddItemPicker` treated any resolved promise
as success (`setQty(1); onAdded();`), so staff could believe an item was
added to the kitchen queue when it silently was not.

**What changed** (verified directly in the commit diff):
- **`src/app/(staff)/pos/actions.ts`**: `addItemToOrder`'s return type
  changed from `Promise<void>` to `Promise<{ added: boolean }>`. The `qty
  <= 0` early return now returns `{ added: false }`; the transaction body
  returns `true`/`false` instead of implicit `undefined`; the function
  returns `{ added }` at the end. The row lock, the `status !== "OPEN"`
  check, `consumeStock`, and `orderItem.create` are unchanged — only the
  return plumbing changed.
- **`src/app/(staff)/pos/PosBoard.tsx`**: `AddItemPicker`'s two type
  signatures updated to `Promise<{ added: boolean }>`; its `onClick`
  handler now checks `result.added` and shows
  `toast("ออเดอร์นี้ไม่สามารถเพิ่มรายการได้แล้ว อาจถูกชำระเงินหรือยกเลิกไปแล้วจากอุปกรณ์อื่น", "error")`
  when `false`, returning early instead of calling `setQty(1)`/`onAdded()`.
- **`tests/payOrder.test.ts`**: one existing assertion that encoded the old
  `undefined` contract (`resolves.toBeUndefined()`) was updated to
  `resolves.toEqual({ added: false })` — the only line changed in this
  file; its other assertions (item count, order status) are untouched.
- **`tests/addItemToOrder.test.ts`** (new, 73 lines, 4 tests): OPEN order →
  `{ added: true }` + item persisted; CANCELLED order → `{ added: false }`
  + no insert; invalid `qty` → `{ added: false }`; concurrent
  `addItemToOrder` + `cancelOrder` → the result always correctly reflects
  which branch happened, with no duplicate insertion either way.

**Verification recorded at commit time**: 177/177 tests (17 files), tsc
clean, lint clean, build clean, `git diff --check` clean.

**Still present at HEAD**: confirmed — `Promise<{ added: boolean }>` is the
current return type of `addItemToOrder` in `src/app/(staff)/pos/actions.ts`
(verified by direct grep of current source during this reconciliation); no
subsequent commit reverts this contract.

### `e27c790` — docs: add POS engineering history

Added this document (`docs/POS_ENGINEERING_HISTORY.md`, 697 lines at the
time) recording the project's state through `26c35e7` plus the then-
uncommitted P1-2 work. Documentation-only commit — no source, test, or
schema file was touched. This reconciliation (the update you are reading)
supersedes that version's now-stale claims (see the rest of this document);
Git history for `e27c790` itself is unaffected by this reconciliation.

### `8528a44` — fix: guard customer order polling race (P2-1)

**Problem**: `src/app/order/[token]/OrderClient.tsx` had two independent,
uncoordinated call sites hitting `GET /api/public/tables/[token]` and both
writing directly to `order`/`stockLevels` state: the 5-second interval poll
(`refresh()`) and `refreshOrderNow()` (fired once, right after a successful
`placeOrder`). Neither had a sequence counter, `AbortController`, or any
other ordering guard — an earlier-dispatched request's response could
arrive after a later one's and overwrite fresher state with stale data
(e.g. a slow poll tick landing right after a submission reverting the
just-placed order back to "no order" on screen). This is the same class of
race `7b4f9a1` had already fixed in `PosBoard.tsx` via `pollSeqRef`, never
previously ported to the customer-facing page.

**What changed** (verified directly in the commit diff): added one shared
`pollSeqRef = useRef(0)` at the component level. Both `refresh()` (inside
the polling `useEffect`) and `refreshOrderNow()` now increment it
synchronously (`const seq = ++pollSeqRef.current`) immediately before their
`fetch` call, check `seq !== pollSeqRef.current` right after `await
fetch(...)` and again right after `await res.json()` (returning early if
superseded either time), and only then call `setOrder(data.order)` /
`setStockLevels(data.stock)` together. The two call sites share the *same*
ref — required because they race against *each other*, not just against
themselves. No change to the 5-second interval, the `[token]` dependency
array, the endpoint, `placeOrder`, or `CartFlowSheet.tsx`'s cart-clear/
refresh ordering from `c410657`.

**Tests**: No automated regression test was added — this project's test
suite runs in Vitest's `node` environment with no `jsdom`/`happy-dom`/
`@testing-library/react`, and the one existing test touching this endpoint
(`tests/tableSessionOrderFlow.test.ts`) calls the route handler directly as
a function, never rendering `OrderClient.tsx`. Verification was `npx tsc
--noEmit`, `npm run lint`, `npm test` (177/177, unchanged count since no
test could be added), and `npm run build`.

**Still present at HEAD**: confirmed — `pollSeqRef` and both guard checks
are present in the current `src/app/order/[token]/OrderClient.tsx`
(verified by direct grep of current source during this reconciliation).

### `4981ba5` — fix: improve staff action touch targets and pending states (F1, F4)

**Scope note**: this is a UX/QA hardening commit, not a concurrency fix —
it does not touch `advanceOrderItemStatus`, `addItemToOrder`'s business
logic, `payOrder`, `TableSession` lifecycle, `BottomNavigation.tsx`, any
viewport/layout file, or any Prisma/API/database code. Confirmed by the
commit's own file list (`git show --stat`): exactly the three files below.

**Problem**: a follow-up UX/QA audit of the staff mobile UI (triggered by a
separate report of the bottom navigation intermittently disappearing on
iPhone Safari — that root cause was diagnosed with medium-high confidence
but never implemented, since it could not be empirically reproduced in this
sandbox; see the audit's own verdict, not restated as a finding here) found
two concrete, code-verified touch-target gaps below this project's own
established 44px standard (already applied to the customer page in
`c410657`), plus one pending-state inconsistency:
- The "ยกเลิก" (cancel order) button in `PosBoard.tsx` had horizontal
  padding only (`px-2`) and no minimum height — its clickable area was
  governed by text line-height alone, well under 44px.
- The menu category delete button in `MenuAdminClient.tsx` had no padding
  at all — its clickable area was effectively just the 14px `TrashIcon`
  it wrapped.
- `MenuItemCard`'s edit button and delete confirmation were not disabled
  while a mutation on that same card was in flight (`isPending`), unlike
  the toggle-active button on the same card, which already was.

**What changed** (verified directly in the commit diff):
- **`src/app/(staff)/pos/PosBoard.tsx`**: the cancel button's `className`
  changed from `"text-sm text-(--text-danger) disabled:opacity-50 px-2"`
  to `"text-sm text-(--text-danger) disabled:opacity-50 px-3 min-h-11
  inline-flex items-center justify-center"` — `min-h-11` establishes a
  44px-tall clickable box. No change to cancel logic, confirmation flow,
  or the surrounding row layout.
- **`src/app/(staff)/admin/menu/MenuAdminClient.tsx`**:
  - The category delete button's `className` gained `min-w-11 min-h-11
    inline-flex items-center justify-center` — a 44×44px clickable box
    around the same, visually unchanged 14px icon.
  - `MenuItemCard`'s edit `<button>` gained `disabled={isPending}` plus
    `disabled:opacity-50`, matching the existing toggle button's pattern.
  - `MenuItemCard`'s delete `ConfirmButton` gained `disabled={isPending}`.
- **`src/components/ConfirmButton.tsx`**: added an optional `disabled?:
  boolean` prop (default `false`), passed through to the trigger
  `<button>`'s `disabled` attribute, with `disabled:opacity-50` appended
  to its className for the visual state. No other prop, no change to the
  confirm-dialog flow, no change to the two other existing callers'
  behavior (`admin/tables/page.tsx`'s delete-table/regenerate-token
  buttons, and `PosBoard.tsx`'s own cancel button above) — neither passes
  `disabled`, so it defaults to `false`, identical to the pre-commit
  behavior for them.

**Still present at HEAD**: this is the commit at the head of the pushed
history as of this reconciliation; current source matches the diff
described above by construction.

**Tests**: no new automated test was added for this commit. All three
changes are client-side JSX/className/attribute changes with no new
business-logic branch to assert against; the existing 177-test suite
(unchanged in count) was re-run and passed, confirming no regression to
any tested behavior. Verification: `npx tsc --noEmit` PASS, `npm run lint`
PASS, `npm test` PASS (177/177, 17 files), `npm run build` PASS, `git diff
--check` PASS.

**What was audited but not implemented**: the bottom-navigation
intermittent-disappearance root cause (a hypothesis involving `100vh`/
`height: 100%` chains combined with `position: fixed` and native document
scrolling on iOS Safari — well-evidenced from source but not empirically
reproducible in this sandbox) remains undiagnosed-by-implementation; no
commit in this range touches `BottomNavigation.tsx`, `src/app/layout.tsx`,
or `src/app/(staff)/layout.tsx`. F2 (cancel button adjacent to the payment
CTA) and F3 (`MenuItemCard` grid density) from the same audit were also
explicitly out of scope for this commit and remain unimplemented.

## 5. Audit history

Audits are recorded separately from implementation. An audit finding is
only "fixed" once there is a corresponding entry in §3/§4 with a commit
hash.

### Audit Round 1

**Scope**: A strict, read-only stress-test audit of the staff POS UX and
integration boundaries, conducted with an explicit no-file-modification
rule, at checkpoint `11258ce`.

**Findings** (4 total, as reported in-session):
1. `createWalkInOrder` (`src/app/(staff)/pos/actions.ts`) has no
   `idempotencyKey`, unlike `placeOrder`'s `OrderItem.idempotencyKey`
   pattern — **not implemented** (explicitly out of scope; crosses the
   order-creation/business-logic boundary per this session's own rules).
2. `NewOrderClient.tsx` had no error handling around `createWalkInOrder` —
   **fixed in `7b4f9a1`**.
3. `/api/staff/orders/active`'s polling `fetch` uses default
   `redirect: "follow"`, so a middleware redirect to `/login` on session
   expiry silently returns 200 HTML that fails `res.json()` parsing,
   swallowed by an empty `catch {}` — **not implemented** (reported only).
4. `PosBoard.tsx`'s shared `isPending` flag allowed repeated status-advance
   submissions per item — **fixed in `7b4f9a1`**, and further hardened in
   `26c35e7` at the server layer.

**Status**: 2 of 4 findings fixed and pushed (`7b4f9a1`); findings 1 and 3
remain unaddressed and are not tracked under the P-number scheme used
below — no commit in the full range through `4981ba5` touches
`createWalkInOrder`'s idempotency or the polling `redirect` handling. They
were reported but no further work was requested on them.

### Audit Round 2

**Scope**: A broader production audit covering Table Session/QR lifecycle,
multi-device customer ordering, staff POS workflow, concurrency/race
conditions, and data integrity, conducted at checkpoint `11258ce` initially
and re-verified/extended at `7b4f9a1`.

**Method**: direct code tracing of every order-creation, status-change, and
payment/close-session code path, cross-checked against the existing test
suite, plus one empirical reproduction (a temporary, non-committed Vitest
file exercising the `advanceOrderItemStatus` race directly against the real
Postgres instance, deleted immediately after).

**Findings — final status, reconciled against Git for this update**:

| ID | Finding | Severity rationale | Status |
|---|---|---|---|
| P1-1 | `advanceOrderItemStatus` check-then-act race — no lock, unlike every sibling mutation | "race condition" in core order-item state machine — matches the audit's P1 definition | **Fixed and pushed — `26c35e7`** |
| P1-2 | `addItemToOrder` silently no-ops (`Promise<void>`, no signal) when the order is no longer OPEN; `AddItemPicker` treated this as success | staff believes an item was added when it was not — matches the audit's "order loss" P1 definition | **Fixed and pushed — `3d4b366`** |
| P2-1 | Customer-facing `OrderClient.tsx` polling has no sequence guard (the same class of bug fixed in `PosBoard.tsx` by `7b4f9a1`) | display-only staleness, self-corrects within one 5s poll tick, no lock/mutation depends on it | **Fixed and pushed — `8528a44`** |
| P3-1 | Session-token resolution exists in two places (`placeOrder`'s own inline lookup vs. `resolveActiveSessionByToken`) that must be kept in sync by convention, not shared code | maintainability observation only; both are currently correct | **Pending — optional, not implemented.** No commit in `26c35e7..4981ba5` touches `src/app/order/[token]/actions.ts` or `src/lib/tableSessionAccess.ts`, confirmed via each commit's file list in §3. |

All four findings from this audit round are therefore resolved as of this
reconciliation except P3-1, which remains genuinely open (verified by the
absence of any touching commit, not assumed).

### Follow-up UX/QA audit (bottom navigation + staff touch targets)

**Scope**: A read-only audit triggered by a report of the staff mobile
bottom navigation intermittently disappearing on iPhone Safari, conducted
at checkpoint `8528a44`. Traced `BottomNavigation.tsx`'s layout hierarchy,
positioning strategy, and every ancestor for containing-block-hijacking
CSS properties (`transform`/`filter`/`perspective`/`contain`), plus a
secondary UX pass over the Staff POS (`/pos`) and Menu Admin
(`/admin/menu`) screens.

**Findings**:
- **Bottom navigation root cause**: a medium-high-confidence, source-
  verified hypothesis (the `h-full`/`min-h-full`/`min-h-screen` chain using
  static `100vh`/`100%` units, combined with `position: fixed; bottom: 0`
  and native document-level scrolling — a well-documented iOS Safari
  WebKit behavior class) — **not empirically confirmed** (this sandbox
  cannot reproduce real iOS Safari toolbar-resize behavior) and **not
  implemented**. No commit in `8528a44..4981ba5` touches
  `BottomNavigation.tsx` or either layout file, confirmed via file lists in
  §3.
- **F1** — two touch targets below the project's 44px standard (POS cancel
  button; menu category delete button) — **fixed and pushed in `4981ba5`**.
- **F2** — destructive cancel button adjacent to the primary payment CTA in
  the same row (`PosBoard.tsx`) — real but mitigated by the existing
  confirm-dialog requirement; **explicitly out of scope for `4981ba5`,
  not implemented**.
- **F3** — `MenuItemCard`'s 3-action row cramped at 2-column mobile grid
  width — **explicitly out of scope for `4981ba5`, not implemented**.
- **F4** — `MenuItemCard` edit/delete actions not disabled during
  `isPending`, inconsistent with the toggle button on the same card —
  **fixed and pushed in `4981ba5`**.

## 6. Current concurrency protections

Traced directly from `src/app/(staff)/pos/actions.ts`,
`src/app/(staff)/admin/tables/actions.ts`, `src/app/order/[token]/actions.ts`,
and `src/lib/stock.ts`.

| Mechanism | Where | Protects against |
|---|---|---|
| Table row lock (`SELECT id FROM "Table" WHERE id = $1 FOR UPDATE`, first statement in transaction) | `placeOrder` (`order/[token]/actions.ts`), `openTableSession`, `closeTableSession` (`admin/tables/actions.ts`) | Two operations affecting the same table's session/order state (e.g. a customer placing an order at the exact moment staff closes or reopens the session) fully serialize instead of racing |
| Order row lock (`SELECT id FROM "Order" WHERE id = $1 FOR UPDATE`, first statement in transaction) | `addItemToOrder`, `payOrder`, `cancelOrder` (`pos/actions.ts`) | A concurrent pay/cancel/add-item for the same order always serializes; e.g. an `addItemToOrder` that loses the race sees `status !== "OPEN"` and rejects — and, as of `3d4b366`, reports this back to the caller as `{ added: false }` instead of an ambiguous silent no-op |
| Atomic conditional `updateMany` (`where: { id, status: expected }`) | `payOrder` (OPEN→PAID), `cancelOrder` (status→CANCELLED), `advanceOrderItemStatus` (as of `26c35e7`) | A second, redundant/duplicate/racing call sees `count: 0` and no-ops instead of double-applying or overwriting a newer state |
| Idempotency key, DB-unique (`OrderItem.idempotencyKey`) | `placeOrder` — one key per cart line per submission (`${idempotencyKey}:${lineIndex}`) | A network retry or double-submit of the same customer order cannot insert duplicate line items |
| Idempotency key, DB-unique (`TableSession.idempotencyKey`) | `openTableSession` | A retried "open this table" request (client timeout, explicit retry) always resolves to the same session, never creates a second one |
| Atomic stock decrement (`updateMany({ where: { id, stock: { gte: qty } } })`) | `consumeStock` (`src/lib/stock.ts`), used by `placeOrder`, `addItemToOrder`, `createWalkInOrder` | Two concurrent orders can never both succeed off the same last unit of stock |
| Postgres partial unique index (`TableSession_one_active_per_table`, `WHERE status = 'ACTIVE'`) | Schema-level, backstop only (documented in `prisma/schema.prisma`) | A defense-in-depth backstop in case the Table row lock above is ever bypassed by a future bug — not the primary defense |
| Client-side per-item lock + poll-confirmed release + polling sequence guard | `PosBoard.tsx` (`7b4f9a1`) | Same-tab double-tap / stale-poll display issues on the staff board |
| Client-side polling sequence guard (`pollSeqRef`, shared between the interval poll and the post-submit refresh) | `OrderClient.tsx` (`8528a44`) | An earlier-dispatched customer-facing poll response overwriting a fresher one's order/stock display |

`addItemToOrder`'s result is no longer ambiguous to its caller — this was
the P1-2 gap, closed by `3d4b366` (see §4/§5).

## 7. Current QR / Table Session model

Verified directly from `prisma/schema.prisma`, `src/lib/tableSessionAccess.ts`,
and `src/app/(staff)/admin/tables/actions.ts`.

- **Session creation**: `openTableSession(tableId, idempotencyKey)` creates
  a `TableSession` row (`status: "ACTIVE"`, a fresh `nanoid(12)` token)
  under the Table row lock described in §6. If an ACTIVE session already
  exists with an OPEN order under it, the call is rejected
  (`SESSION_HAS_OPEN_ORDER`) rather than silently reusing or replacing it.
- **QR/token generation**: the QR customers scan encodes
  `${baseUrl}/order/${session.token}` — the **TableSession's** token, not
  `Table.token` (which is legacy, used only by `/admin/tables/print`'s
  static per-table sheet).
- **Token resolution**: `resolveActiveSessionByToken(token)` looks up the
  `TableSession` by its unique `token` and returns access only if
  `status === "ACTIVE"`. There is no fallback to "whichever session is
  active on this table now."
- **Session isolation / old QR after close**: a closed session's token
  permanently resolves to that same (now-CLOSED) session — never to a
  newer session on the same table. This is enforced by the schema/lookup
  design itself (a `TableSession` row and its token are immutable once
  created) and is covered by tests (`tests/tableSessionOrderFlow.test.ts`,
  e.g. "old token does not resolve to the new session opened for the same
  table").
- **New session after reopen**: `openTableSession` on a table whose ACTIVE
  session has no OPEN order closes that session (`status: "CLOSED",
  endedAt: now()`) and creates a brand-new one, inside the same locked
  transaction — verified in `tests/tableSessionActions.test.ts`.
- **Multi-device ordering**: `placeOrder` looks up (or creates) the single
  OPEN order scoped to `tableSessionId`, under the Table row lock — multiple
  phones using the same session token share exactly one OPEN order
  (`tests/tableSessionOrderFlow.test.ts`, "multiple phones using the same
  session token share one OPEN order").
- **Close-session behavior**: `closeTableSession` rejects
  (`SESSION_HAS_OPEN_ORDER`) if an OPEN order still exists under the
  session; closing is idempotent for an already-CLOSED session
  (`alreadyClosed: true`, no `endedAt` re-write).
- **Order/session relationship**: `Order.tableSessionId` is set once at
  creation and never changed; a PAID/CANCELLED order under a closed session
  keeps pointing at that same session permanently.
- **P3-1 (still open)**: `placeOrder`'s pre-lock session lookup
  (`order/[token]/actions.ts`) is a separate inline `prisma.tableSession.
  findUnique` rather than a call to `resolveActiveSessionByToken` — both
  are correct today, but must be kept in sync by convention if the
  resolution rule ever changes. No commit through `4981ba5` has touched
  either function.

## 8. Current Staff POS workflow

READY → open table → QR → customer order → staff POS → receive → advance →
served → payment → close → READY.

| Step | Source of truth | Server action / API | UI refresh mechanism | Concurrency protection | Known limitation |
|---|---|---|---|---|---|
| Open table | `TableSession` row | `openTableSession` (`admin/tables/actions.ts`) | `router.refresh()` after the action settles | Table row lock + idempotency key | None identified |
| QR display | `currentOrderTokenFor(table)` (derived) | n/a (server component read) | Server-rendered on each `/admin/tables` load (`dynamic = "force-dynamic"`) | n/a (read-only) | None identified |
| Customer order | `Order`/`OrderItem` rows | `placeOrder` (`order/[token]/actions.ts`) | Client polls `/api/public/tables/[token]` every 5s | Table row lock, re-verified session ACTIVE-ness post-lock, per-line idempotency key, plus a client-side polling sequence guard (`pollSeqRef`, `8528a44`) | None identified post-fix |
| Staff sees order | `Order`/`OrderItem` rows | `/api/staff/orders/active` (GET) | `PosBoard.tsx` polls every 4s | Sequence guard (`pollSeqRef`, `7b4f9a1`) prevents a stale response from overwriting a fresher one | Audit Round 1 finding 3 (default `redirect: "follow"` swallowing a session-expiry redirect) remains unaddressed |
| Receive/add item | `OrderItem` row | `addItemToOrder` (`pos/actions.ts`) | `router.refresh()` via `onAdded` | Order row lock; atomic OPEN check inside the lock; result now reported to the caller as `{ added: boolean }` (`3d4b366`) | None identified post-fix |
| Advance status | `OrderItem.status` | `advanceOrderItemStatus` (`pos/actions.ts`) | Poll-confirmed client-side release (`7b4f9a1`) plus `router.refresh()` | Atomic conditional `updateMany` (`26c35e7`) | None identified post-fix |
| Served | Derived (`isReadyForPayment`) | n/a | Recomputed each render from polled `orders` | n/a | None identified |
| Payment | `Order` row (frozen pricing snapshot) | `payOrder` (`pos/actions.ts`) | `router.push('/receipt/...')` on success | Order row lock + atomic conditional `updateMany`; total always recomputed server-side | None identified |
| Close session | `TableSession` row | `closeTableSession` (`admin/tables/actions.ts`) | `router.refresh()` | Table row lock; rejects if an OPEN order exists | None identified |
| Back to READY | Derived (`activeSession === null` or no OPEN order) | n/a | Server-rendered on next `/admin/tables` load | n/a | None identified |

**Mobile UI note**: the bottom navigation (`BottomNavigation.tsx`) is
reported to intermittently disappear on iPhone Safari when switching
between these staff routes; the root cause is diagnosed (§5) but not yet
fixed — see §12.

## 9. Customer ordering workflow

- **QR entry**: scanning the QR opens `/order/[token]`, where `token` is a
  `TableSession.token` (never `Table.token`).
- **Token/session validation**: `OrderPage` (`order/[token]/page.tsx`) calls
  `resolveActiveSessionByToken(token)`; a `null` result renders `not-found.tsx`
  — an unknown token, a closed session's old token, and "this table has a
  different ACTIVE session now" are all indistinguishable to the customer
  by design.
- **Cart**: held entirely in client React state (`OrderClient.tsx`,
  `cartEntries`), never persisted server-side until submission.
- **Order submission**: `handleSubmitOrder` calls `placeOrder(token, lines,
  idempotencyKey)`; the idempotency key is created once per "ส่งออเดอร์"
  attempt (`CartFlowSheet.tsx`, `idempotencyKeyRef`) and reused across
  retries of that same attempt.
- **Stock/unavailable behavior**: `placeOrder` returns
  `{ unavailable: string[], orderId: string | null }`; unavailable items are
  skipped (not silently dropped without feedback) and named back to the
  customer (`CartFlowSheet.tsx` shows them and returns to the cart step
  rather than proceeding to "success").
- **Order status polling**: `OrderClient.tsx` polls
  `/api/public/tables/[token]` every 5 seconds, plus an immediate
  `refreshOrderNow()` right after a successful submit. As of `8528a44`,
  both call sites share one `pollSeqRef` sequence guard, incremented before
  dispatch and checked after `fetch` and after `res.json()`, so an
  earlier-dispatched response can no longer overwrite a fresher one's
  `order`/`stockLevels` state (**P2-1, fixed**).

## 10. Payment workflow

Verified directly from `src/app/(staff)/pos/actions.ts` (`payOrder`) and
`src/app/(staff)/pos/CheckoutModal.tsx`/`checkoutLogic.ts`.

- **Server-side total calculation**: `payOrder` recomputes `subtotalAmount`
  from the order's own live (non-CANCELLED) `OrderItem` rows in the
  database — a client-supplied total is never trusted; `computeOrderPricing`
  (`src/lib/pricing.ts`) is the single source of truth for the
  discount/service-charge/tax formula. Verified by
  `tests/payOrder.test.ts`, "rejects a client-supplied grand total: only the
  server-recomputed pricing is ever persisted."
- **Payment idempotency**: if `order.status === "PAID"` already, `payOrder`
  is a pure no-op — it reads but never rewrites `paidAt`/payment fields a
  second time, even if a retry sends different options. Verified by
  "retry after success: paidAt and every payment field are frozen, even if
  the retry sends different options."
- **Order locking**: `payOrder` takes the same Order row lock
  (`SELECT ... FOR UPDATE`) used by `cancelOrder`/`addItemToOrder`, so a
  concurrent pay/cancel/add-item for the same order fully serializes. An
  atomic conditional `updateMany` (`where: { id, status: "OPEN" }`) is a
  second line of defense on top of the lock.
- **Already-paid behavior**: confirmed by
  `tests/payOrder.test.ts`, "paying twice concurrently (double-submit)
  results in exactly one recorded payment" — neither concurrent call
  throws; the loser observes `status === "PAID"` and no-ops.
- **Relationship to TableSession closing**: `closeTableSession` refuses to
  close a session with an OPEN order (`SESSION_HAS_OPEN_ORDER`); an order
  must be PAID or CANCELLED before its session can close. Payment itself
  does not touch `TableSession` at all — `Order.tableSessionId` is set once
  at creation and untouched by `payOrder`.

No payment logic has been changed by any commit through `4981ba5`.

## 11. Testing and verification history

**Current state, re-verified for this reconciliation** at HEAD `4981ba5`:

| Check | Result |
|---|---|
| `npm test` | **177/177 tests passing, 17/17 files** |
| `npx tsc --noEmit` | Clean (exit 0) |
| `npm run lint` | Clean (exit 0) |
| `npm run build` | Successful production build, all 13 routes compiled |
| `git diff --check` | Clean (no whitespace/conflict markers) |
| `git status -sb` | Local `HEAD` matches `origin/claude/pos-webapp-free-ncrttp` exactly |

The test count grew from 170 (`7b4f9a1`) → 173 (`26c35e7`, +3 for
`advanceOrderItemStatus.test.ts`) → 177 (`3d4b366`, +4 for
`addItemToOrder.test.ts`) → 177 (`8528a44`, unchanged — no test
infrastructure exists for the client component it touched) → 177
(`4981ba5`, unchanged — same reason). This progression is directly
verifiable from each commit's own file list in §3 and matches the count
reported at each commit time.

**Test files present** (17): `addItemToOrder.test.ts`,
`advanceOrderItemStatus.test.ts`, `cancelOrder.test.ts`,
`cancelOrderVsAddItem.test.ts`, `checkoutLogic.test.ts`,
`orderTotals.test.ts`, `payOrder.test.ts`, `placeOrder.test.ts`,
`pricing.test.ts`, `printQrTokenWiring.test.ts`, `receiptItemSnapshot.test.ts`,
`reportsRevenue.test.ts`, `tableSession.test.ts`, `tableSessionActions.test.ts`,
`tableSessionLifecycleEndToEnd.test.ts`, `tableSessionOrderFlow.test.ts`,
`tableSessionPanelLogic.test.ts` — all committed as of `3d4b366` or earlier;
no test file has changed since.

**Test infrastructure note**: this suite runs entirely in Vitest's `node`
environment (see `vitest.config.ts` — no `jsdom`/`happy-dom`, no
`@testing-library/react`). Every test is a direct Prisma/DB integration
test exercising server actions against a real PostgreSQL instance; there is
no infrastructure to render or drive React client components
(`PosBoard.tsx`, `OrderClient.tsx`) in a test. This is why `7b4f9a1`'s,
`8528a44`'s, and `4981ba5`'s client-side changes each shipped without a
dedicated automated test.

No test file was modified while producing this reconciliation — only
`docs/POS_ENGINEERING_HISTORY.md` was touched.

## 12. Current known issues

| Priority | Issue | Location | Status | Recommended next step |
|---|---|---|---|---|
| P1-2 | `addItemToOrder` silent no-op | `src/app/(staff)/pos/actions.ts`, `src/app/(staff)/pos/PosBoard.tsx` | **Fixed and pushed — `3d4b366`** | None — closed |
| P2-1 | Customer polling out-of-order response race | `src/app/order/[token]/OrderClient.tsx` | **Fixed and pushed — `8528a44`** | None — closed |
| P3-1 | Session-token resolution logic exists in two places | `src/app/order/[token]/actions.ts`, `src/lib/tableSessionAccess.ts` | **Pending — optional, maintainability only, not a defect today** | Have `placeOrder`'s pre-lock read call the shared helper; no urgency |
| Bottom nav (new) | Bottom navigation intermittently disappears on iPhone Safari — root cause diagnosed (§5) as the `100vh`/`height:100%` + `position:fixed` + native-scroll pattern, not empirically confirmed | `src/app/layout.tsx`, `src/app/(staff)/layout.tsx`, `src/components/BottomNavigation.tsx` | **Audited, not implemented** — awaiting approval and, ideally, real-device confirmation before any change | Swap the static viewport units for `dvh`/equivalent, then verify on an actual iOS Safari device before considering it closed |
| F2 (new) | Destructive cancel button adjacent to the primary payment CTA on `/pos` order cards | `src/app/(staff)/pos/PosBoard.tsx` | **Audited, not implemented** — mitigated today by the existing confirm-dialog requirement | Low urgency; revisit only if the confirm-dialog mitigation proves insufficient |
| F3 (new) | `MenuItemCard`'s 3-action row cramped at 2-column mobile grid width | `src/app/(staff)/admin/menu/MenuAdminClient.tsx` | **Audited, not implemented** | Requires a layout decision (single-column mobile grid, or an overflow menu), not a one-line fix |

Audit Round 1's findings 1 (`createWalkInOrder` idempotency) and 3
(polling `redirect: "follow"` swallowing session expiry) remain open and
unscoped — see §5.

## 13. Protected architecture / do-not-change list

The following have intentionally remained unchanged throughout every fix
cycle documented above, and should continue to be treated as boundaries
that require explicit approval to cross:

- `prisma/schema.prisma` and all migrations under `prisma/migrations/`
- The `Order`/`OrderItem` status state machines (`OPEN/PAID/CANCELLED`,
  `PENDING/PREPARING/SERVED/CANCELLED`) — their *transitions* have never
  been changed; only the concurrency-safety of applying them has
  (`26c35e7`), and the caller-visible reporting of a rejected transition
  (`3d4b366`)
- `TableSession` lifecycle rules (`openTableSession`/`closeTableSession`'s
  exact preconditions and idempotency contract)
- Payment business logic (`payOrder`'s pricing/validation formula,
  `src/lib/pricing.ts`)
- The idempotency-key architecture (`OrderItem.idempotencyKey`,
  `TableSession.idempotencyKey`)
- The row-lock-based concurrency architecture described in §6
- Stock logic (`src/lib/stock.ts`'s `consumeStock`/`restoreStock`)
- API contracts not directly targeted by an approved fix (`payOrder`'s
  signature was never touched; `addItemToOrder`'s was touched only under
  P1-2, with explicit approval, and only its return type; `ConfirmButton`'s
  was touched only under F4, adding one optional prop with a safe default)

Future fixes should prefer the smallest change that stays within these
boundaries. Any change that appears to require crossing one of them should
be reported and approved before implementation, not made unilaterally —
this is the pattern every fix in §4 already followed.

## 14. Recommended next work

Strictly evidence-based, in priority order:

1. **Bottom navigation root cause** — the most recently reported issue with
   real (if unconfirmed-in-sandbox) user impact; needs either a real iOS
   Safari device test to confirm the diagnosis before implementing, or an
   accepted-risk implementation followed by device verification.
2. **P3-1** — optional; no defect exists today, purely a future
   maintainability improvement.
3. **F2 / F3** — real but lower-urgency UX findings from the follow-up
   audit; F2 is mitigated by the existing confirm dialog, F3 needs a small
   layout decision rather than a one-line fix.
4. Audit Round 1's findings 1 and 3 — still open and unscoped; a future
   session should treat them as open questions to be re-scoped, not
   silently-abandoned work.

P1-1, P1-2, and P2-1 are closed (§5, §12) and require no further action.

## 15. Verification checklist for future changes

### Before change
- [ ] `git status --short` / `git status -sb` — confirm the actual baseline
      (branch, HEAD, clean or not) before touching anything
- [ ] Identify the exact commit/checkpoint being built on
- [ ] Audit first — trace the actual code path, don't assume a prior
      report is still accurate; re-read the current source
- [ ] Define scope explicitly — which files are approved to change, which
      architectural boundaries (§13) must not be crossed

### During change
- [ ] Implement the smallest safe fix consistent with existing conventions
      (row locks, atomic conditional updates, idempotency keys, result
      objects over silent no-ops — see §6 and precedents in §4)
- [ ] No unrelated refactor, no dependency changes, no schema/migration
      changes unless explicitly approved
- [ ] Preserve business logic/state machine transitions exactly
- [ ] Add or update a regression test where the project's test
      infrastructure supports it (Node-environment Prisma integration
      tests only — see §11's infrastructure note); if it doesn't, say so
      rather than skipping silently

### Before commit
- [ ] `git diff --check`
- [ ] `npm test` (record the exact pass count)
- [ ] `npx tsc --noEmit`
- [ ] `npm run lint`
- [ ] `npm run build`
- [ ] Inspect the final diff line by line
- [ ] Confirm the exact file list matches what was approved — nothing
      unrelated staged

### Before push
- [ ] Explicit reviewer/user approval of the exact commit
- [ ] Commit message matches what was approved, with required attribution
      footer
- [ ] `git log -1 --oneline` / `git rev-parse HEAD` to confirm the commit
      that was actually made
- [ ] `git status --short` confirms a clean tree post-commit
- [ ] Push only the approved commit — never bundle in unrelated work
- [ ] `git status -sb` post-push confirms remote sync (no ahead/behind)

### Documentation hygiene (added after the first reconciliation pass)
- [ ] After any commit lands, check whether this document's §1 (current
      HEAD), §3 (chronological table), §5/§12 (finding status), and §16
      (checkpoint map) still match `git log` — a documentation task that
      only appends a new row without checking older sections for now-stale
      claims (e.g. an outdated "current HEAD" marker, or a finding
      described as "pending" after it was actually fixed by an
      intervening commit) is incomplete, not merely minimal

## 16. Git checkpoint map

```
97ba9ac  test: verify table session lifecycle end to end
   │      (confirmed clean baseline for this session's audit/fix cycles)
   ▼
c410657  fix: polish customer order ux
   │      (cart flash, 44px targets, prefers-reduced-motion, category icons)
   ▼
11258ce  fix: polish staff pos ux
   │      (open-order amount + link, "พร้อมเก็บเงิน" ready-for-payment badge)
   ▼
7b4f9a1  fix: harden staff pos workflow ux
   │      (per-item advance lock, poll-confirmed release, sequence guard,
   │       walk-in order error handling)
   ▼
26c35e7  fix: harden order item status concurrency
   │      (atomic conditional update closes a proven lost-update race — P1-1)
   ▼
3d4b366  fix: report closed order when adding items
   │      (addItemToOrder returns { added: boolean } — P1-2)
   ▼
e27c790  docs: add POS engineering history
   │      (this document's first version)
   ▼
8528a44  fix: guard customer order polling race
   │      (pollSeqRef ported to OrderClient.tsx — P2-1)
   ▼
4981ba5  fix: improve staff action touch targets and pending states  ← current pushed HEAD
   │      (44px touch targets for POS cancel + menu category delete;
   │       MenuItemCard edit/delete disabled while isPending;
   │       ConfirmButton gained an optional `disabled` prop — F1, F4)
   ▼
(this reconciliation)  docs: update POS engineering history
                        (full reconciliation of this document against
                         Git/source through 4981ba5 — not yet committed)
```

P3-1, the bottom-navigation root cause, and F2/F3 remain open with no
commit addressing them; they are not nodes in this chain because no code
change exists for them yet (see §12).

## 17. Evidence policy

- Git history is authoritative for what has been **committed**.
- The current source tree is authoritative for what is **currently
  behaving** a given way — a commit message is a claim, not proof; this
  document cross-checks every claim against the actual diff or current
  file content.
- Automated tests are evidence only for the specific behavior they assert;
  absence of a test for something (e.g. `PosBoard.tsx`'s or
  `OrderClient.tsx`'s client-side hardening) does not mean it is
  unverified, but it does mean the verification was manual/browser-based
  and should be re-stated as such, not upgraded to "tested."
- Audit findings must distinguish an observed, reproduced defect (e.g.
  P1-1's empirically-confirmed lost update) from a theoretical or
  not-yet-reproduced concern (e.g. the bottom-navigation root cause) —
  this document labels each accordingly in §5.
- A fix is never described as complete without both a code change and,
  where the test infrastructure supports it, a regression test that can be
  shown to fail against the pre-fix code.
- Pending issues (P3-1, the bottom-navigation root cause, F2, F3) remain
  explicitly marked pending in every section of this document that
  mentions them — none are described as fixed, committed, or pushed unless
  they actually are, and this reconciliation pass exists specifically
  because an earlier update let stale "pending" claims survive past the
  commits that actually resolved them (P1-2 via `3d4b366`, P2-1 via
  `8528a44`) — a documentation update is not complete merely because it
  adds a new entry; it must also re-check every existing claim it could
  have made stale.
