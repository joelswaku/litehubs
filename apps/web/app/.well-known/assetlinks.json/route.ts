/**
 * Android: lets checkpoint tags and QR codes open in the LiteHubs app.
 * Needs ANDROID_CERT_SHA256 (from `eas credentials` or Play Console → App
 * signing), several separated by commas.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  const body = fingerprints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.litehubs.app", sha256_cert_fingerprints: fingerprints } }]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
