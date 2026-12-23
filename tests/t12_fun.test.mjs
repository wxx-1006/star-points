/* 娱乐页签：早餐转盘（选项编辑 / 转盘落点 / 孩子端只读 / 配置同步） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIndex, mkAd } from './lib.mjs';

const PHONE = '13800000000';

async function parent(extra) {
  const w = await loadIndex({
    seed(win) {
      win.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} }); // 减动效：转盘 500ms 落定，测试不用等 4 秒
    }
  });
  w.currentUser = PHONE;
  w.sessionRole = 'parent';
  w.qzApplyBucketQuiz = () => {}; // jsdom 不加载 quiz.js，切页签后的同步回调里该函数缺省，测试里置空
  w.ad = mkAd(extra || {});
  w.funRender();
  return w;
}
async function kid(extra) {
  const w = await loadIndex({
    seed(win) {
      win.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    }
  });
  w.currentUser = PHONE;
  w.sessionRole = 'kid';
  w.qzApplyBucketQuiz = () => {};
  w.ad = mkAd(extra || {});
  w.funRender();
  return w;
}
const toastText = (w) => w.document.getElementById('toTx').textContent;
const arr = (a) => Array.from(a); // jsdom 跨 realm 数组转成本地数组，便于 deepEqual

test('娱乐页签入口：家长端与孩子端都有，切过去显示早餐转盘页并高亮自身', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="tabFun"') && html.includes('data-tab="fun"'), '家长端有娱乐页签');
  assert.ok(html.includes('id="kt-fun"'), '孩子端有娱乐页签');
  assert.ok(html.includes('id="p-fun"'), '有娱乐页面容器');

  const w = await parent();
  w.st('fun');
  assert.ok(w.document.getElementById('p-fun').classList.contains('on'), '娱乐页显示');
  assert.ok(w.document.querySelector('#tbMain .ti[data-tab="fun"]').classList.contains('on'), '家长端娱乐页签高亮');
  assert.ok(w.document.querySelectorAll('#tbMain .ti.on').length === 1, '只高亮当前页签');

  const k = await kid();
  k.st('fun');
  assert.ok(k.document.getElementById('p-fun').classList.contains('on'), '孩子端可进入娱乐页');
  assert.ok(k.document.getElementById('kt-fun').classList.contains('on'), '孩子端娱乐页签高亮');
});

test('默认转盘：8 个默认早餐选项画成 8 个扇区，标签与列表一致', async () => {
  const w = await parent();
  const wheel = w.document.getElementById('fwWheel').innerHTML;
  assert.equal((wheel.match(/class="fw-seg/g) || []).length, 8, '默认 8 个扇区');
  for (const name of w.FUN_DEFAULT) {
    assert.ok(wheel.includes(name), '转盘上有：' + name);
    assert.ok(w.document.getElementById('fwOpts').innerHTML.includes(name), '选项列表有：' + name);
  }
  assert.ok(w.document.getElementById('fwSub').textContent.includes('8 个选项'));
  assert.ok(w.document.getElementById('fwRes').textContent.includes('点中间'), '初始提示操作');
});

test('家长端编辑选项：添加 / 去重 / 截断 / 上限 / 删除 / 清空 / 恢复默认 都写入账号桶', async () => {
  const w = await parent();
  const inp = w.document.getElementById('fwInput');
  inp.value = ' 小笼包 ';
  w.funAddOption();
  assert.deepEqual(arr(w.ad.funPool), [...w.FUN_DEFAULT, '小笼包'], '新增追加并自动去空格');
  const saved = JSON.parse(w.localStorage.getItem(w.userKey(PHONE)));
  assert.ok(saved.funPool.includes('小笼包'), '已落盘本机桶');
  assert.ok(saved.cfgAt > 0, '写入配置时间戳，便于多端合并');

  inp.value = '小笼包';
  w.funAddOption();
  assert.equal(w.ad.funPool.length, 9, '重复选项不追加');
  assert.ok(toastText(w).includes('已经有这个选项'));

  inp.value = '   ';
  w.funAddOption();
  assert.equal(w.ad.funPool.length, 9, '空输入不追加');

  inp.value = '超长早餐选项名称八个字';
  w.funAddOption();
  assert.ok(w.ad.funPool.includes('超长早餐选项名称'), '最长 8 个字自动截断');

  /* 补到 12 个后拒绝继续添加 */
  for (let i = 0; w.ad.funPool.length < 12; i++) {
    inp.value = '选项' + i;
    w.funAddOption();
  }
  assert.equal(w.ad.funPool.length, 12, '最多 12 个');
  inp.value = '第13个';
  w.funAddOption();
  assert.equal(w.ad.funPool.length, 12, '超过上限不添加');
  assert.ok(toastText(w).includes('最多 12 个'));

  w.funRemoveOption(0);
  assert.equal(w.ad.funPool.length, 11, '可删除任意一项');
  assert.ok(!w.ad.funPool.includes(w.FUN_DEFAULT[0]));
  assert.ok(!w.document.getElementById('fwWheel').innerHTML.includes(w.FUN_DEFAULT[0]), '删掉的选项从转盘消失');

  w.funResetPool();
  assert.deepEqual(arr(w.ad.funPool), arr(w.FUN_DEFAULT), '恢复默认 8 项');

  /* 清空后保留空（不偷偷回退默认），转盘给出空态提示且不能转 */
  while (w.funOpts().length) w.funRemoveOption(0);
  assert.equal(w.ad.funPool.length, 0, '清空写入空数组');
  assert.ok(w.document.getElementById('fwOpts').innerHTML.includes('还没有早餐选项'));
  assert.ok(w.document.getElementById('fwWheel').innerHTML.includes('先在下方添加选项'));
  w.funSpin();
  assert.equal(w.funSpinning, false, '没有选项不能转');
  assert.ok(toastText(w).includes('至少 2 个'));
});

test('转盘落点：指针停在选中扇区范围内，结果区显示抽中的早餐，可连续再转', async () => {
  const w = await parent({ funPool: ['包子', '油条', '小米粥', '三明治', '煎饼果子', '馄饨'] });
  const n = w.funOpts().length;
  const seg = 360 / n;
  for (let round = 0; round < 5; round++) {
    const before = w.funRot;
    w.funSpin();
    assert.ok(w.funRot > before, '每次只向前转，不倒退');
    assert.equal(w.funSpinning, true, '开始转动');
    assert.equal(w.document.getElementById('fwSpin').disabled, true, '转动中按钮禁用');
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(w.funSpinning, false, '转完恢复');
    assert.equal(w.document.getElementById('fwSpin').disabled, false);
    const k = w.funLastIdx;
    assert.ok(k >= 0 && k < n, '抽中有效下标');
    assert.equal(w.funLast, w.funOpts()[k], '结果名与下标一致');
    assert.ok(w.document.getElementById('fwRes').textContent.includes('今天就吃'));
    assert.ok(w.document.getElementById('fwRes').textContent.includes(w.funLast));
    /* 扇区 k 的中心经旋转后应落在正上方（-90°/270°）且不偏出扇区 */
    const r = ((w.funRot % 360) + 360) % 360;
    const norm = ((-90 + (k + 0.5) * seg + r) % 360 + 360) % 360;
    const diff = Math.abs(((norm - 270 + 540) % 360) - 180);
    assert.ok(diff < seg / 2, `指针应落在扇区 ${k} 内（偏差 ${diff.toFixed(1)}° < ${seg / 2}°）`);
  }
});

test('转盘配色：8 色相邻/首尾不同色，白字对比度均 ≥4.5，扇区文字不被转盘重建冲掉', async () => {
  const w = await parent();
  for (let n = 2; n <= 12; n++) {
    const idx = []; for (let i = 0; i < n; i++) idx.push(w.funColorIdx(i, n));
    for (let i = 1; i < n; i++) assert.notEqual(idx[i], idx[i - 1], `n=${n} 第 ${i} 片与上一片不同色`);
    assert.notEqual(idx[n - 1], idx[0], `n=${n} 首尾不同色`);
    assert.ok(idx.every((x) => x >= 0 && x < 8), '色号在 8 色内');
  }
  const css = (await import('fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  for (let i = 0; i < 8; i++) {
    const m = css.match(new RegExp('\\.fw-c' + i + '\\{fill:(#[0-9A-Fa-f]{6})\\}'));
    assert.ok(m, '.fw-c' + i + ' 已定义');
    const cr = 1.05 / (lum(m[1]) + 0.05);
    assert.ok(cr >= 4.5, `.fw-c${i} ${m[1]} 白字对比 ${cr.toFixed(2)} 应 ≥4.5`);
  }
});

test('孩子端：可看选项、可转盘，但不能增删改选项', async () => {
  const w = await kid({ funPool: ['包子', '油条', '小米粥'] });
  assert.ok(w.document.getElementById('fwWheel').innerHTML.includes('包子'), '孩子端能看到家长设的选项');
  assert.ok(!w.document.getElementById('fwOpts').innerHTML.includes('funRemoveOption'), '孩子端没有删除按钮');
  assert.equal(w.document.getElementById('fwAddRow').style.display, 'none', '孩子端隐藏添加行');
  assert.equal(w.document.getElementById('fwResetBtn').style.display, 'none', '孩子端隐藏恢复默认');
  assert.equal(w.document.getElementById('fwKidTip').style.display, '', '给出家长设置的说明');
  assert.equal(w.document.getElementById('fwSpin').disabled, false, '孩子端可以转');

  w.document.getElementById('fwInput').value = '小笼包';
  w.funAddOption();
  assert.deepEqual(arr(w.ad.funPool), ['包子', '油条', '小米粥'], '孩子端添加被拦截');
  w.funRemoveOption(0);
  assert.deepEqual(arr(w.ad.funPool), ['包子', '油条', '小米粥'], '孩子端删除被拦截');
  w.funResetPool();
  assert.deepEqual(arr(w.ad.funPool), ['包子', '油条', '小米粥'], '孩子端恢复默认被拦截');
  assert.equal(w.localStorage.getItem(w.userKey(PHONE)), null, '孩子端不落盘账号桶');
});

test('配置同步：早餐选项随 cfgAt 取较新一侧，本机从未配置时补采云端', async () => {
  const w = await parent();
  const mk = (o) => Object.assign({ records: [], exchanges: [], totalPoints: 0 }, o);
  const localNew = w.mergeAccountData(mk({ cfgAt: 2000, funPool: ['包子', '油条'] }), mk({ cfgAt: 1000, funPool: ['面包', '牛奶'] }), 'push');
  assert.deepEqual(arr(localNew.data.funPool), ['包子', '油条'], '推送时本地更新，保留本地选项');

  const remoteNew = w.mergeAccountData(mk({ cfgAt: 1000, funPool: ['包子', '油条'] }), mk({ cfgAt: 2000, funPool: ['面包', '牛奶'] }), 'push');
  assert.deepEqual(arr(remoteNew.data.funPool), ['面包', '牛奶'], '云端更新则取云端选项');
  assert.equal(remoteNew.changed, true, '标记有变化');

  const pullTie = w.mergeAccountData(mk({ cfgAt: 1000, funPool: ['包子'] }), mk({ cfgAt: 1000, funPool: ['面包'] }), 'pull');
  assert.deepEqual(arr(pullTie.data.funPool), ['面包'], '同时间戳拉取以云端为准');

  const fill = w.mergeAccountData(mk({}), mk({ funPool: ['煎饼', '豆浆'] }), 'pull');
  assert.deepEqual(arr(fill.data.funPool), ['煎饼', '豆浆'], '本机无 funPool 字段时补采云端');
});
