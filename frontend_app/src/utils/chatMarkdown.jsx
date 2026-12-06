import { API_BASE } from '../config';

const parseInline = (str) => {
  let escaped = str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Convert markdown links [label](url) into safe clickable links before emphasis/stripping
  escaped = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, rawUrl) => {
    const isRelativeApi = rawUrl.startsWith('/api/');
    const isHttp = /^https?:\/\//i.test(rawUrl);
    if (!isRelativeApi && !isHttp) {
      return label;
    }
    const href = isRelativeApi ? `${API_BASE}${rawUrl}` : rawUrl;
    const safeHref = href.replace(/"/g, '&quot;');
    return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 font-semibold text-primary-500 hover:text-primary-600 dark:text-primary-400 underline underline-offset-2">${label}</a>`;
  });

  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-main">$1</strong>');
  escaped = escaped.replace(/\*([^*\n]+)\*/g, '<em class="italic">$1</em>');
  escaped = escaped.replace(/(^|[\s(])_([^_\n]+)_([\s).,!?:;]|$)/g, '$1<em class="italic">$2</em>$3');
  escaped = escaped.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-muted/20 font-mono text-xs">$1</code>');
  // Strip any stray unmatched markdown asterisks/underscores
  escaped = escaped.replace(/\*\*/g, '').replace(/(^|\s)_+|_+(\s|$)/g, '$1$2');
  return escaped;
};

export function renderChatMarkdown(text) {
  if (!text) return null;

  const lines = text.split('\n');
  const renderedElements = [];
  let inList = false;
  let listItems = [];
  let tableRows = [];

  const flushList = (keyPrefix) => {
    if (inList && listItems.length > 0) {
      renderedElements.push(
        <ul key={`list-${keyPrefix}`} className="list-disc pl-5 my-2 space-y-1">
          {listItems}
        </ul>
      );
      listItems = [];
      inList = false;
    }
  };

  const flushTable = (keyPrefix) => {
    if (tableRows.length === 0) return;
    const validRows = tableRows.filter((row) => !/^\|[\s:|-]+\|$/.test(row.trim()));
    if (validRows.length > 0) {
      const parseCells = (row) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseCells(validRows[0]);
      const body = validRows.slice(1).map(parseCells);
      renderedElements.push(
        <div key={`tbl-${keyPrefix}`} className="my-2.5 overflow-x-auto rounded-xl border border-surface-divider dark:border-divider/15">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-deep/60">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="px-3 py-2 font-bold text-main border-b border-surface-divider dark:border-divider/15"
                    dangerouslySetInnerHTML={{ __html: parseInline(h) }}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-b last:border-b-0 border-surface-divider/50 dark:border-divider/10">
                  {r.map((c, ci) => (
                    <td
                      key={ci}
                      className="px-3 py-2 text-muted"
                      dangerouslySetInnerHTML={{ __html: parseInline(c) }}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    tableRows = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushList(i);
      tableRows.push(trimmed);
      continue;
    } else if (tableRows.length > 0) {
      flushTable(i);
    }

    if (trimmed.startsWith('#### ')) {
      flushList(i);
      renderedElements.push(
        <h5
          key={i}
          className="font-head font-bold text-xs mt-2.5 mb-1 text-primary-500 dark:text-primary-300"
          dangerouslySetInnerHTML={{ __html: parseInline(trimmed.substring(5)) }}
        />
      );
    } else if (trimmed.startsWith('### ')) {
      flushList(i);
      renderedElements.push(
        <h4
          key={i}
          className="font-head font-extrabold text-xs sm:text-sm mt-3 mb-1.5 text-primary-600 dark:text-primary-300"
          dangerouslySetInnerHTML={{ __html: parseInline(trimmed.substring(4)) }}
        />
      );
    } else if (trimmed.startsWith('## ')) {
      flushList(i);
      renderedElements.push(
        <h3
          key={i}
          className="font-head font-extrabold text-sm mt-3.5 mb-1.5 text-primary-600 dark:text-primary-300"
          dangerouslySetInnerHTML={{ __html: parseInline(trimmed.substring(3)) }}
        />
      );
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\.\s+/.test(trimmed)) {
      inList = true;
      const isSub = line.startsWith('  ') || line.startsWith('\t');
      const contentText = /^\d+\.\s+/.test(trimmed)
        ? trimmed
        : trimmed.substring(2);
      listItems.push(
        <li
          key={`li-${i}`}
          className={`text-muted leading-relaxed text-xs sm:text-sm list-item ${isSub ? 'ml-5 list-[circle] pl-1 opacity-90' : 'pl-0.5'}`}
          style={isSub ? { listStyleType: 'circle' } : {}}
          dangerouslySetInnerHTML={{ __html: parseInline(contentText) }}
        />
      );
    } else if (trimmed.startsWith('> ')) {
      flushList(i);
      renderedElements.push(
        <div
          key={i}
          className="my-2 p-2.5 rounded-lg border-l-4 border-amber-500 bg-amber-500/10 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
          dangerouslySetInnerHTML={{ __html: parseInline(trimmed.substring(2)) }}
        />
      );
    } else {
      flushList(i);
      if (trimmed === '') {
        renderedElements.push(<div key={`spacer-${i}`} className="h-1.5" />);
      } else {
        renderedElements.push(
          <p
            key={i}
            className="leading-relaxed text-main/90"
            dangerouslySetInnerHTML={{ __html: parseInline(line) }}
          />
        );
      }
    }
  }

  flushList('end');
  flushTable('end');

  return <div className="space-y-1 text-xs sm:text-sm">{renderedElements}</div>;
}
