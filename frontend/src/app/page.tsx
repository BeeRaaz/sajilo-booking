import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-24 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Sajilo Booking</h1>
      <p className="max-w-md text-lg text-zinc-600 dark:text-zinc-400">
        Appointment booking made simple. Set your opening hours, share one link,
        and let your clients pick a time.
      </p>
      <nav aria-label="Account" className="flex gap-3">
        <Link
          href="/signup"
          className="rounded-md bg-zinc-900 px-4 py-2.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Create an account
        </Link>
        <Link
          href="/login"
          className="rounded-md border border-zinc-300 px-4 py-2.5 font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Log in
        </Link>
      </nav>
    </main>
  );
}
