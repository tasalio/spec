#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const here = dirname(new URL(import.meta.url).pathname);
const root = process.argv[2] ?? join(here, '../..');

const REPOS = {
  spec: 'The Tasalio SDK spec',
  js: 'Official Tasalio SDKs for JavaScript',
  php: 'Official Tasalio SDK for PHP, Laravel and Symfony',
  python: 'Official Tasalio SDK for Python',
  ruby: 'Official Tasalio SDK for Ruby and Rails',
  go: 'Official Tasalio SDK for Go',
  rust: 'Official Tasalio SDK for Rust',
  flutter: 'Official Tasalio SDK for Flutter',
  cli: 'Tasalio CLI and bundler plugins',
  agent: 'Tasalio for coding agents',
};

const SDKS = [
  ['JavaScript', 'js', 'browser, React, Vue, Angular, Node.js, Next.js, Nuxt, SvelteKit, Astro, TanStack Start, React Router, Bun, Deno, Cloudflare Workers'],
  ['React Native and Expo', 'js/tree/main/packages/react-native', 'iOS, Android and the web'],
  ['PHP', 'php', 'Laravel, Symfony, plain PHP'],
  ['Python', 'python', 'Django, FastAPI, Flask, Celery'],
  ['Ruby', 'ruby', 'Rails, Sidekiq, Sinatra'],
  ['Go', 'go', 'net/http, Chi, Gin, Echo, Fiber'],
  ['Rust', 'rust', 'Axum, Actix, tower, tracing'],
  ['Flutter', 'flutter', 'iOS, Android, web and desktop'],
  ['CLI and bundler plugins', 'cli', 'Vite, webpack, Rollup, esbuild, Rspack, Turbopack, Metro'],
  ['Coding agents', 'agent', 'Claude Code, Cursor, Codex'],
];

const SHOTS = [['errors', 'An error with the line that broke'], ['logs', 'Logs'], ['traces', 'Traces'], ['web-analytics', 'Web analytics'], ['overview', 'A project at a glance']];

const START = '<!-- tasalio:header -->', END = '<!-- /tasalio:header -->';
const FSTART = '<!-- tasalio:footer -->', FEND = '<!-- /tasalio:footer -->';

function header(repo) {
  const a = 'https://raw.githubusercontent.com/tasalio/spec/main/readme/assets';
  return `${START}
<p align="center">
  <a href="https://tasalio.com" target="_blank">
    <picture>
      <source srcset="${a}/logo-white.svg" media="(prefers-color-scheme: dark)" />
      <img src="${a}/logo.svg" alt="Tasalio" width="260" />
    </picture>
  </a>
</p>
<p align="center">Your whole product, run from your coding agent.</p>
<p align="center">
  <a href="https://github.com/tasalio/${repo}/actions/workflows/ci.yml"><img src="https://github.com/tasalio/${repo}/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/tasalio/${repo}/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-0E9F5B" alt="MIT licence" /></a>
</p>

# What's Tasalio?

Tasalio is error tracking, session replay, logs, traces, product and web analytics, and uptime checks in one place, built for your coding agent to read and act on. Claude Code, Cursor or Codex connects to the [Tasalio MCP server](https://tasalio.com/docs/mcp), reads the errors, sessions, logs, traces and events of the same users, and writes the fix. After the release, Tasalio checks whether the error came back. Hosted in Gravelines, France.

<p align="center">
${SHOTS.map(([f, alt]) => `  <img src="${a}/${f}.png" width="270" alt="${alt}" />`).join('\n')}
</p>

## Official Tasalio SDKs

${SDKS.map(([l, r, d]) => `- [${l}](https://github.com/tasalio/${r}): ${d}`).join('\n')}

# ${REPOS[repo]}
${END}`;
}

function footer(repo, dir) {
  const lines = [
    '- [Documentation](https://tasalio.com/docs)',
    '- [Connect your coding agent](https://tasalio.com/docs/mcp)',
    '- [The wire format](https://tasalio.com/api.md)',
    repo === 'spec' ? null : '- [How every Tasalio SDK behaves](https://github.com/tasalio/spec)',
    existsSync(join(dir, 'CHANGELOG.md')) ? `- [Changelog](https://github.com/tasalio/${repo}/blob/main/CHANGELOG.md)` : null,
    `- [Bug tracker](https://github.com/tasalio/${repo}/issues)`,
  ].filter(Boolean);
  return `${FSTART}\n# Resources\n\n${lines.join('\n')}\n${FEND}`;
}

const strip = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b); return i === -1 || j === -1 ? s : s.slice(0, i) + s.slice(j + b.length); };

for (const repo of Object.keys(REPOS)) {
  const dir = join(root, repo);
  const file = join(dir, 'README.md');
  if (!existsSync(file)) { console.log(`skip ${repo}: no README.md`); continue; }
  let body = strip(strip(readFileSync(file, 'utf8'), START, END), FSTART, FEND).trim();
  body = body.replace(/^# .*\n+/, '');
  writeFileSync(file, `${header(repo)}\n\n${body}\n\n${footer(repo, dir)}\n`);
  console.log(`wrote ${repo}`);
}
