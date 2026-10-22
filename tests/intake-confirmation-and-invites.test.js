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
  assert.match(staff, /<h3>Applicant contact<\/h3>/);
  assert.match(staff, /new Set\(initialStep\?\["ga",initialStep\]:\["ga"\]\)/);
  assert.match(staff, /setDistrictId\(next\.districtId\|\|""\)/);
  assert.doesNotMatch(staff, /next\.districtOptions\[0\]/);
});

test("regional staff do not replace a valid invitation while email is unavailable", () => {
  const staff = source("apps/web/src/staff/ApplicantCredentialingTimeline.tsx");
  assert.match(staff, /checkLiveInviteDelivery\(\)/);
  assert.match(staff, /if\(!ready\.ready\)/);
  assert.match(staff, /email was NOT sent/);
});

test("public intake receipt does not expose credentialing decision details", () => {
  const submit = source("netlify/functions/submit-getting-acquainted.js");
  assert.match(submit, /return json\(\{ received: true \}, 201\)/);
  assert.doesNotMatch(submit, /return json\(record, 201\)/);
});
