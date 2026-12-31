import {commit as commitGroup, recoverClaims} from "./file-group.mjs";
// Private coordinator storage. Source bytes and inverse inputs never cross RPC.
import { appearance } from "../src/engine/commands/appearance.mjs";
import { isDeepStrictEqual } from "node:util";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  linkSync,
  rmdirSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { z } from "zod";
import { authored, hash, safe } from "../src/engine/project/disk.ts";
import {
  commandJournalSchema,
  commandPropertySchema,
  commandValueSchema,
} from "../src/engine/commands/protocol.mjs";
import { applyReplacement } from "./transform.mjs";

const uuid = z.uuid(),
  digest = z.string().regex(/^[a-f0-9]{64}$/);
const filePath = z.string().refine((p) => safe(p) && authored.test(p));
const identity = z.strictObject({
  dev: z.string(),
  ino: z.string(),
  mode: z.int().min(0).max(511),
  uid: z.int(),
  gid: z.int(),
});
const box = z.array(z.number().finite()).length(4);
const controls = z.strictObject({
  route: z.string().max(2048),
  index: z.int().min(0).max(64),
  targetBox: box,
  peers: z
    .array(
      z.strictObject({
        tag: z.string().max(64),
        owner: uuid.nullable(),
        ordinal: z.int().min(-1),
        box,
      }),
    )
    .max(64),
});
const dependency = z.strictObject({ path: filePath, revision: digest });
const viewport = z.strictObject({
  width: z.int().positive(),
  height: z.int().positive(),
});
const snapshot = z.strictObject({ controls, viewport });
export const reviewedSchema = z
  .strictObject({
    command: uuid,
    version: uuid,
    scope: z.literal("instance"),
    siteBefore: uuid,
    siteAfter: uuid,
    tag: z.string().min(1).max(64),
    dependencies: z.array(dependency).min(1).max(512),
    snapshot,
    patch: z.strictObject({
      start: z.int().nonnegative(),
      expected: z.string().max(80),
      replacement: z.string().max(80),
    }),
    intents: z
      .array(
        z.strictObject({
          property: commandPropertySchema,
          initial: commandValueSchema,
          value: commandValueSchema.nullable(),
          protect: z.boolean(),
        }),
      )
      .min(1)
      .max(6),
  })
  .refine(
    (r) =>
      r.intents.filter((i) => !i.protect).length === 1 &&
      r.intents.every((i) => i.protect === (i.value === null)) &&
      new Set(r.intents.map((i) => i.property)).size === r.intents.length &&
      new Set(r.dependencies.map((d) => d.path)).size === r.dependencies.length,
  );

const globalMeta=z.strictObject({ticket:uuid,inverse:uuid,ordinal:z.int().positive(),previous:uuid.nullable(),intent:z.enum(["edit","undo","redo"]),beforeVersion:digest,afterVersion:digest});
const max = 32 * 1024 * 1024;
const record = z.strictObject({
  version: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  claim: identity.optional(),
  confirmed: z.literal(true).optional(),
  root: digest,
  workspace: z.string(),
  project: uuid,
  file: uuid,
  manifest: digest,
  pid: z.int().positive(),
  at: z.int().nonnegative(),
  path: filePath,
  change: uuid,
  before: digest,
  after: digest,
  original: z.string(),
  candidate: z.string(),
  target: identity,
  stage: identity.optional(),
  liveCommand: commandJournalSchema.optional(),
  reviewed: reviewedSchema.optional(),
  snapshot: snapshot.optional(),
  dependencies: z.array(dependency).max(512).optional(),
  globals:globalMeta.optional(),
  checksum: digest,
});
const failed = (reason = "RECOVERY_REQUIRED") => {
  throw Object.assign(Error(reason), { reason });
};
const exists = (file) => lstatSync(file, { throwIfNoEntry: false });
const key = (s) => String(s.dev) + ":" + String(s.ino);
const describe = (s) => ({
  dev: String(s.dev),
  ino: String(s.ino),
  mode: Number(s.mode) & 511,
  uid: Number(s.uid),
  gid: Number(s.gid),
});
export const sameFile = (a, b) =>
  a && b && Object.keys(a).every((k) => a[k] === b[k]);
export function rootKey(root) {
  const stat = lstatSync(root, { bigint: true });
  if (!stat.isDirectory() || realpathSync(root) !== root)
    failed("OUTSIDE_ROOT");
  return key(stat);
}
function read(file, limit, code, privateFile = false) {
  const st = lstatSync(file, { bigint: true });
  if (
    !st.isFile() ||
    st.nlink !== 1n ||
    st.size > limit ||
    realpathSync(file) !== file ||
    (privateFile &&
      process.platform !== "win32" &&
      (st.uid !== BigInt(process.getuid()) || Number(st.mode) & 63))
  )
    failed(code);
  const fd = openSync(
    file,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  try {
    const actual = fstatSync(fd, { bigint: true });
    if (!actual.isFile() || actual.nlink !== 1n || key(actual) !== key(st))
      failed(code);
    const bytes = readFileSync(fd);
    const end = fstatSync(fd, { bigint: true });
    if (
      end.ctimeNs !== st.ctimeNs ||
      end.size !== BigInt(bytes.length) ||
      bytes.length > limit
    )
      failed(code);
    return { file, identity: describe(st), revision: hash(bytes), bytes };
  } finally {
    closeSync(fd);
  }
}
export function current(root, path) {
  if (!safe(path) || !authored.test(path)) failed("INVALID_PATH");
  return read(join(root, path), 4194304, "OUTSIDE_ROOT");
}
export function writable(target) {
  const s = lstatSync(target.file);
  if (
    !(s.mode & 0o222) ||
    s.mode & 0o7000 ||
    (process.platform !== "win32" &&
      (s.uid !== process.getuid() || !(s.mode & 0o200)))
  )
    failed("PERMISSION_DENIED");
}
export function flushDir(dir) {
  if (process.platform === "win32") return;
  const fd = openSync(dir, constants.O_RDONLY | (constants.O_DIRECTORY ?? 0));
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function create(file, body, mode = 0o600, opened) {
  const fd = openSync(file, "wx", 0o600);
  const own = fstatSync(fd, { bigint: true });
  try {
    opened?.(describe(own));
    writeFileSync(fd, body);
    if (process.platform !== "win32") fchmodSync(fd, mode);
    fsyncSync(fd);
  } catch (e) {
    // Only remove our own incomplete file, never an exchanged path.
    if (key(lstatSync(file, { bigint: true })) === key(own)) unlinkSync(file);
    throw e;
  } finally {
    closeSync(fd);
  }
}
function checksum({ checksum, pid, ...data }) {
  return hash(JSON.stringify(data));
}
function parseEntry(text, root) {
  const e = JSON.parse(text);
  if (e?.version !== undefined) {
    if (
      !record.safeParse(e).success ||
      e.checksum !== checksum(e) ||
      e.workspace !== rootKey(root) ||
      hash(e.original) !== e.before ||
      hash(e.candidate) !== e.after ||
      (e.version < 4 && e.liveCommand && e.reviewed) ||
      (e.version === 4 && (!e.liveCommand || !e.reviewed))
    )
      failed();
    if (e.version === 4) {
      const m = e.liveCommand,
        r = e.reviewed,
        b = m.binding;
      const changed = r.intents.find((i) => !i.protect);
      if (
        m.intent !== "edit" ||
        m.entry !== r.command ||
        m.command !== r.command ||
        m.scope !== r.scope ||
        m.property !== changed.property ||
        m.valueBefore !== changed.initial ||
        m.valueAfter !== changed.value ||
        b.owner !== e.path ||
        b.siteBefore !== r.siteBefore ||
        b.siteAfter !== r.siteAfter ||
        b.tag !== r.tag ||
        b.external ||
        b.count !== 1 ||
        b.siblings !== 1 ||
        !b.verifiable || m.sequence!==1 ||
        r.intents.some(i=>!appearance.validCommandValue(i.property,i.initial)) ||
        m.signature!==hash(JSON.stringify({action:"reviewed",command:r.command,version:r.version})) ||
        !isDeepStrictEqual(m.dependencies, r.dependencies) ||
        applyReplacement(e.original, r.patch) !== e.candidate
      )
        failed();
    }
    const meta = e.liveCommand ?? e.reviewed;
    if (meta && applyReplacement(e.original, meta.patch) !== e.candidate)
      failed();
    if (e.liveCommand && e.liveCommand.file !== e.file) failed();
    if (
      e.reviewed &&
      !meta.dependencies.some(
        (d) => d.path === e.path && d.revision === e.before,
      )
    )
      failed();
  } else if (
    !e ||
    Object.keys(e).some(
      (k) =>
        ![
          "pid",
          "root",
          "path",
          "change",
          "before",
          "after",
          "at",
          "liveCommand",
        ].includes(k),
    )
  )
    failed();
  if (
    e.root !== hash(root) ||
    !uuid.safeParse(e.change).success ||
    !Number.isSafeInteger(e.pid) ||
    e.pid < 1 ||
    !filePath.safeParse(e.path).success ||
    !digest.safeParse(e.before).success ||
    !digest.safeParse(e.after).success ||
    e.before === e.after
  )
    failed();
  if (e.liveCommand) {
    const m = commandJournalSchema.parse(e.liveCommand);
    if (
      !safe(m.binding.owner) ||
      (m.binding.parent && !safe(m.binding.parent.path)) ||
      m.dependencies.some((d) => !safe(d.path) || !authored.test(d.path))
    )
      failed();
    e.liveCommand = m;
  }
  return e;
}
function withoutSource({ original, candidate, ...rest }, outcome) {
  return { ...rest, outcome };
}
// A crash can leave the project temporarily undiscoverable (missing target
// or two names for one inode). Only reconcile a dead writer at a pinned root.
// Leave live and uncertain records to the normal read-only status path.
export function recoverBeforeDiscovery(
  root,
  state = join(homedir(), ".quil", "transactions"),
) {
  try {
    if (!exists(join(state, hash(root), "pending.json"))) return;
    return journal(root, state).recover(true);
  } catch (error) {
    return { outcome: error.reason === "BUSY" ? "busy" : "uncertain" };
  }
}
const receiptCaches = new WeakMap();
export function journal(root, state, owner = {}) {
  const dir = join(state, hash(root));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = lstatSync(dir, { bigint: true });
  if (
    !stat.isDirectory() ||
    realpathSync(dir) !== dir ||
    (process.platform !== "win32" && stat.uid !== BigInt(process.getuid()))
  )
    failed();
  // Existing v1 directories may have been created with the user's umask.
  if (process.platform !== "win32" && Number(stat.mode) & 0o077) {
    const fd = openSync(
      dir,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      if (key(fstatSync(fd, { bigint: true })) !== key(stat)) failed();
      fchmodSync(fd, 0o700);
    } finally {
      closeSync(fd);
    }
  }
  const pending = join(dir, "pending.json");
  function ensure() {
    if (
      key(lstatSync(dir, { bigint: true })) !== key(stat) ||
      realpathSync(dir) !== dir
    )
      failed();
  }
  let cache = receiptCaches.get(owner);
  if (!cache || cache.root !== root || cache.dir !== dir) {
    cache = { root, dir, records: new Map(), bytes: 0 };
    receiptCaches.set(owner, cache);
  }
  function load(file, completed = false) {
    try {
      ensure();
      const data = read(file, max, "RECOVERY_REQUIRED");
      // Always re-open and hash the actual file. Only reuse successful
      // decoding of identical completed receipts, never a pending recovery.
      const cached = completed && cache.records.get(file);
      const hit = cached && cached.revision === data.revision;
      if (hit && cached.summary.version && cached.summary.workspace !== rootKey(root)) failed();
      const e = hit ? structuredClone(cached.summary)
        : parseEntry(data.bytes.toString("utf8"), root);
      if (
        e.version &&
        process.platform !== "win32" &&
        (data.identity.mode & 63 || data.identity.uid !== process.getuid())
      )
        failed();
      if (completed && !hit) {
        const summary = withoutSource(e);
        const size = Buffer.byteLength(JSON.stringify(summary));
        if (cached) {
          cache.bytes -= cached.size;
          cache.records.delete(file);
        }
        if (size <= 8 * 1024 * 1024) {
          while (cache.bytes + size > 8 * 1024 * 1024 || cache.records.size >= 4096) {
            const first = cache.records.keys().next().value;
            cache.bytes -= cache.records.get(first).size;
            cache.records.delete(first);
          }
          cache.records.set(file, {revision: data.revision, summary: structuredClone(summary), size});
          cache.bytes += size;
        }
      }
      return e;
    } catch {
      failed();
    }
  }
  function encode(entry) {
    entry.checksum = checksum(entry);
    const data = JSON.stringify(entry);
    if (Buffer.byteLength(data) > max) failed("INVALID_PATCH");
    try {
      parseEntry(data, root);
    } catch {
      failed("INVALID_PATCH");
    }
    return data;
  }
  const target = (change, outcome) =>
    join(dir, change + "-" + outcome + ".json");
  function match(entry) {
    const disk = load(pending);
    if (
      disk.change !== entry.change ||
      disk.checksum !== entry.checksum ||
      disk.pid !== entry.pid
    )
      failed();
  }
  // The same exclusive pending path serializes a batch against single-file
  // writes, including those from other hosts. Until durable close, recover
  // only known candidates. An unrelated revision is never rolled back.
  function groupRecord(file=pending) {
    ensure();
    const data=read(file,max,"RECOVERY_REQUIRED",true);
    if(!data.bytes.subarray(0,32).toString().startsWith('{"group":"components-v1",'))return;
    const raw=JSON.parse(data.bytes.toString("utf8"));
    if(!z.strictObject({
      group:z.literal("components-v1"),pid:z.int().positive(),change:uuid,
      workspace:z.string(),files:z.array(z.tuple([filePath,z.string(),z.string()])).min(2).max(32),globals:globalMeta.optional(),checksum:digest
    }).safeParse(raw).success || raw.workspace!==rootKey(root) ||
      checksum(raw)!==raw.checksum || new Set(raw.files.map(f=>f[0])).size!==raw.files.length || (raw.globals&&(raw.files.some(f=>f[1]===f[2])||raw.globals.beforeVersion===raw.globals.afterVersion)))failed();
    return raw;
  }
  function globalEntries() {
    ensure();
    const names=readdirSync(dir).filter(n=>n.endsWith(".json")&&n!=="pending.json");
    if(names.length>4096)failed();
    const events=[];let bytes=0;
    function add(event){if((bytes+=Buffer.byteLength(JSON.stringify(event)))>max*2||events.length>=2048)failed("PROJECT_LIMIT");events.push(event);}
    for(const name of names){
      const file=join(dir,name);
      if(/^[0-9a-f-]{36}-global-group-(saved|unchanged)\.json$/.test(name)){
        const record=groupRecord(file);
        if(!record?.globals||!name.startsWith(record.change+"-"))failed();
        if(name.endsWith("-saved.json"))add({change:record.change,meta:record.globals,files:record.files});
      }else if(/^[0-9a-f-]{36}-(saved|unchanged)\.json$/.test(name)){
        if(!name.endsWith("-saved.json"))continue;
        const summary=load(file,true);
        if(summary.globals){const record=load(file);if(name!==record.change+"-saved.json"||!record.stage)failed();add({change:record.change,meta:record.globals,files:[[record.path,record.original,record.candidate]]});}
      }else failed();
      if(events.length>2048)failed("PROJECT_LIMIT");
    }
    events.sort((a,b)=>a.meta.ordinal-b.meta.ordinal);
    const tickets=new Set();
    for(const [i,e] of events.entries()){
      if(e.meta.ordinal!==i+1||e.meta.previous!==(events[i-1]?.change??null)||tickets.has(e.meta.ticket))failed();
      tickets.add(e.meta.ticket);
    }
    return events;
  }
  function globalOutcome(ticket){
    if(!uuid.safeParse(ticket).success)failed("INVALID_INPUT");
    ensure();if(exists(pending))failed("RECOVERY_REQUIRED");
    const names=readdirSync(dir).filter(n=>n.endsWith("-unchanged.json"));
    if(names.length>4096)failed();let match;
    for(const name of names){
      const path=join(dir,name);
      const entry=name.endsWith("-global-group-unchanged.json")?groupRecord(path):load(path,true);
      if(entry?.globals?.ticket===ticket){if(match||!name.startsWith(entry.change+"-"))failed();match={state:"unchanged",transaction:entry.change};}
    }
    return match;
  }
  function checkGlobal(meta){
    if(!meta)return;
    if(!globalMeta.safeParse(meta).success)failed("INVALID_INPUT");
    const events=globalEntries(),last=events.at(-1);
    if(meta.ordinal!==events.length+1||meta.previous!==(last?.change??null)||events.some(e=>e.meta.ticket===meta.ticket))failed("STALE_REVISION");
  }
  function closeGroup(record,outcome="unchanged"){
    if(!isDeepStrictEqual(groupRecord(),record))failed();
    for(const folder of new Set(record.files.map(([file])=>dirname(join(root,file)))))flushDir(folder);
    if(record.globals){
      const dest=join(dir,record.change+"-global-group-"+outcome+".json");
      if(exists(dest))failed();
      renameSync(pending,dest);
    }else unlinkSync(pending);
    flushDir(dir);
  }
  function batch(change,before,after,active,readSet,globals){
    ensure();
    if(!active()||exists(pending))failed("BUSY");
    checkGlobal(globals);
    const entry={group:"components-v1",pid:process.pid,change,workspace:rootKey(root),
      ...(globals?{globals}:{}),
      files:[...before].map(([file,bytes])=>[file,bytes.toString("utf8"),after.get(file).toString("utf8")])};
    entry.checksum=checksum(entry);
    const encoded=JSON.stringify(entry);
    if(Buffer.byteLength(encoded)>max)failed("PROJECT_LIMIT");
    flushDir(state);create(pending,encoded);
    try {
      flushDir(dir);
      checkGlobal(globals);
      commitGroup(root,before,after,active,readSet,change);
    }catch(error){
      if(error.message?.includes("Rollback conflict"))failed();
      try{closeGroup(entry);}catch{failed();}
      throw error;
    }
    // Source may already have changed. A failed receipt close is never a
    // generic validation error: recover/query the existing transaction.
    try{closeGroup(entry,"saved")}catch{failed();}
  }
  function recoverGroup(entry){
    try{process.kill(entry.pid,0);failed("BUSY")}catch(e){if(e.code!=="ESRCH")throw e}
    const lock=join(dir,"group-recovery");
    mkdirSync(lock,{mode:0o700});
    try{
      if(!isDeepStrictEqual(groupRecord(),entry))failed();
      try{recoverClaims(root,entry.files,entry.change)}catch{failed()}
      const desired=new Map(),disk=new Map();
      const reread=()=>new Map(entry.files.map(([path])=>[path,current(root,path).bytes]));
      for(const [path,original,candidate] of entry.files){
        const target=current(root,path);
        writable(target);
        if(!target.bytes.equals(Buffer.from(original))&&!target.bytes.equals(Buffer.from(candidate)))failed();
        disk.set(path,target.bytes);
        desired.set(path,Buffer.from(original))
      }
      commitGroup(root,disk,desired,()=>isDeepStrictEqual(groupRecord(),entry),reread,entry.change);
      closeGroup(entry);
      return {change:entry.change,outcome:"unchanged"}
    }finally{rmdirSync(lock)}
  }
  function start(entry, previous) {
    ensure();
    if (
      exists(pending) ||
      readdirSync(dir).filter((n) => n.endsWith(".json")).length >= 4096
    )
      failed();
    checkGlobal(entry.globals);
    // Two hosts can load the same history and later observe identical source
    // bytes after an edit/undo cycle. Do not fork the durable command stream.
    let count;
    if (entry.liveCommand) {
      let latest;
      count=scan((event) => {
        const m = event.liveCommand;
        if (!m) return;
        if (
          m.ordinal >= entry.liveCommand.ordinal ||
          m.command === entry.liveCommand.command
        )
          failed("RECOVERY_REQUIRED");
        if (
          event.outcome === "saved" &&
          (!latest || m.ordinal > latest.liveCommand.ordinal)
        )
          latest = event;
      });
      if (latest?.change !== previous) failed("RECOVERY_REQUIRED");
    }
    const data = encode(entry);
    flushDir(state);
    create(pending, data);
    if(entry.globals)try {checkGlobal(entry.globals);}catch(error){match(entry);unlinkSync(pending);flushDir(dir);throw error;}
    // A competing host may have published between the scan and exclusive
    // creation. We own only this untouched pending record, never its receipt.
    if(count!==undefined&&readdirSync(dir).filter(n=>n.endsWith(".json")).length!==count+1){
      match(entry);
      unlinkSync(pending);
      flushDir(dir);
      failed();
    }
    flushDir(dir);
  }
  function update(entry, armed) {
    const temp = join(dir, entry.change + ".arming");
    create(temp, encode(armed));
    match(entry);
    renameSync(temp, pending);
    Object.assign(entry, armed);
    flushDir(dir);
  }
  function paths(entry) {
    const dest = join(root, entry.path);
    const folder = join(dirname(dest), ".quil-" + entry.change + ".claim");
    return {
      dest,
      folder,
      prior: join(folder, "before"),
      marker: join(folder, "installing"),
    };
  }
  function checkFolder(entry, folder) {
    const st = lstatSync(folder, { bigint: true });
    if (
      !st.isDirectory() ||
      realpathSync(folder) !== folder ||
      !sameFile(entry.claim, describe(st)) ||
      (process.platform !== "win32" && Number(st.mode) & 63)
    )
      failed();
  }
  function stage(entry, file) {
    match(entry);
    create(file, entry.candidate, entry.target.mode, (identity) => {
      if (
        identity.uid !== entry.target.uid ||
        identity.gid !== entry.target.gid
      )
        failed("PERMISSION_DENIED");
      const { folder } = paths(entry);
      mkdirSync(folder, { mode: 0o700 });
      const claim = describe(lstatSync(folder, { bigint: true }));
      update(entry, {
        ...entry,
        claim,
        stage: { ...identity, mode: entry.target.mode },
      });
    });
    flushDir(dirname(file));
  }
  function checkStage(entry, file) {
    const data = read(file, 524288, "RECOVERY_REQUIRED");
    if (!sameFile(entry.stage, data.identity) || data.revision !== entry.after)
      failed();
  }
  function checkPrior(entry, prior) {
    const data = read(prior, 4194304, "RECOVERY_REQUIRED");
    if (
      !sameFile(entry.target, data.identity) ||
      data.revision !== entry.before
    )
      failed();
  }

  // Move the actual directory entry into a fresh private directory. No rename
  // ever targets the public name. Both install and abort use create-if-absent.
  function install(entry, file, checkpoint) {
    const { folder, dest, prior, marker } = paths(entry);
    checkFolder(entry, folder);
    if (readdirSync(folder).length) failed();
    // Refuse filesystems without hard links before moving the user's file.
    const probe = join(folder, "probe");
    linkSync(file, probe);
    unlinkSync(probe);
    checkStage(entry, file);
    if (exists(prior)) failed();
    renameSync(dest, prior);
    flushDir(folder);
    flushDir(dirname(dest));
    checkpoint("captured");
    checkPrior(entry, prior);
    // After this durable marker a missing destination could mean that a
    // successful install was deleted externally. Restart must not resurrect it.
    create(marker, entry.change);
    flushDir(folder);
    checkpoint("installing");
    match(entry);
    checkStage(entry, file);
    checkPrior(entry, prior);
    linkSync(file, dest);
  }

  function alias(a, b) {
    const x = lstatSync(a, { bigint: true }),
      y = lstatSync(b, { bigint: true });
    return x.isFile() && y.isFile() && x.nlink === 2n && key(x) === key(y);
  }
  function reconcileClaim(entry, file, aborted) {
    const { folder, dest, prior, marker } = paths(entry);
    if (!entry.claim || !exists(folder)) return;
    checkFolder(entry, folder);
    const probe = join(folder, "probe");
    if (exists(probe)) {
      if (
        !alias(probe, file) ||
        !sameFile(entry.stage, describe(lstatSync(file, { bigint: true })))
      )
        failed();
      unlinkSync(probe);
    }
    if (!exists(prior)) return;
    if (!exists(dest)) {
      if (!aborted && exists(marker)) failed();
      // Restore precisely the displaced entry, including a competing save.
      // Never reconstruct it from journal bytes or displace a later save.
      const st = lstatSync(prior);
      if (!st.isFile() || st.nlink !== 1) failed();
      linkSync(prior, dest);
      flushDir(dirname(dest));
    }
    if (alias(prior, dest)) {
      unlinkSync(prior);
      return;
    }
    if (exists(file) && alias(file, dest)) detach(entry, file);
  }

  // Project discovery rejects hard-linked sources. Retire the staging name
  // before readback, including when resuming an interrupted publication.
  function detach(entry, file) {
    const { dest } = paths(entry);
    if (!alias(file, dest)) failed();
    if (!sameFile(entry.stage, describe(lstatSync(dest, { bigint: true }))))
      failed();
    flushDir(dirname(dest));
    unlinkSync(file);
  }

  function finishClaim(entry, outcome) {
    const { folder, prior, marker, dest } = paths(entry);
    if (outcome === "saved" && !entry.confirmed) {
      checkFolder(entry, folder);
      if (
        read(marker, 128, "RECOVERY_REQUIRED").bytes.toString() !== entry.change
      )
        failed();
      checkPrior(entry, prior);
      update(entry, { ...entry, confirmed: true });
    }
    if (entry.claim && exists(folder)) {
      checkFolder(entry, folder);
      if (exists(prior)) {
        if (outcome !== "saved") failed();
        checkPrior(entry, prior);
        unlinkSync(prior);
      }
      if (exists(marker)) {
        if (
          read(marker, 128, "RECOVERY_REQUIRED").bytes.toString() !==
          entry.change
        )
          failed();
        unlinkSync(marker);
      }
      rmdirSync(folder);
      flushDir(dirname(dest));
    }
    const actual = current(root, entry.path);
    if (
      outcome === "saved"
        ? !sameFile(entry.stage, actual.identity) ||
          actual.revision !== entry.after
        : !sameFile(entry.target, actual.identity) ||
          actual.revision !== entry.before
    )
      failed();
  }
  function settle(entry, aborted = false) {
    match(entry);
    const file = join(
      dirname(join(root, entry.path)),
      ".quil-" + entry.change + ".tmp",
    );
    if (entry.version >= 3) {
      if (rootKey(root) !== entry.workspace) failed();
      reconcileClaim(entry, file, aborted);
    }
    const disk = current(root, entry.path);
    const staged = exists(file);
    let outcome =
      disk.revision === entry.before
        ? "unchanged"
        : disk.revision === entry.after
          ? "saved"
          : null;
    if (entry.version >= 2) {
      if (
        outcome === "saved" &&
        (!entry.stage || staged || !sameFile(entry.stage, disk.identity))
      )
        failed();
      if (
        outcome === "unchanged" &&
        (!sameFile(entry.target, disk.identity) ||
          (entry.stage && !staged && !aborted))
      )
        outcome = null;
      if (staged) checkStage(entry, file);
    } else if (
      staged &&
      read(file, 524288, "RECOVERY_REQUIRED").revision !== entry.after
    )
      failed();
    if (staged) {
      if (outcome === "saved") failed();
      unlinkSync(file);
    }
    if (!outcome) failed();
    if (entry.version >= 3) finishClaim(entry, outcome);
    flushDir(dirname(disk.file));
    match(entry);
    if (
      exists(target(entry.change, "saved")) ||
      exists(target(entry.change, "unchanged"))
    )
      failed();
    renameSync(pending, target(entry.change, outcome));
    flushDir(dir);
    return outcome;
  }
  function scan(visit) {
    ensure();
    const names = readdirSync(dir).filter(
      (n) => n.endsWith(".json") && n !== "pending.json",
    );
    if (names.length > 4096) failed();
    const seen = new Set();
    for (const name of names) {
      if (/^[0-9a-f-]{36}-global-group-(saved|unchanged)\.json$/.test(name)) {
        const g=groupRecord(join(dir,name));if(!g?.globals||!name.startsWith(g.change+"-"))failed();continue;
      }
      if (!/^[0-9a-f-]{36}-(saved|unchanged)\.json$/.test(name)) failed();
      const e = load(join(dir, name), true),
        outcome = name.endsWith("-saved.json") ? "saved" : "unchanged";
      if (
        name !== e.change + "-" + outcome + ".json" ||
        seen.has(e.change) ||
        (e.version && outcome === "saved" && !e.stage)
      )
        failed();
      seen.add(e.change);
      visit(withoutSource(e, outcome));
    }
    if (exists(pending)) {
      const e = load(pending);
      if (seen.has(e.change)) failed();
      visit(withoutSource(e, "uncertain"));
    }
    return names.length;
  }
  return {
    start,
    batch,
    globalEntries,globalOutcome,
    install,
    detach,
    stage,
    checkStage,
    match,
    settle,
    pending,
    busy: () => !!exists(pending),
    savedSource(change) {
      if (!uuid.safeParse(change).success) failed("INVALID_INPUT");
      const entry = load(target(change, "saved"));
      if (entry.change !== change || !entry.stage) failed();
      return entry;
    },
    entries() {
      const list = [];
      scan((e) => {
        if (e.liveCommand) list.push(e);
      });
      return list;
    },
    reviewed(command) {
      let found;
      scan((e) => {
        if (e.reviewed?.command === command) {
          if (found) failed();
          found = e;
        }
      });
      return found;
    },
    outcome(change) {
      if (!uuid.safeParse(change).success) failed("INVALID_INPUT");
      for (const outcome of ["saved", "unchanged"]) {
        const file = target(change, outcome);
        if (exists(file)) {
          const e = load(file);
          if (e.change !== change) failed();
          return withoutSource(e, outcome);
        }
      }
    },
    recover(claimOnly = false) {
      if (!exists(pending)) return;
      const batch=groupRecord();
      if(batch)return recoverGroup(batch);
      const entry = load(pending);
      if (claimOnly && (!(entry.version >= 3) || !entry.claim)) return;
      try {
        process.kill(entry.pid, 0);
        failed("BUSY");
      } catch (e) {
        if (e.code !== "ESRCH") throw e;
      }
      try {
        return { change: entry.change, outcome: settle(entry) };
      } catch {
        failed();
      }
    },
  };
}
