// Pré-visualização de etiquetas (layouts do DevMaster para a Argox PPLA).
// Lê o texto do layout, troca os [campos] por dados de exemplo e desenha a etiqueta em escala real (SVG em milímetros).
// O arquivo do layout nunca é alterado por aqui, a não ser que você arraste um elemento no desenho.

/* ───────────── leitura do layout ───────────── */
export function isLabelLayout(text) {
  return /^[ \t]*(Largura|Altura)[ \t]*=/im.test(text) && /^[ \t]*(Largura)[ \t]*=/im.test(text) && /^[ \t]*(Altura)[ \t]*=/im.test(text) && /^[ \t]*(Texto|CodBarras)[ \t]*=/im.test(text);
}

const num = (s, d = 0) => { const n = parseFloat(String(s).trim().replace(',', '.')); return Number.isFinite(n) ? n : d; };

export function parseLayout(text) {
  const cfg = { descricao: '', impressora: '', qtd: 1, largura: 3.5, altura: 2.3, margemEsq: 0 };
  const objs = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const eq = raw.indexOf('=');
    if (eq < 0) return; // linhas sem "=" são ignoradas (enfeites)
    const key = raw.slice(0, eq).trim().toLowerCase();
    const val = raw.slice(eq + 1).replace(/^[ \t]+/, '');
    const line = i + 1;
    if (key === 'descricao') cfg.descricao = val.trim();
    else if (key === 'impressora') cfg.impressora = val.trim();
    else if (key === 'qtdporlinha') cfg.qtd = Math.max(1, Math.round(num(val, 1)));
    else if (key === 'largura') cfg.largura = num(val, 3.5);
    else if (key === 'altura') cfg.altura = num(val, 2.3);
    else if (key === 'margemesq') cfg.margemEsq = num(val, 0);
    else if (key === 'texto' || key === 'codbarras') {
      const n = key === 'texto' ? 6 : 7;
      const parts = []; let rest = val;
      for (let k = 0; k < n; k++) { const j = rest.indexOf('^'); if (j < 0) { parts.push(rest); rest = ''; } else { parts.push(rest.slice(0, j)); rest = rest.slice(j + 1); } }
      if (key === 'texto') objs.push({ kind: 'texto', line, y: num(parts[0]), x: num(parts[1]), mh: num(parts[2], 1) || 1, mv: num(parts[3], 1) || 1, rot: num(parts[4], 1) || 1, font: (parts[5] || '').trim(), content: rest });
      else objs.push({ kind: 'barras', line, y: num(parts[0]), x: num(parts[1]), wide: num(parts[2], 4), narrow: num(parts[3], 2), h: num(parts[4], 20), rot: num(parts[5], 1) || 1, type: (parts[6] || 'e').trim(), content: rest });
    }
  });
  return { cfg, objs };
}

/* ───────────── conteúdo: [campo], [campo!formato] e [# código C# #] ───────────── */
const TOKEN = /\[#([\s\S]*?)#\]|\[([^\[\]#!]+)(?:!([^\]]*))?\]/g;

export function fieldsOf(text) {
  const set = new Set();
  for (const m of text.matchAll(TOKEN)) {
    if (m[1] != null) for (const d of m[1].matchAll(/dr\s*\[\s*"([^"]+)"\s*\]/g)) set.add(d[1]);
    else set.add(m[2].trim());
  }
  return [...set];
}

function lookup(row, name) {
  if (name in row) return row[name];
  const k = Object.keys(row).find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? row[k] : undefined;
}

function applyFormat(v, fmt) {
  const f = (fmt || '').trim();
  if (!f) return v;
  const sub = /^\{0:(\d+)\|(\d+)\}$/.exec(f); // {0:início|quantidade}
  if (sub) return String(v).substr(+sub[1], +sub[2]);
  if (/^[0#.,]+$/.test(f) && v !== '' && Number.isFinite(Number(String(v).replace(',', '.')))) { // número: 0.00
    const dec = (f.split('.')[1] || '').length;
    return Number(String(v).replace(',', '.')).toFixed(dec);
  }
  return v; // formato que o preview não reproduz: mostra o valor sem formatar
}

// Um pedacinho de C# (o que os layouts costumam usar), interpretado sem eval (o app não permite).
class CsError extends Error {}
const TYPES = new Set(['string', 'var', 'int', 'long', 'decimal', 'double', 'float', 'bool', 'char']);
function tokenize(code) {
  const out = []; const re = /\s+|\/\/[^\n]*|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|(==|!=|<=|>=|&&|\|\||\?\?|\+=|[-+*/%<>=!?:;,.()[\]{}])/gy;
  let m; let p = 0;
  while (p < code.length) {
    re.lastIndex = p; m = re.exec(code);
    if (!m) throw new CsError('não entendi "' + code.slice(p, p + 12) + '"');
    p = re.lastIndex;
    if (m[1] != null) out.push({ t: 's', v: m[1].replace(/\\(.)/g, (_a, c) => ({ n: '\n', t: '\t' }[c] || c)) });
    else if (m[2] != null) out.push({ t: 's', v: m[2].replace(/\\(.)/g, '$1') });
    else if (m[3] != null) out.push({ t: 'n', v: Number(m[3]) });
    else if (m[4] != null) out.push({ t: 'i', v: m[4] });
    else if (m[5] != null) out.push({ t: 'o', v: m[5] });
  }
  return out;
}
const STR = {
  Substring: (s, a, b) => { if (a < 0 || a > s.length) throw new CsError('Substring fora do tamanho do texto'); return b === undefined ? s.substr(a) : (a + b > s.length ? (() => { throw new CsError('Substring fora do tamanho do texto'); })() : s.substr(a, b)); },
  Trim: (s) => s.trim(), TrimStart: (s) => s.trimStart(), TrimEnd: (s) => s.trimEnd(),
  ToUpper: (s) => s.toUpperCase(), ToLower: (s) => s.toLowerCase(), ToUpperInvariant: (s) => s.toUpperCase(), ToLowerInvariant: (s) => s.toLowerCase(),
  PadLeft: (s, n, c) => s.padStart(n, c === undefined ? ' ' : c), PadRight: (s, n, c) => s.padEnd(n, c === undefined ? ' ' : c),
  Replace: (s, a, b) => s.split(a).join(b), Contains: (s, a) => s.includes(a), StartsWith: (s, a) => s.startsWith(a), EndsWith: (s, a) => s.endsWith(a),
  IndexOf: (s, a) => s.indexOf(a), ToString: (s) => s, Remove: (s, a, b) => (b === undefined ? s.slice(0, a) : s.slice(0, a) + s.slice(a + b)), Insert: (s, a, t) => s.slice(0, a) + t + s.slice(a),
};
const show = (v) => (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v));

export function runCs(code, getField) {
  const toks = tokenize(code); let i = 0;
  const peek = (v) => toks[i] && toks[i].t === 'o' && toks[i].v === v;
  const eat = (v) => { if (!peek(v)) throw new CsError(`esperava "${v}"`); i++; };
  const scope = new Map();
  let returned; let didReturn = false;
  const dr = { __dr: true };
  function primary() {
    const t = toks[i++];
    if (!t) throw new CsError('fim inesperado');
    if (t.t === 's') return () => t.v;
    if (t.t === 'n') return () => t.v;
    if (t.t === 'i') {
      if (t.v === 'true') return () => true; if (t.v === 'false') return () => false; if (t.v === 'null') return () => null;
      if (t.v === 'dr') return () => dr;
      if (t.v === 'string' && peek('.')) { i++; const n = toks[i++].v; eat('('); const a = args(); eat(')'); if (n === 'IsNullOrEmpty') return (e) => { const v = a[0](e); return v === null || v === '' || v === undefined; }; if (n === 'IsNullOrWhiteSpace') return (e) => { const v = a[0](e); return v === null || v === undefined || String(v).trim() === ''; }; throw new CsError('string.' + n + ' ainda não é suportado'); }
      if (t.v === 'Convert' && peek('.')) { i++; const n = toks[i++].v; eat('('); const a = args(); eat(')'); if (/^To(Int32|Int64|Decimal|Double|Single)$/.test(n)) return (e) => Number(String(a[0](e)).replace(',', '.')); if (n === 'ToString') return (e) => show(a[0](e)); throw new CsError('Convert.' + n + ' ainda não é suportado'); }
      if (t.v === 'Math' && peek('.')) { i++; const n = toks[i++].v; eat('('); const a = args(); eat(')'); const f = { Round: Math.round, Floor: Math.floor, Ceiling: Math.ceil, Abs: Math.abs }[n]; if (!f) throw new CsError('Math.' + n + ' ainda não é suportado'); return (e) => f(a[0](e)); }
      return () => { if (!scope.has(t.v)) throw new CsError('variável "' + t.v + '" não existe'); return scope.get(t.v); };
    }
    if (t.v === '(') { const e = ternary(); eat(')'); return e; }
    throw new CsError('não entendi "' + t.v + '"');
  }
  function args() { const a = []; if (!peek(')')) { a.push(ternary()); while (peek(',')) { i++; a.push(ternary()); } } return a; }
  function postfix() {
    let e = primary();
    for (;;) {
      if (peek('[')) { i++; const k = ternary(); eat(']'); const base = e; e = (env) => { const b = base(env); if (b && b.__dr) return getField(String(k(env))); throw new CsError('indexação só vale para dr["campo"]'); }; continue; }
      if (peek('.')) {
        i++; const n = toks[i++]; if (!n || n.t !== 'i') throw new CsError('esperava um nome depois do ponto');
        const base = e;
        if (peek('(')) {
          i++; const a = args(); eat(')');
          e = (env) => {
            const s = base(env);
            if (n.v === 'ToString') { if (a.length) { const f = String(a[0](env)); return typeof s === 'number' ? applyFormat(String(s), f) : show(s); } return show(s); }
            if (typeof s !== 'string' || !STR[n.v]) throw new CsError('.' + n.v + '() ainda não é suportado');
            return STR[n.v](s, ...a.map((x) => x(env)));
          };
        } else if (n.v === 'Length') e = (env) => { const s = base(env); if (typeof s !== 'string') throw new CsError('.Length só vale para texto'); return s.length; };
        else throw new CsError('.' + n.v + ' ainda não é suportado');
        continue;
      }
      return e;
    }
  }
  function unary() { if (peek('!')) { i++; const e = unary(); return (env) => !e(env); } if (peek('-')) { i++; const e = unary(); return (env) => -e(env); } return postfix(); }
  const bin = (next, ops, fn) => () => { let l = next(); while (toks[i] && toks[i].t === 'o' && ops.includes(toks[i].v)) { const op = toks[i++].v; const r = next(); const a = l; l = (env) => fn(op, a(env), r(env)); } return l; };
  const mul = bin(unary, ['*', '/', '%'], (o, a, b) => (o === '*' ? a * b : o === '/' ? a / b : a % b));
  const add = bin(mul, ['+', '-'], (o, a, b) => (o === '-' ? a - b : (typeof a === 'string' || typeof b === 'string' ? show(a) + show(b) : a + b)));
  const rel = bin(add, ['<', '>', '<=', '>='], (o, a, b) => (o === '<' ? a < b : o === '>' ? a > b : o === '<=' ? a <= b : a >= b));
  const eq = bin(rel, ['==', '!='], (o, a, b) => (o === '==' ? a === b : a !== b));
  const and = bin(eq, ['&&'], (_o, a, b) => a && b);
  const or = bin(and, ['||'], (_o, a, b) => a || b);
  function ternary() { const c = or(); if (peek('?')) { i++; const a = ternary(); eat(':'); const b = ternary(); return (env) => (c(env) ? a(env) : b(env)); } if (peek('??')) { i++; const b = ternary(); return (env) => { const v = c(env); return v === null || v === undefined ? b(env) : v; }; } return c; }
  function stmt() {
    if (peek('{')) { i++; const list = []; while (!peek('}')) { if (i >= toks.length) throw new CsError('faltou }'); list.push(stmt()); } i++; return (env) => { for (const s of list) { s(env); if (didReturn) return; } }; }
    const t = toks[i];
    if (!t) throw new CsError('fim inesperado');
    if (t.t === 'i' && t.v === 'return') { i++; const e = ternary(); eat(';'); return (env) => { returned = e(env); didReturn = true; }; }
    if (t.t === 'i' && t.v === 'if') {
      i++; eat('('); const c = ternary(); eat(')'); const a = stmt(); let b = null;
      if (toks[i] && toks[i].t === 'i' && toks[i].v === 'else') { i++; b = stmt(); }
      return (env) => { if (c(env)) a(env); else if (b) b(env); };
    }
    if (t.t === 'i' && TYPES.has(t.v) && toks[i + 1] && toks[i + 1].t === 'i') {
      i++; const name = toks[i++].v; let e = null;
      if (peek('=')) { i++; e = ternary(); }
      eat(';'); return (env) => { scope.set(name, e ? e(env) : null); };
    }
    if (t.t === 'i' && toks[i + 1] && toks[i + 1].t === 'o' && (toks[i + 1].v === '=' || toks[i + 1].v === '+=')) {
      i += 2; const op = toks[i - 1].v; const e = ternary(); eat(';');
      return (env) => { const v = e(env); scope.set(t.v, op === '=' ? v : (typeof scope.get(t.v) === 'string' || typeof v === 'string' ? show(scope.get(t.v)) + show(v) : scope.get(t.v) + v)); };
    }
    throw new CsError('não entendi "' + (t.v) + '"');
  }
  const prog = []; while (i < toks.length) prog.push(stmt());
  for (const s of prog) { s({}); if (didReturn) break; }
  return didReturn ? show(returned) : '';
}

// Devolve { text, missing:[campos sem valor], errors:[mensagens], unsupported:boolean }
export function evalContent(content, row, onField) {
  const missing = []; const errors = [];
  const get = (name) => { const v = lookup(row, name); if (onField) onField(name); if (v === undefined) { if (!missing.includes(name)) missing.push(name); return ''; } return String(v); };
  const text = content.replace(TOKEN, (_m, code, name, fmt) => {
    if (code != null) { try { return runCs(code, get); } catch (e) { errors.push(e.message); return '⟨?⟩'; } }
    return applyFormat(get(name.trim()), fmt);
  });
  return { text, missing, errors };
}

/* ───────────── Code 128 ───────────── */
const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
export function code128(text) {
  const s = String(text);
  if (!s.length) return null;
  for (const ch of s) { const c = ch.charCodeAt(0); if (c < 32 || c > 126) return null; }
  const codes = []; let set; let i = 0;
  const digits = (p, n) => { for (let k = 0; k < n; k++) { const c = s.charCodeAt(p + k); if (!(c >= 48 && c <= 57)) return false; } return true; };
  if (s.length >= 4 && digits(0, 4)) { set = 'C'; codes.push(105); } else { set = 'B'; codes.push(104); }
  while (i < s.length) {
    if (set === 'C') {
      if (i + 1 < s.length && digits(i, 2)) { codes.push(+s.substr(i, 2)); i += 2; continue; }
      codes.push(100); set = 'B'; continue; // sobrou 1 dígito: volta ao conjunto B
    }
    let run = 0; while (i + run < s.length && digits(i + run, 1)) run++;
    if (run >= 4 && (run % 2 === 0 || run >= 5)) { // vale trocar para C (dígitos aos pares)
      if (run % 2 === 1) { codes.push(s.charCodeAt(i) - 32); i++; }
      codes.push(99); set = 'C'; continue;
    }
    codes.push(s.charCodeAt(i) - 32); i++;
  }
  let sum = codes[0]; for (let k = 1; k < codes.length; k++) sum += codes[k] * k;
  codes.push(sum % 103, 106);
  return codes.map((c) => C128[c]).join('');
}

/* ───────────── desenho ───────────── */
const UNIT = 10 / (405 / 10.5); // 1 unidade da impressora em mm (o sistema usa 405 unidades para 10,5 cm)
const toU = (cm) => Math.round((cm * 405) / 10.5); // cm → unidades da Argox (arredonda como a impressora)
const u2mm = (u) => u * UNIT;
const DOT = 25.4 / 203; // 1 ponto da cabeça de impressão (203 dpi) em mm
export const FONT_PT = { '9:000': 6, '9:001': 8, '9:002': 10, '9:003': 12, '9:004': 14, '9:005': 18, '9:006': 24 };
const PT = 25.4 / 72;
function fontPt(font, adj) {
  if (FONT_PT[font]) return { pt: FONT_PT[font] * adj, known: true };
  const a = /^9:A(\d{2})$/i.exec(font); // 9:A07 = 7 pontos
  if (a) return { pt: +a[1] * adj, known: true };
  return { pt: 8 * adj, known: false };
}
// Próxima fonte (±1 passo): 9:000…9:006 ou 9:A07 (pontos). Devolve null se não souber mexer nessa.
export function stepFont(font, d) {
  let m = /^9:(\d{3})$/.exec(font);
  if (m) { const n = Math.min(6, Math.max(0, +m[1] + d)); return '9:' + String(n).padStart(3, '0'); }
  m = /^9:A(\d{2})$/i.exec(font);
  if (m) { const n = Math.min(40, Math.max(4, +m[1] + d)); return '9:A' + String(n).padStart(2, '0'); }
  return null;
}
// Tamanho digitado: de 4 para cima = pontos (10 → 9:A10); abaixo de 4 = fator sobre o tamanho atual (1,5 → 7 pt vira 11 pt, 9:A11).
export function fontFromInput(font, input) {
  const n = parseFloat(String(input).trim().replace(/^[x×*]\s*/i, '').replace(/[x×]$/i, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  let pt = n;
  if (n < 4) { const cur = fontPt(font, 1); if (!cur.known) return null; pt = cur.pt * n; }
  pt = Math.min(40, Math.max(4, Math.round(pt)));
  return '9:A' + String(pt).padStart(2, '0');
}
const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f2 = (n) => Math.round(n * 100) / 100;

// Posição de um objeto (em mm, a partir do canto superior esquerdo da etiqueta): X vai para a direita, Y é a linha de base (de cima para baixo)
function pos(o, cfg) { return { x: u2mm(toU(o.x + cfg.margemEsq)), y: u2mm(toU(o.y)) }; }

export function buildScene(text, row, opts = {}) {
  const { cfg, objs } = parseLayout(text);
  const adj = (opts.fontAdj || 100) / 100;
  const items = []; const warns = [];
  for (const o of objs) {
    const r = evalContent(o.content, row);
    for (const m of r.missing) warns.push({ line: o.line, msg: `linha ${o.line}: o campo "${m}" não tem valor de exemplo` });
    for (const e of r.errors) warns.push({ line: o.line, msg: `linha ${o.line}: não consegui calcular o trecho em C# (${e})` });
    const p = pos(o, cfg);
    if (o.kind === 'texto') {
      const f = fontPt(o.font, adj);
      if (!f.known) warns.push({ line: o.line, msg: `linha ${o.line}: fonte "${o.font}" desconhecida; usei 8 pt` });
      items.push({ ...o, ...p, text: r.text, size: f.pt * PT * o.mv, sx: o.mh / o.mv });
    } else {
      const lc = o.type === 'e' || o.type === 'E';
      const bars = lc ? code128(r.text) : null;
      if (lc && !bars && r.text) warns.push({ line: o.line, msg: `linha ${o.line}: o texto "${r.text}" não cabe em Code 128` });
      if (!lc) warns.push({ line: o.line, msg: `linha ${o.line}: tipo de código de barras "${o.type}" ainda não é desenhado (só Code 128, "e"/"E")` });
      items.push({ ...o, ...p, text: r.text, bars, hmm: u2mm(o.h), mod: o.narrow * DOT, human: o.type === 'E' });
    }
  }
  return { cfg, items, warns };
}

export function sceneSvg(scene, cols, opts = {}) {
  const { cfg, items } = scene;
  const W = cfg.largura * 10; const H = cfg.altura * 10;
  const pitch = u2mm(toU(cfg.largura)); const n = Math.max(1, cols);
  let g = '';
  for (let c = 0; c < n; c++) {
    const ox = c * pitch;
    g += `<rect x="${f2(ox)}" y="0" width="${f2(W)}" height="${f2(H)}" class="etq-lbl"/>`;
    for (const it of items) {
      const rot = (it.rot - 1) * 90;
      const tr = rot ? ` transform="rotate(${rot} ${f2(ox + it.x)} ${f2(it.y)})"` : '';
      if (it.kind === 'texto') {
        const sc = it.sx !== 1 ? ` transform="translate(${f2(ox + it.x)} ${f2(it.y)})${rot ? ` rotate(${rot})` : ''} scale(${f2(it.sx)} 1)"` : tr;
        const at = it.sx !== 1 ? 'x="0" y="0"' : `x="${f2(ox + it.x)}" y="${f2(it.y)}"`;
        g += `<text class="etq-el" data-line="${it.line}" ${at} font-size="${f2(it.size)}"${sc} xml:space="preserve">${X(it.text)}</text>`;
      } else if (it.bars) {
        let x = ox + it.x; let r = '';
        it.bars.split('').forEach((w, k) => { const wd = +w * it.mod; if (k % 2 === 0) r += `<rect x="${f2(x)}" y="${f2(it.y - it.hmm)}" width="${f2(wd)}" height="${f2(it.hmm)}"/>`; x += wd; });
        const wTot = it.bars.split('').reduce((a, b) => a + +b, 0) * it.mod;
        const hum = it.human ? `<text x="${f2(ox + it.x + wTot / 2)}" y="${f2(it.y + 2.4)}" font-size="2.1" text-anchor="middle" class="etq-hum">${X(it.text)}</text>` : '';
        g += `<g class="etq-el etq-bar" data-line="${it.line}"${tr}>${r}${hum}</g>`;
      } else {
        g += `<rect class="etq-el etq-nobar" data-line="${it.line}" x="${f2(ox + it.x)}" y="${f2(it.y - it.hmm)}" width="14" height="${f2(it.hmm)}"${tr}/>`;
      }
    }
  }
  const TW = n === 1 ? W : (n - 1) * pitch + W;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${f2(TW + 2)} ${f2(H + 2)}" width="${f2((TW + 2) * (opts.zoom || 5))}" height="${f2((H + 2) * (opts.zoom || 5))}" font-family="Arial, Helvetica, sans-serif">${g}</svg>`;
}

/* ───────────── painel ───────────── */
const SAMPLE = { material: 'PR', aaa_codigo: '108288002', descrgrupo: 'ANEL', banho: 'AU+ RB', cor2: 'ZB', tamanho: '06-P', aaa_xmedpedra: '1 MM', cor1: 'CRISTAL', quilates: '1', aaa_endereco: 'A12', preco_mascarado: '013900', aaa_codbarras: '853333' };
const KEY = 'tt.etq';
const loadAll = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export function renderLabelPreview(box, text, ctx) {
  const store = loadAll();
  const k = ctx.key || '(sem nome)';
  const st = store[k] || (store[k] = { row: {}, cols: 1, zoom: 5, fontAdj: 100 });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* sem gravar */ } };
  const lay = parseLayout(text);
  const fields = fieldsOf(text);
  for (const f of fields) if (!(f in st.row)) st.row[f] = SAMPLE[f] ?? SAMPLE[f.toLowerCase()] ?? f;
  const sig = fields.join('|') + '#' + k;
  let ui = box.__etq;
  if (!ui || ui.sig !== sig) {
    box.textContent = '';
    box.className = 'etq';
    const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
    const bar = el('div', 'etq-bar');
    const title = el('div', 'etq-title');
    const ctl = el('div', 'etq-ctl');
    const mk = (label, tip, fn) => { const b = el('button', 'etq-btn', label); b.title = tip; b.onclick = fn; return b; };
    const cur = () => box.__etq.cur; // sempre o estado da última atualização (os botões são criados uma vez só)
    const bCols = mk('', 'Mostra uma etiqueta ou todas as colunas do rolo lado a lado', () => { const c = cur(); c.st.cols = c.st.cols === 1 ? c.lay.cfg.qtd : 1; c.save(); c.refresh(); });
    const bMinus = mk('−', 'Diminuir o desenho', () => { const c = cur(); c.st.zoom = Math.max(2, c.st.zoom - 0.5); c.save(); c.refresh(); });
    const bPlus = mk('+', 'Aumentar o desenho', () => { const c = cur(); c.st.zoom = Math.min(14, c.st.zoom + 0.5); c.save(); c.refresh(); });
    const bCopy = mk('Copiar layout', 'Copia o texto inteiro do layout (já com as posições que você ajustou) para colar no DevMaster', () => { const c = cur(); c.ctx.copy && c.ctx.copy(); bCopy.textContent = '✓ Copiado'; setTimeout(() => { bCopy.textContent = 'Copiar layout'; }, 1300); });
    const adj = el('input', 'etq-adj'); adj.type = 'range'; adj.min = 60; adj.max = 160; adj.step = 5; adj.title = 'Ajuste do tamanho das letras (para calibrar com a etiqueta impressa de verdade)';
    const adjLbl = el('span', 'etq-adjl');
    adj.oninput = () => { const c = cur(); c.st.fontAdj = +adj.value; adjLbl.textContent = 'Letras ' + c.st.fontAdj + '%'; c.save(); c.refresh(); };
    ctl.append(bCols, bMinus, bPlus, adjLbl, adj, bCopy);
    bar.append(title, ctl);
    const pos = el('div', 'etq-pos');
    const posTxt = el('span', 'etq-pos-t');
    const fBtn = (label, tip, d) => { const b = el('button', 'etq-btn etq-fbtn', label); b.title = tip; b.onclick = () => { const c = box.__etq.cur; const o = c.lay.objs.find((x) => x.line === box.__etq.sel); if (!o || o.kind !== 'texto') return; const nf = stepFont(o.font, d); if (nf && nf !== o.font) c.ctx.setFont && c.ctx.setFont(o.line, nf); }; return b; };
    const fMinus = fBtn('A−', 'Letra menor só neste item (troca a fonte no código do layout)', -1);
    const fPlus = fBtn('A+', 'Letra maior só neste item (troca a fonte no código do layout)', 1);
    const size = el('input', 'etq-size'); size.type = 'text'; size.placeholder = 'tam.'; size.size = 5; size.title = 'Tamanho só deste item. Digite os pontos (7 → 9:A07, 10 → 9:A10) ou um fator abaixo de 4 (1,5 = uma vez e meia o tamanho atual) e aperte Enter. O código do layout é trocado.';
    size.onkeydown = (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const c = box.__etq.cur; const o = c.lay.objs.find((x) => x.line === box.__etq.sel); if (!o || o.kind !== 'texto') return; const nf = fontFromInput(o.font, size.value); size.classList.toggle('bad', !nf); if (nf) size.value = String(+nf.slice(3)); if (nf && nf !== o.font) c.ctx.setFont && c.ctx.setFont(o.line, nf); };
    size.oninput = () => size.classList.remove('bad');
    const desel = el('button', 'etq-btn etq-fbtn', '✕ Desmarcar'); desel.title = 'Tira a seleção do item (ou clique num espaço vazio da etiqueta, ou aperte Esc)'; desel.onclick = () => deselect();
    pos.append(posTxt, fMinus, fPlus, size, desel);
    const wrap = el('div', 'etq-svg'); wrap.tabIndex = 0;
    const warn = el('div', 'etq-warn');
    const det = el('details', 'etq-data'); det.open = true;
    const sum = el('summary', '', 'Dados de exemplo (só para esta prévia; o layout não muda)');
    const grid = el('div', 'etq-grid');
    det.append(sum, grid);
    const note = el('div', 'etq-note', 'Arraste um item para mexer na posição: o código do layout muda na hora (Y e X em cm), é só copiar e colar. Clique num item e use as setas (Shift = passo maior); com um texto selecionado, A− / A+ troca só a fonte dele. O controle "Letras %" só calibra o desenho (todos os textos) e não muda o código.');
    // ajuda: fontes e tamanhos que dá para usar (clicar num tamanho aplica no texto selecionado)
    const help = el('details', 'etq-help');
    help.append(el('summary', '', 'Ajuda: fontes, tamanhos e códigos (só uma consulta)'));
    const hb = el('div', 'etq-hbody');
    const chips = (title, desc, list) => {
      hb.append(el('div', 'etq-h1', title));
      if (desc) hb.append(el('div', 'etq-hd', desc));
      const row = el('div', 'etq-chips');
      for (const [font, lab, tip] of list) {
        const b = el('button', 'etq-chip', lab); b.title = tip || '';
        b.onclick = () => { const c = box.__etq.cur; const o = c.lay.objs.find((x) => x.line === box.__etq.sel); if (!o || o.kind !== 'texto') { box.__etq.posTxt.textContent = 'Selecione um texto no desenho para aplicar a fonte ' + font + '.'; return; } if (font !== o.font) c.ctx.setFont && c.ctx.setFont(o.line, font); };
        row.append(b);
      }
      hb.append(row);
    };
    const mmOf = (pt) => (pt * PT).toFixed(1).replace('.', ',');
    chips('Fontes fixas da Argox (9:000 a 9:006)', 'Tamanhos prontos da fonte suave, do menor ao maior. Os pontos abaixo são aproximados.', Object.entries(FONT_PT).map(([f, pt]) => [f, `${f} · ~${pt} pt · ~${mmOf(pt)} mm`, 'Aplicar no texto selecionado']));
    chips('Tamanho livre (9:A + pontos)', 'Escreva 9:A e os pontos com dois dígitos: 9:A07 = 7 pt, 9:A10 = 10 pt, de 9:A04 até 9:A40. Clique para aplicar no texto selecionado.', [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32].map((n) => [`9:A${String(n).padStart(2, '0')}`, `A${String(n).padStart(2, '0')} · ${n} pt`, `${n} pontos (~${mmOf(n)} mm)`]));
    const info = (title, lines) => { hb.append(el('div', 'etq-h1', title)); for (const l of lines) hb.append(el('div', 'etq-hd', l)); };
    info('Esticar a letra (3º e 4º números do Texto)', ['MultH estica na largura e MultV na altura, em números inteiros: 1 normal, 2 dobro, 3 triplo. Com valor diferente de 1 a quebra de linha deixa de funcionar.']);
    info('Rotação (5º número)', ['1 = normal, 2 = girado 90°, 3 = girado 180°, 4 = girado 270°.']);
    info('Código de barras (7º campo do CodBarras)', ['e = Code 128 só com as barras, E = Code 128 com o número embaixo. Só estes dois são desenhados aqui; os outros tipos aparecem como caixa amarela.', 'Altura em unidades da impressora (20 ≈ 0,52 cm). BarraFina: espessura da barra (2 = 2 pontos).']);
    info('Dica', ['O texto cresce para cima e para a direita a partir do ponto (Y, X). Confira se o novo tamanho não invade o vizinho: a prévia avisa em vermelho.']);
    help.append(hb);
    box.append(bar, wrap, pos, warn, det, help, note);
    for (const f of fields) {
      const lab = el('label', 'etq-f'); lab.append(el('span', '', f));
      const inp = el('input'); inp.type = 'text'; inp.value = st.row[f]; inp.spellcheck = false;
      inp.oninput = () => { const c = cur(); c.st.row[f] = inp.value; c.save(); c.refresh(); };
      lab.append(inp); grid.append(lab);
    }
    ui = box.__etq = { sig, title, bCols, adj, adjLbl, wrap, warn, pos, posTxt, fMinus, fPlus, size, desel, sel: 0, cur: null, text };
    wrap.addEventListener('pointerdown', (e) => onDown(e));
    wrap.addEventListener('keydown', (e) => onKey(e));
  }
  ui.text = text;
  ui.cur = { st, save, lay, ctx, refresh };

  function refresh() {
    const t = box.__etq.text;
    const lay2 = parseLayout(t);
    box.__etq.cur.lay = lay2;
    const sc = buildScene(t, st.row, { fontAdj: st.fontAdj });
    const cols = Math.min(st.cols, lay2.cfg.qtd) || 1;
    ui.title.textContent = `${lay2.cfg.descricao || 'Etiqueta'} · ${lay2.cfg.largura} × ${lay2.cfg.altura} cm${lay2.cfg.qtd > 1 ? ` · ${lay2.cfg.qtd} por linha` : ''}${lay2.cfg.impressora ? ' · ' + lay2.cfg.impressora : ''}`;
    ui.bCols.textContent = cols === 1 ? `Ver ${lay2.cfg.qtd} lado a lado` : 'Ver só 1';
    ui.bCols.hidden = lay2.cfg.qtd < 2;
    ui.adj.value = st.fontAdj; ui.adjLbl.textContent = 'Letras ' + st.fontAdj + '%';
    ui.wrap.innerHTML = sceneSvg(sc, cols, { zoom: st.zoom });
    const warns = sc.warns.slice();
    const svg = ui.wrap.querySelector('svg');
    const els = [...svg.querySelectorAll('.etq-el')];
    const first = {}; const boxes = [];
    for (const e of els) {
      const line = +e.dataset.line;
      let b; try { b = e.getBBox(); } catch { continue; }
      // área de clique transparente em volta de cada item (clicar entre as letras também pega)
      const hit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hit.setAttribute('x', b.x - 0.6); hit.setAttribute('y', b.y - 0.6); hit.setAttribute('width', b.width + 1.2); hit.setAttribute('height', b.height + 1.2);
      hit.setAttribute('class', 'etq-hit'); hit.dataset.line = line;
      if (e.getAttribute('transform')) hit.setAttribute('transform', e.getAttribute('transform'));
      e.parentNode.insertBefore(hit, e);
      if (first[line]) continue; first[line] = e;
      if (e.getAttribute('transform')) { const m = e.getCTM(), r0 = svg.getCTM(); if (m && r0) { const inv = r0.inverse().multiply(m); const p = (x, y) => ({ x: inv.a * x + inv.c * y + inv.e, y: inv.b * x + inv.d * y + inv.f }); const a1 = p(b.x, b.y), a2 = p(b.x + b.width, b.y + b.height); b = { x: Math.min(a1.x, a2.x), y: Math.min(a1.y, a2.y), width: Math.abs(a2.x - a1.x), height: Math.abs(a2.y - a1.y) }; } }
      const it = sc.items.find((x) => x.line === line);
      if (it && it.kind === 'texto' && it.rot === 1) b = { x: b.x, width: b.width, y: it.y - 0.73 * it.size, height: 0.93 * it.size }; // só a "tinta" da letra (sem a folga da linha)
      boxes.push({ line, b, e });
    }
    const W = lay2.cfg.largura * 10; const H = lay2.cfg.altura * 10;
    const bad = new Set();
    for (const { line, b } of boxes) if (b.x < -0.3 || b.y < -0.3 || b.x + b.width > W + 0.3 || b.y + b.height > H + 1) { warns.push({ line, msg: `linha ${line}: passa da borda da etiqueta` }); bad.add(line); }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].b; const c = boxes[j].b;
      const ox = Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x); const oy = Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y);
      if (ox > 0.4 && oy > 0.4) { warns.push({ line: boxes[i].line, msg: `linhas ${boxes[i].line} e ${boxes[j].line}: se sobrepõem` }); bad.add(boxes[i].line); bad.add(boxes[j].line); }
    }
    for (const e of els) if (bad.has(+e.dataset.line)) e.classList.add('etq-bad');
    for (const h of svg.querySelectorAll('.etq-hit')) if (+h.dataset.line === ui.sel) h.classList.add('etq-sel');
    const o = ui.sel && lay2.objs.find((x) => x.line === ui.sel);
    const ft = o && o.kind === 'texto' ? fontPt(o.font, 1) : null;
    ui.posTxt.textContent = o ? `Linha ${o.line} · Y ${o.y.toFixed(2)} cm · X ${o.x.toFixed(2)} cm${o.kind === 'texto' ? ` · fonte ${o.font}${ft && ft.known ? ' (' + ft.pt + ' pt)' : ''}` : ''}` : 'Clique num item para selecionar; arraste para mover.';
    ui.fMinus.hidden = ui.fPlus.hidden = !(o && o.kind === 'texto' && stepFont(o.font, 1));
    ui.size.hidden = !(o && o.kind === 'texto');
    ui.desel.hidden = !o;
    if (ft && document.activeElement !== ui.size) ui.size.value = ft.known ? String(ft.pt).replace('.', ',') : '';
    ui.warn.textContent = '';
    ui.warn.hidden = !warns.length;
    for (const w of warns.slice(0, 12)) { const d = document.createElement('div'); d.textContent = '⚠ ' + w.msg; d.onclick = () => ctx.goto && ctx.goto(w.line); ui.warn.append(d); }
  }

  // clicar = selecionar (e ir à linha); arrastar = mudar Y e X (cm, passo de 0,01) direto no código do layout, ao vivo
  function onDown(e) {
    const t = e.target.closest && e.target.closest('.etq-hit, .etq-el'); if (!t) { if (ui.sel && !(e.target.closest && e.target.closest('input, button'))) deselect(); return; }
    const c = box.__etq.cur;
    const line = +t.dataset.line; const svg = ui.wrap.querySelector('svg');
    const o = c.lay.objs.find((x) => x.line === line); if (!o) return;
    e.preventDefault(); ui.wrap.focus();
    ui.sel = line;
    const mmPerPx = svg.viewBox.baseVal.width / svg.getBoundingClientRect().width;
    const x0 = e.clientX; const y0 = e.clientY; let moved = false;
    const at = (ev) => ({ y: Math.max(0, Math.round((o.y + ((ev.clientY - y0) * mmPerPx) / 10) * 100) / 100), x: Math.max(0, Math.round((o.x + ((ev.clientX - x0) * mmPerPx) / 10) * 100) / 100) });
    const mv = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      moved = true; const p = at(ev);
      box.__etq.cur.ctx.moveTo && box.__etq.cur.ctx.moveTo(line, p.y.toFixed(2), p.x.toFixed(2)); // o editor muda; a prévia redesenha logo em seguida
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (!moved) { box.__etq.cur.refresh(); box.__etq.cur.ctx.goto && box.__etq.cur.ctx.goto(line); }
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    box.__etq.cur.refresh();
  }
  function deselect() { box.__etq.sel = 0; box.__etq.cur.refresh(); }
  function onKey(e) {
    if (e.key === 'Escape' && ui.sel) { e.preventDefault(); deselect(); return; }
    if (!ui.sel || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    const c = box.__etq.cur; const o = c.lay.objs.find((x) => x.line === ui.sel); if (!o) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.1 : 0.01;
    let y = o.y; let x = o.x;
    if (e.key === 'ArrowUp') y -= step; else if (e.key === 'ArrowDown') y += step; else if (e.key === 'ArrowLeft') x -= step; else x += step;
    c.ctx.moveTo && c.ctx.moveTo(ui.sel, Math.max(0, Math.round(y * 100) / 100).toFixed(2), Math.max(0, Math.round(x * 100) / 100).toFixed(2));
  }
  refresh();
}
