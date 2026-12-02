"use client";
import Link from "next/link";
import {useWorkspace} from "@/components/workspace";
import {dueLabel,weeklyRecap,type Task} from "@/lib/model";

function RecapSection({title,tasks,empty}:{title:string;tasks:Task[];empty:string}){
 return <section className="recap-section">
  <h2>{title} <span className="task-count">{tasks.length}</span></h2>
  {tasks.length?<ul>{tasks.map(task=><li key={task.id}>
   <Link className="text-link" href={"/tasks/"+task.id}>{task.name}</Link>
   {task.due_date&&<span className="muted">Due {dueLabel(task.due_date)}</span>}
  </li>)}</ul>:<p className="muted">{empty}</p>}
 </section>;
}

export default function WeeklyRecap(){
 const {tasks,today,workspace,loading,failure}=useWorkspace();
 const recap=weeklyRecap(tasks,today,workspace.timezone);
 return <>
  <header className="page-intro"><h1>Weekly Recap</h1><p>{dueLabel(recap.start)} – {dueLabel(recap.end)} · {workspace.timezone}</p></header>
  {loading?<p role="status">Loading recap…</p>:failure?null:<div className="recap-grid">
   <RecapSection title="Shipped this week" tasks={recap.shipped} empty="No completed tasks this week."/>
   <RecapSection title="Overdue" tasks={recap.overdue} empty="No overdue tasks."/>
   <RecapSection title="Waiting for review" tasks={recap.waiting} empty="Nothing is waiting for review."/>
   <RecapSection title={"Due next week ("+dueLabel(recap.nextStart)+" – "+dueLabel(recap.nextEnd)+")"} tasks={recap.upcoming} empty="No open tasks due next week."/>
  </div>}
 </>;
}
