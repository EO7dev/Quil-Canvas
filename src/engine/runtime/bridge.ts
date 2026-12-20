import { refuse } from "../mapping/result.ts";

// Losing the renderer must never leave an inspection pending indefinitely.
export async function bridgeReply<T>(
  operation: Promise<T>,
  timeoutMs = 5000,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Error("inspection deadline");
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(expired), timeoutMs);
      }),
    ]);
  } catch (error) {
    return refuse(
      error === expired ? "TIMEOUT" : "BRIDGE_UNAVAILABLE",
      error === expired
        ? "Preview inspection timed out."
        : "Preview document disconnected.",
      "Reconnect to the running app and select the element again.",
      "inspection",
    );
  } finally {
    clearTimeout(timer);
  }
}
