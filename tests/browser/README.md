# Applicant browser regression check

This suite uses the actual production React bundle with synthetic applicant data.
Every Supabase and `/api/` call is intercepted; other outbound requests are blocked
except the Google font stylesheet/font files. It never starts a doctrine attempt
or sends a real message. Submit and expiry assertions operate only on fixtures.

Build and serve the isolated fixture configuration:

```sh
VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=fixture-key npm run build
npm run preview -- --host 127.0.0.1
```

In another terminal, run `node tests/browser/applicant-experience.mjs` after
installing Playwright's Chromium (`npx playwright install chromium`). An existing
Chromium browser can be supplied with `QA_BROWSER_EXECUTABLE=/absolute/path`.
The test writes screenshots and results into ignored `tests/browser/artifacts/`.

Coverage: fifteen applicant states plus public and staff comparison screens at 320, 390, 430, 768, 820, 1024 and 1440 pixels;
no applicant/public document overflow; no page errors; autosave across section navigation; incomplete
submission blocked; successful fixture submission; server-deadline expiry from
final review; keyboard skip link; settings at 200% zoom. Unit tests separately
verify all 29 assessment items retain their original identity and order.

For a Netlify preview, set `QA_BASE_URL` and `QA_SUPABASE_REF` to its public URL and
public Supabase project reference. Do not use this harness with real session tokens.
Rebuild normally before deployment; never publish the fixture-configured build.

The unchanged staff list has an existing 320px overflow; its screenshot is retained
for comparison but is outside the applicant no-overflow assertion.

## Isolated dashboard review

Run `npx vite --config tests/browser/dashboard-fixture/vite.config.mjs` and open
`http://127.0.0.1:5173/` in a browser. This renders the actual dashboard with its
production styles and synthetic data, replacing the dashboard's data adapters.
No account or backend credentials are needed. `/?state=background` exercises the
background-check shortcut. The fixture seeds a stale expanded-category preference
so refresh/return checks exercise the regression. Its step destinations are review
placeholders, and submitting a background check throws instead of writing data.

Review at 320, 390, 768 and desktop widths; use keyboard Space/Enter on category
buttons, check focus stays in place, and check Tab skips collapsed lesson links.
Open a completed lesson, return, and verify its category defaults to collapsed.
Collapse Information & Forms in the background fixture, then use View instructions;
the category and details must open and the summary must receive keyboard focus.
