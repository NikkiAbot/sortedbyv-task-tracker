"use client";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {Bell,Calendar,CalendarDays,CheckCircle2,CircleAlert,ClipboardCheck,Columns3,LayoutList,BookOpen,LogOut,Menu,PanelLeftClose,Plus,Settings,UserRound,X,Inbox,ClipboardList} from "lucide-react";
import {browserClient} from "@/lib/supabase";
import {dateKey,matchesView,views,type Workspace,type Profile,type Role,type Member,type Lookup,type Task,type Notice} from "@/lib/model";
import {CreateTask} from "./task-editor";

function useWorkspaceData(initial:Workspace,user:Profile,role:Role,email:string) {
 const db=useMemo(()=>browserClient(),[]);
 const [workspace,setWorkspace]=useState(initial);
 const [members,setMembers]=useState<Member[]>([]);
 const [clients,setClients]=useState<Lookup[]>([]);
 const [categories,setCategories]=useState<Lookup[]>([]);
 const [tasks,setTasks]=useState<Task[]>([]);
 const [notices,setNotices]=useState<Notice[]>([]);
 const [profile,setProfile]=useState(user);
 const [loading,setLoading]=useState(true);
 const [connection,setConnection]=useState("Connecting");
 const [failure,setFailure]=useState("");
 const [message,setMessage]=useState<{text:string;error:boolean}|null>(null);
 const [clock,setClock]=useState(()=>new Date());
 const request=useRef(0);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const toast=useCallback((text:string,error=false)=>{
  setMessage({text,error});
  clearTimeout(timer.current);
  timer.current=setTimeout(()=>setMessage(null),6000);
 },[]);
 const refresh=useCallback(async()=>{
  const revision=++request.current;
  try{
   const results=await Promise.all([
    db.from("tasks").select("*").eq("workspace_id",initial.id).order("id").range(0,499),
    db.from("workspace_members").select("*, profiles(*)").eq("workspace_id",initial.id),
    db.from("clients").select("*").eq("workspace_id",initial.id).order("name"),
    db.from("task_categories").select("*").eq("workspace_id",initial.id).order("name"),
    db.from("notifications").select("*").eq("user_id",user.id).order("created_at",{ascending:false}).limit(100),
    db.from("workspaces").select("*").eq("id",initial.id).maybeSingle(),
    db.from("profiles").select("*").eq("id",user.id).single(),
   ]);
   if(revision!==request.current) return;
   const error=results.find(result=>result.error)?.error;
   if(error) throw error;
   const [first,people,accounts,types,inbox,space,person]=results;
   // eslint-disable-next-line @next/next/no-location-assign-relative-destination
   if(!space.data) {location.assign("/login?message=invite-required");return;}
   const all:Task[]=[...(first.data as Task[])];
   while(all.length%500===0 && all.length>0) {
    const page=await db.from("tasks").select("*").eq("workspace_id",initial.id).order("id").range(all.length,all.length+499);
    if(page.error) throw page.error;
    all.push(...page.data as Task[]);
    if(page.data.length<500) break;
   }
   if(revision!==request.current) return;
   setTasks(all);setMembers(people.data as Member[]);setClients(accounts.data as Lookup[]);setCategories(types.data as Lookup[]);
   setNotices(inbox.data as Notice[]);setWorkspace(space.data as Workspace);setProfile(person.data as Profile);setFailure("");
  }catch(error){if(revision===request.current)setFailure(errorText(error));}
  finally{if(revision===request.current)setLoading(false);}
 },[db,initial.id,user.id]);
 useEffect(()=>{
  let debounce:ReturnType<typeof setTimeout>;
  const queue=()=>{clearTimeout(debounce);debounce=setTimeout(()=>void refresh(),120);};
  queue();
  const channel=db.channel("workspace-"+initial.id);
  for(const table of ["tasks","clients","task_categories","workspaces","workspace_members","profiles","notifications"]) channel.on("postgres_changes",{event:"*",schema:"public",table},queue);
  channel.subscribe(status=>{
   setConnection(status==="SUBSCRIBED"?"Live":status==="CLOSED"||status==="CHANNEL_ERROR"||status==="TIMED_OUT"?"Reconnecting":"Connecting");
   if(status==="SUBSCRIBED") queue();
  });
  const heartbeat=setInterval(()=>{setClock(new Date());queue();},30000);
  window.addEventListener("focus",queue);
  return ()=>{clearTimeout(debounce);clearInterval(heartbeat);clearTimeout(timer.current);window.removeEventListener("focus",queue);void db.removeChannel(channel);};
 },[db,initial.id,refresh]);
 const currentRole=members.find(member=>member.user_id===user.id)?.role??role;
 async function mutate(operation:PromiseLike<{error:unknown;data?:unknown}>,success?:string) {
  try {
   const result=await operation;
   if(result.error) throw result.error;
   if(success)toast(success);
   await refresh();
   return true;
  } catch(error){toast(errorText(error),true);return false;}
 }
 return {db,workspace,profile,role:currentRole,email,members,clients,categories,tasks,notices,loading,failure,message,connection,toast,refresh,mutate,setTasks,today:dateKey(clock,workspace.timezone)};
}
export function errorText(error:unknown) {
 return typeof error==="object"&&error!==null&&"message" in error?String(error.message):"The change could not be saved. Try again.";
}
const Context=createContext<ReturnType<typeof useWorkspaceData>|null>(null);
export function useWorkspace(){
 const context=useContext(Context);
 if(!context)throw new Error("Workspace context required");
 return context;
}
const icons=[LayoutList,UserRound,Calendar,CalendarDays,Columns3,ClipboardCheck,CircleAlert,CheckCircle2];
export function taskPath(view:string){return view==="all"?"/tasks":"/tasks/"+view;}
export function Avatar({profile,size=28}:{profile?:Pick<Profile,"display_name"|"avatar_url">|null;size?:number}) {
 const name=profile?.display_name??"Unassigned";
 const url=safeUrl(profile?.avatar_url);
 return <span className="avatar" title={name} style={{width:size,height:size}}>{url?<span aria-hidden className="avatar-image" style={{backgroundImage:'url('+JSON.stringify(url)+')'}}/>:name.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase()}</span>;
}
export function safeUrl(value?:string|null) {
 try{const url=new URL(value??"");return ["https:","http:"].includes(url.protocol)?url.href:null;}catch{return null;}
}
export function WorkspaceShell({initial,user,role,email,children}:{initial:Workspace;user:Profile;role:Role;email:string;children:React.ReactNode}) {
 const state=useWorkspaceData(initial,user,role,email);
 const {workspace,profile,tasks,today,notices,db,mutate,toast,connection,message,failure,refresh}=state;
 const path=usePathname();
 const [collapsed,setCollapsed]=useState(false),[drawer,setDrawer]=useState(false),[newTask,setNewTask]=useState(false),[showInbox,setShowInbox]=useState(false);
 const drawerStart=useRef<HTMLAnchorElement>(null);
 const drawerTrigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!drawer)return;
  drawerStart.current?.focus();
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){setDrawer(false);requestAnimationFrame(()=>drawerTrigger.current?.focus());}};
  document.addEventListener("keydown",escape);
  return()=>document.removeEventListener("keydown",escape);
 },[drawer]);
 const unread=notices.filter(notice=>!notice.read).length;
 const logo=safeUrl(workspace.logo_url)??"/favicon.ico";
 const activeView=views.find(([key])=>taskPath(key)===path)?.[0];
 const screen=views.find(([key])=>key===activeView)?.[1]??(path.startsWith("/settings")?"Settings":path==="/guidelines"?"Working Guidelines":path==="/weekly-recap"?"Weekly Recap":"Task details");
 async function logout(){
  const {error}=await db.auth.signOut();
  if(error){toast(error.message,true);return;}
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  location.assign("/login");
 }
 return <Context.Provider value={state}>
  <div className={collapsed?"workspace collapsed":"workspace"} style={{"--accent":workspace.accent} as React.CSSProperties}>
   {drawer&&<button className="sidebar-scrim" aria-label="Close navigation" onClick={()=>setDrawer(false)}/>}
   <aside className={drawer?"sidebar drawer-open":"sidebar"}>
    <div className="sidebar-head">
     <Link ref={drawerStart} href="/tasks/my-tasks" className="brand" onClick={()=>setDrawer(false)} aria-label="SortedbyV home"><span className="brand-icon"><span aria-hidden="true" className="avatar-image" style={{backgroundImage:'url('+JSON.stringify(logo)+')'}}/></span><span className="sidebar-label">{workspace.name}<small>TEAM TASK TRACKER</small></span></Link>
     <button className="icon-button collapse-control" aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={17}/></button>
    </div>
    <div className="side-content">
     <div className="side-heading sidebar-label">WORKSPACE</div>
     <nav aria-label="Task views">{views.map(([key,label],index)=>{
      const Icon=icons[index];
      const count=["my-tasks","today","for-review","needs-attention"].includes(key)?tasks.filter(task=>matchesView(task,key,user.id,today)).length:0;
      return <Link key={key} href={taskPath(key)} title={label} aria-current={activeView===key?"page":undefined} onClick={()=>setDrawer(false)}><Icon size={17}/><span className="sidebar-label">{label}</span>{count>0&&<small className="sidebar-label">{count}</small>}</Link>;
     })}</nav>
    </div>
    <div className="side-bottom">
     <nav aria-label="Workspace settings">
      <Link href="/weekly-recap" title="Weekly Recap" onClick={()=>setDrawer(false)} aria-current={path==="/weekly-recap"?"page":undefined}><ClipboardList size={17}/><span className="sidebar-label">Weekly Recap</span></Link>
      <Link href="/guidelines" title="Working Guidelines" onClick={()=>setDrawer(false)} aria-current={path==="/guidelines"?"page":undefined}><BookOpen size={17}/><span className="sidebar-label">Working Guidelines</span></Link>
      <Link href="/settings" title="Settings" onClick={()=>setDrawer(false)} aria-current={path.startsWith("/settings")&&!path.endsWith("/profile")?"page":undefined}><Settings size={17}/><span className="sidebar-label">Settings</span></Link>
      <button onClick={logout} title="Log Out"><LogOut size={17}/><span className="sidebar-label">Log Out</span></button>
     </nav>
     <Link href="/settings/profile" className="profile-link" title="User Profile" onClick={()=>setDrawer(false)}><Avatar profile={profile}/><span className="sidebar-label">{profile.display_name}<small>{state.role==="admin"?"Team lead":"Team member"}</small></span></Link>
    </div>
   </aside>
   <div className="app-main" inert={drawer}>
    <header className="topbar"><div className="breadcrumbs"><button ref={drawerTrigger} className="icon-button menu-trigger" onClick={()=>setDrawer(true)} aria-label="Open navigation"><Menu size={21}/></button><span className="breadcrumb-root">Workspace</span><span className="breadcrumb-root">/</span><strong>{screen}</strong></div>
     <div className="top-actions"><span className="live" data-live={connection==="Live"}>{connection}</span>
      <div className="notification-anchor"><button className="icon-button bell" aria-label={unread?"Notifications, "+unread+" unread":"Notifications"} aria-expanded={showInbox} onClick={()=>setShowInbox(!showInbox)}><Bell size={19}/>{unread>0&&<i/>}</button>
       {showInbox&&<section className="notification-menu"><div className="row justify"><h2>Notifications</h2><button className="icon-button" aria-label="Close notifications" onClick={()=>setShowInbox(false)}><X size={17}/></button></div>
        {notices.length===0?<p className="empty-inline"><Inbox size={18}/> You’re all caught up.</p>:notices.map(item=><Link key={item.id} href={"/tasks/"+item.task_id} className={item.read?"notice":"notice unread"} onClick={()=>{setShowInbox(false);if(!item.read)void mutate(db.from("notifications").update({read:true}).eq("id",item.id));}}>{item.message}<small>{new Date(item.created_at).toLocaleString()}</small></Link>)}
       </section>}
      </div>
      {state.role==="admin"&&path.startsWith("/tasks")&&<button className="primary" onClick={()=>setNewTask(true)}><Plus size={17}/> New Task</button>}
     </div>
    </header>
    {failure&&<div className="connection-error" role="alert">{failure}<button onClick={()=>void refresh()}>Retry</button></div>}
    <main className={profile.compact?"content compact":"content"}>{children}</main>
   </div>
  </div>
  {state.role==="admin"&&newTask&&<CreateTask onClose={()=>setNewTask(false)}/>}
  {message&&<div role={message.error?"alert":"status"} className={message.error?"toast error-toast":"toast"}>{message.text}</div>}
 </Context.Provider>;
}
