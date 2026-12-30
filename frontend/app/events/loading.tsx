import Header from "@/components/Header";
import { LoadingEventsState } from "@/features/events-directory/LoadingEventsState";

export default function EventsLoading() {
  return (
    <>
      <Header />
      <main className="page-shell space-y-6">
        <section className="brutal-card space-y-4 bg-card p-5 animate-pulse sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <div className="h-5 w-44 rounded-md bg-zinc-200" />
              <div className="h-8 w-56 rounded bg-zinc-200" />
              <div className="h-4 w-80 max-w-full rounded bg-zinc-100" />
            </div>
            <div className="h-7 w-32 rounded-lg bg-zinc-200" />
          </div>
          <div className="space-y-4 border-t border-ink/10 pt-4">
            <div className="h-10 w-full rounded-lg border border-ink/15 bg-zinc-100" />
            <div className="grid grid-cols-1 gap-4 border-t border-ink/10 pt-4 sm:grid-cols-3">
              <div className="h-10 rounded-lg bg-zinc-100" />
              <div className="h-10 rounded-lg bg-zinc-100" />
              <div className="h-10 rounded-lg bg-zinc-100" />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <div key={n} className="h-6 w-16 rounded-md border border-ink/15 bg-zinc-100" />
              ))}
            </div>
          </div>
        </section>

        <LoadingEventsState />
      </main>
    </>
  );
}
