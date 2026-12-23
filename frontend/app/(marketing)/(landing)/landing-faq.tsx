// Each answer states what the app does today and matches docs/FRONTEND_CONTENT.md.
const FAQ_ENTRIES = [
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

export function LandingFaq() {
  return (
    <section className="landing-faq landing-dots" aria-labelledby="landing-faq-title">
      <h2 id="landing-faq-title" className="section-title">Questions</h2>
      <div className="faq-list">
        {FAQ_ENTRIES.map((entry) => (
          <details key={entry.question} className="faq-item">
            <summary>{entry.question}</summary>
            <p>{entry.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
