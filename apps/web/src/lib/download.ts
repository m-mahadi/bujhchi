// Single source of truth for the Android app download.
//
// The APK is ~90MB — too big to commit to git or fit free-tier Supabase
// Storage (50MB cap). It lives in Vercel Blob (store bujhchi-downloads,
// linked to this project): CDN-served with Accept-Ranges so interrupted
// downloads RESUME — GitHub Releases' signed-URL redirect chain broke
// mid-download on slow connections. Upload a new version with
// `vercel blob put <apk> --pathname bujhchi-vX.Y.Z.apk --access public`
// and bump this constant (GitHub Releases stays as an archive mirror).
export const APK_URL =
  process.env.APK_DOWNLOAD_URL ??
  "https://f7o92yrj9n4sm8y3.public.blob.vercel-storage.com/bujhchi-v0.2.5.apk";

export const APK_VERSION = process.env.APK_VERSION ?? "0.2.5 beta";
export const APK_BUILD = 8;
