import {createServerClient} from "@supabase/ssr";
import {NextRequest, NextResponse} from "next/server";
import {supabaseKey,supabaseUrl} from "./lib/supabase";
export async function proxy(request:NextRequest) {
 let response=NextResponse.next({request});
 if (!supabaseUrl || !supabaseKey) return response;
 const supabase=createServerClient(supabaseUrl,supabaseKey,{cookies:{
  getAll:()=>request.cookies.getAll(),
  setAll(values) {
   values.forEach(({name,value})=>request.cookies.set(name,value));
   response=NextResponse.next({request});
   values.forEach(({name,value,options})=>response.cookies.set(name,value,options));
  }
 }});
 await supabase.auth.getClaims();
 return response;
}
export const config={matcher:["/((?!_next/|favicon.ico|.*\\.(?:svg|png|jpg|webp)$).*)"]};
