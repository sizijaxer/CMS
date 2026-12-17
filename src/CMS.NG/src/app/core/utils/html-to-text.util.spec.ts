import { htmlToText } from './html-to-text.util';

describe('htmlToText', () => {
  const cases: [name: string, input: string | null, output: string][] = [
    ['null', null, ''],
    ['an empty string', '', ''],
    ['plain text with line breaks', '第一行\n第二行\n\n第四行', '第一行\n第二行\n\n第四行'],
    ['CRLF', 'A\r\nB', 'A\nB'],
    ['a paragraph in an item', '<ul><li><p>A</p></li></ul>', '• A'],
    ['a paragraph in a numbered item', '<ol><li><p>A</p></li></ol>', '1. A'],
    ['spaces between items', '<ul> <li>A</li> <li>B</li></ul>', '• A\n• B'],
    ['spaces between numbered items', '<ol> <li>A</li> <li>B</li></ol>', '1. A\n2. B'],
    ['one item per source line', '<ul>\n  <li>A</li>\n  <li>B</li>\n</ul>', '• A\n• B'],
    ['a list that starts at 3', '<ol start="3"><li>A</li><li>B</li></ol>', '3. A\n4. B'],
    ['a nested list', '<ul><li>A<ul><li>B</li></ul></li></ul>', '• A\n　　• B'],
    ['a nested numbered list', '<ol><li>A<ol><li>B</li></ol></li><li>C</li></ol>', '1. A\n　　1. B\n2. C'],
    ['a list directly in an item', '<ul><li><ul><li>A</li></ul></li></ul>', '• • A'],
    ['text after a nested list', '<ul><li>A<ul><li>B</li></ul>C</li></ul>D', '• A\n　　• B\nC\nD'],
    ['a line break in an item', '<ul><li>A<br>B</li></ul>', '• A\nB'],
    ['an item that starts with a line break', '<ul><li><br>A</li></ul>', '• A'],
    ['text directly before a list', 'A<ul><li>B</li></ul>', 'A\n• B'],
    ['an item without a list', '<li>A</li>', '• A'],
    ['br and a source line break', 'A<br>\nB', 'A\nB'],
    ['br, spaces and a source line break', 'A<br /> \r\n  B', 'A\nB'],
    ['two br', 'A<br><br>B', 'A\n\nB'],
    ['an upper-case tag', 'A<BR>B', 'A\nB'],
    ['br before a closing paragraph', '<p>A<br></p><p>B</p>', 'A\nB'],
    ['many blank lines', 'A<br><br><br><br>B\n\n\n\nC', 'A\n\nB\n\nC'],
    ['an empty paragraph', '<p>&nbsp;</p>', ''],
    ['an empty paragraph between two', '<p>A</p><p>&nbsp;</p><p>B</p>', 'A\n\nB'],
    ['an empty item', '<ul><li>&nbsp;</li></ul>', ''],
    ['an empty item between two', '<ul><li>A</li><li></li><li>B</li></ul>', '• A\n• B'],
    ['only full-width spaces', '　　', ''],
    ['a full-width indent', '　　A \n　B', '　　A\n　B'],
    ['headings and a rule', '<h3>A</h3>B<hr>C', 'A\nB\nC'],
    ['a source line break next to a block', 'A\n<p>B</p>\nC', 'A\nB\nC'],
    ['inline tags', '<b>A</b><span style="color:red">B</span> <font size="2">C</font>', 'AB C'],
    [
      'a table',
      '<table>\n<tbody>\n<tr><td>A</td>\n<td>B</td></tr>\n<tr><td>C</td></tr></tbody></table>',
      'A\nB\nC',
    ],
    ['cells without a table (known limit)', '<tr><td>A</td><td>B</td></tr>', 'AB'],
    ['a link', '<a href="https://a.tw/x?b=1&amp;c=2">A</a>', 'A (https://a.tw/x?b=1&c=2)'],
    ['a link with a space in front', '<a href=" https://a.tw">A</a>', 'A (https://a.tw)'],
    ['a link that shows its URL', '<a href="https://a.tw">https://a.tw</a>', 'https://a.tw'],
    ['a relative link', '<a href="/x">A</a>', 'A'],
    ['a mail link', '<a href="mailto:a@b.tw">A</a>', 'A'],
    ['text that looks like a tag', '<需求變更> List<T> a < b', '<需求變更> List<T> a < b'],
    ['an unknown tag', '<svg>A</svg>', '<svg>A</svg>'],
    ['a known tag that is never finished', 'A <b', 'A <b'],
    ['entities', 'A &amp; B &lt;b&gt; &#20013; R&D &copy C', 'A & B <b> 中 R&D &copy C'],
    ['comments and a doctype', '<!DOCTYPE html><!-- A\n<b> -->B<![endif]-->C', 'BC'],
    ['a comment that is never closed', 'A <!-- B', 'A <!-- B'],
    [
      'a whole document',
      '<html><head><meta charset="utf-8"><title>T</title><style>p{}</style></head><body><p>A</p></body></html>',
      'A',
    ],
    ['dropped tags in the middle', 'A<style>p{}</style>B<iframe src="x">C</iframe>D', 'ABD'],
    ['an unclosed iframe', 'A<iframe src="x">B', 'AB'],
    ['an unclosed style after a closed one', '<style>p{}</style>A<style>B', 'AB'],
    ['closing tags that were never opened', 'A</b></p>B</div>', 'A\nB'],
    ['tags closed in the wrong order', '<b><i>A</b>B</i>', 'AB'],
  ];
  for (const [name, input, output] of cases) {
    it(`converts ${name}`, () => expect(htmlToText(input)).toBe(output));
  }

  it('never runs stored markup', async () => {
    const state = window as unknown as { htmlToTextRan?: boolean };
    const text = htmlToText(
      'A<script>window.htmlToTextRan = true</script><img src="x" onerror="window.htmlToTextRan = true">B',
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(text).toBe('AB');
    expect(state.htmlToTextRan).toBeUndefined();
  });
});
