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

  if (!state?.displayId) return <div className="wrap"><h1>No submission receipt</h1>
    <p>This page does not confirm that a form was saved.</p><Link to="/start">Go to Getting Acquainted</Link></div>;

  return (
    <div className="wrap">
      <p className="eyebrow">{state.demo ? "Local demo" : "Received"}</p>
      <h1>{state.demo ? "Demo form saved in this browser." : "Thank you. Your Getting Acquainted form is in."}</h1>
      <div className="card">
        <p className="muted">
          Regional staff will confirm routing before district and regional review. When the RED approves, you will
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
