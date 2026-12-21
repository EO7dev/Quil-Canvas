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

import type {
  StudioProjects,
  StudioRequest,
} from "../contracts/Quil-Engine-Contract";
declare const studio: StudioProjects;
void studio.select(project, "npm");
// @ts-expect-error Only trusted hosts can choose paths
void studio.choose("/tmp/other");
// @ts-expect-error No source access from the studio
void studio.read(project, file);
// @ts-expect-error The wire protocol never accepts a generic open command
const launch: StudioRequest = ["open", project];

// @ts-expect-error A raw script string cannot authorize execution
const forged: StudioRequest = ["launch",project,"vite"];
// @ts-expect-error Cannot stop an application by project ID
void studio.runtime?.stop(project);
