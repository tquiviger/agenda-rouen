/**
 * Called daily by Vercel Cron (see vercel.json). Triggers a production redeploy, whose build
 * re-scrapes every source. If that build fails, the previous deployment stays live.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  const hookUrl = process.env.DEPLOY_HOOK_URL;
  if (!secret || !hookUrl) {
    return Response.json({ error: "CRON_SECRET or DEPLOY_HOOK_URL not configured" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await fetch(hookUrl, { method: "POST" });
  return Response.json({ deployHookStatus: res.status }, { status: res.ok ? 200 : 502 });
}
