import { db } from "@/lib/prisma";
import { type ConnectionStatus, READ_ACTIONS } from "@/scripts/read-only";
import {
  type Change,
  LEDGER_COLLECTION,
  type LoadedTask,
} from "@/scripts/release-tasks";

const ANY_COLLECTION_ACTION = "createIndex";

const CHANGE_ACTIONS: Record<Change, string> = {
  "creates an index": "createIndex",
  "updates documents": "update",
};

/** The actions beyond reading that the tasks' user needs, per collection. */
export function neededActions(tasks: LoadedTask[]): Record<string, string[]> {
  const needed: Record<string, Set<string>> = {
    [LEDGER_COLLECTION]: new Set(["insert"]),
  };
  for (const { task } of tasks) {
    for (const collection of task.writes) {
      needed[collection] ??= new Set();
      needed[collection].add(CHANGE_ACTIONS[task.change]);
    }
  }
  return Object.fromEntries(
    Object.entries(needed).map(([collection, actions]) => [
      collection,
      [...actions].sort(),
    ]),
  );
}

/**
 * Names each privilege of the release tasks' database user beyond reading,
 * creating indexes anywhere in `database`, and the `needed` actions on their
 * collections of `database`.
 */
export function excessPrivileges(
  status: ConnectionStatus,
  database: string,
  needed: Record<string, string[]>,
): string[] {
  const info = status.authInfo;
  if (!info?.authenticatedUsers?.length) return ["<no authenticated user>"];
  const allowed = (resource: Record<string, unknown>) => {
    const keys = Object.keys(resource).sort().join(",");
    if (keys !== "collection,db" || resource.db !== database) return [];
    if (resource.collection === "") return [ANY_COLLECTION_ACTION];
    return Object.hasOwn(needed, String(resource.collection))
      ? needed[String(resource.collection)]
      : [];
  };
  return (info.authenticatedUserPrivileges ?? []).flatMap(
    ({ resource, actions }) => {
      const extra = allowed(resource);
      return actions
        .filter(
          (action) => !READ_ACTIONS.has(action) && !extra.includes(action),
        )
        .map((action) => `${action} on ${JSON.stringify(resource)}`);
    },
  );
}

export async function assertTaskPrivileges(tasks: LoadedTask[]) {
  const status = (await db.$runCommandRaw({
    connectionStatus: 1,
    showPrivileges: true,
  })) as ConnectionStatus;
  const { db: database } = (await db.$runCommandRaw({ dbStats: 1 })) as {
    db: string;
  };
  const excess = excessPrivileges(status, database, neededActions(tasks));
  if (excess.length > 0) {
    throw new Error(
      `The release tasks' database user may do more than the tasks need: ${excess.join("; ")}. Give it only the read role and the release-tasks role that docs/engineering/releasing.md describes.`,
    );
  }
}
