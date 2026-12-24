/* 成就徽章：由账本打卡 / 刷题进度 / 专注历史实时计算，孩子端记录页顶部徽章条 + 报告页徽章墙 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd } from './lib.mjs';

const PHONE = '13800000000';
const arr = (a) => Array.from(a);

async function win(role, extra) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  w.ad = mkAd(extra || {});
  return w;
}
function fmtOff(off) {
  const d = new Date();
  d.setDate(d.getDate() + off);
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : '' + m) + '-' + (day < 10 ? '0' + day : '' + day);
}

test('成就徽章数据：打卡连续天数 / 累计次数 / 累计得分 / 刷题答对 / 专注局数 统计正确', async () => {
  const w = await win('parent');
  const recs = [];
  for (let i = 0; i < 7; i++) {
    const ds = fmtOff(-i);
    recs.push({ id: 'ck_' + ds + '_t', date: ds, timestamp: Date.now(), type: 'up', itemId: 'ck_reward', name: '任务（打卡）', category: '打卡', score: 5 });
  }
  recs.push({ id: 'ckb_1', date: fmtOff(0), type: 'up', itemId: 'ck_bonus', name: '当日全部完成', category: '打卡', score: 20 });
  recs.push({ id: 'r_up', date: fmtOff(0), type: 'up', itemId: 'up', name: '手工加分', category: '学习', score: 50 });
  const quizDone = { b1: Array.from({ length: 50 }, (_, i) => i), b2: [1, 2] };
  const focus = Array.from({ length: 10 }, (_, i) => ({ u: 'u' + i, g: 'schulte', v: 20, ts: Date.now() }));
  w.localStorage.setItem('sp_fx__' + PHONE + ':history', JSON.stringify(focus));
  w.ad = mkAd({ records: recs, quizDone });

  const st = w.achStats();
  assert.equal(st.ckTotal, 7, '只统计家长确认的打卡任务流水（不含全勤奖励）');
  assert.equal(st.streak, 7, '连续 7 天（同一天多条不重复计天）');
  assert.equal(st.earned, 7 * 5 + 20 + 50, '累计获得 = 所有正分流水之和');
  assert.equal(st.quizDone, 52, '刷题完成数 = 各题库已完成题数之和');
  assert.equal(st.focusRuns, 10, '专注局数 = 本机专注历史条数');

  const list = w.achList(st);
  assert.equal(list.length, 12, '共 12 枚徽章');
  const on = list.filter((x) => x.on).map((x) => x.id);
  assert.deepEqual(arr(on), ['ck_first', 'ck_streak7', 'focus_10', 'quiz_50', 'pts_100'], '按当前数据点亮对应 5 枚');
  for (const b of list) assert.ok(b.icon && b.name && b.desc, '徽章信息完整：' + b.id);

  /* 无数据时全部未点亮 */
  const empty = await win('kid');
  const st0 = empty.achStats();
  assert.deepEqual([st0.ckTotal, st0.streak, st0.earned, st0.quizDone, st0.focusRuns], [0, 0, 0, 0, 0]);
  assert.equal(empty.achList().filter((x) => x.on).length, 0);
});

test('连续打卡：今天还没打卡时从昨天往前算，中断即清零', async () => {
  const w = await win('parent');
  const daySet = {};
  for (let i = 1; i <= 3; i++) daySet[fmtOff(-i)] = 1; // 今天没有记录，昨天起连续 3 天
  assert.equal(w.achStreakDays(daySet), 3, '今天未打卡不清零，从昨天起算');
  daySet[fmtOff(0)] = 1;
  assert.equal(w.achStreakDays(daySet), 4, '今天也打卡则连续 4 天');
  const gap = {}; gap[fmtOff(0)] = 1; gap[fmtOff(-2)] = 1;
  assert.equal(w.achStreakDays(gap), 1, '中间断一天只算到今天这一段');
  assert.equal(w.achStreakDays({}), 0);
});

test('徽章墙展示：孩子端记录页顶部徽章条，家长端报告页完整徽章墙；家长端记录页不显示徽章条', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = (await import('fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const pRec = html.slice(html.indexOf('id="p-records"'), html.indexOf('id="p-shop"'));
  const pRep = html.slice(html.indexOf('id="p-report"'), html.indexOf('id="p-checkin"'));
  assert.ok(pRec.includes('id="achRec"'), '孩子端记录页顶部有徽章条容器');
  assert.ok(pRep.includes('id="achReport"'), '报告页有徽章墙容器');
  assert.ok(html.includes('ach.js?v='), '引入 ach.js');
  assert.ok(css.includes('.ach-strip{') && css.includes('.ach-grid{') && css.includes('.ach-mi.on{') && css.includes('.ach-i.on{'), '徽章条/徽章墙样式已定义');
  assert.ok(css.includes('.ach-mi.off{opacity:.5;filter:grayscale(1)') && css.includes('.ach-i.off{opacity:.5;filter:grayscale(1)'), '未点亮徽章灰显');

  const recs = [];
  for (let i = 0; i < 7; i++) recs.push({ id: 'ck_' + fmtOff(-i) + '_t', date: fmtOff(-i), type: 'up', itemId: 'ck_reward', name: '打卡', score: 5 });
  recs.push({ id: 'manual', date: fmtOff(0), type: 'up', itemId: 'up', name: '加分', score: 100 });
  const w = await win('parent', { records: recs });
  w.achRefresh();
  const achRec = w.document.getElementById('achRec');
  const achReport = w.document.getElementById('achReport');
  assert.equal(achRec.style.display, 'none', '家长端记录页隐藏徽章条');
  assert.equal(achRec.innerHTML, '', '家长端记录页不渲染徽章条');
  assert.equal(achReport.querySelectorAll('.ach-i').length, 12, '报告页展示 12 枚徽章');
  assert.equal(achReport.querySelectorAll('.ach-i.on').length, 3, '点亮启程/坚持一周/积分小富翁 3 枚');
  assert.ok(achReport.textContent.includes('成就徽章') && achReport.textContent.includes('已点亮 3 / 12'));
  assert.ok(achReport.textContent.includes('启程之星') && achReport.textContent.includes('完成第一次打卡'));
  assert.ok(achReport.textContent.includes('坚持一周') && achReport.textContent.includes('连续打卡 7 天'));
  assert.ok(achReport.textContent.includes('打卡达人') && achReport.textContent.includes('累计完成 100 次打卡'));

  w.sessionRole = 'kid';
  w.achRefresh();
  assert.equal(achRec.style.display, '', '孩子端记录页显示徽章条');
  assert.equal(achRec.querySelectorAll('.ach-mi').length, 12, '徽章条展示全部 12 枚');
  assert.equal(achRec.querySelectorAll('.ach-mi.on').length, 3, '已点亮 3 枚高亮');
  assert.ok(achRec.textContent.includes('我的徽章') && achRec.textContent.includes('已点亮 3 / 12'));
  assert.ok(achRec.querySelector('.ach-mi.on').getAttribute('aria-label').includes('已点亮'), '已点亮徽章有无障碍说明');
  assert.ok(achRec.textContent.includes('继续加油'), '未集齐时给出鼓励提示');
  assert.ok(achReport.querySelectorAll('.ach-i').length === 12, '孩子端报告页也可见完整徽章墙');

  /* 刷新入口已挂到整页渲染与报告渲染 */
  const core = (await import('fs')).readFileSync(new URL('../core.js', import.meta.url), 'utf8');
  const ledger = (await import('fs')).readFileSync(new URL('../ledger.js', import.meta.url), 'utf8');
  assert.ok(core.includes('achRefresh') && ledger.includes('achRefresh'), 'render()/renderReport() 会刷新徽章');
});
