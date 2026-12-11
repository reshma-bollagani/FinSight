import { KEYWORDS } from '../lib/defaults.js';
import { HttpError } from '../middleware/errors.js';

// Order of trust: the user's own corrections, then keywords, then the AI (optional), then "Other".
export function createCategorizer({ prisma, ai }) {
  return async function categorize(userId, description, useAI = true) {
    const text = description.toLowerCase();
    const rules = await prisma.categoryRule.findMany({ where: { userId } });
    const hit = rules.find((r) => text.includes(r.keyword));
    if (hit) return { categoryId: hit.categoryId, source: 'your rule' };
    const cats = await prisma.category.findMany({ where: { userId } });
    if (!cats.length) throw new HttpError(400, 'No categories found for this account');
    for (const [name, words] of Object.entries(KEYWORDS)) {
      if (words.some((w) => text.includes(w))) {
        const c = cats.find((c) => c.name === name);
        if (c) return { categoryId: c.id, source: 'keyword' };
      }
    }
    if (useAI) try {
      const r = await ai.generateText(`Pick the best category for the expense "${description}" from: ${cats.map((c) => c.name).join(', ')}. Reply with the category name only.`);
      const c = cats.find((c) => c.name.toLowerCase() === r.trim().toLowerCase());
      if (c) return { categoryId: c.id, source: 'AI' };
    } catch { /* fall through */ }
    return { categoryId: cats.find((c) => c.name === 'Other')?.id ?? cats[0].id, source: 'default' };
  };
}
