import type { Metadata } from "next";
import Link from "next/link";

import { BookingActions } from "@/components/dashboard/booking-actions";
import { StatusBadge } from "@/components/dashboard/status-badge";
import { mutedText, panel, secondaryButton } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import {
  BOOKING_STATUSES,
  bookingsHref,
  PAGE_SIZE,
  parseBookingsQuery,
  statusLabel,
} from "@/lib/dashboard/bookings";
import { getBusiness, listBookings, listServices } from "@/lib/dashboard/data";
import { formatBookingTime } from "@/lib/dashboard/format";

export const metadata: Metadata = { title: "Bookings" };

export default async function BookingsPage({
  params,
  searchParams,
}: PageProps<"/dashboard/businesses/[businessId]/bookings">) {
  await requireUser();
  const { businessId } = await params;
  const query = parseBookingsQuery(await searchParams);

  const [business, services, bookings] = await Promise.all([
    getBusiness(businessId),
    listServices(businessId),
    listBookings(businessId, query),
  ]);

  const base = `/dashboard/businesses/${business.id}/bookings`;
  const serviceName = new Map(services.map((s) => [s.id, s.name]));
  const pages = Math.max(1, Math.ceil(bookings.total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {[undefined, ...BOOKING_STATUSES].map((status) => {
          const current = status === query.status;

          return (
            <Link
              key={status ?? "all"}
              href={bookingsHref(base, { status, page: 1 })}
              aria-current={current ? "true" : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${
                current
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              {status ? statusLabel(status) : "All"}
            </Link>
          );
        })}
      </nav>

      {bookings.items.length === 0 ? (
        <div className={`${panel} text-center`}>
          <p className="font-medium">
            {query.page > 1
              ? "There are no bookings on this page."
              : query.status
                ? `No ${statusLabel(query.status).toLowerCase()} bookings.`
                : "No bookings yet."}
          </p>
          {query.page > 1 ? (
            <p className="mt-2">
              <Link
                href={bookingsHref(base, { status: query.status, page: 1 })}
                className="underline"
              >
                Back to the first page
              </Link>
            </p>
          ) : (
            <p className={`mt-1 ${mutedText}`}>
              Bookings your clients make will show up here.
            </p>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {bookings.items.map((booking) => {
            const when = formatBookingTime(
              booking.starts_at,
              booking.ends_at,
              business.timezone,
            );

            return (
              <li key={booking.id} className={`${panel} flex flex-col gap-3`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{when.date}</p>
                    <p className={mutedText}>
                      {when.time} ·{" "}
                      {serviceName.get(booking.service_id) ?? "Removed service"}
                    </p>
                  </div>
                  <StatusBadge status={booking.status} />
                </div>

                <div className="text-sm">
                  <p className="font-medium">
                    {booking.client_first_name} {booking.client_last_name}
                  </p>
                  <p className={mutedText}>
                    {booking.client_email} · {booking.client_phone}
                  </p>
                </div>

                <BookingActions
                  businessId={business.id}
                  bookingId={booking.id}
                  status={booking.status}
                />
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav
          aria-label="Pages of bookings"
          className="flex items-center justify-between gap-3"
        >
          {query.page > 1 ? (
            <Link
              href={bookingsHref(base, {
                status: query.status,
                page: query.page - 1,
              })}
              className={secondaryButton}
            >
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span className={`text-sm ${mutedText}`}>
            Page {query.page} of {pages}
          </span>
          {query.page < pages ? (
            <Link
              href={bookingsHref(base, {
                status: query.status,
                page: query.page + 1,
              })}
              className={secondaryButton}
            >
              Next →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
