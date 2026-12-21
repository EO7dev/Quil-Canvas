import { startLocal } from "./local.mjs";

const [folder, studio, ...rest] = process.argv.slice(2);
if (!folder || rest.length) {
  console.error("Usage: npm start -- <folder> [https://trusted-studio-origin]");
  process.exitCode = 1;
} else {
  try {
    const runtime = await startLocal(folder, { studio });
    console.log(
      "Open this private link in one browser tab within five minutes. Keep this terminal open.\n" +
        runtime.url,
    );
    async function shutdown() {
      const result = await runtime.stop();
      if (!result.ok) {
        console.error(result.error.message);
        process.exitCode = 1;
      }
    }
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    console.error(
      error.fault?.message ??
        "Cannot start Quil. Check the folder, build and trusted studio origin.",
    );
    process.exitCode = 1;
  }
}
