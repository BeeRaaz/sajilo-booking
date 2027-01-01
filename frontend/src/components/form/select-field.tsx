import type { ComponentProps, ReactNode } from "react";

type Props = Omit<ComponentProps<"select">, "id" | "name"> & {
  name: string;
  label: string;
  error?: string;
  children: ReactNode;
};

/** A labelled dropdown, wired up for screen readers like the text field. */
export function SelectField({
  name,
  label,
  error,
  children,
  ...select
}: Props) {
  const id = `field-${name}`;
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/20 aria-[invalid=true]:border-red-600 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100 dark:focus:ring-zinc-100/20"
        {...select}
      >
        {children}
      </select>
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-sm text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
