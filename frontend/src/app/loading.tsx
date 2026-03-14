"use client";

import { AppLoadingSpinner } from "@/components/ui/spinners";

export default function Loading() {
  return (
    <section className="flex min-h-screen items-center justify-center bg-[var(--app-bg)] px-4">
      <AppLoadingSpinner />
    </section>
  );
}
