"use client";

import { Toaster } from "sonner";

export function AppToaster() {
  return (
    <Toaster
      theme="light"
      position="top-right"
      closeButton
      expand={false}
      richColors
      duration={5000}
    />
  );
}
