import type {
  Fault,
  Code,
  Module,
  Task,
} from "../../../contracts/Quil-Engine-Contract";

class Refusal extends Error {
  readonly fault: Fault;
  constructor(module: Module, code: Code, message: string, nextAction: string) {
    super(message);
    this.fault = {
      module,
      code,
      message,
      nextAction,
      retryable: [
        "STALE_TARGET",
        "TIMEOUT",
        "STALE_REVISION",
        "BRIDGE_UNAVAILABLE",
        "PREVIEW_FAILED",
      ].includes(code),
    };
  }
}

export function refuse(
  code: Code,
  message: string,
  nextAction = "Refresh the preview and select the element again.",
  module: Module = "mapping",
): never {
  throw new Refusal(module, code, message, nextAction);
}

export async function attempt<T>(
  module: Module,
  fn: () => T | Promise<T>,
): Task<T> {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, error: error.fault };
    return {
      ok: false,
      error: {
        module,
        code: "INTERNAL",
        message:
          "Unexpected failure during " + module + ". No changes were made.",
        nextAction: "Reopen the project and report the failing operation.",
        retryable: false,
      },
    };
  }
}
