import { describe, expect, it } from "vitest";

import { GET } from "../src/app/api/v1/app/version/route";
import { APK_BUILD, APK_VERSION } from "../src/lib/download";

describe("GET /api/v1/app/version", () => {
  it("defaults latest metadata to the published APK", async () => {
    const response = await GET();

    expect(await response.json()).toMatchObject({
      latest_build: APK_BUILD,
      latest_version: APK_VERSION.replace(/\s+beta$/i, ""),
    });
  });
});
