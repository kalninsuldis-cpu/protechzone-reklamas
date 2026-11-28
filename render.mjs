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

async function imageDataUrl(prod) {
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
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 protechzone-reklamas' } });
  if (!r.ok) throw new Error('Bilde nav pieejama: ' + url + ' (' + r.status + ')');
  const ct = r.headers.get('content-type') || 'image/jpeg';
  return `data:${ct};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
await page.goto('file://' + path.resolve('template.html'));
await page.evaluate(async ([a, img]) => window.renderAd(a, img), [p, await imageDataUrl(p)]);
await page.waitForTimeout(500);

fs.mkdirSync('ads', { recursive: true });
const file = `ads/${date}.jpg`;
await page.locator('#ad').screenshot({ path: file, type: 'jpeg', quality: 92 });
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
