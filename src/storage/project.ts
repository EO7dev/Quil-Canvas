declare const SOURCE: string;
export type Request = {
  scope: string;
  id: string;
  command: string;
  intent: string;
  property: string;
  value: string;
  sequence: number;
  base: string;
};
type Outcome =
  | {
      state: "verified" | "saved-unverified";
      receipt: { transaction: string };
      error?: string;
    }
  | { state: "uncertain" | "unchanged" | "rejected"; error?: string };
interface Project {
  load(): Promise<string>;
  execute(request: Request): Promise<Outcome>;
  verifyAgain(transaction: string): Promise<Outcome>;
  history(): Promise<{ undo: string[]; redo: string[]; pending?: string }>;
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
  async execute() {
    throw Error("Session only");
  },
  async verifyAgain() {
    throw Error("Session only");
  },
  async history() {
    return { undo: [], redo: [] };
  },
};
