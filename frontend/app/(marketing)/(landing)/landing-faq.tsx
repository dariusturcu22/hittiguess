"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

// Each answer states what the app does today and matches docs/FRONTEND_CONTENT.md.
export const FAQ_ENTRIES = [
  {
    question: "Is it free?",
    answer: "Yes. There are no paid plans and nothing to buy.",
  },
  {
    question: "Are there ads?",
    answer: "hittiguess shows no ads. Songs play on YouTube, which can show its own ads there.",
  },
  {
    question: "Do I need an account?",
    answer: "The person who opens a lobby needs an account. Friends can join a game in the same room with the 4-letter code, without one.",
  },
  {
    question: "Which browsers work?",
    answer: "A game in one room runs in the browser on a phone or computer, with nothing to install. Online play from separate places is open to invited accounts only and needs Chrome or Edge on a Windows computer or a Mac.",
  },
  {
    question: "Where does the music play?",
    answer: "On YouTube. The DJ opens the song in the YouTube page or app and plays it out loud for the room. hittiguess has no player of its own.",
  },
];

type FaqEntry = (typeof FAQ_ENTRIES)[number];

// The answer stays in the page while it is closed, so search engines and visitors without scripts get it.
function FaqItem({ entry, index }: { entry: FaqEntry; index: number }) {
  const [isOpen, setIsOpen] = useState(false);
  const questionId = `landing-question-${index}`;
  const answerId = `landing-answer-${index}`;
  return (
    <div className="faq-item" data-open={isOpen}>
      <h3>
        <button
          type="button"
          id={questionId}
          aria-expanded={isOpen}
          aria-controls={answerId}
          onClick={() => setIsOpen((wasOpen) => !wasOpen)}
          className="faq-question"
        >
          {entry.question}
          <Plus className="faq-sign" aria-hidden="true" />
        </button>
      </h3>
      <div id={answerId} role="region" aria-labelledby={questionId} className="faq-answer">
        <div className="faq-answer-clip">
          <p>{entry.answer}</p>
        </div>
      </div>
    </div>
  );
}

export function LandingFaq() {
  return (
    <section className="landing-faq landing-dots" aria-labelledby="landing-faq-title">
      <h2 id="landing-faq-title" className="section-title">Questions</h2>
      <div className="faq-list">
        {FAQ_ENTRIES.map((entry, index) => <FaqItem key={entry.question} entry={entry} index={index} />)}
      </div>
    </section>
  );
}
