import { z } from "zod";
import { appearance } from "../src/engine/commands/appearance.mjs";
import { SIZE_PROPERTIES,isGap } from "../src/engine/commands/spacing.mjs";
const instance=z.uuid();
const property=z.enum([...SIZE_PROPERTIES,...appearance.properties]);
// Literal copy is local studio evidence only; it is not an MCP layout tool.
const reportProperty=z.enum([...SIZE_PROPERTIES,...appearance.commandProperties]);
const pixel=z.number().int().min(0).max(10000);
const value=z.union([pixel,z.string().max(64).refine(appearance.anyAppearance)]);
const reportValue=z.union([value,z.string().max(appearance.TEXT_LIMIT).refine(appearance.validText)]);
const context={instance};
const constraint={instance,property};
const strategy=z.enum(["fixed","relative","fill","hug","auto"]);
const proposal={instance,property,value:value.optional(),strategy:strategy.optional()};
const fixedProposal={instance,property,value};
export const layoutTools={
  get_layout_context:["Read selected and parent geometry; no source authority.",context],
  get_layout_constraints:["Read property-specific pixel bounds; unknown bounds remain null.",constraint],
  get_editable_properties:["List geometric candidates only. Source editability is not established.",context],
  assess_layout_change:["Simulate fixed pixels, relative percent (0–100), fill (100%), hug (fit-content) or auto in the current view. Omit value for keyword modes; no source authority.",proposal],
  get_layout_impact:["Repeat a bounded mounted-only sizing simulation and report local reflow.",proposal],
  verify_layout:["Compare a requested pixel value with the current mounted observation, not source persistence.",fixedProposal],
  get_layout_issues:["Read current geometry limitations; no source authority.",context],
};
const dimension=z.number().finite().min(0).max(1e9);
const size=z.strictObject({width:dimension,height:dimension});
const issue=z.enum(["overflow-x","overflow-y","siblings-moved","reflow","inactive","clamped","incomplete","unverified"]);
const issues=z.array(issue).max(8);
const numeric=pixel.nullable();
const evidence=z.strictObject({property:reportProperty,min:numeric,max:numeric,measured:dimension.nullable(),basis:z.enum(["bounded","dynamic","unsupported"]),issues}).refine(v=>
  v.basis==="bounded"?v.min!==null&&v.max!==null&&v.min<=v.max:v.min===null&&v.max===null);
const alignment=z.strictObject({
  cellWidth:dimension,itemWidth:dimension,
  options:z.array(z.strictObject({value:z.enum(["start","center","end"]),offset:dimension})).length(3)
}).nullable();
export function layoutArgsValid(tool,args){
  if(appearance.isText(args.property))return false;
  if(appearance.isAppearance(args.property))return !["assess_layout_change","get_layout_impact","verify_layout"].includes(tool)||(args.strategy===undefined||args.strategy==="fixed")&&appearance.validAppearance(args.property,args.value);
  if(tool==="verify_layout")return appearance.validCommandValue(args.property,args.value);
  if(!["assess_layout_change","get_layout_impact"].includes(tool))return true;
  const s=args.strategy??"fixed";
  if(s!=="fixed"&&!["width","height"].includes(args.property))return false;
  return s==="fixed"?Number.isInteger(args.value)&&args.value>=0&&args.value<=10000:
    s==="relative"?Number.isInteger(args.value)&&args.value>=0&&args.value<=100:
    args.value===undefined;
}
export const layoutReport=z.strictObject({
  instance,tool:z.enum(Object.keys(layoutTools)),routeInstance:z.uuid(),
  viewport:size,layout:z.int().nonnegative(),state:z.int().nonnegative(),
  confidence:z.enum(["exact","derived","unstable","approximate"]),
  identity:z.enum(["mounted","declared","uncertain"]),
  parentLayout:z.enum(["block","flex","grid","inline","unknown"]),
  boxSizing:z.enum(["content-box","border-box","unknown"]),box:size,parent:size,
  constraints:z.array(evidence).min(1).max(4),
  proposal:z.strictObject({property:reportProperty,value:reportValue.nullable(),strategy}).nullable(),
  positioning:z.enum(["flow","absolute","fixed","relative","sticky"]),
  flex:z.strictObject({direction:z.enum(["row","row-reverse","column","column-reverse"]),wrap:z.enum(["nowrap","wrap","wrap-reverse"]),grow:dimension,shrink:dimension}).nullable(),
  alignment,
  gapOwner:z.strictObject({kind:z.enum(["flex","grid"]),children:z.int().min(2).max(64)}).optional(),
  assessment:z.strictObject({issues,moved:z.int().min(0).max(64),measured:dimension.nullable(),measurement:z.enum(["none","observed","simulated"]),appliedCss:z.string().max(64).nullable(),gapMoved:z.int().min(0).max(64).optional(),gapResized:z.int().min(0).max(64).optional(),appearance:z.string().max(64).refine(appearance.anyAppearance).optional(),appearanceMoved:z.boolean().optional(),textValue:z.string().max(appearance.TEXT_LIMIT).refine(appearance.validText).optional()}).nullable(),
  interactionPreview:z.enum(["hover","focus","focus-visible","active","disabled"]).optional(),
  sourceEditable:z.literal(false),coverage:z.literal("mounted-only"),
});
export function matchesLayout(report,query){
  const expected=query.layout??{};
  if(report.instance!==query.instance||report.tool!==query.tool)return false;
  const has=["assess_layout_change","get_layout_impact","verify_layout"].includes(query.tool);
  if(has!==!!report.proposal||has!==!!report.assessment)return false;
  if(has&&(report.proposal.property!==expected.property||report.proposal.value!==(expected.value??null)||report.proposal.strategy!==(expected.strategy??"fixed")))return false;
  const names=report.constraints.map(c=>c.property);
  if(expected.property?names.length!==1||names[0]!==expected.property:names.length!==4||new Set(names).size!==4)return false;
  if(isGap(expected.property)!==!!report.gapOwner)return false;
  const a=report.assessment;
  if(has&&appearance.isText(expected.property)){
    if(!appearance.validText(expected.value)||a?.appearance!==undefined||a?.appearanceMoved!==undefined||a?.appliedCss!==null)return false;
    if(a?.measurement!=="none"&&!appearance.validText(a.textValue))return false;
  }else if(a?.textValue!==undefined)return false;
  if(has&&appearance.isAppearance(expected.property)){
    if(!appearance.validAppearance(expected.property,expected.value))return false;
    if(a?.measurement!=="none"&&(!appearance.validAppearance(expected.property,a.appearance)||typeof a.appearanceMoved!=="boolean"))return false;
  }else if(a&&(a.appearance!==undefined||a.appearanceMoved!==undefined))return false;
  if(a?.measurement==="simulated"&&isGap(expected.property)&&
    (a.gapMoved===undefined||a.gapResized===undefined||a.gapMoved>report.gapOwner.children||a.gapResized>report.gapOwner.children))return false;
  if(!isGap(expected.property)&&a&&(a.gapMoved!==undefined||a.gapResized!==undefined))return false;
  if(a&&(query.tool==="verify_layout"?a.measurement!=="observed":a.measurement==="observed"))return false;
  if(a?.measurement==="simulated"&&a.measured===null)return false;
  return true;
}
