export default function ClubProfileLoading() {
  return (
    <main className="page-shell space-y-8 animate-pulse">
      <div className="h-4 w-48 rounded bg-zinc-200" />

      <section className="brutal-card bg-card p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex-1 space-y-4">
            <div className="flex gap-2">
              <div className="h-5 w-28 rounded bg-zinc-200" />
              <div className="h-5 w-44 rounded bg-zinc-100" />
            </div>
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 shrink-0 rounded-xl bg-zinc-200" />
              <div className="flex-1 space-y-2">
                <div className="h-8 w-2/3 rounded bg-zinc-200" />
                <div className="h-4 w-32 rounded bg-zinc-100" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="h-4 w-full rounded bg-zinc-100" />
              <div className="h-4 w-5/6 rounded bg-zinc-100" />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 rounded-lg bg-zinc-100" />
              ))}
            </div>
          </div>

          <aside className="h-64 w-full shrink-0 rounded-xl border-2 border-ink/20 bg-canvas lg:w-80" />
        </div>
      </section>

      <section className="space-y-4">
        <div className="h-7 w-48 rounded bg-zinc-200" />
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card h-36 bg-card" />
          ))}
        </div>
      </section>
    </main>
  );
}
