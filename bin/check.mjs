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
const contract = (name) => JSON.parse(readFileSync(`${root}contracts/${name}`, 'utf8'));
if (!contract('limits.json').reports.reasons.includes('consent')) problems.push('limits.json: reports.reasons lacks consent');

const redact = contract('redact-patterns.json');
const checks = {
  credential: (m, groups) => /[0-9._~+/=-]/.test(groups[1]) || (/[A-Z]/.test(groups[1].slice(1)) && /[a-z]/.test(groups[1])),
  luhn: (m, groups, at, text) => {
    if (/\d\.$/.test(text.slice(0, at)) || /^\.\d/.test(text.slice(at + m.length))) return false;
    const digits = m.replace(/\D/g, '');
    const sum = [...digits].reverse().reduce((t, d, i) => t + (i % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][d] : +d), 0);
    return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
  },
  iban_mod97: (m) => {
    const s = m.replace(/ /g, '');
    if (s.length < 15 || s.length > 34) return false;
    return [...(s.slice(4) + s.slice(0, 4))].reduce((r, c) => (r * (c > '9' ? 100 : 10) + parseInt(c, 36)) % 97, 0) === 1;
  },
};
function redacted(text, values = []) {
  for (const v of values) if (Buffer.byteLength(v) >= 8) text = text.split(v).join(redact.mask);
  if (Buffer.byteLength(text) < redact.minBytes) return text;
  for (const p of redact.patterns) {
    text = text.replace(new RegExp(p.pattern, `g${p.flags}`), (m, ...rest) => {
      const at = rest.findIndex((x) => typeof x === 'number');
      const groups = rest.slice(0, at);
      if (p.check && !checks[p.check](m, groups, rest[at], rest[at + 1])) return m;
      return p.replace.replace(/\$(\d)/g, (_, n) => groups[n - 1] ?? '');
    });
  }
  return text;
}
for (const c of JSON.parse(readFileSync(`${root}fixtures/privacy.json`, 'utf8')).cases.filter((c) => c.kind === 'text')) {
  const got = redacted(c.in, c.redactValues);
  if (got !== c.out) problems.push(`privacy.json: "${c.name}" gives ${JSON.stringify(got)} with contracts/redact-patterns.json`);
}

const text = readFileSync(`${root}SPEC.md`, 'utf8') + readFileSync(`${root}README.md`, 'utf8');
for (const [, link] of text.matchAll(/\]\(((?:contracts|fixtures|schema|mock-ingest|sentry-compat)[^)#]*)\)/g)) {
  try { readFileSync(`${root}${link}`); } catch (e) { if (e.code !== 'EISDIR') problems.push(`broken link ${link}`); }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`spec ok: ${names.size} cases`);
