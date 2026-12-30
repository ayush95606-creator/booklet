import { ArrowUpRight, BadgeCheck, BookOpen, Sparkles } from "lucide-react";
import { Link } from "wouter";
import type { BookListing } from "@/lib/book";
import { formatRupees } from "@/lib/book";

export function BookCard({ book }: { book: BookListing }) {
  const cover = book.photoUrls?.[0];
  return (
    <article className="book-card">
      <Link href={`/book/${book.id}`} className="book-card-link" aria-label={`View ${book.title}`}>
        <div className="book-card-photo">
          {cover ? <img src={cover} alt={`${book.title} cover`} loading="lazy" /> : <div className="cover-placeholder"><BookOpen size={32} /><span>{book.category}</span></div>}
          {book.sellerCertified && <span className="certified-chip"><BadgeCheck size={13} /> Certified seller</span>}
          {book.isPriority && <span className="priority-chip"><Sparkles size={12} /> Priority</span>}
        </div>
        <div className="book-card-copy">
          <span className="eyebrow">{book.category} <span>·</span> {book.condition}</span>
          <h3>{book.title}</h3>
          <p>{book.author || book.classLevel} <span>·</span> by {book.sellerName}</p>
          <div className="book-card-bottom"><strong>{formatRupees(book.price)}</strong><span className="card-open">Details <ArrowUpRight size={15} /></span></div>
        </div>
      </Link>
    </article>
  );
}
