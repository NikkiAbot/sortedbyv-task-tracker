import {createServerClient} from "@supabase/ssr";
import {cookies} from "next/headers";
import {supabaseKey,supabaseUrl} from "./supabase";
export async function serverClient() {
 const jar=await cookies();
 return createServerClient(supabaseUrl!,supabaseKey!,{
  cookies:{getAll:()=>jar.getAll(),setAll(values){
   try {values.forEach(({name,value,options})=>jar.set(name,value,options));} catch { /* Proxy handles refresh during server rendering. */ }
  }}
 });
}
