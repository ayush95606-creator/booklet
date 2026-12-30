import { useState } from "react";
import { ArrowDown, ArrowRight, BookOpen, Check, CircleDollarSign, HeartHandshake, Search, ShieldCheck, Sparkles, Truck } from "lucide-react";
import SiteShell from "@/components/SiteShell";
import { BookCard } from "@/components/BookCard";
import { trpc } from "@/lib/trpc";
import { DELIVERY_MINIMUM_RUPEES, DELIVERY_RUPEES_PER_KILOMETRE, formatRupees } from "@/lib/book";

const sampleBooks = [
  { title: "Mathematics · Class 10", category: "School shelf", amount: 120, palette: "blue" },
  { title: "Physics: Concepts · Vol. 1", category: "College shelf", amount: 180, palette: "coral" },
  { title: "The Alchemist", category: "Stories & more", amount: 90, palette: "yellow" },
];

export default function Home() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All books");
  const booksQuery = trpc.catalog.list.useQuery(search.trim() ? { search: search.trim() } : undefined);
  const business = trpc.business.publicSettings.useQuery();
  const actualBooks = booksQuery.data ?? [];
  const displayedBooks = actualBooks.filter(book => category === "All books" || book.category.toLowerCase().includes(category.toLowerCase()));
  const deliveryMinimum = business.data?.deliveryMinimum ?? DELIVERY_MINIMUM_RUPEES;
  const deliveryPerKm = business.data?.deliveryPerKm ?? DELIVERY_RUPEES_PER_KILOMETRE;

  return (
    <SiteShell>
      <section className="hero-wrap">
        <div className="hero-shell">
          <div className="hero-copy">
            <span className="eyebrow hero-kicker"><span className="kicker-spark">✳</span> SECOND-HAND BOOKS. FIRST-CLASS DEALS.</span>
            <h1>Good books<br />deserve a <span>next chapter.</span></h1>
            <p className="hero-text">Pass a book on. Pick one up. Booklet brings readers together at genuine prices — with no markup on the book.</p>
            <div className="hero-actions"><a className="button button-primary" href="#books">Find a book <ArrowRight size={18} /></a><a className="button button-secondary" href="/sell">Sell your book <ArrowRight size={17} /></a></div>
            <div className="hero-proof"><span><Check size={15} /> Seller-agreed book price</span><span><Check size={15} /> Fees shown separately</span></div>
          </div>
          <div className="hero-art-wrap">
            <div className="hero-art-frame"><img src="/manus-storage/async-images/YWLW2P9Km3I5xzU7lQhuVm/image-1.webp" alt="A colourful stack of well-loved books ready for another reader" /></div>
            <div className="hero-price-note"><span className="note-scribble">↗</span><strong>Same book.<br />New reader.</strong><small>That’s the whole idea.</small></div>
            <div className="hero-sticker"><BookOpen size={21} /><span>pass it<br />on!</span></div>
          </div>
        </div>
        <a href="#books" className="scroll-cue"><ArrowDown size={14} /> Browse the shelf</a>
      </section>

      <section className="fee-ribbon" aria-label="Booklet charges">
        <div className="fee-ribbon-inner"><div className="fee-statement"><span className="fee-icon"><CircleDollarSign size={22} /></span><div><strong>Book price stays the seller’s price.</strong><span>No extra uplift. No hidden margin.</span></div></div><div className="fee-pieces"><div><span>Platform fee</span><strong>{formatRupees(business.data?.platformFee ?? 15)}</strong></div><i /><div><span>Delivery minimum</span><strong>from {formatRupees(deliveryMinimum)}</strong></div><span className="fee-footnote">Then {formatRupees(deliveryPerKm)}/km by road · estimate shown before ordering</span></div></div>
      </section>

      <section className="section shelf-section" id="books">
        <div className="section-heading shelf-heading"><div><span className="eyebrow section-kicker">A SHELF WITH ANOTHER STORY</span><h2>Find your next <span>favourite.</span></h2><p>Books from real readers, priced after a genuine seller conversation.</p></div><a className="text-link" href="/sell">Have one to pass on? <ArrowRight size={16} /></a></div>
        <div className="search-bar"><Search size={19} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Try a title, subject or class…" aria-label="Search books" /><span className="search-hint">SEARCH THE SHELF</span></div>
        <div className="category-pills">{["All books", "School", "Entrance", "College", "Stories"].map(item => <button key={item} onClick={() => setCategory(item)} className={`category-pill${category === item ? " category-pill--active" : ""}`}>{item}</button>)}</div>
        {booksQuery.isLoading ? <div className="loading-shelf">Finding books for you…</div> : displayedBooks.length ? (
          <div className="book-grid">{displayedBooks.map(book => <BookCard key={book.id} book={book} />)}</div>
        ) : search ? (
          <div className="empty-shelf"><BookOpen size={30} /><h3>No books match that search yet.</h3><p>Try another title, or list the book you’re looking for and help it find the next reader.</p><a className="button button-primary" href="/sell">List a book <ArrowRight size={17} /></a></div>
        ) : (
          <div className="sample-shelf">
            <div className="sample-shelf-note"><span className="sample-stamp">EXAMPLE SHELF</span><strong>Your neighbourhood shelf is getting ready.</strong><p>These are example titles and prices to show how listings will look. They are not available to order.</p></div>
            {sampleBooks.map(item => <div className={`sample-book sample-book--${item.palette}`} key={item.title}><span className="sample-label">DEMO · NOT FOR SALE</span><div className="sample-cover"><BookOpen size={27} /><small>{item.category}</small></div><strong>{item.title}</strong><span className="sample-price">Example {formatRupees(item.amount)}</span></div>)}
          </div>
        )}
        {actualBooks.length > 0 && <a href="/sell" className="browse-sell-link">Don’t see the one you want? <span>Put your own book on the shelf <ArrowRight size={15} /></span></a>}
      </section>

      <section className="how-section">
        <div className="how-inner"><div className="section-heading"><div><span className="eyebrow section-kicker">SIMPLE BY DESIGN</span><h2>Three steps.<br /><span>One less dusty shelf.</span></h2></div><p>From your shelf to someone else’s — with the price agreed fairly along the way.</p></div>
          <div className="steps-row"><article className="step-card"><span className="step-number">01</span><div className="step-icon step-icon--blue"><BookOpen size={24} /></div><h3>Choose your book</h3><p>Browse a real listing, see its condition and check the seller-agreed price.</p></article><div className="step-connector">···········</div><article className="step-card"><span className="step-number">02</span><div className="step-icon step-icon--yellow"><HeartHandshake size={24} /></div><h3>Agree it honestly</h3><p>For sellers, Booklet reviews your details and negotiates before a listing goes live.</p></article><div className="step-connector">···········</div><article className="step-card"><span className="step-number">03</span><div className="step-icon step-icon--coral"><Truck size={24} /></div><h3>Pass it on</h3><p>Order online or choose COD. The ₹15 platform fee and distance-based delivery are shown separately.</p></article></div>
        </div>
      </section>

      <section className="home-stories" aria-label="Books finding their next reader">
        <article className="home-story-card">
          <img src="/manus-storage/async-images/7t85tzuICu6dRyHh1knbug/image-1.webp" alt="A reader turns through the pages of a gently used book" loading="lazy" />
          <div className="home-story-copy home-story-copy--blue"><span className="eyebrow">SEE THE REAL PAGES</span><h2>Know what’s in your hands.</h2><p>Clear book photos make condition and page details easier to see before you choose.</p><a href="#books" className="text-link">Browse the shelf <ArrowRight size={15} /></a></div>
        </article>
        <article className="home-story-card home-story-card--reverse">
          <img src="/manus-storage/async-images/7t85tzuICu6dRyHh1knbug/image-2.webp" alt="Two readers pass a paperback from one set of hands to another" loading="lazy" />
          <div className="home-story-copy home-story-copy--coral"><span className="eyebrow">A BOOK’S NEXT CHAPTER</span><h2>Pass a good read along.</h2><p>List your book once; we’ll review it, agree a genuine price and help it meet another reader.</p><a href="/sell" className="text-link">Sell a book <ArrowRight size={15} /></a></div>
        </article>
      </section>

      <section className="section trust-section"><div className="trust-visual"><div className="trust-book-stack"><span /><span /><span /><BookOpen size={54} /></div><div className="trust-circle"><ShieldCheck size={22} /><span>Honest<br />by design</span></div></div><div className="trust-copy"><span className="eyebrow section-kicker">THE BOOKLET PROMISE</span><h2>Fair for the reader.<br /><span>Fair for the seller.</span></h2><p>We don’t raise the book’s price to make a margin. The seller and Booklet agree a genuine price together, then every extra charge is visible before you order.</p><div className="promise-points"><span><Check size={17} /> No book-price uplift</span><span><Check size={17} /> Clear platform and delivery fees</span><span><Check size={17} /> Review before listing</span></div><a href="/#books" className="text-link">See how the shelf grows <ArrowRight size={16} /></a></div></section>

      <section className="membership-banner"><div className="member-spark member-spark--left">✳</div><div><span className="eyebrow">A LITTLE EXTRA FOR OUR BOOK PEOPLE</span><h2>Make room for <span>more reading.</span></h2><p>Early access and book perks for readers. Certified visibility for sellers.</p></div><a className="button button-light" href="/plans">Explore memberships <ArrowRight size={17} /></a><div className="member-spark member-spark--right">✳</div></section>

      <section className="section final-cta"><div><span className="eyebrow section-kicker">YOUR SHELF, YOUR NEXT STEP</span><h2>Got a book that’s<br />ready to <span>move on?</span></h2></div><a className="button button-primary" href="/sell">List it with Booklet <ArrowRight size={18} /></a><div className="final-doodle"><Sparkles size={31} /><small>someone’s<br />looking for it</small></div></section>
    </SiteShell>
  );
}
