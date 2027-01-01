import type { Metadata } from "next";
import Link from "next/link";

import { primaryButton } from "@/components/ui/styles";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        There is nothing at this address. Check the link, or start from the home
        page.
      </p>
      <Link href="/" className={primaryButton}>
        Go to the home page
      </Link>
    </main>
  );
}
