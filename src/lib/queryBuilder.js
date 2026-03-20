'use strict';

/**
 * queryBuilder.js
 * Fluent query builder for the analytics engine: composable filters,
 * projections, aggregations, joins, and execution planner.
 */

// ── constants ─────────────────────────────────────────────────────────────────

const QB_VERSION = '1.0.0';
const MAX_LIMIT = 10000;
const DEFAULT_LIMIT = 100;

const OPERATORS = new Set(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'like', 'exists']);
const AGG_FNS   = new Set(['count', 'sum', 'avg', 'min', 'max', 'countDistinct']);
const SORT_DIRS = new Set(['asc', 'desc']);

// ── errors ────────────────────────────────────────────────────────────────────

class QueryBuilderError extends Error {
  constructor(msg, context = {}) {
    super(`[queryBuilder] ${msg}`);
    this.name = 'QueryBuilderError';
    this.context = context;
  }
}

function qbAssert(cond, msg, ctx) {
  if (!cond) throw new QueryBuilderError(msg, ctx);
}

// ── operator evaluation ───────────────────────────────────────────────────────

function evalOp(actual, op, expected) {
  switch (op) {
    case 'eq':     return actual === expected;
    case 'ne':     return actual !== expected;
    case 'gt':     return actual > expected;
    case 'gte':    return actual >= expected;
    case 'lt':     return actual < expected;
    case 'lte':    return actual <= expected;
    case 'in':     return Array.isArray(expected) && expected.includes(actual);
    case 'nin':    return Array.isArray(expected) && !expected.includes(actual);
    case 'like':   return typeof actual === 'string' && actual.toLowerCase().includes(String(expected).toLowerCase());
    case 'exists': return expected ? actual !== undefined && actual !== null : actual === undefined || actual === null;
    default:       return false;
  }
}

// ── filter node ───────────────────────────────────────────────────────────────

function filterNode(field, op, value) {
  qbAssert(typeof field === 'string' && field.length > 0, 'field must be a non-empty string');
  qbAssert(OPERATORS.has(op), `unknown operator: ${op}`, { op });
  return { type: 'filter', field, op, value };
}

function andNode(...children) {
  return { type: 'and', children: children.flat() };
}

function orNode(...children) {
  return { type: 'or', children: children.flat() };
}

function notNode(child) {
  return { type: 'not', child };
}

function evalNode(node, row) {
  switch (node.type) {
    case 'filter': {
      const actual = getField(row, node.field);
      return evalOp(actual, node.op, node.value);
    }
    case 'and': return node.children.every((n) => evalNode(n, row));
    case 'or':  return node.children.some((n) => evalNode(n, row));
    case 'not': return !evalNode(node.child, row);
    default:    return true;
  }
}

// ── field access (dot-notation) ───────────────────────────────────────────────

function getField(obj, path) {
  const parts = path.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

function setField(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function projectRow(row, fields) {
  if (!fields || fields.length === 0) return row;
  const result = {};
  for (const f of fields) {
    if (typeof f === 'string') {
      const v = getField(row, f);
      setField(result, f, v);
    } else if (f.alias) {
      result[f.alias] = getField(row, f.field);
    }
  }
  return result;
}

// ── sort ──────────────────────────────────────────────────────────────────────

function buildSorter(sorts) {
  return (a, b) => {
    for (const { field, dir } of sorts) {
      const av = getField(a, field);
      const bv = getField(b, field);
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
    }
    return 0;
  };
}

// ── aggregation ───────────────────────────────────────────────────────────────

function applyAgg(rows, aggField, aggFn) {
  const values = rows.map((r) => getField(r, aggField)).filter((v) => v !== undefined && v !== null);
  switch (aggFn) {
    case 'count':         return rows.length;
    case 'countDistinct': return new Set(values.map(String)).size;
    case 'sum':           return values.reduce((a, b) => a + Number(b), 0);
    case 'avg':           return values.length ? values.reduce((a, b) => a + Number(b), 0) / values.length : null;
    case 'min':           return values.length ? values.reduce((a, b) => Math.min(a, Number(b)), Infinity) : null;
    case 'max':           return values.length ? values.reduce((a, b) => Math.max(a, Number(b)), -Infinity) : null;
    default:              return null;
  }
}

function groupAndAggregate(rows, groupFields, aggregations) {
  const groups = {};
  for (const row of rows) {
    const key = groupFields.map((f) => String(getField(row, f) ?? '__null__')).join('||');
    if (!groups[key]) groups[key] = { rows: [], groupValues: {} };
    for (const f of groupFields) groups[key].groupValues[f] = getField(row, f) ?? null;
    groups[key].rows.push(row);
  }
  return Object.values(groups).map((g) => {
    const result = { ...g.groupValues };
    for (const agg of aggregations) {
      result[agg.alias || `${agg.fn}(${agg.field})`] = applyAgg(g.rows, agg.field, agg.fn);
    }
    return result;
  });
}

// ── join ──────────────────────────────────────────────────────────────────────

function hashJoin(left, right, leftKey, rightKey, type = 'inner') {
  const rightMap = {};
  for (const row of right) {
    const k = String(getField(row, rightKey));
    if (!rightMap[k]) rightMap[k] = [];
    rightMap[k].push(row);
  }
  const result = [];
  for (const lRow of left) {
    const k = String(getField(lRow, leftKey));
    const matches = rightMap[k] || [];
    if (matches.length) {
      for (const rRow of matches) result.push({ ...lRow, ...rRow });
    } else if (type === 'left') {
      result.push({ ...lRow });
    }
  }
  return result;
}

// ── window functions ──────────────────────────────────────────────────────────

function rowNumber(rows, partitionFn, orderFn) {
  const groups = {};
  for (let i = 0; i < rows.length; i++) {
    const pk = partitionFn ? partitionFn(rows[i]) : '__all__';
    if (!groups[pk]) groups[pk] = [];
    groups[pk].push({ idx: i, row: rows[i] });
  }
  const result = [...rows];
  for (const group of Object.values(groups)) {
    const sorted = orderFn ? [...group].sort((a, b) => orderFn(a.row, b.row)) : group;
    sorted.forEach(({ idx }, rank) => { result[idx] = { ...result[idx], rowNumber: rank + 1 }; });
  }
  return result;
}

function lag(rows, field, offset = 1, partitionFn) {
  const groups = {};
  for (let i = 0; i < rows.length; i++) {
    const pk = partitionFn ? partitionFn(rows[i]) : '__all__';
    if (!groups[pk]) groups[pk] = [];
    groups[pk].push(i);
  }
  const result = [...rows];
  for (const indices of Object.values(groups)) {
    indices.forEach((i, pos) => {
      const lagPos = pos - offset;
      result[i] = {
        ...result[i],
        [`${field}_lag${offset}`]: lagPos >= 0 ? getField(rows[indices[lagPos]], field) : null,
      };
    });
  }
  return result;
}

function runningTotal(rows, field, partitionFn) {
  const groups = {};
  for (let i = 0; i < rows.length; i++) {
    const pk = partitionFn ? partitionFn(rows[i]) : '__all__';
    if (!groups[pk]) groups[pk] = [];
    groups[pk].push(i);
  }
  const result = [...rows];
  for (const indices of Object.values(groups)) {
    let running = 0;
    indices.forEach((i) => {
      running += Number(getField(rows[i], field)) || 0;
      result[i] = { ...result[i], [`${field}_running`]: running };
    });
  }
  return result;
}

// ── query builder class ───────────────────────────────────────────────────────

class QueryBuilder {
  constructor(source) {
    this._source = source || [];
    this._filters = [];
    this._sorts = [];
    this._fields = [];
    this._groupFields = [];
    this._aggregations = [];
    this._joins = [];
    this._windows = [];
    this._offset = 0;
    this._limit = DEFAULT_LIMIT;
    this._distinct = false;
    this._explain = false;
  }

  from(source) {
    qbAssert(Array.isArray(source), 'source must be an array');
    this._source = source;
    return this;
  }

  where(field, op, value) {
    if (typeof field === 'object' && field.type) {
      this._filters.push(field);
    } else {
      this._filters.push(filterNode(field, op, value));
    }
    return this;
  }

  and(...conditions) { this._filters.push(andNode(...conditions)); return this; }
  or(...conditions)  { this._filters.push(orNode(...conditions));  return this; }
  not(condition)     { this._filters.push(notNode(condition));     return this; }

  select(...fields) { this._fields.push(...fields.flat()); return this; }

  orderBy(field, dir = 'asc') {
    qbAssert(SORT_DIRS.has(dir), `invalid sort direction: ${dir}`);
    this._sorts.push({ field, dir });
    return this;
  }

  groupBy(...fields) { this._groupFields.push(...fields.flat()); return this; }

  aggregate(field, fn, alias) {
    qbAssert(AGG_FNS.has(fn), `unknown aggregation function: ${fn}`, { fn });
    this._aggregations.push({ field, fn, alias: alias || `${fn}_${field}` });
    return this;
  }

  count(alias = 'count')           { return this.aggregate('*', 'count', alias); }
  sum(field, alias)                { return this.aggregate(field, 'sum', alias); }
  avg(field, alias)                { return this.aggregate(field, 'avg', alias); }
  min(field, alias)                { return this.aggregate(field, 'min', alias); }
  max(field, alias)                { return this.aggregate(field, 'max', alias); }
  countDistinct(field, alias)      { return this.aggregate(field, 'countDistinct', alias); }

  join(right, leftKey, rightKey, type = 'inner') {
    qbAssert(Array.isArray(right), 'join target must be an array');
    this._joins.push({ right, leftKey, rightKey, type });
    return this;
  }

  leftJoin(right, leftKey, rightKey) { return this.join(right, leftKey, rightKey, 'left'); }

  withRowNumber(partitionBy, orderBy) {
    this._windows.push({ type: 'rowNumber', partitionBy, orderBy });
    return this;
  }
  withRunningTotal(field) { this._windows.push({ type: 'runningTotal', field }); return this; }
  withLag(field, offset = 1) { this._windows.push({ type: 'lag', field, offset }); return this; }

  distinct() { this._distinct = true; return this; }
  limit(n)   { this._limit = Math.min(n, MAX_LIMIT); return this; }
  offset(n)  { this._offset = Math.max(0, n); return this; }

  page(p, size = DEFAULT_LIMIT) {
    this._limit  = Math.min(size, MAX_LIMIT);
    this._offset = (Math.max(1, p) - 1) * this._limit;
    return this;
  }

  explain() { this._explain = true; return this; }

  _buildPlan() {
    return {
      steps: [
        this._joins.length      ? 'join'             : null,
        this._filters.length    ? 'filter'           : null,
        this._groupFields.length ? 'group+aggregate' : null,
        this._windows.length    ? 'window'           : null,
        this._distinct          ? 'distinct'         : null,
        this._sorts.length      ? 'sort'             : null,
        'limit+offset',
        this._fields.length     ? 'project'          : null,
      ].filter(Boolean),
      filterCount:  this._filters.length,
      joinCount:    this._joins.length,
      groupFields:  this._groupFields,
      aggregations: this._aggregations,
      sorts:        this._sorts,
      limit:        this._limit,
      offset:       this._offset,
    };
  }

  exec() {
    const plan = this._buildPlan();
    if (this._explain) return { plan, results: null };

    let rows = [...this._source];

    for (const j of this._joins) {
      rows = hashJoin(rows, j.right, j.leftKey, j.rightKey, j.type);
    }

    if (this._filters.length) {
      const root = this._filters.length === 1 ? this._filters[0] : andNode(...this._filters);
      rows = rows.filter((row) => evalNode(root, row));
    }

    if (this._groupFields.length && this._aggregations.length) {
      rows = groupAndAggregate(rows, this._groupFields, this._aggregations);
    }

    for (const w of this._windows) {
      if (w.type === 'rowNumber') {
        const partFn = w.partitionBy ? (r) => String(getField(r, w.partitionBy)) : null;
        const ordFn  = w.orderBy    ? buildSorter([{ field: w.orderBy, dir: 'asc' }]) : null;
        rows = rowNumber(rows, partFn, ordFn);
      } else if (w.type === 'runningTotal') {
        rows = runningTotal(rows, w.field);
      } else if (w.type === 'lag') {
        rows = lag(rows, w.field, w.offset);
      }
    }

    if (this._distinct) {
      const seen = new Set();
      rows = rows.filter((r) => {
        const k = JSON.stringify(r);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }

    if (this._sorts.length) rows = [...rows].sort(buildSorter(this._sorts));

    rows = rows.slice(this._offset, this._offset + this._limit);

    if (this._fields.length) rows = rows.map((r) => projectRow(r, this._fields));

    return { plan, results: rows, count: rows.length };
  }

  first() {
    const { results } = this.limit(1).exec();
    return results ? results[0] || null : null;
  }

  toSQL() {
    const sel = this._fields.length
      ? this._fields.map((f) => (typeof f === 'string' ? f : `${f.field} AS ${f.alias}`)).join(', ')
      : '*';
    const parts = [`SELECT ${this._distinct ? 'DISTINCT ' : ''}${sel}`, 'FROM <source>'];
    for (const j of this._joins) {
      const jt = j.type === 'left' ? 'LEFT JOIN' : 'INNER JOIN';
      parts.push(`${jt} <right> ON <source>.${j.leftKey} = <right>.${j.rightKey}`);
    }
    if (this._filters.length) parts.push(`WHERE ${nodeToSQL(andNode(...this._filters))}`);
    if (this._groupFields.length) parts.push(`GROUP BY ${this._groupFields.join(', ')}`);
    if (this._sorts.length) {
      parts.push(`ORDER BY ${this._sorts.map((s) => `${s.field} ${s.dir.toUpperCase()}`).join(', ')}`);
    }
    if (this._limit !== DEFAULT_LIMIT) parts.push(`LIMIT ${this._limit}`);
    if (this._offset) parts.push(`OFFSET ${this._offset}`);
    return parts.join('\n');
  }
}

// ── SQL string rendering ──────────────────────────────────────────────────────

function nodeToSQL(node) {
  const opMap = { eq: '=', ne: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' };
  switch (node.type) {
    case 'filter':
      if (opMap[node.op]) return `${node.field} ${opMap[node.op]} ${JSON.stringify(node.value)}`;
      if (node.op === 'in')     return `${node.field} IN (${node.value.map((v) => JSON.stringify(v)).join(', ')})`;
      if (node.op === 'nin')    return `${node.field} NOT IN (${node.value.map((v) => JSON.stringify(v)).join(', ')})`;
      if (node.op === 'like')   return `${node.field} LIKE '%${node.value}%'`;
      if (node.op === 'exists') return node.value ? `${node.field} IS NOT NULL` : `${node.field} IS NULL`;
      return `${node.field} ${node.op} ${JSON.stringify(node.value)}`;
    case 'and': return `(${node.children.map(nodeToSQL).join(' AND ')})`;
    case 'or':  return `(${node.children.map(nodeToSQL).join(' OR ')})`;
    case 'not': return `NOT (${nodeToSQL(node.child)})`;
    default:    return '';
  }
}

// ── factory helpers ───────────────────────────────────────────────────────────

function query(source) { return new QueryBuilder(source); }
function filter(field, op, value) { return filterNode(field, op, value); }
function and(...conditions)       { return andNode(...conditions); }
function or(...conditions)        { return orNode(...conditions); }
function not(condition)           { return notNode(condition); }

// ── exports ───────────────────────────────────────────────────────────────────

module.exports = {
  QB_VERSION,
  QueryBuilderError,
  QueryBuilder,
  query,
  filter,
  and,
  or,
  not,
  evalNode,
  evalOp,
  getField,
  setField,
  projectRow,
  buildSorter,
  applyAgg,
  groupAndAggregate,
  hashJoin,
  rowNumber,
  lag,
  runningTotal,
  nodeToSQL,
};
