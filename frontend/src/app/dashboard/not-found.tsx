import type { Metadata } from "next";
import Link from "next/link";

import { primaryButton } from "@/components/ui/styles";

export const metadata: Metadata = {
  title: { absolute: "Not found | Sajilo Booking" },
};

export default function DashboardNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Not found</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        That page does not exist, or it is not yours to see.
      </p>
      <Link href="/dashboard" className={primaryButton}>
        Back to your businesses
      </Link>
    </div>
  );
}
