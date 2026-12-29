/* 打卡：24点扣分规则 / 补记流水 / 补卡 / 奖励档位 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd, seedCkTasks, sleep } from './lib.mjs';

const PHONE = '13800000000';
const TASKS = [{ id: '6', name: '必打卡任务', subj: 'other', must: 1, pt: 5, recur: { type: 'daily' } }];

async function setup(role = 'parent') {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  w.localStorage.setItem('sp_gh_token', 'tok');
  seedCkTasks(w, PHONE, TASKS);
  w.ad = mkAd();
  /* 这些用例验证「扣分规则本身」，把生效起点放到很久以前（相当于规则一直在生效） */
  w.CK_PEN_START = '2000-01-01';
  return w;
}

test('必打卡：当天 23:50 尚未过完时不扣分（24 点规则）', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  w.ckMustSweep(new Date(dsY + 'T23:50:00')); /* 以"该日 23:50"的视角结算 */
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.notEqual(st.m, 1, '当天未过完不应标记扣分');
});

test('必打卡：跨过 24 点（次日 00:00 起）未完成即扣分', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  w.ckMustSweep(new Date(w.today() + 'T00:30:00')); /* 昨天 24 点已过 */
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.equal(st.m, 1, '昨天未完成 → 已扣');
  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + dsY + '_6').length, 1);
});

test('必打卡：任务日结束满 48 小时（第 3 天）才扣分（流水日期=任务所属日）', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -3); /* 3 天前：宽限期（任务日+2 天）已过 */
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.equal(st.m, 1, '超出宽限期应标记扣分');
  const pen = w.ad.records.filter((r) => r.id === 'ckm_' + dsY + '_6');
  assert.equal(pen.length, 1);
  assert.equal(pen[0].date, dsY);
  assert.equal(pen[0].score, -5);
});

test('必打卡：孩子端结算只写标记、不写账本流水（孩子端数据不落库）', async () => {
  const w = await setup('kid');
  w.ckMustSweep(new Date(w.today() + 'T00:30:00')); /* 3 天前任务已过宽限期 */
  const dsY = w.ckAddDays(w.today(), -3);
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.equal(st.m, 1, '孩子端应写扣分标记');
  assert.equal(w.ad.records.length, 0, '孩子端不应产生账本流水');
});

test('必打卡：家长端为孩子端已标记的任务补记扣分流水（自愈）', async () => {
  const w = await setup('kid');
  const dsY = w.ckAddDays(w.today(), -3); /* 超出宽限期 */
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  assert.equal(w.ad.records.length, 0);
  w.sessionRole = 'parent';
  w.ad = mkAd();
  w.ckMustSweep(new Date(w.today() + 'T01:00:00'));
  const pen = w.ad.records.filter((r) => r.id === 'ckm_' + dsY + '_6');
  assert.equal(pen.length, 1, '家长端应补记流水');
  const allPen = w.ad.records.filter((r) => r.itemId === 'ck_must');
  assert.equal(w.ad.totalPoints, -5 * allPen.length, '总分应与扣分流水条数一致');
});

test('必打卡：补记流水后重复结算幂等（不重复扣）', async () => {
  const w = await setup();
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  const n1 = w.ad.records.length, t1 = w.ad.totalPoints;
  w.ckMustSweep(new Date(w.today() + 'T02:00:00'));
  assert.equal(w.ad.records.length, n1);
  assert.equal(w.ad.totalPoints, t1);
});

test('必打卡：已删除（墓碑）的扣分不再自动补记（视为豁免）', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -3); /* 超出宽限期 */
  const b = w.ckBucket();
  b[dsY] = b[dsY] || {}; b[dsY]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
  w.ckSaveBucket(b);
  w.ad = mkAd();
  w.ad.del = { ['r:ckm_' + dsY + '_6']: Date.now() };
  w.ckMustSweep(new Date(w.today() + 'T02:00:00'));
  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + dsY + '_6').length, 0);
});

test('补卡：过期任务补卡加原值一半（向下取整）且任务标为已完成', async () => {
  const w = await setup();
  const dsX = '2026-10-18';
  w.ckDate = dsX;
  w.ckMakeup(dsX, '6');
  const st = (w.ckBucket()[dsX] || {})['6'] || {};
  assert.equal(st.d, 1);
  assert.equal(st.mk, 2); /* 5 分的一半向下取整 */
  const mk = w.ad.records.find((r) => r.id === 'ckmk_' + dsX + '_6');
  assert.ok(mk, '应有补卡流水');
  assert.equal(mk.score, 2);
  assert.equal(mk.date, dsX);
});

test('补卡：重复补卡被拦截（不重复加分）', async () => {
  const w = await setup();
  const dsX = '2026-10-18';
  w.ckDate = dsX;
  w.ckMakeup(dsX, '6');
  const n = w.ad.records.length;
  w.ckMakeup(dsX, '6');
  assert.equal(w.ad.records.length, n);
});

test('奖励档位：必打卡全部完成 +10；当日全部完成 +20', async () => {
  const w = await setup();
  const ds = w.today(); /* 只能在宽限期（今天/昨天）确认 */
  const b = w.ckBucket();
  b[ds] = b[ds] || {}; b[ds]['6'] = { c: 1, d: 0, r: 0, dd: ds, t: Date.now() };
  w.ckSaveBucket(b);
  w.ckDate = ds;
  w.ckConfirm(ds, '6');
  const mb = w.ad.records.find((r) => r.id === 'ckmb_' + ds);
  assert.ok(mb && mb.score === 10, '必打卡档 +10');
  const bb = w.ad.records.find((r) => r.id === 'ckb_' + ds);
  assert.ok(bb && bb.score === 20, '全勤档 +20');
});

test('系统流水不可删除（补卡/奖励），必打卡扣分可以删除', async () => {
  const w = await setup();
  w.ad.records.push({ id: 'ckmk_y', date: w.today(), score: 2, itemId: 'ck_makeup', name: '补卡' });
  w.ad.records.push({ id: 'ckb_z', date: w.today(), score: 20, itemId: 'ck_bonus', name: '全勤' });
  w.deleteRecord('ckmk_y');
  w.deleteRecord('ckb_z');
  assert.equal(w.ad.records.length, 2, '补卡/全勤流水不应被删除');
});

/* ===== 必打卡扣分可删除（误扣/手动豁免）===== */

function seedPenalty(w, ds, score = -5) {
  /* 隔离：只用一个「恰好出现在 ds 那天」的月度任务（配置设 30 天前）。
     这样过去 7 天的自动结算扫描不会把其它日子整片补扣，也不会撞上「改配置误扣回滚」（ds 在配置日之后） */
  const day = Number(ds.slice(8));
  const tasks = [{ id: '6', name: '必打卡任务', subj: 'other', must: 1, pt: 5, recur: { type: 'monthly', days: [day] } }];
  const cfg = w.ckBucket();
  cfg._cfg = { tasks, t: Date.now() - 30 * 86400000 };
  w.ckSaveBucket(cfg);
  w.ad.records.push({
    id: 'ckm_' + ds + '_6', date: ds, timestamp: Date.now(), type: 'down',
    itemId: 'ck_must', name: '必打卡任务（必打卡未完成）', category: '打卡', score
  });
  w.ad.totalPoints = (w.ad.totalPoints || 0) + score;
  const b = w.ckBucket();
  b[ds] = b[ds] || {};
  b[ds]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
  w.ckSaveBucket(b);
}

test('删除扣分（打卡页）：总分加回、留墓碑、写豁免标记，且不再自动补扣', async () => {
  const w = await setup();
  const ds = w.ckAddDays(w.today(), -3); /* 已过 48 小时，正常会被扣分 */
  seedPenalty(w, ds, -5);
  w.ckDate = ds;
  w.ckPullAt = Date.now();

  w.ckDelPenalty(ds, '6');

  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + ds + '_6').length, 0, '扣分流水应被删除');
  assert.equal(w.ad.totalPoints, 0, '总分应加回 5');
  assert.ok(w.ad.del && w.ad.del['r:ckm_' + ds + '_6'], '应留墓碑防云端旧副本复活');
  const st = (w.ckBucket()[ds] || {})['6'] || {};
  assert.equal(st.m, 0, '「已扣」标记应清除');
  assert.equal(st.x, 1, '应写豁免标记');

  w.ckMustSweep(new Date(w.today() + 'T10:00:00'));
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_must').length, 0, '结算不应再补扣');
  assert.equal(w.ad.totalPoints, 0, '总分不应再掉');
});

test('删除扣分（账本页）：家长删除后同样豁免，不再被自动结算补扣', async () => {
  const w = await setup();
  const ds = w.ckAddDays(w.today(), -3);
  seedPenalty(w, ds, -5);

  w.deleteRecord('ckm_' + ds + '_6');
  w.pc && w.pc(); /* 确认删除弹窗 */

  assert.equal(w.ad.records.length, 0, '账本流水应删除');
  assert.equal(w.ad.totalPoints, 0, '总分加回');
  const st = (w.ckBucket()[ds] || {})['6'] || {};
  assert.equal(st.x, 1, '应写豁免标记');
  w.ckMustSweep(new Date(w.today() + 'T10:00:00'));
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_must').length, 0, '不应补扣');
});

test('删除扣分后：打卡页不再显示「已扣」，任务回到可补卡状态', async () => {
  const w = await setup();
  const ds = w.ckAddDays(w.today(), -3);
  seedPenalty(w, ds, -5);
  w.ckDate = ds;
  w.ckPullAt = Date.now();
  w.ckShow();
  assert.ok(w.document.getElementById('ckList').innerHTML.includes('已扣'), '删除前应显示已扣');
  w.ckDelPenalty(ds, '6');
  w.ckPullAt = Date.now();
  w.ckShow();
  const html = w.document.getElementById('ckList').innerHTML;
  assert.ok(!html.includes('已扣'), '删除后不再显示已扣');
  assert.ok(html.includes('过期未打卡'), '仍显示过期未打卡');
  assert.ok(html.includes('补卡'), '仍可补卡');
});

test('删除扣分：孩子端同步豁免标记后也不会重新标记已扣', async () => {
  const w = await setup('kid');
  const ds = w.ckAddDays(w.today(), -3);
  const b = w.ckBucket();
  b[ds] = b[ds] || {};
  b[ds]['6'] = { c: 0, d: 0, r: 0, m: 0, x: 1, t: Date.now() }; /* 家长删除后同步过来的豁免标记 */
  w.ckSaveBucket(b);
  w.ckMustSweep(new Date(w.today() + 'T10:00:00'));
  const st = (w.ckBucket()[ds] || {})['6'] || {};
  assert.equal(st.m, 0, '孩子端不应重新标记扣分');
  assert.equal(st.x, 1, '豁免标记保持');
});

test('自愈：提前扣分的流水只校正时间戳（不删流水、不动总分、幂等）', async () => {
  const w = await setup();
  const dsO = w.ckAddDays(w.today(), -5); /* 5 天前：应扣时点已过，属于旧版本提前写下的扣分 */
  w.ad.records.push({
    id: 'ckm_' + dsO + '_6', date: dsO, timestamp: new Date(dsO + 'T06:00:00').getTime(), /* 任务日当天就扣了（早于次日 0 点） */
    type: 'down', itemId: 'ck_must', name: '提前扣分', category: '打卡', score: -5
  });
  w.ad.totalPoints = -5;
  const b = w.ckBucket();
  b[dsO] = b[dsO] || {};
  b[dsO]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
  w.ckSaveBucket(b);

  const n = w.ckFixPenaltyTimes();
  assert.equal(n, 1, '应校正 1 条');
  assert.equal(w.ad.records.length, 1, '流水保留（删了会被云端旧副本复活 → 反复弹提示）');
  assert.equal(w.ad.totalPoints, -5, '总分不变');
  const due = new Date(dsO + 'T00:00:00');
  due.setDate(due.getDate() + 1); /* 任务日 24 点后 */
  assert.equal(w.ad.records[0].timestamp, due.getTime(), '时间戳校正到应扣时点');
  assert.equal(w.ckFixPenaltyTimes(), 0, '幂等：重复执行不再改动');
});

test('自愈：还没到应扣时点（今天的任务）的流水本次不动', async () => {
  const w = await setup();
  const dsP = w.today(); /* 今天：应扣时点=明天 0 点，还没到 */
  w.ad.records.push({
    id: 'ckm_' + dsP + '_6', date: dsP, timestamp: Date.now() - 30 * 3600000,
    type: 'down', itemId: 'ck_must', name: '提前扣分', category: '打卡', score: -5
  });
  w.ad.totalPoints = -5;
  assert.equal(w.ckFixPenaltyTimes(), 0, '未到应扣时点 → 不校正、不删、不弹提示');
  assert.equal(w.ad.records.length, 1);
});

test('自愈：满 48 小时后产生的合法扣分不动', async () => {
  const w = await setup();
  const dsO = w.ckAddDays(w.today(), -5);
  w.ad.records.push({
    id: 'ckm_' + dsO + '_6', date: dsO, timestamp: Date.now() - 12 * 3600000,
    type: 'down', itemId: 'ck_must', name: '合法扣分', category: '打卡', score: -5
  });
  w.ad.totalPoints = -5;
  const b = w.ckBucket();
  b[dsO] = b[dsO] || {};
  b[dsO]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
  w.ckSaveBucket(b);
  assert.equal(w.ckFixPenaltyTimes(), 0, '合法扣分不应被改动');
  assert.equal(w.ad.totalPoints, -5);
});

test('激励：连续打卡天数与本周完成天数统计正确', async () => {
  const w = await setup();
  const b = w.ckBucket();
  for (const off of [0, 1, 2]) {
    const ds = w.ckAddDays(w.today(), -off);
    b[ds] = b[ds] || {};
    b[ds]['6'] = { c: 1, d: 1, r: 1, t: Date.now() };
  }
  w.ckSaveBucket(b);
  assert.equal(w.ckStreak(), 3, '连续 3 天');
  assert.ok(w.ckWeekDone() >= 1, '本周至少完成 1 天');
});

test('激励：徽章在打卡页渲染（含连续天数与鼓励语）', async () => {
  const w = await setup();
  const b = w.ckBucket();
  for (const off of [0, 1, 2]) {
    const ds = w.ckAddDays(w.today(), -off);
    b[ds] = b[ds] || {};
    b[ds]['6'] = { c: 1, d: 1, r: 1, t: Date.now() };
  }
  w.ckSaveBucket(b);
  w.ckShow();
  const html = w.document.getElementById('ckList').innerHTML;
  assert.ok(html.includes('ck-motivate'), '应渲染激励徽章');
  assert.ok(html.includes('已连续打卡'), '应显示连续天数');
  assert.ok(html.includes('本周完成'), '应显示本周完成天数');
});

test('日历墙：当月每天一格，完成日点亮', async () => {
  const w = await setup();
  const b = w.ckBucket();
  b[w.today()] = b[w.today()] || {};
  b[w.today()]['6'] = { c: 1, d: 1, r: 1, t: Date.now() };
  w.ckSaveBucket(b);
  const html = w.ckCalendarHtml();
  assert.ok(html.includes('ck-cal'), '应渲染日历网格');
  assert.ok(html.includes('ck-cd full'), '当日任务全部完成 → 主色实底点亮');
  assert.ok(/class="ck-cd[^"]*cur/.test(html), '所选日期应有高亮');
});

test('里程碑徽章：连续天数达标即点亮', async () => {
  const w = await setup();
  const b = w.ckBucket();
  for (const off of [0, 1, 2]) {
    const ds = w.ckAddDays(w.today(), -off);
    b[ds] = b[ds] || {};
    b[ds]['6'] = { c: 1, d: 1, r: 1, t: Date.now() };
  }
  w.ckSaveBucket(b);
  const html = w.ckBadgesHtml();
  const onCount = (html.match(/ck-badge on/g) || []).length;
  assert.equal(onCount, 1, '连续 3 天只点亮第一个徽章（3 天档）');
  assert.ok(html.includes('ck-badge-note') && html.includes('3 / 7 / 14 / 30'), '徽章应注明点亮天数');
});

test('满勤盲盒：上周 7 天全完成才可抽，抽一次后标记本周已抽', async () => {
  const w = await setup('parent');
  const b = w.ckBucket();
  const d = new Date();
  const dow = d.getDay();
  const back = dow === 0 ? 7 : dow;
  d.setDate(d.getDate() - back - 6); /* 上周一 */
  for (let i = 0; i < 7; i++) {
    const ds = w.ckFmtD(d);
    b[ds] = b[ds] || {};
    b[ds]['6'] = { c: 1, d: 1, r: 1, t: Date.now() };
    d.setDate(d.getDate() + 1);
  }
  w.ckSaveBucket(b);
  assert.equal(w.ckLastWeekFull(), true, '上周全勤');
  w.ckBlindboxOpen();
  const blind = w.ad.records.filter((r) => r.itemId === 'ck_blindbox');
  assert.equal(blind.length, 1, '应写入一条盲盒流水');
  assert.ok([5, 10, 20].includes(blind[0].score), '奖励为 5/10/20 之一');
  assert.equal(w.ad.ckBlindWeek, w.ckWeekTag(), '标记本周已抽');
  w.ckBlindboxOpen();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '重复抽应被拦截');
});

test('满勤盲盒：上周未全勤不可抽', async () => {
  const w = await setup('parent');
  assert.equal(w.ckLastWeekFull(), false);
  w.ckBlindboxOpen();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 0);
});

test('满勤盲盒：孩子端不能抽（只能提示家长）', async () => {
  const w = await setup('kid');
  w.ad.ckBlindWeek = undefined;
  w.ckBlindboxOpen();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 0);
});

test('新加任务不追扣历史：任务创建日之前的日子不结算', async () => {
  const w = await setup();
  const ds3 = w.ckAddDays(w.today(), -3);
  /* 今天才创建的任务：3 天前还不存在这个任务 */
  w.localStorage.setItem('sp_ck__' + PHONE, JSON.stringify({ _cfg: { tasks: [{ ...TASKS[0], ct: Date.now() }], t: Date.now() } }));
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  const st = (w.ckBucket()[ds3] || {})['6'] || {};
  assert.notEqual(st.m, 1, '创建日之前不追扣');
  assert.equal(w.ad.records.length, 0, '不应倒扣历史');
});

test('老任务（无创建时间字段）照常结算，不受改配置影响', async () => {
  const w = await setup();
  /* 改过配置（t=今天），但任务本身早就存在（无 ct）→ 昨天的未完成照扣 */
  w.localStorage.setItem('sp_ck__' + PHONE, JSON.stringify({ _cfg: { tasks: TASKS, t: Date.now() } }));
  const dsY = w.ckAddDays(w.today(), -1);
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.equal(st.m, 1, '老任务照常扣分');
  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + dsY + '_6').length, 1);
});

test('日历：可翻上/下月，点日期后任务列表跟随该日期', async () => {
  const w = await setup();
  w.ckShow();
  const before = JSON.parse(JSON.stringify(w.ckCalYM));
  w.ckCalShift(-1);
  assert.equal(w.ckCalYM.m, (before.m + 11) % 12, '翻到上个月');
  w.ckCalShift(1);
  assert.equal(w.ckCalYM.m, before.m, '翻回本月');
  const target = w.ckAddDays(w.today(), -3);
  w.ckCalPick(target);
  assert.equal(w.ckDate, target, '所选日期生效');
});

test('徽章：9 档，连续 1000 天可点亮最后一档', async () => {
  const w = await setup();
  const b = w.ckBucket();
  for (let i = 0; i <= 1000; i++) {
    b[w.ckAddDays(w.today(), -i)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
  }
  w.ckSaveBucket(b);
  assert.equal(w.ckStreak(), 1001, '连续天数应能统计到 1000+');
  const html = w.ckBadgesHtml();
  assert.equal((html.match(/ck-badge on/g) || []).length, 9, '9 档全部点亮');
});

test('盲盒：按家长配置的奖励池抽取（不再硬编码 5/10/20）', async () => {
  const w = await setup('parent');
  const b = w.ckBucket();
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  for (let i = 0; i < 7; i++) {
    b[w.ckFmtD(d)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
    d.setDate(d.getDate() + 1);
  }
  w.ckSaveBucket(b);
  w.ad.ckBlindPool = [{ n: '小玩具一份', p: 15 }];
  w.ckBlindboxOpen();
  const r = w.ad.records.find((x) => x.itemId === 'ck_blindbox');
  assert.ok(r, '应写入盲盒流水');
  assert.equal(r.score, 15, '采用配置的分值');
  assert.equal(r.name, '小玩具一份', '采用配置的名称');
});

test('打卡页：顶部日期/进度/统计整块已移除（改由日历选日期）', async () => {
  const w = await setup();
  w.ckShow();
  const html = w.document.getElementById('ckList').innerHTML;
  assert.ok(!html.includes('ck-nav'), '不应再有 ‹ 日期 › 导航');
  assert.ok(!html.includes('ck-day-title'), '日期标题已移除');
  assert.ok(!html.includes('ck-prog'), '进度条已移除');
  assert.ok(!html.includes('ck-sum'), '完成/已得统计行已移除');
});

test('日历格内展示当日完成率与完成项（完成数/任务总数×100%）', async () => {
  const w = await setup();
  w.ckPullAt = Date.now();
  seedCkTasks(w, PHONE, [
    { id: 'a', name: '语文', subj: 'chinese', pt: 5, recur: { type: 'daily' } },
    { id: 'b', name: '数学', subj: 'math', pt: 5, recur: { type: 'daily' } },
    { id: 'c', name: '英语', subj: 'english', pt: 5, recur: { type: 'daily' } },
    { id: 'd', name: '科学', subj: 'science', pt: 5, recur: { type: 'daily' } },
  ]);
  const ds = w.today();
  const htmlOf = () => { w.ckShow(); return w.document.getElementById('ckList').innerHTML; };
  let html = htmlOf();
  assert.ok(!html.includes('ck-rate'), '不再显示独立完成率大卡片');
  assert.ok(html.includes('ck-cd none'), '有任务且 0 完成 → none 态');
  assert.ok(html.includes('>0%<') && html.includes('>0/4<'), '今日格内展示 0% 与 0/4');

  const b = w.ckBucket();
  b[ds] = { a: { d: 1 } };
  w.ckSaveBucket(b);
  html = htmlOf();
  assert.ok(html.includes('ck-cd none'), '25% < 40% → 红色 none 态（有完成但低于40%）');
  assert.ok(html.includes('>25%<') && html.includes('>1/4<'), '1/4 = 25%');

  b[ds] = { a: { d: 1 }, b: { c: 1 }, c: { d: 1, mk: 2 } }; /* b 仅待确认不算完成；c 已补卡算完成 */
  w.ckSaveBucket(b);
  html = htmlOf();
  assert.ok(html.includes('ck-cd low'), '50% ∈ [40%,60%) → 橙色 low 态');
  assert.ok(!/class="ck-cd[^"]*part/.test(html), '50% 不再标蓝 part');
  assert.ok(html.includes('>50%<') && html.includes('>2/4<'), '2/4 = 50%，待确认不计入完成');
  assert.ok(!html.includes('>33%<'), '不会按 1/3 错误计算');

  b[ds] = { a: { d: 1 }, b: { d: 1 }, c: { d: 1 } }; /* 3/4 = 75% ∈ [60%,80%) → 蓝色 part */
  w.ckSaveBucket(b);
  html = htmlOf();
  assert.ok(/class="ck-cd[^"]*\bpart\b/.test(html), '75% → 蓝色 part 态');
  assert.ok(!/class="ck-cd[^"]*low/.test(html), '75% 不标橙 low');

  b[ds] = { a: { d: 1 }, b: { d: 1 }, c: { d: 1 }, d: { d: 1 } };
  w.ckSaveBucket(b);
  html = htmlOf();
  assert.ok(html.includes('ck-cd full'), '全部完成 → full 态（绿实底）');
  assert.ok(html.includes('>100%<') && html.includes('>4/4<'), '4/4 = 100%');

  /* 4/5 = 80% ∈ [80%,100%) → 绿色 high 态；临时加第 5 项任务，测完还原 */
  const b5 = w.ckBucket();
  b5._cfg.tasks.push({ id: 'e', name: '语文', subj: 'chinese', pt: 5, recur: { type: 'daily' } });
  b5[ds] = { a: { d: 1 }, b: { d: 1 }, c: { d: 1 }, d: { d: 1 } };
  w.ckSaveBucket(b5);
  html = htmlOf();
  assert.ok(/class="ck-cd[^"]*\bhigh\b/.test(html), '80% → 绿色 high 态');
  assert.ok(html.includes('>80%<') && html.includes('>4/5<'), '4/5 = 80%');
  b5._cfg.tasks.pop();
  w.ckSaveBucket(b5);

  /* 未来日期：格子显示计划任务数（共 N 项），不显示 0% */
  html = w.ckCalendarHtml(); /* 周视图：本周内挑一个未来日 */
  const wd = new Date(); const dow = wd.getDay(); const back = dow === 0 ? 6 : dow - 1;
  wd.setDate(wd.getDate() - back);
  const futureDs = [];
  for (let i = 0; i < 7; i++) { const d = new Date(wd); d.setDate(wd.getDate() + i); futureDs.push(w.ckFmtD(d)); }
  const fut = futureDs.find((x) => x > ds);
  const cellOf = (h, dayStr) => {
    const i = h.indexOf("ckCalPick('" + dayStr + "')");
    return i < 0 ? '' : h.slice(h.lastIndexOf('<span', i), h.indexOf('</span></span>', i) + 14);
  };
  if (fut) {
    const c = cellOf(html, fut);
    assert.ok(c.includes('ck-cd futur') && c.includes('共4项'), '未来计划日显示共 N 项');
  }
  /* 每个日期格都有无障碍说明（完成率/完成项） */
  const todayCell = cellOf(html, ds);
  assert.ok(todayCell.includes('完成率 100%') && todayCell.includes('已完成 4/4 项'), 'aria-label 含完成率与完成项');
});

test('日历：默认只显示本周 7 天，点击展开显示整月', async () => {
  const w = await setup();
  w.ckCalOpen = false;
  const weekHtml = w.ckCalendarHtml();
  assert.equal((weekHtml.match(/class="ck-cd[ "]/g) || []).length, 7, '默认周视图 7 格');
  assert.ok(weekHtml.includes('展开月历'), '应有展开入口');
  assert.ok(weekHtml.includes('ck-wd'), '周视图有星期标签');
  w.ckCalToggle();
  assert.equal(w.ckCalOpen, true);
  const monthHtml = w.ckCalendarHtml();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const blanks = (new Date(new Date().getFullYear(), new Date().getMonth(), 1).getDay() + 6) % 7; /* 周一起始 */
  assert.equal((monthHtml.match(/class="ck-cd[ "]/g) || []).length, daysInMonth + blanks, '月视图含当月全部日期与周一起始的前置空格');
  assert.ok(monthHtml.includes('>一<') && monthHtml.includes('>日<'), '月视图应有周一~周日表头');
  assert.ok(monthHtml.includes('收起'), '应有收起入口');
  w.ckCalToggle();
  assert.equal((w.ckCalendarHtml().match(/class="ck-cd[ "]/g) || []).length, 7, '再点收起回周视图');
});

test('删除任务：历史加分与记录保留，任务定义转入退役快照', async () => {
  const w = await setup();
  /* 历史：昨天完成 t6 并已加分 */
  const dsY = w.ckAddDays(w.today(), -1);
  const b = w.ckBucket();
  b[dsY] = { '6': { c: 1, d: 1, r: 1, dd: dsY, t: Date.now() } };
  w.ckSaveBucket(b);
  w.ad.records.push({ id: 'ck_' + dsY + '_6', date: dsY, timestamp: Date.now(), type: 'up', itemId: 'ck_reward', name: '必打卡任务（打卡）', category: '打卡', score: 5 });
  w.ad.totalPoints = 5;
  /* 删除任务（等价 ckCfgDel 的落库动作） */
  const del = w.ckCfg().tasks[0];
  const bb = w.ckBucket();
  bb._cfg = bb._cfg || {};
  bb._cfg.retired = (bb._cfg.retired || []).concat([Object.assign({}, del, { retiredAt: Date.now() })]);
  w.ckSaveBucket(bb);
  w.ckCfgSave(w.ckCfg().tasks.filter((t) => t.id !== '6'));
  /* 断言：历史流水/总分不动；任务定义仍可查 */
  assert.equal(w.ad.records.length, 1, '历史加分保留');
  assert.equal(w.ad.totalPoints, 5, '总分不减少');
  const t = w.ckTaskById('6');
  assert.ok(t && t.name === '必打卡任务', '退役任务仍可查到（名称/分值可用于补记）');
  assert.equal(w.ckTasksFor(w.today()).filter((x) => x.id === '6').length, 0, '从今天起不再安排该任务');
});

test('自愈：已删任务导致缺加分流水时，按原分值补回', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  const b = w.ckBucket();
  b[dsY] = { '6': { c: 1, d: 1, r: 1, dd: dsY, t: Date.now() } };
  b._cfg.retired = [{ id: '6', name: '旧任务', subj: 'other', must: 1, pt: 8, recur: { type: 'daily' } }];
  b._cfg.tasks = []; /* 任务已删除 */
  w.ckSaveBucket(b);
  w.ad = { records: [], exchanges: [], totalPoints: 0, del: {}, quizStreak: {}, upItems: [], downItems: [], shopItems: {} };
  w.ckReconcileAwards();
  const r = w.ad.records.find((x) => x.id === 'ck_' + dsY + '_6');
  assert.ok(r, '应补回历史加分流水');
  assert.equal(r.score, 8, '按退役快照的原分值补回');
  assert.equal(w.ad.totalPoints, 8);
});

test('自愈：连退役快照都没有时，按默认分值兜底补回（不丢历史分）', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  const b = w.ckBucket();
  b[dsY] = { '6': { c: 1, d: 1, r: 1, dd: dsY, t: Date.now() } };
  b._cfg.tasks = []; /* 无快照 */
  w.ckSaveBucket(b);
  w.ad = { records: [], exchanges: [], totalPoints: 0, del: {}, quizStreak: {}, upItems: [], downItems: [], shopItems: {} };
  w.ckReconcileAwards();
  const r = w.ad.records.find((x) => x.id === 'ck_' + dsY + '_6');
  assert.ok(r, '兜底补回');
  assert.ok(r.score > 0, '分值大于 0');
});

test('周标记：周日与次周一属于不同周（修复周日抽盲盒周一仍显示已抽）', async () => {
  const w = await setup();
  assert.equal(w.ckWeekTagOf(new Date('2026-11-22T12:00:00')), '2026-W47', '周日属 W47');
  assert.equal(w.ckWeekTagOf(new Date('2026-11-23T12:00:00')), '2026-W48', '周一应进入新周 W48');
  assert.notEqual(
    w.ckWeekTagOf(new Date('2026-11-22T12:00:00')),
    w.ckWeekTagOf(new Date('2026-11-23T12:00:00')),
    '周日和周一不能是同一周'
  );
  /* 跨年也应正确 */
  assert.equal(w.ckWeekTagOf(new Date('2026-12-31T12:00:00')), '2026-W53');
  assert.equal(w.ckWeekTagOf(new Date('2027-01-04T12:00:00')), '2027-W01');
});

test('盲盒：上周日抽过，本周一应判定为「本周未抽」可再抽', async () => {
  const w = await setup();
  /* 模拟上周日（2026-11-22）抽过：ckBlindAt 是上周日的时间戳 */
  w.ad.ckBlindAt = new Date('2026-11-22T12:00:00').getTime();
  w.ad.ckBlindWeek = '2026-W47';
  /* 把当前时间固定到本周一（2026-11-23）来判定 */
  const RealDate = w.Date;
  function MockDate(...args){
    if (args.length === 0) return new RealDate('2026-11-23T12:00:00');
    return new RealDate(...args);
  }
  MockDate.UTC = RealDate.UTC;
  MockDate.now = () => new RealDate('2026-11-23T12:00:00').getTime();
  MockDate.parse = RealDate.parse;
  MockDate.prototype = RealDate.prototype;
  w.Date = MockDate;
  assert.equal(w.ckBlindIsThisWeek(), false, '新的一周应可重新抽盲盒，不再显示「已抽过」');
  w.Date = RealDate;
});

test('孩子端可自行抽盲盒：当场入账（写打卡桶 + 写一条账本流水），不等家长端兑现', async () => {
  const w = await setup('kid');
  /* 构造上周全勤 */
  const b = w.ckBucket();
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  for (let i = 0; i < 7; i++) {
    b[w.ckFmtD(d)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
    d.setDate(d.getDate() + 1);
  }
  w.ckSaveBucket(b);
  w.ad.ckBlindPool = [{ n: '专属奖励', p: 15 }];
  const before = w.ad.records.length;
  await w.ckBlindboxOpen();
  const after = JSON.parse(w.localStorage.getItem('sp_ck__' + PHONE));
  assert.ok(after._blind, '抽取结果写入打卡桶（家长端兜底兑现用）');
  assert.equal(after._blind.pts, 15, '记录随机到的分值');
  assert.equal(after._blind.name, '专属奖励');

  /* 关键：孩子端当场写账本，否则家长端一打开就是 +15、孩子端还是旧分数（双端差分的根因） */
  const added = w.ad.records.slice(before);
  assert.equal(added.length, 1, '孩子端当场写一条账本流水');
  assert.equal(added[0].itemId, 'ck_blindbox');
  assert.equal(added[0].score, 15);
  assert.equal(added[0].id, 'ckb_' + after._blind.week + '_' + after._blind.at, 'id 带时间戳且与 _blind.at 一致（两端 id 相同→合并不重复给分）');
  assert.equal(w.ad.totalPoints, 15, '本机总分立即到账');
  assert.equal(w.ckBlindIsThisWeek(), true, '本周已抽，不能重复抽');
  /* 再抽一次：应被拦下，不会写第二条 */
  await w.ckBlindboxOpen();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '重复抽不产生第二条流水');
  assert.equal(w.ad.totalPoints, 15, '总分不重复累加');
  /* 孩子端也能看到抽盲盒按钮/已抽提示，而不是「让家长帮你抽」 */
  w.ckShow();
  const html = w.document.getElementById('ckList').innerHTML;
  assert.ok(!html.includes('让家长帮你抽'), '不再提示家长代抽');
});

test('孩子端已入账 + 家长端兜底兑现：同一笔只算一次（id 相同，合并不重复给分）', async () => {
  const w = await setup('kid');
  const b = w.ckBucket();
  const now = Date.now();
  b._blind = { week: w.ckWeekTag(), name: '+5 分', pts: 5, at: now };
  w.ckSaveBucket(b);
  const rid = 'ckb_' + b._blind.week + '_' + now;
  w.ad.records.push({ id: rid, date: w.today(), timestamp: now, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 });
  w.ad.ckBlindWeek = b._blind.week;
  w.ad.ckBlindAt = now;
  w.ad.totalPoints = 5;

  /* 家长端拿到打卡桶后兜底兑现：应认出来已入账，不再加一条 */
  w.ckReconcileAwards();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '不重复写流水');
  assert.equal(w.ad.totalPoints, 5, '不重复加分');

  /* 两端各自入账后合并（例如孩子端推送成功前家长端也兑现了）：id 相同 → 合并后仍只有一条 */
  const other = mkAd();
  other.records = [{ id: rid, date: w.today(), timestamp: now, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 }];
  other.totalPoints = 5;
  const merged = w.mergeAccountData(w.ad, other).data;
  assert.equal(merged.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '合并后仍只有一条');
  assert.equal(merged.totalPoints, 5, '总分一致');
});

test('家长端自动兑现孩子抽的盲盒：补写账本流水且幂等', async () => {
  const w = await setup('parent');
  const b = w.ckBucket();
  b._blind = { week: w.ckWeekTag(), name: '孩子抽的奖励', pts: 15, at: Date.now() };
  w.ckSaveBucket(b);
  w.ad = mkAd();
  w.ckReconcileAwards();
  const rec = w.ad.records.filter((r) => r.itemId === 'ck_blindbox');
  assert.equal(rec.length, 1, '家长端兑现一条盲盒流水');
  assert.equal(rec[0].score, 15, '分值正确');
  assert.equal(w.ad.totalPoints, 15, '总分到账');
  assert.equal(w.ad.ckBlindAt, b._blind.at, '同步已抽标记');
  /* 再次自愈不应重复加分 */
  w.ckReconcileAwards();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '幂等不重复');
  assert.equal(w.ad.totalPoints, 15, '总分不重复累加');
});

test('复现：抽盲盒结果经过打卡桶合并后不应被破坏（孩子端反复抽不成功的根因）', async () => {
  const w = await setup('kid');
  const at = Date.now();
  const local = { _cfg: { tasks: [], t: at }, _blind: { week: w.ckWeekTag(), name: '+15 分', pts: 15, at: at } };
  const remote = JSON.parse(JSON.stringify(local)); /* 两端都有 _blind（已同步上去后再次拉取） */
  const merged = w.ckMergeAll(local, remote);
  assert.equal(typeof merged._blind.pts, 'number', 'pts 不应被合并逻辑改写成对象');
  assert.equal(typeof merged._blind.at, 'number', 'at 不应被改写成对象');
  assert.equal(merged._blind.pts, 15);
});

test('孩子端抽盲盒后经同步合并，家长端仍能正常兑现（完整链路）', async () => {
  const kid = await setup('kid');
  const b = kid.ckBucket();
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  for (let i = 0; i < 7; i++) {
    b[kid.ckFmtD(d)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
    d.setDate(d.getDate() + 1);
  }
  kid.ckSaveBucket(b);
  kid.ad.ckBlindPool = [{ n: '孩子奖励', p: 12 }];
  await kid.ckBlindboxOpen();
  const saved = JSON.parse(kid.localStorage.getItem('sp_ck__' + PHONE));
  /* 模拟同步往返：本地与云端都有 _blind */
  const merged = kid.ckMergeAll(saved, JSON.parse(JSON.stringify(saved)));
  assert.equal(typeof merged._blind.pts, 'number', '同步后分值仍是数字');
  assert.equal(kid.ckWeekTagOf(new Date(merged._blind.at)), kid.ckWeekTag(), '同步后仍能判定本周已抽');

  /* 家长端拿到这份打卡桶 → 兑现（只保留 _blind，避免打卡流水自愈混入本用例） */
  const parent = await loadIndex();
  parent.currentUser = PHONE;
  parent.sessionRole = 'parent';
  parent.localStorage.setItem('sp_ck__' + PHONE, JSON.stringify({
    _cfg: merged._cfg,
    _blind: merged._blind
  }));
  parent.ad = mkAd();
  parent.ckReconcileAwards();
  const rec = parent.ad.records.filter((r) => r.itemId === 'ck_blindbox');
  assert.equal(rec.length, 1, '家长端成功兑现');
  assert.equal(rec[0].score, 12, '分值是数字且正确');
  assert.equal(parent.ad.totalPoints, 12);
});

test('端到端：家长端进打卡页拉取到孩子端盲盒标记后应立即兑现积分（时序回归）', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  w.localStorage.setItem('sp_gh_token', 'tok');
  w.ad = mkAd();
  const wk = w.ckWeekTag();
  const cloudBucket = {
    _cfg: { tasks: [], t: Date.now() }, /* 空任务：隔离掉必打卡扣分，聚焦盲盒兑现 */
    _blind: { week: wk, name: '+15 分', pts: 15, at: Date.now() }
  };
  const cloudAll = { [PHONE]: cloudBucket };
  const content = Buffer.from(JSON.stringify(cloudAll)).toString('base64');
  w.fetch = async (url, opts) => {
    if (opts && opts.method === 'PUT') return { ok: true, status: 200, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ sha: 'sha1', content }) };
  };
  /* 家长端本地只有 _cfg，还没有孩子端刚 push 的 _blind */
  w.localStorage.setItem('sp_ck__' + PHONE, JSON.stringify({ _cfg: cloudBucket._cfg }));
  w.curTab = 'checkin';
  w.ckPullAt = 0;
  w.ckReconcileAwards();   /* 第一次：本地无 _blind，不兑现（真实场景：进入打卡页即调用） */
  w.ckShow();              /* 触发 ckSyncPull 拉取云端 */
  await sleep(150);        /* 等 fetch 完成 */
  const rec = w.ad.records.filter((r) => r.itemId === 'ck_blindbox');
  assert.equal(rec.length, 1, '拉取到孩子端盲盒后家长端应立即兑现');
  assert.equal(rec[0].score, 15, '分值正确');
  assert.equal(w.ad.totalPoints, 15, '总分到账');
});

test('孩子端账本尚未加载(ad=null)时抽盲盒不崩溃且状态锁定', async () => {
  const w = await setup('kid');
  const b = w.ckBucket();
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  for (let i = 0; i < 7; i++) {
    b[w.ckFmtD(d)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
    d.setDate(d.getDate() + 1);
  }
  w.ckSaveBucket(b);
  w.ad = null; /* 模拟孩子端刚登录、账本同步尚未返回 */
  await w.ckBlindboxOpen(); /* 不应抛错 */
  const after = JSON.parse(w.localStorage.getItem('sp_ck__' + PHONE));
  assert.ok(after._blind, '_blind 已写入打卡桶');
  assert.equal(typeof after._blind.pts, 'number', '分值保持数字');
  assert.equal(w.ckBlindIsThisWeek(), true, '抽完后状态锁定，不再重复抽');
});

test('孩子端无同步令牌抽盲盒：不产生假成功，_blind 不写入', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'kid';
  /* 故意不配 sp_gh_token：真实场景里孩子端设备可能没配令牌 */
  const b = w.ckBucket();
  const d = new Date();
  const back = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - back - 6);
  for (let i = 0; i < 7; i++) {
    b[w.ckFmtD(d)] = { '6': { c: 1, d: 1, r: 1, t: Date.now() } };
    d.setDate(d.getDate() + 1);
  }
  w.ckSaveBucket(b);
  w.ad = mkAd();
  w.ad.ckBlindPool = [{ n: '测试奖励', p: 15 }];
  w.ckBlindboxOpen();
  const after = w.ckBucket();
  assert.equal(after._blind, undefined, '无令牌时不应写入 _blind（不能假成功）');
  assert.equal(w.ckBlindIsThisWeek(), false, '本周仍可抽（因未真正抽成）');
});

test('ckSyncPush：无令牌返回 false（供调用方如实反馈）', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  /* 不配 token */
  const r = await w.ckSyncPush();
  assert.equal(r, false, '无令牌时 ckSyncPush 返回 false');
});

/* ===== 宽限期：今天 + 前一天都可正常操作，得分与当天一致 ===== */

test('宽限期：昨天任务家长确认完成，得全分（不按补卡半分）', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  w.ckDate = dsY;
  w.ckConfirm(dsY, '6');
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.equal(st.d, 1, '昨天任务应可确认完成');
  assert.equal(st.mk, undefined, '不应被标成补卡（补卡才有 mk 半分数）');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + dsY + '_6');
  assert.ok(rec, '应写全分打卡流水');
  assert.equal(rec.score, 5, '得分与当天一致（5 分，不是一半）');
  assert.equal(rec.date, dsY, '流水必须记在任务所属日（昨天），不能算到今天');
});

test('宽限期：昨天任务孩子可申请完成（状态待家长确认）', async () => {
  const w = await setup('kid');
  const dsY = w.ckAddDays(w.today(), -1);
  w.ckDate = dsY;
  w.ckClaim(dsY, '6');
  const st = (w.ckBucket()[dsY] || {})['6'] || {};
  assert.equal(st.c, 1, '孩子端昨天任务应能提交申请');
  assert.equal(st.d, 0, '仍需家长确认');
});

test('宽限期：前天（超出宽限期）孩子不能申请，家长走补卡半分', async () => {
  const w = await setup('kid');
  const dsX = w.ckAddDays(w.today(), -3);
  w.ckDate = dsX;
  w.ckClaim(dsX, '6');
  const st = (w.ckBucket()[dsX] || {})['6'] || {};
  assert.equal(st.c, undefined, '超出宽限期不能提交申请');

  const p = await loadIndex();
  p.currentUser = PHONE;
  p.sessionRole = 'parent';
  p.localStorage.setItem('sp_gh_token', 'tok');
  seedCkTasks(p, PHONE, TASKS);
  p.ad = mkAd();
  p.ckDate = dsX;
  p.ckMakeup(dsX, '6');
  const mst = (p.ckBucket()[dsX] || {})['6'] || {};
  assert.equal(mst.mk, 2, '超出宽限期仍是补卡半分');
  assert.equal(p.ad.records.find((r) => r.id === 'ckmk_' + dsX + '_6').score, 2);
});

test('宽限期：家长不能对更早日期直接确认（必须走补卡）', async () => {
  const w = await setup();
  const dsX = w.ckAddDays(w.today(), -3);
  w.ckDate = dsX;
  w.ckConfirm(dsX, '6');
  assert.equal((w.ckBucket()[dsX] || {})['6'], undefined, '更早日期不应被直接确认');
  assert.equal(w.ad.records.length, 0, '不应产生流水');
});

test('宽限期渲染：昨天显示可操作按钮，前天显示过期未打卡+补卡', async () => {
  const w = await setup();
  w.ckPullAt = Date.now(); /* 跳过拉取，聚焦渲染 */
  w.ckDate = w.ckAddDays(w.today(), -1);
  w.ckShow();
  const yHtml = w.document.getElementById('ckList').innerHTML;
  assert.ok(yHtml.includes('确认完成'), '昨天应显示可操作的「确认完成」');
  assert.ok(!yHtml.includes('过期未打卡'), '昨天不算过期');

  w.ckDate = w.ckAddDays(w.today(), -2);
  w.ckShow();
  const pHtml = w.document.getElementById('ckList').innerHTML;
  assert.ok(pHtml.includes('确认完成'), '前天（48 小时内）仍可操作');
  assert.ok(!pHtml.includes('过期未打卡'), '前天仍在宽限期');

  w.ckDate = w.ckAddDays(w.today(), -3);
  w.ckShow();
  const xHtml = w.document.getElementById('ckList').innerHTML;
  assert.ok(xHtml.includes('过期未打卡'), '超出宽限期才显示过期未打卡');
  assert.ok(xHtml.includes('补卡 +2 分'), '超出宽限期提供半分补卡');
});

test('宽限期渲染：孩子端昨天显示「我已完成」，前天显示「过期未打卡」', async () => {
  const w = await setup('kid');
  w.ckPullAt = Date.now();
  w.ckDate = w.ckAddDays(w.today(), -1);
  w.ckShow();
  const yHtml = w.document.getElementById('ckList').innerHTML;
  assert.ok(yHtml.includes('我已完成'), '孩子端昨天应能点「我已完成」');
  assert.ok(!yHtml.includes('过期未打卡'));

  w.ckDate = w.ckAddDays(w.today(), -2);
  w.ckShow();
  const pHtml = w.document.getElementById('ckList').innerHTML;
  assert.ok(pHtml.includes('我已完成'), '孩子端前天仍可点「我已完成」');

  w.ckDate = w.ckAddDays(w.today(), -3);
  w.ckShow();
  const xHtml = w.document.getElementById('ckList').innerHTML;
  assert.ok(xHtml.includes('过期未打卡'), '孩子端超出宽限期才显示过期未打卡');
});

/* ===== 24 点规则：跨过 24 点即扣，补做可冲抵已扣分 ===== */

test('24 点规则：前天的任务已扣分（跨过 24 点）', async () => {
  const w = await setup();
  const dsP = w.ckAddDays(w.today(), -2);
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  const st = (w.ckBucket()[dsP] || {})['6'] || {};
  assert.equal(st.m, 1, '前天的必打卡已跨过 24 点 → 扣分');
  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + dsP + '_6').length, 1, '应有扣分流水');
});

test('24 点规则：前天任务家长确认，仍得全分且扣分冲抵', async () => {
  const w = await setup();
  const dsP = w.ckAddDays(w.today(), -2);
  w.ckDate = dsP;
  w.ckConfirm(dsP, '6');
  const st = (w.ckBucket()[dsP] || {})['6'] || {};
  assert.equal(st.d, 1, '前天的任务仍可确认');
  assert.equal(st.mk, undefined, '不是补卡（全分）');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + dsP + '_6');
  assert.ok(rec && rec.score === 5, '得全分 5');
});

test('扣分冲抵：已被提前扣分的任务，家长补确认后扣分撤销并加回总分', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  /* 模拟旧版本/提前结算留下的扣分 */
  w.ad.records.push({
    id: 'ckm_' + dsY + '_6', date: dsY, timestamp: Date.now(), type: 'down',
    itemId: 'ck_must', name: '必打卡未完成', category: '打卡', score: -5
  });
  w.ad.totalPoints = -5;
  const b = w.ckBucket();
  b[dsY] = b[dsY] || {};
  b[dsY]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
  w.ckSaveBucket(b);

  w.ckDate = dsY;
  w.ckConfirm(dsY, '6');

  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + dsY + '_6').length, 0, '扣分流水应被撤销');
  assert.ok(w.ad.del && w.ad.del['r:ckm_' + dsY + '_6'], '应留墓碑防止云端旧副本复活扣分');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + dsY + '_6');
  assert.ok(rec && rec.score === 5, '打卡加全分');
  assert.equal(w.ad.totalPoints, 35, '总分 = 打卡 5 + 必打卡档 10 + 全勤 20（扣分已撤销）');
});

test('扣分冲抵：补卡（超出宽限期）同样撤销扣分', async () => {
  const w = await setup();
  const dsX = w.ckAddDays(w.today(), -5);
  w.ad.records.push({
    id: 'ckm_' + dsX + '_6', date: dsX, timestamp: Date.now(), type: 'down',
    itemId: 'ck_must', name: '必打卡未完成', category: '打卡', score: -5
  });
  w.ad.totalPoints = -5;
  w.ckDate = dsX;
  w.ckMakeup(dsX, '6');
  assert.equal(w.ad.records.filter((r) => r.id === 'ckm_' + dsX + '_6').length, 0, '补卡后扣分应撤销');
  const mk = w.ad.records.find((r) => r.id === 'ckmk_' + dsX + '_6');
  assert.ok(mk && mk.score === 2, '补卡仍是半分');
  assert.equal(w.ad.totalPoints, 12, '总分 = 补卡 2 + 撤销扣分 5 + 必打卡档 10');
});

test('扣分显示：已扣分即使在可补做窗口内也要显示「已扣X分」（可点掉）', async () => {
  const w = await setup();
  const dsP = w.ckAddDays(w.today(), -2);
  const b = w.ckBucket();
  b[dsP] = b[dsP] || {};
  b[dsP]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
  w.ckSaveBucket(b);
  w.ad.records.push({ id: 'ckm_' + dsP + '_6', date: dsP, timestamp: Date.now(), type: 'down', itemId: 'ck_must', name: '必打卡任务（必打卡未完成）', category: '打卡', score: -5 });
  w.ad.totalPoints = -5;
  w.ckPullAt = Date.now();
  w.ckDate = dsP;
  w.ckShow();
  const html = w.document.getElementById('ckList').innerHTML;
  assert.ok(html.includes('已扣5分'), '显示已扣分，家长可点 ✕ 删除');
  assert.ok(html.includes('确认完成'), '同时仍可补做（补做后自动冲抵）');
});

/* ===== 流水日期：补做昨天/前天的任务，积分算在任务所属日，不算到今天 ===== */

test('补做昨天任务：积分记在昨天，今天不多出一笔', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  w.ckPullAt = Date.now();
  w.ckDate = dsY;
  w.ckConfirm(dsY, '6');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + dsY + '_6');
  assert.equal(rec.date, dsY, '打卡流水日期=任务所属日');
  assert.equal(w.ad.records.filter((r) => r.date === w.today() && r.itemId === 'ck_reward').length, 0, '今天的账里不应出现补做积分');
});

test('补做前天任务：积分记在前天（连带奖励也记当天）', async () => {
  const w = await setup();
  const dsP = w.ckAddDays(w.today(), -2);
  w.ckPullAt = Date.now();
  w.ckDate = dsP;
  w.ckConfirm(dsP, '6');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + dsP + '_6');
  assert.equal(rec.date, dsP, '打卡流水日期=前天');
  const mb = w.ad.records.find((r) => r.id === 'ckmb_' + dsP);
  assert.ok(mb && mb.date === dsP, '必打卡档 +10 也记在前天');
  const db = w.ad.records.find((r) => r.id === 'ckb_' + dsP);
  assert.ok(db && db.date === dsP, '全勤档 +20 也记在前天');
});

test('自愈：历史上记在确认当天的补做积分，被归回任务所属日（分数不变）', async () => {
  const w = await setup();
  const dsY = w.ckAddDays(w.today(), -1);
  w.ad.records.push({
    id: 'ck_' + dsY + '_6', date: w.today(), timestamp: Date.now(), type: 'up',
    itemId: 'ck_reward', name: '必打卡任务（打卡）', category: '打卡', score: 5
  });
  w.ad.totalPoints = 5;
  const n = w.ckFixAwardDates();
  assert.equal(n, 1, '应修正 1 条');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + dsY + '_6');
  assert.equal(rec.date, dsY, '日期已归回昨天');
  assert.equal(rec.score, 5, '分数不变');
  assert.equal(w.ad.totalPoints, 5, '总分不变');
  assert.equal(w.ckFixAwardDates(), 0, '幂等：再跑不改动');
});

test('自愈：非打卡流水（手动记录/补卡）日期不受影响', async () => {
  const w = await setup();
  w.ad.records.push({ id: 'r1', date: w.today(), timestamp: Date.now(), type: 'up', category: '学习', score: 3, name: '阅读' });
  w.ad.records.push({ id: 'ckmk_' + w.today() + '_6', date: w.today(), timestamp: Date.now(), type: 'up', itemId: 'ck_makeup', category: '打卡', score: 2, name: '补卡' });
  assert.equal(w.ckFixAwardDates(), 0);
  assert.equal(w.ad.records[0].date, w.today());
});

test('周末任务：周日完成记周日（同一周末），周末外补做才归周六', async () => {
  const w = await setup();
  /* 取最近一个真实的周六/周日，避免用例随「今天是星期几」飘 */
  const dow = new Date(w.today() + 'T00:00:00').getDay();
  const sun = w.ckAddDays(w.today(), -((dow + 7) % 7)); /* 最近一个周日（今天是周日则为今天） */
  const sat = w.ckAddDays(sun, -1);
  const b = w.ckBucket();
  b._cfg = { tasks: [{ id: 'w1', name: '周末阅读', subj: 'chinese', must: 0, pt: 5, recur: { type: 'weekend' } }], t: Date.now() - 30 * 86400000 };
  b[sat] = { w1: { c: 1, d: 1, r: 0, dd: sun, t: Date.now() } };
  w.ckSaveBucket(b);

  w.ckAward(sat, 'w1');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + sat + '_w1');
  assert.equal(rec.date, sun, '周日完成的周末任务记周日');

  /* 周末之外补做（如周三才确认）→ 归周六锚点 */
  const w2 = await setup();
  const b2 = w2.ckBucket();
  b2._cfg = b._cfg;
  const sat2 = w2.ckAddDays(w2.today(), -6);
  const ddOutside = w2.ckAddDays(sat2, 3); /* 周六 +3 = 周二，肯定不在同一周末 */
  b2[sat2] = { w1: { c: 1, d: 1, r: 0, dd: ddOutside, t: Date.now() } };
  w2.ckSaveBucket(b2);
  w2.ckAward(sat2, 'w1');
  const rec2 = w2.ad.records.find((r) => r.id === 'ck_' + sat2 + '_w1');
  assert.equal(rec2.date, sat2, '周末外补做 → 记周六锚点');
});
test('周末任务：周末之外才补做（如周一确认），归到周六锚点', async () => {
  const w = await setup();
  const sat = w.ckAddDays(w.today(), -6);
  const b = w.ckBucket();
  b._cfg = { tasks: [{ id: 'w1', name: '周末阅读', subj: 'chinese', must: 0, pt: 5, recur: { type: 'weekend' } }], t: Date.now() - 30 * 86400000 };
  b[sat] = { w1: { c: 1, d: 1, r: 0, dd: w.today(), t: Date.now() } }; /* dd=今天（周一/周五都算周末外） */
  w.ckSaveBucket(b);
  w.ckAward(sat, 'w1');
  const rec = w.ad.records.find((r) => r.id === 'ck_' + sat + '_w1');
  assert.equal(rec.date, sat, '不在同一周末内 → 记周六锚点');
});

/* ===== 并发推送：孩子端抽盲盒时 ckShow 会抢先触发一次推送，不能因此误报「同步失败」 ===== */

test('同步推送并发：忙中再调用复用同一个 Promise，不返回假失败', async () => {
  const w = await setup('kid');
  w.localStorage.setItem('sp_ck_sync_pending', '1');
  let release = null;
  w.fetch = (url, opts) => {
    if (opts && opts.method === 'PUT') {
      return new Promise((res) => { release = () => res({ ok: true, status: 200, json: async () => ({}) }); });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ sha: 's1', content: Buffer.from('{}').toString('base64') }) });
  };
  const p1 = w.ckSyncPush();
  const p2 = w.ckSyncPush(); /* 进行中：必须复用同一个 Promise */
  assert.equal(p1, p2, '应复用进行中的 Promise');
  await sleep(60);
  assert.ok(release, 'PUT 已发出');
  release();
  assert.equal(await p2, true, '真实结果应为成功');
  assert.equal(w.localStorage.getItem('sp_ck_sync_pending'), null, '成功后清除待推标记');
});

test('回滚历史批量扣分：今天之前的已扣分全部撤销、加回总分并永久豁免', async () => {
  const w = await setup();
  w.CK_PEN_START = w.today(); /* 真实边界：今天起才扣 */
  const b = w.ckBucket();
  for (let i = 3; i <= 5; i++) {
    const ds = w.ckAddDays(w.today(), -i);
    b[ds] = b[ds] || {};
    b[ds]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
    w.ad.records.push({ id: 'ckm_' + ds + '_6', date: ds, timestamp: Date.now(), type: 'down', itemId: 'ck_must', name: '数学口算（必打卡未完成）', category: '打卡', score: -5 });
  }
  w.ckSaveBucket(b);
  w.ad.totalPoints = -15;

  const n = w.ckRollbackBulkPenalties();
  assert.equal(n, 3, '应撤销 3 条历史扣分');
  assert.equal(w.ad.records.length, 0, '扣分流水已删除');
  assert.equal(w.ad.totalPoints, 0, '总分全部加回');
  assert.ok(w.ad.del['r:ckm_' + w.ckAddDays(w.today(), -3) + '_6'], '写了删除墓碑，云端旧副本合并不回来');
  const st = w.ckBucket()[w.ckAddDays(w.today(), -3)]['6'];
  assert.equal(st.m, 0, '已扣标记清零');
  assert.equal(st.x, 1, '打永久豁免标记');
  assert.equal(w.ckRollbackBulkPenalties(), 0, '幂等');
});

test('历史冻结：生效起点之前的必打卡无论过多久都不再结算', async () => {
  const w = await setup();
  w.CK_PEN_START = w.today();
  w.ad.totalPoints = 0;
  const dsOld = w.ckAddDays(w.today(), -10);
  w.ckMustSweep(new Date(w.today() + 'T00:30:00'));
  const st = (w.ckBucket()[dsOld] || {})['6'] || {};
  assert.notEqual(st.m, 1, '历史日期不结算');
  assert.equal(w.ad.records.filter((r) => r.id.indexOf('ckm_') === 0).length, 0, '不产生扣分流水');
});

/* ===== 孩子端盲盒兑现：家长端按自己的本周周码入账（防孩子设备周码/时钟偏差漏兑现） ===== */

test('孩子端盲盒兑现：周码以家长端为准，且幂等', async () => {
  const w = await setup();
  const b = w.ckBucket();
  b._blind = { week: '1999-W01', name: '+8 分', pts: 8, at: Date.now() }; /* 孩子端周码写错 */
  w.ckSaveBucket(b);

  w.ckReconcileAwards();
  const rec = w.ad.records.find((r) => String(r.id).startsWith('ckb_' + w.ckWeekTag()) && r.itemId === 'ck_blindbox');
  assert.ok(rec && rec.score === 8, '按家长端本周入账');
  assert.equal(w.ad.totalPoints, 8, '积分到账');
  assert.ok(w.ad.ckBlindAt > 0, '记录已抽时间戳，双端状态一致');

  w.ckReconcileAwards();
  assert.equal(w.ad.records.filter((r) => r.itemId === 'ck_blindbox').length, 1, '幂等：不重复给分');
});

test('孩子端盲盒兑现后，孩子端不再显示可抽按钮', async () => {
  const w = await setup();
  const b = w.ckBucket();
  b._blind = { week: w.ckWeekTag(), name: '+8 分', pts: 8, at: Date.now() };
  b._cfg = { tasks: TASKS, t: Date.now() };
  w.ckSaveBucket(b);
  w.ckLastWeekFull = () => true;
  const html = w.ckBlindboxHtml();
  assert.ok(html.includes('已抽过'), '已抽过状态');
  assert.ok(!html.includes('抽全勤盲盒'), '不再显示抽取按钮');
});

/* ===== 指定任务的历史扣分清理 ===== */

test('按名称清除扣分：只删「S级默写」的扣分，加回总分并写墓碑（幂等）', async () => {
  const w = await setup();
  w.ad.records.push({ id: 'ckm_2026-12-05_6', date: '2026-12-05', timestamp: Date.now(), type: 'down', itemId: 'ck_must', name: 'S级默写（必打卡未完成）', category: '打卡', score: -5 });
  w.ad.records.push({ id: 'ckm_2026-12-04_7', date: '2026-12-04', timestamp: Date.now(), type: 'down', itemId: 'ck_must', name: '数学口算（必打卡未完成）', category: '打卡', score: -5 });
  w.ad.totalPoints = -10;

  const n = w.ckPurgePenaltiesByName('S级默写');
  assert.equal(n, 1, '只删 S级默写那一条');
  assert.equal(w.ad.records.length, 1, '其他扣分保留');
  assert.equal(w.ad.totalPoints, -5, '总分加回 5 分');
  assert.ok(w.ad.del['r:ckm_2026-12-05_6'], '写墓碑防云端复活');
  assert.equal(w.ckPurgePenaltiesByName('S级默写'), 0, '幂等');
});

test('孩子端整页刷新：商城总积分跟随最新数据（不再停在打开那一刻）', async () => {
  const w = await setup('kid');
  w.ad.totalPoints = 42;
  w.renderAll(w.ad);
  const el = w.document.getElementById('kShopPts');
  assert.equal(el.textContent, '42');
  w.ad.totalPoints = 37;
  w.renderAll(w.ad);
  assert.equal(el.textContent, '37', '刷新后与云端一致');
});


/* ===== 盲盒记录 id 必须唯一：同一周两笔不能撞 id（撞了合并时会被按 id 去重吞掉一条） ===== */

test('盲盒入账 id 带时间戳，同周两笔不撞 id、合并后都保留', async () => {
  const w = await setup();
  const wk = w.ckWeekTag();
  w.ad.records.push({ id: 'ckb_' + wk + '_1000', date: w.today(), timestamp: 1000, type: 'up', itemId: 'ck_blindbox', name: '+10 分', category: '打卡', score: 10 });
  w.ad.records.push({ id: 'ckb_' + wk + '_2000', date: w.today(), timestamp: 2000, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 });
  w.ad.totalPoints = 15;

  const merged = w.mergeAccountData(w.ad, JSON.parse(JSON.stringify(w.ad))).data;
  assert.equal(merged.records.filter((r) => r.itemId === 'ck_blindbox').length, 2, '两笔都保留');
  assert.equal(merged.totalPoints, 15);
});

test('本周已入账判断：前缀兼容旧 id（ckb_<周>）与新 id（ckb_<周>_<时间戳>）', async () => {
  const w = await setup();
  const wk = w.ckWeekTag();
  w.ad.records.push({ id: 'ckb_' + wk, date: w.today(), timestamp: 1, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 });
  assert.equal(w.ckBlindAwarded(wk), true, '旧格式也算已入账');

  w.ad.records = [{ id: 'ckb_' + wk + '_999', date: w.today(), timestamp: 999, type: 'up', itemId: 'ck_blindbox', name: '+5 分', category: '打卡', score: 5 }];
  assert.equal(w.ckBlindAwarded(wk), true, '新格式也算已入账');
  assert.equal(w.ckBlindAwarded('1999-W01'), false, '别的周不算');
});

/* ===== 任务配置跨设备同步：拉取以云端配置为准（2026-12-08「任务不同步」事故回归） =====
   事故根因：新设备一打开「管理任务」就写了一份 _cfg={tasks:默认,t:Date.now()}，之后合并时
   「比 t 取大」永远选这份本机配置 → 云端任务列表再也同步不进这台设备，两端永久分叉。 */

function ckCloudFetch(remoteUser) {
  return () => Promise.resolve({
    ok: true, status: 200,
    json: async () => ({ sha: 's1', content: Buffer.from(JSON.stringify(remoteUser || {})).toString('base64') })
  });
}
const cloudTask = (id, name) => ({ id, name, subj: 'math', pt: 5, must: 0, recur: { type: 'daily' } });

test('新设备打开「管理任务」不再生成假配置；拉取后采用云端任务列表', async () => {
  const w = await setup();
  /* 本机只有打卡状态、没有任何 _cfg（等价于新设备） */
  const dsY = w.ckAddDays(w.today(), -1);
  w.localStorage.setItem('sp_ck__' + PHONE, JSON.stringify({ [dsY]: { '6': { c: 1, d: 1, r: 1, t: 1 } } }));

  w.ckCfgOpen();
  assert.equal(w.ckBucket()._cfg, undefined, '打开管理页不得写入本机配置（旧版这里写 t=now，永久压住云端）');

  w.fetch = ckCloudFetch({ [PHONE]: { _cfg: { tasks: [cloudTask('cx', '云端任务')], t: Date.now() - 86400000 } } });
  await new Promise((r) => w.ckSyncPull(r));
  assert.equal(w.ckCfg().tasks.map((t) => t.name).join(','), '云端任务', '拉取后应采用云端任务');
  assert.equal(w.localStorage.getItem('sp_ck_cfg_dirty'), null, '采用云端配置后不应留待推标记');
});

test('本机有未上传的任务改动时，拉取保留本机配置（不会被旧云端覆盖）', async () => {
  const w = await setup();
  w.ckCfgSave([cloudTask('mine', '本机刚改的')]);
  assert.equal(w.localStorage.getItem('sp_ck_cfg_dirty'), '1', '保存后应有待推标记');

  w.fetch = ckCloudFetch({ [PHONE]: { _cfg: { tasks: [cloudTask('old', '云端旧任务')], t: Date.now() - 86400000 } } });
  await new Promise((r) => w.ckSyncPull(r));
  assert.equal(w.ckCfg().tasks.map((t) => t.name).join(','), '本机刚改的', '未上云的改动不能被云端旧配置冲掉');
});

test('采用云端配置时保留本地「已删任务快照」（历史加分靠它找回原名原分）', async () => {
  const w = await setup();
  const b = w.ckBucket();
  b._cfg = { tasks: [cloudTask('a', '本机任务')], t: 1000, retired: [{ id: 'gone', name: '已删任务', pt: 5 }] };
  w.ckSaveBucket(b);

  w.fetch = ckCloudFetch({ [PHONE]: { _cfg: { tasks: [cloudTask('b', '云端任务')], t: Date.now() } } });
  await new Promise((r) => w.ckSyncPull(r));
  assert.equal(w.ckCfg().tasks.map((t) => t.name).join(','), '云端任务');
  const rt = w.ckTaskById('gone');
  assert.ok(rt && rt.name === '已删任务', '本地 retired 快照应并进采用后的配置');
});

test('保存任务：立即上云，推成功后清掉待推标记', async () => {
  const w = await setup();
  let putBody = null;
  w.fetch = (url, opts = {}) => {
    if (opts.method === 'PUT') {
      putBody = JSON.parse(opts.body);
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ content: { sha: 's2' } }) });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ sha: 's1', content: Buffer.from('{}').toString('base64') }) });
  };
  w.ckCfgSave([cloudTask('n1', '新任务')]);
  await sleep(120);
  assert.ok(putBody, '保存后应立即 PUT 上云');
  assert.equal(w.localStorage.getItem('sp_ck_cfg_dirty'), null, '推成功后清待推标记');
  const pushed = JSON.parse(Buffer.from(putBody.content, 'base64').toString('utf8'));
  assert.equal(pushed[PHONE]._cfg.tasks[0].name, '新任务');
  assert.equal(pushed[PHONE]._cfg.ed, 1, '人工编辑的配置带 ed 标记');
});

test('手动「从云端同步任务」：用云端列表覆盖本机，历史快照保留', async () => {
  const w = await setup();
  const b = w.ckBucket();
  b._cfg = { tasks: [cloudTask('a', '本机任务')], t: 1000, retired: [{ id: 'gone', name: '已删任务', pt: 5 }] };
  w.ckSaveBucket(b);
  w.fetch = ckCloudFetch({ [PHONE]: { _cfg: { tasks: [cloudTask('b', '云端任务1'), cloudTask('c', '云端任务2')], t: 2000 } } });

  w.ckCfgPullCloud();
  w.ec(); /* 确认弹窗：执行确认回调 */
  await sleep(150);
  assert.equal(w.ckCfg().tasks.map((t) => t.name).join(','), '云端任务1,云端任务2', '应覆盖为本机=云端');
  assert.ok(w.ckTaskById('gone'), '已删任务快照保留');
});
