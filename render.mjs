// Uzzīmē dienas reklāmu (1080×1350 JPG) un ieraksta latest.json.
// Prece tiek izvēlēta pēc kārtas no products.json, sākot ar 2026-11-29.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const REPO_RAW = 'https://raw.githubusercontent.com/kalninsuldis-cpu/protechzone-reklamas/main';
const START = '2026-11-29';

function rigaDate(offsetDays = 0) {
  const now = new Date(Date.now() + offsetDays * 864e5);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Riga' }).format(now);
}
function rigaHour() {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Riga', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
}

// No rīta zīmē šodienas reklāmu, pēcpusdienā un vakarā jau rītdienas.
const date = process.env.AD_DATE || (rigaHour() >= 12 ? rigaDate(1) : rigaDate(0));
const products = JSON.parse(fs.readFileSync('products.json', 'utf8'));
const dayIndex = Math.round((Date.parse(date) - Date.parse(START)) / 864e5);
const p = products[((dayIndex % products.length) + products.length) % products.length];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Kešatmiņa: katras preces bildi lejupielādē tikai vienreiz un glabā cache/.
async function imageDataUrl(prod) {
  fs.mkdirSync('cache', { recursive: true });
  const hit = fs.readdirSync('cache').find(f => f.startsWith(prod.id + '.'));
  if (hit) {
    const ext = path.extname(hit).slice(1);
    const ct = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return `data:${ct};base64,${fs.readFileSync('cache/' + hit).toString('base64')}`;
  }
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const data = await downloadImage(prod);
      const [, ct, b64] = data.match(/^data:([^;]+);base64,(.*)$/);
      const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
      fs.writeFileSync(`cache/${prod.id}.${ext}`, Buffer.from(b64, 'base64'));
      return data;
    } catch (e) { lastErr = e; console.log('mēģinājums', attempt, e.message); await sleep(20000 * attempt); }
  }
  throw lastErr;
}

async function downloadImage(prod) {
  let url = prod.image;
  if (!url) {
    const html = await (await fetch(prod.url)).text();
    const m = html.match(/property="og:image"\s+content="([^"]+)"/) ||
              html.match(/(https?:\/\/[^"']+\/image\/(?:cache\/)?catalog\/[^"']+\.(?:jpg|jpeg|png|webp))/i);
    if (!m) throw new Error('Nevar atrast preces bildi: ' + prod.url);
    url = m[1];
  }
  if (process.env.LOCAL_IMAGE) {
    const b = fs.readFileSync(process.env.LOCAL_IMAGE);
    return 'data:image/' + path.extname(process.env.LOCAL_IMAGE).slice(1) + ';base64,' + b.toString('base64');
  }
  // 1) parasts pieprasījums ar pārlūka galvenēm
  try {
    const r = await fetch(url, { headers: {
      'User-Agent': UA, 'Accept': 'image/avif,image/webp,image/png,image/*;q=0.8,*/*;q=0.5',
      'Referer': prod.url, 'Accept-Language': 'lv,en;q=0.8' } });
    const ct = r.headers.get('content-type') || '';
    const buf = Buffer.from(await r.arrayBuffer());
    console.log('fetch', r.status, ct, buf.length);
    if (r.ok && ct.startsWith('image/') && buf.length > 2000) return `data:${ct};base64,${buf.toString('base64')}`;
  } catch (e) { console.log('fetch kļūda', e.message); }
  // 2) rezerves variants: īsts Chromium atver preces lapu un tad bildi
  const ctx = await browser.newContext({ userAgent: UA });
  const pg = await ctx.newPage();
  await pg.goto(prod.url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => console.log('lapa', e.message));
  const resp = await pg.goto(url, { timeout: 60000 });
  const ct = (resp && resp.headers()['content-type']) || '';
  const buf = resp ? await resp.body() : Buffer.alloc(0);
  console.log('chromium', resp && resp.status(), ct, buf.length);
  await ctx.close();
  if (!ct.startsWith('image/') || buf.length < 2000) throw new Error('Neizdevās lejupielādēt preces bildi: ' + url);
  return `data:${ct};base64,${buf.toString('base64')}`;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const browser = await chromium.launch();

async function renderTo(prod, file) {
  const imgData = await imageDataUrl(prod);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.resolve('template.html'));
  await page.evaluate(async ([a, img]) => window.renderAd(a, img), [prod, imgData]);
  await page.waitForTimeout(500);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.locator('#ad').screenshot({ path: file, type: 'jpeg', quality: 92 });
  await page.close();
}

// Priekšskatījums: uzzīmē visas preces mapē previews/ (latest.json nemaina).
if (process.env.PREVIEW_ALL) {
  for (const prod of products) {
    try { await renderTo(prod, `previews/${prod.id}.jpg`); console.log('Priekšskatījums:', prod.id); await sleep(3000); }
    catch (e) { console.log('KĻŪDA', prod.id, e.message); }
  }
  await browser.close();
  process.exit(0);
}

const file = `ads/${date}.jpg`;
await renderTo(p, file);
await browser.close();

const latest = {
  date,
  productId: p.id,
  productUrl: p.url,
  price: p.price,
  image: `${REPO_RAW}/${file}`,
  alt: p.alt,
  caption: p.caption.replaceAll('{url}', p.url),
};
fs.writeFileSync('latest.json', JSON.stringify(latest, null, 2) + '\n');
console.log('Gatavs:', file, '→', p.id);
