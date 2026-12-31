/* 报告页：加分构成合并 / 区间过滤 / 明细弹窗 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, mkAd, rec } from './lib.mjs';

const PHONE = '13800000000';

async function setupWithRecords() {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  w.ad = mkAd();
  w.ad.records.push(rec(w, { id: 'a', score: 5, itemId: 'ck_reward', name: '读书（打卡）', category: '打卡' }));
  w.ad.records.push(rec(w, { id: 'b', score: 20, itemId: 'ck_bonus', name: '当日打卡全部完成', category: '打卡' }));
  w.ad.records.push(rec(w, { id: 'c', score: 10, itemId: 'ck_must_bonus', name: '当日必打卡全部完成', category: '打卡' }));
  w.ad.records.push(rec(w, { id: 'd', score: 2, itemId: 'ck_makeup', name: '读书（补卡）', category: '打卡' }));
  w.ad.records.push(rec(w, { id: 'e', score: 8, category: '学习', name: '作业全对' }));
  w.ad.records.push(rec(w, { id: 'f', score: 4, itemId: 'quiz_reward', name: '答题获取', category: '学习' }));
  return w;
}

test('报告：加分构成中补卡与打卡奖励合并为一项「打卡奖励」', async () => {
  const w = await setupWithRecords();
  w.setReportRange('month');
  const body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(body.includes('打卡奖励'), '应存在「打卡奖励」项');
  assert.ok(body.includes('+37'), '金额应为 5+20+10+2=37');
  assert.ok(!/class="rp-cat">打卡</.test(body), '不应再单列「打卡」分类');
});

test('报告：答题奖励仍单独成项，普通分类照旧', async () => {
  const w = await setupWithRecords();
  w.setReportRange('month');
  const body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(body.includes('答题奖励'));
  assert.ok(body.includes('学习'));
  assert.ok(body.includes('+8'));
});

test('报告：打卡奖励明细包含补卡记录', async () => {
  const w = await setupWithRecords();
  w.setReportRange('month');
  w.openRdCkR();
  const html = w.document.body.innerHTML;
  assert.ok(html.includes('补卡'), '明细里应能看到补卡记录');
});

test('报告：区间过滤——历史记录不计入本月', async () => {
  const w = await setupWithRecords();
  w.ad.records.push(rec(w, { id: 'old', date: '2025-12-01', score: 99, category: '学习', name: '去年加分' }));
  w.setReportRange('month');
  const body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(!body.includes('+99'), '本月视图不应包含去年记录');
});

test('报告：本年区间包含全年记录', async () => {
  const w = await setupWithRecords();
  w.ad.records.push(rec(w, { id: 'old', date: '2026-01-15', score: 99, category: '学习', name: '年初加分' }));
  w.setReportRange('year');
  const body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(body.includes('+99'), '本年视图应包含该记录');
});

test('报告：自定义区间只统计所选范围', async () => {
  const w = await setupWithRecords();
  const ds1 = w.today();
  const ds2 = w.ckAddDays(w.today(), -40);
  w.ad.records.push(rec(w, { id: 'old', date: ds2, score: 77, category: '学习', name: '区间外' }));
  w.reportCustom = { start: ds1, end: ds1 };
  w.renderReport(); /* custom 需选定日期后才生效，这里直接渲染 */
  const body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(!body.includes('+77'), '区间外记录不应出现');
  assert.ok(body.includes('+8'), '区间内记录应出现');
});

/* ===== 本年按月柱状图：点击月份 → 下方加分/扣分/刷题打卡/兑换按该月统计（v1.8.3） ===== */
test('报告：本年柱状图月份可点选，下方统计与明细弹窗联动到该月，再点取消', async () => {
  const w = await setupWithRecords();
  const curYm = w.today().slice(0, 7);
  const year = curYm.slice(0, 4);
  const prevYm = (curYm !== year + '-01') ? (year + '-01') : (year + '-02');
  const prevDate = prevYm + '-15';
  /* 上月（选中的目标月）：加分 61 / 扣分 -33 / 答题 7 / 兑换 1 次 50 分 */
  w.ad.records.push(rec(w, { id: 'p1', date: prevDate, score: 61, category: '运动', name: '上月加分' }));
  w.ad.records.push(rec(w, { id: 'p2', date: prevDate, score: -33, category: '拖拉', name: '上月扣分' }));
  w.ad.records.push(rec(w, { id: 'p3', date: prevDate, score: 7, itemId: 'quiz_reward', name: '答题获取', category: '学习' }));
  w.ad.exchanges.push({ id: 'pe1', date: prevDate, timestamp: Date.now(), name: '上月兑换', cost: 50 });
  /* 本月：加分 8 / 扣分 -3 / 答题 2 / 兑换 2 次共 10 分 */
  w.ad.records.push(rec(w, { id: 'c1', date: w.today(), score: 8, category: '阅读', name: '本月加分' }));
  w.ad.records.push(rec(w, { id: 'c2', date: w.today(), score: -3, category: '拖拉', name: '本月扣分' }));
  w.ad.records.push(rec(w, { id: 'c3', date: w.today(), score: 2, itemId: 'quiz_reward', name: '答题获取', category: '学习' }));
  w.ad.exchanges.push({ id: 'ce1', date: w.today(), timestamp: Date.now(), name: '本月兑换1', cost: 5 });
  w.ad.exchanges.push({ id: 'ce2', date: w.today(), timestamp: Date.now(), name: '本月兑换2', cost: 5 });

  w.setReportRange('year');
  let body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(body.includes('onclick="rdPickMonth(\'' + prevYm + '\')"'), '月份柱可点击选中');
  assert.ok(body.includes('点击月份柱查看该月统计'), '有操作提示');
  assert.ok(body.includes('+61') && body.includes('+8'), '未选月份时按整年展示（同时含上月 61 与本月 8）');
  assert.ok(!body.includes('已选 '), '默认未选中月份');

  w.rdPickMonth(prevYm);
  body = w.document.getElementById('reportBody').innerHTML;
  const label = prevYm.slice(0, 4) + '年' + parseInt(prevYm.slice(5), 10) + '月';
  assert.ok(body.includes('已选 ' + label), '提示当前选中月份');
  assert.ok(body.includes('加分构成 · ' + label), '加分构成标题标注月份');
  assert.ok(body.includes('扣分构成 · ' + label), '扣分构成标题标注月份');
  const upSec = body.slice(body.indexOf('加分构成'), body.indexOf('扣分构成'));
  const downSec = body.slice(body.indexOf('扣分构成'), body.indexOf('刷题与打卡'));
  assert.ok(upSec.includes('+61') && !upSec.includes('+8'), '加分构成只含选中月份（仅 61，不含本月 8）');
  assert.ok(downSec.includes('-33') && !downSec.includes('-3<'), '扣分构成只含选中月份');
  assert.ok(body.includes('当月答对') && body.includes('当月答题积分'), '刷题卡片切换为当月口径');
  assert.ok(body.includes('<div class="sv num">7</div>'), '当月答题积分为 7');
  assert.ok(!body.includes('<div class="sv num">9</div>'), '不把两月答题积分相加');
  assert.ok(body.includes('兑换（' + label + '，点击查看明细）'), '兑换标题标注月份');
  assert.ok(body.includes('<div class="sv num">50</div>') && !body.includes('<div class="sv num">10</div>'), '兑换只统计选中月份');

  /* 明细弹窗跟随选中月份 */
  w.openRdCat('运动');
  let modal = w.document.getElementById('mRdBody').innerHTML;
  assert.ok(modal.includes('上月加分') && !modal.includes('作业全对'), '分类明细只列选中月份');
  w.openRdQuiz();
  modal = w.document.getElementById('mRdBody').innerHTML;
  assert.ok(w.document.getElementById('mRdTitle').textContent.includes('答题积分明细 · ' + label), '答题明细标题标注月份');
  assert.ok(modal.includes('>+7</div>') && !modal.includes('>+2</div>'), '答题明细只含选中月份记录');

  /* 再点同月取消，恢复整年 */
  w.rdPickMonth(prevYm);
  body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(!body.includes('已选 '), '取消选中');
  assert.ok(body.includes('+61') && body.includes('+8'), '恢复整年统计（61 与 8 都回来）');
  assert.ok(body.includes('累计答对'), '恢复累计口径');
});

test('报告：切换范围时清除已选月份，周/月视图柱状图仍点开单日明细', async () => {
  const w = await setupWithRecords();
  w.setReportRange('year');
  w.rdPickMonth(w.today().slice(0, 7));
  assert.ok(w.document.getElementById('reportBody').innerHTML.includes('已选 '));
  w.setReportRange('month');
  const body = w.document.getElementById('reportBody').innerHTML;
  assert.ok(!body.includes('已选 '), '切换范围后清除月份选择');
  assert.ok(!body.includes('rdPickMonth'), '非按月视图不出现月份选择');
  assert.ok(body.includes('openRdDay('), '逐日柱仍打开单日明细');
});

test('报告柱状图：每个统计格加分/扣分分成两根立柱，并标注数值', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  w.ad = mkAd();
  w.ad.records.push(rec(w, { id: 'u8', date: w.today(), score: 8, category: '阅读', name: '今日加分' }));
  w.ad.records.push(rec(w, { id: 'd3', date: w.today(), score: -3, category: '拖拉', name: '今日扣分' }));
  w.setReportRange('week');
  const body = w.document.getElementById('reportBody');
  assert.ok(body.innerHTML.includes('每日加分 / 扣分'), '标题体现加分/扣分分开');
  assert.ok(body.innerHTML.includes('每月加分 / 扣分') === false, '周视图不显示每月标题');

  const cols = [...body.querySelectorAll('.rp-chart .rp-col')];
  assert.equal(cols.length, 7, '本周 7 天 = 7 个统计列');
  for (const c of cols) {
    assert.equal(c.querySelectorAll('.rp-bars .rp-b').length, 2, '每列必须两根立柱（加分 + 扣分）');
    assert.equal(c.querySelectorAll('.rp-bar').length, 2, '每列两个柱子元素');
  }
  const todayCol = cols[cols.length - 1];
  const bars = [...todayCol.querySelectorAll('.rp-bar')];
  assert.ok(bars[0].classList.contains('u') && bars[1].classList.contains('d'), '左绿=加分，右红=扣分');
  assert.equal(bars[0].querySelector('.rp-bv').textContent, '+8', '加分柱标注 +8');
  assert.equal(bars[1].querySelector('.rp-bv').textContent, '-3', '扣分柱标注 -3');
  assert.ok(bars[0].getAttribute('style').includes('height:100%'), '加分柱按全局最大绝对值 8 撑满');
  assert.ok(bars[1].getAttribute('style').includes('height:38%'), '扣分柱 3/8 ≈ 38%');
  assert.ok(todayCol.getAttribute('title').includes('加分 +8') && todayCol.getAttribute('title').includes('扣分 -3'), '悬浮提示同时含加分与扣分');

  const first = cols[0];
  const firstVals = [...first.querySelectorAll('.rp-bv')].map((x) => x.textContent);
  assert.deepEqual(firstVals, ['0', '0'], '无记录日两根柱都标 0');
  const legend = body.querySelector('.rp-lg').textContent;
  assert.ok(legend.includes('加分') && legend.includes('扣分'), '图例标注加分/扣分');

  /* 竖向柱高按全局最大值归一，不会因为某天只有扣分就撑满 */
  const w2 = await loadIndex();
  w2.currentUser = PHONE;
  w2.sessionRole = 'parent';
  w2.ad = mkAd();
  const dPrev = w2.ckAddDays(w2.today(), -1);
  w2.ad.records.push(rec(w2, { id: 'p10', date: dPrev, score: 10, category: '阅读', name: '昨日加分' }));
  w2.ad.records.push(rec(w2, { id: 'p4', date: w2.today(), score: -4, category: '拖拉', name: '今日扣分' }));
  w2.setReportRange('week');
  const c2 = [...w2.document.querySelectorAll('#reportBody .rp-chart .rp-col')];
  const prevBars = [...c2[c2.length - 2].querySelectorAll('.rp-bar')];
  assert.equal(prevBars[0].querySelector('.rp-bv').textContent, '+10');
  assert.equal(prevBars[1].querySelector('.rp-bv').textContent, '0');
  assert.ok(prevBars[0].getAttribute('style').includes('height:100%'), '10 分为全图最高柱');
  const todayBars = [...c2[c2.length - 1].querySelectorAll('.rp-bar')];
  assert.ok(todayBars[1].getAttribute('style').includes('height:40%'), '扣分 4/10 = 40%');

  /* 本月逐日：横坐标每天的日期都要展示出来（不再抽样省略），并保留横向滚动 */
  w.setReportRange('month');
  const mb = w.document.getElementById('reportBody');
  assert.ok(mb.innerHTML.includes('每日加分 / 扣分'), '本月逐日视图同样使用加分/扣分标题');
  assert.ok(mb.querySelector('.rp-scroll .rp-inner'), '图表外层有横向滚动容器');
  const dayN = parseInt(w.today().slice(8), 10);
  const monthCols = [...mb.querySelectorAll('.rp-chart .rp-col')];
  assert.equal(monthCols.length, dayN, '本月统计列 = 本月 1 号到今天的天数');
  const monthXl = [...mb.querySelectorAll('.rp-x .rp-xl')];
  assert.equal(monthXl.length, dayN, '横坐标每天一个刻度');
  assert.deepEqual(monthXl.map((x) => x.textContent), Array.from({ length: dayN }, (_, i) => String(i + 1)), '横坐标完整展示 1…今天的每个日期数字');
  assert.ok(monthCols.every((c) => c.querySelectorAll('.rp-b').length === 2), '每天都有加分/扣分双柱');

  /* 本年按月：12 个月立柱完整展示、月份刻度完整，相邻月背景交替区分 */
  w.setReportRange('year');
  const yb = w.document.getElementById('reportBody');
  assert.ok(yb.innerHTML.includes('每月加分 / 扣分'), '本年视图标题为每月加分 / 扣分');
  assert.equal(yb.querySelectorAll('.rp-chart .rp-col').length, 12, '本年 12 个月 12 个统计列');
  const yearXl = [...yb.querySelectorAll('.rp-x .rp-xl')].map((x) => x.textContent);
  assert.deepEqual(yearXl, ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'], '月份刻度 1月~12月 全部展示');

  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.rp-chart .rp-col:nth-child(odd){background:var(--primary-l)}'), '相邻统计格奇数位为淡蓝底');
  assert.ok(css.includes('.rp-chart .rp-col:nth-child(even){background:var(--warn-l)}'), '相邻统计格偶数位为淡黄底');
  assert.ok(!css.includes('.rp-b.bu{') && !css.includes('.rp-b.bd{'), '不再给单根立柱各自加底（改为按统计格交替背景）');
});

test('报告：本年视图滑到后面月份点选某月后，图表横向滚动位置不回到最左', async () => {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  w.ad = mkAd();
  w.setReportRange('year');
  const sc = w.document.querySelector('#reportBody .rp-scroll');
  assert.ok(sc, '本年视图有横向滚动容器');
  sc.scrollLeft = 180; // 模拟用户已滑到后面的月份
  const target = w.today().slice(0, 7);
  w.rdPickMonth(target);
  const sc2 = w.document.querySelector('#reportBody .rp-scroll');
  assert.notEqual(sc2, sc, '重渲染后是新的滚动容器节点');
  assert.equal(sc2.scrollLeft, 180, '点选月份后保持原来的横向滚动位置，不自动弹回最左');
  assert.ok(w.document.getElementById('reportBody').innerHTML.includes('已选 '), '月份已选中');

  /* 再点同月取消，同样不弹回最左 */
  w.rdPickMonth(target);
  assert.equal(w.document.querySelector('#reportBody .rp-scroll').scrollLeft, 180, '取消选中同样保持滚动位置');

  /* 主动切换区间（如本年→本周）时新视图从头开始展示，允许回到最左 */
  w.setReportRange('week');
  assert.equal(w.document.querySelector('#reportBody .rp-scroll').scrollLeft, 0, '切换区间后从头展示');
});
