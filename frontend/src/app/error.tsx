"use client";

import { ErrorView } from "@/components/ui/error-view";

// Anything outside the dashboard and the booking page (login, signup, ...).
export default function RootError({ retry }: { retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col justify-center px-4">
      <ErrorView
        message="We could not load this page. Please try again in a moment."
        retry={retry}
      />
    </main>
  );
}
