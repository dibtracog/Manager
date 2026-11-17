// ──────────────────────────────────────────────────────────────────────────
// Vercel serverless function: POST /api/google-refresh
//
// Google Drive access tokens last ~1 hour and Supabase never renews them.
// At sign-in Google also issues a long-lived refresh token; exchanging it for
// a new access token needs the OAuth client secret, which must stay on the
// server. This function does only that exchange.
//
// Request:  Authorization: Bearer <Supabase access token>
//           { "refresh_token": "<Google refresh token>" }
// Response: 200 { access_token, expires_in }
//           400 { error: "invalid_grant" }  → renewal revoked/expired, sign in again
//           401 { error: "unauthorized" }   → not signed in to Supabase
//           500 { error: "not_configured" } → env vars missing
//
// Vercel environment variables:
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  (the client configured in Supabase → Auth → Google)
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (already set for the app)
// ──────────────────────────────────────────────────────────────────────────

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Core logic, separated from the HTTP wrapper so it can be unit tested. */
export async function refreshGoogleToken({ refreshToken, supabaseAccessToken, env, fetchImpl = fetch }) {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const supabaseKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!clientId || !clientSecret || !supabaseUrl || !supabaseKey) {
    return { status: 500, body: { error: 'not_configured' } };
  }
  if (!supabaseAccessToken) return { status: 401, body: { error: 'unauthorized' } };
  if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 2048) {
    return { status: 400, body: { error: 'bad_request' } };
  }

  // Only signed-in users of this app's Supabase project may use the secret.
  const userRes = await fetchImpl(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseAccessToken}` },
  });
  if (!userRes.ok) return { status: 401, body: { error: 'unauthorized' } };

  const googleRes = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const data = await googleRes.json().catch(() => ({}));

  if (googleRes.ok && data.access_token) {
    return {
      status: 200,
      body: { access_token: data.access_token, expires_in: Number(data.expires_in) || 3600 },
    };
  }
  if (data.error === 'invalid_grant') return { status: 400, body: { error: 'invalid_grant' } };
  return { status: 502, body: { error: 'google_error' } };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const auth = req.headers.authorization || '';
  const supabaseAccessToken = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  try {
    const result = await refreshGoogleToken({
      refreshToken: body?.refresh_token,
      supabaseAccessToken,
      env: process.env,
    });
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('google-refresh failed:', err?.message);
    return res.status(502).json({ error: 'upstream_failed' });
  }
}
