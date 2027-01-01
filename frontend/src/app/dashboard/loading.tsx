/** Shown while a dashboard page fetches its data. */
export default function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <p role="status" className="text-zinc-600 dark:text-zinc-400">
        Loading…
      </p>
    </div>
  );
}
