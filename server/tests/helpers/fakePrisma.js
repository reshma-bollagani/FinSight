// A small in-memory stand-in for the Prisma client, so the whole API can be tested without MySQL.
// It supports exactly the query features FinSight uses (equality, in, gte/lt, contains, OR, include, upsert, increment, $transaction).
const MODELS = {
  user: { uniques: [['email'], ['phone']], defaults: () => ({ email: null, phone: null, verified: true, refreshHash: null, resetHash: null, resetExpires: null, lastWeeklySent: new Date(), householdId: null, createdAt: new Date() }) },
  category: { uniques: [['userId', 'name']], defaults: () => ({ color: '#6366f1', icon: '🏷️', type: 'expense', essential: false }) },
  transaction: { uniques: [['userId', 'hash']], defaults: () => ({ hash: null, shared: false, createdAt: new Date() }) },
  budget: { uniques: [['userId', 'categoryId']] },
  categoryRule: { uniques: [['userId', 'keyword']] },
  recurringRule: { defaults: () => ({ active: true, dayOfMonth: 1 }) },
  goal: { defaults: () => ({ saved: 0 }) },
  chatMessage: { defaults: () => ({ createdAt: new Date() }) },
  alertLog: { uniques: [['userId', 'key']] },
  otpCode: { uniques: [['channel', 'target']], defaults: () => ({ codeHash: null, tries: 0, sends: 1, windowStart: new Date(), lastSentAt: new Date() }) },
  pushSubscription: { uniques: [['endpointHash']], defaults: () => ({ createdAt: new Date() }) },
  household: { uniques: [['inviteCode']], defaults: () => ({ createdAt: new Date() }) },
  householdBudget: { uniques: [['householdId', 'categoryName']] },
  anomaly: { uniques: [['userId', 'key']], defaults: () => ({ severity: 'warn', transactionId: null, status: 'new', createdAt: new Date(), reviewedAt: null }) },
};
const RELATIONS = {
  transaction: { category: ['category', 'categoryId'], user: ['user', 'userId'] },
  budget: { category: ['category', 'categoryId'] },
  recurringRule: { category: ['category', 'categoryId'] },
  user: { household: ['household', 'householdId'] },
};
const clone = (v) => structuredClone(v);
const lc = (v) => (typeof v === 'string' ? v.toLowerCase() : v);

function matches(row, where = {}) {
  return Object.entries(where).every(([k, cond]) => {
    if (cond === undefined) return true;
    if (k === 'OR') return cond.some((w) => matches(row, w));
    if (k === 'AND') return cond.every((w) => matches(row, w));
    if (k.includes('_') && cond && typeof cond === 'object' && !(cond instanceof Date) && k.split('_').every((f) => f in cond)) return matches(row, cond); // compound unique
    const v = row[k];
    if (cond === null) return v === null || v === undefined;
    if (cond instanceof Date) return v instanceof Date && +v === +cond;
    if (typeof cond !== 'object') return v === cond;
    return Object.entries(cond).every(([op, x]) => {
      if (op === 'equals') return v === x;
      if (op === 'in') return x.includes(v);
      if (op === 'not') return x === null ? v !== null && v !== undefined : v !== x;
      if (op === 'contains') return typeof v === 'string' && lc(v).includes(lc(x));
      if (op === 'gte') return v !== null && v !== undefined && v >= x;
      if (op === 'gt') return v !== null && v !== undefined && v > x;
      if (op === 'lte') return v !== null && v !== undefined && v <= x;
      if (op === 'lt') return v !== null && v !== undefined && v < x;
      throw new Error(`fakePrisma: unsupported operator ${op}`);
    });
  });
}

export function createFakePrisma() {
  const tables = Object.fromEntries(Object.keys(MODELS).map((m) => [m, []]));
  const seq = Object.fromEntries(Object.keys(MODELS).map((m) => [m, 0]));

  const withRelations = (model, row, include) => {
    const out = clone(row);
    for (const [name, on] of Object.entries(include || {})) {
      if (!on) continue;
      const rel = RELATIONS[model]?.[name];
      if (!rel) throw new Error(`fakePrisma: no relation ${model}.${name}`);
      const [target, fk] = rel;
      const found = tables[target].find((r) => r.id === row[fk]);
      out[name] = found ? clone(found) : null;
    }
    return out;
  };
  const dupe = (model, data, ignoreId) => (MODELS[model].uniques || []).some((fields) =>
    fields.every((f) => data[f] !== null && data[f] !== undefined) &&
    tables[model].some((r) => r.id !== ignoreId && fields.every((f) => r[f] === data[f])));
  const p2002 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  const p2025 = () => Object.assign(new Error('Record not found'), { code: 'P2025' });
  const applyData = (row, data) => {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      row[k] = v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v ? (row[k] || 0) + v.increment : v;
    }
  };
  const sortRows = (rows, orderBy) => {
    const spec = [].concat(orderBy || []).flatMap((o) => Object.entries(o));
    return spec.length ? [...rows].sort((a, b) => { for (const [k, dir] of spec) { if (a[k] < b[k]) return dir === 'asc' ? -1 : 1; if (a[k] > b[k]) return dir === 'asc' ? 1 : -1; } return 0; }) : rows;
  };
  const pick = (row, select) => (select ? Object.fromEntries(Object.entries(select).filter(([, on]) => on).map(([k]) => [k, row[k]])) : row);
  const cascadeUser = (id) => { for (const [m, rows] of Object.entries(tables)) if (m !== 'user' && rows.some((r) => r.userId === id)) tables[m] = rows.filter((r) => r.userId !== id); };

  const delegate = (model) => {
    const def = MODELS[model], rows = () => tables[model];
    const create = ({ data }) => {
      const row = { ...(def.defaults?.() || {}), ...data };
      if (!def.pk) row.id = ++seq[model];
      for (const [k, v] of Object.entries(row)) if (v === undefined) delete row[k];
      if (dupe(model, row)) throw p2002();
      if (def.pk && rows().some((r) => r[def.pk] === row[def.pk])) throw p2002();
      rows().push(row);
      return clone(row);
    };
    return {
      findUnique: async ({ where, include }) => { const r = rows().find((x) => matches(x, where)); return r ? withRelations(model, r, include) : null; },
      findFirst: async ({ where, include, orderBy } = {}) => { const r = sortRows(rows().filter((x) => matches(x, where)), orderBy)[0]; return r ? withRelations(model, r, include) : null; },
      findMany: async ({ where, include, orderBy, skip = 0, take, select } = {}) => {
        const list = sortRows(rows().filter((x) => matches(x, where)), orderBy).slice(skip, take === undefined ? undefined : skip + take);
        return list.map((r) => pick(withRelations(model, r, include), select));
      },
      count: async ({ where } = {}) => rows().filter((x) => matches(x, where)).length,
      create: async (args) => withRelations(model, create(args), args.include),
      createMany: async ({ data, skipDuplicates }) => {
        let count = 0;
        for (const d of data) { try { create({ data: d }); count++; } catch (e) { if (!(skipDuplicates && e.code === 'P2002')) throw e; } }
        return { count };
      },
      update: async ({ where, data, include }) => {
        const r = rows().find((x) => matches(x, where)); if (!r) throw p2025();
        const next = { ...r }; applyData(next, data);
        if (dupe(model, next, r.id)) throw p2002();
        Object.assign(r, next);
        return withRelations(model, r, include);
      },
      updateMany: async ({ where, data }) => { const hit = rows().filter((x) => matches(x, where)); hit.forEach((r) => applyData(r, data)); return { count: hit.length }; },
      upsert: async ({ where, update, create: cr }) => {
        const r = rows().find((x) => matches(x, where));
        if (r) { applyData(r, update); return clone(r); }
        return create({ data: cr });
      },
      delete: async ({ where }) => { const r = rows().find((x) => matches(x, where)); if (!r) throw p2025(); tables[model] = rows().filter((x) => x !== r); if (model === 'user') cascadeUser(r.id); return clone(r); },
      deleteMany: async ({ where } = {}) => {
        const hit = rows().filter((x) => matches(x, where));
        tables[model] = rows().filter((x) => !hit.includes(x));
        if (model === 'user') hit.forEach((u) => cascadeUser(u.id));
        return { count: hit.length };
      },
    };
  };
  const client = Object.fromEntries(Object.keys(MODELS).map((m) => [m, delegate(m)]));
  client.$transaction = async (ops) => (typeof ops === 'function' ? ops(client) : Promise.all(ops));
  client.$disconnect = async () => {};
  client._tables = tables; // for assertions in tests
  return client;
}
