"use client";

import { primaryButton } from "@/components/ui/styles";

export default function DashboardError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        We could not load this page. Your changes, if any, were not lost. Try
        again in a moment.
      </p>
      <button type="button" onClick={reset} className={primaryButton}>
        Try again
      </button>
    </div>
  );
}
