/* 记录页移除：双端都不再展示「记录」页签与页面，打卡/首页/报告等其余功能不受影响 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { loadIndex, mkAd, seedCkTasks } from './lib.mjs';

const PHONE = '13800000000';
const TASKS = [{ id: 'a', name: '每日朗读', subj: 'chinese', min: 15, pt: 5, recur: { type: 'daily' } }];

async function setup(role) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  seedCkTasks(w, PHONE, TASKS);
  w.ad = mkAd();
  return w;
}

test('记录页已从页面与导航移除：双端无记录页签、无记录页容器、无日期筛选弹窗', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const core = readFileSync(new URL('../core.js', import.meta.url), 'utf8');
  const ledger = readFileSync(new URL('../ledger.js', import.meta.url), 'utf8');

  assert.ok(!html.includes('id="p-records"'), '记录页容器已删除');
  assert.ok(!html.includes('data-tab="records"'), '家长端导航无记录页签');
  assert.ok(!html.includes('id="kt-records"'), '孩子端导航无记录页签');
  assert.ok(!html.includes('id="datePicker"') && !html.includes('id="typeFilter"') && !html.includes('id="ar"'), '记录页筛选/日期弹窗已删除');
  assert.ok(!css.includes('.dtrig{') && !css.includes('.dp-day{'), '记录页专用样式已清理');

  const tb = html.slice(html.indexOf('id="tbMain"'), html.indexOf('id="kidTb"'));
  const ktb = html.slice(html.indexOf('id="kidTb"'), html.indexOf('<!-- 记录分数弹窗 -->'));
  assert.equal((tb.match(/class="ti[ "]/g) || []).length, 6, '家长端导航剩 6 项（首页/打卡/专注/娱乐/报告/设置）');
  assert.ok(!tb.includes('>记录<'), '家长端无记录入口');
  assert.equal((ktb.match(/class="ti[ "]/g) || []).length, 4, '孩子端导航剩 4 项（商城/打卡/专注/报告）');
  assert.ok(!ktb.includes('>记录<'), '孩子端无记录入口');
  assert.ok(ktb.includes('class="ti on" id="kt-checkin"'), '孩子端默认高亮打卡');

  assert.ok(!core.includes('renderRecords()') && !core.includes('showKidRecordsView'), '渲染/视图不再调用记录页');
  assert.ok(!ledger.includes('function renderRecords') && !ledger.includes('function openDatePicker'), '记录页渲染与日期筛选函数已删除');
  assert.ok(html.includes('id="kidSyncBar"'), '孩子端同步条仍保留');
  const ckPage = html.slice(html.indexOf('id="p-checkin"'), html.indexOf('id="mCkCfg"'));
  assert.ok(ckPage.includes('id="kidSyncBar"'), '同步条位于打卡页顶部');
});

test('移除记录页后：旧入口 st(\'records\') 被忽略，孩子端默认落到打卡页，首页与报告正常渲染', async () => {
  const p = await setup('parent');
  assert.doesNotThrow(() => p.renderAll(p.ad));
  p.st('records');
  assert.equal(p.curTab, 'home', '家长端旧记录入口不切换页面');
  assert.ok(p.document.getElementById('p-home').classList.contains('on'), '家长端仍停在首页');
  assert.ok(p.document.getElementById('tr').innerHTML.includes('今天还没有记录'), '首页「今日记录」区块保留');

  const k = await setup('kid');
  k.showKidHomeView();
  assert.ok(k.document.getElementById('p-checkin').classList.contains('on'), '孩子端默认落在打卡页');
  assert.equal(k.curTab, 'checkin');
  assert.ok(k.document.getElementById('kt-checkin').classList.contains('on'), '孩子端导航高亮打卡');
  k.st('records');
  assert.equal(k.curTab, 'checkin', '孩子端旧记录入口不生效');
  assert.ok(k.document.getElementById('p-checkin').classList.contains('on'), '孩子端仍停在打卡页');
  assert.ok(k.document.getElementById('ckList').innerHTML.includes('每日朗读'), '打卡页正常渲染任务');

  k.st('report');
  assert.ok(k.document.getElementById('p-report').classList.contains('on'), '孩子端报告页仍可进入');
  assert.ok(k.document.getElementById('reportBody').innerHTML.length > 0, '报告内容正常渲染');
  assert.equal(k.document.getElementById('achReport'), null, '报告页成就徽章已移除');
});
