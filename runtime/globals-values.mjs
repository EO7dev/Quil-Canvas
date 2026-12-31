// Finite literal policy shared by the host writer and guest. No arbitrary CSS.
export function globalValueDefinitions(){
  const hex=/^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i;
  const scalar=/^(?:\d+|\d*\.\d+)(px|rem|em|ms|s)$/;
  const number="(?:[0-9]{1,4}(?:\\.[0-9]{1,8})?|\\.[0-9]{1,8})";
  const lch=new RegExp("^oklch\\(("+number+")(%?) ("+number+")(%?) ("+number+")(deg)?(?: ?/ ?("+number+")(%?))?\\)$");
  function parseOklch(value){
    if(typeof value!=="string"||value.length>80)return null;
    const m=lch.exec(value);if(!m)return null;
    const nums=[+m[1],+m[3],+m[5],m[7]===undefined?null:+m[7]],units=[m[2],m[4],m[6]??"",m[8]??null];
    if(nums[0]>(units[0]?100:1)||nums[1]>(units[1]?100:.4)||nums[2]>360||nums[3]!==null&&nums[3]>(units[3]?100:1))return null;
    return {nums,units};
  }
  function format(value,name=""){
    if(typeof value!=="string")return "";
    if(hex.test(value))return "hex";if(parseOklch(value))return "oklch";
    const unit=scalar.exec(value)?.[1];if(unit)return unit;
    if(!/^\d{1,4}(?:\.\d{1,6})?$/.test(value))return "";
    const v=Number(value);
    if(/^--(?:font-weight|weight)(?:-|$)/.test(name)&&Number.isInteger(v)&&v>=1&&v<=1000)return "font-weight";
    if(/^--(?:line-height|leading)(?:-|$)/.test(name)&&v>=.5&&v<=4)return "line-height";
    if(/^--opacity(?:-|$)/.test(name)&&v>=0&&v<=1)return "opacity";return "";
  }
  function allowed(old,next,name=""){
    const type=format(old,name);
    if(!type||typeof next!=="string"||next===old||format(next,name)!==type)return false;
    if(type==="hex")return old.length===next.length;
    if(type==="oklch")return JSON.stringify(parseOklch(old).units)===JSON.stringify(parseOklch(next).units)&&!equivalent(old,next);
    return next.length<=24&&parseFloat(next)<=10000&&parseFloat(old)!==parseFloat(next);
  }
  function equivalent(old,next){
    if(old===next)return true;
    const a=parseOklch(old),b=parseOklch(next);
    return !!a&&!!b&&JSON.stringify(a)===JSON.stringify(b);
  }
  return {format,allowed,equivalent};
}
export const globalValues=globalValueDefinitions();
