/* 孩子端边界：写操作必须被函数层守卫拦截（不只靠 UI 隐藏） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd, rec } from './lib.mjs';

const PHONE = '13800000000';

async function kid() {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'kid';
  w.localStorage.setItem('sp_gh_token', 'tok');
  w.ad = mkAd();
  return w;
}

test('孩子端：不能删除记录', async () => {
  const w = await kid();
  w.ad.records.push(rec(w, { id: 'r1', score: 5 }));
  w.deleteRecord('r1');
  assert.equal(w.ad.records.length, 1, '记录不应被删除');
});

test('孩子端：不能直接兑换（扣分）', async () => {
  const w = await kid();
  w.ad.totalPoints = 100;
  w.ad.shopItems = [{ id: 's1', name: '玩具', cost: 50 }];
  w.document.getElementById('exSelect').innerHTML = '<option value="s1">玩具</option>';
  w.confirmExchange();
  assert.equal(w.ad.totalPoints, 100, '总分不应被扣');
  assert.equal(w.ad.exchanges.length, 0, '不应生成兑换记录');
});

test('孩子端：不能清除所有数据', async () => {
  const w = await kid();
  w.ad.records.push(rec(w, { id: 'r1', score: 5 }));
  w.ccd();
  assert.equal(w.ad.records.length, 1, '数据不应被清除');
});

test('孩子端：不能直接记分', async () => {
  const w = await kid();
  w.ad.records.push(rec(w, { id: 'r1', score: 1 }));
  const before = w.ad.totalPoints;
  try { w.ss(); } catch (e) {}
  assert.equal(w.ad.totalPoints, before, '总分不应变化');
});

test('孩子端：写账本被 sd 守卫拦截（不落盘）', async () => {
  const w = await kid();
  w.ad.records.push(rec(w, { id: 'r1', score: 5 }));
  w.sd(w.ad);
  assert.equal(w.localStorage.getItem(w.userKey(PHONE)), null, '孩子端不应写入本机账本');
});

test('孩子端：设置页不渲染（含云端 token 不可见）', async () => {
  const w = await kid();
  let called = 0;
  w.renderSyncSettings = () => { called++; }; /* renderSettings 内部会调它填充 token/同步状态 */
  w.renderSettings();
  assert.equal(called, 0, '孩子端 renderSettings 应早退，不填充设置数据');
});

/* ===== 孩子端推送口子只有一条：抽盲盒入账（syncPush 需显式 allowKid），其余路径一律不推 ===== */

test('孩子端：普通 syncPush 被拦截，不带 allowKid 绝不写云端', async () => {
  const w = await kid();
  let puts = 0;
  w.fetch = (url, opts) => {
    if (opts && opts.method === 'PUT') puts++;
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  };
  w.ad.records.push(rec(w, { id: 'r1', score: 5 }));
  const r = await w.syncPush(w.ad);
  assert.equal(r, false, '应直接返回 false');
  assert.equal(puts, 0, '不应发出任何 PUT');
});

test('孩子端：syncPush(ad,true) 允许推 blind 流水，且能用 sdKid 落本机', async () => {
  const w = await kid();
  const bodies = [];
  w.fetch = (url, opts) => {
    if (opts && opts.method === 'PUT') {
      bodies.push(JSON.parse(opts.body));
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ content: { sha: 's2' } }) });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ sha: 's1', content: Buffer.from('{}').toString('base64') }) });
  };
  const now = Date.now();
  w.ad.records.push({ id: 'ckb_2026-W50_' + now, date: w.today(), timestamp: now, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 });
  w.sdKid(w.ad);
  assert.equal(w.ad.totalPoints, 5, 'sdKid 重算总分');
  assert.ok(w.localStorage.getItem(w.userKey(PHONE)), 'sdKid 落本机账本');
  assert.equal(w.localStorage.getItem('sp_sync_pending'), '1', '标记待推');

  const ok = await w.syncPush(w.ad, true);
  assert.equal(ok, true, '允许推送');
  assert.equal(bodies.length, 1, '发出一次 PUT');
  const pushed = Buffer.from(bodies[0].content, 'base64').toString('utf8'); /* PUT body 的 content 是 base64 */
  assert.ok(pushed.includes('ckb_2026-W50_' + now), '云端内容包含盲盒流水');
});

test('读取云端不吃浏览器缓存：no-store + 时间戳参数（否则 60 秒内读到的都是旧快照）', async () => {
  const w = await kid();
  const calls = [];
  w.fetch = (url, opts) => {
    calls.push({ url: String(url), opts: opts || {} });
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  };
  await w.ghApiGet(w.GH_API).catch(() => {});
  assert.ok(calls.length >= 1, '发出了请求');
  assert.equal(calls[0].opts.cache, 'no-store', '必须带 cache:no-store');
  assert.ok(/\?t=\d+/.test(calls[0].url), 'URL 带时间戳，绕开中间层缓存');
  await w.syncPull(PHONE);
  const pullCall = calls[calls.length - 1];
  assert.equal(pullCall.opts.cache, 'no-store', 'syncPull 同样 no-store');
});
