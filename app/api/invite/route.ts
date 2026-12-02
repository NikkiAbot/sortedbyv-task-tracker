import {createClient} from "@supabase/supabase-js";
import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {serverClient} from "@/lib/server";
import {supabaseKey,supabaseUrl} from "@/lib/supabase";
const schema=z.object({workspace:z.uuid(),email:z.email().transform(value=>value.toLowerCase()),role:z.enum(["admin","member"])});
export async function POST(request:NextRequest) {
 const respond=(message:string,status:number)=>NextResponse.json({message},{status});
 const secret=process.env.SUPABASE_SECRET_KEY;
 if (!secret || !supabaseKey || !supabaseUrl) return respond("Set SUPABASE_SECRET_KEY before sending invitations.",503);
 if (request.headers.get("origin")!==request.nextUrl.origin) return respond("Invalid request origin.",403);
 const data=schema.safeParse(await request.json().catch(()=>null));
 if(!data.success) return respond("Enter a valid email and role.",400);
 const {workspace,email,role}=data.data;
 const client=await serverClient();
 if (!(await client.auth.getUser()).data.user) return respond("Sign in first.",401);
 const access=await client.rpc("workspace_role",{w:workspace});
 if (access.data!=="admin") return respond("Admin access required.",403);
 const admin=createClient(supabaseUrl,secret,{auth:{persistSession:false,autoRefreshToken:false}});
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
