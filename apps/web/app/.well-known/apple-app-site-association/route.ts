/**
 * iPhone: lets checkpoint tags and QR codes (litehubs.com/<org>/patrol-scan/…)
 * open in the LiteHubs app. Needs APPLE_TEAM_ID (Apple Developer → Membership).
 */
export const dynamic = "force-dynamic";

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  const body = team
    ? { applinks: { apps: [], details: [{ appIDs: [`${team}.com.litehubs.app`], components: [{ "/": "/*/patrol-scan/*" }] }] } }
    : { applinks: { apps: [], details: [] } };
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
