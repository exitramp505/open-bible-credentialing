import { test } from "node:test";
import assert from "node:assert/strict";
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
