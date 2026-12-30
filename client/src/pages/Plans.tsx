import { useState } from "react";
import { ArrowLeft, ArrowRight, BadgeCheck, BookOpen, Check, Clock3, Sparkles, Tag, TicketPercent, Video } from "lucide-react";
import SiteShell from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

type MemberType = "buyer" | "seller";

function InterestForm({ memberType, label }: { memberType: MemberType; label: string }) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const request = trpc.business.requestMembership.useMutation({ onSuccess: () => { toast.success("You’re on the list. We’ll be in touch when memberships open."); setName(""); setMobile(""); }, onError: error => toast.error(error.message) });
  return <form className="interest-form" onSubmit={event => { event.preventDefault(); request.mutate({ memberType, name, mobile }); }}>
    <label className="field-label">Your name<input required minLength={2} value={name} onChange={event => setName(event.target.value)} placeholder="Name" /></label>
    <label className="field-label">Mobile number<input required inputMode="tel" value={mobile} onChange={event => setMobile(event.target.value)} placeholder="Number to reach you" /></label>
    <button className="button button-primary form-submit" disabled={request.isPending}>{request.isPending ? "Saving…" : <>{label} <ArrowRight size={17} /></>}</button>
  </form>;
}

export default function Plans() {
  return <SiteShell><div className="page-shell plans-page"><a className="back-link" href="/"><ArrowLeft size={16} /> Back to the shelf</a>
    <header className="plans-intro"><span className="eyebrow section-kicker">FOR THE LOVE OF BOOKS</span><h1>Good things for<br /><span>book people.</span></h1><p>Memberships are being prepared. Join the interest list and we’ll share pricing and activation details when they’re ready.</p><div className="membership-pricing-note"><Clock3 size={17} /> Prices and discounts will be confirmed before launch.</div></header>
    <div className="plan-grid">
      <article className="plan-card plan-card--buyer"><div className="plan-card-top"><span className="plan-icon plan-icon--blue"><BookOpen size={23} /></span><span className="plan-audience">FOR READERS</span></div><span className="eyebrow">BOOKLET READER</span><h2>More stories.<br /><span>Less spend.</span></h2><p className="plan-lead">A little head start and a few more ways to save on your next read.</p><div className="benefit-list"><span><Video size={17} /><b>Book videos</b> — see more before you choose</span><span><TicketPercent size={17} /><b>Order discounts</b> on eligible books</span><span><Tag size={17} /><b>Lower extra costs</b> on eligible orders</span><span><Sparkles size={17} /><b>Early access</b> to new books</span></div><div className="plan-price"><strong>Pricing to be announced</strong><small>No charge to join the interest list</small></div><InterestForm memberType="buyer" label="Join buyer list" /></article>
      <article className="plan-card plan-card--seller"><div className="plan-card-top"><span className="plan-icon plan-icon--coral"><BadgeCheck size={23} /></span><span className="plan-audience">FOR SELLERS</span></div><span className="eyebrow">BOOKLET SELLER</span><h2>Stand out.<br /><span>Sell sooner.</span></h2><p className="plan-lead">Build trust with a seller badge and put your approved listings where readers can find them.</p><div className="benefit-list"><span><BadgeCheck size={17} /><b>Certified tick</b> from Booklet for approved sellers</span><span><Check size={17} /><b>Authority signal</b> that helps readers buy with confidence</span><span><Sparkles size={17} /><b>Priority listing</b> ahead of standard sellers</span><span><ArrowRight size={17} /><b>More visibility</b> to help a book find its next reader</span></div><div className="plan-price"><strong>Pricing to be announced</strong><small>Certification follows Booklet review</small></div><InterestForm memberType="seller" label="Join seller list" /></article>
    </div>
    <div className="plans-footnote"><Check size={17} /><span>Benefits, eligibility, discount amounts and prices will be shared clearly before any paid plan begins. A request here is interest only, not a subscription charge.</span></div>
  </div></SiteShell>;
}
