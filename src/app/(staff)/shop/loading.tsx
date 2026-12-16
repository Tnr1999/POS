export default function Loading() {
  return (
    <div className="mx-auto max-w-4xl animate-pulse space-y-4 px-4 py-6 md:px-6" role="status" aria-label="กำลังโหลด">
      <div className="h-9 w-48 rounded-lg bg-paper-deep" />
      <div className="h-5 w-72 max-w-full rounded bg-paper-deep" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-36 rounded-2xl bg-paper-deep" />)}
      </div>
    </div>
  );
}
