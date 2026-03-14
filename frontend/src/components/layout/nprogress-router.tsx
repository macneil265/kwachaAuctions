"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { startProgress, stopProgress } from "@/lib/nprogress";

export function NProgressRouter() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    startProgress();
    const timeout = setTimeout(() => {
      stopProgress();
    }, 400);
    return () => {
      clearTimeout(timeout);
    };
  }, [pathname, searchParams]);

  return null;
}

