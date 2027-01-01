"use client";

import "./globals.css";

// Only used when the root layout itself fails. It replaces the whole
// document, so it needs its own <html> and <body>.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-full flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <title>Something went wrong | Sajilo Booking</title>
        <h1 className="text-2xl font-semibold tracking-tight">
          Something went wrong
        </h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          We could not load this page. Please try again in a moment.
        </p>
        <button
          type="button"
          onClick={retry}
          className="rounded-md bg-zinc-900 px-4 py-2.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
