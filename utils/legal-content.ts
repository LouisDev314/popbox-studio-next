/**
 * Legal documents are written by the admin as plain text with a light convention:
 * "1. Overview" section titles, short title-only lines as sub-headings, "- " bullet lists,
 * and "---" between sections. This turns that text into blocks the page can render as real
 * headings and lists (WCAG 1.3.1) instead of literal dashes.
 */
export type LegalContentBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'list'; items: string[] }
  | { type: 'separator' };

const LIST_ITEM = /^\s*[-*•]\s+(.*)$/;
const MARKDOWN_HEADING = /^(#{1,3})\s+(.+)$/;
const NUMBERED_SECTION = /^\d+\.\s+\S/;
const ENDS_LIKE_A_SENTENCE = /[.!?:;,]$/;
// Contact lines ("ca.support@popboxstudio.com", a URL) stand alone but are content, not titles.
const LOOKS_LIKE_CONTACT = /@|https?:\/\/|www\./i;

function readHeading(line: string): LegalContentBlock | null {
  const markdown = MARKDOWN_HEADING.exec(line);
  if (markdown) {
    return { type: 'heading', level: markdown[1].length <= 2 ? 2 : 3, text: markdown[2].trim() };
  }

  if (ENDS_LIKE_A_SENTENCE.test(line) || LOOKS_LIKE_CONTACT.test(line)) {
    return null;
  }

  if (NUMBERED_SECTION.test(line) && line.length <= 80) {
    return { type: 'heading', level: 2, text: line };
  }

  if (line.length <= 60) {
    return { type: 'heading', level: 3, text: line };
  }

  return null;
}

export function parseLegalContent(content: string): LegalContentBlock[] {
  const blocks: LegalContentBlock[] = [];

  for (const rawBlock of content.replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const lines = rawBlock.split('\n').map((line) => line.trim()).filter(Boolean);

    if (lines.length === 0) continue;

    if (lines.length === 1 && /^-{3,}$/.test(lines[0])) {
      blocks.push({ type: 'separator' });
      continue;
    }

    const heading = lines.length === 1 && !LIST_ITEM.test(lines[0]) ? readHeading(lines[0]) : null;
    if (heading) {
      blocks.push(heading);
      continue;
    }

    // A block can mix a lead-in line ("You must not:") with the list that follows it.
    let paragraph: string[] = [];
    let list: string[] = [];
    const flushParagraph = () => {
      if (paragraph.length) blocks.push({ type: 'paragraph', lines: paragraph });
      paragraph = [];
    };
    const flushList = () => {
      if (list.length) blocks.push({ type: 'list', items: list });
      list = [];
    };

    for (const line of lines) {
      const item = LIST_ITEM.exec(line);
      if (item) {
        flushParagraph();
        list.push(item[1]);
      } else {
        flushList();
        paragraph.push(line);
      }
    }

    flushParagraph();
    flushList();
  }

  return blocks;
}
