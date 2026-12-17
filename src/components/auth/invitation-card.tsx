"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { PasswordInput } from "@/components/ui/password-input";
import { useToast } from "@/components/ui/toast-provider";
import { persistent } from "@/lib/utils/toast";
import type { InvitationMembershipTier } from "@/types/database";

type Invitation = { email: string; expires_at: string; status: string };
/** What the invitation offers (migration 056): standard invitations choose and pay; complimentary ones activate on accept. */
type Offer = { offer_kind: string; tier_name: string | null; validity_months: number | null; offer_source: string | null };
const acceptedMessage = (offer: Offer | null) => offer?.offer_kind === "complimentary"
  ? "Your complimentary membership is active. Taking you to your portal…"
  : "Invitation accepted. Taking you to your portal…";

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);

export function InvitationCard({ token }: { token: string | null }) {
  const router=useRouter(); const [invitation,setInvitation]=useState<Invitation|null>(null); const [tiers,setTiers]=useState<InvitationMembershipTier[]>([]); const [offer,setOffer]=useState<Offer|null>(null); const [signedIn,setSignedIn]=useState(false); const [loading,setLoading]=useState(true); const [message,setMessage]=useState(""); const [pending,setPending]=useState(false); const { notify }=useToast();

  useEffect(()=>{
    let active=true;
    async function load(){
      if(!token){setMessage("This invitation link is incomplete.");setLoading(false);return;}
      const supabase=createClient(); const [{data,error},{data:userData},{data:tierData},{data:offerData}]=await Promise.all([supabase.rpc("validate_membership_invitation",{p_token:token}),supabase.auth.getUser(),supabase.rpc("get_invitation_membership_tiers",{p_token:token}),supabase.rpc("get_invitation_offer",{p_token:token})]);
      if(!active)return; const info=data?.[0];
      if(error){setMessage(error.message);setLoading(false);return;}
      if(!info||info.status!=="active"){setMessage("This invitation is invalid, expired or already used.");setLoading(false);return;}
      const offerInfo=offerData?.[0]||null;
      setInvitation(info);setTiers(tierData||[]);setOffer(offerInfo);setSignedIn(Boolean(userData.user));setLoading(false);
      if(userData.user){
        setPending(true);setMessage("Connecting this invitation to your account…");
        const {error:acceptError}=await supabase.rpc("accept_membership_invitation",{p_token:token});
        if(!active)return;
        if(acceptError){setMessage("");notify(acceptError.message,"error");setPending(false);return;}
        setMessage("");notify(acceptedMessage(offerInfo),"success");router.replace("/portal");router.refresh();
      }
    }
    void load(); return()=>{active=false;};
  },[token,router,notify]);

  async function createAccount(event:FormEvent<HTMLFormElement>){
    event.preventDefault(); if(!invitation||!token)return; const values=new FormData(event.currentTarget); const password=String(values.get("password")??"");
    if(password!==String(values.get("confirm_password")??"")){notify("The passwords do not match.","error");return;}
    setPending(true);setMessage("Creating your secure account…"); const supabase=createClient(); const next=`/membership-invite?token=${encodeURIComponent(token)}`;
    const {data,error}=await supabase.auth.signUp({email:invitation.email,password,options:{data:{full_name:String(values.get("full_name")??"").trim()},emailRedirectTo:`${location.origin}/auth/callback?next=${encodeURIComponent(next)}`}});
    setMessage("");
    if(error){notify(error.message,"error");setPending(false);return;}
    if(data.session){setSignedIn(true);notify("Account created. Accept the invitation to continue.","success");setPending(false);return;}
    setPending(false);notify(`Account created. We have sent a confirmation email to ${invitation.email}. Open the link in that email to finish accepting your invitation.`,"success",persistent);
  }

  async function accept(){
    if(!token)return;setPending(true);setMessage("Connecting this invitation to your account…"); const {error}=await createClient().rpc("accept_membership_invitation",{p_token:token});
    if(error){setMessage("");notify(error.message,"error");setPending(false);return;}
    setMessage("");notify(acceptedMessage(offer),"success");router.replace("/portal");router.refresh();
  }

  const complimentary=offer?.offer_kind==="complimentary";
  if(loading)return <section className="contact-form invite-card"><p>Validating invitation…</p></section>;
  if(!invitation)return <section className="contact-form invite-card"><div className="form-heading"><span>Invitation unavailable</span><h3>We could not validate this link.</h3></div><p className="form-message">{message}</p><Link className="button button-secondary" href="/contact">Contact One Club</Link></section>;

  return <section className="contact-form invite-card"><div className="form-heading"><span>{complimentary?"Complimentary invitation":"Approved access"}</span><h3>One Club Membership</h3></div><div className="invite-fact"><small>Approved email</small><strong>{invitation.email}</strong></div><div className="invite-fact"><small>Invitation expiry</small><strong>{new Date(invitation.expires_at).toLocaleString()}</strong></div>{complimentary?<div className="invite-tiers"><small>Your membership{offer?.offer_source?` · for ${offer.offer_source} members`:""}</small><div className="membership-meta"><span><small>{offer?.tier_name||"Membership"}</small>Complimentary</span><span><small>Validity</small>{offer?.validity_months?`${offer.validity_months} months`:"Lifetime"}</span></div><p className="invite-offer-note">No payment needed. Your membership starts as soon as you accept.</p></div>:tiers.length>0&&<div className="invite-tiers"><small>Membership options · choose after accepting</small>{tiers.map((tier)=><div className="membership-meta" key={tier.id}><span><small>{tier.name}</small>{money(tier.price_paise)}</span><span><small>Validity</small>{tier.validity_months?`${tier.validity_months} months`:"Lifetime"}{tier.places_remaining!==null&&<small>{tier.places_remaining} places remaining</small>}</span></div>)}</div>}{signedIn?<button className="button button-primary" type="button" onClick={accept} disabled={pending}>{pending?"Accepting…":complimentary?"Accept membership":"Accept invitation"}</button>:<><div className="form-heading invite-account-heading"><span>Private account</span><h3>Create your account.</h3></div><form className="invite-signup" onSubmit={createAccount}><label>Full name<input name="full_name" autoComplete="name" required maxLength={100}/></label><label>Approved email<input type="email" value={invitation.email} readOnly/></label><label>Create password<PasswordInput name="password" autoComplete="new-password" required minLength={8}/></label><label>Confirm password<PasswordInput name="confirm_password" autoComplete="new-password" required minLength={8}/></label><button className="button button-primary" type="submit" disabled={pending}>{pending?"Creating…":"Create account"}</button><Link className="button button-secondary" href={`/login?next=${encodeURIComponent(`/membership-invite?token=${token}`)}`}>I already have an account</Link></form></>}<p className="form-message" aria-live="polite">{message}</p></section>;
}

