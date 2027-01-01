import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

import type { FormResult } from "@/lib/auth/schemas";

/**
 * Show a Server Action's refusal on the form: messages about a field go under
 * that field, everything else (including a field this form does not have)
 * goes in the form-level message. Returns that form-level message, if any.
 */
export function applyFormResult<T extends FieldValues>(
  result: FormResult,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  const leftovers: string[] = [];

  for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
    if (!message) continue;

    if ((fields as readonly string[]).includes(field)) {
      setError(
        field as Path<T>,
        { type: "server", message },
        { shouldFocus: true },
      );
    } else {
      leftovers.push(message);
    }
  }

  if (result.message) leftovers.push(result.message);
  return leftovers[0] ?? null;
}
