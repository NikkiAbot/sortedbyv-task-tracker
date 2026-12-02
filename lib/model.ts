export const statuses = ["To Do","In Progress","Blocked","For Review","Needs Revision","Completed"] as const;
export const priorities = ["Urgent","High","Medium","Low"] as const;
export const views = [
 ["all","All Tasks"], ["my-tasks","My Tasks"], ["today","Today"], ["this-week","This Week"],
 ["board","Task Board"], ["for-review","For Review"], ["needs-attention","Needs Attention"], ["completed","Completed"],
] as const;
export type Status = typeof statuses[number];
export type Priority = typeof priorities[number];
export type View = typeof views[number][0];
export type Role = "admin" | "member";
export type Workspace = {id:string; name:string; timezone:string; logo_url:string|null; accent:string};
export type Profile = {id:string; display_name:string; avatar_url:string|null; compact:boolean};
export type Member = {id:string; user_id:string; active:boolean; role:Role; profiles:Profile|null};
export type Lookup = {id:string; name:string; color?:string; archived:boolean};
export type TaskFields = {
 name:string; assigned_to:string|null; client_id:string|null; category_id:string|null; status:Status;
 priority:Priority; due_date:string|null; approval_required:boolean;
};
export type Task = TaskFields & {
 id:string; workspace_id:string; created_by:string; created_at:string; updated_at:string;
 completed_at:string|null; reviewed_at:string|null; reviewed_by:string|null;
 objective:string; instructions:string; expected_deliverable:string; resources:string; blockers:string; final_deliverable:string; output_link:string|null;
};
export type Checklist = {id:string; label:string; done:boolean; position:number};
export type Comment = {id:string; author_id:string; body:string; kind:"comment"|"revision"; mentions:string[]; created_at:string; edited_at:string|null};
export type Attachment = {id:string; path:string; name:string; mime:string; bytes:number; uploaded_by:string; created_at:string; comment_id:string|null};
export type Activity = {id:string; actor_id:string|null; action:string; created_at:string};
export type Notice = {id:string; task_id:string; message:string; read:boolean; created_at:string};
export type Invitation = {id:string; email:string; role:Role; created_at:string};
export type Filters = {search:string; client_id:string; assigned_to:string; status:string; priority:string; category_id:string; due_date:string};
export const emptyFilters:Filters = {search:"",client_id:"",assigned_to:"",status:"",priority:"",category_id:"",due_date:""};
export function dateKey(date:Date, timezone:string) {
 const parts = new Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
 const part = (field:string) => parts.find(item=>item.type===field)?.value;
 return [part("year"),part("month"),part("day")].join("-");
}
export function weekRange(today:string) {
 const monday = new Date(today+"T00:00:00Z");
 monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 const sunday = new Date(monday);
 sunday.setUTCDate(monday.getUTCDate()+6);
 return [monday.toISOString().slice(0,10),sunday.toISOString().slice(0,10)];
}
export function overdue(task:TaskFields,today:string) {
 return task.status!=="Completed" && !!task.due_date && task.due_date<today;
}
export function matchesView(task:Task,view:View,user:string,today:string) {
 const active = task.status!=="Completed";
 switch(view) {
  case "my-tasks": return active && task.assigned_to===user;
  case "today": return active && task.due_date===today;
  case "this-week": {
   const [first,last] = weekRange(today);
   return active && !!task.due_date && task.due_date>=first && task.due_date<=last;
  }
  case "for-review": return task.status==="For Review";
  case "needs-attention": return task.status==="Blocked" || overdue(task,today);
  case "completed": return !active;
  default: return true;
 }
}
export function filterTasks(tasks:Task[],filters:Filters,clients:Lookup[],view:View,user:string,today:string) {
 const {search,...fields}=filters;
 const query=search.trim().toLowerCase();
 const pairs=Object.entries(fields) as [keyof typeof fields,string][];
 return tasks.filter(task => matchesView(task,view,user,today) &&
  pairs.every(([key,value])=>!value || task[key]===value) &&
  (!query || [task.name,task.objective,task.instructions,clients.find(c=>c.id===task.client_id)?.name].some(value=>value?.toLowerCase().includes(query))))
  .sort((a,b)=>view==="completed"
   ? (b.completed_at??"").localeCompare(a.completed_at??"")
   : priorities.indexOf(a.priority)-priorities.indexOf(b.priority) ||
    (a.due_date??"9999").localeCompare(b.due_date??"9999") || b.created_at.localeCompare(a.created_at));
}
export function canEdit(task:Task,user:string,role:Role) {
 return role==="admin" || task.assigned_to===user && task.status!=="Completed";
}
export const memberStatuses = ["To Do","In Progress","For Review"] as const;
export function canMove(task:Task,target:Status,user:string,role:Role) {
 if (!canEdit(task,user,role) || target==="Needs Revision") return false;
 if (role==="member") return memberStatuses.some(status=>status===target);
 if (target==="Completed" && task.approval_required) return role==="admin" && task.status==="For Review";
 return true;
}
export function dueLabel(date:string|null) {
 return date ? new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z")) : "No deadline";
}
