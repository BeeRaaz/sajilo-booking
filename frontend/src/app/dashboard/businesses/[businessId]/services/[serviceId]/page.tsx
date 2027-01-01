import type { Metadata } from "next";
import Link from "next/link";

import { ConfirmDelete } from "@/components/dashboard/confirm-delete";
import { ServiceForm } from "@/components/dashboard/service-form";
import { panel } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { deleteServiceAction } from "@/lib/dashboard/actions";
import { getBusiness, getService } from "@/lib/dashboard/data";

export const metadata: Metadata = { title: "Edit service" };

export default async function EditServicePage({
  params,
}: PageProps<"/dashboard/businesses/[businessId]/services/[serviceId]">) {
  await requireUser();
  const { businessId, serviceId } = await params;
  const [business, service] = await Promise.all([
    getBusiness(businessId),
    getService(businessId, serviceId),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/dashboard/businesses/${business.id}/services`}
        className="text-sm underline"
      >
        ← All services
      </Link>
      <h2 className="text-xl font-semibold">{service.name}</h2>

      <div className={panel}>
        <ServiceForm
          businessId={business.id}
          serviceId={service.id}
          defaults={{
            name: service.name,
            description: service.description ?? "",
            duration: String(service.duration),
            price: String(service.price),
            is_active: service.is_active,
          }}
        />
      </div>

      <ConfirmDelete
        summary="Delete this service…"
        warning="This service will be removed. If it already has bookings it cannot be deleted; turn off “Offered to clients” above to hide it instead."
        confirmLabel="Yes, delete this service"
        action={deleteServiceAction.bind(null, business.id, service.id)}
      />
    </div>
  );
}
