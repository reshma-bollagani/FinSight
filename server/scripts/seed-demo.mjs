// Creates (or resets) the demo account with three months of realistic data.
//   npm run seed:demo      then log in with demo@finsight.app and DEMO_PASSWORD (default: demo1234)
import 'dotenv/config';
import { createPrisma } from '../src/db.js';
import { createDemo, DEMO_EMAIL } from '../src/services/demoSeed.js';

const password = process.env.DEMO_PASSWORD || 'demo1234';
const prisma = createPrisma();
await createDemo({ prisma })(new Date(), password);
console.log(`Demo account ready: ${DEMO_EMAIL} / ${password}`);
await prisma.$disconnect();
