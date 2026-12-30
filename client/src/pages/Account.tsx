import { useState, type FormEvent } from "react";
import { ArrowRight, BadgeCheck, BookOpen, Clock3, LogIn, LogOut, PackageCheck, ShieldCheck, Truck } from "lucide-react";
import { Link } from "wouter";
import SiteShell from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { formatRupees } from "@/lib/book";
import { toast } from "sonner";

type Stage = "identity" | "code" | "register";
type Channel = "mobile" | "email";

export default function Account() {
  const [stage, setStage] = useState<Stage>("identity");
  const [channel, setChannel] = useState<Channel>("mobile");
  const [identityValue, setIdentityValue] = useState("");
  const [otp, setOtp] = useState("");
  const [displayName, setDisplayName] = useState("");
  const me = trpc.customer.me.useQuery();
  const history = trpc.customer.history.useQuery(undefined, { enabled: Boolean(me.data) });
  const utils = trpc.useUtils();
  const sendOtp = trpc.customer.sendOtp.useMutation({ onError: error => toast.error(error.message) });
  const verifyOtp = trpc.customer.verifyOtp.useMutation({ onError: error => toast.error(error.message) });
  const register = trpc.customer.register.useMutation({ onError: error => toast.error(error.message) });
  const logout = trpc.customer.logout.useMutation({ onSuccess: async () => { await utils.customer.me.invalidate(); await utils.customer.history.invalidate(); setStage("identity"); setIdentityValue(""); setOtp(""); setDisplayName(""); toast.success("You are signed out."); } });

  const identityInput = { channel, value: identityValue };
  const contactLabel = channel === "mobile" ? "Indian mobile number" : "Email address";
  const contactDisplay = channel === "mobile" ? `+91 ${identityValue}` : identityValue;

  const sendCode = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await sendOtp.mutateAsync(identityInput);
      setStage("code");
    } catch { /* Keep the address so it can be corrected or retried. */ }
  };
  const checkCode = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const result = await verifyOtp.mutateAsync({ ...identityInput, otp });
      if (result.needsRegistration) setStage("register");
      else {
        await utils.customer.me.invalidate();
        await utils.customer.me.refetch();
        await utils.customer.history.invalidate();
      }
    } catch { /* Keep the six-digit entry available for retry. */ }
  };
  const finishRegistration = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await register.mutateAsync({ ...identityInput, displayName });
      await utils.customer.me.invalidate();
      await utils.customer.me.refetch();
      await utils.customer.history.invalidate();
    } catch { /* Keep the profile name available for retry. */ }
  };

  return <SiteShell><div className="page-shell account-page">
    <span className="eyebrow section-kicker">YOUR BOOKLET ACCOUNT</span>
    <h1 className="account-title">Your books,<br /><span>your next chapter.</span></h1>
    <p className="account-lead">Verify by mobile or email to keep your Booklet orders and seller submissions together.</p>
    {me.isLoading ? <div className="loading-page">Checking your Booklet account…</div> : me.data ? <>
      <section className="account-profile panel-card"><div className="account-profile-mark"><BadgeCheck size={22} /></div><div><span className="eyebrow">SIGNED IN</span><h2>{me.data.displayName}</h2><p>{me.data.mobile ? `+91 ${me.data.mobile}` : me.data.email}</p></div><button className="button button-secondary button-small" disabled={logout.isPending} onClick={() => logout.mutate()}><LogOut size={15} /> Sign out</button></section>
      <div className="account-privacy"><ShieldCheck size={18} /><p>Your verified phone or email, profile name, submitted books and order activity are stored for exchange support and visible to the Booklet owner. Order and seller forms still collect a mobile contact number where needed.</p></div>
      <section className="account-history"><div className="account-section-title"><div><span className="eyebrow section-kicker">YOUR ACTIVITY</span><h2>My Booklet history</h2></div><Link href="/sell" className="text-link">Sell a book <ArrowRight size={15} /></Link></div>
        {history.isLoading ? <div className="loading-shelf">Loading your activity…</div> : <div className="account-history-grid">
          <article className="panel-card account-history-card"><div className="admin-section-heading"><div className="admin-section-icon admin-section-icon--coral"><Truck size={18} /></div><div><h3>Orders</h3><p>{history.data?.orders.length ?? 0} orders placed</p></div></div>{!history.data?.orders.length ? <p className="account-empty">Your Booklet orders will appear here.</p> : <div className="account-record-list">{history.data.orders.map(order => <div className="account-record" key={order.id}><div><strong>{order.bookTitle}</strong><small>{new Date(order.createdAt).toLocaleDateString()} · {order.paymentMethod === "cod" ? "Cash on delivery" : "Online payment"}</small></div><div><b>{formatRupees(order.total)}</b><span className={`status-chip status-chip--${order.status}`}>{order.status}</span></div></div>)}</div>}</article>
          <article className="panel-card account-history-card"><div className="admin-section-heading"><div className="admin-section-icon admin-section-icon--yellow"><BookOpen size={18} /></div><div><h3>Books you shared</h3><p>{history.data?.submissions.length ?? 0} submissions</p></div></div>{!history.data?.submissions.length ? <p className="account-empty">Books you send for review will appear here.</p> : <div className="account-record-list">{history.data.submissions.map(item => <div className="account-record" key={item.id}><div><strong>{item.title}</strong><small>Expected {formatRupees(item.expectedPrice)}{item.negotiatedPrice ? ` · agreed ${formatRupees(item.negotiatedPrice)}` : ""}</small></div><span className={`status-chip status-chip--${item.status}`}>{item.status}</span></div>)}</div>}</article>
        </div>}
        <div className="account-history-note"><PackageCheck size={17} />Fulfilled orders are marked as completed. A seller sale is counted once the owner fulfils an order for a book submitted through your account.</div>
      </section>
    </> : <section className="account-auth panel-card">
      <div className="account-auth-icon"><LogIn size={23} /></div>
      {stage === "identity" && <><span className="eyebrow">STEP 1 · YOUR CONTACT</span><h2>Sign in or create an account</h2><p>Choose where Booklet should send your one-time verification code. Browsing stays open to everyone.</p><div className="account-channel-switch" role="group" aria-label="Choose a verification method"><button type="button" className={channel === "mobile" ? "account-channel-option account-channel-option--active" : "account-channel-option"} aria-pressed={channel === "mobile"} onClick={() => { setChannel("mobile"); setIdentityValue(""); }}>Mobile</button><button type="button" className={channel === "email" ? "account-channel-option account-channel-option--active" : "account-channel-option"} aria-pressed={channel === "email"} onClick={() => { setChannel("email"); setIdentityValue(""); }}>Email</button></div><form onSubmit={sendCode}><label className="field-label">{contactLabel}<input required type={channel === "email" ? "email" : "tel"} inputMode={channel === "mobile" ? "tel" : "email"} autoComplete={channel === "mobile" ? "tel" : "email"} maxLength={channel === "mobile" ? 24 : 320} value={identityValue} onChange={event => setIdentityValue(event.target.value)} placeholder={channel === "mobile" ? "10-digit number" : "you@example.com"} /></label><button className="button button-primary form-submit" disabled={sendOtp.isPending}>{sendOtp.isPending ? "Sending code…" : <>Send verification code <ArrowRight size={17} /></>}</button></form></>}
      {stage === "code" && <><span className="eyebrow">STEP 2 · VERIFY</span><h2>Check your {channel === "mobile" ? "messages" : "inbox"}</h2><p>Enter the six-digit code sent to {contactDisplay}. Codes expire after five minutes.</p><form onSubmit={checkCode}><label className="field-label">One-time code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" /></label><button className="button button-primary form-submit" disabled={verifyOtp.isPending}>{verifyOtp.isPending ? "Checking code…" : <>Verify {channel === "mobile" ? "number" : "email"} <ArrowRight size={17} /></>}</button></form><button className="account-back-button" disabled={sendOtp.isPending} onClick={() => { void sendOtp.mutateAsync(identityInput).then(() => toast.success("A new code has been sent.")).catch(() => {}); }}>Resend code</button><button className="account-back-button" onClick={() => { setOtp(""); setStage("identity"); }}>Use a different phone or email</button></>}
      {stage === "register" && <><span className="eyebrow">STEP 3 · YOUR PROFILE</span><h2>What should we call you?</h2><p>Your {channel === "mobile" ? "number" : "email"} is verified. Add a name to finish creating your Booklet account.</p><form onSubmit={finishRegistration}><label className="field-label">Profile name<input required minLength={2} maxLength={120} value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Your name" /></label><button className="button button-primary form-submit" disabled={register.isPending}>{register.isPending ? "Creating account…" : <>Create my account <ArrowRight size={17} /></>}</button></form></>}
      <div className="account-privacy"><ShieldCheck size={18} /><p>By continuing, you understand Booklet stores your verified phone or email, profile name, submitted books and order activity for exchange support, and the owner can view that information. We use a separate customer session; owner access remains separate.</p></div>
    </section>}
    <div className="account-footnote"><Clock3 size={15} />Signed-in sessions last seven days. Your past orders and submissions stay private to your account.</div>
  </div></SiteShell>;
}
