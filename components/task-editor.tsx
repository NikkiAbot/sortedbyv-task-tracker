"use client";
import {useEffect,useRef,useState} from "react";
import {useForm,type UseFormRegister} from "react-hook-form";
import {z} from "zod";
import {zodResolver} from "@hookform/resolvers/zod";
import {useRouter} from "next/navigation";
import {useWorkspace} from "./workspace";
import {statuses,priorities,canMove,type Task,type Status} from "@/lib/model";
import {Sheet} from "./ui/sheet";
const base=z.object({
 name:z.string().trim().min(1,"Enter a task name").max(200),
 assigned_to:z.string(),client_id:z.string(),category_id:z.string(),status:z.enum(statuses),priority:z.enum(priorities),
 due_date:z.string(),approval_required:z.boolean()
});
export const detailSchema=base.extend({
 objective:z.string(),instructions:z.string(),expected_deliverable:z.string(),resources:z.string(),blockers:z.string(),final_deliverable:z.string(),
 output_link:z.string().trim().refine(value=>!value||/^https?:\/\//i.test(value)&&z.url().safeParse(value).success,"Enter an https:// or http:// URL")
});
export type DetailInput=z.infer<typeof detailSchema>;
export const formDefaults=(task?:Task,owner=""):DetailInput=>({
 name:task?.name??"",assigned_to:task?.assigned_to??owner,client_id:task?.client_id??"",category_id:task?.category_id??"",
 status:task?.status??"To Do",priority:task?.priority??"Medium",due_date:task?.due_date??"",approval_required:task?.approval_required??true,
 objective:task?.objective??"",instructions:task?.instructions??"",expected_deliverable:task?.expected_deliverable??"",
 resources:task?.resources??"",blockers:task?.blockers??"",final_deliverable:task?.final_deliverable??"",output_link:task?.output_link??""
});
export function toTaskPatch<T extends z.infer<typeof base>>(data:T) {
 return {...data,assigned_to:data.assigned_to||null,client_id:data.client_id||null,category_id:data.category_id||null,due_date:data.due_date||null};
}
export function TaskFieldsForm({register,nameError,task,readOnly=false,hideStatus=false}:{register:UseFormRegister<DetailInput>;nameError?:string;task?:Task;readOnly?:boolean;hideStatus?:boolean}) {
 const {clients,categories,members,profile,role}=useWorkspace();
 const available=(status:Status)=>!task?!["Completed","Needs Revision"].includes(status):status===task.status||canMove(task,status,profile.id,role);
 return <fieldset disabled={readOnly} className="task-fields">
  <label className="full">Task name<input placeholder="e.g. Draft December LinkedIn carousel" {...register("name")} maxLength={200}/>{nameError&&<small className="error">{nameError}</small>}</label>
  <label>Client<select {...register("client_id")}><option value="">No client</option>{clients.filter(item=>!item.archived||task?.client_id===item.id).map(item=><option key={item.id} value={item.id}>{item.name}{item.archived?" (archived)":""}</option>)}</select></label>
  <label>Assigned to<select {...register("assigned_to")} disabled={role!=="admin"}><option value="">Unassigned</option>{members.filter(member=>member.active||member.user_id===task?.assigned_to).map(member=><option key={member.id} value={member.user_id}>{member.profiles?.display_name??"Team member"}</option>)}</select></label>
  {!hideStatus&&<label>Status<select {...register("status")}>{statuses.filter(available).map(value=><option key={value}>{value}</option>)}</select></label>}
  <label>Priority<select {...register("priority")}>{priorities.map(value=><option key={value}>{value}</option>)}</select></label>
  <label>Due date<input type="date" {...register("due_date")}/></label>
  <label>Task category<select {...register("category_id")}><option value="">No category</option>{categories.filter(item=>!item.archived||task?.category_id===item.id).map(item=><option key={item.id} value={item.id}>{item.name}{item.archived?" (archived)":""}</option>)}</select></label>
  <label className="check-label full"><input type="checkbox" {...register("approval_required")} disabled={role!=="admin"}/> Approval required</label>
 </fieldset>;
}
type Template = {id:string;name:string;brief:Partial<Task>;checklist:string[]};

export function CreateTask({onClose,source}:{onClose:()=>void;source?:Task}) {
 const router=useRouter();
 const {db,workspace,role,clients,categories,refresh,toast}=useWorkspace();
 const pending=useRef(false);
 const [serverError,setServerError]=useState("");
 const [templates,setTemplates]=useState<Template[]>([]);
 const [templateId,setTemplateId]=useState("");
 const [templatesUnavailable,setTemplatesUnavailable]=useState(false);
 const defaults=(brief?:Partial<Task>,duplicate=false):DetailInput=>({
  ...formDefaults(),name:brief?.name?(duplicate?brief.name.slice(0,193)+" (copy)":brief.name):"",
  client_id:clients.find(item=>!item.archived&&item.id===brief?.client_id)?.id??"",
  category_id:categories.find(item=>!item.archived&&item.id===brief?.category_id)?.id??"",
  priority:brief?.priority??"Medium",approval_required:brief?.approval_required??true,
 });
 const {register,handleSubmit,reset,formState:{errors,isDirty,isSubmitting}}=useForm({resolver:zodResolver(detailSchema),defaultValues:defaults(source,!!source)});
 useEffect(()=>{
  if(source||role!=="admin")return;
  let alive=true;
  void db.from("task_templates").select("*").eq("workspace_id",workspace.id).order("name").then(({data,error})=>{
   if(alive){setTemplates(data as Template[]??[]);setTemplatesUnavailable(!!error);}
  });
  return()=>{alive=false;};
 },[db,role,source,workspace.id]);
 const close=()=>{if(!pending.current&&(!isDirty||window.confirm("Discard the new task?")))onClose();};
 function chooseTemplate(id:string){
  if(isDirty&&!window.confirm("Replace the current draft with this selection?"))return;
  setTemplateId(id);
  reset(defaults(templates.find(item=>item.id===id)?.brief));
 }
 async function submit(values:DetailInput){
  if(pending.current||role!=="admin")return;
  pending.current=true;
  setServerError("");
  try {
   const patch=toTaskPatch(values);
   const copySource=source?.id||templateId;
   let id:string;
   if(copySource){
    const result=await db.rpc("copy_task",{w:workspace.id,source_id:copySource,from_template:!source,
     task_name:patch.name,assignee:patch.assigned_to,deadline:patch.due_date,client:patch.client_id,category:patch.category_id,
     task_priority:patch.priority,task_status:patch.status,requires_approval:patch.approval_required});
    if(result.error){setServerError(result.error.message);return;}
    id=result.data;
   }else{
    const result=await db.from("tasks").insert({...patch,output_link:null,workspace_id:workspace.id}).select("id").single();
    if(result.error){setServerError(result.error.message);return;}
    id=result.data.id;
   }
   toast(source?"Task duplicated":"Task created");
   await refresh();onClose();router.push("/tasks/"+id);
  }catch{setServerError("Unable to create task. Check your connection and try again.");}
  finally{pending.current=false;}
 }
 const template=templates.find(item=>item.id===templateId);
 return <Sheet title={source?"Duplicate task":"New task"} description={source?"Copy the saved brief and checklist. Choose an assignee and deadline for the copy.":"Choose a template or start with a blank task."} modal onClose={close}>
  <form onSubmit={event=>void handleSubmit(submit)(event)} className="sheet-body stack">
   {!source&&<label>Task template<select value={templateId} disabled={isSubmitting||templatesUnavailable} onChange={event=>chooseTemplate(event.target.value)}>
    <option value="">Blank task</option>{templates.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
   </select></label>}
   {templatesUnavailable&&<p className="muted">Templates are currently unavailable. You can still create a blank task.</p>}
   {template&&<p className="muted">Uses the saved brief and {template.checklist.length} checklist items.</p>}
   <TaskFieldsForm register={register} nameError={errors.name?.message}/>
   {serverError&&<p className="error" role="alert">{serverError}</p>}
   <div className="row end"><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={isSubmitting}>{isSubmitting?"Creating…":"Create task"}</button></div>
  </form>
 </Sheet>;
}
