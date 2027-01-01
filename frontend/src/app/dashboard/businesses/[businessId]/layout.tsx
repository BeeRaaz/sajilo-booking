import type { Metadata } from "next";
import Link from "next/link";

import { TabNav } from "@/components/dashboard/tab-nav";
import { mutedText } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { getBusiness } from "@/lib/dashboard/data";

export async function generateMetadata({
  params,
}: LayoutProps<"/dashboard/businesses/[businessId]">): Promise<Metadata> {
  const { businessId } = await params;

  // A title is a nicety. If the business cannot be read (not found, not yours,
  // logged out), the layout below decides what the visitor sees; this only
  // makes sure that page still has a title.
  try {
    const business = await getBusiness(businessId);
    return {
      title: { default: business.name, template: `%s | ${business.name}` },
    };
  } catch {
    return { title: { absolute: "Not found | Sajilo Booking" } };
  }
}

export default async function BusinessLayout({
  children,
  params,
}: LayoutProps<"/dashboard/businesses/[businessId]">) {
  await requireUser();
  const { businessId } = await params;
  const business = await getBusiness(businessId);
  const base = `/dashboard/businesses/${business.id}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/dashboard" className="text-sm underline">
          ← All businesses
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {business.name}
        </h1>
        <p className={`text-sm ${mutedText}`}>/b/{business.slug}</p>
      </div>

      <TabNav
        label={`${business.name} sections`}
        tabs={[
          { href: base, label: "Details" },
          { href: `${base}/services`, label: "Services" },
          { href: `${base}/hours`, label: "Hours" },
          { href: `${base}/bookings`, label: "Bookings" },
        ]}
      />

      {children}
    </div>
  );
}
