import { secondaryButton } from "@/components/ui/styles";
import type { Slot } from "@/lib/booking/api";
import { formatLongDate, formatSlotClock } from "@/lib/booking/dates";

export type SlotsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; slots: Slot[] }
  | { status: "error"; message: string };

type Props = {
  state: SlotsState;
  date: string;
  timeZone: string;
  selected: string | null;
  onSelect: (slot: Slot) => void;
  onRetry: () => void;
};

/** The free times on the chosen day, in the business's own time zone. */
export function SlotPicker({
  state,
  date,
  timeZone,
  selected,
  onSelect,
  onRetry,
}: Props) {
  if (state.status === "idle") return null;

  if (state.status === "loading") {
    return (
      <p role="status" className="text-zinc-600 dark:text-zinc-400">
        Loading free times…
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p
          role="alert"
          className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
        >
          {state.message}
        </p>
        <button type="button" onClick={onRetry} className={secondaryButton}>
          Try again
        </button>
      </div>
    );
  }

  if (state.slots.length === 0) {
    return (
      <p role="status" className="text-zinc-600 dark:text-zinc-400">
        No free times on {formatLongDate(date)}. Please try another day.
      </p>
    );
  }

  return (
    <div
      role="group"
      aria-label={`Free times on ${formatLongDate(date)}`}
      className="grid grid-cols-3 gap-2 sm:grid-cols-4"
    >
      {state.slots.map((slot) => {
        const chosen = slot.starts_at === selected;

        return (
          <button
            key={slot.starts_at}
            type="button"
            aria-pressed={chosen}
            onClick={() => onSelect(slot)}
            className={`min-h-11 rounded-md border px-2 py-2 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100 ${
              chosen
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            }`}
          >
            {formatSlotClock(slot.starts_at, timeZone)}
          </button>
        );
      })}
    </div>
  );
}
