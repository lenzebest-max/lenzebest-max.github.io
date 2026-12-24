// Checks every page of both sites, tells IndexNow (Bing and others) about pages that changed, and writes report.md when something is wrong.
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'; import { createHash } from 'node:crypto';
const D = new URL('./', import.meta.url), sites = JSON.parse(readFileSync(new URL('sites.json', D), 'utf8')), SF = new URL('state.json', D), state = existsSync(SF) ? JSON.parse(readFileSync(SF, 'utf8')) : {}, pages = state.pages ?? {}, dry = process.argv.includes('--dry'), bad = [], notes = [], sleep = n => new Promise(r => setTimeout(r, n));
const get = async (u, o = {}) => { for (let i = 0; ; i++) try { const r = await fetch(u, { headers: { 'user-agent': 'site-check' }, signal: AbortSignal.timeout(20000), ...o }); if (r.status < 500 || i === 2) return r } catch (e) { if (i === 2) return { status: 0, text: async () => '', url: u } } finally { if (i) await sleep(3000) } };
const each = async (l, n, f) => { const q = [...l]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await f(q.shift()) })) }, next = {};
for (const { name, url } of sites) {
  const map = await get(url + '/sitemap.xml'), list = [...(await map.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]); if (map.status !== 200 || !list.length) { bad.push(`${name}: the sitemap does not load (${map.status})`); for (const [u, h] of Object.entries(pages)) if (u.startsWith(url + '/')) next[u] = h; continue }
  const titles = new Map(), links = new Map(), changed = [];
  await each(list, 4, async u => { const r = await get(u), h = await r.text(), say = t => bad.push(`${u}: ${t}`); if (r.status !== 200) { if (pages[u]) next[u] = pages[u]; return say(`answers ${r.status}`) }
    const t = /<title>(.*?)<\/title>/s.exec(h)?.[1], d = /<meta name="description" content="(.*?)"/s.exec(h)?.[1], c = /<link rel="canonical" href="(.*?)"/.exec(h)?.[1];
    if (!t) say('no title'); else if (titles.has(t)) say('same title as ' + titles.get(t)); titles.set(t, u); if (!d) say('no description'); if (c !== u) say('canonical address is ' + c); if (/<meta name="robots" content="[^"]*noindex/.test(h)) say('hidden from search engines'); if ((h.match(/<h1[\s>]/g) ?? []).length !== 1) say('needs exactly one main heading');
    for (const m of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) try { JSON.parse(m[1]) } catch { say('broken search data') }
    for (const m of h.matchAll(/<(?:a|link|img|script|source)\b[^>]*?\s(?:href|src)="([^"#]+)(?:#[^"]*)?"/g)) { const l = new URL(m[1].replace(/&amp;/g, '&'), u).href; if (l.startsWith('http') && !links.has(l)) links.set(l, u) }
    const sum = createHash('sha256').update(h.replace(/\.[A-Za-z0-9]{8}\.(js|css)/g, '.$1')).digest('hex').slice(0, 16); next[u] = sum; if (pages[u] !== sum) changed.push(u) });
  const own = [...links].filter(([l]) => l.startsWith(url + '/')), out = [...links].filter(([l]) => !l.startsWith(url + '/'));
  await each(own, 6, async ([l, from]) => { const r = await get(l, { method: 'HEAD' }); if (r.status !== 200) bad.push(`${from}: dead link ${l} (${r.status})`) });
  await each(out, 4, async ([l, from]) => { const r = await get(l, { method: 'HEAD' }); if (r.status === 404 || r.status === 410) bad.push(`${from}: dead outside link ${l} (${r.status})`) });
  const keep = JSON.parse(JSON.stringify(changed)); if (keep.length && !dry) { let key; for (const k of [...(await (await get(url + '/sitemap.xml')).text())].length ? [createHash('sha256').update('indexnow ' + (name === 'RIVEN' ? 'riven' : url)).digest('hex').slice(0, 32)] : []) if ((await get(`${url}/${k}.txt`)).status === 200) key = k;
    if (!key) bad.push(`${name}: the IndexNow key file is missing`); else { const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ host: new URL(url).host, key, keyLocation: `${url}/${key}.txt`, urlList: keep }) }).catch(e => ({ status: e.message })); notes.push(`${name}: told IndexNow about ${keep.length} pages, answer ${r.status}`); if (![200, 202].includes(r.status)) for (const u of keep) delete next[u] } }
  notes.push(`${name}: ${list.length} pages, ${own.length} own links, ${out.length} outside links, ${changed.length} changed`);
}
// The month makes one small commit a month: GitHub switches off timed jobs in repositories without activity for 60 days.
if (!dry) writeFileSync(SF, JSON.stringify({ month: new Date().toISOString().slice(0, 7), pages: Object.fromEntries(Object.entries(next).sort()) }, null, 1) + '\n');
const rep = new URL('report.md', D); rmSync(rep, { force: true }); if (bad.length) writeFileSync(rep, `The daily check found ${bad.length} problem${bad.length > 1 ? 's' : ''}:\n\n${bad.map(b => '- ' + b).join('\n')}\n\nThis issue closes by itself when the check is clean again.\n`);
console.log(notes.join('\n')); console.log(bad.length ? bad.join('\n') : 'No problems found.');
