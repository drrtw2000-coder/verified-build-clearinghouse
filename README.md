# Zero-Upfront Verified Build Clearinghouse

Static public page for the Seed Tools request-first offer: we build and test a small bespoke build in a sandbox first at **$0 upfront**, you review a live testable artifact and verification receipt against written acceptance criteria, and you pay the unlock price only if you accept.

Canonical page: https://drrtw2000-coder.github.io/verified-build-clearinghouse/

## Files

- `index.html` - the public page. No JavaScript / no executable scripts; the only script element is one inert JSON-LD `WebPage` + `Service` metadata block in the head. Head metadata includes `<link rel="canonical">`, matching `og:url`, and a head sitemap link to `sitemap.xml`. No external fonts, images, stylesheets, analytics, cookies, or network requests on load.
- `site.css` - the single local stylesheet.
- `robots.txt` - allows crawling and references the canonical sitemap.
- `sitemap.xml` - lists only the canonical clearinghouse URL.
- `llms.txt` - plain-text one-screen summary of the offer, flow, intake and honest limits.
- `.github/ISSUE_TEMPLATE/config.yml` - issue UI config for this repo only: blank issues are disabled and contact links redirect to the real prefilled request form and tracker on nonpagebench-store (no second request form).
- `specimen-249.html` - worked internal $249 specimen page (Webhook HMAC Verifier): clearly labelled NOT A CLIENT ORDER; intake brief, acceptance checks, verbatim 12/12 test receipt, SHA-256 manifest, zero-upfront sequence and honest limits. Head declares canonical/OG/Twitter metadata and one inert JSON-LD `WebPage` + `CreativeWork` block (no offers, prices, reviews, ratings, awards, or checkout links; no executable scripts).
- `specimen-manifest.json` - file hashes, byte sizes, test summary and ZIP hash for the specimen.
- `webhook-hmac-verifier-specimen-1.0.0.zip` - downloadable 8,739-byte specimen ZIP.
- `verify.mjs` - zero-dependency public self-check (Node 18+). Run `node verify.mjs` from this folder.
- `.nojekyll` - tells GitHub Pages to serve the files as-is.

## Request-first and checkout status

Requests happen through the public GitHub issue tracker at https://github.com/drrtw2000-coder/nonpagebench-store/issues (the page includes a prefilled new-issue link). Do not post passwords, API keys, tokens, `.env` values, or private code in a public issue.

There is no public checkout link or buy button on this page. Private Polar products exist for all three unlocks ($249, $299 and $499), and each private checkout link is sent only after written acceptance of the sandbox against agreed criteria. A Polar checkout link is issued only after the sandbox is accepted.

No requests, orders, reviews, or customers are claimed. No guarantee of outcomes, income, or security is made; this is not a security certification or audit. No outcome or income promises are made. n8n, Cloudflare, Polar, and GitHub are trademarks of their respective owners; no affiliation or endorsement.
