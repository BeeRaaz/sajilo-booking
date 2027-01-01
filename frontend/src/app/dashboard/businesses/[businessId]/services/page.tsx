import type { Metadata } from "next";
import Link from "next/link";

import { mutedText, panel, primaryButton } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { getBusiness, listServices } from "@/lib/dashboard/data";
import { formatDuration } from "@/lib/dashboard/format";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage({
  params,
}: PageProps<"/dashboard/businesses/[businessId]/services">) {
  await requireUser();
  const { businessId } = await params;
  const [business, services] = await Promise.all([
    getBusiness(businessId),
    listServices(businessId),
  ]);
  const base = `/dashboard/businesses/${business.id}/services`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={mutedText}>What your clients can book.</p>
        <Link href={`${base}/new`} className={primaryButton}>
          Add service
        </Link>
      </div>

      {services.length === 0 ? (
        <div className={`${panel} text-center`}>
          <p className="font-medium">No services yet.</p>
          <p className={`mt-1 ${mutedText}`}>
            Add a service, like a haircut or a consultation, so clients have
            something to book.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {services.map((service) => (
            <li key={service.id}>
              <Link
                href={`${base}/${service.id}`}
                className={`${panel} flex items-start justify-between gap-4 hover:border-zinc-400 dark:hover:border-zinc-600`}
              >
                <span>
                  <span className="block font-medium">{service.name}</span>
                  <span className={`block text-sm ${mutedText}`}>
                    {formatDuration(service.duration)} · {String(service.price)}
                  </span>
                </span>
                {service.is_active ? null : (
                  <span className="rounded-full bg-zinc-200 px-2.5 py-0.5 text-xs font-medium text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                    Hidden from clients
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
