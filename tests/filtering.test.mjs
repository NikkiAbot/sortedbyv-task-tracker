import assert from "node:assert/strict";
import test from "node:test";
import {attentionReason,weeklyRecap,canMove,dateKey,emptyFilters,filterTasks,matchesView,overdue,weekRange} from "../lib/model.ts";
const make=(name,patch={})=>({id:name,name,priority:"Medium",due_date:null,status:"To Do",created_at:"2026-12-02",assigned_to:"jules",approval_required:true,...patch});
test("workspace date uses timezone, and the week runs Monday to Sunday",()=>{
 assert.equal(dateKey(new Date("2026-12-01T20:00:00Z"),"Asia/Manila"),"2026-12-02");
 assert.equal(dateKey(new Date("2026-12-01T20:00:00Z"),"America/Denver"),"2026-12-01");
 assert.deepEqual(weekRange("2026-12-06"),["2026-11-30","2026-12-06"]);
 assert.equal(matchesView(make("work",{due_date:"2026-11-30"}),"this-week","jules","2026-12-06"),true);
 assert.equal(matchesView(make("work",{due_date:"2026-12-07"}),"this-week","jules","2026-12-06"),false);
});
test("search and filters compose and deadlines sort within priority",()=>{
 const tasks=[make("No date",{client_id:"a"}),make("Dated",{client_id:"a",due_date:"2026-12-02"}),make("Urgent",{client_id:"a",priority:"Urgent"}),make("Other",{client_id:"b"})];
 const shown=filterTasks(tasks,{...emptyFilters,client_id:"a",search:"soap"},[{id:"a",name:"Botanie Soap"}],"my-tasks","jules","2026-12-02");
 assert.deepEqual(shown.map(item=>item.name),["Urgent","Dated","No date"]);
 assert.equal(matchesView(tasks[0],"my-tasks","mara","2026-12-02"),false);
});
test("attention shows overdue or blocked but ignores completed work",()=>{
 const completed=make("done",{status:"Completed",due_date:"2026-11-30"});
 assert.equal(overdue(completed,"2026-12-02"),false);
 assert.equal(matchesView(completed,"needs-attention","jules","2026-12-02"),false);
 assert.equal(matchesView(make("blocked",{status:"Blocked"}),"needs-attention","jules","2026-12-02"),true);
});
test("approval and revision actions have distinct role and workflow gates",()=>{
 const review=make("review",{status:"For Review"});
 assert.equal(canMove(review,"Completed","jules","member"),false);
 assert.equal(canMove(review,"Completed","mara","admin"),true);
 assert.equal(canMove(make("draft"),"Completed","mara","admin"),false);
 assert.equal(canMove(review,"Needs Revision","mara","admin"),false);
 assert.equal(canMove(make("direct",{approval_required:false}),"Completed","jules","member"),false);
 assert.equal(canMove(make("someone else's"),"Blocked","mara","member"),false);
});

test("weekly recap uses workspace dates and shows attention reasons",()=>{
 const today="2026-12-02";
 const tasks=[
  make("shipped",{status:"Completed",completed_at:"2026-11-29T17:00:00Z"}),
  make("late",{status:"Blocked",due_date:"2026-12-01"}),
  make("waiting",{status:"For Review",submitted_at:"2026-12-02T01:00:00Z"}),
  make("older",{status:"For Review",submitted_at:"2026-12-01T01:00:00Z"}),
  make("next Monday",{due_date:"2026-12-07"}),
 ];
 const recap=weeklyRecap(tasks,today,"Asia/Manila");
 assert.deepEqual(recap.shipped.map(task=>task.name),["shipped"]);
 assert.deepEqual(recap.waiting.map(task=>task.name),["older","waiting"]);
 assert.deepEqual(recap.upcoming.map(task=>task.name),["next Monday"]);
 assert.equal(attentionReason(tasks[1],today),"Both");
});
