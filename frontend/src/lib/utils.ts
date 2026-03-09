import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function resolveAuctionImage(images?: string[]): string {
  const candidate = images?.[0]?.trim();
  if (!candidate) return "/image.jpg";

  if (candidate.startsWith("/")) return candidate;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const unsupportedHost = host.includes("example.com");
    const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
    if (isHttp && !unsupportedHost) {
      return candidate;
    }
  } catch {
    return "/image.jpg";
  }

  return "/image.jpg";
}
