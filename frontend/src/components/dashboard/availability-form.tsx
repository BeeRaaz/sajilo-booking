"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { applyFormResult } from "@/components/form/apply-result";
import { SelectField } from "@/components/form/select-field";
import { SubmitButton } from "@/components/form/submit-button";
import { TextField } from "@/components/form/text-field";
import { errorBox } from "@/components/ui/styles";
import { createAvailabilityAction } from "@/lib/dashboard/actions";
import { dayLabel } from "@/lib/dashboard/format";
import {
  availabilitySchema,
  WEEKDAYS,
  type AvailabilityValues,
} from "@/lib/dashboard/schemas";

const FIELDS = ["day_of_week", "start_time", "end_time"] as const;

/** Adds one opening window. The list above it updates when it is saved. */
export function AvailabilityForm({ businessId }: { businessId: string }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    formState: { errors },
  } = useForm<AvailabilityValues>({
    resolver: zodResolver(availabilitySchema),
    defaultValues: {
      day_of_week: "monday",
      start_time: "09:00",
      end_time: "17:00",
    },
  });

  const onSubmit = handleSubmit(() => {
    setFormError(null);
    const values = getValues();

    startTransition(async () => {
      const result = await createAvailabilityAction(businessId, values);
      if (result.ok) return;
      setFormError(applyFormResult(result, setError, FIELDS));
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError ? (
        <p role="alert" className={errorBox}>
          {formError}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          label="Day"
          error={errors.day_of_week?.message}
          {...register("day_of_week")}
        >
          {WEEKDAYS.map((day) => (
            <option key={day} value={day}>
              {dayLabel(day)}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Opens"
          type="time"
          step={60}
          error={errors.start_time?.message}
          {...register("start_time")}
        />
        <TextField
          label="Closes"
          type="time"
          step={60}
          error={errors.end_time?.message}
          {...register("end_time")}
        />
      </div>

      <SubmitButton pending={pending}>
        {pending ? "Adding…" : "Add hours"}
      </SubmitButton>
    </form>
  );
}
