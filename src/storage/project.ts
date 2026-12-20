// Electron supplies the bridge. The portable demo holds edits in memory.
declare const SOURCE: string;
interface Project {
  load(): Promise<string>;
  save(before: string, after: string): Promise<void>;
}
declare global {
  interface Window {
    quil?: Project;
  }
}
export const persistent = Boolean(window.quil);
export const project: Project = window.quil ?? {
  async load() {
    return SOURCE;
  },
  async save() {
    /* Session-only history lives in useEditor. */
  },
};
