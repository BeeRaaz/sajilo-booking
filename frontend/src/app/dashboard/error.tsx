"use client";

import { ErrorView } from "@/components/ui/error-view";

export default function DashboardError({ retry }: { retry: () => void }) {
  return (
    <ErrorView
      message="We could not load this page. Your changes, if any, were not lost. Try again in a moment."
      retry={retry}
    />
  );
}
