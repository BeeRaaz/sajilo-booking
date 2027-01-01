import type { components } from "@/lib/api/schema";

export type BookingStatus = components["schemas"]["BookingStatus"];

export const BOOKING_STATUSES: readonly BookingStatus[] = [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
];

export const PAGE_SIZE = 20;

const LABELS: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const statusLabel = (status: BookingStatus): string => LABELS[status];

/**
 * What a booking can become next. The same rules as the backend, which has
 * the last word; this only decides which buttons to offer.
 */
const NEXT: Record<BookingStatus, readonly BookingStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const nextStatuses = (status: BookingStatus): readonly BookingStatus[] =>
  NEXT[status];

export type BookingsQuery = { status?: BookingStatus; page: number };

type Raw = string | string[] | undefined;

const MAX_PAGE = 10_000;

/**
 * The address of the page is typed by anyone, so anything odd falls back to
 * the default instead of failing: an unknown status shows every status, and a
 * bad page number shows the first page.
 */
export function parseBookingsQuery(raw: {
  status?: Raw;
  page?: Raw;
}): BookingsQuery {
  const status = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  const page = Array.isArray(raw.page) ? raw.page[0] : raw.page;

  const parsedPage =
    page !== undefined && /^\d+$/.test(page) ? Number(page) : 1;

  return {
    status: BOOKING_STATUSES.find((known) => known === status),
    page: Math.min(Math.max(parsedPage, 1), MAX_PAGE),
  };
}

/** The address of a page of bookings, leaving out what is just the default. */
export function bookingsHref(base: string, query: BookingsQuery): string {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.page > 1) params.set("page", String(query.page));

  const text = params.toString();
  return text ? `${base}?${text}` : base;
}
