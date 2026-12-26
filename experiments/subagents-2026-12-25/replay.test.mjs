// Updated: 2026-12-26 15:09
// Version: 2.1
// 2.1: replay Herdr menu launches without a mod-specific tab builder.
// 1.2: accept verified remote foreground clients and keep full addresses distinct.
// 1.1: replay local native events and two machines' HC families.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const mod = resolve(process.env.TEST_MOD || "mods/agents-pro");
const { NativeEvents, dedicatedCodex, helperTree } = await import(pathToFileURL(mod+"/native.js"));
function term(address, app="codex", parent=null) {
  return {address, parent, state:"live", status:"working", created_ms:1, report:{app,state:"working"},
    argv:["/bin/sh","-lic","exec","codex","--no-daemon"], foreground:{argv:["/opt/bin/codex","--no-daemon"]}};
}
test("Herdr menu launches support direct and shell-wrapped Codex on both machines",()=>{
  for (const address of ["t1", "mini/t1"]) {
    const t = term(address);
    assert.ok(dedicatedCodex(t));
    assert.ok(dedicatedCodex({...t, argv:["codex","--no-daemon"]}));
  }
});
test("owner requires both a dedicated launch and the running client",()=>{
  const t=term("t1");
  for(const other of [term("invalid/path/t1"),{...t,foreground:null},{...t,argv:["codex"]},{...t,foreground:{argv:["/bin/zsh"]}},{...t,state:"finished"}])
    assert.ok(!dedicatedCodex(other));
});
test("same numbered local and remote terminals own separate HC families",()=>{
  const terms = ["","mini/"].flatMap(m=>[term(m+"t1"),term(m+"t2","codex",m+"t1"),term(m+"t3","claude",m+"t2")]);
  const list = new Map(terms.map(t=>[t.address,"working"]));
  const tree=helperTree(terms,list,new NativeEvents());
  for(const m of ["","mini/"]) assert.deepEqual(tree.get(m+"t1").map(r=>r.terminal.address),[m+"t2",m+"t3"]);
});
test("two independent clients plus shared Codex, Claude Code, Antigravity and remote",async t=>{
  const root=mkdtempSync(tmpdir()+"/apreplay-");
  t.after(()=>rmSync(root,{force:true,recursive:true}));
  const n=new NativeEvents(), dir=root+"/data/agents-pro/native";
  const terms=[term("t1"),term("t2"),{...term("t3"),argv:["codex"]},term("t4","claude"),term("t5","agy"),term("mini/t1")];
  const apps=["codex","codex","codex","claude-code","antigravity","codex"];
  async function fire(stop) {
    for(const [i,app] of apps.entries()) {
      const payload=app==="antigravity"?{hookEventName:stop?"Stop":"SessionStart",conversationId:"child",rootConversationId:"root"}:
        {hook_event_name:stop?"SubagentStop":"SubagentStart",agent_id:"child"+i,agent_type:"Explore"+i};
      const r=spawnSync(process.execPath,[mod+"/helper/native-event.mjs",app],{env:{HERDR_APP_HOME:root,HC_TERMINAL_ID:terms[i].address},input:JSON.stringify(payload)});
      assert.equal(r.status,0);
    }
    await n.refresh(dir,Date.now(),terms);
    assert.deepEqual(terms.map(x=>n.forTerminal(x).map(e=>e.role)),[["Explore0"],["Explore1"],[],["Explore3"],["Subagent"],[]]);
    assert.ok([...n.events.values()].every(e=>e.ended===stop));
  }
  await fire(false);
  await n.refresh(dir,Date.now(),[{...terms[0],foreground:null},...terms.slice(1)]);
  assert.equal(n.forTerminal(terms[0]).length,0);
  await fire(true);
  await n.refresh(dir,Date.now()+20001,terms);
  assert.equal(n.events.size,0);
});
