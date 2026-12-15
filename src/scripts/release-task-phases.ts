import { logger } from "@/lib/logger";
import { assertReadOnly } from "@/scripts/read-only";
import {
  type LoadedTask,
  type PlannedTask,
  planDigest,
  planTasks,
  runTasks,
  withTaskDb,
} from "@/scripts/release-tasks";
import { assertTaskPrivileges } from "@/scripts/task-privileges";

/** The dry run of the phase `check`, logged with its digest and the number of tasks that would write. */
export async function tasksPlanPhase(tasks: LoadedTask[]) {
  await assertReadOnly();
  const planned = await withTaskDb((data) => planTasks(data, tasks));
  for (const { id, change, count } of planned) {
    logger.info({ task: id, change, count }, "Release task planned");
  }
  logger.info(releasePlan(planned), "Release plan");
}

/** The plan entry that the workflow reads: the digest stays in Cloud Logging, and GitHub gets only how many tasks would write. */
export const releasePlan = (planned: PlannedTask[]) => ({
  releasePlanDigest: planDigest(planned),
  releasePlanTasks: planned.map(({ id, change }) => ({ id, change })),
  releasePlanWrites: planned.filter(({ count }) => count > 0).length,
});

/** The phase `tasks-run`: checks the user's privileges, then runs the approved plan. */
export async function tasksRunPhase(tasks: LoadedTask[], digest: string) {
  await assertTaskPrivileges(tasks);
  const ran = await withTaskDb((data) => runTasks(data, tasks, digest));
  logger.info({ tasks: ran.length }, "Release tasks finished");
}
