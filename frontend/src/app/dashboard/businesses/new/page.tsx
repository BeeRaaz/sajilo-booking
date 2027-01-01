import type { Metadata } from "next";
import Link from "next/link";

import { BusinessForm } from "@/components/dashboard/business-form";
import { mutedText, panel } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { supportedTimeZones } from "@/lib/dashboard/timezones";

export const metadata: Metadata = { title: "New business" };

export default async function NewBusinessPage() {
  await requireUser();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <Link href="/dashboard" className="text-sm underline">
        ← All businesses
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">New business</h1>
      <p className={mutedText}>
        You can add services and opening hours once it exists.
      </p>
      <div className={panel}>
        <BusinessForm timeZones={supportedTimeZones()} />
      </div>
    </div>
  );
}
