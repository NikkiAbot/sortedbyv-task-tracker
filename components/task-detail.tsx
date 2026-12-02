"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import Markdown from "react-markdown";
import {ArrowDown,ArrowLeft,ArrowUp,Check,ExternalLink,File,Maximize2,Minimize2,Paperclip,Plus,Trash2} from "lucide-react";
import {canEdit,canMove,type Activity,type Attachment,type Checklist,type Comment,type Status,type Task} from "@/lib/model";
import {Avatar,errorText,safeUrl,useWorkspace} from "./workspace";
import {detailSchema,formDefaults,TaskFieldsForm,toTaskPatch,type DetailInput} from "./task-editor";
import {Sheet} from "./ui/sheet";
const fields=[
 ["objective","Task objective","What is this assignment intended to achieve?"],
 ["instructions","Instructions","Add steps, formatting requirements, and links."],
 ["expected_deliverable","Expected deliverable","Describe what finished work should include."],
 ["resources","References and resources","Add examples, brand guidelines, or shared links."],
 ["blockers","Questions and blockers","Document missing information or access issues."],
 ["final_deliverable","Final deliverable","Add notes for the reviewer."],
] as const;
const mimeTypes:Record<string,string>={
 png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",pdf:"application/pdf",doc:"application/msword",
 docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xls:"application/vnd.ms-excel",
 xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",csv:"text/csv",ppt:"application/vnd.ms-powerpoint",
 pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",zip:"application/zip"
};
function Content({body}:{body:string}){return <div className="markdown"><Markdown>{body}</Markdown></div>;}
function useTaskDetails(id:string){
 const {db,toast}=useWorkspace();
 const [items,setItems]=useState<Checklist[]>([]),[comments,setComments]=useState<Comment[]>([]),[files,setFiles]=useState<Attachment[]>([]),[activity,setActivity]=useState<Activity[]>([]);
 const serial=useRef(0);
 const refresh=useCallback(async()=>{
  const request=++serial.current;
  const results=await Promise.all([
   db.from("task_checklist_items").select("*").eq("task_id",id).order("position").order("id"),
   db.from("task_comments").select("*").eq("task_id",id).order("created_at"),
   db.from("task_attachments").select("*").eq("task_id",id).order("created_at"),
   db.from("task_activity").select("*").eq("task_id",id).order("created_at",{ascending:false}),
  ]);
  if(request!==serial.current)return;
  const failure=results.find(result=>result.error)?.error;
  if(failure){toast(errorText(failure),true);return;}
  setItems(results[0].data as Checklist[]);setComments(results[1].data as Comment[]);
  setFiles(results[2].data as Attachment[]);setActivity(results[3].data as Activity[]);
 },[db,id,toast]);
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const next=()=>{clearTimeout(timer);timer=setTimeout(()=>void refresh(),100);};
  next();
  const channel=db.channel("task-detail-"+id);
  for(const table of ["task_checklist_items","task_comments","task_attachments","task_activity"])channel.on("postgres_changes",{event:"*",schema:"public",table},next);
  channel.subscribe(status=>{if(status==="SUBSCRIBED")next();});
  const interval=setInterval(next,30000);
  return ()=>{clearTimeout(timer);clearInterval(interval);void db.removeChannel(channel);};
 },[db,id,refresh]);
 return {items,comments,files,activity,refresh};
}
export function TaskDetail({task,onClose,direct}:{task:Task;onClose:()=>void;direct:boolean}){
 const {db,profile,role,members,refresh,toast}=useWorkspace();
 const detail=useTaskDetails(task.id);
 const [wide,setWide]=useState(direct),[tab,setTab]=useState<"details"|"feedback"|"activity">("details");
 const [busy,setBusy]=useState(false),[newItem,setNewItem]=useState(""),[comment,setComment]=useState(""),[revision,setRevision]=useState(false);
 const [editing,setEditing]=useState<string|null>(null),[commentFile,setCommentFile]=useState<File|null>(null),[mentions,setMentions]=useState<string[]>([]);
 const [preview,setPreview]=useState<string|null>(null);
 const [uploading,setUploading]=useState(false);
 const selectedFile=useRef<HTMLInputElement>(null);
 const {register,handleSubmit,reset,formState:{errors,isDirty,isSubmitting}}=useForm({resolver:zodResolver(detailSchema),defaultValues:formDefaults(task)});
 const version=useRef(task.updated_at);
 const writable=canEdit(task,profile.id,role);
 const pending=busy||isSubmitting||uploading;
 const person=(id:string|null)=>members.find(member=>member.user_id===id)?.profiles;
 useEffect(()=>{if(!isDirty){version.current=task.updated_at;reset(formDefaults(task));}},[task,isDirty,reset]);
 const dirty=isDirty||!!comment.trim()||!!newItem.trim()||!!commentFile;
 useEffect(()=>{
  const warn=(event:BeforeUnloadEvent)=>{if(dirty)event.preventDefault();};
  window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
 },[dirty]);
 function close(){if(!pending&&(!dirty||window.confirm("Discard unsaved changes?")))onClose();}
 async function run(operation:PromiseLike<{error:unknown;data?:unknown}>,message:string){
  setBusy(true);
  try{const result=await operation;if(result.error)throw result.error;toast(message);await Promise.all([refresh(),detail.refresh()]);return true;}
  catch(error){toast(errorText(error),true);return false;}
  finally{setBusy(false);}
 }
 async function save(values:DetailInput,target?:Status){
  const status=target??values.status;
  if(status!==task.status&&!canMove(task,status,profile.id,role)){toast("This status change requires reviewer approval.",true);return;}
  if(version.current!==task.updated_at){toast("This task was updated by someone else. Close and reopen it to load the newest version before saving.",true);return;}
  const patch=toTaskPatch({...values,status,assigned_to:role==="admin"?values.assigned_to:task.assigned_to??"",approval_required:role==="admin"?values.approval_required:task.approval_required});
  if(await run(db.from("tasks").update({...patch,output_link:values.output_link||null}).eq("id",task.id).eq("updated_at",version.current).select("id").single(),"Task saved"))reset({...values,status});
 }
 async function upload(file:File,commentId?:string) {
  const type=mimeTypes[file.name.split(".").pop()?.toLowerCase()??""];
  if(!type||file.size<1||file.size>20*1024*1024){toast("Choose a supported product file, image, document, or ZIP up to 20 MB.",true);return false;}
  setUploading(true);
  try {
   const path=task.id+"/"+profile.id+"/"+crypto.randomUUID();
   const stored=await db.storage.from("task-files").upload(path,file,{contentType:type});
   if(stored.error)throw stored.error;
   const indexed=await db.from("task_attachments").insert({task_id:task.id,comment_id:commentId??null,path,name:file.name,mime:type,bytes:file.size});
   if(indexed.error){await db.storage.from("task-files").remove([path]);throw indexed.error;}
   await detail.refresh();toast("Attachment uploaded");return true;
  }catch(error){toast(errorText(error),true);return false;}
  finally{setUploading(false);}
 }
 async function download(file:Attachment,inline=false) {
  const result=await db.storage.from("task-files").createSignedUrl(file.path,60,inline?undefined:{download:file.name});
  if(result.error){toast(result.error.message,true);return;}
  if(inline){setPreview(result.data.signedUrl);return;}
  const link=document.createElement("a");link.href=result.data.signedUrl;link.rel="noreferrer";link.click();
 }
 function fileRow(file:Attachment){
  return <div className="file-row" key={file.id}><File size={17}/><div><strong>{file.name}</strong><small>{Math.ceil(file.bytes/1024)} KB · {file.mime} · {person(file.uploaded_by)?.display_name??"Team member"} · {new Date(file.created_at).toLocaleDateString()}</small></div>
   {(file.mime.startsWith("image/")||file.mime==="application/pdf")&&<button type="button" onClick={()=>void download(file,true)}>Preview</button>}
   <button type="button" onClick={()=>void download(file)}>Download</button></div>;
 }
 async function post(){
  if(!comment.trim())return;
  if(revision){
   if(isDirty){toast("Save task edits before requesting a revision.",true);return;}
   if(await run(db.rpc("request_revision",{t:task.id,feedback:comment.trim()}),"Revision requested")){setComment("");setRevision(false);}
   return;
  }
  const body=comment.trim();
  setBusy(true);
  try{
   const result=editing
    ?await db.from("task_comments").update({body,mentions}).eq("id",editing).select("id").single()
    :await db.from("task_comments").insert({task_id:task.id,body,mentions}).select("id").single();
   if(result.error)throw result.error;
   const uploaded=commentFile?await upload(commentFile,result.data.id):true;
   setComment(uploaded?"":body);setMentions(uploaded?[]:mentions);setEditing(uploaded?null:result.data.id);
   if(uploaded)setCommentFile(null);
   await detail.refresh();if(uploaded)toast("Comment saved");
  }catch(error){toast(errorText(error),true);}
  finally{setBusy(false);}
 }
 async function addItem(event:React.FormEvent){
  event.preventDefault();
  if(!newItem.trim())return;
  if(await run(db.from("task_checklist_items").insert({task_id:task.id,label:newItem.trim(),position:(detail.items.at(-1)?.position??0)+1}),"Checklist item added"))setNewItem("");
 }
 const body=<>
  <nav className="detail-tabs" aria-label="Task sections">{(["details","feedback","activity"] as const).map(value=><button className={tab===value?"selected-tab":""} key={value} onClick={()=>setTab(value)}>{value==="feedback"?"Feedback and revisions":value==="details"?"Details":"Activity"}</button>)}</nav>
  <div className="sheet-body">
  {tab==="details"&&<>
   <form className="stack" onSubmit={event=>void handleSubmit(values=>save(values))(event)}>
    <TaskFieldsForm register={register} nameError={errors.name?.message} task={task} readOnly={!writable}/>
    {fields.map(([key,label,placeholder])=><section className="detail-section" key={key}><label>{label}{writable?<textarea rows={key==="instructions"?4:2} placeholder={placeholder} {...register(key)}/>:null}</label>
     {task[key]&&<details open={!writable}><summary>{writable?"Preview formatting":"View "+label.toLowerCase()}</summary><Content body={task[key]}/></details>}</section>)}
    {writable&&<p className="muted markdown-hint">Use Markdown for links, lists, and basic formatting.</p>}
    <label>Output link{writable?<input type="url" placeholder="https://…" {...register("output_link")}/>:null}{errors.output_link&&<small className="error">{errors.output_link.message}</small>}</label>
    {safeUrl(task.output_link)&&<a className="text-link row" href={safeUrl(task.output_link)!} target="_blank" rel="noreferrer">Open deliverable <ExternalLink size={15}/></a>}
    {writable&&<div className="row wrap">
     <button className="primary" disabled={pending||!isDirty}>{pending?"Saving…":isDirty?"Save changes":"Saved"}</button>
     {task.status!=="For Review"&&task.status!=="Completed"&&<button type="button" disabled={pending} onClick={event=>void handleSubmit(values=>save(values,values.approval_required?"For Review":"Completed"))(event)}>{task.approval_required?"Submit for review":"Complete task"}</button>}
     {task.status==="For Review"&&role==="admin"&&<><button type="button" disabled={pending} onClick={event=>void handleSubmit(values=>save(values,"Completed"))(event)}><Check size={15}/> Approve task</button><button type="button" disabled={pending} onClick={()=>{setTab("feedback");setRevision(true);setEditing(null);}}>Request revision</button></>}
     {task.status==="Completed"&&role==="admin"&&<button type="button" disabled={pending} onClick={event=>void handleSubmit(values=>save(values,"In Progress"))(event)}>Reopen task</button>}
    </div>}
   </form>
   <section className="detail-section"><div className="row justify"><h3>Completion checklist</h3><span className="muted">{detail.items.filter(item=>item.done).length}/{detail.items.length}</span></div>
    <progress aria-label="Checklist progress" value={detail.items.filter(item=>item.done).length} max={Math.max(1,detail.items.length)}/>
    {detail.items.map((item,index)=><div className="checklist-row" key={item.id}>
     <input type="checkbox" aria-label={item.label} checked={item.done} disabled={!writable||pending} onChange={event=>void run(db.from("task_checklist_items").update({done:event.target.checked}).eq("id",item.id).select("id").single(),"Checklist updated")}/>
     <input aria-label="Checklist item name" key={item.label} defaultValue={item.label} readOnly={!writable} onBlur={event=>{
      const label=event.target.value.trim();if(label&&label!==item.label)void run(db.from("task_checklist_items").update({label}).eq("id",item.id).select("id").single(),"Checklist updated");
      else event.target.value=item.label;
     }} onKeyDown={event=>{if(event.key==="Enter")event.currentTarget.blur();}}/>
     {writable&&<><button type="button" className="icon-button" disabled={pending||index===0} aria-label={"Move up: "+item.label} onClick={()=>void run(db.rpc("swap_checklist",{first_id:item.id,second_id:detail.items[index-1].id}),"Checklist reordered")}><ArrowUp size={15}/></button>
      <button type="button" className="icon-button" disabled={pending||index===detail.items.length-1} aria-label={"Move down: "+item.label} onClick={()=>void run(db.rpc("swap_checklist",{first_id:item.id,second_id:detail.items[index+1].id}),"Checklist reordered")}><ArrowDown size={15}/></button>
      <button type="button" className="icon-button" disabled={pending} aria-label={"Remove "+item.label} onClick={()=>{if(confirm("Remove this checklist item?"))void run(db.from("task_checklist_items").delete().eq("id",item.id).select("id").single(),"Checklist item removed");}}><Trash2 size={15}/></button></>}
    </div>)}
    {writable&&<form className="row" onSubmit={addItem}><input aria-label="New checklist item" placeholder="Add checklist item" value={newItem} onChange={event=>setNewItem(event.target.value)}/><button aria-label="Add checklist item" disabled={pending||!newItem.trim()}><Plus size={16}/></button></form>}
   </section>
   <section className="detail-section"><div className="row justify"><h3>Task attachments</h3>{writable&&<button type="button" disabled={pending} onClick={()=>selectedFile.current?.click()}><Paperclip size={15}/> Upload file</button>}</div>
    <input ref={selectedFile} type="file" hidden accept={Object.keys(mimeTypes).map(extension=>"."+extension).join(",")} onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file);event.target.value="";}}/>
    {detail.files.filter(file=>!file.comment_id).map(fileRow)}
   </section>
   {role==="admin"&&<button className="danger" disabled={pending} onClick={()=>{if(confirm("Permanently delete this task and its history?"))void run(db.from("tasks").delete().eq("id",task.id).select("id").single(),"Task deleted").then(ok=>{if(ok)onClose();});}}><Trash2 size={15}/> Delete task</button>}
  </>}
  {tab==="feedback"&&<>
   {detail.comments.length===0&&<p className="muted">No feedback or comments yet.</p>}
   {detail.comments.map(item=><article key={item.id} className={item.kind==="revision"?"comment revision":"comment"}>
    <header className="row"><Avatar profile={person(item.author_id)} size={25}/><strong>{person(item.author_id)?.display_name??"Team member"}</strong><small>{new Date(item.created_at).toLocaleString()} {item.edited_at&&" · Edited"}</small></header>
    {item.kind==="revision"&&<span className="revision-label">Revision requested</span>}
    <Content body={item.body}/>
    {detail.files.filter(file=>file.comment_id===item.id).map(fileRow)}
    {item.author_id===profile.id&&item.kind==="comment"&&<div className="row"><button disabled={pending} onClick={()=>{setEditing(item.id);setComment(item.body);setMentions(item.mentions);setRevision(false);}}>Edit</button><button disabled={pending} onClick={()=>{if(confirm("Delete this comment?"))void run(db.from("task_comments").delete().eq("id",item.id).select("id").single(),"Comment deleted");}}>Delete</button></div>}
   </article>)}
   <section className="detail-section stack">
    <label>{revision?"Requested changes":editing?"Edit comment":"Add feedback or comment"}<textarea rows={4} value={comment} maxLength={16000} onChange={event=>setComment(event.target.value)} placeholder={revision?"Describe what needs to change.":"Write a comment…"}/></label>
    {!revision&&<div className="row wrap"><label className="inline-label"><span>Mention</span><select aria-label="Mention a teammate" value="" onChange={event=>{
     const teammate=person(event.target.value);if(!teammate)return;
     setMentions(previous=>[...new Set([...previous,event.target.value])]);setComment(previous=>previous+" @"+teammate.display_name+" ");
    }}><option value="">Choose teammate</option>{members.filter(member=>member.active&&member.user_id!==profile.id).map(member=><option key={member.id} value={member.user_id}>{member.profiles?.display_name??"Team member"}</option>)}</select></label>
    <label className="file-input"><Paperclip size={15}/> {commentFile?.name??"Attach file"}<input type="file" accept={Object.keys(mimeTypes).map(extension=>"."+extension).join(",")} onChange={event=>setCommentFile(event.target.files?.[0]??null)}/></label>
    {commentFile&&<button onClick={()=>setCommentFile(null)}>Remove file</button>}</div>}
    <div className="row"><button className="primary" disabled={!comment.trim()||pending} onClick={()=>void post()}>{revision?"Send revision request":editing?"Save comment":"Post comment"}</button>
     {(revision||editing)&&<button disabled={pending} onClick={()=>{setRevision(false);setEditing(null);setComment("");setMentions([]);setCommentFile(null);}}>Cancel</button>}</div>
   </section>
  </>}
  {tab==="activity"&&<div className="activity">{detail.activity.map(item=><div key={item.id} className="row"><Avatar profile={person(item.actor_id)} size={24}/><div><strong>{item.action}</strong><small>{person(item.actor_id)?.display_name??"Workspace"} · {new Date(item.created_at).toLocaleString()}</small></div></div>)}</div>}
  </div>
 </>;
 return <>
 {direct?<section className="task-page"><header className="row justify"><div><button onClick={close}><ArrowLeft size={16}/> All Tasks</button><h1>{task.name}</h1></div></header>{body}</section>:
 <Sheet title={task.name} description="Assignment, deliverables, and team feedback" wide={wide} onClose={close}><button className="expand-button" aria-label={wide?"Shrink details":"Expand details"} onClick={()=>setWide(!wide)}>{wide?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>{body}</Sheet>}
 {preview&&<Sheet title="Attachment preview" description="Private workspace file" wide onClose={()=>setPreview(null)}><iframe className="file-preview" src={preview} title="Attachment preview" sandbox=""/></Sheet>}
 </>;
}
