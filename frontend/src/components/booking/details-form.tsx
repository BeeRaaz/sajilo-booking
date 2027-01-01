"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { applyFormResult } from "@/components/form/apply-result";
import { SubmitButton } from "@/components/form/submit-button";
import { TextField } from "@/components/form/text-field";
import { errorBox } from "@/components/ui/styles";
import { createBooking, type Booking } from "@/lib/booking/api";
import { clientSchema, type ClientValues } from "@/lib/booking/schemas";

const FIELDS = ["first_name", "last_name", "email", "phone"] as const;

type Props = {
  slug: string;
  serviceId: string;
  startsAt: string;
  onBooked: (booking: Booking) => void;
  /** Someone else got this time first. */
  onTaken: (message: string) => void;
};

/** Who is booking. Sending it is the moment the time is actually reserved. */
export function DetailsForm({
  slug,
  serviceId,
  startsAt,
  onBooked,
  onTaken,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ClientValues>({ resolver: zodResolver(clientSchema) });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);

    startTransition(async () => {
      const result = await createBooking(slug, serviceId, startsAt, values);

      if (result.ok) {
        onBooked(result.booking);
        return;
      }
      if (result.reason === "taken") {
        onTaken(result.message);
        return;
      }

      setFormError(
        applyFormResult(
          {
            ok: false,
            message: result.message,
            fieldErrors: result.fieldErrors,
          },
          setError,
          FIELDS,
        ),
      );
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError ? (
        <p role="alert" className={errorBox}>
          {formError}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="First name"
          autoComplete="given-name"
          error={errors.first_name?.message}
          {...register("first_name")}
        />
        <TextField
          label="Last name"
          autoComplete="family-name"
          error={errors.last_name?.message}
          {...register("last_name")}
        />
      </div>
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register("email")}
      />
      <TextField
        label="Phone"
        type="tel"
        autoComplete="tel"
        hint="So the business can reach you about your booking."
        error={errors.phone?.message}
        {...register("phone")}
      />

      <SubmitButton pending={pending}>
        {pending ? "Booking…" : "Book this time"}
      </SubmitButton>
    </form>
  );
}
