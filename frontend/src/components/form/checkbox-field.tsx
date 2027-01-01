import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<"input">, "id" | "name" | "type"> & {
  name: string;
  label: string;
  hint?: string;
};

export function CheckboxField({ name, label, hint, ...input }: Props) {
  const id = `field-${name}`;
  const hintId = `${id}-hint`;

  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        name={name}
        type="checkbox"
        aria-describedby={hint ? hintId : undefined}
        className="mt-1 size-4"
        {...input}
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {hint ? (
          <p id={hintId} className="text-sm text-zinc-600 dark:text-zinc-400">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
