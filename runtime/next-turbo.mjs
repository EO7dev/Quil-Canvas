// Native Turbopack resolves dependency symlinks within its hermetic root.
// Materialize an isolated dependency view rather than expand that root to
// an unrelated parent. Bound traversal and reject external symlink targets.
import { constants, existsSync, lstatSync, mkdirSync, readlinkSync,
  realpathSync, readdirSync, symlinkSync, openSync, fstatSync, closeSync, readSync, writeSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export function mirrorTurboDependencies(installed, destination) {
  const root = realpathSync(installed);
  if (!lstatSync(root).isDirectory()) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
  let entries = 0, bytes = 0;
  const buffer = Buffer.alloc(1024*1024);
  const same = (a,b) => a.dev===b.dev && a.ino===b.ino && a.size===b.size && a.ctimeMs===b.ctimeMs && a.mtimeMs===b.mtimeMs;
  function within(path) {
    const rel = relative(root, path);
    if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel))
      throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
    return rel;
  }
  function visit(source, target, depth) {
    if (++entries > 150000 || depth > 64) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
    const s = lstatSync(source);
    if (s.isDirectory()) {
      if (realpathSync(source) !== source) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
      mkdirSync(target, { recursive: true });
      for (const name of readdirSync(source)) {
        // Package-manager caches are not authored inputs or needed at runtime.
        if (depth === 0 && (name === ".cache" || name === ".vite")) continue;
        visit(join(source, name), join(target, name), depth + 1);
      }
      if (!same(s,lstatSync(source)) || realpathSync(source)!==source) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
    } else if (s.isSymbolicLink()) {
      const link = resolve(dirname(source), readlinkSync(source));
      const resolved = realpathSync(link);
      within(resolved);
      const dest = join(destination, within(link));
      if(!same(s,lstatSync(source)) || realpathSync(source)!==resolved) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
      const directory=lstatSync(resolved).isDirectory();
      symlinkSync(process.platform==="win32"&&directory?dest:relative(dirname(target),dest),target,
        directory?(process.platform==="win32"?"junction":"dir"):"file");
    } else if (s.isFile()) {
      bytes += s.size;
      if (bytes > 2 * 1024 * 1024 * 1024 || s.size > 512 * 1024 * 1024 || realpathSync(source)!==source)
        throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
      const input = openSync(source,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
      try {
        const opened=fstatSync(input);
        if(!opened.isFile()||!same(s,opened)) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
        const output=openSync(target,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL,opened.mode & 0o777);
        try {
          let total=0;
          while(total<opened.size){
            const count=readSync(input,buffer,0,Math.min(buffer.length,opened.size-total),null);
            if(!count)throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
            for(let pos=0;pos<count;){
              const written=writeSync(output,buffer,pos,count-pos);
              if(!written)throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
              pos+=written;
            }
            total+=count;
          }
          if(readSync(input,buffer,0,1,null)!==0 || !same(opened,fstatSync(input)) ||
             !same(opened,lstatSync(source)) || realpathSync(source)!==source)
            throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
        } finally { closeSync(output); }
      } finally { closeSync(input); }
    } else throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
  }
  if (existsSync(destination)) throw Error("NEXT_DEPENDENCIES_UNSUPPORTED");
  visit(root, destination, 0);
}

// Turbopack does not expose Webpack's compilation-completion hooks. Instead
// create a fresh dev process and disposable build cache for each authored
// mirror generation. Lazy route compilation therefore starts against the
// new bytes, even if a document request beats the watcher.
import { fork } from "node:child_process";
import { request } from "node:http";
import { once } from "node:events";
import { rmSync } from "node:fs";
import { connect } from "node:net";

export function nextTurboServer(dir) {
  let active;
  let closed = false;
  let retiring;
  function stop() {
    return retiring ??= retire().finally(()=>{retiring=undefined;});
  }
  async function retire() {
    const a = active;
    active = undefined;
    if (!a) return;
    for (const socket of a.sockets) socket.destroy();
    if (a.child.exitCode === null && a.child.signalCode === null) {
      const exited = once(a.child, "exit");
      a.child.kill("SIGTERM");
      const timeout = new Promise(resolve => setTimeout(resolve, 1200).unref());
      await Promise.race([exited, timeout]);
      if (a.child.exitCode === null && a.child.signalCode === null) {
        a.child.kill("SIGKILL");
        await exited;
      }
    }
  }
  return {
    quiesce: stop,
    async restart() {
      if (closed) throw Error("NEXT_BUILD_FAILED");
      await stop();
      if(closed)throw Error("NEXT_BUILD_FAILED");
      // Never let an old persistent compiler cache satisfy a new revision.
      rmSync(join(dir, ".next"), { recursive: true, force: true });
      const child = fork(new URL("./next-turbo-child.mjs", import.meta.url), [], {
        cwd: dir, stdio: ["ignore","ignore","ignore","ipc"], execArgv: [],
        env: { ...process.env, NODE_OPTIONS: "", NEXT_TELEMETRY_DISABLED: "1" },
      });
      const a = active = { child, sockets: new Set(), upgrades:new Set() };
      try {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("NEXT_BUILD_TIMEOUT")), 12000);
          const rejectBuild = () => { clearTimeout(timer); reject(Error("NEXT_BUILD_FAILED")); };
          child.once("exit", rejectBuild);
          child.once("error", rejectBuild);
          child.once("message", msg => {
            clearTimeout(timer);
            if (active !== a || !Number.isInteger(msg?.port) || msg.port < 1024 || msg.port > 65535)
              return rejectBuild();
            a.port = msg.port;
            resolve();
          });
        });
      } catch (error) {
        await stop();
        throw error;
      }
    },
    request(req, res, servingFrame) {
      const a = active;
      if (!a?.port || a.child.exitCode !== null || a.child.signalCode !== null)
        throw Error("NEXT_BUILD_FAILED");
      const target = request({
        hostname: "127.0.0.1", port: a.port, method: req.method,
        path:req.url, headers: {...req.headers, connection:"close"}, agent:false,
      }, response => {
        if (active !== a || res.destroyed) {
          response.destroy();
          res.destroy();
          return;
        }
        // The Next custom server installs its upgrade handler lazily on
        // the first HTTP request. Readiness of the listener is insufficient.
        if(response.statusCode===200 && response.headers["content-type"]?.includes("text/html"))servingFrame?.();
        a.ready=true;
        for(const resume of a.upgrades)resume();
        res.writeHead(response.statusCode, response.headers);
        response.once("aborted",()=>res.destroy());
        response.once("error",()=>res.destroy());
        response.pipe(res);
      });
      target.on("socket", socket => {
        a.sockets.add(socket);
        socket.once("close", () => a.sockets.delete(socket));
      });
      target.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(503, {"Cache-Control":"no-store"});
          res.end("Next preview unavailable: NEXT_BUILD_FAILED");
        } else res.destroy();
      });
      target.setTimeout(30000, () => target.destroy());
      req.once("aborted", () => target.destroy());
      res.once("close", () => target.destroy());
      req.pipe(target);
    },
    upgrade(req, socket, head) {
      const a = active;
      if (!a?.port || a.child.exitCode !== null || a.child.signalCode !== null) {
        socket.destroy();
        return;
      }
      if(!a.ready){
        if(a.upgrades.size>=32)return socket.destroy();
        const timer=setTimeout(()=>socket.destroy(),15000);
        const release=()=>{
          clearTimeout(timer);
          a.upgrades.delete(resume);
          a.sockets.delete(socket);
          socket.off("close",release);
        };
        const resume=()=>{
          release();
          if(active===a&&!socket.destroyed)this.upgrade(req,socket,head);
          else socket.destroy();
        };
        a.upgrades.add(resume);
        a.sockets.add(socket);
        socket.once("close",release);
        return;
      }
      const target = connect(a.port, "127.0.0.1");
      a.sockets.add(socket);
      a.sockets.add(target);
      const close = () => { socket.destroy(); target.destroy(); };
      socket.once("close", () => { a.sockets.delete(socket); close(); });
      target.once("close", () => { a.sockets.delete(target); close(); });
      socket.once("error", close);
      target.once("error", close);
      target.once("connect", () => {
        if (active !== a) return close();
        target.write(req.method + " " + req.url + " HTTP/" + req.httpVersion + "\r\n" +
          req.rawHeaders.reduce((lines, value, i, all) => i % 2 ? lines : lines + value + ": " + all[i + 1] + "\r\n", "") + "\r\n");
        if (head.length) target.write(head);
        socket.pipe(target).pipe(socket);
      });
    },
    async close() { closed = true; await stop(); },
  };
}
