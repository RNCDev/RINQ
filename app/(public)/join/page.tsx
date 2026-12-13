import type { Metadata } from "next";
import Link from "next/link";
import { PROGRAMS, PUBLIC_VS_MEMBER } from "@/lib/club";
import { PubHead } from "../bits";
import { JoinForm } from "./JoinForm";

export const metadata: Metadata = { title: "Join the club" };

export default function Join() {
  return (
    <div className="pubpage">
      <PubHead eyebrow="Join" title="Lessons & membership" sub="Start as a public skater, or join the club. Not sure? Start with lessons: you can join later." />

      <div className="grid grid--2">
        <div className="rq-card compare">
          <span className="rq-label">Public skater</span>
          <h2 className="newslead__title">Pay as you go</h2>
          <ul>{PUBLIC_VS_MEMBER.public.map((x) => <li key={x}>{x}</li>)}</ul>
          <Link className="rq-btn" href="/calendar?show=all">See lesson times</Link>
        </div>
        <div className="rq-card compare compare--member">
          <span className="rq-label">Club member</span>
          <h2 className="newslead__title">A season at the club</h2>
          <ul>{PUBLIC_VS_MEMBER.member.map((x) => <li key={x}>{x}</li>)}</ul>
          <a className="rq-btn rq-btn--primary" href="#apply">Apply for membership</a>
        </div>
      </div>

      <section className="section" aria-labelledby="programs">
        <h2 id="programs" className="section__title">Programs and levels</h2>
        <div className="grid grid--3">
          {PROGRAMS.map((p) => (
            <div key={p.name} className="rq-card">
              <span className="rq-label">{p.ages}</span>
              <strong className="program__name">{p.name}</strong>
              <span className="small muted">{p.what}</span>
            </div>
          ))}
        </div>
        <p className="small muted">Every group lesson series runs 8 weeks for $215 and includes rental skates. All skaters are evaluated and placed on day one.</p>
      </section>

      <section id="apply" className="booking">
        <div className="section prose">
          <span className="rq-label">Membership</span>
          <h2 className="pubhead__title">How membership works</h2>
          <ul>
            <li>The club season runs from the Tuesday after Labor Day to mid-March.</li>
            <li>A base membership covers 1, 2 or 3+ people in your household. Each person then picks a program: hockey, figure skating or lessons.</li>
            <li>Base membership includes one club group lesson a week, Sunday Family Hockey and Family Skating, and free public skating.</li>
            <li>Youth hockey members also get Friday power skating and the June hockey camp (6U–14U).</li>
            <li>New and returning members put down a deposit in spring. Balances are due by August 15, in full or in installments.</li>
            <li>Senior hockey has a waitlist.</li>
          </ul>
        </div>
        <JoinForm />
      </section>
    </div>
  );
}
