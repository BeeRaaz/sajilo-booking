"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Tab = { href: string; label: string };

/** Links between the sections of one business, with the current one marked. */
export function TabNav({ tabs, label }: { tabs: Tab[]; label: string }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label={label}
      className="border-b border-zinc-200 dark:border-zinc-800"
    >
      <ul className="-mb-px flex gap-6">
        {tabs.map((tab) => {
          // The first tab is the section's root, so it must match exactly.
          const current =
            tab === tabs[0]
              ? pathname === tab.href
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);

          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={`inline-block border-b-2 py-2 text-sm font-medium ${
                  current
                    ? "border-zinc-900 dark:border-zinc-100"
                    : "border-transparent text-zinc-600 hover:border-zinc-300 dark:text-zinc-400"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
