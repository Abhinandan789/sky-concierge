import { createSign } from "node:crypto";

/**
 * Sends push notifications to the Android app through Firebase Cloud
 * Messaging (FCM HTTP v1), using a Firebase service account. No SDK: the
 * OAuth token is signed here with node:crypto and cached until it expires.
 *
 * Configure with FCM_SERVICE_ACCOUNT_JSON — the full service account key
 * JSON, raw or base64. Without it every send is a no-op, so the alert engine
 * still works with zero push config (same as web push without VAPID keys).
 */

export interface DevicePushPayload {
  title: string;
  body: string;
  /** Extra string data delivered to the app, e.g. { event: "iss" }. */
  data?: Record<string, string>;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface CachedToken {
  email: string;
  token: string;
  expiresAt: number;
}

const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

let cachedToken: CachedToken | null = null;

/** True when a Firebase service account is configured. */
export function fcmConfigured(): boolean {
  return Boolean(process.env.FCM_SERVICE_ACCOUNT_JSON?.trim());
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) {
    return null;
  }
  const text = raw.startsWith("{")
    ? raw
    : Buffer.from(raw, "base64").toString("utf8");
  const parsed = JSON.parse(text) as Partial<ServiceAccount>;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error(
      "FCM_SERVICE_ACCOUNT_JSON is not a valid Firebase service account key.",
    );
  }
  return parsed as ServiceAccount;
}

function base64Url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

async function accessToken(
  account: ServiceAccount,
  fetcher: typeof fetch,
): Promise<string> {
  if (
    cachedToken &&
    cachedToken.email === account.client_email &&
    cachedToken.expiresAt > Date.now() + 60_000
  ) {
    return cachedToken.token;
  }

  const tokenUri = account.token_uri ?? GOOGLE_TOKEN_URI;
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: FCM_SCOPE,
      aud: tokenUri,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(account.private_key).toString("base64url");
  const assertion = `${header}.${claims}.${signature}`;

  const response = await fetcher(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `FCM OAuth token failed (HTTP ${response.status}): ${detail.slice(0, 200)}`,
    );
  }
  const body = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!body.access_token) {
    throw new Error("FCM OAuth token response has no access_token.");
  }
  cachedToken = {
    email: account.client_email,
    token: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return body.access_token;
}

/**
 * Send one notification to a device token. Throws when FCM rejects the send;
 * the error carries `unregistered: true` for a dead token (app uninstalled)
 * so the caller can disable that subscription instead of retrying forever.
 */
export async function sendDevicePush(
  token: string,
  payload: DevicePushPayload,
  options: { fetcher?: typeof fetch } = {},
): Promise<void> {
  const account = readServiceAccount();
  if (!account) {
    return; // push not configured
  }
  const fetcher = options.fetcher ?? fetch;
  const access = await accessToken(account, fetcher);

  const response = await fetcher(
    `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: payload.title, body: payload.body },
          data: payload.data ?? {},
          android: {
            priority: "high",
            notification: { channel_id: "alerts" },
          },
        },
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const error = new Error(
      `FCM send failed (HTTP ${response.status}): ${detail.slice(0, 200)}`,
    ) as Error & { statusCode?: number; unregistered?: boolean };
    error.statusCode = response.status;
    error.unregistered =
      response.status === 404 || detail.includes("UNREGISTERED");
    throw error;
  }
}
