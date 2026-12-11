import fs from 'fs';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';

const dir = fileURLToPath(new URL('../../node_modules/dejavu-fonts-ttf/ttf/', import.meta.url));
const REG = dir + 'DejaVuSans.ttf', BOLD = dir + 'DejaVuSans-Bold.ttf';
const hasFont = fs.existsSync(REG) && fs.existsSync(BOLD); // DejaVu has the ₹ glyph; Helvetica does not
const SYM = hasFont ? '₹' : 'Rs ';
const DAY = 864e5, iso = (d) => d.toISOString().slice(0, 10);
const NAMES = { week: 'This week', lastweek: 'Last week', month: 'This month', lastmonth: 'Last month', quarter: 'Last 3 months', year: 'This year', custom: 'Custom range' };

export function periodRange(period, fromQ, toQ, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monday = new Date(today.getTime() - ((today.getUTCDay() || 7) - 1) * DAY);
  const ms = (o) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + o, 1));
  let from, to;
  if (period === 'week') [from, to] = [monday, new Date(monday.getTime() + 7 * DAY)];
  else if (period === 'lastweek') [from, to] = [new Date(monday.getTime() - 7 * DAY), monday];
  else if (period === 'month') [from, to] = [ms(0), ms(1)];
  else if (period === 'lastmonth') [from, to] = [ms(-1), ms(0)];
  else if (period === 'quarter') [from, to] = [ms(-2), ms(1)];
  else if (period === 'year') [from, to] = [new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1))];
  else if (period === 'custom') {
    from = new Date(fromQ); to = new Date(new Date(toQ).getTime() + DAY);
    if (isNaN(from) || isNaN(to) || to <= from || to - from > 367 * DAY) return null;
  } else return null;
  return { from, to, label: `${NAMES[period]}: ${iso(from)} to ${iso(new Date(to.getTime() - DAY))}` };
}

export async function reportData(prisma, userId, r) {
  const txs = await prisma.transaction.findMany({ where: { userId, date: { gte: r.from, lt: r.to } }, include: { category: true }, orderBy: { date: 'asc' } });
  let income = 0, expense = 0;
  const cat = {};
  for (const t of txs) {
    if (t.type === 'income') { income += t.amount; continue; }
    expense += t.amount;
    cat[t.category.name] ??= { category: t.category.name, color: t.category.color, spent: 0 };
    cat[t.category.name].spent += t.amount;
  }
  return { txs, income, expense, net: income - expense, rate: income ? Math.round(((income - expense) / income) * 100) : null, byCategory: Object.values(cat).sort((a, b) => b.spent - a.spent) };
}

export function buildPdf(out, user, r, d) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
  doc.pipe(out);
  const R = hasFont ? REG : 'Helvetica', B = hasFont ? BOLD : 'Helvetica-Bold';
  const money = (n) => SYM + Math.round(n).toLocaleString('en-IN');
  const W = doc.page.width - 96;
  let y = 116;
  const ensure = (h, redraw) => { if (y + h > doc.page.height - 70) { doc.addPage(); y = 48; redraw?.(); } };
  const heading = (t) => { ensure(60); doc.fillColor('#0B1B33').font(B).fontSize(14).text(t, 48, y, { lineBreak: false }); y += 26; };

  doc.rect(0, 0, doc.page.width, 92).fill('#1363DF');
  doc.fillColor('#fff').font(B).fontSize(24).text('FinSight', 48, 28, { lineBreak: false }).font(R).fontSize(11).text('Spending report', 48, 58, { lineBreak: false });
  doc.fillColor('#F5A524').font(B).fontSize(10).text(r.label, 48, 32, { width: W, align: 'right', lineBreak: false });
  doc.fillColor('#fff').font(R).fontSize(10).text(`Prepared for ${user.name}`, 48, 58, { width: W, align: 'right', lineBreak: false });

  [['Income', d.income, '#2E9E6B'], ['Expenses', d.expense, '#D6455D'], ['Net saved', d.net, d.net < 0 ? '#D6455D' : '#1363DF']].forEach(([l, v, c], i) => {
    const w = W / 3 - 8, x = 48 + i * (W / 3);
    doc.roundedRect(x, y, w, 60, 8).fill('#EAF2FF');
    doc.fillColor('#5b6b72').font(R).fontSize(9).text(l, x + 12, y + 10, { lineBreak: false }).fillColor(c).font(B).fontSize(16).text(money(v), x + 12, y + 28, { lineBreak: false });
  });
  y += 76;
  doc.fillColor('#0B1B33').font(R).fontSize(10).text(d.rate === null ? 'Savings rate: no income recorded in this period' : `Savings rate: ${d.rate}%   |   ${d.txs.length} transactions`, 48, y, { lineBreak: false });
  y += 32;

  heading('Spending by category');
  if (!d.byCategory.length) { doc.font(R).fontSize(10).fillColor('#5b6b72').text('No expenses in this period.', 48, y, { lineBreak: false }); y += 24; }
  const max = d.byCategory[0]?.spent || 1;
  for (const c of d.byCategory) {
    ensure(22);
    doc.fillColor('#0B1B33').font(R).fontSize(10).text(c.category, 48, y + 1, { width: 110, lineBreak: false });
    doc.roundedRect(165, y + 3, Math.max(4, 250 * (c.spent / max)), 9, 4).fill(c.color);
    doc.fillColor('#0B1B33').text(`${money(c.spent)} (${Math.round((c.spent / d.expense) * 100)}%)`, 425, y + 1, { width: 122, align: 'right', lineBreak: false });
    y += 22;
  }

  if (d.budgets?.length) {
    y += 14; heading('Budgets this month');
    for (const b of d.budgets) {
      ensure(22);
      doc.fillColor('#0B1B33').font(R).fontSize(10).text(b.category, 48, y + 1, { width: 110, lineBreak: false });
      doc.roundedRect(165, y + 3, 250, 9, 4).fill('#DCE7F7').roundedRect(165, y + 3, Math.max(4, Math.min(250, 250 * (b.pct / 100))), 9, 4).fill(b.pct >= 100 ? '#D6455D' : b.pct >= 80 ? '#E8871E' : '#2E9E6B');
      doc.fillColor('#0B1B33').text(`${money(b.spent)} of ${money(b.budget)}`, 425, y + 1, { width: 122, align: 'right', lineBreak: false });
      y += 22;
    }
  }

  y += 14; heading('Transactions');
  const head = () => { doc.fillColor('#5b6b72').font(B).fontSize(9); doc.text('DATE', 48, y, { lineBreak: false }).text('DESCRIPTION', 120, y, { lineBreak: false }).text('CATEGORY', 340, y, { lineBreak: false }).text('AMOUNT', 425, y, { width: 122, align: 'right', lineBreak: false }); y += 16; };
  head();
  d.txs.forEach((t, i) => {
    ensure(18, head);
    if (i % 2 === 0) doc.rect(44, y - 3, W + 8, 17).fill('#F4F8FF');
    doc.font(R).fontSize(9).fillColor('#0B1B33').text(iso(t.date), 48, y, { lineBreak: false }).text(t.description.slice(0, 40), 120, y, { width: 215, lineBreak: false }).text(t.category.name, 340, y, { width: 80, lineBreak: false });
    doc.fillColor(t.type === 'income' ? '#2E9E6B' : '#0B1B33').text(`${t.type === 'income' ? '+' : '-'}${money(t.amount)}`, 425, y, { width: 122, align: 'right', lineBreak: false });
    y += 17;
  });
  if (!d.txs.length) doc.font(R).fontSize(10).fillColor('#5b6b72').text('No transactions in this period.', 48, y, { lineBreak: false });

  const n = doc.bufferedPageRange().count;
  for (let i = 0; i < n; i++) {
    doc.switchToPage(i); doc.page.margins.bottom = 0;
    doc.font(R).fontSize(8).fillColor('#8a979c').text(`FinSight  |  Page ${i + 1} of ${n}  |  Informational only, not financial advice`, 48, doc.page.height - 36, { width: W, align: 'center', lineBreak: false });
  }
  doc.end();
}
