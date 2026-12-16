export default function Loading() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-8" aria-busy="true" aria-label="กำลังโหลดเมนู">
      <div className="h-9 w-48 animate-pulse rounded-sm bg-paper-deep" />
      <div className="mt-8 space-y-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <div className="h-5 w-2/3 animate-pulse rounded-sm bg-paper-deep" />
            <div className="h-4 w-1/2 animate-pulse rounded-sm bg-paper-deep" />
          </div>
        ))}
      </div>
    </div>
  );
}
