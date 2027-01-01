"use client";

import { primaryButton } from "@/components/ui/styles";

export default function BusinessError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        We could not load this page. Please try again in a moment.
      </p>
      <button type="button" onClick={reset} className={primaryButton}>
        Try again
      </button>
    </main>
  );
}
