/** Shown instantly while a staff page loads: the page's own shape, not a spinner. */
export default function Loading() {
  return (
    <div className="px-4 py-6 md:px-6" aria-busy="true" aria-label="กำลังโหลด">
      <div className="h-8 w-40 animate-pulse rounded-sm bg-paper-deep" />
      <div className="mt-6 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-56 animate-pulse rounded-md border border-line bg-slip" />
        ))}
      </div>
    </div>
  );
}
