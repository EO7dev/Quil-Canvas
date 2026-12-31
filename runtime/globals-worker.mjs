import { parentPort, workerData } from "node:worker_threads";
import { extract } from "./globals.mjs";
const results = [];
let count = 0;
for (const { file, text } of workerData) {
  try {
    if (count >= 25000) throw Error();
    const rows = extract(file, text);
    count += rows.length;
    if (count > 25000) throw Error();
    results.push({ file, rows });
  } catch {
    results.push({ file });
  }
}
parentPort.postMessage(results);
