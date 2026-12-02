"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Avatar,errorText,safeUrl,useWorkspace} from "./workspace";
import type {Invitation,Lookup,Member,Role} from "@/lib/model";
export const sections=[["general","General"],["team","Team members"],["clients","Clients"],["categories","Task categories"],["profile","Personal profile"]] as const;
export type SettingsSection=typeof sections[number][0];
function General(){
 const {workspace,role,db,mutate}=useWorkspace();
 const [busy,setBusy]=useState(false);
 return <form className="surface stack settings-form" onSubmit={async event=>{
  event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);
  await mutate(db.from("workspaces").update({name:data.get("name"),timezone:data.get("timezone"),logo_url:data.get("logo")||null,accent:data.get("accent")}).eq("id",workspace.id).select("id").single(),"Workspace settings saved");setBusy(false);
 }}>
  <h2>Workspace details</h2>
  <fieldset disabled={role!=="admin"||busy} className="stack">
   <label>Workspace name<input name="name" defaultValue={workspace.name} required maxLength={80}/></label>
   <label>Workspace timezone<input name="timezone" defaultValue={workspace.timezone} required placeholder="Asia/Manila"/><small className="muted">Use an IANA timezone, such as Asia/Manila or America/Denver.</small></label>
   <label>Workspace logo URL<input name="logo" type="url" defaultValue={safeUrl(workspace.logo_url)??""} placeholder="https://…"/></label>
   <label>Accent color<input name="accent" type="color" defaultValue={workspace.accent}/></label>
   {role==="admin"&&<button className="primary">Save settings</button>}
  </fieldset>
 </form>;
}
function Profile(){
 const {profile,email,db,mutate,toast}=useWorkspace();
 const [busy,setBusy]=useState(false),[changing,setChanging]=useState(false);
 return <div className="stack">
  <form className="surface stack settings-form" onSubmit={async event=>{
   event.preventDefault();const data=new FormData(event.currentTarget);setBusy(true);
   const newEmail=String(data.get("email")).trim();
   try{
    if(newEmail!==email){
     const {error}=await db.auth.updateUser({email:newEmail});
     if(error)throw error;
     toast("Check your inboxes to confirm the email change.");
    }
    await mutate(db.from("profiles").update({display_name:String(data.get("name")).trim(),avatar_url:data.get("avatar")||null,compact:data.has("compact")}).eq("id",profile.id).select("id").single(),"Profile saved");
   }catch(error){toast(errorText(error),true);}
   finally{setBusy(false);}
  }}>
   <div className="row"><Avatar profile={profile} size={38}/><h2>Your profile</h2></div>
   <label>Display name<input name="name" defaultValue={profile.display_name} required maxLength={80}/></label>
   <label>Profile photo URL<input name="avatar" type="url" defaultValue={safeUrl(profile.avatar_url)??""} placeholder="https://…"/></label>
   <label>Email<input name="email" type="email" defaultValue={email} required/></label>
   <label className="check-label"><input name="compact" type="checkbox" defaultChecked={profile.compact}/> Compact task rows</label>
   <button className="primary" disabled={busy}>{busy?"Saving…":"Save profile"}</button>
  </form>
  <form className="surface stack settings-form" onSubmit={async event=>{
   event.preventDefault();const form=event.currentTarget;const data=new FormData(form);setChanging(true);
   try{
    const {error}=await db.auth.updateUser({password:String(data.get("password"))});
    if(error)throw error;
    form.reset();toast("Password updated.");
   }catch(error){toast(errorText(error),true);}
   finally{setChanging(false);}
  }}><h2>Change password</h2><label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} required/></label><button disabled={changing}>{changing?"Updating…":"Update password"}</button></form>
 </div>;
}
function MemberRow({member}:{member:Member}){
 const {workspace,db,mutate,role,profile}=useWorkspace();
 const [busy,setBusy]=useState(false);
 const editable=role==="admin"&&member.user_id!==profile.id;
 async function change(value:Role,enabled:boolean){
  setBusy(true);await mutate(db.rpc("update_member",{w:workspace.id,u:member.user_id,new_role:value,enabled}),"Team membership updated");setBusy(false);
 }
 return <div className="settings-row"><Avatar profile={member.profiles}/><strong>{member.profiles?.display_name??"Teammate"}</strong>
  <select aria-label={"Role for "+member.profiles?.display_name} value={member.role} disabled={!editable||busy} onChange={event=>void change(event.target.value as Role,member.active)}><option value="member">Member</option><option value="admin">Admin</option></select>
  {editable?<button disabled={busy} onClick={()=>{if(!member.active||confirm("Deactivate this teammate’s workspace access?"))void change(member.role,!member.active);}}>{member.active?"Deactivate":"Reactivate"}</button>:<span className="muted">{member.active?"Active":"Inactive"}</span>}
 </div>;
}
function Team(){
 const {workspace,members,role,db,toast,refresh}=useWorkspace();
 const [busy,setBusy]=useState(false),[invites,setInvites]=useState<Invitation[]>([]);
 useEffect(()=>{
  let live=true;
  if(role==="admin")void db.from("workspace_invitations").select("*").eq("workspace_id",workspace.id).then(result=>{if(live&&result.data)setInvites(result.data as Invitation[]);});
  return()=>{live=false;};
 },[db,role,workspace.id,busy]);
 return <div className="stack">
  <section className="surface stack"><h2>Team members</h2>{members.map(item=><MemberRow member={item} key={item.id}/>)}</section>
  {role==="admin"&&<form className="surface stack settings-form" onSubmit={async event=>{
   event.preventDefault();const form=event.currentTarget;const data=new FormData(form);setBusy(true);
   try{
    const existingAccount=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="existing";
    const result=await fetch("/api/invite",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({workspace:workspace.id,email:data.get("email"),role:data.get("role"),existingAccount})});
    const response=await result.json();toast(response.message,!result.ok);if(result.ok){form.reset();if(existingAccount)await refresh();}
   }catch(error){toast(errorText(error),true);}
   finally{setBusy(false);}
  }}>
   <h2>Add a teammate</h2><p className="muted">Send an invitation to a new teammate or grant access to a confirmed Supabase account.</p><label>Email<input type="email" name="email" required/></label><label>Role<select name="role"><option value="member">Member</option><option value="admin">Admin</option></select></label>
   <div className="row wrap"><button className="primary" disabled={busy}>{busy?"Working…":"Send invitation"}</button><button value="existing" disabled={busy}>Grant existing account access</button></div>
   {invites.length>0&&<div><h3>Pending invitations</h3>{invites.map(item=><p key={item.id}>{item.email} <span className="muted">· {item.role}</span></p>)}</div>}
  </form>}
 </div>;
}
function LookupForm({item,clients}:{item?:Lookup;clients:boolean}){
 const {db,role,workspace,mutate}=useWorkspace();
 const [busy,setBusy]=useState(false);
 const table=clients?"clients":"task_categories";
 return <form className="settings-row lookup-row" onSubmit={async event=>{
  event.preventDefault();const form=event.currentTarget;const data=new FormData(form);
  const values={name:String(data.get("name")).trim(),...(clients?{color:String(data.get("color"))}:{})};
  setBusy(true);
  const ok=await mutate(item?db.from(table).update(values).eq("id",item.id).select("id").single():db.from(table).insert({...values,workspace_id:workspace.id}),item?"Changes saved":clients?"Client added":"Category added");
  if(ok&&!item)form.reset();setBusy(false);
 }}>
  {clients&&<input name="color" aria-label="Label color" type="color" disabled={role!=="admin"||busy} defaultValue={item?.color??"#3A2C4F"}/>}
  <input name="name" aria-label={clients?"Client name":"Category name"} defaultValue={item?.name??""} placeholder={clients?"New client name":"New category name"} readOnly={role!=="admin"} disabled={busy} required maxLength={100}/>
  {role==="admin"&&<><button disabled={busy}>{item?"Save":"Add"}</button>{item&&<button type="button" disabled={busy} onClick={async()=>{
   if(!item.archived&&!confirm("Archive this option? Existing tasks will keep their original label."))return;
   setBusy(true);
   await mutate(db.from(table).update({archived:!item.archived}).eq("id",item.id).select("id").single(),item.archived?"Restored":"Archived");
   setBusy(false);
  }}>{item.archived?"Restore":"Archive"}</button>}</>}
  {item?.archived&&<span className="muted">Archived</span>}
 </form>;
}
function LookupSettings({clients}:{clients:boolean}){
 const {role,clients:accounts,categories}=useWorkspace();
 const items=clients?accounts:categories;
 return <section className="surface stack"><h2>{clients?"Clients":"Task categories"}</h2>
  {role==="admin"&&<LookupForm clients={clients}/>}
  {items.map(item=><LookupForm key={item.id} clients={clients} item={item}/>)}
 </section>;
}
export function SettingsPage({section}:{section:SettingsSection}){
 const {role}=useWorkspace();
 return <><section className="page-intro"><h1>Settings</h1><p>Manage your workspace and personal preferences.</p></section>
  <nav className="settings-tabs" aria-label="Settings sections">{sections.map(([key,label])=><Link key={key} aria-current={section===key?"page":undefined} href={key==="general"?"/settings":"/settings/"+key}>{label}</Link>)}</nav>
  {section==="general"?<General/>:section==="profile"?<Profile/>:section==="team"?<Team/>:<LookupSettings key={section+role} clients={section==="clients"}/>}
 </>;
}
