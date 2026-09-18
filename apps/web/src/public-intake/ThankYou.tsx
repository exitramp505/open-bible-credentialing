import { Link, useLocation } from "react-router-dom";

export default function ThankYou() {
  const { state } = useLocation() as {
    state?: {
      displayId?: string;
      workflowState?: string;
      suggestedRegionCode?: string;
      additionalRedReviewRequired?: boolean;
      demo?: boolean;
      message?: string;
    };
  };

  return (
    <div className="wrap page-shell page-narrow">
      <header className="page-header">
        <p className="eyebrow">Received</p>
        <h1>Thank you. Your Getting Acquainted form is in.</h1>
      </header>
      <div className="card">
        <p className="muted">
          Your District Director will review this first. The current standard is three business
          days. Then the Regional Executive Director reviews it. When the RED approves, you will
          receive an email with a link to create your account. That account attaches to this file —
          do not submit Getting Acquainted again.
        </p>
        {state?.displayId && (
          <p>
            <span className="label">Application</span>
            <br />
            <strong>{state.displayId}</strong>
          </p>
        )}
        {state?.additionalRedReviewRequired && (
          <p className="pill warn">Additional RED review may be required</p>
        )}
        {state?.message && <p className="ok">{state.message}</p>}
        <div className="actions">
          <Link className="btn btn-primary" to="/login">
            I already have an account
          </Link>
          <Link className="btn btn-secondary" to="/">
            Return home
          </Link>
        </div>
      </div>
    </div>
  );
}
