import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { inviteExpiry, inviteStatus, pathwayInviteMessage } from "../packages/shared/invites.js";

test("open invites expire after the deadline", () => {
  const open = inviteStatus({
    inviteToken: "abc",
    inviteExpiresAt: inviteExpiry(Date.now() + 60_000),
    applicantUserId: null
  });
  const expired = inviteStatus({
    inviteToken: "abc",
    inviteExpiresAt: new Date(Date.now() - 1000).toISOString(),
    applicantUserId: null
  });
  const claimed = inviteStatus({
    inviteToken: "abc",
    inviteExpiresAt: inviteExpiry(),
    applicantUserId: "user-1"
  });
  assert.equal(open, "open");
  assert.equal(expired, "expired");
  assert.equal(claimed, "claimed");
});

test("invite email tells them not to start a new form", () => {
  const message = pathwayInviteMessage({
    firstName: "Jordan",
    regionName: "Open Bible East",
    inviteUrl: "http://localhost:5175/invite/token",
    replyEmail: "credentials@openbibleeast.org"
  });
  assert.match(message.subject, /invited/i);
  assert.match(message.text, /do not start a new Getting Acquainted form/i);
  assert.match(message.text, /http:\/\/localhost:5175\/invite\/token/);
});


test("secure applicant invitations create confirmed accounts server-side without a second confirmation loop", () => {
  const liveApplicant = fs.readFileSync(new URL("../apps/web/src/lib/liveApplicant.ts", import.meta.url), "utf8");
  const functionSource = fs.readFileSync(new URL("../netlify/functions/applicant-invite-signup.js", import.meta.url), "utf8");

  assert.match(liveApplicant, /\/api\/applicant-invite-signup/);
  assert.doesNotMatch(liveApplicant, /auth\.signUp\(/);
  assert.match(functionSource, /token_hash/);
  assert.match(functionSource, /workflow_state/);
  assert.match(functionSource, /email_confirm:\s*true/);
  assert.match(functionSource, /normalizedEmail\(invite\.email\) !== email/);
});
