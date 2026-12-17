import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fcmConfigured, sendDevicePush } from "./fcm";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const SERVICE_ACCOUNT = {
  project_id: "sky-concierge-test",
  client_email: "push@sky-concierge-test.iam.gserviceaccount.com",
  private_key: privateKey,
};

function accountEnv() {
  return JSON.stringify(SERVICE_ACCOUNT);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sendDevicePush", () => {
  it("does nothing when no service account is configured", async () => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", "");
    expect(fcmConfigured()).toBe(false);
    const fetcher = vi.fn();
    await sendDevicePush(
      "device-token",
      { title: "t", body: "b" },
      { fetcher: fetcher as unknown as typeof fetch },
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("signs in with the service account and sends to the alerts channel", async () => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", accountEnv());
    expect(fcmConfigured()).toBe(true);

    const calls: { url: string; init?: RequestInit }[] = [];
    const fetcher = (async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const href = String(url);
      calls.push({ url: href, init });
      if (href.includes("oauth2.googleapis.com")) {
        return Response.json({ access_token: "test-access", expires_in: 3600 });
      }
      return Response.json({ name: "projects/sky-concierge-test/messages/1" });
    }) as unknown as typeof fetch;

    await sendDevicePush(
      "device-token",
      {
        title: "ISS pass in ~30 min",
        body: "Look SW.",
        data: { event: "iss" },
      },
      { fetcher },
    );

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("oauth2.googleapis.com/token");
    expect(String(calls[0].init?.body)).toContain("grant_type=");
    expect(calls[1].url).toBe(
      "https://fcm.googleapis.com/v1/projects/sky-concierge-test/messages:send",
    );
    const headers = calls[1].init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-access");
    const payload = JSON.parse(String(calls[1].init?.body));
    expect(payload.message.token).toBe("device-token");
    expect(payload.message.notification.title).toBe("ISS pass in ~30 min");
    expect(payload.message.data).toEqual({ event: "iss" });
    expect(payload.message.android.notification.channel_id).toBe("alerts");
  });

  it("marks a dead token as unregistered", async () => {
    vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", accountEnv());
    const fetcher = (async (url: string | URL | Request) => {
      if (String(url).includes("oauth2.googleapis.com")) {
        return Response.json({ access_token: "test-access", expires_in: 3600 });
      }
      return new Response(
        JSON.stringify({
          error: {
            code: 404,
            message: "Requested entity was not found.",
            details: [{ errorCode: "UNREGISTERED" }],
          },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    await expect(
      sendDevicePush("dead-token", { title: "t", body: "b" }, { fetcher }),
    ).rejects.toMatchObject({ statusCode: 404, unregistered: true });
  });
});
