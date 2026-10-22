import { Link } from "react-router-dom";

const pathwaySteps = [
  "Getting Acquainted",
  "District Director and Regional Executive Director review",
  "Open Bible Orientation",
  "Application, documents, and references",
  "Doctrinal assessment",
  "Background screening and interview",
  "Regional Board and National review"
];

export default function Landing() {
  return (
    <main className="wrap page-shell page-standard landing-page">
      <section className="landing-intro" aria-labelledby="landing-title">
        <p className="eyebrow">Ministerial credentialing</p>
        <h1 id="landing-title">Take the next step in your calling.</h1>
        <p className="landing-lede">
          Start by telling us a little about yourself. Our team will guide you through the
          credentialing process from there.
        </p>
        <Link className="btn btn-primary landing-main-action" to="/start">
          Begin Getting Acquainted
        </Link>
        <p className="landing-returning">
          Already have an invitation? <Link to="/login">Sign in</Link>
        </p>
      </section>

      <section className="landing-discover" aria-label="Credentialing process overview">
        <details className="landing-pathway">
          <summary>
            What happens after I get started?
            <span className="landing-pathway-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div className="landing-pathway-body">
            <ol className="landing-pathway-steps">
              {pathwaySteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </details>
      </section>
    </main>
  );
}
