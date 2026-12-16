/* 孩子端：等级称号 + 愿望清单 + 目标进度 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd, rec } from './lib.mjs';

const PHONE = '13800000000';

async function setup(role) {
  const w = await loadIndex();
  w.currentUser = PHONE;
  w.sessionRole = role;
  w.localStorage.setItem('sp_gh_token', 'tok');
  w.ad = mkAd();
  return w;
}

test('等级：累计积分到档位对应称号', async () => {
  const w = await setup('kid');
  assert.equal(w.kidLevel(0).name, '新星');
  assert.equal(w.kidLevel(50).name, '闪耀星');
  assert.equal(w.kidLevel(200).name, '璀璨星');
  assert.equal(w.kidLevel(500).name, '璀璨星', '500+ 也归入璀璨星（已无传奇星档）');
});

test('累计获得：只统计正分流水（等级只升不降）', async () => {
  const w = await setup('kid');
  w.ad.records.push(rec(w, { score: 10 }));
  w.ad.records.push(rec(w, { score: 5 }));
  w.ad.records.push(rec(w, { score: -8 }));
  assert.equal(w.totalEarned(w.ad), 15);
});

test('孩子端：不再显示等级与愿望进度卡片（卡片已按需求移除）', async () => {
  const w = await setup('kid');
  w.ad.records.push(rec(w, { score: 120 }));
  w.ad.totalPoints = 80;
  w.ad.wish = { name: '乐高积木', cost: 100 };
  w.renderKidGoal();
  assert.equal(w.document.getElementById('kidWishRec'), null, '记录页不应再有愿望卡片容器');
  assert.equal(w.document.getElementById('kidWishShop'), null, '商城页不应再有愿望卡片容器');
  assert.equal(w.document.getElementById('kidGoal').innerHTML, '', '#kidGoal 不再写入内容');
});

test('家长端设置页：数据恢复 / 数据体检 / 孩子愿望三个模块已移除', async () => {
  const w = await loadIndex();
  assert.equal(w.document.querySelector('[onclick="ghHistoryScan()"]'), null, '数据恢复按钮已移除');
  assert.equal(w.document.getElementById('ghHistList'), null);
  assert.equal(w.document.querySelector('[onclick="dataAuditRun()"]'), null, '数据体检按钮已移除');
  assert.equal(w.document.getElementById('auditList'), null);
  assert.equal(w.document.getElementById('chanList'), null);
  assert.equal(w.document.getElementById('wishName'), null, '孩子愿望输入框已移除');
  assert.equal(w.document.getElementById('wishCost'), null);
  assert.equal(w.document.querySelector('[onclick="saveWish()"]'), null);
});

test('孩子端：隐藏记录分数/兑换入口', async () => {
  const w = await setup('kid');
  w.renderKidGoal();
  assert.equal(w.document.getElementById('ctaSec').style.display, 'none');
});
