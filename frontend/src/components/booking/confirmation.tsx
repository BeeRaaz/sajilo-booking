import { primaryButton, panel } from "@/components/ui/styles";
import type { Booking } from "@/lib/booking/api";
import { formatBookingTime } from "@/lib/dashboard/format";

type Props = {
  booking: Booking;
  businessName: string;
  serviceName: string;
  timeZone: string;
  onBookAnother: () => void;
};

/** Shown in place of the form once the booking is made. */
export function Confirmation({
  booking,
  businessName,
  serviceName,
  timeZone,
  onBookAnother,
}: Props) {
  const when = formatBookingTime(booking.starts_at, booking.ends_at, timeZone);

  return (
    <div className={`${panel} flex flex-col gap-4`} role="status">
      <h2 className="text-xl font-semibold">Booking received</h2>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-zinc-600 dark:text-zinc-400">Service</dt>
        <dd className="font-medium">{serviceName}</dd>
        <dt className="text-zinc-600 dark:text-zinc-400">Date</dt>
        <dd className="font-medium">{when.date}</dd>
        <dt className="text-zinc-600 dark:text-zinc-400">Time</dt>
        <dd className="font-medium">{when.time}</dd>
        <dt className="text-zinc-600 dark:text-zinc-400">Name</dt>
        <dd className="font-medium">
          {booking.client_first_name} {booking.client_last_name}
        </dd>
      </dl>

      <p>
        {businessName} will confirm your booking. It is not final until they do,
        and they may contact you on {booking.client_phone}.
      </p>

      <button type="button" onClick={onBookAnother} className={primaryButton}>
        Book another time
      </button>
    </div>
  );
}
