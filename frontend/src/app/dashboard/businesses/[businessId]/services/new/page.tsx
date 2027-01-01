import type { Metadata } from "next";
import Link from "next/link";

import { ServiceForm } from "@/components/dashboard/service-form";
import { panel } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { getBusiness } from "@/lib/dashboard/data";

export const metadata: Metadata = { title: "Add service" };

export default async function NewServicePage({
  params,
}: PageProps<"/dashboard/businesses/[businessId]/services/new">) {
  await requireUser();
  const { businessId } = await params;
  const business = await getBusiness(businessId);

  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/dashboard/businesses/${business.id}/services`}
        className="text-sm underline"
      >
        ← All services
      </Link>
      <h2 className="text-xl font-semibold">Add a service</h2>
      <div className={panel}>
        <ServiceForm businessId={business.id} />
      </div>
    </div>
  );
}
