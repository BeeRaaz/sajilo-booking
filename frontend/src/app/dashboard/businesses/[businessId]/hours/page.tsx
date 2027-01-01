import type { Metadata } from "next";

import { AvailabilityForm } from "@/components/dashboard/availability-form";
import { DeleteWindowButton } from "@/components/dashboard/delete-window-button";
import { mutedText, panel } from "@/components/ui/styles";
import { requireUser } from "@/lib/auth/dal";
import { getBusiness, listAvailability } from "@/lib/dashboard/data";
import { dayLabel, formatClock } from "@/lib/dashboard/format";
import { WEEKDAYS } from "@/lib/dashboard/schemas";

export const metadata: Metadata = { title: "Hours" };

export default async function HoursPage({
  params,
}: PageProps<"/dashboard/businesses/[businessId]/hours">) {
  await requireUser();
  const { businessId } = await params;
  const [business, windows] = await Promise.all([
    getBusiness(businessId),
    listAvailability(businessId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <p className={mutedText}>
        When clients can book you, in {business.timezone} time. A day can have
        several windows, like a morning and an afternoon, and a day with none is
        closed.
      </p>

      <ul className="flex flex-col gap-2">
        {WEEKDAYS.map((day) => {
          const today = windows.filter((window) => window.day_of_week === day);

          return (
            <li
              key={day}
              className={`${panel} flex flex-wrap items-start justify-between gap-3 !py-3`}
            >
              <span className="w-28 font-medium">{dayLabel(day)}</span>

              {today.length === 0 ? (
                <span className={`flex-1 ${mutedText}`}>Closed</span>
              ) : (
                <ul className="flex flex-1 flex-col gap-2">
                  {today.map((window) => {
                    const range = `${formatClock(window.start_time)}–${formatClock(window.end_time)}`;

                    return (
                      <li
                        key={window.id}
                        className="flex items-center justify-between gap-3"
                      >
                        <span>{range}</span>
                        <DeleteWindowButton
                          businessId={business.id}
                          availabilityId={window.id}
                          label={`Remove ${dayLabel(day)} ${range}`}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <div className={panel}>
        <h2 className="mb-4 text-lg font-semibold">Add opening hours</h2>
        <AvailabilityForm businessId={business.id} />
      </div>
    </div>
  );
}
