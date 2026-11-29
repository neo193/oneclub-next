"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast-provider";
import { persistent } from "@/lib/utils/toast";

export function RecoveryForm() {
  const [pending, setPending] = useState(false);
  const { notify } = useToast();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form=event.currentTarget; const email=String(new FormData(form).get("email")??"").trim().toLowerCase();
    setPending(true);
    const redirectTo=`${location.origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`;
    const { error }=await createClient().auth.resetPasswordForEmail(email,{redirectTo});
    setPending(false);
    if(error){notify(error.message,"error");return;}
    notify("If an account is registered with that email address, password recovery instructions will arrive shortly. Check your inbox and spam folder.","success",persistent); form.reset();
  }
  return <form className="contact-form auth-form" onSubmit={submit}><div className="form-heading"><span>Secure recovery</span><h3>Request a reset link.</h3></div><label>Email Address<input type="email" name="email" autoComplete="email" required /></label><button className="button button-primary" type="submit" disabled={pending}>{pending?"Requesting…":"Send recovery email"}</button></form>;
}
