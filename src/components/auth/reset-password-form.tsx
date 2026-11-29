"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { PasswordInput } from "@/components/ui/password-input";
import { useToast } from "@/components/ui/toast-provider";

export function ResetPasswordForm() {
  const router=useRouter(); const [pending,setPending]=useState(false); const { notify }=useToast();
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault(); const values=new FormData(event.currentTarget); const password=String(values.get("password")??""); const confirmation=String(values.get("confirm_password")??"");
    if(password!==confirmation){notify("The passwords do not match.","error");return;}
    setPending(true); const supabase=createClient();
    const {data:claims}=await supabase.auth.getClaims(); if(!claims?.claims){notify("This recovery link is invalid or has expired. Request a new one.","error");setPending(false);return;}
    const {error}=await supabase.auth.updateUser({password}); if(error){notify(error.message,"error");setPending(false);return;}
    // The login page shows a banner that stays until dismissed.
    await supabase.auth.signOut(); router.replace("/login?password=updated"); router.refresh();
  }
  return <form className="contact-form auth-form" onSubmit={submit}><div className="form-heading"><span>New credentials</span><h3>Update your password.</h3></div><label>New password<PasswordInput name="password" autoComplete="new-password" required minLength={8}/></label><label>Confirm new password<PasswordInput name="confirm_password" autoComplete="new-password" required minLength={8}/></label><button className="button button-primary" type="submit" disabled={pending}>{pending?"Updating…":"Update password"}</button></form>;
}
