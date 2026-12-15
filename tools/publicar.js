// Publica a versão atual como Release no GitHub (é de onde o app instalado busca a atualização sozinho).
//   npm run publicar            (depois de "npm run installer" e do "git push")
// Envia "TT Note Setup X.exe" e "TT Note Setup X.exe.sha256" e usa as novidades da versão como texto da Release.
// Credencial: variável GITHUB_TOKEN, ou a mesma que o "git push" já usa (git credential). Nada é gravado em disco.
// Teste: TT_GH_API aponta para um servidor falso.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = 'matheus-miotto/tt-note';
const API = process.env.TT_GH_API || 'https://api.github.com';
const UPLOAD = 'https://uploads.github.com';
const root = path.join(__dirname, '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const name = `TT Note Setup ${version}.exe`;
const exe = path.join(root, 'installer', name);
const sha = exe + '.sha256';
const die = (m) => { console.error('publicar: ' + m); process.exit(1); };

if (!fs.existsSync(exe) || !fs.existsSync(sha)) die(`não achei ${name} e o .sha256 na pasta installer. Rode "npm run installer" antes.`);

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    const out = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', cwd: root, timeout: 20000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    const m = /^password=(.+)$/m.exec(out);
    if (m) return m[1].trim();
  } catch { /* sem credencial guardada */ }
  return '';
}
const tk = token();
if (!tk) die('sem credencial do GitHub. Defina GITHUB_TOKEN (token com permissão "Contents: write" neste repositório) ou faça um "git push" com login guardado.');

const head = (extra) => ({ Authorization: 'Bearer ' + tk, Accept: 'application/vnd.github+json', 'User-Agent': 'TT-Note-publicar', 'X-GitHub-Api-Version': '2022-11-28', ...(extra || {}) });

function notes() {
  try {
    const e = JSON.parse(fs.readFileSync(path.join(root, 'novidades.json'), 'utf8')).find((x) => x.version === version);
    const rot = { novo: 'Novo', melhoria: 'Melhoria', 'correção': 'Correção' };
    if (e) return e.items.map((i) => `- **${rot[i.tipo] || i.tipo}:** ${i.texto}`).join('\n');
  } catch { /* sem novidades */ }
  return `TT Note ${version}`;
}

(async () => {
  const tag = 'v' + version;
  const ex = await fetch(`${API}/repos/${REPO}/releases/tags/${tag}`, { headers: head() });
  if (ex.status === 200) die(`a Release ${tag} já existe. Suba a versão (npm run melhoria / ajuste) e gere o instalador de novo.`);
  if (ex.status !== 404) die(`não consegui consultar o GitHub (HTTP ${ex.status}). Confira o token.`);
  const cr = await fetch(`${API}/repos/${REPO}/releases`, { method: 'POST', headers: head({ 'Content-Type': 'application/json' }), body: JSON.stringify({ tag_name: tag, target_commitish: 'main', name: `TT Note ${version}`, body: notes(), draft: false, prerelease: false }) });
  if (cr.status !== 201) die(`não consegui criar a Release (HTTP ${cr.status}): ${(await cr.text()).slice(0, 300)}`);
  const rel = await cr.json();
  console.log(`Release ${tag} criada.`);
  const base = (rel.upload_url || '').replace(/\{.*$/, '') || `${UPLOAD}/repos/${REPO}/releases/${rel.id}/assets`;
  const up = base;
  for (const f of [sha, exe]) { // o .sha256 primeiro: o app só enxerga a Release completa quando o instalador (último) chega
    const buf = fs.readFileSync(f);
    process.stdout.write(`Enviando ${path.basename(f)} (${(buf.length / 1048576).toFixed(1)} MB)… `);
    const r = await fetch(`${up}?name=${encodeURIComponent(path.basename(f).replace(/ /g, '.'))}`, { method: 'POST', headers: head({ 'Content-Type': 'application/octet-stream' }), body: buf });
    if (r.status !== 201) { console.log('falhou'); die(`envio recusado (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}. A Release ${tag} ficou criada; apague-a no GitHub e rode de novo.`); }
    console.log('ok');
  }
  console.log(`\nPublicado: ${rel.html_url}\nOs apps instalados vão baixar a ${version} sozinhos.`);
})().catch((e) => die(e.message));
