"use client";

import { primaryButton } from "@/components/ui/styles";

/**
 * What an error page shows. `retry` asks Next.js to fetch the page's data
 * again, which is what a visitor means by "try again" after a failed request.
 * (`reset` only redraws what is already there, so the same error would show.)
 */
export function ErrorView({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="text-zinc-600 dark:text-zinc-400">{message}</p>
      <button type="button" onClick={retry} className={primaryButton}>
        Try again
      </button>
    </div>
  );
}
