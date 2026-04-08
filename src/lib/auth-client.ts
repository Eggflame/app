import { apiKeyClient } from "@better-auth/api-key/client";
import {
  adminClient,
  inferOrgAdditionalFields,
  magicLinkClient,
  organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL,
  plugins: [
    adminClient(),
    organizationClient({ schema: inferOrgAdditionalFields() }),
    magicLinkClient(),
    apiKeyClient(),
  ],
});
