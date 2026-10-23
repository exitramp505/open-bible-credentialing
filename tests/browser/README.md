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
