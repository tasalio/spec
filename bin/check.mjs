import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const caps = JSON.parse(readFileSync(`${root}schema/tasalio-spec.schema.json`, 'utf8')).properties.capabilities.items.enum;
const problems = [];
const names = new Set();

for (const dir of ['contracts', 'fixtures']) {
  for (const file of readdirSync(`${root}${dir}`)) {
    let data;
    try { data = JSON.parse(readFileSync(`${root}${dir}/${file}`, 'utf8')); } catch (e) { problems.push(`${dir}/${file}: ${e.message}`); continue; }
    const cases = data.scenarios ?? data.cases ?? [];
    for (const c of Array.isArray(cases) ? cases : []) {
      if (!c.name) continue;
      if (names.has(c.name)) problems.push(`${file}: duplicate case name "${c.name}"`);
      names.add(c.name);
      for (const cap of [c.capability, ...(c.steps ?? []).map((s) => s.capability)].filter(Boolean)) {
        if (!caps.includes(cap) && cap !== 'js') problems.push(`${file}: "${c.name}" has unknown capability ${cap}`);
      }
    }
  }
}
const text = readFileSync(`${root}SPEC.md`, 'utf8') + readFileSync(`${root}README.md`, 'utf8');
for (const [, link] of text.matchAll(/\]\(((?:contracts|fixtures|schema|mock-ingest|sentry-compat)[^)#]*)\)/g)) {
  try { readFileSync(`${root}${link}`); } catch (e) { if (e.code !== 'EISDIR') problems.push(`broken link ${link}`); }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`spec ok: ${names.size} cases`);
