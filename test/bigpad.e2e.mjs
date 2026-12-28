// A big pad: AUTHORS people in waves of WAVE concurrent editors, each making EDITS random inserts and attaching FILES
// images, then what a newcomer and a reader get. Not in `npm run e2e`: an experiment that takes minutes.
//   AUTHORS=100 EDITS=20 FILES=3 WAVE=25 node test/bigpad.e2e.mjs
import {writeFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes, webcrypto} from 'node:crypto';
import {execSync} from 'node:child_process';
import {launch, sleep, ROOT, toolKey, viewKey} from './tab.mjs';
import {png} from './fixtures.mjs';
const t0 = Date.now(); const at = () => `[${((Date.now() - t0) / 1000).toFixed(0)}s]`;
const AUTHORS = +(process.env.AUTHORS ?? 100), EDITS = +(process.env.EDITS ?? 20), FILES = +(process.env.FILES ?? 3), WAVE = +(process.env.WAVE ?? 25);
const {Tab, profile, fail} = await launch(9370, ['--window-size=1000,700', '--renderer-process-limit=6']);   // tabs share renderers: 25 pads must not be 25 processes
const guard = setInterval(() => {}, 1000);   // keeps the process alive so a dead browser is reported instead of exit 13
Tab.open = (open => async url => { const t = await open(url); t.ws.addEventListener('close', () => console.error(at(), 'CDP socket closed for', url.slice(0, 40))); return t; })(Tab.open);
process.on('uncaughtException', e => { console.error('EXC', e.message.slice(0, 400)); for (const t of Tab.all) if (t.violations.length) console.error('tab:', t.violations); process.exit(1); });
const ready = `!document.getElementById('editor').readOnly && location.href`;
const text = `document.getElementById('editor').value`;
const mark = id => String.fromCodePoint(0x4e00 + id);   // one character per author, countable, never split by a concurrent insert
const count = (s, ch) => s.split(ch).length - 1;
const person = async (i, url) => { const t = await Tab.open(ROOT); await t.until(`document.getElementById('toolgrid') && 'yes'`); await t.eval(`localStorage.setItem('author', ${JSON.stringify(i.toString(16).padStart(8, '0'))}); localStorage.setItem('name', ${JSON.stringify('P' + i)}); location.href = ${JSON.stringify(url)}; 1`); return t; };
async function converged(tabs, ok, ms) {
  for (let s = Date.now(); Date.now() - s < ms; await sleep(1000)) {
    const texts = await Promise.all(tabs.map(t => t.eval(text).catch(() => null)));
    if (texts.every(x => x !== null && x === texts[0]) && ok(texts[0])) return texts[0];
  }
  const texts = await Promise.all(tabs.map(t => t.eval(text).catch(() => 'ERR')));
  const ref = texts[0]; console.log('DIAG', diag(ref));
  for (const t of tabs) { const u = await t.eval(`[...document.querySelectorAll('#uploads .failed')].map(l => l.textContent.trim().slice(0, 100))`).catch(() => 'ERR'); if (u.length) console.log('UPLOADS', JSON.stringify(u)); } fail('no convergence: lengths ' + texts.map(x => x.length).join(',') + ' ok=' + ok(ref));
}
let diag = () => '';
// inserts land in the token region: after the first sentence, before the first attachment reference
const burst = (ch, times, gap) => `(async () => { const e = document.getElementById('editor'); for (let i = 0; i < ${times}; i++) { const from = e.value.indexOf('end.') + 5; const stop = e.value.indexOf('![') > 0 ? e.value.indexOf('![') : e.value.length; const p = from + Math.floor(Math.random() * (stop - from + 1)); e.value = e.value.slice(0, p) + ${JSON.stringify(ch)} + e.value.slice(p); e.setSelectionRange(p + 1, p + 1); e.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, ${gap})); } e.setSelectionRange(e.value.length, e.value.length); })(); 1`;

const host = await Tab.open(ROOT + 'pad/#' + randomBytes(32).toString('base64url')); const url = await host.until(ready);
const T = await toolKey(url.split('#')[1], 'pad'), padUrl = ROOT + 'pad/#~' + T, V = await viewKey(T, 'pad');
const room = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('pad:' + V))).toString('hex');
await host.eval(`(() => { const e = document.getElementById('editor'); e.value = '# Big pad\\n\\nStart. end.\\n'; e.dispatchEvent(new Event('input')); })(); 1`);
console.log(at(), 'room', room.slice(0, 12), 'authors', AUTHORS, 'edits each', EDITS, 'files each', FILES, 'wave', WAVE);
let id = 1;
for (let w = 0; id <= AUTHORS; w++) {
  const ids = []; while (ids.length < WAVE && id <= AUTHORS) ids.push(id++);
  const ws = Date.now();
  const tabs = []; for (const i of ids) tabs.push(await person(i, padUrl));   // one at a time: twenty-five at once killed the browser
  await Promise.all(tabs.map(t => t.until(ready, 120000)));
  const joined = Date.now();
  await Promise.all(tabs.map((t, k) => t.eval(burst(mark(ids[k]), EDITS, 50))));
  const typed = Date.now();
  const paths = ids.map(i => Array.from({length: FILES}, (_, k) => { const p = join(profile, `f${i}-${k}.png`); writeFileSync(p, png(32, 24, [i % 256, (k * 80) % 256, 100])); return p; }));
  await Promise.all(tabs.map((t, k) => t.setFiles('#attachfile', paths[k])));
  const all = [host, ...tabs];
  const okText = s => ids.every(i => count(s, mark(i)) === EDITS) && ids.every(i => Array.from({length: FILES}, (_, k) => new RegExp(`!\\[f${i}-${k}\\.png\\]\\(file:[0-9a-f]{32}\\)`).test(s)).every(Boolean));
  diag = s => JSON.stringify({marks: ids.map(i => count(s, mark(i))), refs: ids.map(i => Array.from({length: FILES}, (_, k) => new RegExp(`!\\[f${i}-${k}\\.png\\]\\(file:[0-9a-f]{32}\\)`).test(s) ? 1 : 0).join('')), tail: s.slice(-300)});
  const s = await converged(all, okText, 300000);
  console.log(at(), `wave ${w + 1}: ${ids.length} joined in ${((joined - ws) / 1000).toFixed(1)}s, typed in ${((typed - joined) / 1000).toFixed(1)}s, files + convergence in ${((Date.now() - typed) / 1000).toFixed(1)}s; text ${s.length} chars`);
  for (const t of tabs) await t.close();
}
await host.until(`document.getElementById('hstatus').textContent.endsWith('Saved') && 'yes'`, 120000);
const final = await host.eval(text);
console.log(at(), 'all waves done; text', final.length, 'chars; edits', AUTHORS * EDITS, 'files', AUTHORS * FILES);
// --- what the host's tab is like now ---
await host.eval(`document.getElementById('colors').click(); 1`); await sleep(500);
console.log(at(), 'host authors in the colour layer:', await host.eval(`new Set([...document.querySelectorAll('#marks span[data-who]')].map(s => s.dataset.who)).size`));
console.log(at(), 'host keystroke cost (ms, input event through diff, op, paint):', await host.eval(`(() => { const e = document.getElementById('editor'); const p = e.value.indexOf('end.'); const s = performance.now(); e.value = e.value.slice(0, p) + 'Z' + e.value.slice(p); e.setSelectionRange(p + 1, p + 1); e.dispatchEvent(new Event('input')); return Math.round(performance.now() - s); })()`));
await host.eval(`document.getElementById('filesb').click(); 1`);
await host.until(`document.querySelectorAll('#padfilelist li').length === ${AUTHORS * FILES} && 'yes'`, 120000);
console.log(at(), 'host files panel lists', await host.eval(`document.querySelectorAll('#padfilelist li').length`), 'files; preview images decoded:', await host.eval(`[...document.querySelectorAll('#preview img')].filter(i => i.naturalWidth > 0).length`), '/', await host.eval(`document.querySelectorAll('#preview img').length`));
console.log(at(), 'host JS heap MB:', await host.eval(`Math.round(performance.memory.usedJSHeapSize / 1048576)`));
// --- the store on disk ---
const dir = 'openresty/data/pad', files = readdirSync(dir).filter(f => f.startsWith(room + '.'));
const sizes = files.map(f => [f.slice(room.length + 1), statSync(join(dir, f)).size]);
const checkpoints = sizes.filter(([s]) => s.startsWith('0000') && !s.includes('.')).sort((a, b) => a[0] < b[0] ? -1 : 1);
console.log(at(), 'store: objects', files.length, 'total MB', (sizes.reduce((n, [, b]) => n + b, 0) / 1048576).toFixed(1), 'checkpoints', checkpoints.length, 'latest checkpoint KB', (sizes.filter(([s]) => s.startsWith(checkpoints.at(-1)?.[0])).reduce((n, [, b]) => n + b, 0) / 1024).toFixed(0), 'index lines', count(execSync(`cat ${join(dir, room + '.index')}`).toString(), '\n'));
console.log(at(), 'nginx worker RSS MB:', execSync(`ps -eo rss,command | grep 'nginx: worker' | grep -v grep | awk '{s+=$1} END {print s/1024}'`).toString().trim());
// --- a newcomer and a reader ---
const ns = Date.now(); const n = await person(AUTHORS + 1, padUrl); await n.until(ready, 180000);
console.log(at(), 'newcomer editable after', ((Date.now() - ns) / 1000).toFixed(1), 's; same text:', await n.eval(text) === final);
await n.until(`[...document.querySelectorAll('#preview img')].filter(i => i.naturalWidth > 0).length === ${AUTHORS * FILES} && 'yes'`, 300000).catch(() => null);
console.log(at(), 'newcomer preview images decoded after', ((Date.now() - ns) / 1000).toFixed(1), 's:', await n.eval(`[...document.querySelectorAll('#preview img')].filter(i => i.naturalWidth > 0).length`), 'JS heap MB:', await n.eval(`Math.round(performance.memory.usedJSHeapSize / 1048576)`));
await host.until(`document.getElementById('hstatus').textContent.endsWith('Saved') && 'yes'`, 120000);
const latest = await host.eval(text);
const rs = Date.now(); const r = await Tab.open(ROOT + 'pad/?view#~' + V);
await r.until(`document.body.classList.contains('viewing') && ${text} === ${JSON.stringify(latest)} && 'yes'`, 180000);
console.log(at(), 'reader has the text after', ((Date.now() - rs) / 1000).toFixed(1), 's');
await r.until(`[...document.querySelectorAll('#preview img')].filter(i => i.naturalWidth > 0).length === ${AUTHORS * FILES} && 'yes'`, 300000).catch(() => null);
console.log(at(), 'reader images decoded after', ((Date.now() - rs) / 1000).toFixed(1), 's:', await r.eval(`[...document.querySelectorAll('#preview img')].filter(i => i.naturalWidth > 0).length`));
for (const t of Tab.all) if (t.violations.length) console.log('violations', JSON.stringify(t.violations).slice(0, 1500));
console.log(at(), 'DONE');
process.exit(0);
