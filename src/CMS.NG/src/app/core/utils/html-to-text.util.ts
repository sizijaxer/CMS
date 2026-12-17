/**
 * Every tag `htmlToText` treats as markup; any other `<...>` is printed as text, because course text holds things like
 * `List<T>`. To support another tag, add it here, and to BLOCK_TAGS when it starts a new line. The SQL that finds the
 * tags stored today is in docs/feature-notes.md.
 */
export const KNOWN_TAGS =
  'a b blockquote body br center code dd div dl dt em font h1 h2 h3 h4 h5 h6 head hr html i iframe img li meta ol p ' +
  'pre script small span strong style sub sup table tbody td tfoot th thead title tr u ul';

const BLOCK_TAGS = new Set(
  'p div h1 h2 h3 h4 h5 h6 ul ol li blockquote pre dl dt dd table tr td th hr'.split(' '),
);
/** Dropped together with their content. */
const DROPPED_TAGS = ['head', 'title', 'style', 'script', 'iframe'];

const MARKUP = new RegExp(
  [
    '<!--[\\s\\S]*?-->',
    '<!(?!--)[^>]*>',
    `</?(?:${KNOWN_TAGS.replaceAll(' ', '|')})(?=[\\s/>])[^>]*>`,
    '<',
    '&(?!(?:#\\d+|#x[\\da-f]+|[a-z][\\da-z]*);)',
  ].join('|'),
  'gi',
);

/** Indent and marker are kept apart from the text, so no later rule has to look for them in it. */
interface Line {
  indent: string;
  marker: string;
  text: string;
}

/** What stands before or after a run of text. */
type Edge = 'block' | 'br';

/**
 * The plain text of a stored long text field, which can be plain text, HTML or a mix. Nothing in it runs or loads, and
 * the result must be shown as text. Known limits: table cells without a `<table>` run together, and a `<head>` in the
 * middle of a field loses only its tag.
 */
export function htmlToText(value: string | null): string {
  return value ? joinLines(toLines(escapeText(value))) : '';
}

/** Step 1: escapes everything that is not a known tag or a complete entity, so the parser keeps it as text. */
function escapeText(value: string): string {
  const html = value.replace(/\r\n?/g, '\n').replace(MARKUP, (match) => {
    if (match === '<') return '&lt;';
    if (match === '&') return '&amp;';
    return match.startsWith('<!') ? '' : match;
  });
  return DROPPED_TAGS.reduce(removeUnclosed, html);
}

/** Without its closing tag, one of these would swallow the rest of the field: remove the opening tag only. */
function removeUnclosed(html: string, tag: string): string {
  const lastClose = html.search(new RegExp(`</${tag}[\\s/>](?![\\s\\S]*</${tag}[\\s/>])`, 'i'));
  return html.replace(new RegExp(`<${tag}(?=[\\s/>])[^>]*>`, 'gi'), (match, offset: number) =>
    offset > lastClose ? '' : match,
  );
}

/** Step 2: parses the HTML into lines. DOMParser runs no script and loads nothing. */
function toLines(html: string): Line[] {
  const lines: Line[] = [];
  let level = 0;
  let line: Line = { indent: '', marker: '', text: '' };
  let run = '';
  let before: Edge = 'block';

  const startLine = () => (line = { indent: '\u3000\u3000'.repeat(level), marker: '', text: '' });
  const hasOnlyMarker = () => line.marker !== '' && isBlank(line.text);
  const endLine = () => {
    if (hasOnlyMarker()) {
      line.text = '';
      return;
    }
    lines.push(line);
    startLine();
  };

  /** Adds the text collected since the last edge, without the line breaks that only lay out the source. */
  const flush = (after: Edge) => {
    let text = run;
    if (before === 'br') text = text.replace(/^[ \t]*\n[ \t]*/, '');
    if (before === 'block') text = text.replace(/^[ \t\n]*\n[ \t\n]*/, '');
    if (after === 'block') text = text.replace(/[ \t\n]*\n[ \t\n]*$/, '');
    if ((before === 'block' || after === 'block') && /^[ \t\n]*$/.test(text)) text = '';
    text.split('\n').forEach((part, index) => {
      if (index > 0) endLine();
      line.text += part;
    });
    run = '';
    before = after;
  };

  const blockEdge = () => {
    flush('block');
    if (line.text !== '') endLine();
    else if (!line.marker) startLine();
  };

  const visitItem = (item: Element, marker: string) => {
    blockEdge();
    line.marker += marker;
    visitChildren(item);
    blockEdge();
    if (hasOnlyMarker()) startLine();
  };

  const visitList = (list: Element, numbered: boolean) => {
    blockEdge();
    let number = numbered ? (list as HTMLOListElement).start : 0;
    const nested = !!list.parentElement?.closest('ul, ol');
    if (nested) level++;
    if (!line.marker) startLine();
    for (const child of Array.from(list.childNodes)) {
      if (child.nodeName === 'LI') visitItem(child as Element, numbered ? `${number++}. ` : '• ');
      else visit(child);
    }
    blockEdge();
    if (nested) level--;
    if (!line.marker) startLine();
  };

  const visitLink = (link: Element) => {
    visitChildren(link);
    const text = link.textContent!.trim();
    // The attribute, not `.href`: that would turn a relative link into an address of this site.
    const url = (link.getAttribute('href') ?? '').trim();
    if (text && text !== url && /^https?:\/\//i.test(url)) run += ` (${url})`;
  };

  const visitChildren = (parent: Node) => Array.from(parent.childNodes).forEach(visit);

  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      run += node.nodeValue;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.localName;
    if (DROPPED_TAGS.includes(tag)) return;
    if (tag === 'br') {
      flush('br');
      endLine();
    } else if (tag === 'ul' || tag === 'ol') visitList(element, tag === 'ol');
    else if (tag === 'li') visitItem(element, '• ');
    else if (tag === 'a') visitLink(element);
    else if (BLOCK_TAGS.has(tag)) {
      blockEdge();
      visitChildren(element);
      blockEdge();
    } else visitChildren(element);
  };

  visitChildren(new DOMParser().parseFromString(html, 'text/html').body);
  blockEdge();
  return lines;
}

/** Step 3: joins the lines, with at most one blank line in a row and none at the ends. */
function joinLines(lines: Line[]): string {
  return lines
    .map(({ indent, marker, text }) =>
      // Not trim(): it would also remove U+3000, which course text uses as an indent.
      isBlank(text) ? '' : indent + marker + text.replace(/^[ \t\u00a0]+|[ \t\u00a0]+$/g, ''),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

function isBlank(text: string): boolean {
  return text.trim() === '';
}
