"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { applyFormResult } from "@/components/form/apply-result";
import { SubmitButton } from "@/components/form/submit-button";
import { TextField } from "@/components/form/text-field";
import { errorBox, secondaryButton, successBox } from "@/components/ui/styles";
import {
  createBusinessAction,
  updateBusinessAction,
} from "@/lib/dashboard/actions";
import { businessSchema, type BusinessValues } from "@/lib/dashboard/schemas";

const TIME_ZONE_LIST = "time-zones";

type Props = {
  /** Every time zone name, for the suggestions list. */
  timeZones: string[];
  /** Set to edit that business; leave out to create a new one. */
  businessId?: string;
  defaults?: BusinessValues;
};

export function BusinessForm({ timeZones, businessId, defaults }: Props) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<BusinessValues>({
    resolver: zodResolver(businessSchema),
    defaultValues: defaults ?? { name: "", timezone: "" },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    setSaved(false);

    startTransition(async () => {
      // Creating redirects on success, so it only ever returns a failure.
      const result = businessId
        ? await updateBusinessAction(businessId, values)
        : await createBusinessAction(values);

      if (result.ok) {
        setSaved(true);
        return;
      }
      setFormError(applyFormResult(result, setError, ["name", "timezone"]));
    });
  });

  function useMyTimeZone() {
    setValue("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone, {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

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
        label="Business name"
        autoComplete="organization"
        error={errors.name?.message}
        {...register("name")}
      />

      <div className="flex flex-col gap-2">
        <TextField
          label="Time zone"
          list={TIME_ZONE_LIST}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Asia/Kathmandu"
          hint="Opening hours and booking times follow this zone."
          error={errors.timezone?.message}
          {...register("timezone")}
        />
        <datalist id={TIME_ZONE_LIST}>
          {timeZones.map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={useMyTimeZone}
          className={`${secondaryButton} self-start !py-1.5 text-sm`}
        >
          Use my time zone
        </button>
      </div>

      <SubmitButton pending={pending}>
        {pending ? "Saving…" : businessId ? "Save changes" : "Create business"}
      </SubmitButton>
    </form>
  );
}
