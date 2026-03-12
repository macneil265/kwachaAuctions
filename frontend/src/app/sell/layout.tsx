import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create listing | KwachaAuctions",
  description: "Create a new auction listing on KwachaAuctions. Add photos, set pricing, and schedule your auction for buyers in Malawi.",
  alternates: {
    canonical: "/sell",
  },
};

export default function SellLayout({ children }: { children: React.ReactNode }) {
  return children;
}

