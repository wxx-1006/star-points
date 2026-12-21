/* 新设备登录找回账本 + 专注页四项优化 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, loadFocus, sleep } from './lib.mjs';

const PHONE = '13800000000';

test('登录页：提供「已有账本？配置同步令牌找回」入口', async () => {
  const w = await loadIndex();
  const html = w.document.documentElement.innerHTML;
  assert.ok(html.includes('已有账本？配置同步令牌找回'), '登录页应有令牌找回入口');
  assert.equal(typeof w.ckTokOpen, 'function');
});

test('登录页：无令牌且本机无账本时，提示引导配置令牌（不再说"新用户创建账本"）', async () => {
  const w = await loadIndex();
  w.localStorage.removeItem('sp_gh_token');
  w.document.getElementById('loginPhone').value = PHONE;
  w.checkLoginPhone();
  const hint = w.document.getElementById('loginDetectHint').textContent;
  assert.ok(hint.includes('配置同步令牌'), '提示应引导配置令牌：' + hint);
  assert.ok(!hint.includes('创建账本'), '不应再误导为新用户：' + hint);
});

test('登录页：配好令牌后自动重新查找账本', async () => {
  const w = await loadIndex();
  w.localStorage.removeItem('sp_gh_token');
  w.document.getElementById('loginPhone').value = PHONE;
  w.ckTokOpen();
  assert.ok(w.document.getElementById('mCkTok').classList.contains('show'));
  w.document.getElementById('ckTokInput').value = 'github_pat_test';
  w.ckTokSave();
  assert.equal(w.localStorage.getItem('sp_gh_token'), 'github_pat_test');
  await sleep(300);
  const hint = w.document.getElementById('loginDetectHint').textContent;
  assert.ok(!hint.includes('创建账本'), '配好令牌后不应再提示新用户：' + hint);
});

test('专注页：timingResult 准确优先 + 与最佳对比', async () => {
  const w = await loadFocus();
  const T = w.timingResult;
  assert.equal(T(null, 5000, 0).isNew, true);
  assert.ok(T(null, 5000, 0).cmp.includes('首次'));
  assert.equal(T({ ms: 8000 }, 5000, 1).isNew, true);
  assert.ok(T({ ms: 8000 }, 5000, 1).cmp.includes('快了'));
  assert.equal(T({ ms: 3000 }, 5000, 0).isNew, false);
  assert.ok(T({ ms: 3000 }, 5000, 0).cmp.includes('慢'));
  assert.equal(T({ ms: 8000 }, 5000, 5).isNew, false, '错误过多不计最佳');
  assert.ok(T({ ms: 8000 }, 5000, 5).cmp.includes('过多'));
  assert.equal(T({ ms: 8000 }, 5000, 2).isNew, true, '错误恰好 2 仍有效');
});

test('专注页：今日推荐按三类每日轮换，点击可直达对应游戏', async () => {
  const w = await loadFocus();
  const rec = w.dailyRecList();
  assert.equal(rec.length, 3, '注意力 / 抑制 / 追踪搜索 三类各 1 个');
  assert.ok(['schulte', 'track', 'cancel'].includes(rec[0]));
  assert.ok(['stroop', 'switch'].includes(rec[1]));
  assert.ok(['mot', 'p24'].includes(rec[2]));
  const box = w.document.getElementById('dailyRec');
  assert.equal(box.hidden, false);
  const chip = box.querySelector('.dr-chip');
  chip.click();
  assert.ok(w.document.getElementById('panel-' + chip.dataset.g).classList.contains('on'));
});

test('专注页：成绩分析汇总与趋势曲线', async () => {
  const w = await loadFocus({ url: 'https://star.test/?acct=test&role=parent' });
  const p2 = (n) => (n < 10 ? '0' : '') + n;
  const now = new Date();
  const ds = (off) => { const x = new Date(now.getTime() - off * 86400000); return x.getFullYear() + '-' + p2(x.getMonth() + 1) + '-' + p2(x.getDate()); };
  const hist = [];
  for (let i = 0; i < 12; i++) hist.push({ g: 'schulte', ds: ds(i), tm: '10:00', ts: now.getTime() - i * 100000, v: 8000 + i * 500, sub: '', best: 0, u: 'u' + i });
  for (let i = 0; i < 3; i++) hist.push({ g: 'corsi', ds: ds(i * 4), tm: '09:00', ts: now.getTime() - i * 200000, v: 5 + i, sub: '', best: 0, u: 'c' + i });
  w.localStorage.setItem('sp_fx__test:history', JSON.stringify(hist));
  w.renderHistory();
  const sum = w.summarizeHistory(hist);
  assert.equal(sum.schulte.count, 12);
  assert.equal(sum.schulte.best, 8000, '耗时类最佳取最小');
  assert.equal(sum.corsi.best, 7, '格数类最佳取最大');
  assert.equal(w.document.querySelectorAll('#recSummary .rs-card').length, 2);
  assert.ok(w.document.getElementById('recSummary').textContent.includes('练得最少'), '家长端应显示最弱项提示');
  assert.equal(w.document.getElementById('recTrend'), null, '近十次走势区已移除');
  /* 历史列表整页平铺：不应有内部滚动限高 */
  assert.ok(!w.document.getElementById('histList').style.maxHeight, '列表不应设置内部滚动高度');
});

test('专注页：休息提醒——弹窗期间不重复提醒，点确定后重新计 20 分钟', async () => {
  const w = await loadFocus();
  const T = w.restDue;
  assert.equal(T(1000, 999, false), false);
  assert.equal(T(1000, 1000, false), true);
  assert.equal(T(1000, 5000, true), false, '弹窗开着时不重复提醒');
  let called = 0;
  w.showResult('该休息啦', '测试', false, null, () => { called++; });
  w.document.getElementById('modalOk').click();
  assert.equal(called, 1, '点确定触发重置回调');
});

test('专注页：连续达标成就——3局达标解锁、未达标清零', async () => {
  const w = await loadFocus({ url: 'https://star.test/?acct=ach' });
  w.localStorage.setItem('sp_fx__ach:ach.streak', '0');
  assert.equal(w.maybeAchieve(true), '');   // 第 1 局
  assert.equal(w.maybeAchieve(true), '');   // 第 2 局
  assert.ok(w.maybeAchieve(true).includes('连续 3 局达标'), '第 3 局应解锁成就');
  assert.equal(w.maybeAchieve(false), '', '未达标应清零且无成就');
  assert.equal(w.maybeAchieve(true), '', '清零后重新计数');
});


test('专注页：24点/记忆翻牌/空间方块页签已移除', async () => {
  const w = await loadFocus();
  const tabs = [...w.document.querySelectorAll('#tabs .tab')].map((b) => b.dataset.tab);
  assert.ok(tabs.includes('p24'), '24点已加回');
  assert.ok(!tabs.includes('diff'), '找不同已删除');
  assert.ok(!tabs.includes('memory'), '记忆翻牌不在专注页');
  assert.ok(!tabs.includes('corsi'), '空间方块不在专注页');
  assert.ok(tabs.includes('schulte') && tabs.includes('track') && tabs.includes('cancel') && tabs.includes('stroop') && tabs.includes('switch'));
});

test('多目标追踪：球数与目标数随轮次递增', async () => {
  const w = await loadFocus();
  w.motSt.round = 0;
  w.motNextRound(); /* 第 1 轮：8 球 / 2 目标 */
  assert.equal(w.motSt.balls.length, 8);
  assert.equal(w.motSt.balls.filter((b) => b.isTarget).length, 2);
  w.motSt.phase = 'memo';
  w.motNextRound(); /* 第 2 轮：9 球 / 3 目标 */
  assert.equal(w.motSt.balls.length, 9);
  assert.equal(w.motSt.balls.filter((b) => b.isTarget).length, 3);
});

test('多目标追踪：选错结束本局并记录轮数', async () => {
  const w = await loadFocus();
  w.motSt.round = 0;
  w.motNextRound();
  w.motSt.phase = 'select';
  w.motSt.balls.forEach((b) => { b.picked = !b.isTarget; }); /* 全选错 */
  w.motSubmit();
  await new Promise((r) => setTimeout(r, 1100)); /* 失败会先展示对错约 0.9s 再结算 */
  assert.equal(w.motSt.phase, 'idle', '判定失败后结束');
  const hist = JSON.parse(w.localStorage.getItem('sp_fx__local:history') || '[]');
  const rec = hist.find((r) => r.g === 'mot');
  assert.ok(rec, '应写入多目标追踪记录');
  assert.equal(rec.v, 1, '记录通过轮数');
});

test('多目标追踪：过关后能自动进入下一轮并开始运动（阶段正确重置）', async () => {
  const w = await loadFocus();
  w.motSt.round = 0;
  w.motNextRound();
  assert.equal(w.motSt.phase, 'memo', '第 1 轮记忆阶段');
  w.motSt.phase = 'select';
  w.motSt.balls.forEach((b) => { b.picked = b.isTarget; });
  w.motSubmit(); /* 全对 → judge → 0.9s 后进入下一轮 */
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(w.motSt.round, 2, '应进入第 2 轮');
  assert.equal(w.motSt.phase, 'memo', '第 2 轮应为记忆阶段（不能卡在 judge）');
  await new Promise((r) => setTimeout(r, 2700));
  assert.equal(w.motSt.phase, 'move', '记忆结束后应自动开始运动');
});

/* ===== 登录态健壮性（v1.8.0）：不再频繁掉登录 / 不再把老账号当新用户 ===== */
test('自动登录：会话+本地账本存在但用户列表缺失 → 直接进入并自愈用户列表', async () => {
  const w = await loadIndex({ seed(win){
    win.localStorage.setItem('star_current', PHONE);
    win.localStorage.setItem('***_' + PHONE, JSON.stringify({ totalPoints: 8, records: [], exchanges: [], ownerName: '小明' }));
  }});
  assert.equal(w.currentUser, PHONE, '自动进入家长会话');
  assert.equal(w.sessionRole, 'parent');
  assert.ok(!w.document.getElementById('loginPage').classList.contains('show'), '不弹登录页');
  const users = JSON.parse(w.localStorage.getItem('star_users') || '[]');
  assert.ok(users.some((u) => u.phone === PHONE && u.name === '小明'), '用户列表自动补回');
});

test('自动登录：主会话键丢失时用冗余会话备份兜底', async () => {
  const w = await loadIndex({ seed(win){
    win.localStorage.setItem('sp_session', JSON.stringify({ phone: PHONE, at: Date.now() }));
    win.localStorage.setItem('***_' + PHONE, JSON.stringify({ totalPoints: 1, records: [], exchanges: [], ownerName: '小红' }));
  }});
  assert.equal(w.currentUser, PHONE, '备份会话也能自动登录');
  assert.ok(!w.document.getElementById('loginPage').classList.contains('show'));
});

function cloudFetch(account){
  const content = Buffer.from(JSON.stringify({ [PHONE]: account })).toString('base64');
  return () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ content, sha: 's1' }) });
}

test('登录找回：云端已有账本时提示 PIN 登录，绝不弹新用户注册', async () => {
  const w = await loadIndex({ fetch: cloudFetch({ records: [], exchanges: [], totalPoints: 9, ownerName: '小明', pinSalt: 'sa', pinHash: 'ha' }), seed(win){
    win.localStorage.setItem('sp_gh_token', 'tok');
  }});
  w.document.getElementById('loginPhone').value = PHONE;
  w.checkLoginPhone();
  await sleep(300);
  const hint = w.document.getElementById('loginDetectHint').textContent;
  assert.ok(hint.includes('找到账本') && hint.includes('PIN'), '提示输入 PIN：' + hint);
  assert.ok(!w.document.getElementById('mReg').classList.contains('show'), '不弹创建账本');
  assert.ok(w.localStorage.getItem('***_' + PHONE), '云端账本已缓存到本机');
  const users = JSON.parse(w.localStorage.getItem('star_users') || '[]');
  assert.ok(users.some((u) => u.phone === PHONE), '找回后写入快速登录列表');
});

test('登录兜底：云端连接异常时不把老账号当新用户注册', async () => {
  const w = await loadIndex({ fetch: () => Promise.reject(new Error('net down')), seed(win){
    win.localStorage.setItem('sp_gh_token', 'tok');
  }});
  w.document.getElementById('loginPhone').value = PHONE;
  w.doLogin();
  await sleep(300);
  assert.ok(!w.document.getElementById('mReg').classList.contains('show'), '网络异常不能弹新用户注册');
  const hint = w.document.getElementById('loginDetectHint').textContent;
  assert.ok(/异常|重试/.test(hint), '提示稍后重试：' + hint);
});

test('登录兜底：本机有该用户记录但账本缺失且无令牌 → 引导找回，不弹注册', async () => {
  const w = await loadIndex({ seed(win){
    win.localStorage.setItem('star_users', JSON.stringify([{ phone: PHONE, name: '小明' }]));
  }});
  w.document.getElementById('loginPhone').value = PHONE;
  w.doLogin();
  assert.ok(!w.document.getElementById('mReg').classList.contains('show'), '不能弹新用户注册');
  assert.ok(w.document.getElementById('loginDetectHint').textContent.includes('找回'));
});

test('注册保护：云端已有带 PIN 的账本时中止注册，不覆盖云端 PIN', async () => {
  const w = await loadIndex({ fetch: cloudFetch({ records: [], exchanges: [], totalPoints: 9, ownerName: '小明', pinSalt: 'sa', pinHash: 'oldhash' }), seed(win){
    win.localStorage.setItem('sp_gh_token', 'tok');
  }});
  w.openRegister(PHONE);
  w.document.getElementById('regName').value = '小明';
  w.document.getElementById('regPin1').value = '1234';
  w.document.getElementById('regPin2').value = '1234';
  w.confirmRegister();
  await sleep(300);
  assert.ok(!w.document.getElementById('mReg').classList.contains('show'), '注册弹窗关闭');
  const b = JSON.parse(w.localStorage.getItem('***_' + PHONE));
  assert.equal(b.pinHash, 'oldhash', '保留云端原 PIN，不被新注册覆盖');
  assert.ok(w.document.getElementById('loginDetectHint').textContent.includes('找到账本'));
});
