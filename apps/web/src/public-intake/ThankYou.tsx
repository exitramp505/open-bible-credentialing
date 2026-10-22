export default function ThankYou() {
  return (
    <main className="wrap page-shell page-narrow intake-confirmation">
      <header className="page-header">
        <p className="eyebrow">Form received</p>
        <h1>Thank you for taking this step.</h1>
        <p className="lede">
          We've received your Getting Acquainted form. There's nothing more you need to submit right now.
        </p>
      </header>

      <section className="card intake-confirmation-next">
        <h2>What happens next?</h2>
        <p>
          Your District Director will review the information you shared, usually within three
          business days. After that, a regional leader will review it.
        </p>
        <p>
          If you're approved to continue, we'll email you a personal invitation with instructions
          for creating your account and taking the next steps. You won't have to fill out Getting
          Acquainted again.
        </p>
      </section>

      <section className="intake-confirmation-reading">
        <h2>While you're waiting</h2>
        <p>
          We invite you to learn more about our beliefs through <em>We Believe</em>, a book about the
          foundational truths we share as Open Bible Churches.{" "}
          <a href="https://www.openbible.org/resources/training-materials/we-believe" target="_blank" rel="noopener noreferrer">
            Learn about We Believe
          </a>
          .
        </p>
      </section>
    </main>
  );
}
