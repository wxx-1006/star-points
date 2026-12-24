/* 打卡鼓励短句：孩子端「我已完成」后按任务与真实打卡数据随机弹出（39 句定稿） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { loadIndex, mkAd, seedCkTasks, sleep } from './lib.mjs';

const PHONE = '13800000000';
const TASKS = [
  { id: 'a', name: '每日朗读', subj: 'chinese', min: 15, pt: 5, recur: { type: 'daily' } },
  { id: 'b', name: '口算练习', subj: 'math', min: 10, pt: 5, recur: { type: 'daily' } }
];

async function setup(role, tasks) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  w.localStorage.setItem('sp_gh_token', 'tok');
  seedCkTasks(w, PHONE, tasks || TASKS);
  w.ad = mkAd();
  w.ckDate = w.today();
  return w;
}

function putDays(w, days) {
  const key = 'sp_ck__' + PHONE;
  const b = JSON.parse(w.localStorage.getItem(key) || '{}');
  for (const [ds, id, st] of days) {
    b[ds] = b[ds] || {};
    b[ds][id] = st;
  }
  w.localStorage.setItem(key, JSON.stringify(b));
}

test('鼓励短句数据：39 句齐全、都带任务名，本周次数 / 连续天数 / 累计 / 今日进度统计正确', async () => {
  const w = await setup('kid');
  const days = [];
  for (let i = 0; i < 5; i++) days.push([w.ckAddDays(w.today(), -i), 'a', { c: 1, d: 1, r: 1 }]);
  putDays(w, days);

  const st = w.ckCheerStats(w.today(), 'a');
  assert.equal(st.task, '每日朗读');
  assert.equal(st.K, 5, '连续完成 5 天（含今天）');
  assert.equal(st.total, 5, '累计完成 5 次');
  const wk = w.ckCheerWeek(w.today());
  let expN = 0;
  for (let i = 0; i < 5; i++) {
    const d = w.ckAddDays(w.today(), -i);
    if (d >= wk.s && d <= wk.e) expN++;
  }
  assert.equal(st.N, expN, '本周次数 = 落在本自然周内的完成次数（含本次）');
  assert.equal(st.totalT, 2, '今日共 2 项任务');
  assert.equal(st.done, 1, '今日已完成 1 项');
  assert.equal(st.left, 1, '今日还剩 1 项');
  assert.equal(st.subj, '语文', '学科名用于专属感句式');
  assert.equal(st.min, 15, '任务时长用于专属感句式');
  assert.equal(st.today, true);

  /* 39 句模板：id 唯一，替换后都带当前任务名且无残留占位符 */
  const tpls = Array.from(w.CK_CHEER_TPL);
  assert.equal(tpls.length, 39, '定稿共 39 句');
  assert.equal(new Set(tpls.map((t) => t.id)).size, 39, '模板 id 不重复');
  const rich = {
    task: '每日朗读', subj: '语文', subjKey: 'chinese', min: 15,
    N: 5, K: 5, total: 7, done: 3, totalT: 5, left: 2,
    today: true, hour: 8, weekend: true
  };
  for (const t of tpls) {
    const s = t.f(rich);
    assert.ok(s.includes('每日朗读') || /\d/.test(s), t.id + ' 应包含任务名或真实数字');
    assert.ok(!/[{}]/.test(s), t.id + ' 不应残留占位符');
  }
  assert.ok(tpls.some((t) => t.f(rich).includes('也太厉害了吧')), '包含用户点名的那句');

  /* 随机挑选：每次都带任务名或真实数字、有变化、且只选数据满足条件的句子 */
  const seen = new Set();
  for (let i = 0; i < 120; i++) {
    const s = w.ckCheerPick(st);
    assert.ok(s.includes('每日朗读') || /\d/.test(s), '每句都要具体到任务或数据：' + s);
    assert.ok(!/[{}]/.test(s));
    seen.add(s);
  }
  assert.ok(seen.size >= 3, '多次点击不会永远是同一句（实际出现过 ' + seen.size + ' 句）');

  /* 数据不足时只用始终可用的通用句，不会选到需要数字/当天进度的句子 */
  const sparse = {
    task: '口算练习', subj: '数学', subjKey: 'math', min: 0,
    N: 0, K: 0, total: 0, done: 0, totalT: 0, left: 0,
    today: false, hour: 12, weekend: false
  };
  const allowed = new Set(tpls.filter((t) => t.ok(sparse)).map((t) => t.f(sparse)));
  assert.ok(allowed.size >= 10, '通用兜底句至少 10 句（实际 ' + allowed.size + '）');
  const w2 = await setup('kid');
  for (let i = 0; i < 120; i++) {
    const s = w2.ckCheerPick(sparse);
    assert.ok(allowed.has(s), '数据不足时不应选到条件不满足的句子：' + s);
  }
});

test('连续天数：昨天起算不要求今天已打，周末任务两天共用状态键只计一天', async () => {
  const w = await setup('kid');
  putDays(w, [
    [w.ckAddDays(w.today(), -1), 'a', { c: 1, d: 1 }],
    [w.ckAddDays(w.today(), -2), 'a', { c: 1, d: 1 }],
    [w.ckAddDays(w.today(), -3), 'a', { c: 1, d: 1 }]
  ]);
  const st = w.ckCheerStats(w.ckAddDays(w.today(), -1), 'a');
  assert.equal(st.K, 3, '从查看日期（昨天）往前连续 3 天');

  const w2 = await setup('kid', [{ id: 'w', name: '周末任务', subj: 'other', pt: 5, recur: { type: 'weekend' } }]);
  let sat = w2.today();
  for (let i = 0; i < 7; i++) {
    sat = w2.ckAddDays(w2.today(), -i);
    if (new Date(sat + 'T00:00:00').getDay() === 6) break;
  }
  const sun = w2.ckAddDays(sat, 1);
  putDays(w2, [[sat, 'w', { c: 1, d: 0 }]]);
  const sw = w2.ckCheerStats(sun, 'w');
  assert.equal(sw.K, 1, '周六周日共用一个状态键，连续天数不能重复算成 2');
  assert.equal(sw.total, 1, '同一次周末任务累计只算 1 次');
});

test('孩子端点击我已完成：弹出鼓励卡（带任务名）并在 2.5 秒后自动收起，不再用旧 toast', async () => {
  const w = await setup('kid');
  w.CK_CHEER_MS = 60; // 缩短自动收起时间便于测试
  const el = w.document.getElementById('ckCheer');
  const tx = w.document.getElementById('ckCheerTx');
  assert.ok(el && tx, '页面存在鼓励卡容器');
  assert.equal(el.classList.contains('show'), false, '初始不显示');

  w.ckClaim(w.today(), 'a');
  assert.equal(el.classList.contains('show'), true, '点击我已完成弹出鼓励卡');
  assert.ok(tx.textContent.includes('每日朗读') || /\d/.test(tx.textContent), '鼓励语具体到任务名或真实数据：' + tx.textContent);
  assert.ok(!/[{}]/.test(tx.textContent), '没有残留占位符');
  assert.ok(el.textContent.includes('已申请完成，等家长确认哦~'), '下方保留待家长确认提示');
  assert.equal(w.document.getElementById('toast').classList.contains('show'), false, '不再弹旧 toast');

  await sleep(180);
  assert.equal(el.classList.contains('show'), false, '到时自动收起');
});

test('鼓励卡样式与无障碍：status/live 区域、浅蓝主色卡片、减动效兼容', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(/id="ckCheer"[^>]*role="status"[^>]*aria-live="polite"/.test(html), '鼓励卡为 aria-live 状态区域');
  assert.ok(html.includes('id="ckCheerTx"') && html.includes('已申请完成，等家长确认哦~'));
  assert.ok(css.includes('.ck-cheer{') && css.includes('.ck-cheer.show{') && css.includes('@keyframes ckCheerIn'), '卡片与弹出动画样式已定义');
  assert.ok(css.includes('var(--primary-mid)') && css.includes('.ck-cheer-ic{'), '使用主题色 token');
  const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(rm.includes('animation-duration:.001ms!important'), '减动效时动画自动关闭');
});
