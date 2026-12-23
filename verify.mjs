#!/usr/bin/env node
/**
 * Self-check for the Zero-Upfront Verified Build Clearinghouse page.
 * Usage (from this folder): node verify.mjs
 * Exits 0 when every check passes, 1 otherwise. No dependencies, no network.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, name), 'utf8');

let passCount = 0;
let failCount = 0;
const pass = (msg) => { passCount += 1; console.log(`PASS  ${msg}`); };
const fail = (msg) => { failCount += 1; console.log(`FAIL  ${msg}`); };
const check = (cond, ok, bad) => (cond ? pass(ok) : fail(bad));

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const ISSUES_URL = 'https://github.com/drrtw2000-coder/nonpagebench-store/issues';
const ISSUE_NEW_BASE = 'https://github.com/drrtw2000-coder/nonpagebench-store/issues/new';
const POLAR_HOST = 'polar' + '.sh';
const POLAR_CLIENT_MARK = 'polar' + '_cl_';
const MAILTO_MARK = 'mail' + 'to:';
const POLAR_OR_MAIL_RE = new RegExp(`${POLAR_HOST.replace('.', '\\.')}|${POLAR_CLIENT_MARK}|${MAILTO_MARK}|data-checkout`, 'i');

const TITLE = '[Verified build request] (replace with short spec name)';
const BODY = [
  'Public request - do not include passwords, API keys, tokens, .env values, or private code.',
  '',
  '1. Target tool / spec (what should exist when it works):',
  '2. Deadline (date + timezone) and hard constraints:',
  '3. Repo or URL (public link only; no passwords, tokens, or .env values):',
  '4. GitHub handle (for the private handoff after acceptance):',
  '5. Acceptance check (how you will judge the sandbox artifact and receipt):',
  '',
  'I understand this issue is public, that a private handoff is arranged only after the sandbox is accepted, and that no payment is due unless I accept the result.'
].join('\n');
const EXPECTED_ISSUE_URL = `${ISSUE_NEW_BASE}?title=${encodeURIComponent(TITLE)}&body=${encodeURIComponent(BODY)}`;
const APPROVED_EXTERNAL_URLS = new Set([EXPECTED_ISSUE_URL, ISSUES_URL]);

const HYPE_TERMS = [
  'guaranteed', 'guarantee', '10x', 'testimonial', 'testimonials', 'trusted by', 'best-seller',
  'best seller', 'bestseller', 'risk-free', 'money-back', 'limited time', 'act now', 'hurry',
  'only today', 'passive income', 'get rich', 'proven results', '100% safe', 'must-have',
  'no-brainer', 'selling fast', 'almost gone', 'join thousands', 'loved by', '5-star', 'five-star'
];
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const LEAK_PATTERNS = [
  ['absolute local repo path', new RegExp('D:' + '\\\\' + 'repos', 'i')],
  ['temp path marker', new RegExp('\\.' + 'tmp' + '(?:[\\\\/]|$)', 'i')],
  ['owner env prefix', new RegExp('OWNER' + '_', 'i')],
  ['state file name', new RegExp('STATE' + '\\.' + 'json', 'i')],
  ['journal file name', new RegExp('JOURNAL' + '\\.' + 'md', 'i')]
];

function brandOnlyInIssueRepo(text) {
  if (/\bpage\s+bench\b/i.test(text)) return false;
  const re = new RegExp('page' + 'bench', 'gi');
  let m;
  while ((m = re.exec(text)) !== null) {
    const before = text.slice(Math.max(0, m.index - 3), m.index).toLowerCase();
    const after = text[m.index + m[0].length] || '';
    if (before !== 'non' || after !== '-') return false;
  }
  return true;
}

function parseAttrs(attrText) {
  const attrs = {};
  const cleaned = attrText.replace(/\/\s*$/, ' ');
  const re = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
    attrs[key] = val;
  }
  return attrs;
}

function decodeAttr(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function decodeEntities(text) {
  return text
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function parseTags(html) {
  const tags = [];
  const errors = [];
  const noComments = html.replace(/<!--[\s\S]*?-->/g, '');
  const source = noComments
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script data-placeholder="1"></script>')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style data-placeholder="1"></style>');
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*)>/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = parseAttrs(m[3]);
    const selfClosing = /\/\s*$/.test(m[3]);
    if (closing) {
      if (stack.length === 0) {
        errors.push(`unexpected closing </${name}>`);
      } else {
        const open = stack.pop();
        if (open !== name) errors.push(`mismatched </${name}> (expected </${open}>)`);
      }
    } else {
      tags.push({ name, attrs, closing: false });
      if (!VOID_TAGS.has(name) && !selfClosing) stack.push(name);
    }
  }
  while (stack.length) errors.push(`unclosed <${stack.pop()}>`);
  return { tags, errors };
}

console.log('Verified build clearinghouse — self-check\n');

// --- Files exist -----------------------------------------------------------
const ownerDocs = existsSync(join(root, 'OFFER_COPY.md'));
const requiredFiles = ['index.html', 'site.css', 'README.md', 'verify.mjs'];
requiredFiles.push(ownerDocs ? 'OFFER_COPY.md' : '.nojekyll');
for (const f of requiredFiles) {
  check(existsSync(join(root, f)), `file exists: ${f}`, `missing required file: ${f}`);
}
let html = '';
let css = '';
let readme = '';
let offer = '';
try {
  html = read('index.html');
  css = read('site.css');
  readme = read('README.md');
  if (ownerDocs) offer = read('OFFER_COPY.md');
} catch (err) {
  fail(`could not read core files: ${err.message}`);
  process.exit(1);
}

// --- Invisible / control characters ---------------------------------------
const docs = { 'index.html': html, 'site.css': css, 'README.md': readme };
if (ownerDocs) docs['OFFER_COPY.md'] = offer;
for (const [name, text] of Object.entries(docs)) {
  check(!INVISIBLE.test(text), `${name} contains no invisible formatting characters`, `${name} contains invisible formatting characters`);
}

// --- Forbidden brand, owner-only markers and hype words -------------------
for (const [name, text] of Object.entries(docs)) {
  check(brandOnlyInIssueRepo(text), `${name} mentions the shelved brand only inside nonpagebench-store URLs`, `${name} contains a standalone shelved brand reference`);
}
for (const [name, text] of Object.entries(docs)) {
  const low = text.toLowerCase();
  const found = HYPE_TERMS.filter((term) => low.includes(term));
  check(found.length === 0, `${name} has no banned sales-hype terms`, `${name} contains banned sales-hype terms: ${found.join(', ')}`);
}
for (const [name, text] of Object.entries(docs)) {
  const leaks = LEAK_PATTERNS.filter(([, re]) => re.test(text)).map(([label]) => label);
  check(leaks.length === 0, `${name} has no owner-only path/file markers`, `${name} contains owner-only markers: ${leaks.join(', ')}`);
}

// --- No fake checkout links, email addresses, or scripts anywhere ---------
for (const [name, text] of Object.entries(docs)) {
  const low = text.toLowerCase();
  check(!low.includes(POLAR_HOST) && !low.includes(POLAR_CLIENT_MARK) && !low.includes(MAILTO_MARK),
    `${name} contains no Polar checkout URLs, Polar client IDs, or mailto links`,
    `${name} contains a Polar checkout URL/client ID or mailto link`);
  check(!EMAIL_RE.test(text), `${name} contains no email address`, `${name} contains an email-like address`);
}
if (ownerDocs) {
  check(!/https?:\/\//i.test(offer), 'OFFER_COPY.md has no hard-coded URLs (uses <PAGE_URL> only)', 'OFFER_COPY.md contains a hard-coded http(s) URL');
}

// --- HTML structure -------------------------------------------------------
check(/^<!DOCTYPE html>/i.test(html.trim()), 'index.html starts with <!DOCTYPE html>', 'index.html is missing <!DOCTYPE html>');
check(/<html\b[^>]*\blang="en"/i.test(html), '<html lang="en"> present', 'missing lang="en" on <html>');
check(/<meta\b[^>]*name="viewport"[^>]*content="width=device-width, initial-scale=1"/i.test(html), 'responsive viewport meta present', 'missing responsive viewport meta');
check(/<meta\b[^>]*name="description"[^>]*content="[^"]{40,}"/i.test(html), 'meta description present', 'missing meta description');
check(/<title>[^<]{5,}<\/title>/i.test(html), 'non-empty <title> present', 'missing or empty <title>');
check(/<link\b[^>]*rel="stylesheet"[^>]*href="site\.css"[^>]*>/i.test(html), 'index.html links local site.css', 'index.html does not link site.css');

// --- Local-only social/meta polish ----------------------------------------
const faviconTag = /<link\b[^>]*rel="icon"[^>]*type="image\/svg\+xml"[^>]*href="(data:image\/svg\+xml,[^"]+)"/i.exec(html);
check(Boolean(faviconTag), 'inline SVG data URI favicon present (no extra icon file)', 'missing inline SVG data URI favicon link');
if (faviconTag) {
  const faviconData = faviconTag[1];
  check(!/https?:\/\//i.test(faviconData), 'favicon data URI contains no unapproved http(s) URL', 'favicon data URI contains an http(s) URL');
  let decodedIcon = '';
  try { decodedIcon = decodeURIComponent(faviconData.replace(/^data:image\/svg\+xml,/, '')); } catch { decodedIcon = ''; }
  check(/^<svg\b/i.test(decodedIcon) && /<\/svg>\s*$/i.test(decodedIcon) && !/<script\b/i.test(decodedIcon) && !/\bhref\s*=/i.test(decodedIcon),
    'favicon data URI decodes to a plain inline SVG with no script or links',
    'favicon data URI is not a plain inline SVG');
}
check(/<meta\b[^>]*property="og:title"[^>]*content="[^"]{5,}"/i.test(html), 'og:title meta present', 'missing og:title meta');
check(/<meta\b[^>]*property="og:description"[^>]*content="[^"]{40,}"/i.test(html), 'og:description meta present', 'missing og:description meta');
check(/<meta\b[^>]*property="og:type"[^>]*content="website"/i.test(html), 'og:type=website meta present', 'missing og:type=website meta');
check(/<meta\b[^>]*property="og:site_name"[^>]*content="Seed Tools"/i.test(html), 'og:site_name meta present', 'missing og:site_name meta');
check(!/<meta\b[^>]*(?:property="og:url"|property="og:image"|name="twitter:image")/i.test(html),
  'no og:url or hosted-image meta tags (page is not hosted yet; no hosted image exists)',
  'og:url, og:image or twitter:image present before a hosted URL/image exists');
check(/<meta\b[^>]*name="twitter:card"[^>]*content="summary"/i.test(html), 'twitter:card=summary meta present', 'missing twitter:card=summary meta');
check(/<meta\b[^>]*name="twitter:title"[^>]*content="[^"]{5,}"/i.test(html), 'twitter:title meta present', 'missing twitter:title meta');
check(/<meta\b[^>]*name="twitter:description"[^>]*content="[^"]{40,}"/i.test(html), 'twitter:description meta present', 'missing twitter:description meta');

const { tags, errors } = parseTags(html);
if (errors.length === 0) pass('HTML tags are balanced and properly nested');
else errors.forEach((e) => fail(`HTML structure: ${e}`));

const ids = new Map();
for (const tag of tags) {
  if (tag.attrs.id !== undefined) {
    if (ids.has(tag.attrs.id)) fail(`duplicate id="${tag.attrs.id}"`);
    else ids.set(tag.attrs.id, tag);
  }
}
check(ids.size > 10, `unique ids collected (${ids.size})`, 'too few ids found');

// Anchor, asset and ARIA references
const localAssets = [];
const badAnchors = [];
const badAria = [];
const externalLinks = [];
const eventHandlers = [];
for (const tag of tags) {
  for (const key of Object.keys(tag.attrs)) {
    if (/^on/i.test(key)) eventHandlers.push(`${tag.name}[${key}]`);
  }
  if (tag.attrs.href !== undefined) {
    const rawHref = tag.attrs.href;
    const href = decodeAttr(rawHref);
    const rel = tag.attrs.rel || '';
    if (rawHref.startsWith('data:') && tag.name === 'link' && tag.attrs.rel === 'icon' && /^data:image\/svg\+xml,/i.test(rawHref)) {
      // Inline favicon data URI; validated by the head metadata checks above.
    } else if (href.startsWith('#')) {
      if (href.length === 1 || !ids.has(href.slice(1))) badAnchors.push(href);
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
      if (
        APPROVED_EXTERNAL_URLS.has(href) &&
        tag.attrs.target === '_blank' &&
        /\bnoopener\b/.test(rel) &&
        /\bnoreferrer\b/.test(rel)
      ) {
        externalLinks.push(href);
      } else {
        badAnchors.push(href);
      }
    } else {
      localAssets.push(href);
    }
  }
  if (tag.attrs.src !== undefined) {
    const src = decodeAttr(tag.attrs.src);
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//')) badAnchors.push(src);
    else localAssets.push(src);
  }
  for (const attr of ['aria-labelledby', 'aria-describedby']) {
    if (tag.attrs[attr]) {
      for (const ref of tag.attrs[attr].trim().split(/\s+/)) {
        if (!ids.has(ref)) badAria.push(`${attr}="${ref}"`);
      }
    }
  }
}
check(eventHandlers.length === 0, 'no inline event-handler attributes', `inline event handlers found: ${eventHandlers.join(', ')}`);
check(badAnchors.length === 0, 'all #anchors resolve and all external links are approved links opened safely', `unresolved or unapproved external links: ${[...new Set(badAnchors)].join(', ')}`);
check(badAria.length === 0, 'all aria-labelledby/aria-describedby references exist', `missing aria references: ${badAria.join(', ')}`);
const externalHrefSet = new Set(externalLinks);
check(
  externalHrefSet.has(EXPECTED_ISSUE_URL) && externalHrefSet.has(ISSUES_URL),
  'approved external links present (prefilled GitHub request + public issue tracker)',
  `missing an approved external link; found: ${[...externalHrefSet].join(', ')}`
);

for (const asset of [...new Set(localAssets)]) {
  const clean = asset.split(/[?#]/)[0];
  check(existsSync(join(root, clean)), `local asset exists: ${clean}`, `missing local asset: ${clean}`);
}
check(localAssets.every((a) => a === 'site.css'), 'the only external-file reference is site.css', `unexpected local asset references: ${localAssets.join(', ')}`);

// Headings and landmarks
const h1s = tags.filter((t) => t.name === 'h1');
const h2s = tags.filter((t) => t.name === 'h2');
check(h1s.length === 1, 'exactly one <h1>', `expected 1 <h1>, found ${h1s.length}`);
check(h2s.length >= 5, `multiple <h2> section headings (${h2s.length})`, 'too few <h2> headings');
check(tags.some((t) => t.name === 'main' && t.attrs.id === 'main') && /class="skip-link"[^>]*href="#main"/.test(html), 'skip link targets <main id="main">', 'missing skip link or main landmark');
check(tags.some((t) => t.name === 'header') && tags.some((t) => t.name === 'nav') && tags.some((t) => t.name === 'footer'), 'header, nav and footer landmarks present', 'missing landmark elements');
check(tags.some((t) => t.name === 'a' && t.attrs.href === '#top' && t.attrs['aria-label']), 'brand home link has aria-label', 'brand link missing aria-label');
check(!tags.some((t) => t.name === 'img'), 'no <img> elements that could load external images', 'unexpected <img> element');
check(tags.some((t) => t.name === 'svg' && t.attrs['aria-hidden'] === 'true'), 'decorative SVG is aria-hidden', 'logo SVG is not exposed safely');

// --- No scripts at all ----------------------------------------------------
check(!/<script\b/i.test(html), 'index.html has zero script elements', 'index.html contains a script element');
check(!/<style\b/i.test(html), 'index.html has no inline <style> block', 'index.html contains an inline style block');

// --- External network / CSS checks ---------------------------------------
let maskedHtml = html;
for (const approved of APPROVED_EXTERNAL_URLS) {
  maskedHtml = maskedHtml.split(approved).join('').split(approved.replace(/&/g, '&amp;')).join('');
}
check(!/https?:\/\//i.test(maskedHtml), 'no unapproved external http(s) URLs in index.html', 'index.html contains an unapproved external http(s) URL');
check(!/(?:href|src)\s*=\s*["']\/\//i.test(maskedHtml), 'no protocol-relative URLs in index.html', 'index.html contains a protocol-relative URL');
check(!/<link\b[^>]*\bhref="https?:/i.test(html), 'no external stylesheet/font/preload links', 'external <link> found');
check(!/style="[^"]*url\(/i.test(html), 'no inline style url() references', 'inline style url() found');

check(!/https?:\/\//i.test(css), 'no external http(s) URLs in site.css', 'site.css contains an external http(s) URL');
check(!/@import/i.test(css), 'no @import in site.css', 'site.css uses @import');
check(!/url\(\s*['"]?(?:https?:)?\/\//i.test(css), 'no external CSS url() in site.css', 'site.css references an external URL');
const cssUrls = [...css.matchAll(/url\(\s*([^)]*?)\s*\)/gi)].map((m) => m[1]);
check(cssUrls.length === 0 || cssUrls.every((u) => /^['"]?data:/i.test(u)), 'all CSS url() values (if any) are data URIs', `unexpected CSS url() values: ${cssUrls.join(', ')}`);
check(!/expression\s*\(|javascript:/i.test(css), 'site.css has no expression() or javascript: payloads', 'site.css contains a suspicious CSS payload');

const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
const cssNoStrings = cssNoComments.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
let depth = 0;
let balanced = true;
for (const ch of cssNoStrings) {
  if (ch === '{') depth += 1;
  else if (ch === '}') { depth -= 1; if (depth < 0) balanced = false; }
}
check(balanced && depth === 0, 'site.css braces are balanced', 'site.css has unbalanced braces');
check(/@media\s*\(max-width:\s*560px\)/.test(css) && /@media\s*\(max-width:\s*980px\)/.test(css), 'site.css includes responsive breakpoints', 'site.css is missing responsive breakpoints');
check(/prefers-reduced-motion/.test(css), 'site.css respects prefers-reduced-motion', 'site.css lacks prefers-reduced-motion handling');
check(/:focus-visible/.test(css), 'site.css provides focus-visible styling', 'site.css lacks focus-visible styling');
for (const cls of ['.offer-grid', '.offer__price', '.docket', '.evidence__grid', '.intake__grid', '.template-panel', '.limit-grid', '.faq__list']) {
  check(css.includes(cls), `site.css styles ${cls}`, `site.css is missing styles for ${cls}`);
}

// --- Page content assertions ----------------------------------------------
const pageText = stripTags(html);
const lowPage = pageText.toLowerCase();
const pagePhrases = [
  'Zero-Upfront Verified Build Clearinghouse',
  '$0 upfront',
  'bespoke verified n8n workflow / quote engine',
  'repo agent hardening PR',
  'workers + polar micro-app',
  'outcome-contingent unlock prices',
  '$249',
  '$299',
  '$499',
  'request first; a polar checkout link is issued only after the sandbox is accepted',
  'no public checkout link',
  'private polar products exist for all three unlocks',
  'their checkout links are sent only after written acceptance of the sandbox',
  'private polar product exists for this unlock',
  'live testable artifact',
  'verification receipt',
  'commit sha',
  'n8n docker import/run receipt',
  'test output',
  'screenshots',
  'single-business commercial license',
  'no resale',
  'no resale of third-party services',
  'supply and pay for all accounts',
  'refund and support terms are shown only on that checkout once issued',
  'we may decline any spec',
  'no outcome or income promises',
  'no reviews, endorsements, customer counts, order volume',
  'requests are public',
  'private handoff is arranged only after acceptance',
  'target tool / spec',
  'deadline (date + timezone)',
  'repo or url',
  'github handle',
  'passwords, api keys, tokens, .env values',
  '[verified build request]',
  'copy-to-email / manual path',
  'no public email address',
  'no affiliation with or endorsement by them'
];
const missingPage = pagePhrases.filter((needle) => !lowPage.includes(needle.toLowerCase()));
check(missingPage.length === 0, 'all required offer, receipt, intake, license and honest-limit phrases present', `page missing required phrases: ${missingPage.join(' | ')}`);
const stalePolarClaims = [
  'no polar products exist yet',
  'no polar products exist for any',
  'no polar product exists yet for these three builds',
  'no polar product exists yet for any of these',
  'no polar product exists for any of these offers',
  'no polar product exists for any offer',
  'no polar product exists yet for the $299',
  'no polar product exists yet for the $499',
  'no polar product exists yet for the $249',
  'no $299/$499 polar product'
];
const stalePagePolar = stalePolarClaims.filter((s) => lowPage.includes(s));
check(stalePagePolar.length === 0, 'no stale universal "no Polar product exists" claims on the page', `page still has stale Polar claims: ${stalePagePolar.join(' | ')}`);
check(!lowPage.includes('instant download') && !lowPage.includes('buy now') && !lowPage.includes('add to cart') && !lowPage.includes('order now'),
  'no instant-buy or fake-commerce calls to action on the page', 'page contains a fake commerce call to action');
check(!POLAR_OR_MAIL_RE.test(html), 'no Polar checkout URLs, client IDs, mailto or checkout-slot markup in page source', 'page source contains a checkout URL/ID, mailto, or checkout slot');

// Offer cards: title, price, request link, pending note
const offers = [
  { id: 'offer-n8n', title: 'Bespoke verified n8n workflow / quote engine', price: '$249' },
  { id: 'offer-pr', title: 'Repo agent hardening PR', price: '$299' },
  { id: 'offer-workers', title: 'Workers + Polar micro-app', price: '$499' }
];
for (const item of offers) {
  const re = new RegExp(`<article\\b[^>]*\\bid="${item.id}"[^>]*>([\\s\\S]*?)<\\/article>`);
  const match = html.match(re);
  if (!match) { fail(`missing offer article #${item.id}`); continue; }
  const cardText = stripTags(match[1]).toLowerCase();
  check(cardText.includes(item.title.toLowerCase()), `${item.id}: title present`, `${item.id}: title missing`);
  check(cardText.includes(item.price), `${item.id}: unlock price ${item.price} present`, `${item.id}: price ${item.price} missing`);
  check(cardText.includes('outcome-contingent unlock price'), `${item.id}: labelled outcome-contingent unlock price`, `${item.id}: missing unlock-price label`);
  check(cardText.includes('no public checkout link') && cardText.includes('private polar product exists for this unlock') && cardText.includes('only after written acceptance of the sandbox'),
    `${item.id}: states no public checkout link and private product link sent only after written acceptance`,
    `${item.id}: missing accurate request-first checkout note`);
  check(cardText.includes('commit sha') && cardText.includes('screenshots'), `${item.id}: receipt evidence named in card`, `${item.id}: receipt evidence missing`);
  check(/<a\b[^>]*class="[^"]*btn--request[^"]*"[^>]*href="#request"/.test(match[1]), `${item.id}: request button targets #request`, `${item.id}: request button missing or not pointing to #request`);
}

// Prefilled issue link: URL, title prefix, body template, public warning
const issueAnchor = tags.find((t) => t.name === 'a' && decodeAttr(t.attrs.href || '').startsWith(`${ISSUE_NEW_BASE}?`));
check(Boolean(issueAnchor), 'prefilled GitHub issue anchor present', 'missing prefilled GitHub issue anchor');
if (issueAnchor) {
  const href = decodeAttr(issueAnchor.attrs.href);
  check(href === EXPECTED_ISSUE_URL, 'prefilled GitHub issue URL matches expected title + body query', 'prefilled GitHub issue URL does not match expected encoding');
  let u = null;
  try { u = new URL(href); } catch { u = null; }
  check(Boolean(u), 'prefilled URL parses as a valid URL', 'prefilled URL does not parse');
  if (u) {
    check(u.origin + u.pathname === ISSUE_NEW_BASE, 'prefilled URL targets the nonpagebench-store new-issue form', 'prefilled URL targets the wrong repository path');
    const title = u.searchParams.get('title') || '';
    const body = u.searchParams.get('body') || '';
    check(title.startsWith('[Verified build request]'), 'query title starts with [Verified build request]', `title prefix wrong: "${title}"`);
    check(body === BODY, 'query body equals the documented request template', 'query body differs from the documented request template');
    const bodyLc = body.toLowerCase();
    for (const needle of ['target tool / spec', 'deadline', 'repo or url', 'github handle', 'do not include passwords', 'tokens', '.env values', 'this issue is public', 'private handoff is arranged only after the sandbox is accepted', 'no payment is due unless i accept']) {
      check(bodyLc.includes(needle), `query body covers: ${needle}`, `query body missing: ${needle}`);
    }
    const preMatch = html.match(/<pre\b[^>]*class="template"[^>]*>([\s\S]*?)<\/pre>/);
    check(Boolean(preMatch), 'visible <pre class="template"> present', 'missing visible request template block');
    if (preMatch) {
      const preText = decodeEntities(preMatch[1]).replace(/\r\n/g, '\n').trim();
      check(!/<[a-zA-Z/]/.test(preMatch[1]), 'visible template contains no raw HTML tags', 'visible template contains raw HTML tags');
      check(preText === body, 'visible template text equals the prefilled query body', 'visible template text differs from prefilled query body');
    }
  }
}
check(lowPage.includes('requests are public') && lowPage.includes('do not put passwords, api keys, tokens'), 'page states requests are public and warns against secrets', 'page missing public-request no-secrets warning');

// Blank specimen honesty
const docketText = stripTags((html.match(/<aside\b[^>]*class="docket"[^>]*>([\s\S]*?)<\/aside>/) || ['', ''])[1]).toLowerCase();
check(docketText.includes('template') && docketText.includes('not a real order or result') && docketText.includes('real sandbox run'),
  'receipt specimen is clearly labelled blank and not a real order/result',
  'receipt specimen is not clearly labelled blank/non-real');

// --- CSS/markup hooks used by the page exist in site.css ------------------- (covered above)
// --- README checks -------------------------------------------------------
const hasAllowedReadmeUrl = (url) => {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  if (u.hostname === 'github.com' && u.pathname.startsWith('/drrtw2000-coder/')) return true;
  return u.hostname === 'drrtw2000-coder.github.io';
};
if (ownerDocs) {
  const readmeNeedles = [
    'Offer definitions',
    'Exact intake workflow',
    'Acceptance criteria template',
    'Pricing and checkout instructions',
    'Fulfillment checklist',
    'Honest limits',
    'not hosted yet',
    'publish only `index.html` and `site.css`',
    '$249',
    '$299',
    '$499',
    'request first; a polar checkout link is issued only after the sandbox is accepted',
    'private polar products exist for all three unlocks',
    'their private checkout links are sent only after written acceptance of the sandbox',
    'Verified Build Unlock — $249 (request-first)',
    'Repo Agent Hardening PR Unlock — $299 (request-first)',
    'Workers + Polar Micro-App Unlock — $499 (request-first)',
    'single-business commercial license',
    'No outcome or income promises',
    'requests are public',
    'private handoff is arranged only after acceptance',
    'no live order volume',
    'node verify.mjs',
    'No reviews or customers yet',
    ISSUES_URL,
    ISSUE_NEW_BASE
  ];
  const missingReadme = readmeNeedles.filter((needle) => !readme.toLowerCase().includes(needle.toLowerCase()));
  check(missingReadme.length === 0, 'README covers offer definitions, intake, criteria template, checkout, fulfillment, limits and live links', `README missing: ${missingReadme.join(' | ')}`);
  check(readme.includes(EXPECTED_ISSUE_URL), 'README documents the exact prefilled issue URL', 'README missing exact prefilled issue URL');
  check(readme.includes(BODY), 'README contains the exact request body template', 'README request template differs from the page');
  check(readme.includes(TITLE), 'README documents the prefilled title placeholder', 'README missing title placeholder');
  const readmeUrls = [...new Set((readme.match(/https:\/\/[^\s`"'<>]+/g) || []))];
  const unapprovedReadmeUrls = readmeUrls.filter((url) => {
    const trimmed = url.replace(/[.,;]+$/, '');
    return !hasAllowedReadmeUrl(url) && !hasAllowedReadmeUrl(trimmed);
  });
  check(unapprovedReadmeUrls.length === 0, `README URLs are all approved real links (${readmeUrls.length} unique)`, `README contains unapproved URLs: ${unapprovedReadmeUrls.join(', ')}`);
  const staleReadmePolar = [
    'no polar products exist for any',
    'no polar product exists for any offer',
    'no polar product exists for any of these offers',
    'no polar products exist for any of the three builds',
    'no polar product exists yet for these three builds',
    'no polar product exists yet for any of these builds',
    'no polar product exists yet for the $299',
    'no polar product exists yet for the $499',
    'no polar product exists yet for the $249'
  ].filter((s) => readme.toLowerCase().includes(s));
  check(staleReadmePolar.length === 0, 'README has no stale universal "no Polar product" claims', `README has stale Polar claims: ${staleReadmePolar.join(' | ')}`);

  // --- OFFER_COPY checks --------------------------------------------------
  const offerNeedles = [
    'Show HN',
    'X (3-post thread)',
    'Indie Hackers',
    'dev.to',
    'Product Hunt',
    'LinkedIn',
    'NOT used',
    '<PAGE_URL>',
    'checklist',
    '$249',
    '$299',
    '$499',
    'private polar products exist for all three unlocks',
    'their checkout links are sent only after written acceptance of the sandbox',
    'pay only if you accept',
    'single-business commercial license',
    'acceptance criteria',
    'no reviews or customers',
    'no outcome or income promises'
  ];
  const missingOffer = offerNeedles.filter((needle) => !offer.toLowerCase().includes(needle.toLowerCase()));
  check(missingOffer.length === 0, 'OFFER_COPY has Show HN/X/Indie Hackers/dev.to/PH copy, LinkedIn not-used note, placeholders and checklist', `OFFER_COPY missing: ${missingOffer.join(' | ')}`);
  check(!/http:\/\/|https:\/\//i.test(offer), 'OFFER_COPY contains no hard-coded URLs', 'OFFER_COPY contains hard-coded URLs');
  check(offer.includes('Never post with the placeholder') || offer.includes('never post with the placeholder'), 'OFFER_COPY warns not to post with the placeholder', 'OFFER_COPY missing placeholder warning');
  const staleOfferPolar = [
    'no polar products exist yet',
    'no polar product exists for any',
    'no polar product exists for these offers',
    'no polar product exists for any of these offers',
    'no polar product exists yet;',
    'no polar product exists yet for the $299',
    'no polar product exists yet for the $499',
    'no polar product yet for $299/$499',
    'no $299/$499 polar product yet'
  ].filter((s) => offer.toLowerCase().includes(s));
  check(staleOfferPolar.length === 0, 'OFFER_COPY has no stale universal "no Polar product" claims', `OFFER_COPY has stale Polar claims: ${staleOfferPolar.join(' | ')}`);
} else {
  const publicReadmeNeedles = [
    'Zero-Upfront Verified Build Clearinghouse',
    'index.html',
    'site.css',
    'verify.mjs',
    '.nojekyll',
    'node verify.mjs',
    'no public checkout link',
    'private polar products exist for all three unlocks',
    'sent only after written acceptance of the sandbox',
    'no requests, orders, reviews',
    ISSUES_URL
  ];
  const missingPublicReadme = publicReadmeNeedles.filter((needle) => !readme.toLowerCase().includes(needle.toLowerCase()));
  check(missingPublicReadme.length === 0, 'public README is minimal and covers files, request-first checkout wording and honest limits', `public README missing: ${missingPublicReadme.join(' | ')}`);
  const publicReadmeUrls = [...new Set((readme.match(/https:\/\/[^\s`"'<>]+/g) || []))];
  const unapprovedPublicUrls = publicReadmeUrls.filter((url) => {
    const trimmed = url.replace(/[.,;]+$/, '');
    return trimmed !== ISSUES_URL && trimmed !== EXPECTED_ISSUE_URL;
  });
  check(unapprovedPublicUrls.length === 0, `public README URLs are limited to the approved issue tracker (${publicReadmeUrls.length} unique)`, `public README contains unapproved URLs: ${unapprovedPublicUrls.join(', ')}`);
  check(existsSync(join(root, '.nojekyll')), 'GitHub Pages .nojekyll marker present', 'missing .nojekyll for GitHub Pages');
}

// --- Summary --------------------------------------------------------------
console.log(`\nSummary: ${passCount} passed, ${failCount} failed, ${passCount + failCount} total`);
if (failCount === 0) {
  console.log('RESULT: PASS');
} else {
  console.log('RESULT: FAIL');
  process.exitCode = 1;
}
