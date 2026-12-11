import { PrismaClient } from '@prisma/client';
import { decimalsToNumbers } from './lib/decimal.js';

export function createPrisma() {
  return new PrismaClient().$extends({
    name: 'decimal-to-number',
    query: { $allModels: { async $allOperations({ args, query }) { return decimalsToNumbers(await query(args)); } } },
  });
}
