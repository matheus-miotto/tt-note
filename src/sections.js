// "Separar por títulos": um .md aparece como uma pasta, com um item por "# Título".
// É só visualização: nada é criado no disco. Ao abrir um item, o resto da nota fica escondido no editor.
import { EditorState, StateEffect, StateField, Prec, Transaction } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

export const LOOSE_TITLE = 'Sem vínculo';

// Itens da nota, na ordem: um por título de nível 1 e, no fim, o texto solto antes do primeiro título
export function parseSections(doc) {
  const out = []; let fence = null; let start = 1;
  if (doc.lines > 1 && doc.line(1).text.trim() === '---') { // frontmatter
    for (let l = 2; l <= doc.lines; l++) if (doc.line(l).text.trim() === '---') { start = l + 1; break; }
  }
  let looseText = false;
  for (let l = start; l <= doc.lines; l++) {
    const t = doc.line(l).text;
    const f = /^\s*(`{3,}|~{3,})(.*)$/.exec(t);
    if (fence) { // "#" dentro de bloco de código é comentário, não título
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
    } else if (f) fence = f[1];
    else {
      const h = /^#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(t);
      if (h && h[1].trim()) {
        const prev = out[out.length - 1]; if (prev) prev.to = doc.line(l - 1).to;
        out.push({ title: h[1].replace(/\*\*|__|`|\[\[|\]\]/g, '').trim(), from: doc.line(l).from, to: doc.length });
        continue;
      }
    }
    if (!out.length && t.trim()) looseText = true;
  }
  if (out.length && looseText) out.push({ title: LOOSE_TITLE, loose: true, from: 0, to: Math.max(0, out[0].from - 1) });
  return out;
}

export const setSection = StateEffect.define(); // { from, to } ou null (nota inteira)

export const sectionField = StateField.define({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setSection)) return e.value;
    if (!v || !tr.docChanged) return v;
    const from = tr.changes.mapPos(v.from, -1); const to = tr.changes.mapPos(v.to, 1);
    return { from, to: Math.max(from, to) };
  },
});

class BackBar extends WidgetType {
  eq() { return true; }
  toDOM(view) {
    const d = document.createElement('div'); d.className = 'cm-secbar';
    const b = document.createElement('button'); b.textContent = 'Ver o arquivo inteiro';
    b.onmousedown = (e) => { e.preventDefault(); e.stopPropagation(); view.dispatch({ effects: [setSection.of(null), EditorView.scrollIntoView(view.state.selection.main.head, { y: 'center' })] }); };
    d.append(b);
    return d;
  }
  ignoreEvent() { return true; }
}

const hidden = (state) => {
  const s = state.field(sectionField); if (!s) return Decoration.none;
  const list = []; const len = state.doc.length;
  // a barra "ver inteiro" fica sempre em cima do item
  if (s.from > 0) list.push(Decoration.replace({ block: true, widget: new BackBar() }).range(0, s.from - 1));
  else list.push(Decoration.widget({ block: true, side: -1, widget: new BackBar() }).range(0));
  if (s.to < len) list.push(Decoration.replace({ block: true }).range(s.to + 1, len));
  return Decoration.set(list);
};

export const sectionExt = () => [
  sectionField,
  Prec.highest(EditorView.decorations.compute(['doc', sectionField], hidden)), // vence tabelas e imagens do Live Preview
  // o que está escondido não pode ser apagado sem querer (Backspace no começo, substituir tudo…):
  // de cada edição sua só passa o que cai dentro do item
  EditorState.transactionFilter.of((tr) => {
    const s = tr.startState.field(sectionField);
    if (!s || !tr.docChanged || !(tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('move'))) return tr;
    const keep = []; let cut = false;
    tr.changes.iterChanges((from, to, _f, _t, insert) => { if (from >= s.from && to <= s.to) keep.push({ from, to, insert }); else cut = true; });
    if (!cut) return tr;
    return keep.length ? { changes: keep, userEvent: tr.annotation(Transaction.userEvent) } : [];
  }),
  EditorState.transactionFilter.of((tr) => {
    const s = tr.startState.field(sectionField);
    if (!s || tr.docChanged || !tr.selection || tr.effects.some((e) => e.is(setSection))) return tr;
    const out = tr.newSelection.ranges.some((r) => r.from < s.from || r.to > s.to);
    if (!out) return tr;
    // busca e "ir para linha" saem da separação; teclado e mouse ficam dentro dela
    if (tr.isUserEvent('select.search') || !tr.isUserEvent('select')) return [tr, { effects: setSection.of(null) }];
    const clamp = (p) => Math.max(s.from, Math.min(s.to, p));
    const m = tr.newSelection.main;
    return [tr, { selection: { anchor: clamp(m.anchor), head: clamp(m.head) }, sequential: true }];
  }),
];
