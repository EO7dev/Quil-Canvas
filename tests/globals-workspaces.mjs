import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,symlink,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {studio} from "./live-support.mjs";
for(const framework of ["vite","next"]){
  test(`Globals · ${framework} selected app in npm workspace`,{skip:framework==="next"&&!process.env.QUIL_NEXT_MODULES,timeout:100000},async t=>{
    const root=await mkdtemp(join(tmpdir(),"quil-global-workspace-"));t.after(()=>rm(root,{recursive:true,force:true}));
    const app=join(root,"apps/web"),sibling=join(root,"packages/other");
    await mkdir(app,{recursive:true});await mkdir(sibling,{recursive:true});
    const write=(base,path,value)=>writeFile(join(base,path),value);
    await write(root,"package.json",JSON.stringify({name:"fixture-workspace",private:true,packageManager:"npm@11",workspaces:["apps/*","packages/*"]}));
    await write(root,"package-lock.json","{}");await write(root,"tsconfig.base.json",'{"compilerOptions":{"jsx":"react-jsx"}}');
    await write(sibling,"package.json",'{"name":"other","version":"1.0.0"}');
    const css=":root{--brand:#635bff}.sample{color:var(--brand)}.protected{color:#008800}";
    await write(sibling,"theme.css",css);
    await symlink(framework==="next"?resolve(process.env.QUIL_NEXT_MODULES):resolve("node_modules"),join(root,"node_modules"),"dir");
    await write(app,"package.json",JSON.stringify({name:"web",version:"1.0.0",scripts:{dev:framework==="next"?"next dev --webpack":"vite"},dependencies:{[framework]:"*",react:"*","react-dom":"*"}}));
    await write(app,"tsconfig.json",'{"extends":"../../tsconfig.base.json"}');
    await write(app,"theme.css",css);
    const content='<main><p className="sample">Shared</p><p className="protected">Protected</p></main>';
    if(framework==="next"){
      await mkdir(join(app,"app"));await write(app,"app/layout.tsx",'import "../theme.css";export default function Layout({children}:{children:React.ReactNode}){return <html><body>{children}</body></html>}');
      await write(app,"app/page.tsx",`export default function Home(){return ${content}}`);
    }else{
      await write(app,"index.html",'<div id="root"></div><script type="module" src="/main.jsx"></script>');
      await write(app,"main.jsx",'import React from "react";import {createRoot} from "react-dom/client";import "./theme.css";createRoot(document.getElementById("root")).render('+content+');');
    }
    const {page,frame,launch,click}=await studio(t,root,{projectLabel:"web (apps/web)"});page.setDefaultTimeout(45000);try{await launch();}catch(error){console.log("Workspace preview refusal",(await page.locator("body").innerText()).slice(0,1400));throw error;}await click("Edit");await click("Globals");
    const panel=page.getByRole("dialog",{name:"Globals"});await panel.getByRole("searchbox").fill("--brand");
    await panel.getByRole("button").filter({hasText:"--brand"}).filter({hasText:":root"}).first().click();
    await panel.getByLabel(":root --brand").fill("#a499ff");await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();
    const colours=()=>frame.locator(".sample,.protected").evaluateAll(els=>els.map(el=>getComputedStyle(el).color));
    assert.deepEqual(await colours(),["rgb(164, 153, 255)","rgb(0, 136, 0)"]);
    assert.equal(await readFile(join(sibling,"theme.css"),"utf8"),css);assert.equal(await readFile(join(app,"theme.css"),"utf8"),css);
    await click("Apply globals");await panel.getByText(/Saved ·/).waitFor();assert.equal(await readFile(join(app,"theme.css"),"utf8"),css.replace("#635bff","#a499ff"));assert.equal(await readFile(join(sibling,"theme.css"),"utf8"),css);
    await click("Undo global");await panel.getByText(/Undone ·/).waitFor();assert.equal(await readFile(join(app,"theme.css"),"utf8"),css);assert.equal(await readFile(join(sibling,"theme.css"),"utf8"),css);
  });
}
