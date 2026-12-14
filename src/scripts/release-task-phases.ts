import { logger } from "@/lib/logger";
import { assertReadOnly } from "@/scripts/read-only";
import {
  type LoadedTask,
  planDigest,
  planTasks,
  runTasks,
  withTaskDb,
} from "@/scripts/release-tasks";
import { assertTaskPrivileges } from "@/scripts/task-privileges";

/** The phase `tasks-plan`: a read-only dry run, logged with its digest. */
export async function tasksPlanPhase(tasks: LoadedTask[]) {
  await assertReadOnly();
  const planned = await withTaskDb((data) => planTasks(data, tasks));
  for (const { id, change, count } of planned) {
    logger.info({ task: id, change, count }, "Release task planned");
  }
  logger.info(
    {
      releasePlanDigest: planDigest(planned),
      releasePlanTasks: planned.map(({ id, change }) => ({ id, change })),
    },
    "Release plan",
  );
}

/** The phase `tasks-run`: checks the user's privileges, then runs the approved plan. */
export async function tasksRunPhase(tasks: LoadedTask[], digest: string) {
  await assertTaskPrivileges(tasks);
  const ran = await withTaskDb((data) => runTasks(data, tasks, digest));
  logger.info({ tasks: ran.length }, "Release tasks finished");
}
