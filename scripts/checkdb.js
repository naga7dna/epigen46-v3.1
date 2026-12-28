const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
(async () => {
  const keys = await p.aIKey.findMany();
  console.log('=== KEYS ===');
  keys.forEach(k => console.log(`#${k.id} [${k.isActive ? 'ACTIVE' : 'off'}] ${k.label || ''} | ${k.keyValue.slice(0, 10)}...${k.keyValue.slice(-6)} | owner:${k.ownerUsername} | created:${k.createdAt}`));
  const models = await p.modelConfig.findMany({ orderBy: { sortOrder: 'asc' } });
  console.log('=== MODELS ===');
  models.forEach(m => console.log(`#${m.id} [${m.enabled ? 'ON' : 'OFF'}] ${m.modelId} | ${m.name} | sort:${m.sortOrder}`));
  const users = await p.user.findMany({ select: { username: true, isAdmin: true, preferredModel: true } });
  console.log('=== USERS ===');
  users.forEach(u => console.log(`${u.username} admin:${u.isAdmin} pref:${u.preferredModel || '(null)'}`));
  const acts = await p.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8 });
  console.log('=== RECENT ACTIVITY ===');
  acts.forEach(a => console.log(`${a.createdAt.toISOString().slice(0, 16)} ${a.username} ${a.action} provider:${a.provider} model:${a.model} auto:${a.autoSwitched}`));
  await p.$disconnect();
})();
