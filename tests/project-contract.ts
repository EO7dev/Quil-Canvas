import type {
  ProjectPort,
  FileId,
  ProjectId,
} from "../contracts/Quil-Engine-Contract";
import { createRegistry } from "../src/engine/project/registry.ts";
const port: ProjectPort = createRegistry().port;
declare const project: ProjectId, file: FileId;
void port.read(project, file);
// @ts-expect-error A file is not a project
void port.read(file, project);
// @ts-expect-error Only a host-issued grant can authorize discovery
void port.discover("/tmp/app");
// @ts-expect-error Revision-aware reads require opaque file identities
void port.read(project, "src/App.tsx");
