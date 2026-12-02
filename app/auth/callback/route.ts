import {NextRequest,NextResponse} from "next/server";
import {serverClient} from "@/lib/server";
import {supabaseKey,supabaseUrl} from "@/lib/supabase";
export async function GET(request:NextRequest) {
 const {searchParams,origin}=request.nextUrl;
 const fallback=()=>NextResponse.redirect(new URL("/login?message=invalid-link",origin));
 if (!supabaseUrl || !supabaseKey) return fallback();
 const supabase=await serverClient();
 const token=searchParams.get("token_hash"), type=searchParams.get("type"), code=searchParams.get("code");
 if (token && (type==="invite" || type==="recovery")) {
  const {error}=await supabase.auth.verifyOtp({token_hash:token,type});
  if (error) return fallback();
  if (type==="invite") {
   const {error:acceptError}=await supabase.rpc("accept_workspace_invites");
   if (acceptError) return fallback();
  }
  return NextResponse.redirect(new URL("/reset-password",origin));
 }
 if (code) {
  const {error}=await supabase.auth.exchangeCodeForSession(code);
  if (!error) return NextResponse.redirect(new URL(searchParams.get("next")==="reset" ? "/reset-password" : "/tasks/my-tasks",origin));
 }
 return fallback();
}
