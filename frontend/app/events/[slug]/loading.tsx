export default function EventDetailLoading() {
  return (
    <main className="page-shell space-y-6">
      <div className="flex items-center justify-between">
        <div className="h-4 w-36 rounded bg-zinc-200 animate-pulse" />
        <div className="h-4 w-32 rounded bg-zinc-100 animate-pulse" />
      </div>

      <section className="surface-card p-5 sm:p-8 space-y-4 animate-pulse">
        <div className="flex items-center gap-2">
          <div className="h-5 w-28 rounded-md bg-zinc-200" />
          <div className="h-5 w-32 rounded-md bg-zinc-100" />
        </div>
        <div className="h-8 w-2/3 rounded bg-zinc-200" />
        <div className="flex gap-4">
          <div className="h-4 w-48 rounded bg-zinc-100" />
          <div className="h-4 w-36 rounded bg-zinc-100" />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="surface-card p-5 sm:p-6 space-y-4 animate-pulse">
            <div className="h-4 w-28 rounded bg-zinc-200" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-24 rounded-lg border border-zinc-200/80 bg-zinc-50 p-4"
                />
              ))}
            </div>
          </section>
          <section className="surface-card p-5 sm:p-6 space-y-3 animate-pulse">
            <div className="h-4 w-32 rounded bg-zinc-200" />
            <div className="h-4 w-full rounded bg-zinc-100" />
            <div className="h-4 w-5/6 rounded bg-zinc-100" />
            <div className="h-4 w-2/3 rounded bg-zinc-100" />
          </section>
        </div>

        <aside>
          <section className="surface-card p-5 sm:p-6 space-y-4 animate-pulse">
            <div className="h-5 w-full rounded bg-zinc-200" />
            <div className="h-12 w-full rounded bg-zinc-100" />
            <div className="h-20 w-full rounded bg-zinc-100" />
            <div className="h-11 w-full rounded-lg bg-zinc-200" />
          </section>
        </aside>
      </div>
    </main>
  );
}
