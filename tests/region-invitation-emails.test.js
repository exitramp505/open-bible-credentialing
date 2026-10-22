import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEFAULT_INVITATION_SUBJECT,
  DEFAULT_INVITATION_BODY,
  pathwayInviteMessage,
  templateUnknownVariables
} from "../packages/shared/invites.js";

const source = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("applicant welcome has a professional HTML design, text version, and a secure fixed CTA", () => {
  const url = "https://credentialing.example.org/invite/secure-token";
  const message = pathwayInviteMessage({
    firstName: "Jordan", regionName: "East Region", replyEmail: "team@example.org", inviteUrl: url
  });
  assert.match(message.subject, /invited/i);
  assert.match(message.text, /Jordan/);
  assert.match(message.text, /East Region/);
  assert.match(message.text, /do not start a new Getting Acquainted form/i);
  assert.match(message.html, /Welcome to your credentialing pathway/i);
  assert.match(message.html, /Begin My Credentialing Pathway/);
  assert.match(message.html, /href="https:\/\/credentialing.example.org\/invite\/secure-token"/);
  assert.match(message.html, /14 days/);
});

test("per-region subject/body edits work while the secure button stays server generated", () => {
  const url = "https://credentialing.example.org/invite/private";
  const message = pathwayInviteMessage({
    firstName: "Alex",
    regionName: "Pacific Region",
    replyEmail: "office@example.org",
    inviteUrl: url,
    subjectTemplate: "Welcome {firstName} to {regionName}",
    bodyTemplate: "Hello {firstName}, we are glad to welcome you to {regionName}. Reply to {replyEmail}."
  });
  assert.equal(message.subject, "Welcome Alex to Pacific Region");
  assert.match(message.text, /office@example\.org/);
  assert.match(message.text, /credentialing.example.org\/invite\/private/);
  assert.match(message.html, /Begin My Credentialing Pathway/);
});

test("region-entered email copy is HTML-escaped", () => {
  const message = pathwayInviteMessage({
    firstName: 'J<ordan>',
    regionName: "East <Region>",
    replyEmail: "help@example.org",
    inviteUrl: "https://example.org/invite/token",
    bodyTemplate: "Hello {firstName}, <script>alert('bad')</script>."
  });
  assert.doesNotMatch(message.html, /<script>/);
  assert.match(message.html, /&lt;script&gt;/);
  assert.match(message.html, /J&lt;ordan&gt;/);
  assert.match(message.html, /East &lt;Region&gt;/);
});

test("the email editor accepts documented placeholders only", () => {
  assert.deepEqual(templateUnknownVariables(DEFAULT_INVITATION_SUBJECT, DEFAULT_INVITATION_BODY), []);
  assert.deepEqual(templateUnknownVariables("Hi {firstName} {unknown}", "{replyEmail} {evil}"), ["unknown", "evil"]);
});

test("Region invitation settings are scoped and never grant direct browser table access", () => {
  const migration = source("supabase/migrations/0068_region_editable_invitation_emails.sql");
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on table public\.region_email_templates from public, anon, authenticated/);
  assert.match(migration, /app_private\.user_has_role\('credentialing_manager',p_region_id\)/);
  assert.match(migration, /app_private\.user_has_role\('regional_administrator',p_region_id\)/);
  assert.match(migration, /app_private\.user_has_role\('red',p_region_id\)/);
  assert.match(migration, /Active staff account required/);
  assert.match(migration, /region_invitation_template_updated/);
  const functionSource = source("netlify/functions/send-invite.js");
  assert.match(functionSource, /\.from\("region_email_templates"\)/);
  assert.match(functionSource, /\.eq\("region_id", file.regionId\)/);
  assert.match(functionSource, /html: message\.html/);
  assert.doesNotMatch(functionSource, /body\.subjectTemplate|body\.bodyTemplate/);
});

test("the email editor is in regional staff settings, and explains Auth email separation", () => {
  const settings = source("apps/web/src/staff/StaffSettings.tsx");
  const editor = source("apps/web/src/staff/RegionalInvitationEmailSettings.tsx");
  assert.match(settings, /emails:\{label:"Welcome emails"/);
  assert.match(settings, /regional_administrator/);
  assert.match(editor, /Restore default wording/);
  assert.match(editor, /Supabase Authentication/);
  assert.match(editor, /getStaffInvitationTemplates\(\)/);
  assert.match(editor, /saveStaffInvitationTemplate\(/);
});
