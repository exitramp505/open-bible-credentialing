import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const tokens = read("apps/web/src/cmc-design-tokens.css");
const css = read("apps/web/src/styles.css");
const app = read("apps/web/src/App.tsx");
const entry = read("apps/web/src/main.tsx");
const guide = read("docs/ui-design-system.md");

function luminance(hex) {
  const rgb = [1,3,5].map((offset) => parseInt(hex.slice(offset,offset + 2),16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a,b) {
  const l1=luminance(a),l2=luminance(b);
  return (Math.max(l1,l2) + .05) / (Math.min(l1,l2) + .05);
}

test("CMC Pathway is the documented source of truth for cross-platform design", () => {
  assert.match(guide,/CMC Pathway STYLE-GUIDE\.md/);
  assert.match(guide,/shared design language/);
  assert.match(guide,/warm sand \+ slate \+ amber \+ calm progress accents/);
  assert.match(tokens,/Canonical source: exitramp505\/CMC-Pathway/);
  assert.match(entry,/import "\.\/cmc-design-tokens\.css";\s*import "\.\/styles\.css";/);
});

test("Credentialing keeps CMC's structure, replacing mint with neutral stone plus forest-green success", () => {
  const expected = {
    "--cmcInk":"#151616", "--cmcSlate":"#293d48", "--cmcSlate2":"#20323b",
    "--cmcSand":"#fbf0de", "--cmcPaper":"#fffaf1",
    "--cmcEmber":"#ea9f43", "--cmcEmberText":"#935312",
    "--cmcSage":"#b7a78a", "--cmcSageText":"#51493c",
    "--cmcTextMuted":"#607078",
    "--cmcRadiusControl":"13px", "--cmcRadiusCard":"24px",
    "--cmcRadiusHero":"32px", "--cmcTouchTarget":"44px"
  };
  for (const [variable,value] of Object.entries(expected)) {
    assert.ok(tokens.includes(variable + ": " + value + ";"),variable + " must align with CMC");
  }
  assert.match(css,/--obe-navy: var\(--cmcSlate\);/);
  assert.match(css,/--obe-gold: var\(--cmcEmber\);/);
  assert.match(css,/--obe-gold-text: var\(--cmcEmberText\);/);
  assert.match(css,/--obe-sage: var\(--cmcSage\);/);
  assert.match(css,/--obe-complete: #356441;/);
  assert.match(css,/--obe-complete-soft: #f0f3e9;/);
  assert.match(css,/--obe-complete-border: #b8cbb2;/);
  assert.match(css,/--obe-ok: var\(--obe-complete\);/);
  assert.doesNotMatch(tokens,/#4da79c|#236f68/i);
  assert.match(guide,/forest green for genuine completion and success/);
});

test("Credentialing inherits CMC typography and spacing rather than inventing new scales", () => {
  const exact = {
    "--cmc-type-micro":"10px", "--cmc-type-label":"12px",
    "--cmc-type-caption":"13px", "--cmc-type-body-sm":"14px",
    "--cmc-type-body":"16px", "--cmc-type-body-lg":"18px",
    "--cmc-type-title-sm":"21px", "--cmc-type-title":"25px",
    "--cmc-type-section":"34px", "--cmc-space-4":"16px", "--cmc-space-5":"24px"
  };
  for (const [name,value] of Object.entries(exact)) assert.ok(tokens.includes(name + ": " + value + ";"));
  assert.match(css,/--obe-type-body: var\(--cmc-type-body\);/);
  assert.match(css,/--obe-space-5: var\(--cmc-space-5\);/);
  assert.match(css,/font-family: Montserrat/);
  assert.match(css,/font-size: var\(--obe-type-body\);/);
});

test("Amber actions and forest-green completion indicators satisfy text contrast", () => {
  assert.ok(contrast("#151616","#ea9f43") >= 4.5);
  assert.ok(contrast("#151616","#b7a78a") >= 4.5);
  assert.ok(contrast("#356441","#f0f3e9") >= 4.5);
  assert.ok(contrast("#fffaf1","#356441") >= 4.5);
  assert.ok(contrast("#b9d5aa","#293d48") >= 4.5);
  assert.ok(contrast("#935312","#fbf0de") >= 4.5);
  assert.match(css,/\.btn-primary\s*\{\s*background: var\(--cmcEmber\);\s*color: var\(--cmcInk\);/);
  assert.match(css,/\.btn-primary:not\(:disabled\):is\(:hover, :focus-visible\)/);
  assert.match(css,/\.applicant-next-card\s*\{[\s\S]*?background: var\(--cmcSlate\)/);
  assert.match(css,/\.credential-task\.complete \.credential-task-number\s*\{\s*background: var\(--obe-complete\);\s*color: var\(--obe-paper\);/);
  assert.doesNotMatch(css,/\.btn-primary\s*\{[^}]*background: var\(--obe-navy\)/);
});

test("shared header and routed pages have skip-navigation, visible focus and CMC tap targets", () => {
  assert.match(app,/className="skip-link" href="#main-content"/);
  assert.match(app,/id="main-content" className="site-content" tabIndex=\{-1\}/);
  assert.match(app,/aria-label="Main navigation"/);
  assert.ok(app.indexOf('className="skip-link"') < app.indexOf('className="topbar"'));
  assert.match(css,/\.skip-link:focus-visible/);
  assert.match(css,/\.nav a, \.nav button\.link, button\.link\s*\{[\s\S]*?min-height: var\(--obe-touch-target\);/);
  assert.match(css,/\.btn:focus-visible,[\s\S]*?outline: var\(--obe-focus-ring\);/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);
});

test("one shared surface language flows across applicant, public and staff roles", () => {
  assert.match(css,/\.card\s*\{\s*background: var\(--obe-paper\);/);
  assert.match(css,/\.surface\s*\{[\s\S]*?background: var\(--obe-paper\);/);
  assert.match(css,/\.applicant-next-card\s*\{[\s\S]*?border-radius: var\(--obe-radius-card\);/);
  assert.match(css,/\.credentialing-phase-label\s*\{[\s\S]*?font-size: var\(--obe-type-label\);/);
  assert.match(css,/input, select, textarea\s*\{[\s\S]*?font-size: var\(--obe-type-body\);/);
  assert.match(css,/\.card\s*\{[\s\S]*?border-radius: var\(--obe-radius-card\);/);
});
