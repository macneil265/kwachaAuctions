import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin login | KwachaAuctions",
  description: "Secure admin access to configure auctions, review disputes, and manage users on KwachaAuctions.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}

