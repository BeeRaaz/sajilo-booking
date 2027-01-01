import { formatDuration } from "@/lib/dashboard/format";

type Service = {
  id: string;
  name: string;
  description: string | null;
  duration: number;
  price: string;
};

type Props = {
  services: Service[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

/** The services a client can book, as big tappable choices. */
export function ServicePicker({ services, selectedId, onSelect }: Props) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-lg font-semibold">Choose a service</legend>

      {services.map((service) => (
        <label key={service.id} className="block cursor-pointer">
          <input
            type="radio"
            name="service"
            value={service.id}
            checked={service.id === selectedId}
            onChange={() => onSelect(service.id)}
            className="peer sr-only"
          />
          <span className="block rounded-xl border border-zinc-300 p-4 peer-checked:border-zinc-900 peer-checked:ring-2 peer-checked:ring-zinc-900 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-zinc-900 dark:border-zinc-700 dark:peer-checked:border-zinc-100 dark:peer-checked:ring-zinc-100 dark:peer-focus-visible:outline-zinc-100">
            <span className="flex items-start justify-between gap-3">
              <span className="font-medium">{service.name}</span>
              <span className="shrink-0 text-sm text-zinc-600 dark:text-zinc-400">
                {formatDuration(service.duration)} · {service.price}
              </span>
            </span>
            {service.description ? (
              <span className="mt-1 block text-sm text-zinc-600 dark:text-zinc-400">
                {service.description}
              </span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
