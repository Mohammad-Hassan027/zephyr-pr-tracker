import Header from "@/components/Header";
import { LoadingEventsState } from "@/features/events-directory/LoadingEventsState";

export default function EventsLoading() {
  return (
    <>
      <Header />
      <main className="page-shell space-y-6">
        <section className="surface-card space-y-4 p-5 animate-pulse sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <div className="h-7 w-48 rounded bg-zinc-200" />
              <div className="h-4 w-80 max-w-full rounded bg-zinc-100" />
            </div>
            <div className="h-4 w-28 rounded bg-zinc-100" />
          </div>
          <div className="flex flex-col gap-3 border-t border-zinc-100 pt-4 sm:flex-row">
            <div className="h-10 flex-1 rounded-lg bg-zinc-100" />
            <div className="h-10 w-40 rounded-lg bg-zinc-100" />
          </div>
        </section>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <aside className="surface-card hidden w-64 shrink-0 space-y-4 p-5 animate-pulse lg:block">
            <div className="h-4 w-20 rounded bg-zinc-200" />
            <div className="space-y-2 pt-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-4 w-32 rounded bg-zinc-100" />
              ))}
            </div>
            <div className="space-y-2 border-t border-zinc-100 pt-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-4 w-28 rounded bg-zinc-100" />
              ))}
            </div>
          </aside>

          <div className="min-w-0 flex-1">
            <LoadingEventsState />
          </div>
        </div>
      </main>
    </>
  );
}
