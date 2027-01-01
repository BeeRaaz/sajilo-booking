"use client";

import { useState, useTransition } from "react";

import { dangerButton, errorBox } from "@/components/ui/styles";
import type { FormResult } from "@/lib/auth/schemas";

type Props = {
  /** What the closed control says, e.g. "Delete this service". */
  summary: string;
  /** What will happen; shown before the final button. */
  warning: string;
  confirmLabel: string;
  /** A Server Action that deletes it (and redirects when it worked). */
  action: () => Promise<FormResult>;
};

/**
 * A delete that takes two deliberate steps, so it cannot happen by accident:
 * open the panel, read what will happen, then confirm. It works as plain HTML
 * (a <details> element), with no extra scripting to open or close it.
 */
export function ConfirmDelete({
  summary,
  warning,
  confirmLabel,
  action,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onConfirm() {
    setError(null);

    startTransition(async () => {
      // On success the action redirects and this never returns.
      const result = await action();
      setError(result.message ?? "Something went wrong. Please try again.");
    });
  }

  return (
    <details className="rounded-md border border-red-200 p-4 dark:border-red-900">
      <summary className="cursor-pointer text-sm font-medium text-red-700 dark:text-red-400">
        {summary}
      </summary>

      <div className="mt-3 flex flex-col gap-3">
        <p className="text-sm">{warning}</p>
        {error ? (
          <p role="alert" className={errorBox}>
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className={`${dangerButton} self-start`}
        >
          {pending ? "Deleting…" : confirmLabel}
        </button>
      </div>
    </details>
  );
}
