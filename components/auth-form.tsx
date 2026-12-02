"use client";
import {useEffect, useState} from "react";
import {useForm} from "react-hook-form";
import {z} from "zod";
import {zodResolver} from "@hookform/resolvers/zod";
import Link from "next/link";
import {ArrowRight, LayoutList, LoaderCircle} from "lucide-react";
import {browserClient} from "@/lib/supabase";

export function AuthForm({screen,configured,message}:{screen:"login"|"forgot-password"|"reset-password";configured:boolean;message?:string}) {
 const login=screen==="login", forgot=screen==="forgot-password";
 const [feedback,setFeedback]=useState(message==="invalid-link"?"This link is invalid or expired. Request a fresh link.":message==="invite-required"?"Sign in with an email that has been invited to the workspace.":"");
 const {register,handleSubmit,formState:{errors,isSubmitting}}=useForm({
  resolver:zodResolver(z.object({
   email:screen==="reset-password"?z.string().optional():z.email("Enter a valid email address"),
   password:forgot?z.string().optional():z.string().min(login?1:12,login?"Enter your password":"Use at least 12 characters")
  }))
 });
 const [openingWorkspace,setOpeningWorkspace]=useState(false);
 const signingIn=login&&(isSubmitting||openingWorkspace);
 useEffect(()=>{
  const onPageShow=(event:PageTransitionEvent)=>{if(event.persisted)setOpeningWorkspace(false);};
  window.addEventListener("pageshow",onPageShow);
  return()=>window.removeEventListener("pageshow",onPageShow);
 },[]);
 async function submit(values:{email?:string;password?:string}) {
  setFeedback("");
  try {
   const supabase=browserClient();
   if (forgot) {
    const {error}=await supabase.auth.resetPasswordForEmail(values.email!,{redirectTo:location.origin+"/auth/callback"});
    if(error) throw error;
    setFeedback("If the email belongs to a team account, you’ll receive a reset link.");
    return;
   }
   const result=login?await supabase.auth.signInWithPassword({email:values.email!,password:values.password!}):await supabase.auth.updateUser({password:values.password!});
   if(result.error) throw result.error;
   if(login)setOpeningWorkspace(true);
   // eslint-disable-next-line @next/next/no-location-assign-relative-destination
   location.assign("/tasks/my-tasks");
  } catch(error){
   setOpeningWorkspace(false);
   setFeedback(error instanceof Error?error.message:"Unable to continue. Please try again.");
  }
 }
 return <main className="auth-shell"><section className="auth-card">
  <div className="brand"><span className="brand-icon"><LayoutList size={19}/></span><span>SortedbyV</span></div>
  <h1>{login?"Sign in":forgot?"Reset your password":"Set your password"}</h1>
  <p className="muted">{login?"Use your invited email to access the team workspace.":forgot?"Enter your work email to receive a reset link.":"Choose a password for your team account."}</p>
  {configured?<form onSubmit={handleSubmit(submit)} className="stack">
   {screen!=="reset-password"&&<label>Email<input type="email" autoComplete="email" {...register("email")}/><small className="error">{errors.email?.message}</small></label>}
   {!forgot&&<label>Password<input type="password" autoComplete={login?"current-password":"new-password"} {...register("password")}/><small className="error">{errors.password?.message}</small></label>}
   <button className="primary" disabled={isSubmitting||openingWorkspace}>{signingIn?"Signing in…":isSubmitting?"Please wait…":login?"Sign in":forgot?"Send reset link":"Save password"} {signingIn?<LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin"/>:<ArrowRight size={16}/>}</button>
  </form>:<p className="callout">Connect a Supabase project to enable sign-in. See the setup instructions in the README.</p>}
  {login&&<p role="status" className={signingIn?"muted":"sr-only"}>{signingIn?"Signing in and opening your workspace…":""}</p>}
  {feedback&&<p className="callout" role="status">{feedback}</p>}
  <Link className="text-link" href={login?"/forgot-password":"/login"}>{login?"Forgot password?":"Back to sign in"}</Link>
 </section></main>;
}
