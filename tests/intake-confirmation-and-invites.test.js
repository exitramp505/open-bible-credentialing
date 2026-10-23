import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import inviteHandler from "../netlify/functions/send-invite.js";

const source = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("a visitor cannot use the invitation email endpoint", async () => {
  const post = await inviteHandler(new Request("https://example.org/api/send-invite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to: "anyone@example.org", subject: "Unsafe", text: "Do not send" })
  }));
  assert.equal(post.status, 401);
  const get = await inviteHandler(new Request("https://example.org/api/send-invite", { method: "GET" }));
  assert.equal(get.status, 401);
});

test("invitation delivery is scoped to a valid applicant and a current unclaimed link", () => {
  const code = source("netlify/functions/send-invite.js");
  assert.match(code, /requireUser\(request\)/);
  assert.match(code, /current_staff_context/);
  assert.match(code, /current_staff_applicant/);
  assert.match(code, /allowedToInvite/);
  assert.match(code, /application_invites/);
  assert.match(code, /token_hash/);
  assert.match(code, /consumed_at/);
  assert.match(code, /reply_to: \[replyTo\]/);
  assert.doesNotMatch(code, /body\.to\b/);
  assert.doesNotMatch(code, /body\.fromEmail\b/);
});

test("applicant confirmation does not expose staff-only warnings, numbers or buttons", () => {
  const confirmation = source("apps/web/src/public-intake/ThankYou.tsx");
  assert.match(confirmation, /What happens next\?/);
  assert.match(confirmation, /resources\/training-materials\/we-believe/);
  assert.doesNotMatch(confirmation, /additionalRedReviewRequired|displayId|Application\s*number/);
  assert.doesNotMatch(confirmation, /btn-primary|btn-secondary/);
});

test("the completed intake form starts with applicant contact and never guesses a district", () => {
  const staff = source("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(staff, /<ResponseSection title="Applicant contact">/);
  assert.match(staff, /new Set\(initialStep\?\[initialStep\]:\[\]\)/);
  assert.match(staff, /setDistrictId\(next\.districtId\|\|""\)/);
  assert.doesNotMatch(staff, /next\.districtOptions\[0\]/);
});

test("regional staff do not replace a valid invitation while email is unavailable", () => {
  const staff = source("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(staff, /checkLiveInviteDelivery\(\)/);
  assert.match(staff, /if\(!ready\.ready\)/);
  assert.match(staff, /email was not sent/i);
});

test("public intake receipt does not expose credentialing decision details", () => {
  const submit = source("netlify/functions/submit-getting-acquainted.js");
  assert.match(submit, /return json\(\{ received: true \}, 201\)/);
  assert.doesNotMatch(submit, /return json\(record, 201\)/);
});

test("both invitation paths send the application ID and token to the protected endpoint", () => {
  const staff = source("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const calls = [...staff.matchAll(/sendLiveApplicantInvite\(\{([^}]+)\}\)/g)];
  assert.equal(calls.length, 2, "approval and resend must use the same secure request shape");
  for (const [, args] of calls) {
    assert.match(args, /applicationId:detail\.applicationId/);
    assert.match(args, /token:result\.inviteToken/);
    assert.doesNotMatch(args, /\b(email|applicantName|regionName)\s*:/);
  }
});

test("invitation messages and the copyable link appear only inside account activation", () => {
  const staff = source("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const accountStart = staff.indexOf("const accountBody=");
  const timelineStart = staff.indexOf("return <AttentionTaskContext.Provider");
  assert.ok(accountStart >= 0 && timelineStart > accountStart);
  const accountBody = staff.slice(accountStart, timelineStart);
  const timelineRoot = staff.slice(timelineStart);
  assert.match(accountBody, /inviteFeedback&&/);
  assert.match(accountBody, /inviteUrl&&/);
  assert.match(accountBody, /credential-invite-link/);
  assert.match(timelineRoot, /\{accountBody\}<\/Task>/);
  assert.doesNotMatch(timelineRoot, /\{inviteUrl&&/);
  assert.doesNotMatch(timelineRoot, /\{inviteFeedback&&/);
});

test("resend failure is explained in its own task rather than as a global banner", () => {
  const staff = source("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  const start = staff.indexOf("async function resendInvite()");
  const end = staff.indexOf("const answers=", start);
  const resend = staff.slice(start, end);
  assert.match(resend, /checkLiveInviteDelivery\(\)/);
  assert.match(resend, /sendLiveApplicantInvite\(\{applicationId:detail\.applicationId,token:result\.inviteToken\}\)/);
  assert.match(resend, /setInviteFeedback\(\{type:"error"/);
  assert.doesNotMatch(resend, /setError\((?!""\))/);
});
