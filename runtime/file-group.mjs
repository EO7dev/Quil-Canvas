import * as fs from "node:fs";
import { join, dirname } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
export function ensure(ok, msg) {
  if (!ok) throw Error(msg);
}
export function valid(path) {
  ensure(
    path.length <= 240 &&
      path
        .split("/")
        .every(
          (p) =>
            /^[a-zA-Z0-9_@()[\]-][a-zA-Z0-9_@.()[\]-]*$/.test(p) &&
            !p.endsWith(".") &&
            !/^(node_modules|dist|build|coverage|scripts|\.git|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(
              p,
            ),
        ) &&
      /\.(?:[jt]sx?|css)$/.test(path) &&
      !/(^|\/)(?:[^/]*\.config|middleware|instrumentation|proxy|server)\./i.test(
        path,
      ),
    "Unsupported source path",
  );
}
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const identity=stat=>stat?.isFile()?{dev:String(stat.dev),ino:String(stat.ino)}:null;
const same=(a,b)=>!!a&&!!b&&a.dev===b.dev&&a.ino===b.ino;
const stat=path=>fs.lstatSync(path,{throwIfNoEntry:false,bigint:true});
function sync(path){
  if(process.platform==="win32"&&fs.lstatSync(path).isDirectory())return;
  const fd=fs.openSync(path,"r");try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function claimPath(root,p,change){
  ensure(/^[0-9a-f-]{36}$/i.test(change),"Invalid group transaction");
  return join(dirname(join(root,p)),".quil-group-"+change+"-"+hash(p).slice(0,16));
}
function replace(root, p, old, next,change) {
  valid(p);
  let dir = root;
  for (const component of p.split("/").slice(0, -1)) {
    dir = join(dir, component);
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) fs.mkdirSync(dir);
    ensure(
      fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir,
      "Unsafe directory",
    );
  }
  const target = join(root, p);
  // Preserve the displaced directory entry in a private directory. Publishing
  // via link is create-if-absent: an external save can never be overwritten by
  // a compare-then-rename of the candidate onto the public pathname.
  const check = (path, expected) => {
    const stat = fs.lstatSync(path, { throwIfNoEntry: false });
    ensure(
      expected
        ? stat?.isFile() && stat.nlink === 1 && fs.readFileSync(path).equals(expected)
        : !stat,
      "Source changed during merge",
    );
    return stat;
  };
  const original = check(target, old);
  const folder = claimPath(root,p,change);
  fs.mkdirSync(folder,{mode:0o700});
  const stage = join(folder,"candidate"), prior = join(folder,"prior"), claim=join(folder,"claim.json"), marker=join(folder,"installing");
  const originalIdentity=identity(stat(target));
  let captured = false, installed = false, retain = false;
  try {
    if(next) {
      fs.writeFileSync(stage, next, { flag: "wx", mode: original?.mode ?? 0o666 });
      if(original) {
        fs.chmodSync(stage, original.mode & 0o777);
        // Group writes must not silently change source ownership.
        const stat=fs.lstatSync(stage);
        ensure(stat.uid===original.uid&&stat.gid===original.gid,"Source ownership changed during merge");
      }
      sync(stage);
    }
    fs.writeFileSync(claim,JSON.stringify({old:old?hash(old):null,next:next?hash(next):null,original:originalIdentity,candidate:identity(stat(stage))}),{flag:"wx",mode:0o600});
    sync(claim);sync(folder);sync(dir);
    check(target, old);
    if(old) {
      // The actual entry (even a concurrent replacement) is retained.
      fs.renameSync(target, prior);
      captured = true;
      sync(folder);sync(dir);
      const actual = check(prior,old);
      ensure(actual.dev===original.dev&&actual.ino===original.ino,"Source changed during merge");
    }
    if(next) {
      fs.writeFileSync(marker,change,{flag:"wx",mode:0o600});
      sync(marker);sync(folder);
      fs.linkSync(stage,target);
      installed=true;
      sync(dir);
      // Retire the private alias before the caller's independent readback.
      fs.unlinkSync(stage);
    } else check(target, undefined);
    if(captured) {
      fs.unlinkSync(prior);
      captured=false;
    }
  } catch(error) {
    // Once the new entry is installed, its outcome is uncertain. Never delete
    // a destination that another writer may already have replaced.
    if(installed){retain=true;throw Error("Rollback conflict. Inspect the session files before continuing.",{cause:error});}
    if(captured) {
      try {
        fs.linkSync(prior,target);
        fs.unlinkSync(prior);
        sync(dir);
        captured=false;
      } catch(restoreError) {
        retain=true;
        throw Error("Rollback conflict. Inspect the session files before continuing.",{cause:restoreError});
      }
    }
    throw error;
  } finally {
    if(!retain&&!captured) {
      try{
        fs.rmSync(stage,{force:true});fs.rmSync(marker,{force:true});fs.rmSync(claim,{force:true});
        fs.rmdirSync(folder);sync(dir);
      }catch(error){throw Error("Rollback conflict. Inspect the session files before continuing.",{cause:error});}
    }
  }
}
export function commit(root, before, after, active, read, change=randomUUID()) {
  ensure(active() && isDeepStrictEqual(read(root), before), "Stale source");
  const done = [];
  try {
    for (const p of new Set([...after.keys(), ...before.keys()])) {
      if (after.has(p) && before.get(p)?.equals(after.get(p))) continue;
      ensure(active(), "Session expired");
      replace(root, p, before.get(p), after.get(p),change);
      done.push(p);
    }
    ensure(
      active() && isDeepStrictEqual(read(root), after),
      "Concurrent source change",
    );
  } catch (e) {
    let failed = false;
    for (const p of done.reverse())
      try {
        replace(root, p, after.get(p), before.get(p),change);
      } catch {
        failed = true;
      }
    ensure(
      !failed,
      "Rollback conflict. Inspect the session files before continuing.",
    );
    throw e;
  }
}


// Recovery is called only after the journal's exclusive dead-writer check.
// It uses the known transaction paths, never scans unrelated hidden folders.
export function recoverClaims(root,files,change){
  for(const [p,before,after] of files){
    valid(p);
    const target=join(root,p),dir=dirname(target),folder=claimPath(root,p,change);
    if(!stat(folder))continue;
    const fail=()=>{throw Error("Rollback conflict. Inspect the session files before continuing.")};
    if(fs.realpathSync(dir)!==dir||!stat(folder)?.isDirectory()||fs.realpathSync(folder)!==folder)fail();
    const entries=fs.readdirSync(folder);
    if(entries.some(x=>!["candidate","prior","claim.json","installing"].includes(x)))fail();
    const stage=join(folder,"candidate"),prior=join(folder,"prior"),claim=join(folder,"claim.json"),marker=join(folder,"installing");
    const a=hash(Buffer.from(before)),b=hash(Buffer.from(after));
    const matches=(file,digest)=>{const s=stat(file);return s?.isFile()&&s.size<=BigInt(4194304)&&hash(fs.readFileSync(file))===digest};
    if(!stat(claim)){
      // No publication could start before claim persistence. A prior or
      // marker without a claim is corruption, not permission to cleanup.
      if(stat(prior)||stat(marker)||(!matches(target,a)&&!matches(target,b)))fail();
      if(stat(stage)&&!matches(stage,a)&&!matches(stage,b))fail();
    }else{
      if(!stat(claim).isFile()||stat(claim).nlink!==1n||stat(claim).size>4096n)fail();
      let c;try{c=JSON.parse(fs.readFileSync(claim,"utf8"))}catch{fail()}
      if(!c||!((c.old===a&&c.next===b)||(c.old===b&&c.next===a)))fail();
      const targetId=identity(stat(target)),priorId=identity(stat(prior)),stageId=identity(stat(stage));
      if(stat(prior)&&(!same(priorId,c.original)||!matches(prior,c.old)))fail();
      if(stat(stage)&&(!same(stageId,c.candidate)||!matches(stage,c.next)))fail();
      if(stat(marker)&&(!stat(marker).isFile()||stat(marker).nlink!==1n||stat(marker).size>128n||fs.readFileSync(marker,"utf8")!==change))fail();
      if(!targetId){
        // No install marker: known capture before publication. Never
        // resurrect an externally deleted candidate after the marker.
        if(!priorId||stat(marker))fail();
        fs.linkSync(prior,target);sync(dir);
      }else if(same(targetId,c.original)){
        if(!matches(target,c.old))fail();
      }else if(same(targetId,c.candidate)){
        if(!stat(marker)||!matches(target,c.next))fail();
      }else fail();
    }
    // The public entry is known, and exact bytes will still be independently
    // compared by group recovery before any compensating transaction.
    for(const file of [stage,prior,marker,claim])fs.rmSync(file,{force:true});
    fs.rmdirSync(folder);sync(dir);
  }
}
