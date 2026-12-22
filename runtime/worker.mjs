import { createInterface } from "node:readline/promises";
import { createRegistry } from "../dist/project.cjs";
import { coordinator } from "./coordination.mjs";
import { isolatedChange } from "./isolated.mjs";

const [folder, path, ...argv] = process.argv.slice(2);
if (!folder || !path || !argv.length || !process.stdin.isTTY)
  throw Error(
    "Use a terminal with <app-folder> <indexed-file> <worker> [args...]",
  );
const registry = createRegistry();
function value(r) {
  if (!r.ok) throw Error(r.error.message);
  return r.value;
}
try {
  const projects = value(
    await registry.port.discover(value(await registry.grant(folder))),
  );
  if (projects.length !== 1) throw Error("Choose a single application folder");
  const [{ id }] = projects;
  value(await registry.port.selectWorkspace(id));
  const result = await isolatedChange(
    coordinator(registry, () => id),
    path,
    argv,
    async (review) => {
      console.log(
        JSON.stringify(review, null, 2).replace(
          /[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,
          "?",
        ),
      );
      const prompt = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        return (
          (await prompt.question(
            "This source may execute locally. Type APPLY to promote this file: ",
          )) === "APPLY"
        );
      } finally {
        prompt.close();
      }
    },
  );
  console.log(result);
} finally {
  await registry.shutdown();
}
