// shots.mjs — takes the four dossier screenshots. Each shot plays a real,
// fixed-seed match in headless Chrome until the scripted moment happens,
// then freezes one frame and captures it at 1280x480. Every shot is taken
// TWICE and the PNGs must hash identically — a screenshot that cannot be
// re-taken byte for byte is not a deterministic render. PNGs are converted
// to JPEG (q=4, re-tried down to q=12) so each file lands under the 256 KiB
// dossier cap. Exit 0 only when all four shots exist, match their retakes,
// and fit the caps.

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = dirname(fileURLToPath(import.meta.url));
const gameDir = join(root, '../game');
const shotDir = join(root, '../shots-tmp');
const outDir = join(root, '../screenshots');
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const PORT = 8931;

const SHOTS = [
  { name: 'ko', file: '1-ko.jpg', p2Healthy: false },
  { name: 'clash', file: '2-clash.jpg', p2Healthy: true },
  { name: 'ember', file: '3-ember.jpg', p2Healthy: true },
  { name: 'sweep', file: '4-sweep.jpg', p2Healthy: true },
];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const path = join(gameDir, url === '/' ? 'index.html' : url);
      if (!path.startsWith(gameDir) || !existsSync(path) || statSync(path).isDirectory()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
      res.end(readFileSync(path));
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function capture(shot, attempt) {
  const png = join(shotDir, `${shot}-${attempt}.png`);
  const url = `http://127.0.0.1:${PORT}/index.html?shot=${shot}`;
  await run(CHROME, [
    '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--window-size=1280,480',
    '--virtual-time-budget=8000', `--screenshot=${png}`, url,
  ], { timeout: 60000 });
  if (!existsSync(png)) throw new Error(`chrome produced no screenshot for ${shot} (attempt ${attempt})`);
  return png;
}

async function toJpeg(png, jpg) {
  for (const q of [4, 6, 8, 10, 12]) {
    await run('ffmpeg', ['-y', '-v', 'error', '-i', png, '-q:v', String(q), jpg], { timeout: 60000 });
    const size = statSync(jpg).size;
    if (size <= 262144) return { q, size };
  }
  throw new Error(`${jpg} still over 256 KiB at q=12 (${statSync(jpg).size} bytes)`);
}

async function main() {
  mkdirSync(shotDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  const server = await serve();
  let ok = true;
  try {
    for (const { name, file, p2Healthy } of SHOTS) {
      const a = await capture(name, 1);
      const b = await capture(name, 2);
      const ha = sha256(a); const hb = sha256(b);
      const same = ha === hb;
      console.log(`  ${same ? 'PASS' : 'FAIL'} ${name}: retake identical (${ha.slice(0, 12)} vs ${hb.slice(0, 12)})`);
      if (!same) { ok = false; continue; }
      const jpg = join(outDir, file);
      const { q, size } = await toJpeg(a, jpg);
      const dims = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', jpg]);
      console.log(`  PASS ${name}: ${file} ${size} bytes at q=${q}, ${dims.stdout.trim()}`);
      if (size > 262144) ok = false;
      // Regression check for the flipped-bar bug (29 Nov): P2's health bar
      // used to mirror around its left edge and paint over P1's bar, so P1
      // read ~35% full at 100 HP. P1 is at 100 HP in every shot (midpoint
      // must be her red); P2's midpoint must be teal when healthy, dark
      // at 0 HP. JPEG shifts colours slightly, so thresholds are loose.
      try {
        const bars = await run('python3', ['-c', `from PIL import Image
im = Image.open(${JSON.stringify(jpg)}).convert('RGB')
def is_red(px): return px[0] > 180 and px[1] < 110 and px[2] < 90
def is_teal(px): return px[0] < 90 and px[1] > 140 and px[2] > 120
def is_dark(px): return px[0] < 80 and px[1] < 80 and px[2] < 80
p1 = im.getpixel((300, 30)); p2 = im.getpixel((1000, 30))
ok = is_red(p1) and (${p2Healthy ? 'True' : 'False'} and is_teal(p2) or (not ${p2Healthy ? 'True' : 'False'}) and is_dark(p2))
print(f"bars p1={p1} p2={p2} -> {'OK' if ok else 'WRONG'}")
raise SystemExit(0 if ok else 1)`], { timeout: 30000 });
        console.log(`  PASS ${name}: health bars read correctly (${bars.stdout.trim()})`);
      } catch (e) {
        console.log(`  FAIL ${name}: health bars wrong — ${(e.stdout || '').trim()} ${(e.stderr || '').trim()}`);
        ok = false;
      }
    }
  } finally {
    server.close();
  }
  console.log(ok ? '\nAll 4 shots taken, deterministic, within caps.' : '\nSHOT FAILURES — see above.');
  process.exit(ok ? 0 : 1);
}

main().catch((err) => { console.error('shots failed:', err.message); process.exit(1); });
