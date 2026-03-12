"use client";

import { useEffect } from "react";

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.body.classList.add("admin-app");
    return () => {
      document.body.classList.remove("admin-app");
    };
  }, []);

  return children;
}
