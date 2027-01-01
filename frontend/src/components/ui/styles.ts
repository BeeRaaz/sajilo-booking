/** Shared look of buttons and panels, so every screen matches. */

const button =
  "inline-flex items-center justify-center rounded-md px-4 py-2.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100 disabled:cursor-not-allowed disabled:opacity-60";

export const primaryButton = `${button} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`;

export const secondaryButton = `${button} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900`;

export const dangerButton = `${button} bg-red-700 text-white hover:bg-red-800`;

export const panel =
  "rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950";

export const errorBox =
  "rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200";

export const successBox =
  "rounded-md bg-green-50 px-3 py-2 text-sm text-green-900 dark:bg-green-950 dark:text-green-200";

export const mutedText = "text-zinc-600 dark:text-zinc-400";
