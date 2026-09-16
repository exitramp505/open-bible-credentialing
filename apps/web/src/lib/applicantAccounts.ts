const KEY = "obe-credentialing-applicant-accounts-v1";

export type ApplicantAccount = {
  id: string;
  email: string;
  name: string;
  password: string;
  applicationId: string;
  regionCode: string | null;
  createdAt: string;
};

function load(): ApplicantAccount[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ApplicantAccount[]) : [];
  } catch {
    return [];
  }
}

function save(rows: ApplicantAccount[]) {
  localStorage.setItem(KEY, JSON.stringify(rows));
}

export function findApplicantAccount(email: string, password?: string) {
  const normalized = email.trim().toLowerCase();
  const row = load().find((item) => item.email === normalized);
  if (!row) return undefined;
  if (password !== undefined && row.password !== password) return undefined;
  return row;
}

export function findApplicantAccountByApplication(applicationId: string) {
  return load().find((item) => item.applicationId === applicationId);
}

export function createApplicantAccount(input: {
  email: string;
  name: string;
  password: string;
  applicationId: string;
  regionCode: string | null;
}): ApplicantAccount {
  const email = input.email.trim().toLowerCase();
  const password = input.password.trim();
  const name = input.name.trim();
  if (!email || !name) throw new Error("Name and email are required.");
  if (password.length < 8) throw new Error("Use a password of at least 8 characters.");
  const rows = load();
  if (rows.some((item) => item.email === email)) {
    throw new Error("That email already has an applicant account. Sign in instead.");
  }
  if (rows.some((item) => item.applicationId === input.applicationId)) {
    throw new Error("This file already has an account. Sign in with the email from your invite.");
  }
  const account: ApplicantAccount = {
    id: crypto.randomUUID(),
    email,
    name,
    password,
    applicationId: input.applicationId,
    regionCode: input.regionCode,
    createdAt: new Date().toISOString()
  };
  rows.push(account);
  save(rows);
  return account;
}
