/**
 * Renders assistant Markdown safely: raw HTML is escaped, only http(s)/mailto
 * and kept: links survive, kept: links become citation buttons.
 */
import { Marked } from 'marked';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const marked = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html(token) {
      return esc(token.text);
    },
    image(token) {
      return esc(token.text || '');
    },
    link(token) {
      const href = token.href ?? '';
      const text = this.parser.parseInline(token.tokens);
      const m = /^kept:(note|attachment)\/([\w-]+)(?:#page=(\d+))?$/.exec(href);
      if (m) {
        return `<button type="button" class="cite" data-kind="${m[1]}" data-id="${esc(m[2])}"${m[3] ? ` data-page="${m[3]}"` : ''}>${m[1] === 'attachment' ? '📄 ' : '↗ '}${text}</button>`;
      }
      if (/^(https?:|mailto:)/i.test(href)) return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
      return text;
    },
  },
});

export function renderChatMarkdown(md: string): string {
  return marked.parse(md, { async: false }) as string;
}
