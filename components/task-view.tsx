"use client";
import {useRef,useState,useSyncExternalStore} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {DndContext,KeyboardSensor,PointerSensor,TouchSensor,useDraggable,useDroppable,useSensor,useSensors,type DragEndEvent} from "@dnd-kit/core";
import {ArrowUpRight,BookOpen,Calendar,GripVertical,Inbox,Search,SlidersHorizontal,X} from "lucide-react";
import {Avatar,safeUrl,useWorkspace} from "./workspace";
import {TaskDetail} from "./task-detail";
import {attentionReason,canEdit,canMove,dateKey,dueLabel,emptyFilters,filterTasks,matchesView,oldestReviewFirst,overdue,reviewAge,priorities,statuses,views,type Filters,type Status,type Task,type View} from "@/lib/model";
const descriptions:Record<View,string>={
 all:"Keep track of assignments across every client.", "my-tasks":"Your open assignments, ordered by priority and deadline.",
 today:"Open assignments due today.", "this-week":"Open assignments due Monday through Sunday.", board:"Track work as it moves from assignment to approval.",
 "for-review":"Review deliverables and send feedback to the team.", "needs-attention":"Resolve blockers and catch overdue assignments.", completed:"Find finished work, deliverables, and previous feedback."
};
export function Badge({value,kind}:{value:string;kind:"status"|"priority"}) {
 return <span className={"badge "+kind} data-value={value}><i/>{value}</span>;
}
function TaskTable({tasks,view,open,move}:{tasks:Task[];view:View;open:(id:string)=>void;move:(task:Task,status:Status)=>void}) {
 const {clients,categories,members,profile,role,today,workspace,db,mutate}=useWorkspace();
 return <div className="table-wrap"><table><thead><tr><th>Task name</th><th>Client</th><th>Assigned to</th><th>Status</th><th>Priority</th><th>{view==="completed"?"Completed":"Due date"}</th><th>Category</th><th>{view==="for-review"?"Finished project":"Output"}</th>{view==="for-review"&&<><th>Submitted</th><th>Review</th></>}</tr></thead>
 <tbody>{tasks.map(task=>{
  const client=clients.find(item=>item.id===task.client_id);
  const member=members.find(item=>item.user_id===task.assigned_to)?.profiles;
  const url=safeUrl(task.output_link),edit=canEdit(task,profile.id,role);
  const reason=view==="needs-attention"?attentionReason(task,today):null;
  const submitted=task.submitted_at;
  return <tr key={task.id}>
   <td data-col="Task"><button className="task-name" onClick={()=>open(task.id)}>{task.name}</button>{reason&&<div><Badge value={reason} kind="status"/></div>}</td>
   <td data-col="Client">{client?<span className="client-chip" style={{color:client.color}}>{client.name}</span>:<span className="muted">—</span>}</td>
   <td data-col="Assignee"><span className="row assignee"><Avatar profile={member} size={23}/><span>{member?.display_name??"Unassigned"}</span></span></td>
   <td data-col="Status">{edit?<div className="inline-select"><Badge value={task.status} kind="status"/><select aria-label={"Status for "+task.name} value={task.status} onChange={event=>move(task,event.target.value as Status)}>{statuses.filter(value=>value===task.status||canMove(task,value,profile.id,role)).map(value=><option key={value}>{value}</option>)}</select></div>:<Badge value={task.status} kind="status"/>}</td>
   <td data-col="Priority">{role==="admin"?<div className="inline-select"><Badge value={task.priority} kind="priority"/><select aria-label={"Priority for "+task.name} value={task.priority} onChange={event=>void mutate(db.from("tasks").update({priority:event.target.value}).eq("id",task.id).eq("updated_at",task.updated_at).select("id").single(),"Priority updated")}>{priorities.map(value=><option key={value}>{value}</option>)}</select></div>:<Badge value={task.priority} kind="priority"/>}</td>
   <td data-col="Due date" className={overdue(task,today)?"overdue":"muted"}>{view==="completed"&&task.completed_at?dueLabel(dateKey(new Date(task.completed_at),workspace.timezone)):dueLabel(task.due_date)}{overdue(task,today)&&<small>Overdue</small>}</td>
   <td data-col="Category">{categories.find(item=>item.id===task.category_id)?.name??"—"}</td>
   <td data-col="Output">{url?<a className="output-link" href={url} target="_blank" rel="noreferrer" aria-label={"Open deliverable for "+task.name}>{view==="for-review"&&"Open project"}<ArrowUpRight size={16}/></a>:"—"}</td>
   {view==="for-review"&&<>
    <td data-col="Submitted">{submitted?<><time dateTime={submitted}>{dueLabel(dateKey(new Date(submitted),workspace.timezone))}</time><small className="review-age">{reviewAge(submitted,today,workspace.timezone)}</small></>:<span className="muted">Date unavailable</span>}</td>
    <td data-col="Review"><button onClick={()=>open(task.id)}>Review</button></td>
   </>}
  </tr>;
 })}</tbody></table></div>;
}
function BoardCard({task,open}:{task:Task;open:(id:string)=>void}) {
 const {profile,role,members,clients,today}=useWorkspace();
 const edit=canEdit(task,profile.id,role);
 const {attributes,listeners,setNodeRef,transform,isDragging}=useDraggable({id:task.id,disabled:!edit});
 const client=clients.find(item=>item.id===task.client_id);
 const member=members.find(item=>item.user_id===task.assigned_to)?.profiles;
 return <article className="board-card" ref={setNodeRef} style={transform?{transform:"translate3d("+transform.x+"px,"+transform.y+"px,0)",zIndex:isDragging?5:undefined}:undefined}>
  <div className="row justify"><button className="task-name" onClick={()=>open(task.id)}>{task.name}</button>{edit&&<button aria-label={"Move "+task.name} className="icon-button drag-handle" {...attributes} {...listeners}><GripVertical size={16}/></button>}</div>
  {client&&<span className="client-chip" style={{color:client.color}}>{client.name}</span>}
  <div className="row justify"><Badge value={task.priority} kind="priority"/><Avatar profile={member} size={23}/></div>
  <span className={"row "+(overdue(task,today)?"overdue":"muted")}><Calendar size={14}/>{dueLabel(task.due_date)}{overdue(task,today)&&" · Overdue"}</span>
 </article>;
}
function BoardColumn({status,tasks,open}:{status:Status;tasks:Task[];open:(id:string)=>void}) {
 const {isOver,setNodeRef}=useDroppable({id:status});
 return <section className={isOver?"board-column drop-target":"board-column"} ref={setNodeRef}><header className="row justify"><Badge value={status} kind="status"/><span>{tasks.length}</span></header>{tasks.map(task=><BoardCard key={task.id} task={task} open={open}/>)}{!tasks.length&&<p className="muted board-empty">No tasks</p>}</section>;
}
function Board({tasks,open,move}:{tasks:Task[];open:(id:string)=>void;move:(task:Task,status:Status)=>void}) {
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(TouchSensor,{activationConstraint:{delay:220,tolerance:8}}),useSensor(KeyboardSensor));
 function drop({active,over}:DragEndEvent){
  const task=tasks.find(item=>item.id===active.id);
  if(task&&over&&statuses.includes(over.id as Status)&&task.status!==over.id)move(task,over.id as Status);
 }
 return <DndContext id="task-board" sensors={sensors} onDragEnd={drop}><div className="board">{statuses.map(status=><BoardColumn key={status} status={status} tasks={tasks.filter(task=>task.status===status)} open={open}/>)}</div></DndContext>;
}
function showGuidance(){return localStorage.getItem("sortedbyv-guidance")!=="hidden";}
function subscribeToStorage(callback:()=>void){
 window.addEventListener("storage",callback);
 return ()=>window.removeEventListener("storage",callback);
}
export function TaskView({view,directId}:{view:View;directId?:string}) {
 const {tasks,clients,categories,members,profile,role,today,loading,db,toast,refresh,setTasks}=useWorkspace();
 const router=useRouter();
 const [filters,setFilters]=useState<Filters>(emptyFilters);
 const [oldestFirst,setOldestFirst]=useState(false);
 const [filterOpen,setFilterOpen]=useState(false);
 const [searchScope,setSearchScope]=useState<"workspace"|"view">("workspace");
 const [selected,setSelected]=useState<string|null>(null);
 const [dismissed,setDismissed]=useState(false);
 const guidance=useSyncExternalStore(subscribeToStorage,showGuidance,()=>true)&&!dismissed;
 const moving=useRef(new Set<string>());

 const title=views.find(([key])=>key===view)?.[1]??"All Tasks";
 const globalSearch=!!filters.search.trim()&&searchScope==="workspace"&&view!=="all";
 const resultView=globalSearch?"all":view;
 const shown=filterTasks(tasks,filters,clients,resultView,profile.id,today);
 if(resultView==="for-review"&&oldestFirst)shown.sort(oldestReviewFirst);
 const selectedId=directId??selected;
 const current=tasks.find(task=>task.id===selectedId);
 const filterCount=Object.entries(filters).filter(([key,value])=>key!=="search"&&value).length;
 const total=tasks.filter(task=>matchesView(task,view,profile.id,today)).length;
 function close(){if(directId)router.push("/tasks");else setSelected(null);}
 async function move(task:Task,status:Status){
  if(!canMove(task,status,profile.id,role)){toast(status==="Needs Revision"?"Open the task and use Request revision to add feedback.":"This status change requires reviewer approval.",true);return;}
  if(moving.current.has(task.id))return;
  moving.current.add(task.id);
  setTasks(items=>items.map(item=>item.id===task.id?{...item,status}:item));
  try{
   const {error}=await db.from("tasks").update({status}).eq("id",task.id).eq("updated_at",task.updated_at).select("id").single();
   if(error)throw error;
   toast("Moved to "+status);
  }catch{
   setTasks(items=>items.map(item=>item.id===task.id&&item.updated_at===task.updated_at?task:item));
   toast("Status could not be saved. The task may have changed or require review.",true);
  }finally{moving.current.delete(task.id);await refresh();}
 }
 const change=(key:keyof Filters,value:string)=>setFilters(previous=>({...previous,[key]:value}));
 return <>
  {!directId&&<>
  <section className="page-intro"><div className="row"><h1>{title}</h1>{!loading&&<span className="task-count">{total}</span>}</div><p>{descriptions[view]}</p></section>
  <div className="toolbar"><label className="search-box"><Search size={17}/><input aria-label="Search tasks" placeholder="Search tasks…" value={filters.search} onChange={event=>change("search",event.target.value)}/>{filters.search&&<button className="icon-button" aria-label="Clear search" onClick={()=>change("search","")}><X size={14}/></button>}</label>
   <button className={filterOpen?"active-button":""} aria-expanded={filterOpen} onClick={()=>setFilterOpen(!filterOpen)}><SlidersHorizontal size={16}/> Filters{filterCount>0&&<span className="filter-count">{filterCount}</span>}</button>
   {resultView==="for-review"&&<label className="review-sort">Sort review queue<select value={oldestFirst?"oldest":"priority"} onChange={event=>setOldestFirst(event.target.value==="oldest")}><option value="priority">Priority</option><option value="oldest">Oldest first</option></select></label>}
   {(filterCount>0||filters.search)&&<button className="text-button" onClick={()=>setFilters(emptyFilters)}>Clear all</button>}
  </div>
  {!!filters.search.trim()&&view!=="all"&&<label className="search-scope">Search in <select value={searchScope} onChange={event=>setSearchScope(event.target.value as "workspace"|"view")}><option value="workspace">All tasks</option><option value="view">{title}</option></select></label>}
  {filterOpen&&<div className="filter-grid">
   {([
    ["client_id","Client",clients.map(item=>[item.id,item.name])],
    ["assigned_to","Assigned to",members.map(item=>[item.user_id,item.profiles?.display_name??"Team member"])],
    ["status","Status",statuses.map(item=>[item,item])],["priority","Priority",priorities.map(item=>[item,item])],
    ["category_id","Category",categories.map(item=>[item.id,item.name])],
   ] as [keyof Filters,string,string[][]][]).map(([key,label,options])=><label key={key}>{label}<select value={filters[key]} onChange={event=>change(key,event.target.value)}><option value="">Any</option>{options.map(([value,text])=><option key={value} value={value}>{text}</option>)}</select></label>)}
   <label>Due date<input type="date" value={filters.due_date} onChange={event=>change("due_date",event.target.value)}/></label>
  </div>}
  {loading?<div className="skeleton-list" aria-label="Loading tasks">{Array.from({length:5},(_,index)=><div key={index}/>)}</div>:resultView==="board"?<Board tasks={shown} open={setSelected} move={move}/>:shown.length?<TaskTable tasks={shown} view={resultView} open={setSelected} move={move}/>:<section className="empty"><Inbox size={27}/><h2>{total||globalSearch?"No matching tasks":"No tasks here yet"}</h2><p>{total||globalSearch?"Adjust your search or filters to see more assignments.":"Assignments will appear here as they meet this view’s criteria."}</p></section>}
  {guidance&&<div className="guidance"><BookOpen size={17}/><span>Keep questions and feedback with the task. <Link href="/guidelines">View working guidelines</Link></span><button className="icon-button" aria-label="Dismiss guidelines reminder" onClick={()=>{localStorage.setItem("sortedbyv-guidance","hidden");setDismissed(true);}}><X size={16}/></button></div>}
  </>}
  {current?<TaskDetail key={current.id} task={current} onClose={close} direct={!!directId}/>:directId&&<div className="empty"><Inbox size={24}/><h2>{loading?"Loading task…":"Task unavailable"}</h2>{!loading&&<Link href="/tasks">Back to all tasks</Link>}</div>}
 </>;
}
