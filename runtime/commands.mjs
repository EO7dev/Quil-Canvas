// Host-owned live gestures. The browser owns only a temporary stylesheet;
// the existing coordinator remains the sole source writer and recovery log.
import { provenBranch } from "./hybrid.mjs";
import { validationTicket, verifyOutcome } from "./validation.mjs";
import { randomUUID } from "node:crypto";
import { appearance } from "../src/engine/commands/appearance.mjs";
import { isSpacingProperty,isGap } from "../src/engine/commands/spacing.mjs";
import { difference, applyReplacement, inverseReplacement } from "./transform.mjs";
import { hash } from "../src/engine/project/disk.ts";
import { openSources } from "../dist/sites.mjs";
import {
  commandRequestSchema,
  commandResultSchema,
  commandJournalSchema,
  commandReceiptSchema,
  commandPropertySchema,
} from "../src/engine/commands/protocol.mjs";
import {
  visualSourcePlan,
  visualPreflightSchema,
  matchesVisualPreflight,
  matchesCommandProperty,
  layoutWriteRefusal,
  remapVisualSite,
} from "./visual.mjs";

const base = Object.freeze({ kind: "base" });
// Property-aware intents. M06 padding records stay byte-compatible; every
// M07b capability, plan, journal entry and check names its exact property.
const sourceInput = (proof, property, value) => ({
  proof,
  property,
  value,
  context: base,
});
const queryFor = (property, value) => ({
  property,
  value,
  context: base,
});
const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((key) => [key, v[key]]),
        )
      : v,
  );
const same = (a, b) => canonical(a) === canonical(b);
const identity = ({ state, layout, ...proof }) => proof;
const historyProperty = (entries) => entries.at(-1)?.liveCommand?.property ?? "padding";
const counts = (workspace) => ({
  undo: workspace.undo.length,
  redo: workspace.redo.length,
  ...(historyProperty(workspace.undo) === "padding" ? {} : { undoProperty: historyProperty(workspace.undo) }),
  ...(historyProperty(workspace.redo) === "padding" ? {} : { redoProperty: historyProperty(workspace.redo) }),
});
const savedState = (state) =>
  state === "verified" || state === "saved-unverified";
const propertyOf = (metadata) => metadata.property ?? "padding";

function fault(error, command) {
    const source = error?.fault;
  const reason = source?.code ?? error?.reason ?? "INTERNAL";
  const code =
    {
      STALE_CHANGE: "STALE_TARGET",
      CHECK_DISK: "WRITE_FAILED",
      INVALID_JOURNAL: "RECOVERY_REQUIRED",
      SELECT_PROJECT: "PROJECT_INVALID",
    }[reason] ?? reason;
  const messages = {
    INVALID_INPUT: "Choose a supported property and value.",
    STALE_TARGET: "The selected element or live command context changed.",
    STALE_REVISION:
      "Source changed after this command began. No replacement was authorized.",
    UNSUPPORTED: "This selection does not support a live command for this property.",
    UNVERIFIED: "The preview could not establish current layout evidence.",
    UNSAFE_LAYOUT: "This change would exceed the verified layout limits.",
    BUSY: "Another command or source mutation is still in progress.",
    ID_REUSED:
      "This command identity was already used for a different request.",
    CANCELLED: "The command was cancelled before persistence.",
    HISTORY_EMPTY: "There is no source change to replay in this direction.",
    HISTORY_CONFLICT:
      "Source or ownership changed since this history entry. History was retained.",
    RECOVERY_REQUIRED:
      "The source outcome requires reconciliation before another write.",
    RESET_FAILED: "The temporary preview could not be confirmed cleared.",
    DISK_FULL:"The disk is full. Free space before reviewing the edit again.",
    PERMISSION_DENIED:"The source is read-only. Restore write access before trying again.",
    WRITE_FAILED: "The source write did not complete.",
    INVALID_PATCH:
      "The planned source patch is not a supported bounded change.",
  };
  return {
    module: code.startsWith("HISTORY") ? "history" : "commands",
    code,
    message:
      source?.message ??
      messages[code] ??
      "The command could not be completed.",
    nextAction:
      source?.nextAction ??
      (code === "HISTORY_CONFLICT" ? "Compare the current file with the saved revision before retrying history." :
       code === "DISK_FULL" ? "Free disk space, then recheck the retained draft." :
       code === "PERMISSION_DENIED" ? "Restore file access and review the draft again." :
       code === "RECOVERY_REQUIRED"
        ? "Inspect the source and recover the workspace before making another change."
        : "Check command status, then refresh the selection before trying a new command."),
    retryable: [
      "STALE_TARGET",
      "STALE_REVISION",
      "BUSY",
      "UNVERIFIED",
      "TIMEOUT",
    ].includes(code),
    ...(command ? { command } : {}),
  };
}
function fail(code) {
  throw Object.assign(Error(code), { reason: code });
}
function throwFault(code, command) {
  throw Object.assign(Error(code), { fault: fault({ reason: code }, command) });
}
function proofValue(input, instance, property = "padding", allowScenario = false) {
  const parsed = visualPreflightSchema.shape.proof.safeParse(input);
  if (!parsed.success || parsed.data.instance !== instance ||
      !matchesCommandProperty(parsed.data, property)) fail("UNVERIFIED");
  const proof = parsed.data;
  if (proof.activation && (!allowScenario || proof.activation.activation < 1))
    fail("UNSUPPORTED");
  if(isSpacingProperty(property)&&(proof.spacingMode!=="horizontal-ltr"||(isGap(property)&&!proof.gapOwner)))fail("UNVERIFIED");
  if(appearance.isTyped(property)){
    if(proof.interactionPreview||!appearance.validCommandValue(property,proof.current))fail("UNSUPPORTED");
    return {proof,value:proof.current};
  }
  if (
    proof.interactionPreview ||
    !/^(?:0|[1-9]\d*)px$/.test(proof.current)
  )
    fail("UNSUPPORTED");
  const value = Number(proof.current.slice(0, -2));
  if (!Number.isSafeInteger(value) || value < 0 || value > 10000)
    fail("UNSUPPORTED");
  // A clamped or constrained fixed size does not render at its authored
  // value; refuse rather than adopt the computed pixel value as intent.
  // Percentages, auto, fit-content and tokens keep their discrete workflow.
  if (
    (property === "width" || property === "height") &&
    proof.specified !== null &&
    proof.specified !== proof.current
  )
    fail("UNSUPPORTED");
  return { proof, value };
}
function sourceText(lease, path) {
  const project = openSources(lease.root, [path], [], true, lease);
  try {
    const source = project.sources.find((item) => item.file === path);
    if (!source) fail("STALE_REVISION");
    project.check();
    return source.text;
  } finally {
    project.close();
  }
}
function apply(text, patch) {
  try { return applyReplacement(text,patch); }
  catch { fail("HISTORY_CONFLICT"); }
}
function previewText(plan) {
  if (plan.before === plan.after) return "";
  const p = difference(plan.before, plan.after);
  const clip = (text) =>
    text.length > 7900 ? text.slice(0, 7899) + "…" : text;
  return "- " + clip(p.expected) + "\n+ " + clip(p.replacement);
}

export function commandSession({
  changes,
  visual,
  capture,
  selection,
  restoreHistory,
  inspect,
  preview,
  verify,
  valid,
  requireControls = false,
  cases = () => [],
  authorizeCase,
  now = Date.now,
}) {
  const capabilities = new Map(),
    workspaces = new Map(),
    projects = new Map(),
    loading = new Map(),
    failedLoads = new Set();
  const reviewing=new Map();
  let active,
    closed = false;
  const selected = () =>
    typeof changes.project === "function"
      ? changes.project()
      : changes.lease().catalog.id;
  const current = (operation) =>
    !closed &&
    !operation.cancelled &&
    selected() === operation.project &&
    valid(operation.session, operation.project);
  const assertLive = (operation) => {
    if (!current(operation))
      fail(operation.cancelled ? "CANCELLED" : "STALE_TARGET");
    if (!changes.owned(operation.command)) fail("STALE_TARGET");
  };
  function result(operation) {
    return commandResultSchema.parse({
      ...operation.result,
      ...(operation.property && operation.property !== "padding" ? {property: operation.property} : {}),
      history: counts(operation.workspace),
    });
  }
  function demote(operation, session) {
    if (
      savedState(operation.result.state) &&
      (closed ||
        operation.session !== session ||
        !valid(session, operation.project))
    )
      operation.result = {
        ...operation.result,
        state: "saved-unverified",
        verification: "unverified",
      };
  }
  function editing(operation, state = "editing") {
    operation.result = {
      state,
      command: operation.command,
      instance: operation.instance,
      sequence: operation.sequence,
      value: operation.value,
      scope: operation.scope,
      sourcePreview: operation.sourcePreview ?? "",
    };
    return result(operation);
  }
  function receiptFor(workspace, event, lease) {
    const metadata = event.liveCommand;
    let file = metadata.file;
    try {
      file = lease.resolve(event.path).file;
    } catch {
      /* historical receipt remains readable */
    }
    return {
      project: workspace.project,
      command: metadata.command,
      transaction: event.change,
      intent: metadata.intent,
      before: { file, revision: event.before },
      after: { file, revision: event.after },
    };
  }
  function checkFor(metadata, receipt) {
    if (!metadata.binding.verifiable) return undefined;
    return {
      ...receipt.after,
      site: metadata.binding.siteAfter,
      external: metadata.binding.external,
      tag: metadata.binding.tag,
      context: base,
      property: propertyOf(metadata),
      ...(metadata.binding.gapOwner?{gapOwner:metadata.binding.gapOwner}:{}),
      value: metadata.valueAfter,
      ...(metadata.binding.page ? {page:{
        parentSite:metadata.binding.parent.siteAfter,
        values:metadata.binding.page.after,
        viewport:metadata.binding.page.viewport,
      }} : {}),
    };
  }
  // The applied stack is the source of protected decisions. Popping an edit
  // restores the previous revision's controls, never those of a later branch.
  function protectedAt(item, path, revision, site, carried = []) {
    const last = item.undo.findLast((e) => e.path === path);
    const prior = last?.reviewed?.intents.filter((i) => i.protect) ?? [];
    if (!prior.length) return;
    if (
      last.after !== revision ||
      last.reviewed.siteAfter !== site ||
      prior.some(
        (p) =>
          !carried.some(
            (c) =>
              c.protect && c.property === p.property && c.initial === p.initial,
          ),
      )
    )
      fail("HISTORY_CONFLICT");
  }
  async function checkProtected(op, proof) {
    for (const control of op.guards ?? []) {
      const { proof: p, value } = proofValue(
        await capture(op.session, op.instance, control.property),
        op.instance,
        control.property,
      );
      assertLive(op);
      if (
        value !== control.initial ||
        p.activeStates.length ||
        p.external ||
        !same(p.target, proof.target) ||
        !same(p.parent, proof.parent) ||
        [
          "document",
          "routeInstance",
          "viewport",
          "viewportHeight",
          "generation",
          "epoch",
          "state",
          "layout",
          "index",
          "siblings",
          "count",
          "parentCount",
          "tag",
        ].some((k) => p[k] !== proof[k])
      )
        fail("HISTORY_CONFLICT");
    }
  }
  function peek(item, direction) {
    return (direction === "undo" ? item.undo : item.redo).at(-1);
  }
  function record(workspace, event) {
    const metadata = event.liveCommand;
    if (workspace.events.has(event.change)) return;
    if (event.outcome !== "saved") {
      workspace.events.add(event.change);
      return;
    }
    if (metadata.intent === "edit") {
      if (metadata.entry !== metadata.command) fail("RECOVERY_REQUIRED");
      protectedAt(
        workspace,
        event.path,
        event.before,
        metadata.binding.siteBefore,
        event.reviewed?.intents,
      );
      workspace.undo.push(event);
      workspace.redo.length = 0;
    } else {
      const from = metadata.intent === "undo" ? workspace.undo : workspace.redo;
      const to = metadata.intent === "undo" ? workspace.redo : workspace.undo;
      const original = from.at(-1);
      if (
        !original ||
        original.liveCommand.entry !== metadata.entry ||
        original.path !== event.path
      )
        fail("RECOVERY_REQUIRED");
      const undo = metadata.intent === "undo",
        m = original.liveCommand;
      const patch = undo ? inverseReplacement(m.patch) : m.patch;
      if (
        event.before !== (undo ? original.after : original.before) ||
        event.after !== (undo ? original.before : original.after) ||
        !same(patch, metadata.patch) ||
        metadata.scope !== m.scope ||
        !same(metadata.binding.scenario, m.binding.scenario) ||
        metadata.binding.owner !== m.binding.owner ||
        metadata.binding.siteBefore !==
          (undo ? m.binding.siteAfter : m.binding.siteBefore) ||
        metadata.binding.siteAfter !==
          (undo ? m.binding.siteBefore : m.binding.siteAfter) ||
        ["index", "count", "siblings", "parentCount", "tag", "external"].some(
          (k) => metadata.binding[k] !== m.binding[k],
        ) ||
        !same(
          metadata.dependencies,
          m.dependencies.map((d) =>
            d.path === event.path ? { ...d, revision: event.before } : d,
          ),
        ) ||
        propertyOf(metadata) !== propertyOf(m) ||
        !same(metadata.binding.gapOwner ?? null, m.binding.gapOwner ?? null) ||
        !same(
          metadata.binding.page ?? null,
          m.binding.page
            ? {
                before: undo ? m.binding.page.after : m.binding.page.before,
                after: undo ? m.binding.page.before : m.binding.page.after,
                viewport: m.binding.page.viewport,
              }
            : null,
        ) ||
        metadata.valueBefore !== (undo ? m.valueAfter : m.valueBefore) ||
        metadata.valueAfter !== (undo ? m.valueBefore : m.valueAfter)
      )
        fail("RECOVERY_REQUIRED");
      event.guards = original.reviewed?.intents.filter((i) => i.protect);
      from.pop();
      to.push(original);
    }
    workspace.events.add(event.change);
    workspace.latest = metadata.command;
    workspace.lastTransaction = event.change;
  }
  function reconcile(item, event, lease, live = false) {
    if (item.events.has(event.change)) return;
    const project = item.project;
    const m = event.liveCommand;
    if (
      (live ? m.ordinal !== item.ordinal : m.ordinal <= item.ordinal) ||
      item.operations.has(m.command)
    )
      fail("RECOVERY_REQUIRED");
    item.ordinal = m.ordinal;
    const operation = {
      command: m.command,
      signature: m.signature,
      workspace: item,
      project,
      sequence: m.sequence,
      value: m.valueAfter,
      scope: m.scope,
      metadata: m,
      transaction: event.change,
      path: event.path,
      intent: m.intent,
      property: propertyOf(m),
      recovered: true,
      reviewed: event.reviewed,
      updates: new Map([[m.sequence, m.valueAfter]]),
    };
    if (event.outcome === "saved") {
      record(item, event);
      operation.guards = event.guards;
      operation.receipt = receiptFor(item, event, lease);
      operation.check = checkFor(m, operation.receipt);
      operation.result = {
        state: "saved-unverified",
        command: m.command,
        receipt: operation.receipt,
        ...(operation.check ? { check: operation.check } : {}),
        verification: "unverified",
      };
    } else if (event.outcome === "unchanged") {
      record(item, event);
      operation.result = {
        state: "rejected",
        command: m.command,
        value: m.valueAfter,
        error: fault({ reason: "WRITE_FAILED" }, m.command),
      };
    } else {
      item.blocked = fault({ reason: "RECOVERY_REQUIRED" }, m.command);
      operation.result = {
        state: "uncertain",
        command: m.command,
        transaction: event.change,
        error: item.blocked,
      };
      item.outstanding = m.command;
    }
    item.operations.set(m.command, operation);
  }
  async function workspace() {
    const project = selected();
    if (!project) fail("PROJECT_INVALID");
    if (projects.has(project)) return projects.get(project);
    if (loading.has(project)) return loading.get(project);
    const task = (async () => {
      const lease = await changes.refreshedLease();
      if (lease.catalog.id !== project || selected() !== project)
        fail("STALE_TARGET");
      const key = hash(lease.root);
      if (workspaces.has(key)) {
        const existing = workspaces.get(key);
        if (active?.workspace === existing||reviewing.has(existing)) fail("BUSY");
        existing.project = project;
        existing.framework = lease.catalog.framework;
        // Closing and rediscovering a root renews opaque catalog/file IDs.
        // Bind recovery reads to this lease while retaining command and
        // transaction identity. A previous frame cannot verify the new one.
        for (const operation of existing.operations.values()) {
          operation.project = project;
          operation.recovered = true;
          operation.recheck=undefined;
          if (operation.receipt) {
            let file = operation.receipt.after.file;
            try {
              file = lease.resolve(operation.plan?.path ?? operation.path).file;
            } catch {}
            operation.receipt = {
              ...operation.receipt,
              project,
              before: { ...operation.receipt.before, file },
              after: { ...operation.receipt.after, file },
            };
            if (operation.check) operation.check = { ...operation.check, file };
            operation.result = {
              state: "saved-unverified",
              command: operation.command,
              receipt: operation.receipt,
              ...(operation.check ? { check: operation.check } : {}),
              verification: "unverified",
              ...(operation.recordingFailed ? { error: existing.blocked } : {}),
            };
          }
        }
        projects.set(project, existing);
        return existing;
      }
      let recovery;
      try {
        changes.recover();
      } catch (error) {
        recovery = error;
      }
      const events = await changes.events();
      const item = {
        key,
        project,
        root: lease.root,
        framework: lease.catalog.framework,
        operations: new Map(),
        events: new Set(),
        undo: [],
        redo: [],
        ordinal: 0,
        latest: undefined,
        blocked: recovery ? fault(recovery) : null,
      };
      const ordered = [...events].sort(
        (a, b) => a.liveCommand.ordinal - b.liveCommand.ordinal,
      );
      for (const event of ordered) reconcile(item,event,lease);
      workspaces.set(key, item);
      projects.set(project, item);
      return item;
    })();
    loading.set(project, task);
    try {
      const loaded = await task;
      failedLoads.delete(project);
      return loaded;
    } catch (error) {
      failedLoads.add(project);
      throw error;
    } finally {
      loading.delete(project);
    }
  }
  async function dependencies(lease, list) {
    const names = lease.pathFor ? { get: lease.pathFor } : new Map(
      lease.authored.map((name) => [lease.resolve(name).file, name]),
    );
    const result = [];
    for (const item of list) {
      const path = names.get(item.file);
      if (!path || lease.resolve(path).revision !== item.revision)
        fail("STALE_REVISION");
      result.push({ path, revision: item.revision });
    }
    await verifySources(lease, result);
    return result.sort((a, b) => a.path.localeCompare(b.path));
  }
  async function verifySources(lease, list) {
    const paths = new Set();
    for (const item of list) {
      if (lease.resolve(item.path).revision !== item.revision)
        fail("STALE_REVISION");
      paths.add(item.path);
    }
    // Keep fresh byte checks on every update. Drain the batch before
    // propagating failure so no verification outlives the operation.
    const unique = [...paths];
    for (let i = 0; i < unique.length; i += 8) {
      const results = await Promise.allSettled(
        unique.slice(i, i + 8).map(async path => lease.verifyFile(path)),
      );
      for (const r of results) if (r.status === "rejected") throw r.reason;
    }
    if (!lease.inputsCurrent()) fail("STALE_REVISION");
  }
  // A guest activation alone never grants source access. Reopen the registry
  // and verify its declared files independently of the mounted module list.
  async function checkCase(proof, route) {
    const activation = proof.activation;
    if (!activation) return;
    if (!authorizeCase || !route) fail("UNSUPPORTED");
    const current = await authorizeCase(activation.id);
    if (!current?.kind || current.stale || current.id !== activation.id ||
        current.version !== activation.version || current.route !== route)
      fail("STALE_TARGET");
  }
  async function assessment(session, instance, property, value, expected) {
    const parsed = visualPreflightSchema.safeParse(
      await inspect(session, instance, queryFor(property, value)),
    );
    if (
      !parsed.success ||
      !matchesCommandProperty(parsed.data.proof, property) ||
      !matchesVisualPreflight(parsed.data, {
        instance,
        layout: queryFor(property, value),
      })
    )
      fail("UNVERIFIED");
    const data = parsed.data;
    if (expected && !same(data.proof, expected)) fail("STALE_TARGET");
    await checkCase(data.proof, data.controls?.route);
    const refusal = layoutWriteRefusal(
      data.report,
      data.proof,
      property,
      value,
    );
    if (refusal) fail(refusal);
    return data;
  }
  function bind(lease, proof, plan, operation) {
    let parent = null;
    if (proof.parent) {
      const path = lease.pathFor ? lease.pathFor(proof.parent.file) : lease.authored.find(
        (name) => lease.resolve(name).file === proof.parent.file,
      );
      if (!path) fail("STALE_TARGET");
      const text = sourceText(lease, path),
        source = { file: path, text, revision: hash(text) };
      const after = path === plan.path ? plan.after : text;
      parent = {
        path,
        siteBefore: proof.parent.site,
        siteAfter: remapVisualSite(source, proof.parent.site, after, lease.analysisScope),
      };
    }
    let page;
    if (operation.scope === "page" && !proof.external && !proof.activation && parent &&
        proof.parentCount === 1 && proof.siblings === proof.count) {
      const original = operation.original?.liveCommand.binding.page;
      if (original) {
        const undo = operation.intent === "undo";
        const before = undo ? original.after : original.before;
        if (!same(proof.pageValues,before) || !same(original.viewport,{width:proof.viewport,height:proof.viewportHeight}))
          fail("HISTORY_CONFLICT");
        page = {before,after:undo?original.before:original.after,viewport:original.viewport};
      } else if (!operation.original && plan.pageIndices && proof.pageValues?.length === proof.siblings &&
          plan.pageIndices.includes(proof.index) &&
          plan.pageIndices.every(i => proof.pageValues[i] === operation.initial)) {
        const before = proof.pageValues;
        page = {before,after:before.map((n,i)=>plan.pageIndices.includes(i)?operation.value:n),
          viewport:{width:proof.viewport,height:proof.viewportHeight}};
      }
    }
    return {
      owner: plan.owner,
      ...(proof.activation ? { scenario: { id: proof.activation.id, version: proof.activation.version } } : {}),
      siteBefore: plan.siteBefore,
      siteAfter: plan.siteAfter,
      tag: plan.tag,
      external: plan.external,
      verifiable: !!page || proof.count === 1 && !proof.activation,
      ...(page ? {page} : {}),
      parent,
      index: proof.index,
      siblings: proof.siblings,
      parentCount: proof.parentCount,
      count: proof.count,
      ...(proof.gapOwner?{gapOwner:proof.gapOwner}:{}),
    };
  }
  function metadata(operation, lease, proof, plan, deps) {
    // Keep the exact pre-save render in memory. It can identify a still-live
    // old document while the immediately preceding own write rebuilds.
    operation.beforeProof = structuredClone(proof);
    operation.manifest = lease.catalog.manifest;
    operation.dependencyFiles = new Map(deps.map(d=>[d.path,lease.resolve(d.path).file]));
    const patch = difference(plan.before, plan.after);
    const item = {
      version: 1,
      command: operation.command,
      signature: operation.signature,
      sequence: Math.max(1, operation.sequence),
      intent: operation.intent,
      entry: operation.original?.liveCommand.entry ?? operation.command,
      file: plan.file,
      ordinal: ++operation.workspace.ordinal,
      scope: operation.scope,
      property: operation.original
        ? propertyOf(operation.original.liveCommand)
        : operation.property,
      valueBefore: operation.initial,
      valueAfter: operation.value,
      patch,
      binding: bind(lease, proof, plan, operation),
      dependencies: deps,
    };
    return commandJournalSchema.parse(item);
  }
  async function cleanup(operation) {
    if (!operation.draft) return true;
    try {
      const reply = await preview(operation.session, {
        action: "cancel",
        command: operation.command,
      });
      if (
        !reply ||
        reply.action !== "cancel" ||
        reply.command !== operation.command
      )
        return false;
      operation.draft = false;
      return true;
    } catch {
      return false;
    }
  }
  function release(operation) {
    operation.gesture = undefined;
    changes.release(operation.command);
    if (active === operation) active = undefined;
  }
  function accepted(operation, receipt, event) {
    operation.receipt = receipt;
    operation.savedAt = now();
    operation.check = checkFor(operation.metadata, receipt);
    try {
      record(operation.workspace, event);
    } catch (error) {
      operation.recordingFailed = true;
      operation.workspace.blocked = fault(
        { reason: "RECOVERY_REQUIRED" },
        operation.command,
      );
      operation.workspace.blocked.nextAction =
        "Restart the local host to replay its durable journal before making another change.";
      operation.workspace.outstanding = operation.command;
    }
    operation.result = {
      state: "saved-unverified",
      command: operation.command,
      receipt,
      ...(operation.check ? { check: operation.check } : {}),
      verification: "unverified",
      ...(operation.recordingFailed
        ? { error: operation.workspace.blocked }
        : {}),
    };
  }
  async function verifySaved(operation, session) {
    if (!operation.receipt) return result(operation);
    if (operation.recordingFailed) return result(operation);
    if(operation.reviewed){
      const observed=operation.recheck&&session===operation.originalSession&&valid(session,operation.project)
        ? await operation.recheck().catch(()=>undefined):undefined;
      const verified=observed?.state==="verified"&&!closed&&!operation.cancelled&&valid(session,operation.project);
      operation.result={...operation.result,state:verified?"verified":"saved-unverified",
        verification:verified?"matched":"unverified"};
      return result(operation);
    }
    let verification = "unverified";
    if (operation.check && !closed && valid(session, operation.project)) {
      if (operation.instance) editing(operation, "verifying");
      // Next may need a compiler restart, a cold route and hydration. Only an
      // explicit waiting observation can use the additional polling budget.
      // A mismatch, missing reply or revoked session remains terminal.
      const budget = operation.workspace.framework === "next" ? 25000 : 6000;
      const pollInterval = 250;
      const deadline = performance.now() + budget;
      for (let attempt = 0; attempt < Math.ceil(budget / pollInterval); attempt++) {
        if (closed || operation.cancelled || !valid(session, operation.project) ||
            (attempt > 0 && performance.now() >= deadline)) {
          verification = "unverified";
          break;
        }
        try {
          const expected = operation.receipt;
          const path = operation.plan?.path ?? operation.path;
          const deps = operation.metadata.dependencies.map(d=>({
            path:d.path,revision:d.path===path?expected.after.revision:d.revision,
          }));
          const check = {...operation.check};
          if (requireControls) {
            const proof = operation.beforeProof;
            if (!operation.controls || !proof || operation.recovered || session!==operation.session)
              fail("UNVERIFIED");
            check.controls = {
              ...operation.controls,
              document:proof.document, routeInstance:proof.routeInstance,
              dependencies:deps.map(d=>({file:operation.dependencyFiles.get(d.path),revision:d.revision})),
            };
            check.viewport = {width:proof.viewport,height:proof.viewportHeight};
          }
          verification="unverified";
          const report = await verifyOutcome({
            session,receipt:{...expected,project:operation.project,command:operation.command,
              transaction:operation.transaction,intent:operation.intent},
            checks:[{id:check.property,check},...(operation.guards??[]).map(control=>({
              id:control.property,check:{...check,property:control.property,value:control.initial}
            }))],
          }, expected, async ({check}) => {
            let status;
            try { status = await verify(session,check); }
            catch (error) {
              if (error?.sourceInvalidated !== true) throw error;
              status="waiting";
            }
            if (!requireControls) return status;
            if (status==="checked") return "matched";
            return status==="matched" ? "unverified" : status;
          },deadline-performance.now());
          verification = !operation.guards?.length ? (report.observations[0]?.status??"unverified") :
            report.state==="verified" ? "matched" : report.failed.length ? "different" :
            report.observations.some(o=>o.status==="waiting") ? "waiting" : "unverified";
          if (verification === "matched") {
            const lease = await changes.refreshedLease();
            if (
              (operation.manifest && operation.manifest!==lease.catalog.manifest) ||
              lease.resolve(path).file !== expected.after.file ||
              lease.catalog.id !== operation.project ||
              lease.resolve(operation.plan?.path ?? operation.path).revision !==
                operation.receipt.after.revision
            )
              verification = "different";
            else {
              await lease.verifyFile(path);
              await verifySources(lease,deps);
              if (performance.now() >= deadline) verification="unverified";
            }
          }
          if (
            closed ||
            operation.cancelled ||
            !valid(session, operation.project)
          )
            verification = "unverified";
        } catch (error) {
          // The watcher can retire a command_verify request during the
          // command's own atomic source save. Re-read the same receipt
          // with a new token, never replay the write. Only the host can
          // mark this reason; guest errors and dropped replies stay final.
          verification = error?.sourceInvalidated === true ? "waiting" : "unverified";
        }
        if (verification !== "waiting") break;
        if (performance.now() >= deadline) {
          verification = "unverified";
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(pollInterval, deadline - performance.now())));
      }
    }
    operation.result = {
      state: verification === "matched" ? "verified" : "saved-unverified",
      command: operation.command,
      receipt: operation.receipt,
      ...(operation.check ? { check: operation.check } : {}),
      verification,
      ...(operation.beforeProof && operation.controls && requireControls ? {coverage:{
        scope:operation.scope,peers:operation.controls.peers.length,
        viewport:{width:operation.beforeProof.viewport,height:operation.beforeProof.viewportHeight},
      }}:{}),
      ...(verification==="matched"?{}:{error:{
        module:"validation",code:"VERIFY_FAILED",command:operation.command,retryable:true,
        message:"Verification pending for "+operation.property+". "+(verification==="different"?
          "The rebuilt value or a protected control differs.":"A fresh render could not be confirmed."),
        nextAction:"Check the build, source and original view, then verify again without saving.",
      }}),
    };
    return result(operation);
  }
  async function rejected(operation, error) {
    if (operation.receipt) return verifySaved(operation, operation.session);
    if (operation.transaction) {
      let event;
      try {
        event = await changes.outcome(operation.transaction);
      } catch {
        /* classified below */
      }
      if (
        event?.outcome === "saved" &&
        event.liveCommand?.command === operation.command
      ) {
        const lease = await changes.refreshedLease();
        accepted(
          operation,
          receiptFor(operation.workspace, event, lease),
          event,
        );
        return verifySaved(operation, operation.session);
      }
      if (operation.persistenceEntered && !event) {
        let unchanged = false;
        try {
          const lease = await changes.refreshedLease();
          await lease.verifyFile(operation.plan.path);
          unchanged = !changes.pending() &&
            lease.resolve(operation.plan.path).revision ===
            operation.plan.revision;
        } catch {
          /* no proof of unchanged bytes */
        }
        if (!unchanged) {
          operation.workspace.blocked = fault(
            { reason: "RECOVERY_REQUIRED" },
            operation.command,
          );
          operation.workspace.outstanding = operation.command;
          operation.result = {
            state: "uncertain",
            command: operation.command,
            transaction: operation.transaction,
            error: operation.workspace.blocked,
          };
          return result(operation);
        }
      }
    }
    if(error?.reason==="RECOVERY_REQUIRED"&&!operation.workspace.blocked){
      operation.workspace.blocked=fault(error,operation.command);
    }
    const clean = await cleanup(operation);
    if (!clean) {
      operation.workspace.blocked = fault(
        { reason: "RESET_FAILED" },
        operation.command,
      );
      operation.workspace.outstanding = operation.command;
    }
    // A local preview can render before its host update is acknowledged.
    // Preserve the requested value for recovery only. Never advance the
    // acknowledged sequence, source plan or history on a rejected update.
    const desired = operation.requestedValue ?? operation.value;
    operation.result =
      clean && operation.cancelled
        ? { state: "unchanged", command: operation.command, reason: "cancel" }
        : {
            state: "rejected",
            command: operation.command,
            ...(appearance.validCommandValue(operation.property??"padding",desired)
              ? { value: desired }
              : {}),
            error: fault(
              clean ? error : { reason: "RESET_FAILED" },
              operation.command,
            ),
          };
    return result(operation);
  }
  function launch(operation, key, action) {
    if (operation.work) {
      if (operation.pending === key) return operation.work;
      throwFault("BUSY", operation.command);
    }
    operation.pending = key;
    operation.work = Promise.resolve()
      .then(action)
      .catch((error) => rejected(operation, error))
      .finally(() => {
        operation.work = undefined;
        operation.pending = undefined;
        if (operation.result?.state !== "editing") release(operation);
      });
    return operation.work;
  }
  function newOperation(item, session, input) {
    if (item.operations.size >= 4096) throwFault("BUSY", input.command);
    const operation = {
      command: input.command,
      signature: hash(canonical(input)),
      workspace: item,
      project: item.project,
      session,
      intent: input.action === "begin" ? "edit" : input.action,
      sequence: 0,
      sourcePreview: "",
      cancelled: false,
      persistenceEntered: false,
      updates: new Map(),
    };
    operation.result = {
      state: "preparing",
      command: operation.command,
      intent: operation.intent,
    };
    item.operations.set(operation.command, operation);
    return operation;
  }
  function existing(item, input) {
    const operation = item.operations.get(input.command);
    if (operation && operation.signature !== hash(canonical(input)))
      throwFault("ID_REUSED", input.command);
    return operation;
  }
  function mayStart(item, session, inspectOnly=false) {
    if (closed || !valid(session, item.project) || selected() !== item.project)
      fail("STALE_TARGET");
    if (active || (!inspectOnly && reviewing.has(item))) fail("BUSY");
    if (item.blocked)
      throw Object.assign(Error(item.blocked.code), { fault: item.blocked });
  }
  function scopedWriter(operation, plan, meta) {
    const {start, expected, replacement} = meta.patch;
    const candidate = {
      ...plan, meta, project:operation.project, session:operation.session,
      proof:operation.beforeProof,
      spans:[{start, end:start+expected.length,expected,replacement}],
    };
    return {
      begin(path, revision) {
        assertLive(operation);
        if (operation.transaction || path !== plan.path || revision !== plan.revision)
          fail("INVALID_PATCH");
        const reservation = changes.begin(path, revision, operation.command);
        operation.transaction = reservation.change;
        return reservation;
      },
      async submit(change, text, guard) {
        if (change !== operation.transaction || text !== plan.after)
          fail("INVALID_PATCH");
        const snapshot=operation.controls ? {controls:operation.controls,viewport:{
          width:operation.beforeProof.viewport,height:operation.beforeProof.viewportHeight,
        }} : undefined;
        if(snapshot)candidate.snapshot=snapshot;
        const grant=validationTicket(candidate,now,()=>current(operation) && changes.owned(operation.command));
        const saved = await changes.submit(
          change,
          text,
          async () => {
            assertLive(operation);
            const handle = await grant.consume(candidate, async () => {
              if (!guard) fail("INVALID_PATCH");
              await guard();
              assertLive(operation);
              const lease = changes.lease();
              if (lease.catalog.id !== operation.project ||
                  lease.resolve(plan.path).file !== plan.file ||
                  sourceText(lease,plan.path)!==plan.before) fail("STALE_REVISION");
              await verifySources(lease,meta.dependencies);
              await checkCase(candidate.proof, operation.controls?.route);
            });
            assertLive(operation);
            operation.persistenceEntered = true;
            return handle;
          },
          meta,
          operation.command,
          {candidate,snapshot,previous:operation.workspace.lastTransaction},
        );
        if (
          !commandReceiptSchema.safeParse(saved.receipt).success ||
          saved.receipt.project !== operation.project ||
          saved.receipt.intent !== operation.intent ||
          saved.receipt.before.file !== plan.file ||
          saved.receipt.after.file !== plan.file ||
          saved.receipt.command !== operation.command ||
          saved.receipt.transaction !== change ||
          saved.receipt.before.revision !== plan.revision ||
          saved.receipt.after.revision !== plan.afterRevision
        )
          fail("RECOVERY_REQUIRED");
        accepted(operation, saved.receipt, {
          change,
          path: plan.path,
          before: plan.revision,
          after: plan.afterRevision,
          liveCommand: meta,
          outcome: "saved",
        });
        return saved;
      },
    };
  }
  async function available(item, session, input) {
    mayStart(item, session);
    const lease = await changes.refreshedLease();
    const { proof, value } = proofValue(
      await capture(session, input.instance, input.property),
      input.instance,
      input.property,
      !!authorizeCase,
    );
    const checked = await assessment(
      session,
      input.instance,
      input.property,
      value,
      proof,
    );
    const deps = await dependencies(lease, checked.dependencies);
    const options = visualSourcePlan(
      lease,
      sourceInput(proof, input.property, value),
    );
    mayStart(item, session);
    const capability = randomUUID(),
      expires = now() + 30000;
    for (const [id, entry] of capabilities)
      if (entry.expires <= now()) capabilities.delete(id);
    if (capabilities.size >= 64)
      capabilities.delete(capabilities.keys().next().value);
    capabilities.set(capability, {
      capability,
      expires,
      project: item.project,
      session,
      proof,
      property: input.property,
      value,
      options,
      route: checked.controls?.route,
      dependencies: deps,
      generation: lease.catalog.generation,
    });
    return commandResultSchema.parse({
      state: "available",
      ...(input.property === "padding" ? {} : {property: input.property}),
      capability,
      instance: input.instance,
      value,
      scopes: [...options.keys()],
      expires,
      history: counts(item),
    });
  }
  async function start(operation, input) {
    const cap = capabilities.get(input.capability);
    capabilities.delete(input.capability);
    if (
      !cap ||
      cap.expires <= now() ||
      cap.project !== operation.project ||
      cap.session !== operation.session ||
      input.sharedState !== (input.scope === "global" ? cap.proof.activation?.id : undefined) ||
      !cap.options.has(input.scope)
    )
      fail("STALE_TARGET");
    operation.instance = cap.proof.instance;
    operation.property = cap.property;
    operation.initial = cap.value;
    operation.value = cap.value;
    operation.scope = input.scope;
    operation.proof = cap.proof;
    operation.dependencies = cap.dependencies;
    operation.route = cap.route;
    operation.generation = cap.generation;
    operation.plan = cap.options.get(input.scope);
    const lease = await changes.refreshedLease();
    if (lease.catalog.generation !== cap.generation) fail("STALE_REVISION");
    await verifySources(lease, cap.dependencies);
    await checkCase(cap.proof, cap.route);
    assertLive(operation);
    operation.draft = true;
    const reply = await preview(operation.session, {
      action: "begin",
      command: operation.command,
      instance: operation.instance,
      property: operation.property,
    });
    const { proof, value } = proofValue(reply?.proof, operation.instance, operation.property, !!authorizeCase);
    if (
      (reply.property ?? "padding") !== operation.property ||
      reply.action !== "begin" ||
      reply.command !== operation.command ||
      reply.instance !== operation.instance ||
      reply.value !== operation.initial ||
      value !== operation.initial ||
      !same(identity(proof), identity(cap.proof))
    )
      fail("STALE_TARGET");
    assertLive(operation);
    operation.proof = proof;
    return editing(operation);
  }
  async function update(operation, input) {
    assertLive(operation);
    if(!appearance.validCommandValue(operation.property,input.value))fail("INVALID_INPUT");
    if (
      input.sequence < operation.sequence ||
      (input.sequence === operation.sequence && input.value !== operation.value)
    )
      fail("STALE_TARGET");
    if (input.sequence === operation.sequence) return result(operation);
    operation.requestedValue = input.value;
    const lease = await changes.refreshedLease();
    if ((lease.generation ?? lease.catalog.generation) !== operation.generation)
      fail("STALE_REVISION");
    await verifySources(lease, operation.dependencies);
    await checkCase(operation.proof, operation.route);
    assertLive(operation);
    const plan = visualSourcePlan(
      lease,
      sourceInput(operation.proof, operation.property, input.value),
      operation.gesture ??= {},
    ).get(operation.scope);
    if (
      !plan ||
      plan.path !== operation.plan.path ||
      plan.revision !== operation.plan.revision ||
      plan.before !== operation.plan.before
    )
      fail("STALE_REVISION");
    const reply = await preview(operation.session, {
      action: "update",
      command: operation.command,
      sequence: input.sequence,
      value: input.value,
    });
    if (
      !reply ||
      reply.action !== "update" ||
      reply.command !== operation.command ||
      reply.instance !== operation.instance ||
      reply.sequence !== input.sequence ||
      reply.value !== input.value
    )
      fail("STALE_TARGET");
    assertLive(operation);
    operation.sequence = input.sequence;
    operation.value = input.value;
    operation.requestedValue = undefined;
    operation.updates.set(input.sequence, input.value);
    operation.plan = plan;
    operation.sourcePreview = previewText(plan);
    return editing(operation);
  }
  async function commit(operation, input) {
    assertLive(operation);
    if (input.sequence !== operation.sequence) fail("STALE_TARGET");
    editing(operation, "saving");
    const reply = await preview(operation.session, {
      action: "finish",
      command: operation.command,
      sequence: operation.sequence,
    });
    const { proof, value } = proofValue(reply?.proof, operation.instance, operation.property, !!authorizeCase);
    if (
      reply.action !== "finish" ||
      reply.command !== operation.command ||
      reply.instance !== operation.instance ||
      reply.sequence !== operation.sequence ||
      reply.value !== operation.value ||
      value !== operation.initial ||
      !same(identity(proof), identity(operation.proof))
    )
      fail("STALE_TARGET");
    operation.draft = false;
    assertLive(operation);
    if (operation.value === operation.initial) {
      operation.result = {
        state: "unchanged",
        command: operation.command,
        reason: "no-op",
      };
      return result(operation);
    }
    const lease = await changes.refreshedLease();
    if ((lease.generation ?? lease.catalog.generation) !== operation.generation)
      fail("STALE_REVISION");
    await verifySources(lease, operation.dependencies);
    await checkCase(operation.proof, operation.route);
    assertLive(operation);
    const plan = visualSourcePlan(
      lease,
      sourceInput(proof, operation.property, operation.value),
    ).get(operation.scope);
    if (!plan || !same(plan, operation.plan)) fail("STALE_REVISION");
    protectedAt(operation.workspace,plan.path,plan.revision,proof.target.site);
    operation.metadata = metadata(
      operation,
      lease,
      proof,
      plan,
      operation.dependencies,
    );
    const writer = scopedWriter(operation, plan, operation.metadata);
    const read = async (instance, query) => {
      const data = await inspect(operation.session, instance, query);
      operation.controls = data?.controls;
      return data;
    };
    const request = sourceInput(proof, operation.property, operation.value);
    const ready = await visual(
      lease,
      operation.session,
      request,
      cases(),
      writer,
      read,
    );
    if (ready.status !== "ready" || !ready.scopes.includes(operation.scope))
      fail("UNSUPPORTED");
    assertLive(operation);
    await visual(
      lease,
      operation.session,
      { ...request, commit: { ticket: ready.ticket, scope: operation.scope, ...(proof.activation && operation.scope==="global" ? {sharedState:proof.activation.id} : {}) } },
      cases(),
      writer,
      read,
    );
    if (!operation.receipt) fail("RECOVERY_REQUIRED");
    return verifySaved(operation, operation.session);
  }
  async function historyWrite(operation) {
    // A watcher can retire an index during asynchronous render inspection.
    // Retry evidence collection once, never an issued reservation or write.
    try {
      return await inspectHistory(operation);
    } catch (error) {
      const original = operation.original;
      if (!original?.reviewed || operation.transaction || operation.persistenceEntered ||
          error?.fault?.code !== "STALE_REVISION" || operation.historyLease?.valid() !== false)
        throw error;
      assertLive(operation);
      if (peek(operation.workspace, operation.intent) !== original)
        fail("HISTORY_CONFLICT");
      return await inspectHistory(operation);
    } finally {
      delete operation.historyLease;
    }
  }
  async function inspectHistory(operation) {
    const undo = operation.intent === "undo";
    const original = peek(operation.workspace,operation.intent);
    if (!original) fail("HISTORY_EMPTY");
    operation.original = original;
    const m = original.liveCommand,
      b = m.binding;
    // History replays the recorded property exactly. A legacy padding record
    // is never reinterpreted as another property.
    operation.property = propertyOf(m);
    operation.scope = m.scope;
    operation.sequence = 1;
    operation.initial = undo ? m.valueAfter : m.valueBefore;
    operation.value = undo ? m.valueBefore : m.valueAfter;
    const lease = await changes.refreshedLease();
    operation.historyLease = lease;
    const expected = undo ? original.after : original.before;
    const targetRevision = undo ? original.before : original.after;
    const deps = m.dependencies.map((d) => ({
      ...d,
      revision: d.path === original.path ? expected : d.revision,
    }));
    try {
      await verifySources(lease, deps);
    } catch {
      fail("HISTORY_CONFLICT");
    }
    const before = sourceText(lease, original.path);
    if (hash(before) !== expected) fail("HISTORY_CONFLICT");
    const patch = undo ? inverseReplacement(m.patch) : m.patch;
    const after = apply(before, patch);
    if (hash(after) !== targetRevision) fail("HISTORY_CONFLICT");
    const owner = lease.resolve(b.owner);
    const parentSite = undo ? b.parent?.siteAfter : b.parent?.siteBefore;
    const history = {
      command: operation.command,
      target: { ...owner, site: undo ? b.siteAfter : b.siteBefore },
      parent: b.parent
        ? { ...lease.resolve(b.parent.path), site: parentSite }
        : null,
      tag: b.tag,
      external: b.external,
      index: b.index,
      siblings: b.siblings,
      parentCount: b.parentCount,
      count: b.count,
      value: operation.initial,
      property: operation.property,
    };
    const previous = operation.workspace.operations.get(
      operation.workspace.latest,
    );
    const ownRenderPending =
      previous?.beforeProof &&
      !previous.recordingFailed &&
      previous.project === operation.project &&
      previous.session === operation.session &&
      previous.receipt?.after.file === lease.resolve(original.path).file &&
      previous.receipt.after.revision === expected &&
      Number.isFinite(previous.savedAt) &&
      now() >= previous.savedAt;
    let waits = 0;
    const waitForOwnRender = async () => {
      assertLive(operation);
      if (
        !ownRenderPending ||
        now() - previous.savedAt >= 6000 ||
        waits++ >= 24
      )
        return false;
      try {
        await verifySources(lease, deps);
      } catch {
        fail("HISTORY_CONFLICT");
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
      assertLive(operation);
      return true;
    };
    const transient = (error) =>
      error?.sourceInvalidated === true ||
      ["BRIDGE_UNAVAILABLE", "TIMEOUT"].includes(
        error?.fault?.code ?? error?.reason,
      );
    let proof, value;
    for (;;) {
      assertLive(operation);
      let selectedView, restored;
      try {
        selectedView = await selection(operation.session);
      } catch (error) {
        if (transient(error) && (await waitForOwnRender())) continue;
        throw error;
      }
      assertLive(operation);
      if (selectedView?.instance) operation.instance = selectedView.instance;
      else {
        if (typeof restoreHistory !== "function") fail("STALE_TARGET");
        let response;
        try {
          response = await restoreHistory(operation.session, history);
        } catch (error) {
          // A stale intent, count or ambiguity is still terminal. A durable
          // own save may precede the new mounted module. Every bounded wait
          // rechecks exact source dependencies before requesting fresh proof.
          if ((transient(error) ||
              (error?.fault?.code ?? error?.reason) === "STALE_REVISION") &&
              (await waitForOwnRender())) continue;
          throw error;
        }
        restored = proofValue(response, response?.instance, operation.property);
        operation.instance = restored.proof.instance;
        assertLive(operation);
      }
      try {
        ({ proof, value } = proofValue(
          await capture(operation.session, operation.instance, operation.property),
          operation.instance,
          operation.property,
          !!b.scenario,
        ));
      } catch (error) {
        if (transient(error) && (await waitForOwnRender())) continue;
        if (
          !restored &&
          ownRenderPending &&
          (error?.fault?.code ?? error?.reason) === "STALE_TARGET"
        ) {
          // The old selected node may retire between these two reads. A
          // new explicit selection is never replaced by the recovery path.
          const currentSelection = await selection(operation.session);
          assertLive(operation);
          if (!currentSelection?.instance && (await waitForOwnRender()))
            continue;
        }
        throw error;
      }
      assertLive(operation);
      if (restored && !same(restored.proof, proof)) fail("STALE_TARGET");
      if (
        same(b.scenario, proof.activation ? {id:proof.activation.id,version:proof.activation.version} : undefined) &&
        value === history.value &&
        same(proof.target, history.target) &&
        same(proof.parent, history.parent) &&
        proof.tag === history.tag &&
        proof.external === history.external &&
        proof.index === history.index &&
        proof.siblings === history.siblings &&
        proof.parentCount === history.parentCount &&
        proof.count === history.count &&
        same(proof.gapOwner??null,b.gapOwner??null)
      )
        break;
      // A source receipt can precede HMR. Wait only for the exact old render
      // of that save, retaining all instance, route, viewport and state-pin
      // bindings. These reads create no transaction and never replay a write.
      if (
        ownRenderPending &&
        same(identity(proof), identity(previous.beforeProof)) &&
        (await waitForOwnRender())
      )
        continue;
      fail("HISTORY_CONFLICT");
    }
    // Revalidate the existing source strategy. History restores the exact old
    // bytes, including removing a caller override introduced by the edit.
    // A regenerated inverse would incorrectly retain that override.
    const reviewed = original.reviewed;
    if (reviewed) {
      if (
        proof.activeStates.length ||
        proof.external ||
        proof.viewport !== reviewed.snapshot.viewport.width ||
        proof.viewportHeight !== reviewed.snapshot.viewport.height ||
        lease.catalog.manifest !== original.manifest
      )
        fail("HISTORY_CONFLICT");
      operation.guards = reviewed.intents.filter((i) => i.protect);
      await checkProtected(operation, proof);
      // Re-prove the exact forward edit from the original source. A conditional
      // leaf never becomes a general-purpose replacement or an agent request.
      const source = {
        file: original.path,
        text: undo ? after : before,
        revision: original.before,
      };
      const row = {
        source,
        property: operation.property,
        initial: m.valueBefore,
        value: m.valueAfter,
        proof: {
          ...proof,
          target: {
            ...proof.target,
            site: reviewed.siteBefore,
            revision: original.before,
          },
        },
      };
      const span = {
        ...reviewed.patch,
        end: reviewed.patch.start + reviewed.patch.expected.length,
      };
      if (!provenBranch(row, span)) {
        const direct = visualSourcePlan(
          lease,
          sourceInput(proof, operation.property, operation.value),
        ).get(m.scope);
        if (!direct || direct.path !== original.path || direct.after !== after)
          fail("HISTORY_CONFLICT");
      }
    } else
      visualSourcePlan(
        lease,
        sourceInput(proof, operation.property, operation.initial),
      );
    const checked = await assessment(
      operation.session,
      operation.instance,
      operation.property,
      operation.value,
      proof,
    );
    if(reviewed&&(!checked.controls||checked.controls.route!==reviewed.snapshot.controls.route||
      checked.controls.index!==reviewed.snapshot.controls.index))fail("HISTORY_CONFLICT");
    operation.controls = checked.controls;
    const liveDeps = await dependencies(lease, checked.dependencies);
    if (!same(liveDeps, deps)) fail("HISTORY_CONFLICT");
    const plan = {
      path: original.path,
      file: lease.resolve(original.path).file,
      before,
      after,
      revision: expected,
      afterRevision: targetRevision,
      owner: b.owner,
      siteBefore: undo ? b.siteAfter : b.siteBefore,
      siteAfter: undo ? b.siteBefore : b.siteAfter,
      tag: b.tag,
      external: b.external,
    };
    operation.plan = plan;
    operation.sourcePreview = previewText(plan);
    operation.metadata = metadata(operation, lease, proof, plan, deps);
    editing(operation, "saving");
    assertLive(operation);
    const writer = scopedWriter(operation, plan, operation.metadata);
    const reservation = writer.begin(plan.path, plan.revision);
    await writer.submit(reservation.change, plan.after, async () => {
      await verifySources(lease, deps);
      const fresh = await assessment(
        operation.session,
        operation.instance,
        operation.property,
        operation.value,
        proof,
      );
      if (!same(fresh, checked)) fail("STALE_TARGET");
      await checkProtected(operation,proof);
    });
    return verifySaved(operation, operation.session);
  }
  async function request(session, input) {
    const parsed = commandRequestSchema.safeParse(input);
    if (!parsed.success) throwFault("INVALID_INPUT");
    input = parsed.data;
    const item = await workspace();
    if (input.action === "history")
      return commandResultSchema.parse({
        state: "history",
        history: counts(item),
        ...(active?.workspace === item
          ? { active: active.command }
          : item.outstanding
            ? { active: item.outstanding }
            : {}),
        ...(item.latest ? { latest: item.latest } : {}),
      });
    if (input.action === "capabilities") {
      try {
        return await available(item, session, input);
      } catch (error) {
        throw Object.assign(Error(), { fault: fault(error) });
      }
    }
    if (["begin", "undo", "redo"].includes(input.action)) {
      const old = existing(item, input);
      if (old) {
        demote(old, session);
        return old.work ?? result(old);
      }
      if(reviewing.has(item))throwFault("BUSY",input.command);
      const operation = newOperation(item, session, input);
      try {
        mayStart(item, session);
        active = operation;
      } catch (error) {
        return rejected(operation, error);
      }
      return launch(operation, canonical(input), async () => {
        await changes.refreshedLease();
        if (!current(operation))
          fail(operation.cancelled ? "CANCELLED" : "STALE_TARGET");
        changes.claim(operation.command);
        return input.action === "begin"
          ? start(operation, input)
          : historyWrite(operation);
      });
    }
    const operation = item.operations.get(input.command);
    if (!operation) throwFault("STALE_TARGET", input.command);
    demote(operation, session);
    if (input.action === "status") return result(operation);
    if (operation.recordingFailed) return result(operation);
    if (input.action === "cancel") {
      operation.cancelled = true;
      if (operation.work) await operation.work;
      if (
        operation.draft &&
        !operation.persistenceEntered &&
        operation.workspace.blocked?.code === "RESET_FAILED"
      ) {
        if (valid(session, item.project)) operation.session = session;
        if (!(await cleanup(operation))) return result(operation);
        operation.workspace.blocked = null;
        operation.workspace.outstanding = undefined;
        operation.result = {
          state: "unchanged",
          command: operation.command,
          reason: "cancel",
        };
        release(operation);
        return result(operation);
      }
      if (operation.result.state !== "editing") return result(operation);
      return launch(operation, canonical(input), async () => {
        if (!(await cleanup(operation))) fail("RESET_FAILED");
        operation.result = {
          state: "unchanged",
          command: operation.command,
          reason: "cancel",
        };
        return result(operation);
      });
    }
    if (input.action === "verifyAgain") {
      if (operation.work) return operation.work;
      if (!savedState(operation.result.state)) return result(operation);
      if (!valid(session, item.project) || closed) return result(operation);
      if (active) throwFault("BUSY", operation.command);
      active = operation;
      operation.cancelled = false;
      operation.session = session;
      return launch(operation, canonical(input), () =>
        verifySaved(operation, session),
      );
    }
    if (operation.session !== session && !operation.recovered)
      throwFault("STALE_TARGET", operation.command);
    // Bad retries are request errors, not permission to tear down a valid
    // draft. A known update is absolute and may be acknowledged out of order.
    if (input.action === "update") {
      if(!appearance.validCommandValue(operation.property??"padding",input.value))throwFault("INVALID_INPUT",operation.command);
      if (operation.updates.has(input.sequence)) {
        if (operation.updates.get(input.sequence) !== input.value)
          throwFault("ID_REUSED", operation.command);
        return result(operation);
      }
      if (input.sequence <= operation.sequence)
        throwFault("STALE_TARGET", operation.command);
      if (operation.updates.size >= 4096) throwFault("BUSY", operation.command);
      if (operation.pending) {
        const pending = JSON.parse(operation.pending);
        if (
          pending.action === "update" &&
          pending.sequence === input.sequence &&
          pending.value !== input.value
        )
          throwFault("ID_REUSED", operation.command);
      }
    }
    if (input.action === "commit" && input.sequence !== operation.sequence)
      throwFault("STALE_TARGET", operation.command);
    if (operation.work) {
      if (operation.pending === canonical(input)) return operation.work;
      throwFault("BUSY", operation.command);
    }
    if (operation.result.state !== "editing") {
      if (input.action === "commit" && input.sequence === operation.sequence)
        return result(operation);
      throwFault("STALE_TARGET", operation.command);
    }
    return launch(operation, canonical(input), () =>
      input.action === "update"
        ? update(operation, input)
        : commit(operation, input),
    );
  }
  async function reset() {
    capabilities.clear();
    const operation = active;
    if (!operation) return;
    operation.cancelled = true;
    if (operation.work) await operation.work;
    if (operation.result.state === "editing") {
      await rejected(operation, { reason: "CANCELLED" });
      release(operation);
    }
  }
  // Called only by the host after successful termination of the owned
  // process. A draft confined to that document is gone. Never infer source
  // recovery or clear a gate for an entered persistence transaction.
  function retireOwnedPreview(session) {
    for(const item of workspaces.values()){
      if(item.blocked?.code!=="RESET_FAILED"||!item.outstanding)continue;
      const operation=item.operations.get(item.outstanding);
      if(!operation||operation.session!==session||operation.work||!operation.draft||
        operation.persistenceEntered||operation.transaction||operation.receipt)continue;
      operation.draft=false;
      item.blocked=null;
      item.outstanding=undefined;
      operation.result={state:"unchanged",command:operation.command,reason:"cancel"};
      release(operation);
    }
  }
  const blocked = (item) => !!(item?.blocked || item?.outstanding);
  function busy() {
    if (closed || active || reviewing.size) return true;
    const project = selected();
    if (!project) return false;
    if (loading.has(project) || failedLoads.has(project)) return true;
    const known = projects.get(project);
    if (known?.project === project) return blocked(known);
    // A catalog ID can renew before the first status/history request has
    // rebound its workspace. Do not reopen a known recovery gate meanwhile.
    try {
      return blocked(workspaces.get(hash(changes.lease().root)));
    } catch {
      return [...workspaces.values()].some(blocked);
    }
  }
  async function mutationBlocked() {
    if (closed || active || reviewing.size) return true;
    if (!selected()) return false;
    // Legacy/MCP mutation routes await this gate on first use, including
    // after host restart. It does not require a running preview, and leaves
    // read-only status/history plus cancellation and shutdown reachable.
    try {
      await workspace();
    } catch {
      return true;
    }
    return busy();
  }
  // Proposal-only inspection. Never allocate a write capability or accept a
  // browser-supplied proof. Only the source planner can report a missing adapter.
  async function hybridCheck(session, instance, property, value, scope) {
    const item = await workspace();
    mayStart(item, session,true);
    const lease = await changes.refreshedLease();
    const { proof, value: initial } = proofValue(
      await capture(session, instance, property),
      instance,
      property,
    );
    // A protected control has no proposed value or transformation. Resolve
    // its baseline here, never from computed values submitted by the studio.
    const protectedControl = value === null;
    if (protectedControl) value = initial;
    const data = await assessment(session, instance, property, value, proof);
    if (
      data.report.assessment.issues.includes("incomplete") ||
      proof.external ||
      proof.index >= proof.siblings ||
      proof.count !== 1 ||
      proof.siblings !== 1
    )
      fail("UNVERIFIED");
    const deps = await dependencies(lease, data.dependencies);
    const path = lease.pathFor ? lease.pathFor(proof.target.file) : lease.authored.find(
      (name) => lease.resolve(name).file === proof.target.file,
    );
    if (!path || lease.resolve(path).revision !== proof.target.revision)
      fail("STALE_REVISION");
    await lease.verifyFile(path);
    const source = {
      file: path,
      text: sourceText(lease, path),
      revision: proof.target.revision,
    };
    let plan;
    try {
      if (!protectedControl) {
        const options = visualSourcePlan(
          lease,
          sourceInput(proof, property, value),
        );
        plan = options.get(scope);
        if (!plan) fail("SCOPE_REQUIRED");
      }
    } catch (error) {
      if (error.fault?.code !== "UNSUPPORTED" || scope !== "instance")
        throw error;
    }
    if (!lease.inputsCurrent() || hash(source.text) !== source.revision)
      fail("STALE_REVISION");
    mayStart(item, session,true);
    const {
      document,
      generation,
      routeInstance,
      viewport,
      viewportHeight,
      target,
      parent,
      tag,
      epoch,
      state,
      layout,
      activeStates,
    } = proof;
    const binding = hash(
      canonical({
        project: item.project,
        session,
        instance,
        catalog: lease.catalog.generation,
        document,
        generation,
        routeInstance,
        viewport,
        viewportHeight,
        target,
        parent,
        tag,
        epoch,
        state,
        layout,
        activeStates,
      }),
    );
    return {
      binding,
      deps,
      controls:data.controls,
      modules:data.dependencies,
      manifest:lease.catalog.manifest,
      project:item.project,
      stamp: hash(
        canonical({
          proof,
          deps,
          source: path,
          scope,
          value,
          protectedControl,
          layoutKey: data.snapshot,
          controls:data.controls,
          candidate: plan?.afterRevision,
        }),
      ),
      proof,
      initial,
      source,
      plan,
      lease,
    };
  }

  // A one-shot visual sample goes through the normal guest draft and recovery
  // lifecycle. There is deliberately no commit transition for this operation.
  async function hybridSample(session, checked, property, value) {
    const item = await workspace();
    mayStart(item, session);
    const command = randomUUID(),
      instance = checked.proof.instance;
    const op = newOperation(item, session, { action: "begin", command });
    active = op;
    const outcome = await launch(
      op,
      canonical({ action: "hybrid-sample", command }),
      async () => {
        if (!checked.lease.inputsCurrent()) fail("STALE_REVISION");
        changes.claim(command);
        op.draft = true;
        const start = await preview(session, {
          action: "begin",
          command,
          instance,
          property,
        });
        if (
          start?.action !== "begin" ||
          start.command !== command ||
          start.instance !== instance ||
          (start.property ?? "padding") !== property ||
          start.value !== checked.initial ||
          !same(start.proof, checked.proof)
        )
          fail("STALE_TARGET");
        assertLive(op);
        const reply = await preview(session, {
          action: "update",
          command,
          sequence: 1,
          value,
        });
        if (
          reply?.action !== "update" ||
          reply.command !== command ||
          reply.instance !== instance ||
          reply.value !== value ||
          reply.sequence !== 1
        )
          fail("UNVERIFIED");
        await new Promise((resolve) => setTimeout(resolve, 900));
        assertLive(op);
        const restored = await preview(session, {
          action: "finish",
          command,
          sequence: 1,
        });
        if (
          restored?.action !== "finish" ||
          restored.command !== command ||
          restored.instance !== instance ||
          restored.sequence !== 1 ||
          restored.value !== value ||
          !same(identity(restored.proof), identity(checked.proof))
        )
          fail("RESET_FAILED");
        op.draft = false;
        assertLive(op);
        if (!checked.lease.inputsCurrent()) fail("STALE_REVISION");
        op.result = { state: "unchanged", command, reason: "cancel" };
        return result(op);
      },
    );
    if (outcome.state !== "unchanged" || op.cancelled)
      fail(outcome.error?.code ?? "STALE_TARGET");
  }
  return {
    hybridCheck,
    hybridSample,
    async persistReviewed(command,version,prepare) {
      const item=await workspace();
      if(closed||item.blocked||item.outstanding)fail("RECOVERY_REQUIRED");
      const inflight=reviewing.get(item);
      if(inflight){
        if(inflight.command!==command)fail("BUSY");
        if(inflight.version!==version)fail("ID_REUSED");
        return inflight.work;
      }
      if(active)fail("BUSY");
      const work=Promise.resolve().then(async()=>{
        let plan,recheck;
        const saved=await changes.persistReviewed(command,version,()=>{
          if(item.operations.has(command))fail("ID_REUSED");
          if(item.operations.size>=4096)fail("BUSY");
          const prepared=prepare();
          plan=prepared.plan;
          recheck=prepared.verify;
          return {...prepared,previous:item.lastTransaction,history:lease=>{
            protectedAt(item,plan.path,plan.revision,plan.proof.target.site,plan.intents);
            const change=plan.intents.find(i=>!i.protect);
            const op={command,workspace:item,sequence:1,intent:"edit",scope:plan.scope,
              property:change.property,initial:change.initial,value:change.value,
              signature:hash(canonical({action:"reviewed",command,version}))};
            return metadata(op,lease,plan.proof,{...plan,owner:plan.path,
              tag:plan.proof.tag,external:false,siteBefore:plan.proof.target.site},plan.dependencies);
          }};
        });
        // Retain status even when M09 could not read back the replacement
        // or the durable receipt could not be added to history in memory.
        const rememberBlocked = result => {
          if(!plan || item.operations.has(command))return;
          const property=plan.intents.find(i=>!i.protect).property;
          item.operations.set(command,{command,workspace:item,project:item.project,
            property,session:plan.session,recordingFailed:true,result});
        };
        if(saved.state==="uncertain"){
          item.blocked=fault({reason:"RECOVERY_REQUIRED"},command);
          item.outstanding=command;
          rememberBlocked({...saved,error:item.blocked});
        }
        if(saved.receipt&&!item.events.has(saved.receipt.transaction)){
          try{
            const event=await changes.outcome(saved.receipt.transaction);
            // Pre-M10 reviewed receipts have no durable command ordinal.
            // A duplicate can read its receipt, never invent a stack position.
            if(!plan&&event?.version===3&&!event.liveCommand&&event.outcome==="saved"&&
               event.reviewed?.command===command&&event.reviewed.version===version)return saved;
            if(!plan||event?.outcome!=="saved"||event.reviewed?.command!==command||
                event.reviewed.version!==version||event.before!==plan.revision||event.after!==plan.afterRevision||
                event.change!==saved.receipt.transaction||!same(receiptFor(item,event,changes.lease()),saved.receipt))
              fail("RECOVERY_REQUIRED");
            reconcile(item,event,changes.lease(),true);
            const op=item.operations.get(command);
            op.session=op.originalSession=plan.session;
            op.recheck=()=>recheck(saved.receipt.transaction,saved.receipt);
            if(saved.state==="verified")Object.assign(op.result,{state:"verified",verification:"matched"});
          }catch{
            item.blocked=fault({reason:"RECOVERY_REQUIRED"},command);
            item.outstanding=command;
            rememberBlocked({state:"saved-unverified",command,receipt:saved.receipt,
              verification:"unverified",error:item.blocked});
            return {state:"saved-unverified",receipt:saved.receipt,error:item.blocked};
          }
        }
        return saved;
      }).catch(error=>{
        if(error?.reason==="RECOVERY_REQUIRED")item.blocked=fault(error,command);
        throw error;
      }).finally(()=>reviewing.delete(item));
      reviewing.set(item,{command,version,work});
      return work;
    },
    // Private M09 handoff. Verification receives a frozen host plan and
    // never calls the coordinator's begin/submit or any history mutator.
    async verifyReviewed(plan,transaction,receipt) {
      const {proof,project,session,command,file,path,revision,afterRevision}=plan;
      const expected={project,command,transaction,intent:"edit",before:{file,revision},
        after:{file,revision:afterRevision}};
      const checks=plan.intents.map(i=>({id:i.property,value:i.protect?i.initial:i.value}));
      const report=await verifyOutcome({receipt:expected,session,checks},receipt,async item=>{
        if(!valid(session,project)||selected()!==project||!plan.controls)return "unverified";
        const observed=await verify(session,{
          file,revision:afterRevision,site:plan.siteAfter,tag:proof.tag,external:false,
          context:base,property:item.id,value:item.value,
          ...(isGap(item.id)?{gapOwner:plan.gaps[item.id]}:{}),
          viewport:{width:proof.viewport,height:proof.viewportHeight},
          controls:{...plan.controls,document:proof.document,routeInstance:proof.routeInstance,
            dependencies:plan.modules.map(m=>m.file===file?expected.after:m)},
        });
        return observed==="checked"?"matched":observed==="different"?"different":"unverified";
      });
      if(report.state==="verified") {
        try {
          const lease=await changes.refreshedLease();
          if(lease.catalog.id!==project || lease.catalog.manifest!==plan.manifest ||
             lease.resolve(path).file!==file ||
             sourceText(lease,path)!==plan.after)fail("STALE_REVISION");
          await verifySources(lease,plan.dependencies.map(d=>d.path===path?{path,revision:afterRevision}:d));
          if(!valid(session,project)||selected()!==project)fail("STALE_TARGET");
        } catch {
          report.state="saved-unverified";
          report.failed.push("source-or-session");
        }
      }
      return report;
    },
    request,
    reset,
    retireOwnedPreview,
    async close() {
      closed = true;
      await reset();
    },
    busy,
    mutationBlocked,
  };
}
