import { browserApi } from "@/lib/api/browser";
import { unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { waitText } from "@/lib/auth/form-errors";
import type { components } from "@/lib/api/schema";

import type { ClientValues } from "./schemas";

/**
 * The calls a client's browser makes while booking. They go straight to the
 * API (not through the Next.js server), so each visitor counts as themselves
 * for the API's rate limits. Nothing here needs a login.
 */

export type Slot = components["schemas"]["SlotRead"];
export type Booking = components["schemas"]["BookingRead"];

export type SlotsResult =
  { ok: true; slots: Slot[] } | { ok: false; message: string };

export type BookingResult =
  | { ok: true; booking: Booking }
  | {
      ok: false;
      /** "taken": someone else got that time first. Pick another. */
      reason: "taken" | "invalid" | "other";
      message: string;
      fieldErrors?: Partial<Record<string, string>>;
    };

const SOMETHING_WRONG = "Something went wrong. Please try again.";

/** Words a visitor can act on, for the failures every call can have. */
function messageFor(error: ApiError): string {
  if (error.status === 429) {
    const wait = error.retryAfter
      ? ` in ${waitText(error.retryAfter)}`
      : " later";
    return `Too many attempts. Please try again${wait}.`;
  }
  if (error.status === 404) {
    return "This business or service is no longer available.";
  }
  return error.message;
}

export async function loadSlots(
  slug: string,
  serviceId: string,
  date: string,
): Promise<SlotsResult> {
  try {
    const result = await unwrap(
      browserApi().GET("/public/businesses/{slug}/slots", {
        params: {
          path: { slug },
          query: { service_id: serviceId, date },
        },
      }),
    );
    return { ok: true, slots: result.slots };
  } catch (error) {
    if (!(error instanceof ApiError))
      return { ok: false, message: SOMETHING_WRONG };
    return { ok: false, message: messageFor(error) };
  }
}

export async function createBooking(
  slug: string,
  serviceId: string,
  startsAt: string,
  client: ClientValues,
): Promise<BookingResult> {
  try {
    const booking = await unwrap(
      browserApi().POST("/public/businesses/{slug}/bookings", {
        params: { path: { slug } },
        body: {
          service_id: serviceId,
          starts_at: startsAt,
          client_first_name: client.first_name,
          client_last_name: client.last_name,
          client_email: client.email,
          client_phone: client.phone,
        },
      }),
    );
    return { ok: true, booking };
  } catch (error) {
    if (!(error instanceof ApiError)) {
      return { ok: false, reason: "other", message: SOMETHING_WRONG };
    }

    if (error.status === 409) {
      return { ok: false, reason: "taken", message: error.message };
    }

    const fieldErrors = renameFields(error.fieldErrors);
    if (Object.keys(fieldErrors).length > 0) {
      return {
        ok: false,
        reason: "invalid",
        message: "Please check your details.",
        fieldErrors,
      };
    }

    return { ok: false, reason: "other", message: messageFor(error) };
  }
}

/** The API's field names (client_email) back to the form's (email). */
function renameFields(
  errors: Partial<Record<string, string>>,
): Partial<Record<string, string>> {
  const renamed: Partial<Record<string, string>> = {};

  for (const [field, message] of Object.entries(errors)) {
    renamed[field.replace(/^client_/, "")] = message;
  }
  return renamed;
}
