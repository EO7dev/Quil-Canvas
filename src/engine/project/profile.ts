import type {
  FileId,
  ProjectId,
  Revision,
} from "../../../contracts/Quil-Engine-Contract";
import type { Registry } from "./registry.ts";
import { fail, stale } from "./disk.ts";
import { attempt } from "../mapping/result.ts";

interface Mounted {
  project: ProjectId;
  generation: number;
  file: FileId;
  revision: Revision;
  component: string;
  route: string;
  selected: string;
  ids: string[];
  theme: string;
  conditions: string[];
  repeated: boolean;
}
// This joins a trusted runtime inventory with the static index. It only
// narrows existing evidence. It never invents slots from static names.
export function buildProfile(
  lease: ReturnType<Registry["lease"]>,
  mount: Mounted,
  evidence: {
    members: Record<string, string[]>;
    componentUses: string[];
    pageUses: string[];
    overrides: string[];
    unknown: string[];
    slots: Record<string, unknown>;
    range: [number, number];
    probe: number;
    page: string;
    slot: string;
  },
) {
  return attempt("project", async () => {
    const c = lease.catalog;
    if (
      !lease.valid() ||
      !lease.inputsCurrent() ||
      mount.project !== c.id ||
      mount.generation !== c.generation
    )
      stale("mounted component");
    const at = mount.component.lastIndexOf("#"),
      name = mount.component.slice(at + 1);
    if (at <= 0) fail("AMBIGUOUS_SOURCE", "Missing component source.");
    const resolved = lease.resolve(mount.component.slice(0, at));
    if (resolved.file !== mount.file || resolved.revision !== mount.revision)
      stale("component definition");
    await lease.verifyFile(mount.component.slice(0, at));
    if (!lease.valid()) stale("mounted component");
    const matches = c.components.filter(
      (item) => item.name === name && item.file === mount.file,
    );
    const ids = evidence.members[mount.route];
    const unique = (list: string[]) =>
      Array.isArray(list) &&
      list.every((x) => typeof x === "string" && x.length > 0) &&
      new Set(list).size === list.length;
    if (
      matches.length !== 1 ||
      !unique(ids) ||
      !unique(mount.ids) ||
      !unique(evidence.componentUses) ||
      !unique(evidence.pageUses) ||
      !ids.includes(mount.selected) ||
      !mount.ids.includes(mount.selected) ||
      !mount.theme ||
      !mount.conditions.length
    )
      fail("AMBIGUOUS_SOURCE", "Missing or ambiguous live consumers.");
    const expected = ids.filter((id) => evidence.componentUses.includes(id));
    if (
      expected.length !== mount.ids.length ||
      expected.some((id) => !mount.ids.includes(id)) ||
      evidence.pageUses.length !== expected.length ||
      evidence.pageUses.some((id) => !expected.includes(id))
    )
      fail("STALE_TARGET", "Mounted consumers changed.");
    const unknown = new Set([...evidence.unknown, ...c.unresolved]);
    for (const p of c.pages)
      if (
        p.unresolved ||
        !p.pattern ||
        p.parameters.length ||
        !Object.hasOwn(evidence.members, p.pattern)
      )
        unknown.add("Unverified page " + p.id);
    if (!c.pages.some((p) => p.pattern === mount.route))
      unknown.add("Unknown route");
    const profile = structuredClone({
      ...evidence,
      component: mount.component,
      definition: name,
      revision: mount.revision,
      selected: mount.selected,
      route: mount.route,
      unknown: [...unknown],
      context: {
        project: c.id,
        generation: c.generation,
        theme: mount.theme,
        conditions: mount.conditions,
        repeated: mount.repeated,
      },
    });
    return profile;
  });
}
