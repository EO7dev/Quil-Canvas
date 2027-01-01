/** Quil Canvas • MVP engine contract 0.13 • Hybrid design, existing wire 0.12.
 * Public application surface: QuilEngine. Everything else is a data type or
 * an internal port. Use runtime validation at every process boundary.
 */
export type Id<K extends string> = string & { readonly __kind: K };
export type ProjectId = Id<"project">;
export type FileId = Id<"file">;
export type Revision = Id<"file-revision">;
export type SessionId = Id<"runtime">;
export type InstanceId = Id<"mounted-instance">;
export type CommandId = Id<"command">;
export type TransactionId = Id<"transaction">;
export type CapabilityId = Id<"capability">;
export type Module =
  | "project"
  | "runtime"
  | "inspection"
  | "mapping"
  | "layout"
  | "commands"
  | "transformation"
  | "validation"
  | "transactions"
  | "history";
export type Code =
  | "INVALID_INPUT"
  | "OUTSIDE_ROOT"
  | "PROJECT_INVALID"
  | "TRUST_REQUIRED"
  | "RUNTIME_MISSING"
  | "PORT_BUSY"
  | "PREVIEW_FAILED"
  | "BRIDGE_UNAVAILABLE"
  | "STALE_TARGET"
  | "UNMAPPED"
  | "AMBIGUOUS_SOURCE"
  | "DYNAMIC_SOURCE"
  | "UNSUPPORTED"
  | "UNSAFE_LAYOUT"
  | "SCOPE_REQUIRED"
  | "STALE_REVISION"
  | "BUSY"
  | "ID_REUSED"
  | "CANCELLED"
  | "INVALID_PATCH"
  | "WRITE_FAILED"
  | "DISK_FULL"
  | "PERMISSION_DENIED"
  | "RECOVERY_REQUIRED"
  | "REBUILD_FAILED"
  | "VERIFY_FAILED"
  | "TIMEOUT"
  | "HISTORY_EMPTY"
  | "HISTORY_CONFLICT"
  | "RESET_FAILED" | "UNVERIFIED" | "WRONG_ROUTE"
  | "INTERNAL";
export interface Fault {
  readonly module: Module;
  readonly code: Code;
  readonly message: string;
  readonly nextAction: string;
  readonly retryable: boolean;
  readonly command?: CommandId;
  readonly file?: FileId;
}
export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: Fault };
export type Task<T> = Promise<Result<T>>;
export type Unsubscribe = () => void;

// M01 • Project. A durable workspace key is never an access grant.
export type WorkspaceId = Id<"workspace">;
export type PageId = Id<"page">;
export type ComponentId = Id<"component">;
export type Manager = "npm" | "pnpm" | "yarn";
export interface Project {
 readonly id: ProjectId;
 readonly label: string;
 readonly workspace: WorkspaceId;
 readonly packageManager: Manager|"unknown";
 readonly managers: readonly Manager[];
 readonly framework: "react-vite"|"next"|"other"|"unknown";
 readonly scripts: readonly string[];
 readonly warnings: readonly string[];
 readonly missing: readonly string[];
 readonly manifest: Revision;
 readonly technologies: readonly string[];
}
export interface Version { readonly file:FileId; readonly revision:Revision }
export interface Source extends Version { readonly text:string }
export interface ProjectSource extends Source { readonly encoding:"utf8"|"utf8-bom"; readonly newline:"lf"|"crlf"|"mixed"|"none" }
export interface PageDefinition {
 readonly id:PageId; readonly pattern:string|null; readonly discovery:"static"|"manual"|"observed";
 readonly file?:FileId; readonly parameters:readonly string[]; readonly unresolved:boolean;
}
export interface ComponentDefinition {
 readonly id:ComponentId; readonly file:FileId; readonly name:string;
 readonly consumers:readonly FileId[]; readonly pages:readonly PageId[];
 readonly coverage:"partial"|"unknown";
}
export interface Hint {readonly file:FileId; readonly offset:number; readonly kind:string; readonly status:"detected"}
export interface Catalog extends Project {
 readonly generation:number; readonly pages:readonly PageDefinition[]; readonly components:readonly ComponentDefinition[];
 readonly states:readonly Hint[]; readonly animations:readonly Hint[]; readonly files:number;
 readonly unresolved:readonly string[];
}
export interface Detection { readonly level:"detected"; readonly technologies:readonly string[]; readonly blockers:readonly string[] }
export interface ProjectPort {
 discover(folder:Id<"folder-grant">):Task<readonly Project[]>;
 selectWorkspace(project:ProjectId,manager?:Manager):Task<Catalog>;
 describe(project:ProjectId):Task<Catalog>;
 capabilities(project:ProjectId):Task<Detection>;
 resolveFile(project:ProjectId,relative:string):Task<FileId>;
 read(project:ProjectId,file:FileId):Task<ProjectSource>;
 listPages(project:ProjectId):Task<readonly PageDefinition[]>;
 listComponents(project:ProjectId):Task<readonly ComponentDefinition[]>;
 registerRoute(project:ProjectId,location:string,kind:"manual"|"observed"):Task<PageDefinition>;
 watch(project:ProjectId,notify:(change:Version|"rescan")=>void):Task<Unsubscribe>;
 rescan(project:ProjectId):Task<Catalog>;
 close(project:ProjectId):Task<void>;
}
// Bind later runtime edit decisions to these conditions when applicable.
export interface EditingContext {
 readonly generation:number; readonly page:PageId; readonly routeInstance:Id<"route-instance">;
 readonly scenario?:Id<"scenario">; readonly states:readonly Id<"state">[];
 readonly animation?:{readonly id:Id<"animation">;readonly timeMs:number};
 readonly viewport:Id<"viewport">;
}
// M02 • Runtime
export type Open =
  | {
      readonly kind: "launch";
      readonly script: string;
      readonly approval: Id<"launch-grant">;
    }
  | { readonly kind: "attach"; readonly origin: string };
export interface Runtime {
  readonly project: ProjectId;
  readonly session: SessionId;
  readonly owned: boolean;
  readonly origin: string;
  readonly mode: "interact-only" | "instrumented";
}
export interface Frame {
  readonly project: ProjectId;
  readonly session: SessionId;
  readonly document: Id<"document">;
  readonly generation: number;
  readonly viewport: Id<"viewport">;
}
export interface RenderProof {
  readonly frame: Frame;
  readonly applied: Version;
  readonly transaction: TransactionId;
}
export interface RuntimePort {
  open(project: ProjectId, request: Open): Task<Runtime>;
  current(session: SessionId): Task<Frame>;
  preview(draft: Draft): Task<void>;
  clearPreview(command: CommandId): Task<void>;
  awaitRender(
    session: SessionId,
    receipt: Receipt,
    timeoutMs: number,
  ): Task<RenderProof>;
  close(session: SessionId): Task<void>;
}

// M03 • Inspection
export interface Point {
  readonly x: number;
  readonly y: number;
}
export interface Box extends Point {
  readonly width: number;
  readonly height: number;
}
export interface Target {
  readonly frame: Frame;
  readonly instance: InstanceId;
  readonly site: Id<"source-site"> | null;
}
export type InspectionMode = "edit" | "interact";
export type InteractionState = "hover"|"focus"|"focus-visible"|"active"|"disabled";
export type InteractionPreview = {kind:InteractionState;authored:boolean};
export interface LiveContext {
  readonly layout: number;
  readonly state: number;
  readonly routeInstance: string;
  readonly viewport: { width: number; height: number };
  readonly scenario: string | null;
}
export interface LiveObservation extends Observation {
  readonly externalCandidate?: boolean;
  readonly corners: readonly Point[] | null;
  readonly identity: "declared" | "uncertain" | "mounted";
  readonly confidence: "exact" | "derived" | "approximate" | "unstable";
  readonly flex: { direction: string; wrap: string; siblings: number } | null;
  readonly tag: string;
  readonly context: LiveContext;
  readonly layer?: string;
  readonly ancestors: readonly { instance: InstanceId; tag: string; layer?: string }[];
  readonly states: readonly string[];
  readonly interactionPreview?: InteractionPreview;
  readonly animated: readonly string[];
  readonly dynamic: readonly string[];
  readonly parentBounds: Box | null;
  readonly parentDisplay: string | null;
}
export interface Observation {
  readonly target: Target;
  readonly bounds: Box;
  readonly computed: Readonly<Record<string, string>>;
  readonly parent: InstanceId | null;
  readonly cell: Box | null;
  readonly text: string | null;
}
export interface InspectionPort {
  hitTest(frame: Frame, point: Point): Task<Target | null>;
  inspect(target: Target): Task<LiveObservation>;
  mode(session: SessionId, mode: "edit" | "interact"): Task<void>;
}

// M04 • Mapping
export type LegacySizeProperty = "width" | "height" | "padding" | "border-radius";
export type SpacingProperty = "padding-top" | "padding-right" | "padding-bottom" | "padding-left" | "padding-inline" | "padding-block" | "gap" | "row-gap" | "column-gap";
export type SizeProperty = LegacySizeProperty | SpacingProperty;
export type AppearanceProperty = "text-align"|"justify-self"|"align-self"|"align-items"|"justify-content"|"font-family"|"font-size"|"font-weight"|"font-style"|"line-height"|"letter-spacing"|"color"|"background-color"|"border-color"|"border-width"|"border-style"|"opacity";
export type CommandProperty = SizeProperty | AppearanceProperty | "text";
// Appearance strings use a finite grammar; text is bounded literal data, never JSX or CSS code.
export type CommandValue = number | string;
export interface GapOwner {kind:"flex"|"grid";children:number}
export type Alignment = "start" | "center" | "end";
export type Change =
  | { readonly property: LegacySizeProperty; readonly px: number }
  | { readonly property: "justify-self"; readonly value: Alignment }
  | { readonly property: "text"; readonly value: string };
export type Property = Change["property"];
export type Scope = "instance" | "shared";
export interface Span {
  readonly start: number;
  readonly end: number;
}
export interface Binding {
  readonly target: Target;
  readonly property: Property;
  readonly owner: Version;
  readonly span: Span;
  readonly dependencies: readonly Version[];
  readonly syntax: "css" | "jsx-literal";
  readonly scope: Scope;
  readonly affected: readonly InstanceId[];
  readonly impactSummary: string;
}
export interface MappingPort {
  resolve(
    observation: Observation,
    property: Property,
    scope: Scope,
  ): Task<Binding>;
  invalidate(project: ProjectId, file: FileId): void;
}

// M05 • Layout
export type LayoutTool = "get_layout_context" | "get_layout_constraints" | "get_editable_properties" | "assess_layout_change" | "get_layout_impact" | "verify_layout" | "get_layout_issues";
export type LayoutIssue = "overflow-x" | "overflow-y" | "siblings-moved" | "reflow" | "inactive" | "clamped" | "incomplete" | "unverified";
export type LayoutProposal = { property: SizeProperty; value:number };
export type SizingStrategy = "fixed" | "relative" | "fill" | "hug" | "auto";
export type LayoutQuery = { property?: CommandProperty; value?: CommandValue; strategy?: SizingStrategy; context?:StyleContext };
export interface LayoutProbeReport {
  instance:string; tool:LayoutTool; routeInstance:string;
  viewport:{width:number;height:number};layout:number;state:number;
  confidence:LiveObservation["confidence"]; identity:LiveObservation["identity"];
  parentLayout:"block"|"flex"|"grid"|"inline"|"unknown";
  boxSizing:"content-box"|"border-box"|"unknown";
  box:{width:number;height:number};parent:{width:number;height:number};
  constraints:{property:CommandProperty;min:number|null;max:number|null;measured:number|null;basis:"bounded"|"dynamic"|"unsupported";issues:LayoutIssue[]}[];
  proposal:{property:CommandProperty;value:CommandValue|null;strategy:SizingStrategy}|null;
  interactionPreview?: InteractionState;
  positioning:"flow"|"absolute"|"fixed"|"relative"|"sticky";
  flex:{direction:"row"|"row-reverse"|"column"|"column-reverse";wrap:"nowrap"|"wrap"|"wrap-reverse";grow:number;shrink:number}|null;
  alignment:{cellWidth:number;itemWidth:number;options:{value:Alignment;offset:number}[]}|null;
  gapOwner?:GapOwner;
  assessment:{issues:LayoutIssue[];moved:number;measured:number|null;measurement:"none"|"observed"|"simulated";appliedCss:string|null;gapMoved?:number;gapResized?:number;appearance?:string;appearanceMoved?:boolean;textValue?:string}|null;
  sourceEditable:false; coverage:"mounted-only";
}
export interface LayoutAssessment {
  min:number; max:number; issues:LayoutIssue[];
  coverage:"mounted-only"; moved:number; measured:number|null;
}
export type Constraint =
  | { readonly kind: "pixels"; readonly min: number; readonly max: number }
  | { readonly kind: "alignment"; readonly options: readonly Alignment[] }
  | { readonly kind: "text"; readonly maxLength: number };
export interface Permit {
  readonly capability: CapabilityId;
  readonly property: Property;
  readonly scope: EditScope;
  readonly constraint: Constraint;
  readonly impactSummary: string;
}
export type Availability =
  | { readonly editable: true; readonly permit: Permit }
  | { readonly editable: false; readonly reason: Fault };
export interface LayoutPort {
  assess(binding: Binding, observation: LiveObservation): Result<Availability>;
  check(permit: Permit, change: Change, observation: LiveObservation): Result<void>;
}

// M06 • Commands. The producer supplies intent, never a patch or file path.
export interface Begin {
  readonly command: CommandId;
  readonly target: Target;
  readonly capability: CapabilityId;
  readonly scope: Scope;
  readonly confirmation?: Id<"scope-confirmation">;
}
export interface Update {
  readonly command: CommandId;
  readonly sequence: number;
  readonly change: Change;
}
export interface Draft {
  readonly command: CommandId;
  readonly sequence: number;
  readonly target: Target;
  readonly change: Change;
  readonly sourcePreview: string;
}
export type Intent = "edit" | "undo" | "redo";
export interface AppearanceCheck {
  readonly instance: string;
  readonly width: number;
  readonly className?: string;
  readonly variable?: string;
  readonly inline?: boolean;
  readonly peers?: readonly { instance: string; width: number }[];
}
export interface Receipt {
  readonly appearance?: AppearanceCheck;
  readonly transaction: TransactionId;
  readonly command: CommandId;
  readonly project: ProjectId;
  readonly intent: Intent;
  readonly before: Version;
  readonly after: Version;
}
// A commit never returns a bare error without the disk outcome.
export type Outcome =
  | {
      readonly state: "unchanged";
      readonly command: CommandId;
      readonly reason: "cancel" | "no-op";
    }
  | {
      readonly state: "rejected";
      readonly command: CommandId;
      readonly error: Fault;
    }
  | {
      readonly state: "uncertain";
      readonly command: CommandId;
      readonly transaction: TransactionId;
      readonly error: Fault;
    }
  | {
      readonly state: "saved-unverified";
      readonly receipt: Receipt;
      readonly error: Fault;
    }
  | {
      readonly state: "verified";
      readonly receipt: Receipt;
      readonly proof: RenderProof;
    };
export interface CommandPort {
  capabilities(
    target: Target,
    property: Property,
    scope: Scope,
  ): Task<Availability>;
  begin(request: Begin): Task<void>;
  update(request: Update): Task<Draft>;
  cancel(command: CommandId): Task<void>;
  commit(command: CommandId, sequence: number): Promise<Outcome>;
  undo(project: ProjectId, command: CommandId): Promise<Outcome>;
  redo(project: ProjectId, command: CommandId): Promise<Outcome>;
  status(
    command: CommandId,
  ): Task<"editing" | "saving" | "verifying" | Outcome>;
  verifyAgain(transaction: TransactionId): Promise<Outcome>;
}

// M07 • Transformation
export interface Patch {
  readonly base: Version;
  readonly span: Span;
  readonly expected: string;
  readonly replacement: string;
}
export interface TransformationPort {
  create(source: Source, binding: Binding, change: Change): Result<Patch>;
  apply(source: Source, patch: Patch): Result<string>;
}

// M08 • Validation
export type Plan =
  | {
      readonly intent: "edit";
      readonly begin: Begin;
      readonly binding: Binding;
      readonly draft: Draft;
      readonly patch: Patch;
    }
  | {
      readonly intent: "undo" | "redo";
      readonly command: CommandId;
      readonly entry: Entry;
      readonly patch: Patch;
    };
export interface Checked {
  readonly ticket: Id<"validated-plan">;
  readonly command: CommandId;
  readonly project: ProjectId;
  readonly plan: Plan;
}
export interface ValidationPort {
  preflight(request: Begin, binding: Binding, permit: Permit): Task<void>;
  validate(project: ProjectId, plan: Plan): Task<Checked>;
  verify(plan: Plan, receipt: Receipt, proof: RenderProof): Task<void>;
}

// M09 • Transactions. Only this module may call the local source writer.
export type WriteResult =
  | Extract<Outcome, { state: "rejected" | "uncertain" }>
  | { readonly state: "saved"; readonly receipt: Receipt };
export interface Recovery {
  readonly transaction: TransactionId;
  readonly command: CommandId;
  readonly result: "original-intact" | "saved" | "conflict";
  readonly receipt?: Receipt;
}
export interface TransactionPort {
  persist(checked: Checked): Promise<WriteResult>;
  recover(project: ProjectId): Task<readonly Recovery[]>;
}

// M10 • History
export interface Entry {
  readonly original: Receipt;
  readonly forward: Patch;
  readonly inverse: Patch;
  readonly binding: Binding;
}
export interface HistoryPort {
  peek(project: ProjectId, direction: "undo" | "redo"): Result<Entry>;
  record(receipt: Receipt, plan: Plan): Task<void>;
  reconcile(project: ProjectId, recovery: readonly Recovery[]): Task<void>;
}

// Target engine surface. Only the trusted local host issues grants.
export type EngineEvent =
  | {
      readonly type: "invalidated";
      readonly project: ProjectId;
      readonly file?: FileId;
    }
  | {
      readonly type: "runtime-failed";
      readonly session: SessionId;
      readonly error: Fault;
    }
  | { readonly type: "settled"; readonly outcome: Outcome };
export interface QuilEngine {
  readonly projects: Pick<ProjectPort, "discover" | "selectWorkspace" | "describe" | "capabilities" | "listPages" | "listComponents" | "rescan" | "close">;
  readonly runtime: Pick<RuntimePort, "open" | "current" | "close">;
  readonly inspection: InspectionPort;
  readonly commands: CommandPort;
  subscribe(listener: (event: EngineEvent) => void): Unsubscribe;
}

// v0.2 • shared editing. The v0.1 Scope remains inspection-only for shared bindings.
export type EditScope = "instance" | "page" | "global";
export type EditStrategy = "caller-literal" | "page-provider" | "component-default";
export interface SharedIdentity {
  readonly selected: string;
  readonly members?: Readonly<Record<string,readonly string[]>>;
  readonly project: ProjectId;
  readonly session: SessionId;
  readonly document: Id<"document">;
  readonly instance: InstanceId;
  readonly component: string;
  readonly caller: string;
  readonly slot: string;
  readonly route: string;
  readonly pageOwner: string;
  readonly viewport: number;
  readonly theme: string;
  readonly conditions: readonly string[];
}
export interface SharedChoice {
  readonly scope: EditScope;
  readonly strategy: EditStrategy;
  readonly syntax: "tailwind" | "css-variable" | "jsx-literal" | "css-in-js";
  readonly source: (Version & Span) | null;
  readonly affected: readonly string[];
  readonly overrides: readonly string[];
  readonly unknown: readonly string[];
  readonly reason: string | null;
}
export interface ScopeReview {
  readonly version: "0.2";
  readonly command: CommandId;
  readonly identity: SharedIdentity;
  readonly dependencies: readonly Version[];
  readonly property: "width";
  readonly range: readonly [number, number | null];
  readonly choices: readonly SharedChoice[];
}
export type ScopeDecision =
  | { readonly command: CommandId; readonly scope: "instance" }
  | { readonly command: CommandId; readonly scope: "page" | "global"; readonly confirmed: true }
  | { readonly command: CommandId; readonly scope: "cancel" };
export type ScopeFailure = {
  readonly code: "SCOPE_REQUIRED" | "STALE_TARGET" | "INVALID_PATCH" | "RECOVERY_REQUIRED";
  readonly nextAction: "review" | "reselect" | "inspect" | "reconcile";
};

// v0.5 • Browser discovery and optional local runtime. Never expose ProjectPort.
export interface StudioProjects {
  readonly setup?: {mode:"ci"|"install"; run(): Task<boolean>};
  readonly runtime?: StudioRuntime;
  choose(): Task<readonly Project[]>;
  select(id: ProjectId, manager?: Manager): Task<Catalog>;
  rescan(id: ProjectId): Task<Catalog>;
  close(): Task<void>;
  listen(changed: (id: ProjectId) => void, offline: (message: string) => void, preview?: (project: ProjectId | null) => void): Unsubscribe;
}
export interface MappingTrace {
  trace: string;
  ownerId: string;
  property: Property;
  affected: number;
  scope: "mounted" | "shared";
  coverage: "mounted-only";
  editable: false;
  conditional: boolean;
  computed: string | null;
  conditions: string[];
  layer: string | null;
  review?: string;
  owner?: Version;
  line?: number;
  span?: Span;
  authored?: string;
  jsx?: { file: string; span: Span; component: string | null; callers: Span[] };
  syntax?: Binding["syntax"]|"tailwind"|"css-module"|"css-in-js";
  dependencies?: Version[];
}
export interface RenderCheck {
  site:string;
  file:string;
  revision:string;
  external:boolean;
  tag:string;
  context:StyleContext;
  property:CommandProperty;
  value?:CommandValue;
  strategy?:SizingStrategy;
  expectedMeasured?:number;
  gapOwner?:GapOwner;
  interactionPreview?:boolean;
  viewport?:{width:number;height:number};
  page?:{parentSite:string;values:number[];viewport:{width:number;height:number}};
}
export type VisualResult = {status:"ready";ticket:string;scopes:EditScope[];assessment?:LayoutAssessment;layoutPreview:LayoutProbeReport}|{status:"saved";undo:string;check?:RenderCheck}|{status:"undone"};
export type StyleContext = {kind:"base"|"hover"|"focus"|"focus-visible"|"active"|"disabled"} | {kind:"media";edge:"min"|"max";px:number};
export type VisualRequest = {context?:StyleContext;instance:string;property:SizeProperty;value?:number;strategy?:SizingStrategy;commit?:{ticket:string;scope:EditScope;sharedState?:string}};
// M06 imported-app adapter. Values are intent; only the host resolves source.
export type LiveCommandRequest =
  | {action:"capabilities";instance:string;property:CommandProperty;context?:{kind:"base"}}
  | {action:"begin";command:string;capability:string;scope:EditScope;sharedState?:string}
  | {action:"update";command:string;sequence:number;value:CommandValue}
  | {action:"commit";command:string;sequence:number}
  | {action:"cancel"|"status"|"verifyAgain"|"undo"|"redo";command:string}
  | {action:"history"};
export interface LiveCommandHistory {undo:number;redo:number;undoProperty?:CommandProperty;redoProperty?:CommandProperty}
// M07b non-padding results identify their property; legacy M06 results omit it.
export type LiveCommandResult = {history:LiveCommandHistory;property?:CommandProperty} & (
  | {state:"preparing";command:string;intent:Intent}
  | {state:"available";capability:string;instance:string;value:CommandValue;scopes:EditScope[];expires:number}
  | {state:"editing"|"saving"|"verifying";command:string;instance:string;sequence:number;value:CommandValue;scope:EditScope;sourcePreview?:string}
  | {state:"unchanged";command:string;reason:"cancel"|"no-op"}
  | {state:"saved-unverified"|"verified";command:string;receipt:Receipt;check?:RenderCheck;coverage?:{scope:EditScope;viewport:{width:number;height:number};peers:number};verification:"waiting"|"matched"|"different"|"inactive"|"unverified";error?:Fault}
  | {state:"rejected";command:string;error:Fault;value?:CommandValue}
  | {state:"uncertain";command:string;transaction:string;error:Fault}
  | {state:"history";active?:string;latest?:string}
);
// Private frame operations. Neither these nor a render check authorize a save.
export interface CommandHistoryTarget {
  command:string;
  target:{file:string;revision:string;site:string};
  parent:{file:string;revision:string;site:string}|null;
  tag:string;
  external:boolean;
  index:number;
  siblings:number;
  parentCount:number;
  count:number;
  value:CommandValue;
  // Legacy padding history omits this; M07b records name the exact property.
  property?:CommandProperty;
}
export type CommandPreviewRequest =
  | {action:"begin";command:string;instance:string;property?:CommandProperty}
  | {action:"update";command:string;sequence:number;value:CommandValue}
  | {action:"finish";command:string;sequence:number}
  | {action:"cancel";command:string};
export type CommandPreviewResult =
  | {action:"begin";command:string;instance:string;property?:CommandProperty;value:CommandValue;proof:unknown}
  | {action:"update";command:string;instance:string;sequence:number;value:CommandValue}
  | {action:"finish";command:string;instance:string;sequence:number;value:CommandValue;proof:unknown}
  | {action:"cancel";command:string};
export type StudioRequest =
  | ["install","ci"|"install"]
  | ["code", SessionId, string]
  | ["agent_workspace", SessionId, string]
  | ["visual_review", SessionId, string]
  | ["hybrid", SessionId, string]
  | ["hybrid_apply", SessionId, string]
  | ["command", SessionId, string]
  | ["components",SessionId,string]
  | ["visual", SessionId, string]
  | ["mapping", SessionId, string]
  | ["authorize_case", SessionId, string]
  | ["authorize_artboard", SessionId, string]
  | ["inspection", SessionId, string]
  | ["evidence", SessionId, string]
  | ["frame", SessionId, string]
  | ["review", ProjectId, string] | ["launch", ProjectId, Id<"launch-grant">]
  | ["attach", ProjectId, string] | ["recover", ProjectId] | ["status", SessionId] | ["stop", SessionId]
  | ["pair"]
  | ["pair", "connect-v1"] | ["changes"] | ["choose"] | ["close"]
  | ["select", ProjectId, Manager | null] | ["rescan", ProjectId];
export interface StudioChange {
  readonly preview: ProjectId | null;
  readonly cursor: number;
  readonly project: ProjectId | null;
}

export interface LaunchReview {
  next?: {
    compiler: "webpack" | "turbopack";
    home: string;
    comparison: "isolated" | "disabled";
    packages: string[];
  };
  grant: Id<"launch-grant">;
  script: string;
  manager: Manager;
  manifest: Revision;
  label: string;
}
export interface LiveServer {
  basePath?: string;
  trailingSlash?: boolean;
  project: ProjectId;
  session: SessionId;
  owned: boolean;
  instrumented?: boolean;
  bridge?: string;
  cases?: RegisteredCase[] | null;
  probe?: { request: string; receipt: Receipt };
  origin: string;
  phase: "running" | "failed";
}
export type ScenarioAction = "activate_scenario" | "verify_scenario" | "reset_scenario";
export interface RegisteredCase {
  readonly id: string;
  readonly version: string;
  readonly stale: boolean;
  readonly attribute?: string;
  readonly label?: string;
  readonly scope?: "page" | "component";
  readonly route?: string;
  readonly kind?: "route" | "fixture" | "network" | "props" | "story" | "store";
  readonly adapter?: string;
  readonly expected?: string;
  readonly fixture?: string;
}
export interface InspectionQuery {
  scenario?:RegisteredCase;
  request: string;
  mapping?:{property:Property;trace?:string};
  layout?: LayoutQuery;
  command?:CommandPreviewRequest;
  history?:CommandHistoryTarget;
  check?:RenderCheck;
  tool: LayoutTool | "command_history_target" | "command_preview" | "command_capture" | "command_verify" | "visual_preflight" | "explain_property"|"get_edit_scopes"|"get_impact"|ScenarioAction | "get_selection" | "inspect_element" | "get_view_context" | "highlight_element";
  instance?: string;
}
/** Read-only review of confirmed edits from the currently paired local project. */
export interface CodeEdit {
  id: string;
  at: number;
  before: string;
  after: string;
  origin: "Manual" | "Agent" | "Hybrid";
  intent: "edit" | "undo" | "redo";
  property?: string;
  scope?: string;
  tag?: string;
  scenario?: string;
  scenarioVersion?: string;
  route?: string;
  initial?: number | string;
  value?: number | string;
  verified: boolean;
}
interface CodeStats {
  added?: number;
  removed?: number;
  limited: boolean;
  disk: "current" | "external" | "missing";
}
export interface CodeFile extends CodeStats {
  id: string;
  path: string;
  history: CodeEdit[];
  mixed: boolean;
  changed: boolean;
}
export interface CodeRow {
  a?: number;
  b?: number;
  old?: string;
  next?: string;
  skip?: number;
  changed?: boolean;
  words?: [number,string][];
}
export interface CodePatch extends CodeStats { revision: string; rows: CodeRow[] }
export type VisualReview = {error:string} | {revision:string;label:string;next?:boolean;choices:{id:string;route:string;label:string;version:string}[]} | {revision:string;before:string;after:string};
export type CodeResponse = {count:number} | {files:CodeFile[]} | CodePatch;
export interface StudioRuntime {
  readonly designBranch?:string;
  agentWorkspace?(session:SessionId,query:string):Task<string>;
  visualReview?(session:SessionId,query:string):Task<VisualReview>;
  code?(session:SessionId,query:string):Task<CodeResponse>;
  hybridApply?(session:SessionId,ref:{draft:string;version:string;digest:string}):Task<LiveCommandResult>;
  hybrid?(session:SessionId,payload:string):Task<HybridReview>;
  command?(session:SessionId,payload:string):Task<LiveCommandResult>;
  components?(session:SessionId,payload:string):Task<Record<string,unknown>>;
  visual?(session:SessionId,payload:string):Task<VisualResult>;
  mapping?(session:SessionId,payload:string):Task<MappingTrace>;
  authorizeCase?(session: SessionId, id: string, target?: "artboard"): Task<string>;
  readonly replyPoll?: boolean;
  inspection?(session: SessionId, payload: string): Task<InspectionQuery | null>;
  evidence?(session: SessionId, value: string): Task<void>;
  report?(session: SessionId, state: string): Task<void>;
  review(id: ProjectId, script: string): Task<LaunchReview>;
  launch(id: ProjectId, grant: LaunchReview["grant"]): Task<LiveServer>;
  attach(id: ProjectId, origin: string): Task<LiveServer>;
  recover(id: ProjectId): Task<LiveServer>;
  status(session: SessionId): Task<LiveServer>;
  stop(session: SessionId): Task<void>;
}

// v0.6 • local coordinator. No browser write transport.
export type CoordinationMode = "observe" | "cooperative" | "enforced";
export interface Reservation {
  change: string;
  project: ProjectId;
  path: string;
  revision: Revision;
  expires: number;
}
export interface AgentPatch {
  change: string;
  content: string;
}
export interface Promotion {
  path: string;
  state: "saved";
  receipt: Receipt;
  render: "unverified";
}

// 0.13 design only. Host-internal snapshots, never a browser or MCP grant.
// Validate at runtime, freeze copies and resolve opaque references on the host.
export interface HybridIntent {
  readonly id: Id<"hybrid-intent">;
  readonly target: Target;
  readonly context: LiveContext;
  readonly identity: Id<"identity-evidence">;
  readonly providerRevision: Revision | null;
  readonly scope: EditScope;
  readonly condition: Id<"style-condition">;
  readonly property: CommandProperty;
  readonly value: CommandValue;
}
export interface HybridBatch {
  readonly id: Id<"hybrid-batch">;
  readonly generation: number;
  readonly project: ProjectId;
  readonly projectGeneration: number;
  readonly grantGeneration: number;
  readonly session: SessionId;
  readonly dependencies: readonly Version[];
  readonly intents: readonly [HybridIntent, ...HybridIntent[]];
  readonly protectedDecisions: Id<"decision-snapshot">;
  readonly requiredChecks: readonly [Id<"render-check">, ...Id<"render-check">[]];
}
export interface HybridCapabilities {
  readonly preview: "reversible" | "unavailable";
  readonly native: "supported" | "unsupported";
  readonly assistance: "proposal" | "external-review" | "unavailable";
  readonly verification: "covered" | "partial" | "unavailable";
  readonly blockers: readonly string[];
}
// Correlation is necessary but insufficient. Bind client, expiry, exact work,
// allowed file, approval and dependencies in host state. No writer capability.
export interface HybridProposal {
  readonly request: Id<"proposal-request">;
  readonly batch: HybridBatch["id"];
  readonly generation: number;
  readonly base: Version;
  readonly edits: readonly [Pick<Patch, "span" | "expected" | "replacement">,
    ...Pick<Patch, "span" | "expected" | "replacement">[]];
}
export type HybridApplyOutcome =
  | { readonly status: "blocked" | "cancelled" | "external-review"; readonly reason: string }
  | { readonly status: "recovery-pending"; readonly transaction: TransactionId }
  | { readonly status: "saved-unverified"; readonly receipt: Receipt; readonly reason: string }
  | { readonly status: "verified"; readonly receipt: Receipt;
      readonly evidence: Id<"hybrid-check-report">; readonly unchecked: readonly string[] };

export type HybridReview = {phase:"sampled" | "discarded"} | {
  draft:string; version:string; expires:number; paired:boolean; file:string; tag:string;
  phase:"native"|"prepared"|"queued"|"delivered"|"external-review"|"review-only"|"validated";
  digest?:string; viewport?:{width:number;height:number};
  scope:EditScope; coverage:"individual simulations only";
  intents: {property:string; value:CommandValue; initial:CommandValue; route:"native"|"proposal"|"external-review"|"protected"}[];
  kind?:string; steps?:string[];
  spans?: {start:number;end:number;expected:string;replacement:string}[];
};
