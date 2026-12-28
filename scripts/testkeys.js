const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
const BASE = 'https://api.groq.com/openai/v1';

async function tryKey(label, key) {
  console.log(`\n=== ${label}: ${key.slice(0, 10)}...${key.slice(-6)} ===`);
  try {
    const r = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${key}` } });
    console.log('models list status:', r.status);
    if (r.status !== 200) { const t = await r.text(); console.log('body:', t.slice(0, 300)); return; }
    const { data } = await r.json();
    const ids = data.map(m => m.id).sort();
    console.log(`${ids.length} models available`);
    // try a tiny chat completion on a fast model
    for (const mid of ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b']) {
      if (!ids.includes(mid)) { console.log(`- ${mid}: NOT in list`); continue; }
      const c = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: mid, messages: [{ role: 'user', content: 'Say OK' }], max_completion_tokens: 10 }),
      });
      console.log(`- chat ${mid}: ${c.status}`);
      if (c.status !== 200) { const t = await c.text(); console.log('  ', t.slice(0, 200)); }
      else { const j = await c.json(); console.log('   reply:', j.choices[0].message.content, '| usage:', JSON.stringify(j.usage || {})); }
    }
  } catch (e) { console.log('ERROR', e.message); }
}

(async () => {
  const keys = await p.aIKey.findMany();
  for (const k of keys) await tryKey(k.label || `key#${k.id}`, k.keyValue);
  await p.$disconnect();
})();
