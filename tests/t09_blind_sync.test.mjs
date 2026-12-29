/* 端到端：孩子端抽盲盒 → 双端积分必须一致（2026-12-08 事故回归）
   现场：孩子端抽中 +5，家长端登录后同步到 277，孩子端仍是 272，双端差 5 分。
   原因两层：
     1) 孩子端只写打卡桶 _blind，积分要等家长端打开才兑现 → 孩子端自己始终少这笔；
     2) GitHub Contents API 返回 cache-control: private, max-age=60，孩子端 30 秒轮询读的是浏览器缓存旧快照。
   本用例用两台"设备"（两个 jsdom 窗口 + 一份内存云端）验证：孩子抽完当场入账；家长端拉取后兑现幂等；两端总分一致。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd, seedCkTasks, sleep } from './lib.mjs';

const PHONE = '13800000000';
const TASKS = [{ id: '6', name: '必打卡任务', subj: 'other', must: 1, pt: 5, recur: { type: 'daily' } }];

/* 内存云端：一份 sync-data.json + 一份 sync-checkin.json，GET/PUT 都按真实接口形状返回 */
function mkCloud(ledger, checkin) {
  const store = {
    'sync-data.json': JSON.stringify(ledger || {}),
    'sync-checkin.json': JSON.stringify(checkin || {})
  };
  let seq = 0;
  let puts = 0;
  const fetchImpl = (url, opts = {}) => {
    const file = /sync-checkin\.json/.test(String(url)) ? 'sync-checkin.json' : 'sync-data.json';
    if (opts.method === 'PUT') {
      puts++;
      const body = JSON.parse(opts.body);
      store[file] = Buffer.from(body.content, 'base64').toString('utf8');
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ content: { sha: 's' + ++seq } }) });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ sha: 's' + ++seq, content: Buffer.from(store[file]).toString('base64') })
    });
  };
  return { store, fetch: fetchImpl, puts: () => puts, ledger: () => JSON.parse(store['sync-data.json']) };
}

async function device(cloud, { ledger } = {}) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'kid';
  w.localStorage.setItem('sp_gh_token', 'tok');
  seedCkTasks(w, PHONE, TASKS);
  w.ad = mkAd();
  if (ledger) {
    w.ad = ledger;
    w.localStorage.setItem(w.userKey(PHONE), JSON.stringify(ledger));
  }
  w.fetch = cloud.fetch;
  return w;
}

/* 构造"上周全勤"，让孩子端能抽盲盒 */
function seedLastWeekFull(w) {
  const b = w.ckBucket();
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  for (let i = 0; i < 7; i++) {
    b[w.ckFmtD(d)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
    d.setDate(d.getDate() + 1);
  }
  w.ckSaveBucket(b);
}

test('孩子端抽盲盒 → 当场入账并推到云端；家长端拉取后靠 _blind 兑现也不会重复给分', async () => {
  /* 上周 7 天都已家长确认过 → 账本里本就有这 7 条加分流水（35 分），
     否则家长端自愈会把它们补回来，干扰"只差盲盒这 5 分"的对比 */
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  const base = [];
  for (let i = 0; i < 7; i++) {
    const ds = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    base.push({ id: 'ck_' + ds + '_6', date: ds, timestamp: Date.now(), type: 'up', itemId: 'ck_reward', name: '必打卡任务（打卡）', category: '打卡', score: 5 });
    d.setDate(d.getDate() + 1);
  }
  const baseLedger = () => Object.assign(mkAd(), { records: JSON.parse(JSON.stringify(base)), totalPoints: 35 });

  const cloud = mkCloud({ [PHONE]: baseLedger() }, {});
  const kid = await device(cloud, { ledger: baseLedger() });
  kid.ad.ckBlindPool = [{ n: '运气不错+5分', p: 5 }];
  seedLastWeekFull(kid);

  await kid.ckBlindboxOpen();
  await sleep(120); /* 等 PUT 落地 */

  assert.equal(kid.ad.totalPoints, 40, '孩子端本机当场 +5（35+5）');
  const kidBlind = kid.ad.records.filter((r) => r.itemId === 'ck_blindbox');
  assert.equal(kidBlind.length, 1, '孩子端写一条盲盒流水');
  const rid = kidBlind[0].id;

  const afterKid = cloud.ledger();
  assert.equal((afterKid[PHONE].records || []).filter((r) => r.id === rid).length, 1, '云端已有这条流水（孩子端推送成功）');
  assert.equal(afterKid[PHONE].totalPoints, 40, '云端总分 +5');

  /* —— 家长端：本地还是"抽盲盒之前"的旧账本（35），登录后拉取 + 打卡桶兑现 —— */
  const parent = await device(cloud, { ledger: baseLedger() });
  parent.sessionRole = 'parent';
  const pulled = await parent.syncPull(PHONE);
  parent.ad = pulled;
  assert.equal(parent.ad.totalPoints, 40, '家长端拉到孩子抽的 +5');

  await new Promise((res) => parent.ckSyncPull(res));
  parent.ckReconcileAwards();
  assert.equal(parent.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '家长端兜底兑现认出已入账，不重复写');
  assert.equal(parent.ad.totalPoints, 40, '家长端不重复加分');

  /* —— 孩子端再拉一次（家长端可能刚推送过）：两端必须一致 —— */
  await sleep(60);
  const kid2 = await parent.syncPull(PHONE);
  assert.equal(kid2.totalPoints, 40, '孩子端复拉仍是 40');
  assert.equal(kid2.totalPoints, parent.ad.totalPoints, '双端总分一致（不再差 5 分）');
});

test('家长端先兑现、孩子端后到账：同一笔 id 相同，合并后只有一条（总分不翻倍）', async () => {
  const now = Date.now();
  const week = '2026-W50';
  const rid = 'ckb_' + week + '_' + now;
  const blindRec = { id: rid, date: '2026-12-08', timestamp: now, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 };

  /* 云端：家长端已兑现 */
  const cloud = mkCloud({ [PHONE]: Object.assign(mkAd(), { records: [blindRec], totalPoints: 5, ckBlindWeek: week, ckBlindAt: now }) }, {
    [PHONE]: { _blind: { week, name: '+5 分', pts: 5, at: now } }
  });

  /* 孩子端：同一笔已入账（不同设备上各自生成，id 相同） */
  const kid = await device(cloud, { ledger: Object.assign(mkAd(), { records: [blindRec], totalPoints: 5 }) });
  const pulled = await kid.syncPull(PHONE);
  kid.ad = pulled;
  assert.equal(kid.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '合并后只有一条');
  assert.equal(kid.ad.totalPoints, 5, '总分不翻倍');
});

test('孩子端推送失败：保持待推标记，下次拉取自动补推（不会静默丢分）', async () => {
  const cloud = mkCloud({}, {});
  let failPut = true;
  const kid = await device(cloud);
  const inner = kid.fetch;
  kid.fetch = (url, opts = {}) => {
    if (opts.method === 'PUT' && failPut) return Promise.resolve({ ok: false, status: 500, json: async () => ({ message: 'boom' }) });
    return inner(url, opts);
  };
  kid.ad.ckBlindPool = [{ n: '+5 分', p: 5 }];
  seedLastWeekFull(kid);

  await kid.ckBlindboxOpen();
  await sleep(150);
  assert.equal(kid.ad.totalPoints, 5, '本机已到账');
  assert.equal(kid.localStorage.getItem('sp_sync_pending'), '1', '保持待推标记');
  assert.equal((cloud.ledger()[PHONE] || {}).totalPoints, undefined, '云端还没有');

  failPut = false;
  await kid.syncPull(PHONE);
  await sleep(150);
  const after = cloud.ledger();
  assert.equal(after[PHONE].totalPoints, 5, '网络恢复后自动补推成功');
  assert.equal(kid.localStorage.getItem('sp_sync_pending'), null, '补推成功后清标记');
});
