import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, ImagePlus, LoaderCircle, ShieldCheck, X } from "lucide-react";
import SiteShell from "@/components/SiteShell";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

type FormValues = { sellerName: string; classLevel: string; sellerClass: string; mobile: string; pickupPincode: string; expectedPrice: string; title: string; author: string; category: string; condition: string; description: string };
const initialValues: FormValues = { sellerName: "", classLevel: "", sellerClass: "", mobile: "", pickupPincode: "", expectedPrice: "", title: "", author: "", category: "School books", condition: "Good", description: "" };
const MAX_ORIGINAL_PHOTO_BYTES = 20 * 1024 * 1024;

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read that photo. Please select it again."));
    reader.onabort = () => reject(new Error("Photo preparation was stopped. Please select it again."));
    reader.readAsDataURL(file);
  });
}

async function preparePhoto(file: File, index: number): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("That file is not an image. Choose a book photo and try again.");
  if (file.size > MAX_ORIGINAL_PHOTO_BYTES) throw new Error("That photo is larger than 20 MB. Choose a smaller photo and try again.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This phone photo format could not be prepared. Save or share it as a JPG or PNG, then try again.");
  }

  try {
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, 1800 / longestSide);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This phone could not prepare the photo. Choose another photo and retry.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let compressed: Blob | null = null;
    for (const quality of [0.84, 0.76, 0.68]) {
      compressed = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (compressed && compressed.size <= 2.5 * 1024 * 1024) break;
    }
    if (!compressed) throw new Error("This photo could not be prepared. Choose another photo and try again.");
    if (compressed.size > 2.5 * 1024 * 1024) throw new Error("This photo is still too large after preparation. Choose a smaller photo and retry.");
    return new File([compressed], `booklet-photo-${index + 1}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}

export default function Sell() {
  const [values, setValues] = useState(initialValues);
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadedPhotoUrls = useRef(new WeakMap<File, string>());
  const customer = trpc.customer.me.useQuery();
  const submitBook = trpc.business.submitBook.useMutation();
  const photoPreviews = useMemo(() => photos.map(photo => URL.createObjectURL(photo)), [photos]);
  const set = (key: keyof FormValues, value: string) => setValues(current => ({ ...current, [key]: value }));

  useEffect(() => () => photoPreviews.forEach(url => URL.revokeObjectURL(url)), [photoPreviews]);
  useEffect(() => {
    if (customer.data) setValues(current => ({ ...current, sellerName: customer.data!.displayName, mobile: customer.data!.mobile ?? current.mobile }));
  }, [customer.data]);

  const choosePhotos = async (files: FileList | null) => {
    if (!files) return;
    const selected = Array.from(files);
    if (photos.length + selected.length > 4) { toast.error("Choose up to 4 photos in total."); return; }
    if (selected.some(file => !file.type.startsWith("image/"))) { toast.error("Choose image files for the book photos."); return; }
    if (selected.some(file => file.size > MAX_ORIGINAL_PHOTO_BYTES)) { toast.error("A selected photo is larger than 20 MB. Choose a smaller photo and try again."); return; }

    setPreparingPhotos(true);
    setSubmitError("");
    try {
      const prepared: File[] = [];
      for (let index = 0; index < selected.length; index += 1) {
        setUploadProgress(`Preparing photo ${index + 1} of ${selected.length}…`);
        prepared.push(await preparePhoto(selected[index], photos.length + index));
      }
      setPhotos(current => [...current, ...prepared]);
      setUploadProgress("");
      toast.success(`${prepared.length} photo${prepared.length === 1 ? "" : "s"} ready to upload.`);
    } catch (error) {
      setUploadProgress("");
      toast.error(error instanceof Error ? error.message : "Could not prepare that photo. Please try another one.");
    } finally {
      setPreparingPhotos(false);
    }
  };

  const uploadPhoto = async (photo: File) => {
    const cachedUrl = uploadedPhotoUrls.current.get(photo);
    if (cachedUrl) return cachedUrl;
    const base64 = await readFile(photo);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const response = await fetch("/api/book-photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: photo.type, base64 }),
        signal: controller.signal,
      });
      let body: { photoUrl?: string; error?: string } | null = null;
      try { body = await response.json() as { photoUrl?: string; error?: string }; } catch { /* The server may have returned a proxy error page. */ }
      if (!response.ok || !body?.photoUrl) {
        throw new Error(body?.error || `Photo upload failed (${response.status}). Check your connection and retry.`);
      }
      uploadedPhotoUrls.current.set(photo, body.photoUrl);
      return body.photoUrl;
    } catch (error) {
      if (controller.signal.aborted) throw new Error("Photo upload took too long. Check your connection and retry; your details are still on this page.");
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (preparingPhotos) { toast.error("Wait for your photos to finish preparing."); return; }
    if (photos.length === 0) { toast.error("Add at least one clear book photo."); return; }
    setBusy(true);
    setSubmitError("");
    try {
      const photoUrls: string[] = [];
      for (let index = 0; index < photos.length; index += 1) {
        setUploadProgress(`Uploading photo ${index + 1} of ${photos.length}…`);
        photoUrls.push(await uploadPhoto(photos[index]));
      }
      setUploadProgress("Saving your book details…");
      await submitBook.mutateAsync({ ...values, expectedPrice: Number(values.expectedPrice), photoUrls });
      setUploadProgress("");
      setDone(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The book could not be sent. Please check your connection and retry.";
      setSubmitError(message);
      toast.error(message);
    } finally {
      setBusy(false);
      setUploadProgress("");
    }
  };

  if (customer.isLoading) return <SiteShell><div className="loading-page">Checking your Booklet account…</div></SiteShell>;
  if (!customer.data) return <SiteShell><div className="page-shell account-gate-page"><section className="account-gate panel-card"><ShieldCheck size={28} /><span className="eyebrow section-kicker">SELL WITH BOOKLET</span><h1>Sign in before<br /><span>you share your book.</span></h1><p>Verify by phone or email to link your submission to your account and track its review and price discussion.</p><a className="button button-primary" href="/account">Sign in or create an account <ArrowRight size={17} /></a></section></div></SiteShell>;

  return <SiteShell><div className="page-shell sell-page">
    <a className="back-link" href="/"><ArrowLeft size={16} /> Back to the shelf</a>
    {done ? <section className="success-card"><div className="success-mark"><Check size={31} /></div><span className="eyebrow">SUBMISSION RECEIVED</span><h1>Your book’s on its way<br /><span>to a new chapter.</span></h1><p>We’ll review your photos and details, then contact you to agree a genuine price. Nothing goes live before that conversation.</p><div className="success-steps"><span><b>01</b> We review the book</span><span><b>02</b> We agree the real price</span><span><b>03</b> Your listing goes live</span></div><a href="/" className="button button-primary">Back to Booklet <ArrowRight size={17} /></a></section> : <div className="sell-layout">
      <section className="form-intro"><span className="eyebrow section-kicker">SELL WITH BOOKLET</span><h1>Give your book<br />a <span>next chapter.</span></h1><p>Tell us a little about it. We’ll review the photos and chat with you to agree a genuine price before anything is listed.</p><div className="seller-trust-note"><ShieldCheck size={21} /><div><strong>No book-price uplift.</strong><span>Your expected price is a starting point. The final listing price is the one you agree with us.</span></div></div><div className="seller-progress"><span className="progress-dot progress-dot--active">1</span><span className="progress-line" /><span className="progress-dot">2</span><span className="progress-labels"><small>Tell us about the book</small><small>We agree a fair price</small></span></div></section>
      <form className="seller-form" onSubmit={submit}>
        <div className="form-section-head"><span className="form-step">01</span><div><h2>About the book</h2><p>A few details help the next reader find it.</p></div></div>
        <label className="field-label">Book title<input required maxLength={180} value={values.title} onChange={event => set("title", event.target.value)} placeholder="e.g. Mathematics, Class 10" /></label>
        <div className="field-row"><label className="field-label">Author or publisher <span>Optional</span><input value={values.author} onChange={event => set("author", event.target.value)} placeholder="If you know it" /></label><label className="field-label">Category<select value={values.category} onChange={event => set("category", event.target.value)}><option>School books</option><option>Entrance exams</option><option>College books</option><option>Stories & novels</option><option>Other</option></select></label></div>
        <div className="field-row"><label className="field-label">Book / class level<input required value={values.classLevel} onChange={event => set("classLevel", event.target.value)} placeholder="e.g. Class 10 / B.Com" /></label><label className="field-label">Book condition<select value={values.condition} onChange={event => set("condition", event.target.value)}><option>Like new</option><option>Very good</option><option>Good</option><option>Well used</option></select></label></div>
        <label className="field-label">A note for the next reader <span>Optional</span><textarea value={values.description} onChange={event => set("description", event.target.value)} rows={3} maxLength={2000} placeholder="Any markings, missing pages or useful details?" /></label>
        <div className="form-section-head form-section-head--space"><span className="form-step form-step--coral">02</span><div><h2>Show us the real book</h2><p>At least one clear photo · up to four · prepared on your phone.</p></div></div>
        <input ref={inputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={event => { void choosePhotos(event.target.files); event.target.value = ""; }} />
        <button type="button" className="photo-drop" disabled={busy || preparingPhotos} onClick={() => inputRef.current?.click()}><ImagePlus size={25} /><strong>{preparingPhotos ? "Preparing photos…" : "Add book photos"}</strong><span>Choose clear phone photos · JPG, PNG, WebP and readable image formats</span><small>Large photos are resized without cropping to make uploads quicker.</small></button>
        {photoPreviews.length > 0 && <div className="photo-preview-row">{photoPreviews.map((preview, index) => <div className="photo-preview" key={`${photos[index]?.name}-${index}`}><img src={preview} alt={`Selected book ${index + 1}`} /><button type="button" aria-label="Remove photo" disabled={busy} onClick={() => setPhotos(current => current.filter((_, i) => i !== index))}><X size={14} /></button></div>)}</div>}
        <div className="form-section-head form-section-head--space"><span className="form-step form-step--yellow">03</span><div><h2>About you</h2><p>We’ll use this to discuss the genuine price.</p></div></div>
        <label className="field-label">Your name<input required minLength={2} value={values.sellerName} readOnly /></label>
        <div className="field-row"><label className="field-label">Your class or course<input required value={values.sellerClass} onChange={event => set("sellerClass", event.target.value)} placeholder="e.g. Class 12 / First year" /></label><label className="field-label">{customer.data.mobile ? "Verified mobile number" : "Mobile contact number"}<input required type="tel" inputMode="tel" autoComplete="tel" value={values.mobile} readOnly={Boolean(customer.data.mobile)} onChange={event => set("mobile", event.target.value)} placeholder="10-digit number" /></label></div>
        <div className="field-row"><label className="field-label">Pickup PIN code<input required inputMode="numeric" autoComplete="postal-code" pattern="[0-9]{6}" maxLength={6} value={values.pickupPincode} onChange={event => set("pickupPincode", event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit PIN" /><small className="field-help">Kept private; used only to estimate delivery distance.</small></label><label className="field-label">Your expected price<input required type="number" min="1" max="100000" step="1" value={values.expectedPrice} onChange={event => set("expectedPrice", event.target.value)} placeholder="₹" /><small className="field-help">Just a starting point — we’ll agree the final genuine price together.</small></label></div>
        <div className="form-note"><ShieldCheck size={17} /><span>Your mobile number and pickup PIN stay private. Only approved books appear on the public shelf.</span></div>
        {uploadProgress && <div className="upload-progress" role="status" aria-live="polite"><LoaderCircle className="spin" size={16} />{uploadProgress}</div>}
        {submitError && <div className="inline-form-error" role="alert"><strong>We couldn’t finish that submission.</strong><span>{submitError} Your details and prepared photos are still here; you can retry.</span></div>}
        <button className="button button-primary form-submit" disabled={busy || preparingPhotos}>{busy ? <><LoaderCircle className="spin" size={18} /> {uploadProgress || "Sending your book…"}</> : preparingPhotos ? <><LoaderCircle className="spin" size={18} /> Preparing photos…</> : <>Send for a fair-price review <ArrowRight size={18} /></>}</button>
      </form>
    </div>}
  </div></SiteShell>;
}
