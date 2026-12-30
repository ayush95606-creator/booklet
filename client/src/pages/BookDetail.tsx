import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, BadgeCheck, BookOpen, Check, Clock3, MessageCircle, ShieldCheck, Truck } from "lucide-react";
import { useParams } from "wouter";
import SiteShell from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { DELIVERY_MINIMUM_RUPEES, DELIVERY_RUPEES_PER_KILOMETRE, PLATFORM_FEE_RUPEES, formatRupees, whatsappLink } from "@/lib/book";
import { toast } from "sonner";
import NotFound from "@/pages/NotFound";

type OrderFields = { buyerName: string; mobile: string; address: string; city: string; pincode: string; paymentMethod: "online" | "cod" };
const emptyOrder: OrderFields = { buyerName: "", mobile: "", address: "", city: "", pincode: "", paymentMethod: "cod" };

type PlacedOrder = { total: number; deliveryFee: number; distanceKm: number; paymentMethod: "online" | "cod"; holdMinutes: number };

export default function BookDetail() {
  const params = useParams<{ id: string }>();
  const bookId = Number(params.id);
  const [values, setValues] = useState(emptyOrder);
  const [orderPlaced, setOrderPlaced] = useState<PlacedOrder | null>(null);
  const customer = trpc.customer.me.useQuery();
  const bookQuery = trpc.catalog.byId.useQuery({ id: bookId }, { enabled: Number.isInteger(bookId) && bookId > 0, retry: false });
  const business = trpc.business.publicSettings.useQuery();
  const createOrder = trpc.business.placeOrder.useMutation({ onError: error => toast.error(error.message) });
  const book = bookQuery.data;
  const validPincode = /^\d{6}$/.test(values.pincode);
  const deliveryQuote = trpc.business.deliveryQuote.useQuery(
    { bookId: bookId > 0 ? bookId : 1, pincode: validPincode ? values.pincode : "000000" },
    { enabled: Number.isInteger(bookId) && bookId > 0 && validPincode && book?.availability === "available", retry: false, staleTime: 5 * 60 * 1000 },
  );
  const set = (key: keyof OrderFields, value: string) => setValues(current => ({ ...current, [key]: value }));

  useEffect(() => {
    if (customer.data) setValues(current => ({ ...current, buyerName: customer.data!.displayName, mobile: customer.data!.mobile ?? current.mobile }));
  }, [customer.data]);

  if (bookQuery.isLoading) return <SiteShell><div className="loading-page">Opening the book…</div></SiteShell>;
  if (bookQuery.error || !book) return <NotFound />;
  const contact = business.data?.whatsapp ?? "";
  const message = `Hi Booklet, I am interested in ${book.title} (${formatRupees(book.price)}).`;
  const whatsapp = whatsappLink(contact, message);
  const quote = deliveryQuote.data;
  const total = quote ? book.price + PLATFORM_FEE_RUPEES + quote.deliveryFee : null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!quote) {
      toast.error(deliveryQuote.error?.message ?? "Enter a valid delivery PIN and wait for the delivery estimate.");
      return;
    }
    try {
      const order = await createOrder.mutateAsync({ ...values, bookId: book.id });
      setOrderPlaced({ total: order.total, deliveryFee: order.deliveryFee, distanceKm: order.distanceKm, paymentMethod: order.paymentMethod, holdMinutes: order.holdMinutes });
    } catch {
      // The mutation's onError shows the server's retryable message; keep all entered fields intact.
    }
  };

  return <SiteShell><div className="page-shell detail-page"><a className="back-link" href="/#books"><ArrowLeft size={16} /> Back to books</a>
    <div className="detail-grid"><section className="detail-visual"><div className="detail-photo">{book.photoUrls?.[0] ? <img src={book.photoUrls[0]} alt={book.title} /> : <div className="cover-placeholder cover-placeholder--large"><BookOpen size={48} /><span>{book.category}</span></div>}{book.sellerCertified && <span className="detail-certified"><BadgeCheck size={15} /> Certified seller</span>}</div><div className="detail-thumbnails">{book.photoUrls?.slice(1).map((photo, index) => <img key={`${photo}-${index}`} src={photo} alt={`${book.title} photo ${index + 2}`} />)}</div></section>
      <section className="detail-copy"><span className="eyebrow section-kicker">{book.category} · {book.classLevel}</span><h1>{book.title}</h1><p className="detail-author">{book.author ? `By ${book.author} · ` : ""}{book.condition} condition</p><div className="detail-price-box"><span>Seller-agreed book price</span><strong>{formatRupees(book.price)}</strong><small><Check size={14} /> No uplift added by Booklet</small></div><div className="seller-detail"><span className="seller-avatar">{book.sellerName.charAt(0).toUpperCase()}</span><div><small>Passed on by</small><strong>{book.sellerName}{book.sellerCertified && <BadgeCheck size={15} className="verified-icon" />}</strong></div><span className="seller-genuine"><ShieldCheck size={15} /> Genuine price</span></div><p className="detail-description">{book.description || "A pre-loved book with another chapter ahead. Booklet shares the actual seller photos so you can see what you are choosing."}</p><div className="detail-policy"><span><Truck size={17} /> Delivery from {formatRupees(DELIVERY_MINIMUM_RUPEES)} · distance-based</span><span><ShieldCheck size={17} /> {formatRupees(PLATFORM_FEE_RUPEES)} platform fee</span></div>
          {book.availability !== "available" ? <div className="reserved-message"><Clock3 size={18} /><div><strong>This book is {book.availability}.</strong><span>Choose another available listing from the shelf.</span></div></div> : <>
          {whatsapp ? <a className="button button-whatsapp" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={17} /> Ask on WhatsApp</a> : <div className="contact-pending"><MessageCircle size={17} /><span>Booklet’s WhatsApp number is being set up. You can still send an order request below.</span></div>}
          {orderPlaced ? <div className="order-success"><div className="success-mark"><Check size={24} /></div><strong>Order request received.</strong><p>{orderPlaced.paymentMethod === "online" ? "Booklet will share a verified payment link; online checkout is not connected yet, and this order stays unpaid until receipt is verified." : "Your COD request is saved. The amount due on delivery is shown below."} The book is held for {orderPlaced.holdMinutes} minutes while Booklet follows up; if the request is not confirmed before the hold expires, it returns to the shelf.</p><div className="checkout-breakdown"><div><span>Book price</span><strong>{formatRupees(book.price)}</strong></div><div><span>Platform fee</span><strong>{formatRupees(PLATFORM_FEE_RUPEES)}</strong></div><div><span>Delivery · approx. {orderPlaced.distanceKm} km by road</span><strong>{formatRupees(orderPlaced.deliveryFee)}</strong></div><div className="checkout-total"><span>Total</span><strong>{formatRupees(orderPlaced.total)}</strong></div></div>{whatsapp && <a className="button button-whatsapp" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={17} /> Continue on WhatsApp</a>}</div> : !customer.data ? <div className="account-gate account-gate--compact"><ShieldCheck size={25} /><h2>Sign in to request this book</h2><p>Verify by phone or email to keep this order in your private account history. A mobile contact is still needed for delivery.</p><a className="button button-primary" href="/account">Sign in or create an account <ArrowRight size={17} /></a></div> : <form className="order-form" onSubmit={submit}>
            <div className="order-form-heading"><span className="eyebrow">MAKE IT YOURS</span><h2>Request this book</h2></div>
            <label className="field-label">Your name<input required minLength={2} value={values.buyerName} readOnly /></label>
            <label className="field-label">{customer.data.mobile ? "Verified mobile number" : "Mobile contact number"}<input required type="tel" inputMode="tel" autoComplete="tel" value={values.mobile} readOnly={Boolean(customer.data.mobile)} onChange={event => set("mobile", event.target.value)} placeholder="10-digit number" /></label>
            <label className="field-label">Delivery address<textarea required minLength={8} rows={2} value={values.address} onChange={event => set("address", event.target.value)} placeholder="House, street and area" /></label>
            <div className="field-row"><label className="field-label">City<input required value={values.city} onChange={event => set("city", event.target.value)} placeholder="City" /></label><label className="field-label">Delivery PIN code<input required inputMode="numeric" autoComplete="postal-code" pattern="[0-9]{6}" maxLength={6} value={values.pincode} onChange={event => set("pincode", event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit PIN" /></label></div>
            <div className={`delivery-quote${deliveryQuote.error ? " delivery-quote--error" : ""}`} role="status" aria-live="polite"><Truck size={17} />{deliveryQuote.isFetching ? <span>Calculating approximate road distance…</span> : quote ? <span>Approx. <b>{quote.distanceKm} km by road</b> · delivery <b>{formatRupees(quote.deliveryFee)}</b></span> : deliveryQuote.error ? <span>{deliveryQuote.error.message} Correct the PIN to try again.</span> : <span>Delivery starts at {formatRupees(DELIVERY_MINIMUM_RUPEES)} and is calculated at {formatRupees(DELIVERY_RUPEES_PER_KILOMETRE)}/km from the seller’s pickup PIN (rounded up).</span>}</div>
            <div className="payment-options"><label className={`payment-option${values.paymentMethod === "cod" ? " payment-option--active" : ""}`}><input type="radio" name="payment" checked={values.paymentMethod === "cod"} onChange={() => set("paymentMethod", "cod")} /><span><strong>Cash on delivery</strong><small>Pay when your book arrives</small></span></label><label className={`payment-option${values.paymentMethod === "online" ? " payment-option--active" : ""}`}><input type="radio" name="payment" checked={values.paymentMethod === "online"} onChange={() => set("paymentMethod", "online")} /><span><strong>Online payment</strong><small>We’ll share a secure payment link</small></span></label></div>
            <div className="checkout-breakdown"><div><span>Book price</span><strong>{formatRupees(book.price)}</strong></div><div><span>Platform fee</span><strong>{formatRupees(PLATFORM_FEE_RUPEES)}</strong></div><div><span>Delivery{quote ? ` · approx. ${quote.distanceKm} km` : " · PIN estimate pending"}</span><strong>{quote ? formatRupees(quote.deliveryFee) : "—"}</strong></div><div className="checkout-total"><span>Total</span><strong>{total === null ? "—" : formatRupees(total)}</strong></div></div>
            {values.paymentMethod === "online" && <p className="payment-notice">Online checkout is being set up. We’ll reserve the book and share a verified payment link; your order is not marked paid until payment is confirmed.</p>}
            <button className="button button-primary form-submit" disabled={createOrder.isPending || !quote}>{createOrder.isPending ? "Saving your request…" : <>Request this book <ArrowRight size={17} /></>}</button>
            <small className="order-fineprint">The seller’s book price is unchanged. Fees are separate; distance is estimated from PIN-code areas. New requests hold the book for 30 minutes.</small>
          </form>}
        </>}
      </section></div>
  </div></SiteShell>;
}
