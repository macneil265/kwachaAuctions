import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/auctions", "/auctions/*", "/auth", "/sell"],
        disallow: ["/admin", "/ops"],
      },
    ],
  };
}

