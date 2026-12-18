export function LoadingEventsState() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading events">
      {[1, 2, 3].map((n) => (
        <div
          key={n}
          className="surface-card space-y-4 p-5 animate-pulse sm:p-6"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div className="space-y-2">
              <div className="h-5 w-56 rounded bg-zinc-200" />
              <div className="h-3.5 w-36 rounded bg-zinc-100" />
            </div>
            <div className="h-6 w-24 rounded-md bg-zinc-200" />
          </div>

          <div className="flex gap-2">
            <div className="h-5 w-24 rounded-md bg-zinc-100" />
            <div className="h-5 w-20 rounded-md bg-zinc-100" />
            <div className="h-5 w-16 rounded-md bg-zinc-100" />
          </div>

          <div className="space-y-1.5">
            <div className="h-3.5 w-full rounded bg-zinc-100" />
            <div className="h-3.5 w-4/5 rounded bg-zinc-100" />
          </div>

          <div className="h-10 w-full rounded-lg bg-zinc-100" />

          <div className="flex flex-col justify-between gap-2 border-t border-zinc-100 pt-3 sm:flex-row">
            <div className="h-9 w-28 rounded-lg bg-zinc-100" />
            <div className="h-9 w-32 rounded-lg bg-zinc-200" />
          </div>
        </div>
      ))}
    </div>
  );
}
