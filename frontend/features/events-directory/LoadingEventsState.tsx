export function LoadingEventsState() {
  return (
    <div
      className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
      aria-label="Loading events"
    >
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <div
          key={n}
          className="brutal-card flex flex-col overflow-hidden bg-card animate-pulse"
        >
          <div className="aspect-[16/10] w-full border-b-2 border-ink bg-zinc-200" />
          <div className="flex flex-1 flex-col justify-between gap-4 p-5">
            <div className="space-y-2.5">
              <div className="h-5 w-3/4 rounded bg-zinc-200" />
              <div className="h-3.5 w-full rounded bg-zinc-100" />
              <div className="h-3.5 w-4/5 rounded bg-zinc-100" />
            </div>
            <div className="flex items-center justify-between border-t border-ink/15 pt-3.5">
              <div className="flex gap-2">
                <div className="h-6 w-14 rounded-md bg-zinc-200" />
                <div className="h-6 w-24 rounded-md bg-zinc-300" />
              </div>
              <div className="h-8 w-8 rounded-lg bg-zinc-300" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
