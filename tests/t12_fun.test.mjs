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

test('娱乐页签入口：仅家长端有；孩子端无入口且切换被拦截', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="tabFun"') && html.includes('data-tab="fun"'), '家长端有娱乐页签');
  assert.ok(!html.includes('id="kt-fun"'), '孩子端不再有娱乐页签入口');
  const kidTb = html.slice(html.indexOf('id="kidTb"'), html.indexOf('<!-- 记录分数弹窗 -->'));
  assert.ok(!kidTb.includes("st('fun')") && kidTb.includes('id="kt-report"'), '孩子端导航只到报告为止');
  assert.ok(html.includes('id="p-fun"'), '有娱乐页面容器');
  assert.ok(html.includes('id="fwTitle"') && html.includes('>明天早饭吃什么</div>'), '标题为「明天早饭吃什么」');
  assert.ok(!html.includes('今天早餐吃什么'), '不再出现旧标题');

  const w = await parent();
  w.st('fun');
  assert.ok(w.document.getElementById('p-fun').classList.contains('on'), '娱乐页显示');
  assert.ok(w.document.querySelector('#tbMain .ti[data-tab="fun"]').classList.contains('on'), '家长端娱乐页签高亮');
  assert.ok(w.document.querySelectorAll('#tbMain .ti.on').length === 1, '只高亮当前页签');

  /* 孩子端：函数层双保险拦截，即使代码里调用 st('fun') 也进不去；默认落在打卡页（记录页已移除） */
  const k = await kid();
  k.showKidHomeView();
  k.st('fun');
  assert.ok(!k.document.getElementById('p-fun').classList.contains('on'), '孩子端不能进入娱乐页');
  assert.equal(k.document.getElementById('p-records'), null, '记录页已移除');
  assert.ok(k.document.getElementById('p-checkin').classList.contains('on'), '孩子端默认停在打卡页');
  assert.equal(k.curTab, 'checkin', '当前页签不被改成 fun');
  assert.ok(k.document.getElementById('kt-checkin').classList.contains('on'), '孩子端导航高亮打卡');
  assert.ok(!html.includes('data-tab="records"') && !html.includes('id="kt-records"'), '双端导航均无记录页签');
  const js = (await import('fs')).readFileSync(new URL('../core.js', import.meta.url), 'utf8');
  assert.ok(js.includes("if(tab==='quiz'||tab==='fun'||tab==='settings')return;"), '孩子端页签切换拦截 fun');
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
  assert.ok(w.document.getElementById('fwOpts').innerHTML.includes('还没有选项'));
  assert.ok(w.document.getElementById('fwWheel').innerHTML.includes('去设置页添加选项'));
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
    assert.ok(w.document.getElementById('fwRes').textContent.includes('明天就吃'));
    assert.ok(w.document.getElementById('fwRes').textContent.includes(w.funLast));
    /* 落定后放大展示（本测试开启了减动效：整句静态显示、不拆字弹跳） */
    const zoom = w.document.getElementById('fwZoom');
    assert.ok(zoom.classList.contains('on'), '落定后在下方显示放大结果');
    assert.ok(zoom.previousElementSibling === w.document.getElementById('fwRes'), '放大结果紧跟在结果区下方（转盘之下）');
    assert.ok(!zoom.closest('.fw-stage'), '放大结果不再覆盖在转盘内');
    assert.equal(zoom.querySelectorAll('.fw-zoom-ch').length, 0, '减动效时不逐字弹跳');
    assert.ok(zoom.textContent.includes('明天就吃') && zoom.textContent.includes(w.funLast));
    assert.ok(w.document.getElementById('fwRes').classList.contains('ghost'), '小结果卡暂时隐藏避免重复');
    /* 扇区 k 的中心经旋转后应落在正上方（-90°/270°）且不偏出扇区 */
    const r = ((w.funRot % 360) + 360) % 360;
    const norm = ((-90 + (k + 0.5) * seg + r) % 360 + 360) % 360;
    const diff = Math.abs(((norm - 270 + 540) % 360) - 180);
    assert.ok(diff < seg / 2, `指针应落在扇区 ${k} 内（偏差 ${diff.toFixed(1)}° < ${seg / 2}°）`);
  }
});

test('落定放大展示：正常动效下逐字弹跳（70ms 间隔），点结果 / Esc 收起恢复小结果卡，再转自动清理', async () => {
  const w = await parent({ funPool: ['煎饼果子', '包子', '油条 + 豆浆'] });
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); // 正常动效
  w.funSpinDur = () => 20;
  w.funSpin();
  await new Promise((r) => setTimeout(r, 500));
  const z = w.document.getElementById('fwZoom');
  const res = w.document.getElementById('fwRes');
  assert.ok(z.classList.contains('on'), '放大结果已打开');
  assert.ok(!z.closest('.fw-stage'), '放大结果显示在转盘下方');
  const name = w.funLast;
  const chars = Array.from(z.querySelectorAll('.fw-zoom-ch'));
  assert.equal(chars.length, Array.from(name).length, '结果每个字符（含空格/加号）各一个弹跳元素');
  assert.equal(chars.map((c) => c.textContent.replace(/\u00a0/g, ' ')).join(''), name, '逐字拼回原结果');
  const delays = chars.map((c) => parseInt(c.style.animationDelay, 10));
  assert.equal(delays[0], 120, '首字延迟 120ms');
  for (let i = 1; i < delays.length; i++) assert.equal(delays[i] - delays[i - 1], 70, '相邻两字间隔 70ms');
  assert.ok(z.textContent.includes('明天就吃'));
  const visLen = Array.from(name).filter((c) => c !== ' ').length;
  const expBucket = visLen <= 4 ? 's4' : visLen === 5 ? 's5' : visLen === 6 ? 's6' : visLen === 7 ? 's7' : 's8';
  assert.ok(z.querySelector('.fw-zoom-v').classList.contains(expBucket), '按结果字数选用对应字号档 ' + expBucket);
  assert.ok(res.classList.contains('ghost'), '下方小结果卡隐藏');

  const css = (await import('fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(!css.includes('.fw-stage.zoom-on') && !css.includes('fwVeilIn'), '不再压暗/遮挡转盘');
  assert.ok(css.includes('.fw-zoom{display:none;margin:14px auto 0') && css.includes('.fw-zoom.on{display:block'), '放大结果在转盘下方按文档流展示');
  assert.ok(css.includes('@keyframes fwChPop') && css.includes('.fw-zoom-ch{'), '逐字弹跳关键帧已定义');
  assert.ok(css.includes('.fw-zoom-v{') && css.includes('color:var(--primary-deep)'), '放大结果沿用主色深字');
  const cardCss = css.match(/\.fw-zoom-card\{[^}]*\}/);
  assert.ok(cardCss && cardCss[0].includes('background:var(--primary-mid)') && !cardCss[0].includes('background:var(--card)'), '放大框为浅蓝底而不是白底');
  assert.ok(cardCss[0].includes('width:100%') && !cardCss[0].includes('height:'), '放大框在下方通栏展示，不再受转盘内切尺寸约束');
  assert.ok(!css.includes('.fw-zoom-ch.sp{width:.22em;font-size:16px'), '空格/加号字号随结果字号缩放');
  assert.ok(css.includes('clamp(23px,7.5vw,30px)'), '长结果字号随屏宽自适应');
  assert.ok(css.includes('.fw-zoom-v.s4{font-size:clamp(30px,9.5vw,40px)}'), '短结果（≤4字）字号放大到 40px');
  assert.ok(css.includes('.fw-zoom-v.s6{font-size:clamp(26px,8.2vw,34px)}'), '6 字结果字号 34px');

  w.funCloseZoom();
  assert.equal(z.className, 'fw-zoom', '点击后收起放大层');
  assert.ok(!z.parentNode.classList.contains('zoom-on'), '转盘恢复');
  assert.ok(!res.classList.contains('ghost') && res.classList.contains('show'), '恢复显示小结果卡');
  assert.ok(!z.innerHTML, '放大层内容清空');

  w.funSpin();
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(z.classList.contains('on'), '再次转动后重新弹出');
  w.funZoomKey({ key: 'Escape', preventDefault() {} });
  assert.equal(z.className, 'fw-zoom', 'Esc 键也能收起');

  w.funRender();
  assert.equal(z.className, 'fw-zoom', '重新渲染时自动清理放大层');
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
  assert.equal(w.document.getElementById('fwOptSec').style.display, 'none', '孩子端整块早餐选项区不展示');
  assert.equal(w.document.getElementById('fwKidTip'), null, '孩子端不再有重复的家长设置说明');
  assert.equal(w.document.getElementById('fwAddRow').style.display, 'none', '孩子端隐藏添加行');
  assert.equal(w.document.getElementById('fwResetBtn').style.display, 'none', '孩子端隐藏恢复默认');
  assert.equal(w.document.getElementById('fwSpin').disabled, false, '孩子端可以转');
  /* 家长端仍展示选项管理区 */
  const p = await parent({ funPool: ['包子', '油条', '小米粥'] });
  assert.equal(p.document.getElementById('fwOptSec').style.display, '', '家长端展示早餐选项区');
  const css = (await import('fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('body.kid-mode #fwOptSec{display:none}'), '孩子端模式样式兜底隐藏选项区');

  /* 孩子端没有选项 / 仅 1 项时给出找家长的引导，而不是「在下方添加」 */
  const k0 = await kid({ funPool: [] });
  assert.ok(k0.document.getElementById('fwWheel').innerHTML.includes('等待家长添加早餐'), '空转盘引导找家长');
  assert.ok(k0.document.getElementById('fwRes').textContent.includes('请家长先添加'), '结果区引导找家长');
  k0.funSpin();
  assert.ok(toastText(k0).includes('请家长'), '仅 0 项时提示找家长设置');
  const k1 = await kid({ funPool: ['包子'] });
  assert.ok(k1.document.getElementById('fwRes').textContent.includes('等家长再添加 1 个'), '仅 1 项时提示等家长补充');
  assert.ok(!k0.document.getElementById('fwRes').textContent.includes('下方'), '孩子端文案不再出现「下方添加」');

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

test('家长端批量添加：逗号（中英文）/顿号/分号分隔一次拆成多个选项，自动去重截断并遵守上限', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('多个用逗号隔开'), '输入框提示可用逗号一次输入多个');
  assert.ok(/id="fwInput"[^>]*maxlength="120"/.test(html), '输入框长度放宽，允许一次输入多个选项');

  const w = await parent({ funPool: ['包子'] });
  const inp = w.document.getElementById('fwInput');
  /* 中英文逗号、顿号、分号、首尾空格混合输入；重复项与已有项跳过 */
  inp.value = ' 豆浆，油条, 小笼包、煎饼果子;包子;豆浆 ';
  w.funAddOption();
  assert.deepEqual(arr(w.ad.funPool), ['包子', '豆浆', '油条', '小笼包', '煎饼果子'], '按分隔符拆成多个选项并去重去空格');
  assert.equal(inp.value, '', '提交后清空输入框');
  assert.ok(w.document.getElementById('fwWheel').innerHTML.includes('小笼包'), '新选项立即上转盘');
  assert.ok(w.document.getElementById('fwSub').textContent.includes('5 个选项'), '副标题选项数同步');
  assert.ok(JSON.parse(w.localStorage.getItem(w.userKey(PHONE))).funPool.includes('煎饼果子'), '批量结果已落盘同步');

  /* 回车键同样触发批量添加（输入法组合中不触发） */
  inp.value = '馄饨,肉包';
  w.funInputKey({ key: 'Enter', isComposing: true, keyCode: 229 });
  assert.equal(w.ad.funPool.length, 5, '输入法组合中的回车不提交');
  w.funInputKey({ key: 'Enter', preventDefault() {} });
  assert.deepEqual(arr(w.ad.funPool).slice(-2), ['馄饨', '肉包'], '回车触发批量添加');

  /* 单个选项仍截断为 8 个字 */
  inp.value = '超长早餐选项名称八个字,烧麦';
  w.funAddOption();
  assert.ok(w.ad.funPool.includes('超长早餐选项名称') && w.ad.funPool.includes('烧麦'), '批量中每项各自截断 8 字');

  /* 仅分隔符 / 空白：不添加并提示 */
  inp.value = ' , ，、; ';
  w.funAddOption();
  assert.equal(w.ad.funPool.length, 9, '全是分隔符时不添加');
  assert.ok(toastText(w).includes('请输入选项'));

  /* 超出上限：能加的加满，其余忽略并提示已添加数量 */
  const many = Array.from({ length: 11 }, (_, i) => '食物' + i);
  const w2 = await parent({ funPool: many });
  w2.document.getElementById('fwInput').value = '甲,乙,丙';
  w2.funAddOption();
  assert.equal(w2.ad.funPool.length, 12, '批量添加不超过 12 个上限');
  assert.ok(w2.ad.funPool.includes('甲') && !w2.ad.funPool.includes('乙'), '只加满剩余名额');
  assert.ok(toastText(w2).includes('已添加 1 个') && toastText(w2).includes('最多 12 个'), '超上限时提示已添加数量');

  /* 孩子端仍被拦截 */
  const k = await kid({ funPool: ['包子'] });
  k.document.getElementById('fwInput').value = '油条,豆浆';
  k.funAddOption();
  assert.deepEqual(arr(k.ad.funPool), ['包子'], '孩子端批量添加同样被拦截');
});

test('转盘记录：每次落定记录角色/时间/结果，下方列表最新在前，超过 5 条可展开全部', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="fwHisSec"') && html.includes('id="fwHis"'), '娱乐页有转盘记录区');
  const css = (await import('fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.fw-his-i{') && css.includes('.fw-his-n{') && css.includes('.fw-his-t{'), '记录行与结果/时间样式已定义');
  assert.ok(!css.includes('.fw-role'), '不再有家长端/孩子端角色徽章样式');

  const w = await parent({ funPool: ['包子', '油条', '小米粥'] });
  assert.ok(w.document.getElementById('fwHis').textContent.includes('还没有转盘记录'), '初始为空态');
  assert.equal(w.document.getElementById('fwHisMore').style.display, 'none', '空态不显示展开按钮');

  const before = Date.now();
  for (let i = 0; i < 6; i++) {
    w.funSpin();
    await new Promise((r) => setTimeout(r, 700));
  }
  const after = Date.now();
  const logs = arr(w.ad.funLog);
  assert.equal(logs.length, 6, '转 6 次记 6 条');
  for (let i = 0; i < logs.length; i++) {
    const x = logs[i];
    assert.ok(x.id && x.id.startsWith('fw_'), '记录有唯一 id');
    assert.equal(x.r, 'parent', '家长端转的记录角色为 parent');
    assert.ok(x.t >= before && x.t <= after, '记录转盘时间');
    assert.ok(w.funOpts().includes(x.n), '记录结果为当前选项之一：' + x.n);
  }
  const saved = JSON.parse(w.localStorage.getItem(w.userKey(PHONE)));
  assert.equal(saved.funLog.length, 6, '记录随账号桶落盘');

  const htmlHis = w.document.getElementById('fwHis').innerHTML;
  assert.equal((htmlHis.match(/class="fw-his-i"/g) || []).length, 5, '默认只显示最近 5 条');
  assert.ok(!htmlHis.includes('家长端') && !htmlHis.includes('孩子端') && !htmlHis.includes('fw-role'), '不展示家长端/孩子端角色');
  assert.ok(htmlHis.includes(logs[5].n), '展示转盘结果');
  assert.ok(htmlHis.indexOf(logs[5].n) <= htmlHis.indexOf(logs[1].n), '最新记录排在最前');
  const d = new Date(logs[5].t);
  const expectTime = (d.getMonth() + 1) + '月' + d.getDate() + '日';
  assert.ok(htmlHis.includes(expectTime), '显示转盘时间（月日）');

  const more = w.document.getElementById('fwHisMore');
  assert.equal(more.style.display, '', '超过 5 条显示展开按钮');
  assert.ok(more.textContent.includes('6'), '按钮标注总条数');
  w.funHisToggle();
  assert.equal((w.document.getElementById('fwHis').innerHTML.match(/class="fw-his-i"/g) || []).length, 6, '展开后显示全部 6 条');
  assert.ok(w.document.getElementById('fwHisList').classList.contains('all'), '展开列表可滚动');
  assert.equal(more.textContent, '收起');
  w.funHisToggle();
  assert.equal((w.document.getElementById('fwHis').innerHTML.match(/class="fw-his-i"/g) || []).length, 5, '再点收起');
});

test('孩子端转盘记录：角色记为 kid、本机落盘并以 allowKid 通道推送；推送成功清待推，失败保留待补推', async () => {
  const w = await kid({ funPool: ['包子', '油条'] });
  const calls = [];
  let resolveFirst = null;
  w.getSyncToken = () => 'tok_test';
  w.syncPush = (d, allowKid) => {
    calls.push({ allowKid, role: d.funLog && d.funLog[d.funLog.length - 1] && d.funLog[d.funLog.length - 1].r });
    return new Promise((res) => { if (!resolveFirst) resolveFirst = res; });
  };
  w.funSpin();
  await new Promise((r) => setTimeout(r, 700));
  const logs = arr(w.ad.funLog);
  assert.equal(logs.length, 1, '孩子端转动后也记一条');
  assert.equal(logs[0].r, 'kid', '角色为孩子端 kid');
  assert.ok(logs[0].n === '包子' || logs[0].n === '油条', '结果正确');
  const saved = JSON.parse(w.localStorage.getItem(w.userKey(PHONE)));
  assert.equal(saved.funLog[0].r, 'kid', '孩子端记录落本机账号桶');
  assert.equal(calls.length, 1, '触发一次推送');
  assert.equal(calls[0].allowKid, true, '走孩子端允许推送通道');
  assert.equal(calls[0].role, 'kid');
  assert.equal(w.funKidHasPending(), true, '推送未完成前保留待推标记');
  assert.ok(w.document.getElementById('fwHis').innerHTML.includes(logs[0].n), '记录区显示结果');
  assert.ok(!w.document.getElementById('fwHis').innerHTML.includes('孩子端'), '记录区不再显示孩子端角色');
  assert.ok(w.document.getElementById('fwHisSec').style.display !== 'none', '孩子端可见转盘记录区');

  resolveFirst(true);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w.funKidHasPending(), false, '推送成功后清除孩子端待推标记');

  /* 推送失败：标记保留，联网/拉取后自动补推 */
  w.syncPush = () => Promise.resolve(false);
  w.funSpin();
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(arr(w.ad.funLog).length, 2, '失败也先记本机');
  assert.equal(w.funKidHasPending(), true, '失败保留待推标记');
  let retried = 0;
  w.syncPush = (d, allowKid) => { retried++; return Promise.resolve(true); };
  w.retryPendingSync();
  assert.equal(retried, 1, '待推时自动补推孩子端记录');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w.funKidHasPending(), false, '补推成功后清除标记');
});

test('转盘记录双端同步合并：按 id 并集去重、不随配置时间戳覆盖、保留最近 100 条', async () => {
  const w = await parent({ funPool: ['包子'] });
  const local = mkAd({ cfgAt: 1000, funPool: ['包子'], funLog: [{ id: 'a', t: 100, r: 'parent', n: '包子' }, { id: 'b', t: 300, r: 'kid', n: '油条' }] });
  const remote = mkAd({ cfgAt: 9000, funPool: ['面条'], funLog: [{ id: 'b', t: 300, r: 'kid', n: '油条' }, { id: 'c', t: 200, r: 'kid', n: '豆浆' }] });
  const pull = w.mergeAccountData(local, remote, 'pull');
  assert.equal(pull.data.funPool[0], '面条', '配置仍按较新时间戳覆盖');
  assert.deepEqual(arr(pull.data.funLog).map((x) => x.id), ['a', 'c', 'b'], '记录按 id 去重并按时间升序合并（不受 cfgAt 影响）');
  assert.equal(pull.changed, true, '吸收远端记录标记为有变更');

  const push = w.mergeAccountData(remote, local, 'push');
  assert.deepEqual(arr(push.data.funLog).map((x) => x.id), ['a', 'c', 'b'], '推送合并同样保留双端记录');
  assert.equal(push.data.funPool[0], '面条', '推送时本地配置时间戳更新，保留本地配置');

  const same = w.mergeAccountData(local, mkAd({ cfgAt: 1000, funLog: [{ id: 'a', t: 100, r: 'parent', n: '包子' }] }), 'pull');
  assert.deepEqual(arr(same.data.funLog).map((x) => x.id), ['a', 'b'], '相同记录不重复追加');

  const many = [];
  for (let i = 0; i < 120; i++) many.push({ id: 'l' + i, t: i, r: 'parent', n: '包子' });
  const cap = w.mergeAccountData(mkAd({ funLog: many }), mkAd({ funLog: [{ id: 'r1', t: 500, r: 'kid', n: '油条' }] }), 'pull');
  assert.equal(cap.data.funLog.length, 100, '合并后最多保留 100 条');
  assert.equal(cap.data.funLog[99].id, 'r1', '保留时间最新的记录');
  assert.equal(cap.data.funLog[0].id, 'l21', '丢弃最旧的 21 条记录');
});

test('早餐选项管理入口挪到设置页：设置页可折叠管理，娱乐页只保留转盘/结果/记录', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const pFun = html.slice(html.indexOf('id="p-fun"'), html.indexOf('id="p-quiz"'));
  const pSet = html.slice(html.indexOf('id="p-settings"'), html.indexOf('id="tbMain"'));
  assert.ok(!pFun.includes('fwOptSec') && !pFun.includes('fwInput'), '娱乐页不再包含早餐选项管理区');
  assert.ok(pSet.includes('id="fwOptSec"') && pSet.includes('id="fwOpts"') && pSet.includes('id="fwInput"'), '早餐选项管理区在设置页内');
  assert.ok(pSet.includes('转盘管理') && pSet.includes("toggleSection(this,'fun_main')"), '设置页以可折叠分组展示');
  assert.ok(pSet.includes('id="fwWheelTabs"')===false && pSet.includes('id="fwSetTabs"') && pSet.includes('id="fwNameInput"') && pSet.includes('id="fwNewName"'), '设置页含转盘切换/改名/新建控件');

  const w = await parent({ funPool: ['包子', '油条'] });
  assert.ok(w.document.getElementById('p-settings').contains(w.document.getElementById('fwOptSec')), '选项区归属设置页');
  assert.ok(!w.document.getElementById('p-fun').contains(w.document.getElementById('fwOptSec')), '选项区不在娱乐页');
  assert.equal(w.document.getElementById('fwOptSec').style.display, '', '家长端选项区可见');
  assert.equal(w.document.getElementById('fwCnt').textContent, '1 个转盘', '分组标题显示转盘数量');
  const inp = w.document.getElementById('fwInput');
  inp.value = '小米粥,豆浆';
  w.funAddOption();
  assert.equal(w.document.getElementById('fwSub').textContent.includes('4 个选项'), true, '添加后选项数同步');
  assert.ok(w.document.getElementById('fwOpts').innerHTML.includes('小米粥'), '设置页列出新选项');
  assert.ok(w.document.getElementById('fwWheel').innerHTML.includes('小米粥'), '娱乐页转盘同步更新');
  assert.ok(Array.isArray(w.ad.funWheels) && w.ad.funWheels[0].id === 'breakfast', '首次保存把老 funPool 落成默认转盘 funWheels');

  /* 孩子端：无设置页入口，选项区仍隐藏，娱乐页仅剩转盘 + 结果 + 记录 */
  const k = await kid({ funPool: ['包子'] });
  assert.equal(k.document.getElementById('fwOptSec').style.display, 'none', '孩子端选项区隐藏');
  assert.ok(k.document.getElementById('fwHisSec'), '孩子端仍可看转盘记录');
  assert.equal(k.document.getElementById('p-settings').className.includes('on'), false, '孩子端不进入设置页');
});


test('多场景转盘：新建 / 切换 / 改名 / 删除 / 上限，选项独立保存且默认转盘独立镜像旧字段', async () => {
  const html = (await import('fs')).readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="fwWheelTabs"') && html.includes('id="fwSetTabs"') && html.includes('id="fwNameInput"') && html.includes('id="fwNewName"'), '娱乐页/设置页含多转盘控件');
  const css = (await import('fs')).readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.fw-wtab{') && css.includes('.fw-wtab.on{background:var(--primary)') && css.includes('.fw-his-w{'), '多转盘页签与记录场景标签样式已定义');

  const w = await parent({ funPool: ['包子', '油条'] });
  const $ = (id) => w.document.getElementById(id);
  assert.equal($('fwSetTabs').querySelectorAll('.fw-wtab').length, 1, '默认只有早餐转盘');
  assert.equal($('fwWheelTabs').style.display, 'none', '单转盘不显示页签');
  assert.equal($('fwCnt').textContent, '1 个转盘');
  assert.equal($('fwDelWheelBtn').style.display, 'none', '单转盘不能删除');
  assert.equal($('fwResetBtn').style.display, '', '默认转盘可恢复默认');

  /* 新建转盘：空选项、自动选中、页面标题同步 */
  $('fwNewName').value = '周末去哪';
  w.funNewWheel();
  assert.equal(w.ad.funWheels.length, 2, '新建后两个转盘');
  assert.equal(w.ad.funWheels[1].name, '周末去哪');
  assert.deepEqual(arr(w.ad.funWheels[1].pool), [], '新转盘选项为空');
  assert.equal($('fwTitle').textContent, '周末去哪', '标题切到新转盘');
  assert.equal($('fwWheelTabs').style.display, '', '多转盘显示切换页签');
  assert.equal($('fwWheelTabs').querySelectorAll('.fw-wtab').length, 2);
  assert.equal($('fwWheelTabs').querySelectorAll('.fw-wtab.on').length, 1, '只高亮当前转盘');
  assert.equal($('fwDelWheelBtn').style.display, '', '多转盘可删除当前');
  assert.equal($('fwResetBtn').style.display, 'none', '非默认转盘不显示恢复默认');
  assert.ok($('fwWheel').innerHTML.includes('去设置页添加选项'), '空转盘引导去设置页添加');
  assert.ok($('fwRes').textContent.includes('先在设置页添加'), '结果区空态提示去设置页');
  w.funResetPool();
  assert.deepEqual(arr(w.ad.funWheels[1].pool), [], '非默认转盘不能恢复早餐默认');

  /* 在新转盘里批量加选项，不影响默认转盘与 funPool 镜像 */
  $('fwInput').value = '公园,动物园,科技馆';
  w.funAddOption();
  assert.deepEqual(arr(w.ad.funWheels[1].pool), ['公园', '动物园', '科技馆'], '选项写入当前转盘');
  assert.deepEqual(arr(w.ad.funPool), ['包子', '油条'], '旧字段 funPool 仍镜像默认转盘');
  assert.ok($('fwWheel').innerHTML.includes('动物园'), '转盘扇区提示新选项');
  const saved1 = JSON.parse(w.localStorage.getItem(w.userKey(PHONE)));
  assert.equal(saved1.funWheels.length, 2, '多转盘配置随账号桶落盘');

  /* 重名新建被拦截 */
  $('fwNewName').value = '周末去哪';
  w.funNewWheel();
  assert.equal(w.ad.funWheels.length, 2, '重名不新建');
  assert.ok(toastText(w).includes('同名'));

  /* 改名 */
  $('fwNameInput').value = ' 周末去哪儿 ';
  w.funRenameWheel();
  assert.equal(w.funCur().name, '周末去哪儿', '当前转盘改名成功并截掉首尾空格');
  assert.equal($('fwTitle').textContent, '周末去哪儿');
  assert.equal(w.ad.funWheels[0].name, '明天早饭吃什么', '其它转盘名不受影响');

  /* 切换回默认转盘：选项、标题、恢复默认按钮都回来 */
  w.funPickWheel(0);
  assert.equal($('fwTitle').textContent, '明天早饭吃什么');
  assert.deepEqual(arr(w.funOpts()), ['包子', '油条'], '默认转盘选项独立');
  assert.equal($('fwResetBtn').style.display, '');
  w.funPickWheel(0);

  /* 切到新转盘转一次：结果的标签、记录场景字段与列表场景标签 */
  w.funPickWheel(1);
  w.funSpinDur = () => 20;
  w.funSpin();
  await new Promise((r) => setTimeout(r, 350));
  const logs = arr(w.ad.funLog);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].w, w.funCur().id, '记录携带转盘 id');
  assert.equal(logs[0].wn, '周末去哪儿', '记录携带转盘名快照');
  assert.ok(['公园', '动物园', '科技馆'].includes(logs[0].n));
  assert.ok($('fwZoom').textContent.includes('这次抽到'), '非默认转盘结果标签为「这次抽到」');
  assert.ok($('fwZoom').textContent.includes(logs[0].n));
  assert.ok($('fwHis').innerHTML.includes('周末去哪儿'), '记录列表带场景标签');
  assert.ok($('fwHis').innerHTML.includes(logs[0].n));

  /* 转盘数量上限 6 */
  for (let i = 0; i < 4; i++) { $('fwNewName').value = '场景' + i; w.funNewWheel(); }
  assert.equal(w.ad.funWheels.length, 6, '可以建满 6 个');
  $('fwNewName').value = '第七个';
  w.funNewWheel();
  assert.equal(w.ad.funWheels.length, 6, '超过 6 个不再新建');
  assert.ok(toastText(w).includes('最多 6 个转盘'));

  /* 删除当前转盘：走确认弹窗，确认后回到第一个转盘 */
  w.funDeleteWheel();
  assert.ok($('cd2').classList.contains('show'), '弹出删除确认');
  w.ec();
  assert.equal(w.ad.funWheels.length, 5, '确认后删除成功');
  assert.equal(w.funCur().id, 'breakfast', '删除当前后自动回到第一个转盘');
  assert.equal($('fwTitle').textContent, '明天早饭吃什么');
  const saved2 = JSON.parse(w.localStorage.getItem(w.userKey(PHONE)));
  assert.equal(saved2.funWheels.length, 5);
});

test('转盘配置同步：funWheels 随 cfgAt 整块取较新一侧，缺失时补采云端', async () => {
  const w = await parent();
  const mk = (o) => Object.assign({ records: [], exchanges: [], totalPoints: 0 }, o);
  const wA = [{ id: 'breakfast', name: '明天早饭吃什么', pool: ['包子', '油条'] }];
  const wB = [{ id: 'breakfast', name: '早饭', pool: ['面包'] }, { id: 'w1', name: '周末去哪', pool: ['公园', '动物园'] }];
  const remoteNew = w.mergeAccountData(mk({ cfgAt: 1000, funWheels: wA }), mk({ cfgAt: 2000, funWheels: wB }), 'push');
  assert.equal(remoteNew.data.funWheels.length, 2, '云端配置更新时取云端全部转盘');
  assert.equal(remoteNew.data.funWheels[1].name, '周末去哪');
  assert.equal(remoteNew.changed, true);

  const localNew = w.mergeAccountData(mk({ cfgAt: 3000, funWheels: wB }), mk({ cfgAt: 2000, funWheels: wA }), 'pull');
  assert.equal(localNew.data.funWheels.length, 2, '本地配置更新时保留本地');

  const fill = w.mergeAccountData(mk({}), mk({ funWheels: wB }), 'pull');
  assert.equal(fill.data.funWheels.length, 2, '本机从未配置时补采云端转盘');
  assert.equal(fill.changed, true);

  /* 老数据只有 funPool → 仍可作为默认转盘读取 */
  const legacy = await parent({ funPool: ['煎饼', '豆浆'] });
  assert.deepEqual(arr(legacy.funOpts()), ['煎饼', '豆浆'], '老 funPool 迁移为默认转盘选项');
  assert.equal(legacy.funCur().name, '明天早饭吃什么');
});
