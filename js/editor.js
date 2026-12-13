// Rich-text notes: colours, highlights, bold/italic/underline, Ctrl+1..8 colour shortcuts,
// plain-text paste by default (Ctrl+Shift+V keeps formatting), and copy plain / copy formatted.

export const TEXT_COLOURS = [
  { name: 'Red', value: '#c62828' },
  { name: 'Orange', value: '#e65100' },
  { name: 'Amber', value: '#b7791f' },
  { name: 'Green', value: '#2e7d32' },
  { name: 'Blue', value: '#1565c0' },
  { name: 'Purple', value: '#6a1b9a' },
  { name: 'Grey', value: '#616161' },
  { name: 'Black', value: '#111111' },
];

export const HIGHLIGHTS = [
  { name: 'Yellow', value: '#fff176' },
  { name: 'Green', value: '#b9f6ca' },
  { name: 'Pink', value: '#ffcdd2' },
  { name: 'Blue', value: '#bbdefb' },
];

const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'SPAN', 'FONT', 'DIV', 'P', 'BR', 'UL', 'OL', 'LI',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'SUB', 'SUP']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE', 'META', 'LINK', 'SVG', 'MATH']);
const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i;

/**
 * Keep only simple formatting: the tags above, and colour / background colour / bold / italic / underline styles.
 * Everything else (scripts, links, images, event handlers, fonts, sizes) is removed.
 */
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  const out = document.createElement('div');
  const walk = (src, dst) => {
    for (const node of Array.from(src.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        dst.append(document.createTextNode(node.nodeValue));
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName.toUpperCase();
        if (DROP_WITH_CONTENT.has(tag)) continue;
        if (!ALLOWED_TAGS.has(tag)) { walk(node, dst); continue; }
        const el = document.createElement(tag === 'FONT' ? 'span' : tag.toLowerCase());
        const colour = node.style?.color || (tag === 'FONT' ? node.getAttribute('color') : '');
        const bg = node.style?.backgroundColor;
        if (colour && SAFE_COLOUR.test(colour.trim())) el.style.color = colour.trim();
        if (bg && SAFE_COLOUR.test(bg.trim())) el.style.backgroundColor = bg.trim();
        const fw = node.style?.fontWeight;
        if (fw === 'bold' || Number(fw) >= 600) el.style.fontWeight = 'bold';
        if (node.style?.fontStyle === 'italic') el.style.fontStyle = 'italic';
        if ((node.style?.textDecoration || node.style?.textDecorationLine || '').includes('underline')) el.style.textDecoration = 'underline';
        if (tag === 'TD' || tag === 'TH') {
          const span = node.getAttribute('colspan');
          if (span && /^\d{1,2}$/.test(span)) el.setAttribute('colspan', span);
        }
        walk(node, el);
        dst.append(el);
      }
    }
  };
  walk(doc.body, out);
  return out.innerHTML;
}

/** Plain text of the editor, with line breaks kept. */
export function plainText(el) {
  return (el.innerText || '').replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

async function copyRich(html, text) {
  if (navigator.clipboard && window.ClipboardItem) {
    const item = new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    });
    await navigator.clipboard.write([item]);
    return;
  }
  legacyCopy(html, text);
}

function legacyCopy(html, text) {
  const onCopy = (e) => {
    e.preventDefault();
    if (html) e.clipboardData.setData('text/html', html);
    e.clipboardData.setData('text/plain', text);
  };
  document.addEventListener('copy', onCopy, { once: true });
  document.execCommand('copy');
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    legacyCopy('', text);
  }
}

/**
 * Turn an element into the notes editor.
 * onChange(html) is called a moment after typing stops.
 */
export function createEditor({ toolbar, area, onChange, onFlash }) {
  let timer = null;
  let keepFormattingOnNextPaste = false;
  area.contentEditable = 'true';
  area.spellcheck = true;
  document.execCommand('styleWithCSS', false, true);

  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => onChange(area.innerHTML), 600);
  };

  const exec = (cmd, value = null) => {
    area.focus();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, value);
    changed();
  };

  // Toolbar
  toolbar.innerHTML = '';
  const group = (label) => {
    const g = document.createElement('div');
    g.className = 'tb-group';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    toolbar.append(g);
    return g;
  };
  const button = (g, { label, title, cls = '', style = '', onClick }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tb-btn ${cls}`;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = label;
    if (style) b.style.cssText = style;
    // Keep the text selection when the toolbar is clicked.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', onClick);
    g.append(b);
  };

  const fmt = group('Formatting');
  button(fmt, { label: '<b>B</b>', title: 'Bold (Ctrl+B)', onClick: () => exec('bold') });
  button(fmt, { label: '<i>I</i>', title: 'Italic (Ctrl+I)', onClick: () => exec('italic') });
  button(fmt, { label: '<u>U</u>', title: 'Underline (Ctrl+U)', onClick: () => exec('underline') });

  const colours = group('Text colours');
  TEXT_COLOURS.forEach((c, i) => button(colours, {
    label: 'A', title: `${c.name} text (Ctrl+${i + 1})`, cls: 'tb-colour', style: `color:${c.value}`,
    onClick: () => exec('foreColor', c.value),
  }));

  const hl = group('Highlights');
  HIGHLIGHTS.forEach((c) => button(hl, {
    label: '&nbsp;', title: `${c.name} highlight`, cls: 'tb-highlight', style: `background:${c.value}`,
    onClick: () => exec('hiliteColor', c.value),
  }));
  button(hl, { label: '⌫', title: 'Remove highlight', onClick: () => exec('hiliteColor', 'transparent') });

  const clear = group('Clear');
  button(clear, { label: 'Clear formatting', title: 'Clear formatting from the selection', cls: 'tb-text', onClick: () => exec('removeFormat') });

  // Shortcuts
  area.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey && !e.shiftKey && /^[1-8]$/.test(e.key)) {
      e.preventDefault();
      exec('foreColor', TEXT_COLOURS[Number(e.key) - 1].value);
      return;
    }
    if (e.ctrlKey && e.shiftKey && (e.key === 'V' || e.key === 'v')) {
      keepFormattingOnNextPaste = true;
      setTimeout(() => { keepFormattingOnNextPaste = false; }, 1000);
    }
  });

  // Paste: plain text unless Ctrl+Shift+V
  area.addEventListener('paste', (e) => {
    const data = e.clipboardData;
    if (!data) return;
    e.preventDefault();
    const html = data.getData('text/html');
    if (keepFormattingOnNextPaste && html) {
      document.execCommand('insertHTML', false, sanitizeHtml(html));
    } else {
      const text = data.getData('text/plain');
      document.execCommand('insertText', false, text);
    }
    keepFormattingOnNextPaste = false;
    changed();
  });

  // Drops of rich content are treated the same as a plain paste.
  area.addEventListener('drop', (e) => {
    const text = e.dataTransfer?.getData('text/plain');
    if (text == null) return;
    e.preventDefault();
    document.execCommand('insertText', false, text);
    changed();
  });

  area.addEventListener('input', changed);

  return {
    setHtml(html) {
      clearTimeout(timer);
      area.innerHTML = sanitizeHtml(html || '');
    },
    getHtml() {
      return area.innerHTML;
    },
    /** Save straight away (before lock, switching task, etc). */
    flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        onChange(area.innerHTML);
      }
    },
    async copyPlain() {
      await copyText(plainText(area));
      onFlash?.('Notes copied as plain text');
    },
    async copyFormatted() {
      await copyRich(`<div>${sanitizeHtml(area.innerHTML)}</div>`, plainText(area));
      onFlash?.('Notes copied with formatting');
    },
    scrollToEnd() {
      area.scrollTop = area.scrollHeight;
    },
  };
}
