"use client";

import { useState, useTransition } from "react";

import {
  dangerButton,
  primaryButton,
  secondaryButton,
} from "@/components/ui/styles";
import { changeBookingStatusAction } from "@/lib/dashboard/actions";
import { nextStatuses, type BookingStatus } from "@/lib/dashboard/bookings";

const BUTTON_LABEL: Record<BookingStatus, string> = {
  pending: "Mark pending",
  confirmed: "Confirm",
  completed: "Mark completed",
  cancelled: "Cancel booking",
};

const BUTTON_STYLE: Record<BookingStatus, string> = {
  pending: secondaryButton,
  confirmed: primaryButton,
  completed: primaryButton,
  cancelled: dangerButton,
};

/** The moves a booking can make from where it is now, one button each. */
export function BookingActions({
  businessId,
  bookingId,
  status,
}: {
  businessId: string;
  bookingId: string;
  status: BookingStatus;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const options = nextStatuses(status);

  if (options.length === 0) return null;

  function change(next: BookingStatus) {
    setError(null);

    startTransition(async () => {
      const result = await changeBookingStatusAction(
        businessId,
        bookingId,
        next,
      );
      if (!result.ok) {
        setError(result.message ?? "Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {options.map((next) => (
          <button
            key={next}
            type="button"
            disabled={pending}
            onClick={() => change(next)}
            className={`${BUTTON_STYLE[next]} !px-3 !py-1.5 text-sm`}
          >
            {BUTTON_LABEL[next]}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
