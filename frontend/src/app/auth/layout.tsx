import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in or register | KwachaAuctions",
  description: "Create a KwachaAuctions account or sign in to access live bidding, selling tools, and your auction dashboard.",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}

