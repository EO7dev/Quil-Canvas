import type {
  Project,
  Catalog,
  StudioProjects,
  StudioRequest,
  StudioChange,
  Result,
} from "../../contracts/Quil-Engine-Contract";

const restart =
  "Local session unavailable. Restart Quil and open the new private link.";
const interrupted =
  "Local connection lost. Check the terminal and rescan when connected.";

// Validate the fields rendered by the picker before exposing a remote response.
function strings(value: unknown) {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}
function candidate(value: Project) {
  return (
    typeof value?.id === "string" &&
    typeof value.label === "string" &&
    typeof value.framework === "string" &&
    strings(value.scripts) &&
    strings(value.warnings) &&
    Array.isArray(value.managers) &&
    value.managers.every((m) => ["npm", "pnpm", "yarn"].includes(m))
  );
}
function catalog(value: Catalog, id: string) {
  return (
    candidate(value) &&
    value.id === id &&
    Number.isSafeInteger(value.files) &&
    strings(value.missing) &&
    strings(value.unresolved) &&
    strings(value.technologies) &&
    Array.isArray(value.states) &&
    Array.isArray(value.animations) &&
    Array.isArray(value.pages) &&
    value.pages.every(
      (p) =>
        typeof p?.id === "string" &&
        (p.pattern === null || typeof p.pattern === "string"),
    ) &&
    Array.isArray(value.components) &&
    value.components.every(
      (c) =>
        typeof c?.id === "string" &&
        typeof c.name === "string" &&
        typeof c.coverage === "string",
    )
  );
}
export async function connectLocal(): Promise<StudioProjects | undefined> {
  if (!location.hash.startsWith("#quil=")) return;
  const link = /^#quil=(\d{1,5})\.([a-f0-9]{64})$/.exec(location.hash);
  history.replaceState(null, "", location.pathname + location.search);
  if (
    !link ||
    window.top !== window ||
    Number(link[1]) > 65535 ||
    !Number(link[1])
  )
    throw Error(restart);
  const url = "http://127.0.0.1:" + link[1] + "/rpc";
  let credential = link[2],
    expired = false;
  async function call(args: StudioRequest) {
    if (expired) throw Error(restart);
    const response = await fetch(url, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(args[0] === "changes" ? 5000 : 30000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + credential,
        "X-Quil-Version": "0.4",
      },
      body: JSON.stringify(args),
    });
    if (response.status === 401) expired = true;
    if (!response.ok) throw Error(expired ? restart : interrupted);
    return response.json();
  }
  const paired = await call(["pair"]);
  if (typeof paired?.token !== "string" || !/^[a-f0-9]{64}$/.test(paired.token))
    throw Error(restart);
  credential = paired.token;
  let cursor = 0;
  async function request<T>(args: StudioRequest): Promise<Result<T>> {
    try {
      const result = await call(args);
      if (
        result?.ok === false &&
        typeof result.error?.message === "string" &&
        typeof result.error.nextAction === "string" &&
        typeof result.error.code === "string"
      )
        return result;
      if (result?.ok === true) {
        const v = result.value;
        if (args[0] === "choose" && Array.isArray(v) && v.every(candidate))
          return result;
        if (
          (args[0] === "select" || args[0] === "rescan") &&
          catalog(v, args[1])
        )
          return result;
        if (args[0] === "close" && v === undefined) return result;
      }
    } catch {
      /* A failed response never implies a successful operation. */
    }
    return {
      ok: false,
      error: {
        module: "runtime",
        code: "BRIDGE_UNAVAILABLE",
        message: expired ? restart : interrupted,
        nextAction: "",
        retryable: !expired,
      },
    };
  }
  return {
    choose: () => request(["choose"]),
    select: (id, manager) => request(["select", id, manager ?? null]),
    rescan: (id) => request(["rescan", id]),
    close: () => request(["close"]),
    listen(changed, connection) {
      let stopped = false,
        timer: number;
      async function poll() {
        try {
          const next: StudioChange = await call(["changes"]);
          if (stopped) return;
          if (
            !Number.isSafeInteger(next.cursor) ||
            next.cursor < cursor ||
            (next.project !== null && typeof next.project !== "string")
          )
            throw Error();
          if (next.cursor > cursor && next.project) changed(next.project);
          cursor = next.cursor;
          connection("");
        } catch {
          if (!stopped) connection(expired ? restart : interrupted);
        }
        if (!stopped && !expired) timer = window.setTimeout(poll, 1500);
      }
      void poll();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    },
  };
}
