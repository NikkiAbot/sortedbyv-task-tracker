import {notFound,redirect} from "next/navigation";
import {serverClient} from "@/lib/server";
import {supabaseKey,supabaseUrl} from "@/lib/supabase";
import {AuthForm} from "@/components/auth-form";
export default async function AuthPage({params,searchParams}:{params:Promise<{screen:string}>;searchParams:Promise<{message?:string}>}) {
 const {screen}=await params;
 if (screen!=="login" && screen!=="forgot-password" && screen!=="reset-password") notFound();
 const configured=!!(supabaseKey && supabaseUrl);
 if (configured && screen==="reset-password") {
  const client=await serverClient();
  if (!(await client.auth.getUser()).data.user) redirect("/forgot-password");
 }
 return <AuthForm screen={screen} configured={configured} message={(await searchParams).message}/>;
}
