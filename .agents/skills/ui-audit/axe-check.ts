import { visit } from "../../../tests/sandbox/browser";
import { runFlow } from "../../../tests/sandbox/flow";

// Usage: pnpm exec tsx .agents/skills/ui-audit/axe-check.ts <out dir> <persona> <route>...
// Needs a running sandbox (`pnpm sandbox start`).
const AXE = "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js";

const main = async () => {
  const [out, persona, ...routes] = process.argv.slice(2);
  await runFlow({ name: `axe-${persona}`, out, persona }, async ({ page }) => {
    for (const route of routes) {
      await visit(page, route);
      await page.addScriptTag({ url: AXE });
      const violations = await page.evaluate(async () => {
        // @ts-expect-error axe is loaded by the script tag (#886)
        const result = await window.axe.run();
        return result.violations.map(
          (v: { id: string; impact: string; nodes: { target: string[] }[] }) =>
            `${v.impact} ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        );
      });
      console.log(`== ${route}: ${violations.length} violations`);
      for (const v of violations) console.log(`  ${v}`);
    }
  });
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
