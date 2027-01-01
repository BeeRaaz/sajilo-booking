"use client";

import { useRef, useState } from "react";

import { DetailsForm } from "@/components/booking/details-form";
import { Confirmation } from "@/components/booking/confirmation";
import { ServicePicker } from "@/components/booking/service-picker";
import { SlotPicker, type SlotsState } from "@/components/booking/slot-picker";
import { TextField } from "@/components/form/text-field";
import { errorBox, panel } from "@/components/ui/styles";
import { loadSlots, type Booking, type Slot } from "@/lib/booking/api";
import {
  addDays,
  formatLongDate,
  formatSlotClock,
  isBookableDate,
  MAX_DAYS_AHEAD,
  todayIn,
} from "@/lib/booking/dates";
import type { components } from "@/lib/api/schema";

type Business = components["schemas"]["PublicBusinessRead"];

/**
 * The whole booking: service, day, time, details. Each step appears once the
 * one before it is done, and changing an earlier choice clears what depended
 * on it (a new day means a new list of times).
 */
export function BookingFlow({ business }: { business: Business }) {
  const { slug, timezone, services } = business;

  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<SlotsState>({ status: "idle" });
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [booked, setBooked] = useState<Booking | null>(null);

  // Answers can arrive out of order; only the latest question counts.
  const latest = useRef(0);

  const today = todayIn(timezone);
  const lastDay = addDays(today, MAX_DAYS_AHEAD);
  const service = services.find((s) => s.id === serviceId) ?? null;

  async function refreshSlots(forService: string | null, forDate: string) {
    const ask = ++latest.current;
    setSlot(null);

    if (!forService || !isBookableDate(forDate, todayIn(timezone))) {
      setSlots({ status: "idle" });
      return;
    }

    setSlots({ status: "loading" });
    const result = await loadSlots(slug, forService, forDate);
    if (ask !== latest.current) return;

    setSlots(
      result.ok
        ? { status: "ready", slots: result.slots }
        : { status: "error", message: result.message },
    );
  }

  function chooseService(id: string) {
    setServiceId(id);
    setNotice(null);
    void refreshSlots(id, date);
  }

  function chooseDate(value: string) {
    setDate(value);
    setNotice(null);
    void refreshSlots(serviceId, value);
  }

  function startOver() {
    latest.current++;
    setBooked(null);
    setSlot(null);
    setSlots({ status: "idle" });
    setDate("");
    setServiceId(null);
    setNotice(null);
  }

  if (booked && service) {
    return (
      <Confirmation
        booking={booked}
        businessName={business.name}
        serviceName={service.name}
        timeZone={timezone}
        onBookAnother={startOver}
      />
    );
  }

  const dateProblem =
    date && !isBookableDate(date, today)
      ? `Choose a day from ${formatLongDate(today)} to ${formatLongDate(lastDay)}.`
      : undefined;

  return (
    <div className="flex flex-col gap-8">
      {notice ? (
        <p role="alert" className={errorBox}>
          {notice}
        </p>
      ) : null}

      <ServicePicker
        services={services}
        selectedId={serviceId}
        onSelect={chooseService}
      />

      {service ? (
        <section aria-labelledby="day-heading" className="flex flex-col gap-3">
          <h2 id="day-heading" className="text-lg font-semibold">
            Pick a day
          </h2>
          <TextField
            name="day"
            label="Day"
            type="date"
            min={today}
            max={lastDay}
            value={date}
            onChange={(event) => chooseDate(event.target.value)}
            error={dateProblem}
            hint={`Times are in ${timezone} time.`}
          />
        </section>
      ) : null}

      {service && date && !dateProblem ? (
        <section aria-labelledby="time-heading" className="flex flex-col gap-3">
          <h2 id="time-heading" className="text-lg font-semibold">
            Pick a time
          </h2>
          <SlotPicker
            state={slots}
            date={date}
            timeZone={timezone}
            selected={slot?.starts_at ?? null}
            onSelect={(chosen) => {
              setSlot(chosen);
              setNotice(null);
            }}
            onRetry={() => void refreshSlots(serviceId, date)}
          />
        </section>
      ) : null}

      {service && slot ? (
        <section
          aria-labelledby="details-heading"
          className={`${panel} flex flex-col gap-4`}
        >
          <h2 id="details-heading" className="text-lg font-semibold">
            Your details
          </h2>
          <p className="text-zinc-600 dark:text-zinc-400">
            {service.name} on {formatLongDate(date)} at{" "}
            {formatSlotClock(slot.starts_at, timezone)}
          </p>
          <DetailsForm
            // A different time is a fresh booking: start the form clean.
            key={slot.starts_at}
            slug={slug}
            serviceId={service.id}
            startsAt={slot.starts_at}
            onBooked={setBooked}
            onTaken={(message) => {
              setNotice(message);
              void refreshSlots(serviceId, date);
            }}
          />
        </section>
      ) : null}
    </div>
  );
}
