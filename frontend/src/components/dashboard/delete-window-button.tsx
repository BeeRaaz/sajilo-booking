"use client";

import { useState, useTransition } from "react";

import { secondaryButton } from "@/components/ui/styles";
import { deleteAvailabilityAction } from "@/lib/dashboard/actions";

/** Removes one opening window. A mistake is cheap: just add it back. */
export function DeleteWindowButton({
  businessId,
  availabilityId,
  label,
}: {
  businessId: string;
  availabilityId: string;
  /** What screen readers announce, e.g. "Delete Monday 09:00–17:00". */
  label: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    setError(null);

    startTransition(async () => {
      const result = await deleteAvailabilityAction(businessId, availabilityId);
      if (!result.ok) {
        setError(result.message ?? "Something went wrong. Please try again.");
      }
    });
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-label={label}
        className={`${secondaryButton} !px-3 !py-1.5 text-sm`}
      >
        {pending ? "Removing…" : "Remove"}
      </button>
      {error ? (
        <span role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </span>
      ) : null}
    </span>
  );
}
