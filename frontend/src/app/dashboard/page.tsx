import type { Metadata } from "next";
import Link from "next/link";

import { mutedText, panel, primaryButton } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { listBusinesses } from "@/lib/dashboard/data";

export const metadata: Metadata = { title: "Your businesses" };

export default async function DashboardPage() {
  // Layouts do not run again when moving between pages, so every page checks
  // for itself. It costs nothing extra: the answer is shared within a request.
  const user = await requireUser();
  const businesses = await listBusinesses();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome, {user.firstName}
          </h1>
          <p className={mutedText}>Your businesses</p>
        </div>
        <Link href="/dashboard/businesses/new" className={primaryButton}>
          New business
        </Link>
      </div>

      {businesses.length === 0 ? (
        <div className={`${panel} text-center`}>
          <p className="font-medium">You have no businesses yet.</p>
          <p className={`mt-1 ${mutedText}`}>
            Create one to set up your services and opening hours.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {businesses.map((business) => (
            <li key={business.id}>
              <Link
                href={`/dashboard/businesses/${business.id}`}
                className={`${panel} block hover:border-zinc-400 dark:hover:border-zinc-600`}
              >
                <span className="block font-medium">{business.name}</span>
                <span className={`block text-sm ${mutedText}`}>
                  /b/{business.slug} · {business.timezone}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
