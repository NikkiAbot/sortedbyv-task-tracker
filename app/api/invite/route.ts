import {createClient} from "@supabase/supabase-js";
import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {serverClient} from "@/lib/server";
import {supabaseKey,supabaseUrl} from "@/lib/supabase";
const schema=z.object({workspace:z.uuid(),email:z.email().transform(value=>value.toLowerCase()),role:z.enum(["admin","member"]),existingAccount:z.boolean().default(false)});
export async function POST(request:NextRequest) {
 const respond=(message:string,status:number)=>NextResponse.json({message},{status});
 const secret=process.env.SUPABASE_SECRET_KEY;
 if (!secret || !supabaseKey || !supabaseUrl) return respond("Set SUPABASE_SECRET_KEY before managing team access.",503);
 if (request.headers.get("origin")!==request.nextUrl.origin) return respond("Invalid request origin.",403);
 const data=schema.safeParse(await request.json().catch(()=>null));
 if(!data.success) return respond("Enter a valid email and role.",400);
 const {workspace,email,role,existingAccount}=data.data;
 const client=await serverClient();
 if (!(await client.auth.getUser()).data.user) return respond("Sign in first.",401);
 const access=await client.rpc("workspace_role",{w:workspace});
 if (access.data!=="admin") return respond("Admin access required.",403);
 const admin=createClient(supabaseUrl,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 if(existingAccount){
  for(let page:number|null=1;page!==null;){
   const {data:accounts,error}=await admin.auth.admin.listUsers({page,perPage:100});
   if(error)return respond("Unable to look up the Supabase account.",502);
   const account=accounts.users.find(user=>user.email?.toLowerCase()===email);
   if(!account){page=accounts.users.length<100?null:page+1;continue;}
   if(!account.email_confirmed_at)return respond("Confirm this user's email in Supabase Authentication before granting access.",409);
   const {data:memberships,error:membershipError}=await admin.from("workspace_members")
    .upsert({workspace_id:workspace,user_id:account.id,role},{onConflict:"workspace_id,user_id",ignoreDuplicates:true}).select("id");
   if(membershipError)return respond("Unable to grant workspace access. Check that this user has a tracker profile.",500);
   if(!memberships.length)return respond("This account is already listed under Team members. Use Reactivate if it is inactive.",409);
   return respond("Workspace access granted. The teammate can sign in with their existing password.",200);
  }
  return respond("No existing Supabase user matches this email.",404);
 }
 const existing=await admin.from("workspace_invitations").upsert({workspace_id:workspace,email,role},{onConflict:"workspace_id,email",ignoreDuplicates:true}).select("id");
 if(existing.error) return respond("Unable to record invitation.",500);
 const invitation=await admin.auth.admin.inviteUserByEmail(email,{redirectTo:request.nextUrl.origin+"/auth/callback"});
 if(invitation.error){
  const created=existing.data?.[0];
  if(created) await admin.from("workspace_invitations").delete().eq("id",created.id);
  return respond(invitation.error.message,400);
 }
 return respond("Invitation sent.",200);
}
