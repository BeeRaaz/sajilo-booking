"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { applyFormResult } from "@/components/form/apply-result";
import { CheckboxField } from "@/components/form/checkbox-field";
import { SubmitButton } from "@/components/form/submit-button";
import { TextAreaField } from "@/components/form/textarea-field";
import { TextField } from "@/components/form/text-field";
import { errorBox, successBox } from "@/components/ui/styles";
import {
  createServiceAction,
  updateServiceAction,
} from "@/lib/dashboard/actions";
import {
  serviceEditSchema,
  type ServiceEditParsed,
  type ServiceEditValues,
} from "@/lib/dashboard/schemas";

const FIELDS = [
  "name",
  "description",
  "duration",
  "price",
  "is_active",
] as const;

type Props = {
  businessId: string;
  /** Set to edit that service; leave out to add a new one. */
  serviceId?: string;
  defaults?: ServiceEditValues;
};

export function ServiceForm({ businessId, serviceId, defaults }: Props) {
  const editing = serviceId !== undefined;
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    formState: { errors },
  } = useForm<ServiceEditValues, unknown, ServiceEditParsed>({
    // New services are always on (the default below); the switch only exists
    // when editing, and the create action ignores it anyway.
    resolver: zodResolver(serviceEditSchema),
    defaultValues: defaults ?? {
      name: "",
      description: "",
      duration: "",
      price: "",
      is_active: true,
    },
  });

  const onSubmit = handleSubmit(() => {
    // The text as typed: the server turns it into numbers itself, so there is
    // one place that decides what a valid duration is.
    const values = getValues();
    setFormError(null);
    setSaved(false);

    startTransition(async () => {
      // Creating redirects on success, so it only ever returns a failure.
      const result = editing
        ? await updateServiceAction(businessId, serviceId, values)
        : await createServiceAction(businessId, values);

      if (result.ok) {
        setSaved(true);
        return;
      }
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
      {saved ? (
        <p role="status" className={successBox}>
          Changes saved.
        </p>
      ) : null}

      <TextField
        label="Service name"
        placeholder="Haircut"
        error={errors.name?.message}
        {...register("name")}
      />
      <TextAreaField
        label="Description (optional)"
        hint="Shown to clients when they choose a service."
        error={errors.description?.message}
        {...register("description")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Length (minutes)"
          inputMode="numeric"
          autoComplete="off"
          placeholder="30"
          error={errors.duration?.message}
          {...register("duration")}
        />
        <TextField
          label="Price"
          inputMode="decimal"
          autoComplete="off"
          placeholder="10.00"
          hint="Use 0 for a free service."
          error={errors.price?.message}
          {...register("price")}
        />
      </div>

      {editing ? (
        <CheckboxField
          label="Offered to clients"
          hint="Turn off to hide this service from your booking page without deleting it."
          {...register("is_active")}
        />
      ) : null}

      <SubmitButton pending={pending}>
        {pending ? "Saving…" : editing ? "Save changes" : "Add service"}
      </SubmitButton>
    </form>
  );
}
