/* 孩子端盲盒奖池修复：抽取前先拉取家长端最新账本配置（ckBlindPool），不再用默认 5/10/20 兜底 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd, seedCkTasks, sleep } from './lib.mjs';

const PHONE = '13800000000';
const TASKS = [{ id: '6', name: '必打卡任务', subj: 'other', must: 1, pt: 5, recur: { type: 'daily' } }];
const CUSTOM = [{ n: '家长专属大奖', p: 66 }, { n: '家长小奖', p: 12 }];

function mkCloud(ledger) {
  const store = {
    'sync-data.json': JSON.stringify(ledger || {}),
    'sync-checkin.json': JSON.stringify({})
  };
  let seq = 0;
  return {
    ledger: () => JSON.parse(store['sync-data.json']),
    checkin: () => JSON.parse(store['sync-checkin.json']),
    fetch: (url, opts = {}) => {
      const file = /sync-checkin\.json/.test(String(url)) ? 'sync-checkin.json' : 'sync-data.json';
      if (opts.method === 'PUT') {
        const body = JSON.parse(opts.body);
        store[file] = Buffer.from(body.content, 'base64').toString('utf8');
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ content: { sha: 's' + ++seq } }) });
      }
      return Promise.resolve({
        ok: true, status: 200,
        json: async () => ({ sha: 's' + ++seq, content: Buffer.from(store[file]).toString('base64') })
      });
    }
  };
}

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

async function kidDevice(cloud, localLedger) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'kid';
  w.localStorage.setItem('sp_gh_token', 'tok');
  seedCkTasks(w, PHONE, TASKS);
  seedLastWeekFull(w);
  w.ad = localLedger;
  if (localLedger) w.localStorage.setItem(w.userKey(PHONE), JSON.stringify(localLedger));
  w.fetch = cloud.fetch;
  return w;
}

test('孩子端本地账本还是旧奖池配置时：抽盲盒前先拉云端，抽到家长配置的选项与描述语', async () => {
  const cloud = mkCloud({ [PHONE]: Object.assign(mkAd(), { ckBlindPool: CUSTOM, cfgAt: Date.now() }) });
  const oldLedger = Object.assign(mkAd(), { cfgAt: 1000 }); // 本地旧缓存：没有 ckBlindPool
  const kid = await kidDevice(cloud, oldLedger);

  await kid.ckBlindboxOpen();
  await sleep(60);

  const rec = kid.ad.records.find((r) => r.itemId === 'ck_blindbox');
  assert.ok(rec, '应写入盲盒流水');
  assert.ok(CUSTOM.some((x) => x.n === rec.name && x.p === rec.score), '应抽中家长配置的「名称+分值」，实际：' + rec.name + '/' + rec.score);
  assert.ok(kid.ad.ckBlindPool && kid.ad.ckBlindPool.length === 2, '孩子端账本已同步到家长奖池');
  assert.equal(cloud.checkin()[PHONE]._blind.name, rec.name, '打卡桶 _blind 记录的是家长配置的名称');
  assert.equal(cloud.checkin()[PHONE]._blind.pts, rec.score, '打卡桶 _blind 记录的是家长配置的分值');
});

test('孩子端首屏 ad 尚未加载（null）时点抽盲盒：先拉云端奖池再抽，不再落到默认 5/10/20', async () => {
  const cloud = mkCloud({ [PHONE]: Object.assign(mkAd(), { ckBlindPool: CUSTOM, cfgAt: Date.now() }) });
  const oldLedger = Object.assign(mkAd(), { cfgAt: 1000 });
  const kid = await kidDevice(cloud, oldLedger);
  kid.ad = null; // 模拟刚登录/首屏同步还没回来

  await kid.ckBlindboxOpen();
  await sleep(60);

  const rec = kid.ad.records.find((r) => r.itemId === 'ck_blindbox');
  assert.ok(rec, '应正常抽完入账');
  assert.ok([66, 12].includes(rec.score), '不能是默认 5/10/20：' + rec.score);
  assert.ok(rec.name === '家长专属大奖' || rec.name === '家长小奖', '名称来自家长配置：' + rec.name);
});

test('孩子端抽之前拉取发现本周云端已抽过：不再重复抽，页面同步为「已抽过」', async () => {
  const now = Date.now();
  const cloud = mkCloud({
    [PHONE]: Object.assign(mkAd(), { ckBlindPool: CUSTOM, cfgAt: now, ckBlindAt: now, ckBlindWeek: 'x' })
  });
  const oldLedger = Object.assign(mkAd(), { cfgAt: 1000 });
  const kid = await kidDevice(cloud, oldLedger);

  await kid.ckBlindboxOpen();
  await sleep(40);
  assert.equal((kid.ad.records || []).filter((r) => r.itemId === 'ck_blindbox').length, 0, '云端已抽过，本机不应再写入一条');
  assert.equal(kid.ckBlindIsThisWeek(), true, '判定为本周已抽');
  assert.ok(kid.document.getElementById('toTx').textContent.includes('本周盲盒已抽过'), '提示已抽过');
  assert.ok(kid.document.getElementById('ckList').innerHTML.includes('盲盒已抽过'), '打卡页刷新为已抽过状态');
});

test('ad 未加载时 ckBlindPool() 也优先读本地缓存里的家长奖池，不直接回退默认项', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'kid';
  const local = Object.assign(mkAd(), { ckBlindPool: CUSTOM });
  w.localStorage.setItem(w.userKey(PHONE), JSON.stringify(local));
  w.ad = null;
  const pool = w.ckBlindPool();
  assert.equal(pool.length, 2);
  assert.equal(pool[0].n, '家长专属大奖');
});
