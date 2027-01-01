import type { Metadata } from "next";

import { BusinessForm } from "@/components/dashboard/business-form";
import { ConfirmDelete } from "@/components/dashboard/confirm-delete";
import { mutedText, panel } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { deleteBusinessAction } from "@/lib/dashboard/actions";
import { getBusiness } from "@/lib/dashboard/data";
import { supportedTimeZones } from "@/lib/dashboard/timezones";

// This page shares a segment with the layout, so the layout's title template
// does not reach it: it spells out its own title.
export async function generateMetadata({
  params,
}: PageProps<"/dashboard/businesses/[businessId]">): Promise<Metadata> {
  const { businessId } = await params;
  const business = await getBusiness(businessId);

  return { title: { absolute: `${business.name} | Sajilo Booking` } };
}

export default async function BusinessDetailsPage({
  params,
}: PageProps<"/dashboard/businesses/[businessId]">) {
  await requireUser();
  const { businessId } = await params;
  const business = await getBusiness(businessId);

  return (
    <div className="flex flex-col gap-6">
      <section className={panel} aria-labelledby="details-heading">
        <h2 id="details-heading" className="mb-4 text-lg font-semibold">
          Business details
        </h2>
        <BusinessForm
          timeZones={supportedTimeZones()}
          businessId={business.id}
          defaults={{ name: business.name, timezone: business.timezone }}
        />
      </section>

      <section className={panel} aria-labelledby="link-heading">
        <h2 id="link-heading" className="mb-1 text-lg font-semibold">
          Your booking page
        </h2>
        <p className={mutedText}>
          Clients will book at{" "}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-sm dark:bg-zinc-800">
            /b/{business.slug}
          </code>
          . The address is made from the business name when it is created and
          does not change if you rename the business.
        </p>
      </section>

      <section aria-labelledby="danger-heading" className="flex flex-col gap-3">
        <h2 id="danger-heading" className="text-lg font-semibold">
          Delete this business
        </h2>
        <ConfirmDelete
          summary="Delete this business…"
          warning={`"${business.name}" and its booking page will be removed. Clients will no longer be able to book. This cannot be undone.`}
          confirmLabel="Yes, delete this business"
          action={deleteBusinessAction.bind(null, business.id)}
        />
      </section>
    </div>
  );
}
