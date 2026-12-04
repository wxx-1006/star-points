import { loadIndex, mkAd, seedCkTasks } from './tests/lib.mjs';
const w = await loadIndex();
w.currentUser = '13800000000'; w.sessionRole = 'parent';
seedCkTasks(w, '13800000000', [{ id: '6', name: '数学口算', subj: 'math', must: 1, pt: 5, recur: { type: 'daily' } }]);
w.ad = mkAd();
const toasts = [];
w.toast = (...a) => toasts.push(a[0]);
try { w.eval('toast=function(){}'); } catch (e) {}
const b = w.ckBucket();
for (let i = 5; i <= 9; i++) {
  const ds = w.ckAddDays(w.today(), -i);
  w.ad.records.push({ id: 'ckm_' + ds + '_6', date: ds, timestamp: new Date(ds + 'T22:00:00').getTime(), type: 'down', itemId: 'ck_must', name: '数学口算（必打卡未完成）', category: '打卡', score: -5 });
  b[ds] = b[ds] || {}; b[ds]['6'] = { c: 0, d: 0, r: 0, m: 1, t: Date.now() };
}
w.ckSaveBucket(b);
w.ad.totalPoints = -25;
w.ckPullAt = Date.now();
for (let k = 0; k < 6; k++) { w.ckShow(); console.log('pass' + k, 'records=', w.ad.records.length, 'total=', w.ad.totalPoints); }
console.log('timestamps=', w.ad.records.map(r => new Date(r.timestamp).toISOString().slice(0, 10)).join(','));
console.log('tip=', w.document.getElementById('ckTip').textContent.trim());
