/* 满勤盲盒奖励池（ad.ckBlindPool）多端同步回归
   此前 ckBlindPool 存在账本桶里，但：
     1) mergeAccountData 的 CONF_KEYS 只有 wish/shopItems/upItems/downItems，盲盒池不在合并白名单里；
     2) sd() 打 cfgAt 时间戳的配置快照同样漏了 ckBlindPool；
   → 一端保存奖池，云端有了，其他设备拉取时既不采用也不会被识别为"更新"，永远停在默认奖池/旧奖池。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd, sleep } from './lib.mjs';

const PHONE = '13800000000';

function mkCloud(ledger) {
  const store = { 'sync-data.json': JSON.stringify(ledger || {}) };
  let seq = 0;
  let puts = 0;
  return {
    store,
    puts: () => puts,
    ledger: () => JSON.parse(store['sync-data.json']),
    fetch: (url, opts = {}) => {
      if (opts.method === 'PUT') {
        puts++;
        const body = JSON.parse(opts.body);
        store['sync-data.json'] = Buffer.from(body.content, 'base64').toString('utf8');
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ content: { sha: 's' + ++seq } }) });
      }
      return Promise.resolve({
        ok: true, status: 200,
        json: async () => ({ sha: 's' + ++seq, content: Buffer.from(store['sync-data.json']).toString('base64') })
      });
    }
  };
}

async function device(cloud, { role = 'parent', ledger } = {}) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  w.localStorage.setItem('sp_gh_token', 'tok');
  w.ad = ledger || mkAd();
  if (ledger) w.localStorage.setItem(w.userKey(PHONE), JSON.stringify(ledger));
  w.fetch = cloud.fetch;
  return w;
}

test('家长端 A 保存盲盒奖池 → 上云；另一台设备 B 拉取后采用云端奖池', async () => {
  const cloud = mkCloud();
  const A = await device(cloud);
  A.ad.ckBlindPool = [{ n: '大奖', p: 100 }, { n: '小奖', p: 5 }];
  A.ad.cfgAt = Date.now();
  A.sd(A.ad);
  await sleep(120);

  const cloudPool = cloud.ledger()[PHONE].ckBlindPool;
  assert.ok(cloudPool && cloudPool.length === 2, '云端应保存盲盒奖池');
  assert.equal(cloudPool[0].n, '大奖');
  assert.ok(cloud.ledger()[PHONE].cfgAt > 0, '保存时 cfgAt 应被打上时间戳');

  /* B：本地是没配过奖池的旧账本（cfgAt 更早） */
  const oldLedger = Object.assign(mkAd(), { cfgAt: 1000 });
  const B = await device(cloud, { ledger: oldLedger });
  const pulled = await B.syncPull(PHONE);
  B.ad = pulled;
  assert.equal((B.ad.ckBlindPool || []).map((x) => x.n).join(','), '大奖,小奖', 'B 拉取后采用云端奖池');
  assert.equal(B.ckBlindPool().length, 2, 'ckBlindPool() 读到的不是默认 3 项');
});

test('B 后保存的奖池更新（cfgAt 更新）→ 覆盖云端旧奖池，A 再拉取也一致', async () => {
  const cloud = mkCloud({
    [PHONE]: Object.assign(mkAd(), { ckBlindPool: [{ n: '旧奖', p: 5 }], cfgAt: 1000 })
  });
  const B = await device(cloud, {
    ledger: Object.assign(mkAd(), { ckBlindPool: [{ n: '旧奖', p: 5 }], cfgAt: 1000 })
  });
  /* 通过真实保存入口：渲染 → 保存（读 DOM 输入框） */
  B.ad.ckBlindPool = [{ n: '新奖', p: 20 }];
  B.ckBlindPoolRender();
  B.ckBlindPoolSave();
  await sleep(120);
  assert.equal(cloud.ledger()[PHONE].ckBlindPool[0].n, '新奖', '云端奖池被更新');
  assert.ok(cloud.ledger()[PHONE].cfgAt > 1000, 'cfgAt 前进');

  /* A：本地仍是旧奖池 */
  const A = await device(cloud, {
    ledger: Object.assign(mkAd(), { ckBlindPool: [{ n: '旧奖', p: 5 }], cfgAt: 1000 })
  });
  const pulled = await A.syncPull(PHONE);
  assert.equal(pulled.ckBlindPool[0].n, '新奖', 'A 拉取后拿到最新奖池');
});

test('老数据兼容：云端有奖池但两侧 cfgAt 相同/缺失，本地无奖池时也补采云端那份', async () => {
  const poolRec = [{ n: '云端奖', p: 15 }];
  const cloud = mkCloud({ [PHONE]: Object.assign(mkAd(), { ckBlindPool: poolRec }) });
  const B = await device(cloud, { ledger: mkAd() }); /* 本地没有 ckBlindPool，也没有 cfgAt */
  const pulled = await B.syncPull(PHONE);
  assert.equal(pulled.ckBlindPool && pulled.ckBlindPool[0].n, '云端奖', '应补采云端奖池');
});

test('孩子端拉取账本后按云端奖池抽盲盒，且孩子端不能改奖池配置', async () => {
  const cloud = mkCloud({
    [PHONE]: Object.assign(mkAd(), { ckBlindPool: [{ n: '只有一项', p: 7 }], cfgAt: 2000 })
  });
  const kid = await device(cloud, { role: 'kid', ledger: mkAd() });
  const pulled = await kid.syncPull(PHONE);
  kid.ad = pulled;
  assert.equal(kid.ckBlindPool().length, 1, '孩子端读到的是云端配置的 1 项，而不是默认 3 项');
  assert.equal(kid.ckBlindPool()[0].p, 7);

  const putsBefore = cloud.puts();
  kid.ad.ckBlindPool = [{ n: '篡改', p: 999 }];
  kid.ckBlindPoolSave();
  kid.ckBlindPoolAdd();
  kid.ckBlindPoolDel(0);
  await sleep(80);
  assert.equal(cloud.puts(), putsBefore, '孩子端不产生任何推送');
  assert.equal(cloud.ledger()[PHONE].ckBlindPool[0].n, '只有一项', '云端奖池未被改动');
});

test('拉取后设置页重绘：盲盒输入框显示云端最新奖池', async () => {
  const cloud = mkCloud({
    [PHONE]: Object.assign(mkAd(), { ckBlindPool: [{ n: '刷新后的奖', p: 30 }], cfgAt: 3000 })
  });
  const w = await device(cloud, { ledger: mkAd() });
  const pulled = await w.syncPull(PHONE);
  w.ad = pulled;
  w.renderSettings();
  const box = w.document.getElementById('blindPoolBox');
  assert.ok(box.innerHTML.includes('刷新后的奖'), '设置页应重绘出云端奖池');
  assert.ok(/value="30"/.test(box.innerHTML), '分值同步显示');
});

test('老数据两侧 cfgAt 都为 0 且奖池不同：拉取以云端为准，推送保留本地', async () => {
  const cloud = mkCloud({
    [PHONE]: Object.assign(mkAd(), { ckBlindPool: [{ n: '云端6项', p: 100 }], cfgAt: undefined })
  });
  const B = await device(cloud, {
    ledger: Object.assign(mkAd(), { ckBlindPool: [{ n: '本地5项', p: 5 }] })
  });
  const pulled = await B.syncPull(PHONE);
  assert.equal(pulled.ckBlindPool[0].n, '云端6项', '拉取时 tie 以云端为准（云端=最后一次成功保存）');

  /* 推送路径（无 mode）：tie 保留本地，旧设备刚保存的改动不会立刻被云端旧配置顶回去 */
  const m = B.mergeAccountData(
    Object.assign(mkAd(), { ckBlindPool: [{ n: '本机刚改', p: 9 }] }),
    Object.assign(mkAd(), { ckBlindPool: [{ n: '云端6项', p: 100 }] })
  ).data;
  assert.equal(m.ckBlindPool[0].n, '本机刚改', '推送 tie 保留本地');
});

test('豁免标记 x=1 合并后 m 归 0：避免每次扫描都判“有改动”导致无限推送', async () => {
  const w = await loadIndex();
  const mk = (m, x, t) => ({ d1: { t1: { c: 0, d: 0, r: 0, m, x, dd: 0, t } } });
  const a = w.ckMergeAll(mk(0, 1, 100), mk(1, 0, 50));
  assert.equal(a.d1.t1.x, 1, '豁免只进不退');
  assert.equal(a.d1.t1.m, 0, '有豁免时 m 必须归 0（以前 max 让 m 永远为 1）');
  assert.equal(a.d1.t1.t, 100, 't 取大，不会自己推进');

  const b = w.ckMergeAll(mk(1, 0, 50), mk(0, 1, 100));
  assert.equal(b.d1.t1.m, 0, '反向同理');
});

test('报告页：盲盒积分单独成「盲盒奖励」，不再混进「打卡」分类', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  const acc = mkAd();
  const now = Date.now();
  acc.records.push({ id: 'ckb_2026-W51_' + now, date: w.today(), timestamp: now, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5, note: '上周全勤盲盒' });
  acc.records.push({ id: 'm1', date: w.today(), timestamp: now - 1, type: 'up', itemId: 'x1', name: '读书', category: '打卡', score: 7, note: '' });
  acc.totalPoints = 12;
  w.ad = acc;
  w.renderReport();
  const html = w.document.getElementById('reportBody').innerHTML;
  assert.ok(html.includes('盲盒奖励'), '应有独立的「盲盒奖励」项');
  const row = [...w.document.querySelectorAll('#reportBody .rp-row')].find((el) => el.textContent.includes('盲盒奖励'));
  assert.ok(row, '应有盲盒奖励行');
  assert.equal(row.getAttribute('onclick'), 'openRdBlindR()', '点击盲盒奖励必须打开盲盒明细（不是打卡明细）');
  assert.ok(/盲盒奖励[\s\S]{0,400}\+5/.test(html) || html.includes('+5'), '盲盒分值计入该项');
  /* 「打卡」分类应只剩手动 +7，而不是 +12 */
  const m = html.match(/rp-cat">打卡<\/span>[\s\S]*?rp-val num">\+(\d+)/);
  assert.ok(m, '仍应有「打卡」分类');
  assert.equal(m[1], '7', '打卡分类不得包含盲盒的 5 分');
  /* 明细弹窗函数可正常打开 */
  w.openRdBlindR();
  assert.ok(w.document.getElementById('mRdBody').innerHTML.includes('+5'), '盲盒明细包含该笔记录');
});
