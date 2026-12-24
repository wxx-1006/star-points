/* 成就徽章彻底移除：报告页不再展示徽章墙，相关脚本/样式/测试与刷新钩子全部清理 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'fs';
import { loadIndex, mkAd, seedCkTasks } from './lib.mjs';

const PHONE = '13800000000';
const TASKS = [{ id: 'a', name: '每日朗读', subj: 'chinese', min: 15, pt: 5, recur: { type: 'daily' } }];

async function setup(role) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  w.qzApplyBucketQuiz = () => {}; // jsdom 不加载 quiz.js，协议页签同步回调里该函数缺省
  seedCkTasks(w, PHONE, TASKS);
  w.ad = mkAd({ records: [{ id: 'r1', date: w.today(), timestamp: Date.now(), type: 'up', itemId: 'up', name: '朗读', category: '学习', score: 10 }], totalPoints: 10 });
  return w;
}

test('成就徽章已彻底清理：无报告页容器、无脚本/样式/刷新钩子，ach.js 与旧测试文件已删除', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const core = readFileSync(new URL('../core.js', import.meta.url), 'utf8');
  const ledger = readFileSync(new URL('../ledger.js', import.meta.url), 'utf8');
  const lib = readFileSync(new URL('./lib.mjs', import.meta.url), 'utf8');

  assert.ok(!html.includes('id="achReport"'), '报告页徽章墙容器已删除');
  assert.ok(!html.includes('ach.js'), 'index.html 不再引入 ach.js');
  assert.ok(!html.includes('成就徽章'), '页面不再出现成就徽章文案');
  assert.ok(!css.includes('.ach-'), '徽章样式已全部清理');
  assert.ok(!core.includes('achRefresh') && !ledger.includes('achRefresh'), '刷新钩子已清理');
  assert.ok(!lib.includes("'ach.js'"), '测试内联清单不再包含 ach.js');
  assert.equal(existsSync(new URL('../ach.js', import.meta.url)), false, 'ach.js 已删除');
  assert.equal(existsSync(new URL('./t13_ach.test.mjs', import.meta.url)), false, '旧徽章测试已删除');
});

test('移除徽章后报告页仍正常渲染（家长端 / 孩子端）', async () => {
  const p = await setup('parent');
  assert.doesNotThrow(() => { p.render(); p.renderReport(); });
  p.st('report');
  assert.ok(p.document.getElementById('p-report').classList.contains('on'), '家长端报告页可进入');
  assert.ok(p.document.getElementById('reportBody').innerHTML.length > 0, '报告内容正常渲染');
  assert.equal(p.document.querySelectorAll('.ach-card,.ach-i').length, 0, '页面无徽章元素');

  const k = await setup('kid');
  k.st('report');
  assert.ok(k.document.getElementById('p-report').classList.contains('on'), '孩子端报告页可进入');
  assert.ok(k.document.getElementById('reportBody').innerHTML.length > 0, '孩子端报告内容正常渲染');
  assert.equal(k.document.querySelectorAll('.ach-card,.ach-i').length, 0, '孩子端报告页无徽章元素');
});
