import { BASE_URL, WORKER_HEADERS } from "../setup/sandbox";
import { cookieHeader, parseSetCookie, type SessionCookie } from "./auth";
import { seedOrganizationMember } from "./seed";

export function postAuth(
  path: string,
  cookies: SessionCookie[],
  body: Record<string, unknown>,
): Promise<Response> {
  return fetch(`${BASE_URL}/api/auth${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE_URL,
      ...WORKER_HEADERS,
      cookie: cookieHeader(cookies),
    },
    body: JSON.stringify(body),
  });
}

export async function impersonate(
  adminCookies: SessionCookie[],
  userId: string,
): Promise<SessionCookie[]> {
  const response = await postAuth("/admin/impersonate-user", adminCookies, {
    userId,
  });

  if (!response.ok) {
    throw new Error(
      `Impersonation failed with ${response.status}: ${await response.text()}`,
    );
  }

  return response.headers
    .getSetCookie()
    .map(parseSetCookie)
    .filter(
      (cookie) =>
        cookie.value.length > 0 && !cookie.name.endsWith("admin_session"),
    );
}

export function requestApiKey(
  cookies: SessionCookie[],
  organizationId: string,
): Promise<Response> {
  return postAuth("/api-key/create", cookies, { organizationId });
}

export async function createApiKey(
  cookies: SessionCookie[],
  organizationId: string,
): Promise<{ id: string; key: string }> {
  const response = await requestApiKey(cookies, organizationId);

  if (!response.ok) {
    throw new Error(
      `API key creation failed with ${response.status}: ${await response.text()}`,
    );
  }

  const { id, key } = await response.json();
  return { id, key };
}

export function revokeApiKey(
  cookies: SessionCookie[],
  keyId: string,
): Promise<Response> {
  return postAuth("/api-key/delete", cookies, { keyId });
}

export function bearer(key: string): { authorization: string } {
  return { authorization: `Bearer ${key}` };
}

export async function seedOrganizationApiKey(
  adminCookies: SessionCookie[],
  organizationId: string,
): Promise<string> {
  const owner = await seedOrganizationMember(organizationId, "owner");
  const cookies = await impersonate(adminCookies, owner.userId);
  const { key } = await createApiKey(cookies, organizationId);
  return key;
}
