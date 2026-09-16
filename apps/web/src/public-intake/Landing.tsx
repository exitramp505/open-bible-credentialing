import { Link } from "react-router-dom";

export default function Landing() {
  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <p className="eyebrow">Open Bible Churches · Credentialing</p>
          <h1>Explore your call. Get to know Open Bible. Take the next step in ministry.</h1>
          <p className="lede">
            Credentialing is a pathway, not a stack of disconnected forms. Begin with Getting
            Acquainted. After your District Director and Regional Executive Director review your
            inquiry, you will be invited to continue in one place — through application, references,
            doctrine, interview, and recognition.
          </p>
          <div className="actions">
            <Link className="btn btn-primary" to="/start">
              Start Your Credentialing Journey
            </Link>
            <Link className="btn btn-secondary" to="/login">
              I already have an invitation
            </Link>
          </div>
        </div>
        <div className="card">
          <p className="label">The pathway</p>
          <ol className="steps" style={{ padding: 0, margin: "12px 0 0" }}>
            <li>Getting Acquainted</li>
            <li>District Director and RED review</li>
            <li>Open Bible Orientation</li>
            <li>Application, documents, and references</li>
            <li>Doctrinal assessment</li>
            <li>Background check and interview</li>
            <li>Regional board and national recognition</li>
          </ol>
        </div>
      </section>
      <section className="grid-3">
        <article className="card">
          <p className="label">For the applicant</p>
          <h2 className="stat" style={{ fontSize: 22 }}>One record. One next step.</h2>
          <p className="muted">You will always know where you are and what is required next.</p>
        </article>
        <article className="card">
          <p className="label">For district and regional leaders</p>
          <h2 className="stat" style={{ fontSize: 22 }}>Approvals that find you.</h2>
          <p className="muted">District Directors review their district. The RED reviews the region. Nothing is guessed from a spreadsheet.</p>
        </article>
        <article className="card">
          <p className="label">For credentialing staff</p>
          <h2 className="stat" style={{ fontSize: 22 }}>The pipeline is the system.</h2>
          <p className="muted">Who is waiting, what is missing, and who owns the next action — in one dashboard.</p>
        </article>
      </section>
    </div>
  );
}
