import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NEWS, newsBySlug } from "@/lib/club";
import { Facts, longDate } from "../../bits";

export function generateStaticParams() {
  return NEWS.map((n) => ({ slug: n.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const n = newsBySlug((await params).slug);
  return { title: n?.title ?? "News" };
}

export default async function NewsItemPage({ params }: { params: Promise<{ slug: string }> }) {
  const n = newsBySlug((await params).slug);
  if (!n) notFound();
  const others = NEWS.filter((x) => x.slug !== n.slug).slice(0, 3);
  return (
    <div className="pubpage pubpage--read">
      <Link href="/news" className="pub__back">← All news</Link>
      <article className="article">
        <span className="rq-label">{n.tag} · {longDate(n.date, true)}</span>
        <h1 className="pubhead__title">{n.title}</h1>
        <p className="article__lede">{n.summary}</p>
        {n.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="article__img" src={n.image} alt="" />
        )}
        {n.body.map((p) => <p key={p.slice(0, 32)}>{p}</p>)}
        {n.facts && <Facts rows={n.facts} />}
        {n.link && <p><a href={n.link.href}>{n.link.text}</a></p>}
        <div className="article__actions">
          {n.tag === "Public" && <Link className="rq-btn rq-btn--primary" href="/calendar">See the public calendar</Link>}
          {n.slug === "phase-ii-capital-campaign" && <Link className="rq-btn rq-btn--primary" href="/donate">Give to the campaign</Link>}
          {n.tag === "Members" && <Link className="rq-btn" href="/join">Membership</Link>}
        </div>
      </article>
      <aside className="section">
        <h2 className="section__title">More news</h2>
        <ul className="newslist newslist--tight">
          {others.map((o) => (
            <li key={o.slug}>
              <Link href={`/news/${o.slug}`} className="rq-card rq-card--link newsitem">
                <span className="rq-label">{o.tag}</span>
                <span className="newsitem__title">{o.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
