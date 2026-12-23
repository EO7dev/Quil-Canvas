import { z } from "zod";
const instance=z.uuid();
const property=z.enum(["width","height","padding","border-radius"]);
const value=z.number().int().min(0).max(10000);
const context={instance};
const constraint={instance,property};
const proposal={instance,property,value};
export const layoutTools={
  get_layout_context:["Read selected and parent geometry; no source authority.",context],
  get_layout_constraints:["Read property-specific pixel bounds; unknown bounds remain null.",constraint],
  get_editable_properties:["List geometric candidates only. Source editability is not established.",context],
  assess_layout_change:["Temporarily simulate one pixel proposal in the current view, restore and report evidence.",proposal],
  get_layout_impact:["Repeat a bounded mounted-only proposal simulation and report local reflow.",proposal],
  verify_layout:["Compare a requested value with the current mounted observation, not source persistence.",proposal],
  get_layout_issues:["Read current geometry limitations; no source authority.",context],
};
const dimension=z.number().finite().min(0).max(1e9);
const size=z.strictObject({width:dimension,height:dimension});
const issue=z.enum(["overflow-x","overflow-y","siblings-moved","reflow","inactive","clamped","incomplete","unverified"]);
const issues=z.array(issue).max(8);
const numeric=value.nullable();
const evidence=z.strictObject({property,min:numeric,max:numeric,measured:dimension.nullable(),issues}).refine(v=>(v.min===null)===(v.max===null)&&(v.min===null||v.min<=v.max));
export const layoutReport=z.strictObject({
  instance,tool:z.enum(Object.keys(layoutTools)),routeInstance:z.uuid(),
  viewport:size,layout:z.int().nonnegative(),state:z.int().nonnegative(),
  confidence:z.enum(["exact","derived","unstable","approximate"]),
  identity:z.enum(["mounted","declared","uncertain"]),
  parentLayout:z.enum(["block","flex","grid","inline","unknown"]),
  boxSizing:z.enum(["content-box","border-box","unknown"]),box:size,parent:size,
  constraints:z.array(evidence).min(1).max(4),
  proposal:z.strictObject({property,value}).nullable(),
  assessment:z.strictObject({issues,moved:z.int().min(0).max(64),measured:dimension.nullable(),measurement:z.enum(["none","observed","simulated"])}).nullable(),
  sourceEditable:z.literal(false),coverage:z.literal("mounted-only"),
});
export function matchesLayout(report,query){
  const expected=query.layout??{};
  if(report.instance!==query.instance||report.tool!==query.tool)return false;
  const has=expected.value!==undefined;
  if(has!==!!report.proposal||has!==!!report.assessment)return false;
  if(has&&(report.proposal.property!==expected.property||report.proposal.value!==expected.value))return false;
  const names=report.constraints.map(c=>c.property);
  if(expected.property?names.length!==1||names[0]!==expected.property:names.length!==4||new Set(names).size!==4)return false;
  const a=report.assessment;
  if(a&&(query.tool==="verify_layout"?a.measurement!=="observed":a.measurement==="observed"))return false;
  if(a?.measurement==="simulated"&&a.measured===null)return false;
  return true;
}
