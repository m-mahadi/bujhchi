import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://bujhchi.com", changeFrequency: "weekly", priority: 1 },
    { url: "https://bujhchi.com/download", changeFrequency: "monthly", priority: 0.8 },
  ];
}
