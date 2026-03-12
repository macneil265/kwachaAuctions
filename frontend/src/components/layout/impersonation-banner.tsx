"use client";

import { useEffect, useState } from "react";

type ImpersonationUser = {
  id: string;
  email: string;
  name?: string | null;
};

export function ImpersonationBanner() {
  const [user, setUser] = useState<ImpersonationUser | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const token = window.localStorage.getItem("kwacha_impersonation_token");
    if (!token) {
      setUser(null);
      return;
    }
    const raw = window.localStorage.getItem("kwacha_impersonation_user");
    if (raw) {
      try {
        setUser(JSON.parse(raw) as ImpersonationUser);
        return;
      } catch {
        setUser({ id: "unknown", email: "unknown" });
        return;
      }
    }
    setUser({ id: "unknown", email: "unknown" });
  }, []);

  if (!user) return null;

  return (
    <div className="impersonation-banner">
      <span className="impersonation-banner__label">
        Viewing as {user.name || user.email}
      </span>
      <button
        type="button"
        className="impersonation-banner__button"
        onClick={() => {
          window.localStorage.removeItem("kwacha_impersonation_token");
          window.localStorage.removeItem("kwacha_impersonation_user");
          window.location.reload();
        }}
      >
        Stop viewing
      </button>
    </div>
  );
}
