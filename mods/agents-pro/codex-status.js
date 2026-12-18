// Updated: 2026-12-18 23:19
// Version: 1.1
// 1.1: recognize Codex task progress, model, effort and context without retaining terminal rows.

// Accept only complete fields. In particular, quota percentages are not context percentages.
const model = /^(GPT-\d+(?:\.\d+)?(?:-[a-z0-9]+){0,4}|o[1-9](?:-[a-z0-9]+){0,3})(?: (minimal|low|medium|high|xhigh|extra high|default|none))?$/i;
const progress = /^Tasks (\d{1,5})\/(\d{1,5})$/i;
const context = /^Context (\d{1,3})% (used|left)$/i;

export function isCodex(a) {
  return a.app === "codex" || a.program?.key === "codex";
}

export function isStatusField(part) {
  return model.test(part) || progress.test(part) || context.test(part);
}

export function statusFields(parts) {
  const result = {};
  for (const part of parts) {
    const m = part.match(model);
    if (m) result.model = m[2] ? `${m[1]} · ${m[2]}` : m[1];
    const task = part.match(progress);
    if (task && +task[2] > 0 && +task[1] <= +task[2]) result.tasks = `Tasks ${task[1]}/${task[2]}`;
    const ctx = part.match(context);
    if (ctx && +ctx[1] <= 100) {
      const used = ctx[2].toLowerCase() === "left" ? 100 - Number(ctx[1]) : Number(ctx[1]);
      result.context = `${used}% ctx`;
    }
  }
  return result;
}

export function readFooter(readRows, address) {
  if (typeof readRows !== "function") return {};
  try {
    // A zero-length query gets the row count without fetching scrollback.
    const total = readRows(address, 0, 0)?.total;
    if (!Number.isInteger(total) || total < 2) return {};
    const view = readRows(address, total - 2, 1);
    const row = view?.rows?.[0];
    if (!row || row.wrapped || view.total !== total) return {};
    const line = row.cells.map(c => c.text || " ").join("").trim();
    if (!line || /^[›❯>$#]/u.test(line)) return {};
    return statusFields(line.split(/\s+·\s+/));
  } catch {
    return {};
  }
}

// Retain only parsed fields for the Codex rows that actually requested a fallback this render.
export class FooterCache {
  constructor(readRows) {
    this.readRows = readRows;
    this.fields = new Map();
  }

  reader() {
    const previous = this.fields;
    const current = this.fields = new Map();
    return address => {
      const fields = previous.get(address) ?? readFooter(this.readRows, address);
      current.set(address, fields);
      return fields;
    };
  }

  refresh() {
    let changed = false;
    for (const [address, old] of this.fields) {
      const value = readFooter(this.readRows, address);
      if (value.tasks !== old.tasks || value.model !== old.model || value.context !== old.context) {
        this.fields.set(address, value);
        changed = true;
      }
    }
    return changed;
  }
}
