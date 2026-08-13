import { NextResponse } from "next/server";

import { APK_BUILD, APK_VERSION } from "../../../../../lib/download";

// Minimum-supported-version gate. The mobile app calls this on launch; if its
// build number is below `min_supported_build`, it shows an "update required"
// screen instead of silently breaking against a newer backend. Values come from
// env so they can be bumped without a code deploy.
export const dynamic = "force-dynamic";

function asInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) ? n : fallback;
}

export async function GET() {
  return NextResponse.json({
    min_supported_build: asInt(process.env.MIN_SUPPORTED_BUILD, 1),
    min_supported_version: process.env.MIN_SUPPORTED_VERSION ?? "0.1.0",
    latest_version: process.env.LATEST_APP_VERSION ?? APK_VERSION.replace(/\s+beta$/i, ""),
    latest_build: asInt(process.env.LATEST_APP_BUILD, APK_BUILD),
  });
}
