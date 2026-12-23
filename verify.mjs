#!/usr/bin/env node
/**
 * Self-check for the Zero-Upfront Verified Build Clearinghouse page.
 * Usage (from this folder): node verify.mjs
 * Exits 0 when every check passes, 1 otherwise. No dependencies, no network.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
const FORM_TEMPLATE_NAME = 'verified-build-request.yml';
const CANONICAL_PAGE_URL = 'https://drrtw2000-coder.github.io/verified-build-clearinghouse/';
const CANONICAL_SITEMAP_URL = 'https://drrtw2000-coder.github.io/verified-build-clearinghouse/sitemap.xml';
const CANONICAL_SPECIMEN_URL = 'https://drrtw2000-coder.github.io/verified-build-clearinghouse/specimen-249.html';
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
const EXPECTED_ISSUE_URL = `${ISSUE_NEW_BASE}?template=${encodeURIComponent(FORM_TEMPLATE_NAME)}&title=${encodeURIComponent(TITLE)}&body=${encodeURIComponent(BODY)}`;
const APPROVED_EXTERNAL_URLS = new Set([EXPECTED_ISSUE_URL, ISSUES_URL]);

const HYPE_TERMS = [
  'guaranteed', 'guarantee', '10x', 'testimonial', 'testimonials', 'trusted by', 'best-seller',
  'best seller', 'bestseller', 'risk-free', 'money-back', 'limited time', 'act now', 'hurry',
  'only today', 'passive income', 'get rich', 'proven results', '100% safe', 'must-have',
  'no-brainer', 'selling fast', 'almost gone', 'join thousands', 'loved by', '5-star', 'five-star'
];
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const bannedHype = (text) => {
  const scrubbed = text.toLowerCase()
    .replace(/\bno guarantees?\b/g, '')
    .replace(/\bnot a guarantee\b/g, '')
    .replace(/\bnot guaranteed\b/g, '');
  return HYPE_TERMS.filter((term) => scrubbed.includes(term));
};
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
const requiredFiles = [
  'index.html', 'site.css', 'README.md', 'verify.mjs', '.nojekyll',
  'robots.txt', 'sitemap.xml', 'llms.txt', '.github/ISSUE_TEMPLATE/config.yml',
  'specimen-249.html', 'specimen-manifest.json', 'webhook-hmac-verifier-specimen-1.0.0.zip'
];
if (ownerDocs) requiredFiles.push('OFFER_COPY.md');
for (const f of requiredFiles) {
  check(existsSync(join(root, f)), `file exists: ${f}`, `missing required file: ${f}`);
}
let html = '';
let css = '';
let readme = '';
let offer = '';
let robots = '';
let sitemap = '';
let llms = '';
let issueConfig = '';
let specimenHtml = '';
let manifestText = '';
try {
  html = read('index.html');
  css = read('site.css');
  readme = read('README.md');
  robots = read('robots.txt');
  sitemap = read('sitemap.xml');
  llms = read('llms.txt');
  issueConfig = read('.github/ISSUE_TEMPLATE/config.yml');
  specimenHtml = read('specimen-249.html');
  manifestText = read('specimen-manifest.json');
  if (ownerDocs) offer = read('OFFER_COPY.md');
} catch (err) {
  fail(`could not read core files: ${err.message}`);
  process.exit(1);
}

// --- Invisible / control characters ---------------------------------------
const docs = {
  'index.html': html, 'site.css': css, 'README.md': readme,
  'robots.txt': robots, 'sitemap.xml': sitemap, 'llms.txt': llms,
  '.github/ISSUE_TEMPLATE/config.yml': issueConfig,
  'specimen-249.html': specimenHtml,
  'specimen-manifest.json': manifestText
};
if (ownerDocs) docs['OFFER_COPY.md'] = offer;
for (const [name, text] of Object.entries(docs)) {
  check(!INVISIBLE.test(text), `${name} contains no invisible formatting characters`, `${name} contains invisible formatting characters`);
}

// --- Forbidden brand, owner-only markers and hype words -------------------
for (const [name, text] of Object.entries(docs)) {
  check(brandOnlyInIssueRepo(text), `${name} mentions the shelved brand only inside nonpagebench-store URLs`, `${name} contains a standalone shelved brand reference`);
}
for (const [name, text] of Object.entries(docs)) {
  const found = bannedHype(text);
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
check(/<meta\b[^>]*property="og:url"[^>]*content="https:\/\/drrtw2000-coder\.github\.io\/verified-build-clearinghouse\/"/i.test(html),
  'og:url meta matches the canonical clearinghouse URL', 'missing or wrong og:url meta');
check(!/<meta\b[^>]*(?:property="og:image"|name="twitter:image")/i.test(html),
  'no hosted-image meta tags (no hosted image exists)', 'og:image or twitter:image present before a hosted image exists');
const docHead = (html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i) || ['', ''])[1];
const canonicalLinkTag = (html.match(/<link\b[^>]*rel="canonical"[^>]*href="https:\/\/drrtw2000-coder\.github\.io\/verified-build-clearinghouse\/"[^>]*>/i) || [''])[0];
const canonicalLinkTags = [...html.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/gi)];
check(canonicalLinkTags.length === 1 && Boolean(canonicalLinkTag),
  'exactly one canonical link matches the clearinghouse URL', 'missing, duplicate or wrong canonical link');
check(Boolean(canonicalLinkTag) && docHead.includes(canonicalLinkTag),
  'canonical link is inside <head>', 'canonical link is not inside <head>');
const headSitemapTag = (html.match(/<link\b[^>]*rel="sitemap"[^>]*type="application\/xml"[^>]*title="Sitemap"[^>]*href="sitemap\.xml"[^>]*>/i) || [''])[0];
check(Boolean(headSitemapTag) && docHead.includes(headSitemapTag),
  'head sitemap link points at the local sitemap.xml', 'missing or wrong head sitemap link');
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
    } else if (tag.name === 'link' && tag.attrs.rel === 'canonical' && href === CANONICAL_PAGE_URL) {
      // Canonical link to this hosted page; validated by the head metadata checks above.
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
check(localAssets.every((a) => a === 'site.css' || a === 'sitemap.xml' || a === 'specimen-249.html'), 'the only local asset references are site.css, sitemap.xml and specimen-249.html', `unexpected local asset references: ${localAssets.join(', ')}`);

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

// --- Structured data: only one inert JSON-LD block -----------------------
const scriptBlocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
const scriptOpenTags = [...html.matchAll(/<script\b[^>]*>/gi)];
check(scriptOpenTags.length === 1 && scriptBlocks.length === 1,
  'index.html has exactly one <script> element and it is properly closed',
  `expected exactly one closed script element; found ${scriptOpenTags.length} open and ${scriptBlocks.length} closed`);
check(!/<script\b[^>]*\bsrc\s*=/i.test(html), 'no external or inline executable script src attributes', 'script src attribute found');
let ld = null;
let ldScriptTag = '';
if (scriptBlocks.length === 1) {
  const attrsText = scriptBlocks[0][1];
  const ldRaw = scriptBlocks[0][2].trim();
  ldScriptTag = scriptBlocks[0][0];
  const ldAttrs = parseAttrs(attrsText);
  const attrKeys = Object.keys(ldAttrs);
  check(ldAttrs.type === 'application/ld+json' && attrKeys.length === 1,
    'the single script element is inert application/ld+json metadata (only a type attribute)',
    `script element must have only type="application/ld+json"; found attributes: ${attrKeys.join(', ') || '(none)'}`);
  check(docHead.includes(ldScriptTag), 'JSON-LD metadata block is inside <head>', 'JSON-LD block is not inside <head>');
  try {
    ld = JSON.parse(ldRaw);
    pass('JSON-LD block parses as valid JSON');
  } catch (err) {
    fail(`JSON-LD block is not valid JSON: ${err.message}`);
  }
} else {
  fail('JSON-LD metadata block missing or malformed');
}

const ldNodes = ld && Array.isArray(ld['@graph']) ? ld['@graph'] : (ld ? [ld] : []);
const ldNode = (types) => ldNodes.find((n) => n && types.includes(n['@type']));
const webPageNode = ldNode(['WebPage']);
const serviceNode = ldNode(['Service', 'ProfessionalService']);
if (ld) {
  check(ld['@context'] === 'https://schema.org', 'JSON-LD @context is https://schema.org', 'JSON-LD @context must be https://schema.org');
  check(Boolean(webPageNode), 'JSON-LD defines a WebPage node', 'JSON-LD missing WebPage node');
  check(Boolean(serviceNode), 'JSON-LD defines a Service/ProfessionalService node', 'JSON-LD missing Service node');
  if (webPageNode) {
    check(webPageNode.url === CANONICAL_PAGE_URL, 'JSON-LD WebPage url is the canonical clearinghouse URL', `JSON-LD WebPage url wrong: ${webPageNode.url}`);
    check(typeof webPageNode.name === 'string' && webPageNode.name.length >= 5, 'JSON-LD WebPage has a name', 'JSON-LD WebPage missing name');
    check(typeof webPageNode.description === 'string' && webPageNode.description.length >= 40, 'JSON-LD WebPage has a description', 'JSON-LD WebPage missing description');
  }
  if (serviceNode) {
    check(typeof serviceNode.name === 'string' && serviceNode.name.length >= 5, 'JSON-LD Service has a name', 'JSON-LD Service missing name');
    check(typeof serviceNode.description === 'string' && serviceNode.description.length >= 40, 'JSON-LD Service has a description', 'JSON-LD Service missing description');
    check(serviceNode.url === CANONICAL_PAGE_URL, 'JSON-LD Service url is the canonical clearinghouse URL', `JSON-LD Service url wrong: ${serviceNode.url}`);
    const provider = serviceNode.provider || {};
    check(provider['@type'] === 'Organization' && provider.name === 'Seed Tools',
      'JSON-LD provider is Organization "Seed Tools"', 'JSON-LD provider must be Organization Seed Tools');
    check(!('address' in provider) && !('telephone' in provider) && !('sameAs' in provider),
      'JSON-LD provider invents no address, phone, or social profile', 'JSON-LD provider contains address/telephone/sameAs');
    const offersLd = Array.isArray(serviceNode.offers) ? serviceNode.offers : [];
    check(offersLd.length === 3, 'JSON-LD lists exactly three Offer nodes', `expected 3 JSON-LD offers, found ${offersLd.length}`);
    const allowedOfferUrls = new Set([
      CANONICAL_PAGE_URL, `${CANONICAL_PAGE_URL}#request`, ISSUES_URL, EXPECTED_ISSUE_URL
    ]);
    const expectedPrices = ['249', '299', '499'];
    const prices = [];
    let offersOk = true;
    for (const o of offersLd) {
      const price = o && o.price !== undefined ? String(o.price) : '';
      const spec = o && o.priceSpecification ? o.priceSpecification : {};
      const specPrice = spec.price !== undefined ? String(spec.price) : '';
      if (o && o['@type'] !== 'Offer') offersOk = false;
      if (!price || price !== specPrice) offersOk = false;
      if ((o && o.priceCurrency) !== 'USD' || spec.priceCurrency !== 'USD' || spec['@type'] !== 'PriceSpecification') offersOk = false;
      if (!o || !allowedOfferUrls.has(o.url)) offersOk = false;
      if (o && o.availability && String(o.availability).endsWith('/InStock')) offersOk = false;
      prices.push(price);
    }
    check(offersOk, 'JSON-LD offers use honest priceSpecification (USD), clearinghouse/issue URLs, and no instant-purchase availability',
      'JSON-LD Offer nodes are malformed or point at an unapproved URL');
    check(prices.slice().sort().join(',') === expectedPrices.join(','),
      'JSON-LD offer prices are exactly 249, 299 and 499 USD', `JSON-LD offer prices wrong: ${prices.join(', ')}`);
    const ldLc = JSON.stringify(ld).toLowerCase();
    check(!/"aggregaterating"|"review"|"ratingvalue"|"awards?"|"telephone"|"address"|"sameas"/.test(ldLc),
      'JSON-LD contains no invented reviews, ratings, awards, or contact details', 'JSON-LD contains invented reviews/ratings/awards/contact details');
    check(!/\b(?:buy now|add to cart|order now|instant download)\b/.test(ldLc),
      'JSON-LD makes no instant-buy claim', 'JSON-LD contains an instant-buy claim');
    check(bannedHype(JSON.stringify(ld)).length === 0,
      'JSON-LD has no banned sales-hype terms', 'JSON-LD contains banned sales-hype terms');
    const ldUrls = [...new Set((JSON.stringify(ld).match(/https?:\/\/[^"\s]+/g) || []))];
    const allowedLdUrls = new Set([
      'https://schema.org', CANONICAL_PAGE_URL, `${CANONICAL_PAGE_URL}#request`,
      `${CANONICAL_PAGE_URL}#webpage`, `${CANONICAL_PAGE_URL}#service`,
      ISSUES_URL, EXPECTED_ISSUE_URL
    ]);
    const badLdUrls = ldUrls.filter((u) => !allowedLdUrls.has(u));
    check(badLdUrls.length === 0, 'JSON-LD URLs are limited to schema.org, the canonical page, and the approved issue tracker',
      `JSON-LD contains unapproved URLs: ${badLdUrls.join(', ')}`);
  }
}

const htmlWithoutLd = ldScriptTag ? html.replace(ldScriptTag, '') : html;

// --- No executable scripts ------------------------------------------------
check(scriptBlocks.length === 1 && /^<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*<\/script\s*>$/i.test(ldScriptTag || ''),
  'the only script element is the validated inert application/ld+json metadata block',
  'index.html must contain no executable scripts; only one application/ld+json metadata block is allowed');
check(!/<script\b/i.test(htmlWithoutLd), 'no executable script markup remains in index.html', 'executable script markup found in index.html');
check(!/<style\b/i.test(html), 'index.html has no inline <style> block', 'index.html contains an inline style block');

// --- External network / CSS checks ---------------------------------------
let maskedHtml = htmlWithoutLd;
for (const approved of [...APPROVED_EXTERNAL_URLS, CANONICAL_PAGE_URL]) {
  maskedHtml = maskedHtml.split(approved).join('').split(approved.replace(/&/g, '&amp;')).join('');
}
check(!/https?:\/\//i.test(maskedHtml), 'no unapproved external http(s) URLs in index.html', 'index.html contains an unapproved external http(s) URL');
check(!/(?:href|src)\s*=\s*["']\/\//i.test(maskedHtml), 'no protocol-relative URLs in index.html', 'index.html contains a protocol-relative URL');
const htmlWithoutCanonicalLink = canonicalLinkTag ? htmlWithoutLd.split(canonicalLinkTag).join('') : htmlWithoutLd;
check(!/<link\b[^>]*\bhref="https?:/i.test(htmlWithoutCanonicalLink), 'no external stylesheet/font/preload links', 'external <link> found');
check(!/<link\b[^>]*rel="canonical"[^>]*href="https?:/i.test(htmlWithoutCanonicalLink), 'no extra canonical links to external URLs', 'unexpected external canonical link');
check(!/style="[^"]*url\(/i.test(htmlWithoutLd), 'no inline style url() references', 'inline style url() found');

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
const pageText = stripTags(htmlWithoutLd);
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
  'no javascript / no executable scripts',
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
    check(u.searchParams.get('template') === FORM_TEMPLATE_NAME, 'prefilled URL selects the structured verified-build-request issue form', 'prefilled URL does not select the structured issue form template');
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
// --- Discoverability and structured intake files ---------------------------
check(/^User-agent:\s*\*\s*$/m.test(robots), 'robots.txt allows all crawlers', 'robots.txt missing User-agent: *');
check(/^Allow:\s*\/\s*$/m.test(robots), 'robots.txt allows crawling the site', 'robots.txt missing Allow: /');
const robotsSitemap = /^Sitemap:\s*(\S+)\s*$/m.exec(robots);
check(Boolean(robotsSitemap) && robotsSitemap[1] === CANONICAL_SITEMAP_URL,
  'robots.txt references the canonical sitemap URL', 'robots.txt missing or wrong Sitemap URL');
check(!/Disallow:\s*\//m.test(robots), 'robots.txt does not block crawling', 'robots.txt blocks crawling');

check(/^<\?xml\b[^>]*\?>/i.test(sitemap.trim()), 'sitemap.xml has an XML declaration', 'sitemap.xml missing XML declaration');
check(/<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(sitemap), 'sitemap.xml uses the sitemap 0.9 namespace', 'sitemap.xml missing sitemap namespace');
check(/<\/urlset>\s*$/i.test(sitemap.trim()), 'sitemap.xml closes </urlset>', 'sitemap.xml missing closing </urlset>');
const sitemapLocs = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
check(sitemapLocs.length === 1 && sitemapLocs[0] === CANONICAL_PAGE_URL,
  'sitemap.xml lists only the canonical clearinghouse URL', `sitemap.xml locations wrong: ${sitemapLocs.join(', ')}`);
check(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemap), 'sitemap.xml includes an ISO date lastmod', 'sitemap.xml missing ISO lastmod');
const sitemapUrls = [...new Set((sitemap.match(/https?:\/\/[^"\s<]+/g) || []))];
check(sitemapUrls.length === 2 && sitemapUrls.includes('http://www.sitemaps.org/schemas/sitemap/0.9') && sitemapUrls.includes(CANONICAL_PAGE_URL) && !/<(?:image|video|news):/i.test(sitemap),
  'sitemap.xml contains only the sitemap namespace and the canonical URL (no invented pages/media)',
  `sitemap.xml URLs unexpected: ${sitemapUrls.join(', ')}`);

const llmsLc = llms.toLowerCase();
const llmsNeedles = [
  '# zero-upfront verified build clearinghouse',
  CANONICAL_PAGE_URL,
  ISSUES_URL,
  '$0 upfront',
  'bespoke verified n8n workflow / quote engine',
  'repo agent hardening pr',
  'workers + polar micro-app',
  '$249', '$299', '$499',
  'sandbox then acceptance',
  'no public checkout link',
  'private polar products exist for all three unlocks',
  'sent only after written acceptance of the sandbox',
  'no guarantee',
  'not a security certification',
  'no reviews',
  'customers'
];
const missingLlms = llmsNeedles.filter((needle) => !llmsLc.includes(needle.toLowerCase()));
check(missingLlms.length === 0, 'llms.txt summarizes the page, three offer prices, flow, intake URL, and honest limits',
  `llms.txt missing: ${missingLlms.join(' | ')}`);
const llmsUrls = [...new Set((llms.match(/https:\/\/[^\s]+/g) || []))].map((u) => u.replace(/[.,;]+$/, ''));
const badLlmsUrls = llmsUrls.filter((u) => u !== CANONICAL_PAGE_URL && u !== CANONICAL_SITEMAP_URL && u !== ISSUES_URL);
check(llmsUrls.length >= 2 && badLlmsUrls.length === 0,
  'llms.txt URLs are limited to the canonical page and issue tracker', `llms.txt contains unapproved URLs: ${badLlmsUrls.join(', ')}`);

const configTopKeys = [...issueConfig.matchAll(/^([A-Za-z_][\w-]*):/gm)].map((m) => m[1]);
check(configTopKeys.length === 2 && configTopKeys.includes('blank_issues_enabled') && configTopKeys.includes('contact_links'),
  'issue config only disables blank issues and redirects via contact_links (no second form)', `unexpected issue config keys: ${configTopKeys.join(', ')}`);
check(/^blank_issues_enabled:\s*false\s*$/m.test(issueConfig), 'issue config sets blank_issues_enabled: false', 'issue config must set blank_issues_enabled: false');
check(/^contact_links:\s*$/m.test(issueConfig), 'issue config defines contact_links', 'issue config missing contact_links');
const configUrls = [...issueConfig.matchAll(/^\s*url:\s*["']?(https:\/\/[^\s"']+)["']?\s*$/gm)].map((m) => m[1]);
check(configUrls.some((u) => u === EXPECTED_ISSUE_URL || u.startsWith(`${ISSUE_NEW_BASE}?`)),
  'issue config redirects new requests to the prefilled nonpagebench-store form', 'issue config missing prefilled request redirect');
check(configUrls.some((raw) => { try { return new URL(raw).searchParams.get('template') === FORM_TEMPLATE_NAME; } catch { return false; } }), 'issue config URL selects the structured issue form template', 'issue config URL missing structured form template parameter');
check(configUrls.every((u) => u === ISSUES_URL || u === EXPECTED_ISSUE_URL || u.startsWith(`${ISSUE_NEW_BASE}?`)),
  'issue config URLs stay on the approved nonpagebench-store issue tracker', `issue config has unapproved URLs: ${configUrls.join(', ')}`);
check(/^\s*about:/m.test(issueConfig), 'issue config contact links include about text', 'issue config contact links missing about text');

// --- Worked specimen page and downloadable artifact -----------------------
check(html.includes('href="specimen-249.html"'), 'index.html links the worked $249 specimen page', 'index.html missing specimen link');
check(/^<!DOCTYPE html>/i.test(specimenHtml.trim()) && /<html\b[^>]*\blang="en"/i.test(specimenHtml), 'specimen page is valid HTML with lang="en"', 'specimen page missing doctype/lang');
check(/<meta\b[^>]*name="viewport"[^>]*content="width=device-width, initial-scale=1"/i.test(specimenHtml), 'specimen page has responsive viewport meta', 'specimen page missing viewport meta');
check(/<link\b[^>]*rel="stylesheet"[^>]*href="site\.css"[^>]*>/i.test(specimenHtml), 'specimen page links local site.css', 'specimen page does not link site.css');
const specimenHead = (specimenHtml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i) || ['', ''])[1];
const specimenCanonicalTags = [...specimenHtml.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/gi)];
const specimenCanonicalTag = (specimenHtml.match(/<link\b[^>]*rel="canonical"[^>]*href="https:\/\/drrtw2000-coder\.github\.io\/verified-build-clearinghouse\/specimen-249\.html"[^>]*>/i) || [''])[0];
check(specimenCanonicalTags.length === 1 && Boolean(specimenCanonicalTag) && specimenHead.includes(specimenCanonicalTag),
  'specimen page has exactly one canonical link matching its hosted URL in <head>', 'specimen page canonical link missing, duplicated or wrong');
check(/<meta\b[^>]*property="og:title"[^>]*content="[^"]{5,}"/i.test(specimenHead), 'specimen page og:title present', 'specimen page missing og:title');
check(/<meta\b[^>]*property="og:description"[^>]*content="[^"]{40,}"/i.test(specimenHead), 'specimen page og:description present', 'specimen page missing og:description');
check(/<meta\b[^>]*property="og:type"[^>]*content="website"/i.test(specimenHead), 'specimen page og:type=website present', 'specimen page missing og:type=website');
check(/<meta\b[^>]*property="og:url"[^>]*content="https:\/\/drrtw2000-coder\.github\.io\/verified-build-clearinghouse\/specimen-249\.html"/i.test(specimenHead),
  'specimen page og:url matches its canonical URL', 'specimen page missing or wrong og:url');
check(/<meta\b[^>]*property="og:site_name"[^>]*content="Seed Tools"/i.test(specimenHead), 'specimen page og:site_name present', 'specimen page missing og:site_name');
check(!/<meta\b[^>]*(?:property="og:image"|name="twitter:image")/i.test(specimenHtml), 'specimen page has no hosted-image meta tags', 'specimen page has og:image or twitter:image');
check(/<meta\b[^>]*name="twitter:card"[^>]*content="summary"/i.test(specimenHead), 'specimen page twitter:card=summary present', 'specimen page missing twitter:card');
check(/<meta\b[^>]*name="twitter:title"[^>]*content="[^"]{5,}"/i.test(specimenHead), 'specimen page twitter:title present', 'specimen page missing twitter:title');
check(/<meta\b[^>]*name="twitter:description"[^>]*content="[^"]{40,}"/i.test(specimenHead), 'specimen page twitter:description present', 'specimen page missing twitter:description');
const specimenScriptBlocks = [...specimenHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
const specimenScriptOpenTags = [...specimenHtml.matchAll(/<script\b[^>]*>/gi)];
check(specimenScriptOpenTags.length === 1 && specimenScriptBlocks.length === 1,
  'specimen page has exactly one <script> element and it is properly closed',
  `expected exactly one closed script element on specimen page; found ${specimenScriptOpenTags.length} open and ${specimenScriptBlocks.length} closed`);
check(!/<script\b[^>]*\bsrc\s*=/i.test(specimenHtml), 'specimen page has no script src attributes', 'specimen page has a script src attribute');
let specimenLd = null;
let specimenLdScriptTag = '';
if (specimenScriptBlocks.length === 1) {
  const specimenLdAttrs = parseAttrs(specimenScriptBlocks[0][1]);
  const specimenAttrKeys = Object.keys(specimenLdAttrs);
  specimenLdScriptTag = specimenScriptBlocks[0][0];
  check(specimenLdAttrs.type === 'application/ld+json' && specimenAttrKeys.length === 1,
    'the specimen script element is inert application/ld+json metadata (only a type attribute)',
    `specimen script element must have only type="application/ld+json"; found attributes: ${specimenAttrKeys.join(', ') || '(none)'}`);
  check(specimenHead.includes(specimenLdScriptTag), 'specimen JSON-LD metadata block is inside <head>', 'specimen JSON-LD block is not inside <head>');
  try {
    specimenLd = JSON.parse(specimenScriptBlocks[0][2].trim());
    pass('specimen JSON-LD block parses as valid JSON');
  } catch (err) {
    fail(`specimen JSON-LD block is not valid JSON: ${err.message}`);
  }
} else {
  fail('specimen JSON-LD metadata block missing or malformed');
}
if (specimenLd) {
  check(specimenLd['@context'] === 'https://schema.org', 'specimen JSON-LD @context is https://schema.org', 'specimen JSON-LD @context must be https://schema.org');
  check(specimenLd['@type'] === 'WebPage' && specimenLd.url === CANONICAL_SPECIMEN_URL,
    'specimen JSON-LD is a WebPage with the canonical specimen URL', `specimen JSON-LD WebPage/url wrong: ${specimenLd['@type']} ${specimenLd.url}`);
  check(typeof specimenLd.name === 'string' && specimenLd.name.length >= 5 && typeof specimenLd.description === 'string' && specimenLd.description.length >= 40,
    'specimen JSON-LD WebPage has a name and description', 'specimen JSON-LD WebPage missing name or description');
  const specimenLdLc = JSON.stringify(specimenLd).toLowerCase();
  check(specimenLdLc.includes('not a client order') && specimenLdLc.includes('specimen'),
    'specimen JSON-LD labels itself a specimen and not a client order', 'specimen JSON-LD missing specimen/not-a-client-order label');
  const specimenMainEntity = specimenLd.mainEntity || {};
  check(specimenMainEntity['@type'] === 'CreativeWork' && typeof specimenMainEntity.name === 'string' && typeof specimenMainEntity.description === 'string',
    'specimen JSON-LD mainEntity is a described CreativeWork', 'specimen JSON-LD mainEntity missing or malformed CreativeWork');
  const specimenPart = specimenLd.isPartOf || {};
  check(specimenPart['@type'] === 'WebSite' && specimenPart.name === 'Seed Tools' && specimenPart.url === CANONICAL_PAGE_URL,
    'specimen JSON-LD isPartOf points to the Seed Tools clearinghouse WebSite', 'specimen JSON-LD isPartOf wrong or missing');
  check(!/"aggregaterating"|"review"|"ratingvalue"|"awards?"|"telephone"|"address"|"sameas"/.test(specimenLdLc),
    'specimen JSON-LD contains no invented reviews, ratings, awards, or contact details', 'specimen JSON-LD contains invented reviews/ratings/awards/contact details');
  check(!/"offers?"|"price"|"pricecurrency"|"checkout"|"potentialaction"|"product"/.test(specimenLdLc),
    'specimen JSON-LD makes no offer, price or checkout claim', 'specimen JSON-LD contains an offer/price/checkout claim');
  check(!/\b(?:buy now|add to cart|order now|instant download)\b/.test(specimenLdLc),
    'specimen JSON-LD makes no instant-buy claim', 'specimen JSON-LD contains an instant-buy claim');
  check(bannedHype(JSON.stringify(specimenLd)).length === 0, 'specimen JSON-LD has no banned sales-hype terms', 'specimen JSON-LD contains banned sales-hype terms');
  const specimenLdUrls = [...new Set((JSON.stringify(specimenLd).match(/https?:\/\/[^"\s]+/g) || []))];
  const allowedSpecimenLdUrls = new Set([
    'https://schema.org', CANONICAL_SPECIMEN_URL, `${CANONICAL_SPECIMEN_URL}#webpage`, CANONICAL_PAGE_URL
  ]);
  const badSpecimenLdUrls = specimenLdUrls.filter((u) => !allowedSpecimenLdUrls.has(u));
  check(badSpecimenLdUrls.length === 0, 'specimen JSON-LD URLs are limited to schema.org, the specimen URL and the clearinghouse URL',
    `specimen JSON-LD contains unapproved URLs: ${badSpecimenLdUrls.join(', ')}`);
}
const specimenHtmlWithoutLd = specimenLdScriptTag ? specimenHtml.split(specimenLdScriptTag).join('') : specimenHtml;
check(specimenScriptBlocks.length === 1 && /^<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*<\/script\s*>$/i.test(specimenLdScriptTag || ''),
  'the only script element on the specimen page is the validated inert application/ld+json metadata block',
  'specimen page must contain no executable scripts; only one application/ld+json metadata block is allowed');
check(!/<script\b/i.test(specimenHtmlWithoutLd), 'no executable script markup remains in specimen page', 'executable script markup found in specimen page');
check(!/<style\b/i.test(specimenHtml), 'specimen page has no inline <style> block', 'specimen page contains an inline style block');
const specimenLc = specimenHtml.toLowerCase();
check(specimenLc.includes('worked internal specimen') && specimenLc.includes('not a client order'), 'specimen page prominently labels itself as a worked internal specimen, not a client order', 'specimen page missing not-a-client-order label');
check(specimenLc.includes('no customers, paid orders, reviews or results exist yet'), 'specimen page states no customers/orders/reviews/results exist', 'specimen page missing no-customers disclosure');
check(specimenLc.includes('no public checkout link') && specimenLc.includes('after payment') && specimenLc.includes('if you decline, nothing is owed'), 'specimen page explains zero-upfront accept-then-pay handover', 'specimen page missing handover honesty');
check(specimenHtml.includes('href="webhook-hmac-verifier-specimen-1.0.0.zip"') && specimenHtml.includes('href="specimen-manifest.json"'), 'specimen page links the ZIP and manifest', 'specimen page missing ZIP/manifest link');
const specimenRest = specimenHtmlWithoutLd
  .replace(/<link\b[^>]*rel="canonical"[^>]*>/gi, '')
  .replace(/<meta\b[^>]*property="og:[^"]*"[^>]*>/gi, '')
  .replace(/<meta\b[^>]*name="twitter:[^"]*"[^>]*>/gi, '');
const specimenMasked = specimenRest.split(ISSUES_URL).join('').replace(/href="https:\/\/drrtw2000-coder\.github\.io\/[^"]*"/g, '');
check(!/https?:\/\//i.test(specimenMasked.replace(/data:image\/svg\+xml,[^"]+/g, '')), 'specimen page has no unapproved external URLs', 'specimen page contains an unapproved external URL');
let manifest = null;
try { manifest = JSON.parse(manifestText); } catch { manifest = null; }
check(Boolean(manifest && Array.isArray(manifest.files) && manifest.zip), 'specimen manifest parses with files and zip', 'specimen manifest malformed');
if (manifest && Array.isArray(manifest.files) && manifest.zip) {
  const zipBuf = readFileSync(join(root, 'webhook-hmac-verifier-specimen-1.0.0.zip'));
  const zipSha = createHash('sha256').update(zipBuf).digest('hex');
  check(zipBuf.length === manifest.zip.bytes && zipSha === manifest.zip.sha256, 'specimen ZIP bytes and SHA-256 match manifest', 'specimen ZIP does not match manifest');
  check(manifest.files.length === 7 && manifest.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256) && f.bytes > 0), 'specimen manifest lists 7 files with SHA-256 and byte sizes', 'specimen manifest file list incomplete');
  check(manifest.node_tests && manifest.node_tests.tests === 12 && manifest.node_tests.pass === 12 && manifest.node_tests.fail === 0 && manifest.node_tests.exit === 0, 'specimen receipt records 12/12 tests pass exit 0', 'specimen test receipt mismatch');
  check(manifestText.includes('NOT A CLIENT ORDER'), 'specimen manifest labels itself not a client order', 'specimen manifest missing label');
  check(specimenHtml.includes(manifest.zip.sha256) && specimenHtml.includes('12/12 tests pass'), 'specimen page displays the real ZIP hash and test result', 'specimen page missing ZIP hash/test result');
}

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
    'hosted at',
    'publish only `index.html`, `site.css`',
    'robots.txt',
    'sitemap.xml',
    'llms.txt',
    '.github/ISSUE_TEMPLATE/config.yml',
    'no javascript / no executable scripts',
    'json-ld',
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
    'robots.txt',
    'sitemap.xml',
    'llms.txt',
    '.github/ISSUE_TEMPLATE/config.yml',
    'verify.mjs',
    '.nojekyll',
    'no javascript / no executable scripts',
    'json-ld',
    'node verify.mjs',
    'no public checkout link',
    'private polar products exist for all three unlocks',
    'sent only after written acceptance of the sandbox',
    'no guarantee',
    'security certification',
    'no requests, orders, reviews',
    ISSUES_URL
  ];
  const missingPublicReadme = publicReadmeNeedles.filter((needle) => !readme.toLowerCase().includes(needle.toLowerCase()));
  check(missingPublicReadme.length === 0, 'public README is minimal and covers files, request-first checkout wording and honest limits', `public README missing: ${missingPublicReadme.join(' | ')}`);
  const publicReadmeUrls = [...new Set((readme.match(/https:\/\/[^\s`"'<>]+/g) || []))];
  const unapprovedPublicUrls = publicReadmeUrls.filter((url) => {
    const trimmed = url.replace(/[.,;]+$/, '');
    return ![ISSUES_URL, EXPECTED_ISSUE_URL, CANONICAL_PAGE_URL, CANONICAL_SITEMAP_URL].includes(trimmed);
  });
  check(unapprovedPublicUrls.length === 0, `public README URLs are limited to the approved clearinghouse and issue tracker links (${publicReadmeUrls.length} unique)`, `public README contains unapproved URLs: ${unapprovedPublicUrls.join(', ')}`);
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
