import { z } from 'zod';

// validate({ params, query, body }) parses each part with zod and stores the clean values on req.valid
export const validate = (schemas) => (req, res, next) => {
  try {
    req.valid = {};
    for (const part of ['params', 'query', 'body']) if (schemas[part]) req.valid[part] = schemas[part].parse(req[part] ?? {});
    next();
  } catch (e) { next(e); }
};
export const idParam = z.object({ id: z.coerce.number().int().positive() });
export const monthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
export const money = z.coerce.number().positive().max(1e9).transform((n) => Math.round(n * 100) / 100);
