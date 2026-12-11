import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { seedCategories } from './accounts.js';

export const DEMO_EMAIL = 'demo@finsight.app';

// [day of month, category, description, amount]. Recreated on every demo login so the data always looks current.
const MONTHLY = [
  [3, 'Rent', 'House rent', 18000], [5, 'Bills', 'Electricity bill', 1450], [6, 'Bills', 'Airtel broadband', 799], [7, 'Bills', 'Netflix', 649],
  [2, 'Food', 'BigBasket groceries', 2300], [4, 'Food', 'Swiggy dinner', 520], [8, 'Food', 'Zomato biryani', 410], [10, 'Food', 'Cafe coffee', 260],
  [12, 'Food', 'Swiggy lunch', 380], [15, 'Food', 'Dominos pizza', 640], [18, 'Food', 'Swiggy dinner', 450], [21, 'Food', 'BigBasket groceries', 1900], [24, 'Food', 'Zomato order', 350],
  [3, 'Transport', 'Uber to office', 320], [9, 'Transport', 'Metro recharge', 500], [14, 'Transport', 'Petrol', 1200], [20, 'Transport', 'Rapido ride', 140],
  [11, 'Shopping', 'Amazon headphones', 2499], [19, 'Shopping', 'Myntra shirt', 1299], [13, 'Entertainment', 'BookMyShow movie', 700], [22, 'Entertainment', 'Spotify', 119],
  [16, 'Health', 'Pharmacy', 540], [25, 'Other', 'Gift for friend', 900],
];

export function createDemo({ prisma }) {
  return async function resetDemo(now = new Date(), password = null) {
    await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } }); // cascades to all of its data
    const user = await prisma.user.create({ data: { name: 'Demo User', email: DEMO_EMAIL, password: await bcrypt.hash(password || crypto.randomBytes(24).toString('hex'), 10), verified: true } });
    await seedCategories(prisma, user.id);
    const cats = Object.fromEntries((await prisma.category.findMany({ where: { userId: user.id } })).map((c) => [c.name, c.id]));
    const Y = now.getUTCFullYear(), M = now.getUTCMonth(), today = now.getUTCDate();
    const data = [];
    for (let back = 3; back >= 0; back--) {
      const base = new Date(Date.UTC(Y, M - back, 1)), y = base.getUTCFullYear(), m = base.getUTCMonth();
      const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const bump = back === 0 ? 1.12 : 1 - back * 0.03; // this month trends higher, so the explain panel has a story
      const add = (day, type, category, description, amount) => {
        if (back === 0 && day > today) return;
        data.push({ userId: user.id, categoryId: cats[category], type, amount: Math.round(amount), description, date: new Date(Date.UTC(y, m, Math.min(day, last), 12)) });
      };
      add(1, 'income', 'Other', 'Salary', 65000);
      if (back > 0) add(17, 'income', 'Other', 'Freelance project', 8000);
      if (back === 0) { // two things the unusual-spending page can find
        add(9, 'expense', 'Shopping', 'Croma laptop bag', 9400);
        add(3, 'expense', 'Transport', 'Uber to office', 320 * bump);
      }
      for (const [d, c, desc, amt] of MONTHLY) add(d, 'expense', c, desc, c === 'Rent' || c === 'Bills' ? amt : amt * bump);
    }
    await prisma.transaction.createMany({ data });
    const budgets = { Food: 7000, Transport: 3000, Shopping: 4000, Bills: 3500, Entertainment: 1500, Rent: 18000 };
    for (const [name, amount] of Object.entries(budgets)) await prisma.budget.create({ data: { userId: user.id, categoryId: cats[name], amount } });
    await prisma.goal.create({ data: { userId: user.id, name: 'Goa trip', target: 30000, saved: 11500, deadline: new Date(Date.UTC(Y, M + 5, 1)) } });
    await prisma.recurringRule.create({ data: { userId: user.id, categoryId: cats.Bills, type: 'expense', amount: 649, description: 'Netflix', frequency: 'monthly', nextRun: new Date(Date.UTC(Y, M + 1, 7, 12)), dayOfMonth: 7 } });
    return user;
  };
}
