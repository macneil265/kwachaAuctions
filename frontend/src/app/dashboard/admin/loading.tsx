"use client";

import { AdminLoadingSpinner } from "@/components/ui/spinners";

export default function Loading() {
  return (
    <section className="flex min-h-screen items-center justify-center bg-[var(--bg-subtle)] px-4">
      <AdminLoadingSpinner />
    </section>
  );
}
