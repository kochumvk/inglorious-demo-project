'use strict';

const MODULE_NAME = 'report';
const MAX_ROWS = 1000;
const DEFAULT_PAGE_SIZE = 50;

// ── helpers ──────────────────────────────────────────────────────────────────

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function formatDate(ts) {
  const d = new Date(typeof ts === 'number' ? ts : Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(deepClone);
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, deepClone(v)]));
}

function groupBy(arr, keyFn) {
  return arr.reduce((acc, item) => {
    const key = keyFn(item);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

function sortByField(arr, field, dir = 'asc') {
  return [...arr].sort((a, b) => {
    const av = a[field] ?? '';
    const bv = b[field] ?? '';
    const cmp = av < bv ? -1 : av > bv ? 1 : 0;
    return dir === 'desc' ? -cmp : cmp;
  });
}

function paginate(arr, page, pageSize) {
  const size = clamp(pageSize || DEFAULT_PAGE_SIZE, 1, MAX_ROWS);
  const p = clamp(page || 1, 1, Math.ceil(arr.length / size) || 1);
  const start = (p - 1) * size;
  return {
    items: arr.slice(start, start + size),
    page: p,
    pageSize: size,
    total: arr.length,
    totalPages: Math.ceil(arr.length / size),
  };
}

// ── report context ────────────────────────────────────────────────────────────

function createReportContext(options = {}) {
  return {
    module: MODULE_NAME,
    reportId: options.reportId || `rpt-${Date.now()}`,
    generatedAt: Date.now(),
    filters: options.filters || {},
    errors: [],
    warnings: [],
    rows: [],
  };
}

function addError(ctx, message, details = {}) {
  ctx.errors.push({ message, details, ts: Date.now() });
}

function addWarning(ctx, message, details = {}) {
  ctx.warnings.push({ message, details, ts: Date.now() });
}

function appendRows(ctx, rows) {
  if (!Array.isArray(rows)) {
    addWarning(ctx, 'appendRows: expected array', { received: typeof rows });
    return;
  }
  if (ctx.rows.length + rows.length > MAX_ROWS) {
    addWarning(ctx, 'Row limit reached, truncating', { limit: MAX_ROWS });
    ctx.rows.push(...rows.slice(0, MAX_ROWS - ctx.rows.length));
  } else {
    ctx.rows.push(...rows);
  }
}

// ── filters ───────────────────────────────────────────────────────────────────

function buildFilter(filters = {}) {
  return function applyFilter(row) {
    for (const [key, value] of Object.entries(filters)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        if (!value.includes(row[key])) return false;
      } else if (typeof value === 'object' && (value.min !== undefined || value.max !== undefined)) {
        const v = row[key];
        if (value.min !== undefined && v < value.min) return false;
        if (value.max !== undefined && v > value.max) return false;
      } else {
        if (row[key] !== value) return false;
      }
    }
    return true;
  };
}

function applyFilters(rows, filters) {
  if (!filters || Object.keys(filters).length === 0) return rows;
  const fn = buildFilter(filters);
  return rows.filter(fn);
}

// ── aggregation ───────────────────────────────────────────────────────────────

function sum(arr, field) {
  return arr.reduce((acc, r) => acc + (Number(r[field]) || 0), 0);
}

function avg(arr, field) {
  if (arr.length === 0) return 0;
  return sum(arr, field) / arr.length;
}

function min(arr, field) {
  if (arr.length === 0) return null;
  return arr.reduce((m, r) => {
    const v = Number(r[field]);
    return v < m ? v : m;
  }, Number(arr[0][field]));
}

function max(arr, field) {
  if (arr.length === 0) return null;
  return arr.reduce((m, r) => {
    const v = Number(r[field]);
    return v > m ? v : m;
  }, Number(arr[0][field]));
}

function count(arr) {
  return arr.length;
}

function aggregate(rows, groupField, metrics) {
  const groups = groupBy(rows, (r) => r[groupField] ?? '__null__');
  return Object.entries(groups).map(([key, items]) => {
    const result = { [groupField]: key === '__null__' ? null : key, count: count(items) };
    for (const [name, spec] of Object.entries(metrics)) {
      switch (spec.fn) {
        case 'sum': result[name] = sum(items, spec.field); break;
        case 'avg': result[name] = avg(items, spec.field); break;
        case 'min': result[name] = min(items, spec.field); break;
        case 'max': result[name] = max(items, spec.field); break;
        default: result[name] = null;
      }
    }
    return result;
  });
}

// ── column definitions ────────────────────────────────────────────────────────

function defineColumn(name, options = {}) {
  return {
    name,
    label: options.label || name,
    type: options.type || 'string',
    sortable: options.sortable !== false,
    filterable: options.filterable !== false,
    hidden: options.hidden || false,
    format: options.format || null,
    width: options.width || null,
  };
}

function buildSchema(columnDefs) {
  return columnDefs.map((def) =>
    typeof def === 'string' ? defineColumn(def) : defineColumn(def.name, def)
  );
}

function validateRow(row, schema) {
  const errors = [];
  for (const col of schema) {
    if (col.type === 'number' && row[col.name] !== undefined && isNaN(Number(row[col.name]))) {
      errors.push(`Column "${col.name}" expects a number, got "${row[col.name]}"`);
    }
  }
  return errors;
}

function formatRow(row, schema) {
  const result = {};
  for (const col of schema) {
    if (col.hidden) continue;
    const raw = row[col.name];
    if (col.format === 'date') {
      result[col.label] = formatDate(raw);
    } else if (col.format === 'duration') {
      result[col.label] = formatDuration(raw);
    } else if (col.format === 'slug') {
      result[col.label] = slugify(raw);
    } else {
      result[col.label] = raw ?? '';
    }
  }
  return result;
}

// ── report sections ───────────────────────────────────────────────────────────

function createSection(title, options = {}) {
  return {
    title,
    slug: slugify(title),
    description: options.description || '',
    columns: [],
    rows: [],
    aggregates: null,
    metadata: {},
  };
}

function addColumnToSection(section, colDef) {
  section.columns.push(typeof colDef === 'string' ? defineColumn(colDef) : defineColumn(colDef.name, colDef));
}

function addRowToSection(section, row) {
  const errors = validateRow(row, section.columns);
  if (errors.length > 0) {
    section.metadata.validationErrors = (section.metadata.validationErrors || 0) + 1;
  }
  section.rows.push(row);
}

function setAggregates(section, aggRows) {
  section.aggregates = Array.isArray(aggRows) ? aggRows : [];
}

function finalizeSection(section, options = {}) {
  if (options.sort) {
    section.rows = sortByField(section.rows, options.sort.field, options.sort.dir);
  }
  section.metadata.rowCount = section.rows.length;
  section.metadata.finalizedAt = Date.now();
  return section;
}

// ── report assembly ───────────────────────────────────────────────────────────

function createReport(title, options = {}) {
  return {
    title,
    slug: slugify(title),
    description: options.description || '',
    version: options.version || '1.0',
    generatedAt: Date.now(),
    generatedBy: options.generatedBy || 'system',
    sections: [],
    summary: {},
    meta: {},
  };
}

function addSection(report, section) {
  report.sections.push(section);
}

function setSummary(report, key, value) {
  report.summary[key] = value;
}

function setMeta(report, key, value) {
  report.meta[key] = value;
}

function finalizeReport(report) {
  report.meta.totalSections = report.sections.length;
  report.meta.totalRows = report.sections.reduce((acc, s) => acc + s.rows.length, 0);
  report.meta.finalizedAt = Date.now();
  report.meta.durationMs = report.meta.finalizedAt - report.generatedAt;
  report.meta.duration = formatDuration(report.meta.durationMs);
  return report;
}

// ── export formats ────────────────────────────────────────────────────────────

function toCSV(section) {
  if (!section.columns.length) return '';
  const visibleCols = section.columns.filter((c) => !c.hidden);
  const header = visibleCols.map((c) => JSON.stringify(c.label)).join(',');
  const rowLines = section.rows.map((row) =>
    visibleCols.map((c) => {
      const v = row[c.name] ?? '';
      return typeof v === 'string' && v.includes(',') ? JSON.stringify(v) : String(v);
    }).join(',')
  );
  return [header, ...rowLines].join('\n');
}

function toJSON(report, options = {}) {
  const clone = deepClone(report);
  if (options.omitEmpty) {
    clone.sections = clone.sections.filter((s) => s.rows.length > 0);
  }
  return JSON.stringify(clone, null, options.pretty ? 2 : 0);
}

function toTable(section) {
  const visibleCols = section.columns.filter((c) => !c.hidden);
  const colWidths = visibleCols.map((c) => {
    const maxData = section.rows.reduce((m, r) => Math.max(m, String(r[c.name] ?? '').length), 0);
    return Math.max(c.label.length, maxData);
  });
  const hr = colWidths.map((w) => '-'.repeat(w + 2)).join('+');
  const headerLine = visibleCols.map((c, i) => c.label.padEnd(colWidths[i])).join(' | ');
  const rowLines = section.rows.map((row) =>
    visibleCols.map((c, i) => String(row[c.name] ?? '').padEnd(colWidths[i])).join(' | ')
  );
  return [hr, headerLine, hr, ...rowLines, hr].join('\n');
}

// ── query interface ───────────────────────────────────────────────────────────

function querySection(section, options = {}) {
  let rows = [...section.rows];

  if (options.filters) {
    rows = applyFilters(rows, options.filters);
  }

  if (options.sort) {
    rows = sortByField(rows, options.sort.field, options.sort.dir);
  }

  if (options.groupBy && options.metrics) {
    rows = aggregate(rows, options.groupBy, options.metrics);
  }

  if (options.page !== undefined || options.pageSize !== undefined) {
    return paginate(rows, options.page, options.pageSize);
  }

  return { items: rows, total: rows.length };
}

// ── built-in report types ─────────────────────────────────────────────────────

function buildSummaryReport(data, options = {}) {
  const report = createReport(options.title || 'Summary Report', options);

  const section = createSection('Overview');
  addColumnToSection(section, { name: 'key', label: 'Metric' });
  addColumnToSection(section, { name: 'value', label: 'Value', type: 'string' });

  for (const [key, value] of Object.entries(data)) {
    addRowToSection(section, { key, value: String(value) });
  }

  finalizeSection(section);
  addSection(report, section);
  finalizeReport(report);
  return report;
}

function buildActivityReport(events, options = {}) {
  const report = createReport(options.title || 'Activity Report', options);
  const ctx = createReportContext({ filters: options.filters });

  const filtered = applyFilters(events, options.filters);

  const byDay = groupBy(filtered, (e) => formatDate(e.ts));
  const dailySection = createSection('Daily Activity');
  addColumnToSection(dailySection, { name: 'date', label: 'Date', format: 'date' });
  addColumnToSection(dailySection, { name: 'count', label: 'Events', type: 'number' });
  addColumnToSection(dailySection, { name: 'types', label: 'Distinct Types', type: 'number' });

  for (const [date, dayEvents] of Object.entries(byDay)) {
    const types = new Set(dayEvents.map((e) => e.type)).size;
    addRowToSection(dailySection, { date, count: dayEvents.length, types });
  }

  finalizeSection(dailySection, { sort: { field: 'date', dir: 'asc' } });
  addSection(report, dailySection);

  const byType = groupBy(filtered, (e) => e.type || 'unknown');
  const typeSection = createSection('By Event Type');
  addColumnToSection(typeSection, { name: 'type', label: 'Event Type' });
  addColumnToSection(typeSection, { name: 'count', label: 'Count', type: 'number' });

  for (const [type, typeEvents] of Object.entries(byType)) {
    addRowToSection(typeSection, { type, count: typeEvents.length });
  }

  finalizeSection(typeSection, { sort: { field: 'count', dir: 'desc' } });
  addSection(report, typeSection);

  setSummary(report, 'totalEvents', filtered.length);
  setSummary(report, 'skippedEvents', events.length - filtered.length);
  setSummary(report, 'days', Object.keys(byDay).length);

  if (ctx.warnings.length > 0) setMeta(report, 'warnings', ctx.warnings);

  finalizeReport(report);
  return report;
}

function buildErrorReport(errorLog, options = {}) {
  const report = createReport(options.title || 'Error Report', options);

  const section = createSection('Errors');
  addColumnToSection(section, { name: 'ts', label: 'Timestamp', format: 'date' });
  addColumnToSection(section, { name: 'severity', label: 'Severity' });
  addColumnToSection(section, { name: 'message', label: 'Message' });
  addColumnToSection(section, { name: 'source', label: 'Source' });

  for (const entry of errorLog) {
    addRowToSection(section, {
      ts: entry.ts || Date.now(),
      severity: entry.severity || 'error',
      message: entry.message || '',
      source: entry.source || 'unknown',
    });
  }

  finalizeSection(section, { sort: { field: 'ts', dir: 'desc' } });
  addSection(report, section);

  const bySeverity = groupBy(section.rows, (r) => r.severity);
  const aggSection = createSection('By Severity');
  addColumnToSection(aggSection, { name: 'severity', label: 'Severity' });
  addColumnToSection(aggSection, { name: 'count', label: 'Count', type: 'number' });

  for (const [severity, items] of Object.entries(bySeverity)) {
    addRowToSection(aggSection, { severity, count: items.length });
  }

  finalizeSection(aggSection, { sort: { field: 'count', dir: 'desc' } });
  addSection(report, aggSection);

  setSummary(report, 'totalErrors', errorLog.length);
  setSummary(report, 'severities', Object.keys(bySeverity).join(', '));

  finalizeReport(report);
  return report;
}

// ── public API ────────────────────────────────────────────────────────────────

module.exports = {
  // context
  createReportContext,
  addError,
  addWarning,
  appendRows,
  // filters
  buildFilter,
  applyFilters,
  // aggregation
  sum,
  avg,
  min,
  max,
  count,
  aggregate,
  // columns & schema
  defineColumn,
  buildSchema,
  validateRow,
  formatRow,
  // sections
  createSection,
  addColumnToSection,
  addRowToSection,
  setAggregates,
  finalizeSection,
  // reports
  createReport,
  addSection,
  setSummary,
  setMeta,
  finalizeReport,
  // export
  toCSV,
  toJSON,
  toTable,
  // query
  querySection,
  // built-in reports
  buildSummaryReport,
  buildActivityReport,
  buildErrorReport,
  // utils
  slugify,
  formatDate,
  formatDuration,
  groupBy,
  sortByField,
  paginate,
};
