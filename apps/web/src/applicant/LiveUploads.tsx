import ApplicantFeedback from "../components/ApplicantFeedback";
import ApplicantPageHeader from "../components/ApplicantPageHeader";
import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  deleteLiveDocument,
  getLiveApplicantContext,
  getLiveAuthSession,
  listLiveUploads,
  uploadLiveDocument,
  type ApplicantUpload,
  type ApplicantUploadKind,
  type LiveApplicantContext
} from "../lib/liveApplicant";
import { requiresImmigrationUpload } from "../lib/uploadRequirements";

const BASE_ITEMS: Array<{ kind: ApplicantUploadKind; label: string; help: string; required: boolean }> = [
  {
    kind: "photo",
    label: "Personal photo",
    help: "Upload a recent photo of yourself. A family photo may be included if requested by your region.",
    required: true
  },
  {
    kind: "resume",
    label: "Ministerial résumé",
    help: "Upload your current ministry experience résumé.",
    required: true
  },
  {
    kind: "transcripts",
    label: "Educational transcripts / certificates",
    help: "Upload educational transcripts and certificates that support your credential application.",
    required: true
  }
];

const IMMIGRATION_ITEM: { kind: ApplicantUploadKind; label: string; help: string; required: boolean } = {
  kind: "immigration",
  label: "Immigration / legal-status documentation",
  help: "Because you indicated that you were born outside the United States, upload the immigration or legal-status documentation requested for your credential file.",
  required: true
};

const MAX_BYTES = 25 * 1024 * 1024;

export default function LiveUploads() {
  const [signedIn, setSignedIn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<LiveApplicantContext | null>(null);
  const [uploads, setUploads] = useState<ApplicantUpload[]>([]);
  const [busyKind, setBusyKind] = useState<ApplicantUploadKind | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const auth = await getLiveAuthSession();
        if (!current) return;
        if (!auth) {
          setSignedIn(false);
          return;
        }
        const next = await getLiveApplicantContext();
        if (!current) return;
        setContext(next);
        if (next) setUploads(await listLiveUploads(next));
      } catch (err) {
        if (current) setError(err instanceof Error ? err.message : "Could not load uploads.");
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  const items = useMemo(
    () => (requiresImmigrationUpload(context) ? [...BASE_ITEMS, IMMIGRATION_ITEM] : BASE_ITEMS),
    [context]
  );

  const byKind = useMemo(() => {
    const result = new Map<ApplicantUploadKind, ApplicantUpload[]>();
    for (const item of items) result.set(item.kind, uploads.filter((upload) => upload.kind === item.kind));
    return result;
  }, [uploads, items]);

  if (!signedIn) return <Navigate to="/login" replace />;
  if (loading) {
    return (
      <div className="wrap page-shell page-form">
        <p className="muted">Loading uploads…</p>
      </div>
    );
  }
  if (!context) {
    return (
      <div className="wrap page-shell page-form">
        <h1>Uploads</h1>
        <div className="errors">{error || "Your credentialing file could not be loaded."}</div>
      </div>
    );
  }
  if (context.applicationFormStatus !== "submitted") return <Navigate to="/me/application" replace />;

  async function onUpload(kind: ApplicantUploadKind, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !context) return;
    if (file.size > MAX_BYTES) {
      setError("That file is larger than 25 MB. Please choose a smaller file.");
      return;
    }

    setBusyKind(kind);
    setError("");
    try {
      const next = await uploadLiveDocument(context, kind, file);
      setUploads(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload that file.");
    } finally {
      setBusyKind(null);
    }
  }

  async function remove(name: string, kind: ApplicantUploadKind) {
    if (!context) return;
    setBusyKind(kind);
    setError("");
    try {
      setUploads(await deleteLiveDocument(context, name));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that file.");
    } finally {
      setBusyKind(null);
    }
  }

  const requiredComplete = items.filter((item) => item.required).every(
    (item) => (byKind.get(item.kind) || []).length > 0
  );

  return (
    <div className="wrap page-shell page-form">
      <ApplicantPageHeader title={<>Upload documents</>} eyebrow={<>Credentialing pathway · Uploads</>}>
        <p className="lede">
          Add the documents needed for your credential file. Files are stored privately and are available only to authorized credentialing staff.
        </p>
      </ApplicantPageHeader>
      {error && <ApplicantFeedback error>{error}</ApplicantFeedback>}

      {items.map((item) => {
        const files = byKind.get(item.kind) || [];
        return (
          <section className="card section-spaced upload-card" key={item.kind}>
            <div className="req-row">
              <div>
                <h2 className="upload-item-label">
                  {item.label}
                </h2>
                <span className={files.length ? "inline-status complete" : "inline-status"}>{files.length ? "Uploaded" : "Needed"}</span>
                <p className="muted flush-copy">{item.help}</p>
              </div>
            </div>

            {files.map((file) => (
              <div className="req-row" key={file.name}>
                <span>{file.name.includes("__") ? file.name.split("__").slice(1).join("__") : file.name}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyKind === item.kind}
                  onClick={() => void remove(file.name, item.kind)}
                >
                  Remove
                </button>
              </div>
            ))}

            <div className="actions">
              <label className={"btn " + (files.length ? "btn-secondary" : "btn-primary") + " upload-trigger"+(busyKind === item.kind ? " busy" : "")}>
                {busyKind === item.kind ? "Uploading…" : files.length ? "Replace / add file" : "Choose file"}
                <input
                  type="file"
                  aria-label={`Choose file for ${item.label}`}
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.heic"
                  disabled={busyKind !== null}
                  onChange={(event) => void onUpload(item.kind, event)}
                  className="file-input-hidden"
                />
              </label>
            </div>
          </section>
        );
      })}

      <div className={(requiredComplete ? "ok" : "status-panel")+" section-spaced"}>
        {requiredComplete
          ? "Your documents are uploaded. Next, invite your references."
          : "Complete the required uploads above. You can leave and return later; uploaded files remain attached to your credential file."}
      </div>

      <div className="actions">
        {requiredComplete && <Link className="btn btn-primary" to="/me/references">Continue to references →</Link>}
        <Link className="btn btn-secondary" to="/me">Return to my pathway</Link>
      </div>
    </div>
  );
}
