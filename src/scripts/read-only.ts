import { db } from "@/lib/prisma";

export const READ_ACTIONS = new Set([
  "changeStream",
  "collStats",
  "dbHash",
  "dbStats",
  "find",
  "killCursors",
  "listCollections",
  "listDatabases",
  "listIndexes",
  "listSearchIndexes",
  "performRawDataOperations",
  "planCacheRead",
]);

export type Privilege = {
  resource: Record<string, unknown>;
  actions: string[];
};

export type ConnectionStatus = {
  authInfo?: {
    authenticatedUsers?: { user: string; db: string }[];
    authenticatedUserPrivileges?: Privilege[];
  };
};

export function nonReadActions(status: ConnectionStatus): string[] {
  const info = status.authInfo;
  if (!info?.authenticatedUsers?.length) return ["<no authenticated user>"];
  const actions = (info.authenticatedUserPrivileges ?? []).flatMap(
    (privilege) => privilege.actions,
  );
  return [...new Set(actions.filter((action) => !READ_ACTIONS.has(action)))];
}

export async function assertReadOnly() {
  const status = (await db.$runCommandRaw({
    connectionStatus: 1,
    showPrivileges: true,
  })) as ConnectionStatus;
  const actions = nonReadActions(status);
  if (actions.length > 0) {
    throw new Error(
      `The release job's database user may do more than read: ${actions.join(", ")}. Give it only the read role on the app database.`,
    );
  }
}
