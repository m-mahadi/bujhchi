import type { MetadataRoute } from "next";

// Public marketing pages are crawlable; the product and APIs are not.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/download"],
      disallow: ["/teacher/", "/student/", "/admin/", "/api/", "/login", "/signup/"],
    },
    sitemap: "https://bujhchi.com/sitemap.xml",
  };
}
