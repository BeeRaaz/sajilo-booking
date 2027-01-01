"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { unwrap } from "@/lib/api/client";
import { attemptAsUser } from "@/lib/auth/authed";
import { fieldErrorsFromZod } from "@/lib/auth/form-errors";
import type { FormResult } from "@/lib/auth/schemas";

import { BOOKING_STATUSES } from "./bookings";
import {
  availabilitySchema,
  businessSchema,
  serviceEditSchema,
  serviceSchema,
} from "./schemas";

// As with login: everything a browser sends to a Server Action is untrusted,
// so it is checked here again, whatever the form checked.
//
// The API decides who owns what. An id that is not the visitor's gets the same
// 404 as one that does not exist, so nothing here needs an ownership check.

export type SavedResult = { ok: true };

const NOT_FOUND: FormResult = { ok: false, message: "We could not find that." };

const isId = (value: unknown): value is string =>
  z.uuid().safeParse(value).success;

function refreshDashboard() {
  revalidatePath("/dashboard", "layout");
}

// --- businesses --------------------------------------------------------------

export async function createBusinessAction(
  values: unknown,
): Promise<FormResult> {
  const parsed = businessSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const result = await attemptAsUser((api) =>
    unwrap(api.POST("/businesses", { body: parsed.data })),
  );
  if (!result.ok) return result;

  refreshDashboard();
  redirect(`/dashboard/businesses/${result.data.id}`);
}

export async function updateBusinessAction(
  businessId: string,
  values: unknown,
): Promise<FormResult | SavedResult> {
  if (!isId(businessId)) return NOT_FOUND;

  const parsed = businessSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const result = await attemptAsUser((api) =>
    unwrap(
      api.PATCH("/businesses/{business_id}", {
        params: { path: { business_id: businessId } },
        body: parsed.data,
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  return { ok: true };
}

export async function deleteBusinessAction(
  businessId: string,
): Promise<FormResult> {
  if (!isId(businessId)) return NOT_FOUND;

  const result = await attemptAsUser((api) =>
    unwrap(
      api.DELETE("/businesses/{business_id}", {
        params: { path: { business_id: businessId } },
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  redirect("/dashboard");
}

// --- services ----------------------------------------------------------------

/** Empty text means "no description": omitted on create, cleared on update. */
const descriptionOrNull = (text: string) => (text === "" ? null : text);

export async function createServiceAction(
  businessId: string,
  values: unknown,
): Promise<FormResult> {
  if (!isId(businessId)) return NOT_FOUND;

  const parsed = serviceSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const { description, ...rest } = parsed.data;
  const result = await attemptAsUser((api) =>
    unwrap(
      api.POST("/businesses/{business_id}/services", {
        params: { path: { business_id: businessId } },
        body: { ...rest, ...(description ? { description } : {}) },
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  redirect(`/dashboard/businesses/${businessId}/services`);
}

export async function updateServiceAction(
  businessId: string,
  serviceId: string,
  values: unknown,
): Promise<FormResult | SavedResult> {
  if (!isId(businessId) || !isId(serviceId)) return NOT_FOUND;

  const parsed = serviceEditSchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const result = await attemptAsUser((api) =>
    unwrap(
      api.PATCH("/businesses/{business_id}/services/{service_id}", {
        params: { path: { business_id: businessId, service_id: serviceId } },
        body: {
          ...parsed.data,
          description: descriptionOrNull(parsed.data.description),
        },
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  return { ok: true };
}

export async function deleteServiceAction(
  businessId: string,
  serviceId: string,
): Promise<FormResult> {
  if (!isId(businessId) || !isId(serviceId)) return NOT_FOUND;

  const result = await attemptAsUser((api) =>
    unwrap(
      api.DELETE("/businesses/{business_id}/services/{service_id}", {
        params: { path: { business_id: businessId, service_id: serviceId } },
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  redirect(`/dashboard/businesses/${businessId}/services`);
}

// --- opening hours -----------------------------------------------------------

export async function createAvailabilityAction(
  businessId: string,
  values: unknown,
): Promise<FormResult | SavedResult> {
  if (!isId(businessId)) return NOT_FOUND;

  const parsed = availabilitySchema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFromZod(parsed.error) };
  }

  const result = await attemptAsUser((api) =>
    unwrap(
      api.POST("/businesses/{business_id}/availability", {
        params: { path: { business_id: businessId } },
        body: parsed.data,
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  return { ok: true };
}

export async function deleteAvailabilityAction(
  businessId: string,
  availabilityId: string,
): Promise<FormResult | SavedResult> {
  if (!isId(businessId) || !isId(availabilityId)) return NOT_FOUND;

  const result = await attemptAsUser((api) =>
    unwrap(
      api.DELETE("/businesses/{business_id}/availability/{availability_id}", {
        params: {
          path: { business_id: businessId, availability_id: availabilityId },
        },
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  return { ok: true };
}

// --- bookings ----------------------------------------------------------------

export async function changeBookingStatusAction(
  businessId: string,
  bookingId: string,
  status: unknown,
): Promise<FormResult | SavedResult> {
  if (!isId(businessId) || !isId(bookingId)) return NOT_FOUND;

  const parsed = z.enum(BOOKING_STATUSES).safeParse(status);
  if (!parsed.success) {
    return { ok: false, message: "That is not a booking status." };
  }

  // Whether the change is allowed is the API's call (it answers 409), so a
  // booking that changed in the meantime is reported, never overwritten.
  const result = await attemptAsUser((api) =>
    unwrap(
      api.PATCH("/businesses/{business_id}/bookings/{booking_id}/status", {
        params: { path: { business_id: businessId, booking_id: bookingId } },
        body: { status: parsed.data },
      }),
    ),
  );
  if (!result.ok) return result;

  refreshDashboard();
  return { ok: true };
}
