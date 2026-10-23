import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { publicPathwayTitle } from "../packages/shared/public-labels.js";

const read = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("candidate-facing titles hide internal form numbers without changing normal titles", () => {
  assert.equal(publicPathwayTitle("4.0 Doctrine Assessment"), "Doctrine Assessment");
  assert.equal(publicPathwayTitle("4.0. Doctrine Assessment"), "Doctrine Assessment");
  assert.equal(publicPathwayTitle("2.1 — Ministerial Application"), "Ministerial Application");
  assert.equal(publicPathwayTitle("1. Getting Acquainted"), "Getting Acquainted");
  assert.equal(publicPathwayTitle("Part 1: Who We Are"), "Part 1: Who We Are");
  assert.equal(publicPathwayTitle("2026 Orientation"), "2026 Orientation");
  assert.equal(publicPathwayTitle("21 objective questions"), "21 objective questions");
});

test("candidate pages omit internal form numbers in headings, cards and navigation", () => {
  const doctrine = read("apps/web/src/applicant/DoctrineAssessment.tsx");
  const pathway = read("apps/web/src/applicant/LivePathwayStep.tsx");
  const home = read("apps/web/src/applicant/LiveApplicantHome.tsx");
  assert.doesNotMatch(doctrine, /4\.0 Doctrine Assessment/);
  assert.match(doctrine, /publicPathwayTitle\(context\.assessment\.title\)/);
  assert.match(pathway, /publicPathwayTitle\(step\.title\)/);
  assert.match(pathway, /publicPathwayTitle\(section\.title\)/);
  assert.match(pathway, /publicPathwayTitle\(item\.title\)/);
  assert.match(home, /publicPathwayTitle\(nextAction\?\.title/);
  assert.match(home, /publicPathwayTitle\(step\.title\)/);
});

test("previews direct applicants to the live site without exposing server credentials", () => {
  const doctrine = read("apps/web/src/applicant/DoctrineAssessment.tsx");
  const backend = read("netlify/functions/doctrine-action.js");
  assert.match(doctrine, /const previewHost = .*netlify/);
  assert.match(doctrine, /href=\{LIVE_DOCTRINE_URL\}/);
  assert.match(doctrine, /if \(previewHost\) return/);
  assert.match(backend, /context\.deploy\.context !== "production"/);
  assert.match(backend, /return json\(409/);
});
