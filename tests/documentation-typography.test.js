import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");

const readme=read("README.md");
const productGuide=read("docs/current-product-guide.md");
const uiGuide=read("docs/ui-design-system.md");
const architecture=read("docs/architecture.md");
const styles=read("apps/web/src/styles.css");
const committeeCss=read("apps/web/src/staff/interview-committee.css");
const packetCss=read("apps/web/src/staff/interview-packet.css");

test("repository points maintainers to current product continuity docs",()=>{
  assert.match(readme,/docs\/current-product-guide\.md/);
  assert.match(readme,/docs\/ui-design-system\.md/);
  assert.match(productGuide,/Source-of-truth hierarchy/);
  assert.match(productGuide,/Deployment rule/);
  assert.match(productGuide,/National Credentialing Committee Admin/);
  assert.match(productGuide,/Applicant-side Pathwright reference/);
  assert.match(uiGuide,/Typography/);
  assert.match(architecture,/Historical baseline/);
});

test("normal UI typography uses shared semantic tokens",()=>{
  for(const token of [
    "--obe-type-micro",
    "--obe-type-label",
    "--obe-type-caption",
    "--obe-type-body-sm",
    "--obe-type-body",
    "--obe-type-body-lg",
    "--obe-type-title-sm",
    "--obe-type-title",
    "--obe-type-section",
    "--obe-type-page"
  ]) assert.match(styles,new RegExp(token.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));

  assert.doesNotMatch(styles,/font-size:\s*\d+px/);
  assert.doesNotMatch(committeeCss,/font-size:\s*\d+px/);

  const packetScreenCss=packetCss.split("@media print")[0];
  assert.doesNotMatch(packetScreenCss,/font-size:\s*\d+px/);
});

test("print packet remains allowed to use print-specific point sizes",()=>{
  assert.match(packetCss,/@media print/);
  assert.match(packetCss,/font-size:\s*\d+pt/);
});
