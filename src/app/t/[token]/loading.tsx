export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6" role="status" aria-busy="true" aria-label="กำลังโหลดเมนู">
      <div className="h-9 w-48 animate-pulse rounded-xl bg-paper-deep" />
      <div className="mt-5 h-12 animate-pulse rounded-2xl bg-paper-deep" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="card flex flex-col items-center gap-3 p-3">
            <div className="h-24 w-24 animate-pulse rounded-full bg-paper-deep" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-paper-deep" />
            <div className="h-9 w-full animate-pulse rounded-xl bg-paper-deep" />
          </div>
        ))}
      </div>
    </div>
  );
}
