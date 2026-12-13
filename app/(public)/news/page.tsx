import type { Metadata } from "next";
import Link from "next/link";
import { NEWS } from "@/lib/club";
import { PubHead, shortDate } from "../bits";

export const metadata: Metadata = { title: "News" };

export default function News() {
  const [lead, ...rest] = NEWS;
  return (
    <div className="pubpage">
      <PubHead eyebrow="News" title="What's happening at the rink" sub="Schedules, events and club announcements." />

      <Link href={`/news/${lead.slug}`} className="rq-card rq-card--link newslead">
        {lead.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="newslead__img" src={lead.image} alt="" />
        )}
        <div className="newslead__text">
          <span className="rq-label">{lead.tag} · {shortDate(lead.date)}</span>
          <h2 className="newslead__title">{lead.title}</h2>
          <p>{lead.summary}</p>
          <span className="pub__more">Read more →</span>
        </div>
      </Link>

      <ul className="newslist">
        {rest.map((n) => (
          <li key={n.slug}>
            <Link href={`/news/${n.slug}`} className="rq-card rq-card--link newsitem">
              <span className="rq-label">{n.tag} · {shortDate(n.date)}</span>
              <h2 className="newsitem__title">{n.title}</h2>
              <p className="small muted">{n.summary}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
