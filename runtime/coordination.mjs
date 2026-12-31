import { changeRegistry } from "./change-registry.mjs";
import { acceptValidation } from "./validation.mjs";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { applyReplacement } from "./transform.mjs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  current,
  journal,
  rootKey,
  sameFile,
  writable,
  flushDir,
} from "./recovery.mjs";
import { hash, safe, authored } from "../src/engine/project/disk.ts";
import { commandJournalSchema } from "../src/engine/commands/protocol.mjs";

export function reject(code) {
  throw Object.assign(Error(code), { reason: code });
}
export function coordinator(
  registry,
  selected,
  {
    state = join(homedir(), ".quil", "transactions"),
    now = Date.now,
    checkpoint = () => {},
    configurationCurrent = () => true,
  } = {},
) {
  const receipts = {};
  const code = changeRegistry(state);
  // Review must remain possible while the mutable source index is stale.
  // Pin the exact root identity separately and never use it as write authority.
  let reviewRoot;
  function clearReview() {
    reviewRoot = undefined;
    code.close();
  }
  async function reviewCode(query) {
    const project = selected();
    const pin = reviewRoot;
    const root = pin?.root ?? registry.reviewDirectory(project);
    function check() {
      if (!project || selected() !== project || pin !== reviewRoot ||
          (!pin && registry.reviewDirectory(project) !== root) ||
          (pin && (pin.project !== project || rootKey(root) !== pin.workspace)))
        reject("STALE_REVISION");
      if (journal(root, state, receipts).busy()) reject("RECOVERY_REQUIRED");
    }
    check();
    const result = await code.review({root, projectId:project},query);
    check();
    return result;
  }
  const held = new Map(),
    conflicts = [];
  let owner,
    generation = 0;
  const inflight = new Set(),
    entering = new Map();
  function available(l) {
    if (inflight.has(l.catalog.id)) reject("BUSY");
    const log = journal(l.root, state, receipts);
    if (log.busy()) log.recover();
  }
  function reset() {
    generation++;
    held.clear();
    conflicts.length = 0;
    owner = undefined;
  }
  function lease() {
    const id = selected();
    if (!id) reject("SELECT_PROJECT");
    const l = registry.lease(id);
    if (!l.inputsCurrent() || !configurationCurrent(id))
      reject("STALE_REVISION");
    return l;
  }
  async function refreshedLease() {
    const project = selected();
    try {
      return lease();
    } catch (error) {
      if (!project || (error.reason ?? error.fault?.code) !== "STALE_REVISION")
        throw error;
      const refreshed = await registry.port.rescan(project);
      if (!refreshed.ok) reject(refreshed.error.code);
      if (project !== selected()) reject("STALE_REVISION");
      return lease();
    }
  }
  function owned(command) {
    return !!owner && owner.command === command && owner.project === selected();
  }
  function authorizeOwner(command) {
    if (command !== undefined) {
      if (!owned(command)) reject("STALE_TARGET");
    } else if (owner?.project === selected()) reject("BUSY");
  }
  function claim(command) {
    if (
      typeof command !== "string" ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(command)
    )
      reject("INVALID_INPUT");
    const l = lease();
    available(l);
    if (owner) {
      if (owned(command)) return;
      reject("BUSY");
    }
    for (const [key, item] of held) {
      if (item.expires <= now() || item.project !== selected())
        held.delete(key);
      else reject("BUSY");
    }
    owner = { command, project: l.catalog.id };
  }
  function release(command) {
    if (owner?.command !== command) return;
    for (const [key, item] of held)
      if (item.owner === command) held.delete(key);
    owner = undefined;
  }
  function begin(path, revision, command) {
    authorizeOwner(command);
    const l = lease(),
      project = l.catalog.id;
    if (!l.authored.includes(path) || !safe(path) || !authored.test(path))
      reject("OUTSIDE_ROOT");
    available(l);
    const original = l.resolve(path);
    const disk = current(l.root, path);
    if (original.revision !== revision || disk.revision !== revision)
      reject("STALE_REVISION");
    for (const [key, item] of held) {
      if (item.expires <= now() || item.project !== project) held.delete(key);
      else if (item.path === path) reject("BUSY");
    }
    if (held.size >= 64) reject("BUSY");
    const item = {
      change: randomUUID(),
      project,
      path,
      revision,
      expires: now() + 300000,
    };
    held.set(item.change, {
      ...item,
      owner: command,
      generation,
      identity: disk.identity,
      workspace: rootKey(l.root),
      file: original.file,
      manifest: l.catalog.manifest,
    });
    return item;
  }
  async function submit(
    change,
    content,
    guard,
    metadata,
    command,
    options = {},
  ) {
    authorizeOwner(command);
    const item = held.get(change);
    if (item && item.owner !== command) reject("BUSY");
    held.delete(change);
    if (!item || item.project !== selected() || item.expires <= now())
      reject("STALE_CHANGE");
    const locked = selected();
    if (inflight.has(locked)) reject("BUSY");
    inflight.add(locked);
    entering.set(change, item);
    try {
      if (
        typeof content !== "string" ||
        !content.isWellFormed() ||
        content.includes("\0") ||
        Buffer.byteLength(content) > 524288
      )
        reject("INVALID_PATCH");
      const after = hash(content);
      if (after === item.revision) reject("NO_CHANGE");
      let liveCommand;
      if (metadata !== undefined) {
        const parsed = commandJournalSchema.safeParse(metadata);
        if (
          !parsed.success ||
          !command ||
          parsed.data.command !== command ||
          !safe(parsed.data.binding.owner) ||
          (parsed.data.binding.parent &&
            !safe(parsed.data.binding.parent.path)) ||
          parsed.data.dependencies.some(
            (d) => !safe(d.path) || !authored.test(d.path),
          )
        )
          reject("INVALID_PATCH");
        liveCommand = parsed.data;
      }
      const { path, project } = item;
      // A different coordinated write may have retired the index. Never rebase
      // the target. Recheck its original identity and revision after refresh.
      const l = await refreshedLease();
      const before = l.resolve(path);
      if (
        before.file !== item.file ||
        before.revision !== item.revision ||
        l.catalog.manifest !== item.manifest
      )
        reject("STALE_REVISION");
      // Studio visual edits supply an internal layout guard. Agent callers
      // cannot submit a function or obtain visual authorization. A failed
      // guard consumes the reservation before any journal or source write.
      const handle = guard ? await guard() : undefined;
      const { reviewed, dependencies = [], snapshot, candidate } = options;
      let authority = handle;
      if (command || reviewed || liveCommand) {
        authority = acceptValidation(handle, candidate);
        if (
          !candidate ||
          candidate.file !== item.file ||
          candidate.path !== path ||
          (candidate.command ?? candidate.meta?.command) !== command ||
          candidate.project !== project ||
          candidate.revision !== item.revision ||
          candidate.after !== content ||
          candidate.afterRevision !== after
        )
          reject("INVALID_PATCH");
        if (reviewed) {
          if (
            liveCommand ||
            !isDeepStrictEqual(reviewed, reviewMetadata(candidate))
          )
            reject("INVALID_PATCH");
        } else if (
          !liveCommand ||
          !isDeepStrictEqual(snapshot, candidate.snapshot) ||
          !isDeepStrictEqual(liveCommand, candidate.meta)
        )
          reject("INVALID_PATCH");
      }
      authorizeOwner(command);
      return await registry.trackWrite(project, () => {
        authorizeOwner(command);
        if (
          !l.inputsCurrent() ||
          !configurationCurrent(project) ||
          selected() !== project
        )
          reject("STALE_REVISION");
        const log = journal(l.root, state, receipts);
        if (log.busy()) reject("RECOVERY_REQUIRED");
        const recheck = () => {
          if (
            item.cancelled ||
            item.generation !== generation ||
            item.expires <= now() ||
            selected() !== project
          )
            reject("STALE_CHANGE");
          authorizeOwner(command);
          if (typeof authority === "function") authority();
          if (
            !l.inputsCurrent() ||
            !configurationCurrent(project) ||
            rootKey(l.root) !== item.workspace
          )
            reject("STALE_REVISION");
          for (const d of liveCommand?.dependencies ??
            reviewed?.dependencies ??
            dependencies) {
            if (
              l.resolve(d.path).revision !== d.revision ||
              current(l.root, d.path).revision !== d.revision
            )
              reject("STALE_REVISION");
          }
          const disk = current(l.root, path);
          writable(disk);
          if (
            !sameFile(item.identity, disk.identity) ||
            disk.revision !== item.revision
          )
            reject("STALE_REVISION");
          if (item.expires <= now()) reject("STALE_CHANGE");
          if (typeof authority === "function") authority();
          return disk;
        };
        const original = recheck();
        const beforeText = original.bytes.toString("utf8");
        if (hash(beforeText) !== item.revision) reject("INVALID_PATCH");
        if (liveCommand) {
          const p = liveCommand.patch;
          try {
            if (applyReplacement(beforeText, p) !== content)
              reject("INVALID_PATCH");
          } catch {
            reject("INVALID_PATCH");
          }
        }
        const stage = join(dirname(original.file), ".quil-" + change + ".tmp");
        const entry = {
          version: reviewed ? 4 : 3,
          root: hash(l.root),
          workspace: item.workspace,
          project,
          file: item.file,
          manifest: item.manifest,
          pid: process.pid,
          path,
          change,
          before: item.revision,
          after,
          at: now(),
          original: beforeText,
          candidate: content,
          target: original.identity,
          ...(dependencies.length ? { dependencies } : {}),
          ...(liveCommand ? { liveCommand } : {}),
          ...(reviewed ? { reviewed, liveCommand: options.history } : {}),
          ...(snapshot ? { snapshot } : {}),
          ...(options.globals ? {globals:options.globals}:{}),
        };
        checkpoint("journal");
        recheck();
        log.start(entry, options.previous);
        reviewRoot = {root:l.root, workspace:entry.workspace, project};
        let replaced = false;
        try {
          checkpoint("journaled");
          recheck();
          log.stage(entry, stage);
          checkpoint("staged");
          checkpoint("replace");
          log.match(entry);
          log.checkStage(entry, stage);
          recheck();
          log.install(entry, stage, checkpoint);
          replaced = true;
          checkpoint("linked");
          log.detach(entry, stage);
          flushDir(dirname(original.file));
          checkpoint("renamed");
        } catch (error) {
          try {
            if (log.settle(entry, !replaced) === "saved") {
              code.saved(entry, options.visual);
              reject("SAVED_RESPONSE_LOST");
            }
          } catch (e) {
            reject(
              e.reason === "SAVED_RESPONSE_LOST"
                ? e.reason
                : "RECOVERY_REQUIRED",
            );
          }
          throw error;
        }
        try {
          checkpoint("readback");
          if (log.settle(entry) !== "saved") reject("RECOVERY_REQUIRED");
          code.saved(entry, options.visual);
        } catch {
          reject("RECOVERY_REQUIRED");
        }
        try {
          checkpoint("published");
        } catch {
          reject("SAVED_RESPONSE_LOST");
        }
        return {
          state: "saved",
          path,
          receipt: {
            project,
            command: liveCommand?.command ?? reviewed?.command ?? change,
            transaction: change,
            intent: liveCommand?.intent ?? "edit",
            before,
            after: { file: item.file, revision: after },
          },
          render: "unverified",
        };
      });
    } catch (e) {
      const reason =
        e.reason ??
        e.fault?.code ??
        {
          EACCES: "PERMISSION_DENIED",
          EPERM: "PERMISSION_DENIED",
          EROFS: "PERMISSION_DENIED",
          ENOSPC: "DISK_FULL",
          EDQUOT: "DISK_FULL",
        }[e.code] ??
        "CHECK_DISK";
      conflicts.unshift({ change, path: item.path, reason });
      if (conflicts.length > 32) conflicts.pop();
      reject(reason);
    } finally {
      entering.delete(change);
      inflight.delete(locked);
    }
  }
  // Internal boundary only. A reviewed operation is looked up by draft id.
  // Neither the studio nor an MCP client supplies a path, source or callback.
  function reviewMetadata(plan) {
    const { command, version } = plan;
    const { start, expected, replacement } = plan.spans[0];
    return {
      command,
      version,
      scope: plan.scope,
      siteBefore: plan.proof.target.site,
      siteAfter: plan.siteAfter,
      tag: plan.proof.tag,
      dependencies: plan.dependencies,
      patch: { start, expected, replacement },
      intents: plan.intents.map(({ property, protect, initial, value }) => ({
        property,
        protect,
        initial,
        value,
      })),
      snapshot: {
        controls: plan.controls,
        viewport: {
          width: plan.proof.viewport,
          height: plan.proof.viewportHeight,
        },
      },
    };
  }
  const deliveries = new Map();
  function persistReviewed(command, version, prepare) {
    const project = selected();
    const key = project + "/" + command;
    const pending = deliveries.get(key);
    if (pending) {
      if (pending.version !== version) reject("ID_REUSED");
      return pending.work;
    }
    const work = Promise.resolve()
      .then(async () => {
        if (!project || project !== selected()) reject("STALE_TARGET");
        const l = await refreshedLease();
        const log = journal(l.root, state, receipts);
        const lookup = () => {
          const prior = log.reviewed(command);
          if (!prior) return;
          if (prior.reviewed.version !== version) reject("ID_REUSED");
          if (prior.outcome === "uncertain")
            return { state: "uncertain", transaction: prior.change, command };
          if (prior.outcome === "unchanged")
            return { state: "rejected", command, reason: "WRITE_FAILED" };
          return {
            state: "saved-unverified",
            receipt: {
              project: prior.project,
              command,
              transaction: prior.change,
              intent: "edit",
              before: { file: prior.file, revision: prior.before },
              after: { file: prior.file, revision: prior.after },
            },
          };
        };
        if (log.busy()) {
          try {
            log.recover();
          } catch {
            return lookup() ?? reject("RECOVERY_REQUIRED");
          }
        }
        const delivered = lookup();
        if (delivered) return delivered;
        const { plan, consume, verify, history, previous } = prepare();
        if (
          plan.project !== project ||
          plan.command !== command ||
          plan.version !== version ||
          plan.manifest !== l.catalog.manifest ||
          l.resolve(plan.path).file !== plan.file ||
          plan.spans.length !== 1 ||
          hash(plan.after) !== plan.afterRevision ||
          hash(plan.before) !== plan.revision
        )
          reject("INVALID_PATCH");
        const reviewed = reviewMetadata(plan);
        claim(command);
        let change;
        try {
          change = begin(plan.path, plan.revision, command).change;
          let saved;
          try {
            saved = await submit(
              change,
              plan.after,
              consume,
              undefined,
              command,
              { reviewed, candidate: plan, history: history(l), previous },
            );
          } catch (error) {
            let known;
            try {
              known = lookup();
            } catch {
              return { state: "uncertain", command, transaction: change };
            }
            if (known?.state === "saved-unverified") saved = known;
            else if (
              known?.state === "uncertain" ||
              error.reason === "RECOVERY_REQUIRED"
            )
              return { state: "uncertain", command, transaction: change };
            else throw error;
          }
          const receipt = saved.receipt;
          try {
            const report = await verify(change, receipt);
            return {
              state: report.state,
              receipt,
              passed: report.passed,
              failed: report.failed,
              unchecked: report.unchecked,
            };
          } catch {
            return { state: "saved-unverified", receipt };
          }
        } finally {
          release(command);
        }
      })
      .finally(() => deliveries.delete(key));
    deliveries.set(key, { version, work });
    return work;
  }
  return {
    begin,
    submit,
    persistReviewed,
    reviewCode,
    batch(change,before,after,active,read,globals){
      const l=lease();
      if(!owned(change))reject("STALE_TARGET");
      return journal(l.root,state,receipts).batch(change,before,after,active,read,globals)
    },
    globalEntries(){
      // Receipt lookup does not need a live mutable index. An authored write
      // can invalidate the catalog before its acknowledgement is delivered.
      const project=selected(),pin=reviewRoot;
      const root=pin?.root??registry.reviewDirectory(project);
      if(!project||!root||(pin&&(pin.project!==project||pin.workspace!==rootKey(root))))reject("STALE_TARGET");
      const log=journal(root,state,receipts);if(log.busy())reject("RECOVERY_REQUIRED");
      const events=log.globalEntries();
      if(project!==selected()||pin!==reviewRoot||(!pin&&registry.reviewDirectory(project)!==root))reject("STALE_TARGET");
      return events;
    },
    globalOutcome(ticket){
      // Receipt lookup does not need a live mutable index. An authored write
      // can invalidate the catalog before its acknowledgement is delivered.
      const project=selected(),pin=reviewRoot;
      const root=pin?.root??registry.reviewDirectory(project);
      if(!project||!root||(pin&&(pin.project!==project||pin.workspace!==rootKey(root))))reject("STALE_TARGET");
      const log=journal(root,state,receipts);if(log.busy())reject("RECOVERY_REQUIRED");
      const events=log.globalOutcome(ticket);
      if(project!==selected()||pin!==reviewRoot||(!pin&&registry.reviewDirectory(project)!==root))reject("STALE_TARGET");
      return events;
    },
    async refreshBatch(project) {
      if(project!==selected())reject("STALE_TARGET");
      const res=await registry.port.rescan(project);
      if(!res.ok)reject(res.error.code);
    },
    recordMerge(root, before, after, intent) {
      // Called synchronously only after the transaction verified the full tree.
      const project = selected();
      try {
        if (!project || root !== (reviewRoot?.root ?? registry.reviewDirectory(project)))
          throw Error();
        reviewRoot = { root, project, workspace: rootKey(root) };
        for (const path of new Set([...before.keys(), ...after.keys()])) {
          const a = before.get(path), b = after.get(path);
          if (a && b && a.equals(b)) continue;
          code.agent({
            project, path, change: randomUUID(), at: Date.now(), intent,
            before: hash(a ?? ""), after: hash(b ?? ""),
          }, a?.toString() ?? "", b?.toString() ?? "");
        }
      } catch { code.unavailable(); }
    },
    clearReview,
    verifyCode: code.verify,
    reset,
    lease,
    refreshedLease,
    claim,
    release,
    owned,
    project: selected,

    pending() {
      return journal(lease().root, state, receipts).busy();
    },
    async events() {
      const l = await refreshedLease();
      return journal(l.root, state, receipts).entries();
    },
    async outcome(change) {
      const l = await refreshedLease();
      return journal(l.root, state, receipts).outcome(change);
    },
    cancel(change) {
      const pending = entering.get(change);
      if (pending) pending.cancelled = true;
      return held.delete(change) || !!pending;
    },
    conflicts,
    recover: () => journal(lease().root, state, receipts).recover(),
  };
}
