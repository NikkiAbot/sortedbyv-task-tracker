import {redirect} from "next/navigation";
import {serverClient} from "@/lib/server";
import {supabaseKey,supabaseUrl} from "@/lib/supabase";
import {WorkspaceShell} from "@/components/workspace";
import type {Profile,Role,Workspace} from "@/lib/model";
export const dynamic="force-dynamic";
export default async function ProtectedLayout({children}:{children:React.ReactNode}) {
 if(!supabaseKey||!supabaseUrl)redirect("/login");
 const client=await serverClient();
 const {data:{user}}=await client.auth.getUser();
 if(!user)redirect("/login");
 await client.rpc("accept_workspace_invites");
 const [member,profile]=await Promise.all([
  client.from("workspace_members").select("role,workspaces(*)").eq("user_id",user.id).eq("active",true).order("id").limit(1).maybeSingle(),
  client.from("profiles").select("*").eq("id",user.id).maybeSingle()
 ]);
 const workspace=member.data?.workspaces as unknown as Workspace|null;
 if(!workspace||!profile.data)redirect("/login?message=invite-required");
 return <WorkspaceShell initial={workspace} role={member.data!.role as Role} user={profile.data as Profile} email={user.email??""}>{children}</WorkspaceShell>;
}
