type Job = { name: string; conclusion: string };

const MUST_RUN = ["app-deploy / deploy", "redirect-deploy / deploy", "smoke"];

export const deployFailed = (jobs: Job[]) =>
  jobs.some((job) => !["success", "skipped"].includes(job.conclusion)) ||
  MUST_RUN.some(
    (name) =>
      !jobs.some((job) => job.name === name && job.conclusion === "success"),
  );
