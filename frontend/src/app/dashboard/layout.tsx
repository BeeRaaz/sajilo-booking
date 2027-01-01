import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { logoutAction } from "@/lib/auth/actions";
import { requireUser } from "@/lib/auth/dal";

// Private pages: keep them out of search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  // The real login check. The proxy only peeks at cookies.
  const user = await requireUser();

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center justify-between border-b border-zinc-200 px-6 py-3 dark:border-zinc-800">
        <Link href="/dashboard" className="font-semibold tracking-tight">
          Sajilo Booking
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <span>
            {user.firstName} {user.lastName}
          </span>
          <form action={logoutAction}>
            <button type="submit" className="font-medium underline">
              Log out
            </button>
          </form>
        </div>
      </header>
      <main className="flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
