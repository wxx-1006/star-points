/* 单一统一主题「曜石蓝」：男孩向冷调护眼设计系统（无皮肤切换、无粉嫩配色、按钮状态分色） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadIndex, INDEX_PATH } from './lib.mjs';

const cssOf = () => readFileSync(INDEX_PATH.replace('index.html', 'style.css'), 'utf8');
const htmlOf = () => readFileSync(INDEX_PATH, 'utf8');
const coreOf = () => readFileSync(INDEX_PATH.replace('index.html', 'core.js'), 'utf8');

function lum(hex) {
  const v = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const l1 = lum(a), l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('移除全部旧皮肤：无皮肤按钮/弹窗、无 data-theme、无 localStorage 皮肤偏好', async () => {
  const w = await loadIndex();
  assert.equal(w.document.documentElement.getAttribute('data-theme'), null, '不再挂 data-theme');
  assert.equal(w.document.getElementById('themeBtn'), null, '皮肤按钮已移除');
  assert.equal(w.document.getElementById('mTheme'), null, '皮肤弹窗已移除');
  const html = htmlOf();
  const js = coreOf();
  assert.ok(!/themeBtn|mTheme|themeList|openThemeSheet/.test(html), 'HTML 无皮肤入口残留');
  assert.ok(!/THEMES|applyTheme|curTheme|renderThemeList|sp_theme/.test(js), '核心脚本无皮肤系统残留');
  const css = cssOf();
  assert.ok(!/data-theme=/.test(css), '样式表不再包含旧主题分支');
  for (const old of ['松石青', '橘子汽水', '深海蓝', '超能撞色', '薄荷奶青', '莓果气泡', '彩虹糖', '暗夜极光']) {
    assert.ok(!html.includes(old) && !js.includes(old), '旧主题名已清除：' + old);
  }
  assert.ok(!/linear-gradient\(155deg,\s*#8FE0FF|#FF3D8B|#FFD6EA|#FFB8DD/.test(css), '粉嫩/荧光旧配色已清除');
});

test('设计 token：冷调低眩光底 + 深石板墨字 + 品牌蓝/活力橙 + 语义色', () => {
  const css = cssOf();
  const root = css.slice(css.indexOf(':root{'), css.indexOf('body{font:var(--f-body)'));
  for (const kv of [
    '--bg:#EEF3F5', '--card:#FFFFFF', '--ink:#1C2A33', '--ink2:#3F4F59', '--ink3:#5F717C',
    '--primary:#1F5FBF', '--primary-hover:#184F9F', '--primary-active:#123D7C', '--primary-disabled:#A9BCD5',
    '--accent:#D96B1F', '--accent-deep:#9E4509', '--accent-l:#FCEDE0',
    '--success:#187A50', '--warn:#B07414', '--danger:#C23B36', '--info:#0F7C8A',
    '--r-s:8px', '--r-m:12px', '--r-l:16px'
  ]) {
    assert.ok(root.includes(kv), 'root 缺少 token：' + kv);
  }
  assert.ok(root.includes('--on-primary:#FFFFFF'), '主色实底白字');
  assert.ok(!root.includes('--primary:#FF') && !root.includes('#ff'), '主色不使用荧光亮色');
});

test('按钮状态分色：默认/悬停/按下/禁用颜色各不相同，语义按钮同样有状态色', () => {
  const css = cssOf();
  const rule = (sel) => {
    let i = css.indexOf(sel + '{');
    if (i < 0) i = css.indexOf(sel + ',');
    assert.ok(i >= 0, '缺少规则 ' + sel);
    const b = css.indexOf('{', i);
    return css.slice(b, css.indexOf('}', b));
  };
  const bg = (sel) => (rule(sel).match(/background:([^;}]+)/) || [])[1];
  const states = [bg('.cta'), bg('.cta:hover'), bg('.cta:active'), bg('.cta:disabled')];
  assert.equal(new Set(states).size, 4, '主按钮四态四个颜色');
  assert.equal(states[0], 'var(--primary)');
  assert.equal(states[1], 'var(--primary-hover)');
  assert.equal(states[2], 'var(--primary-active)');
  assert.equal(states[3], 'var(--primary-disabled)');
  assert.notEqual(bg('.cta2'), bg('.cta2:hover'), '次按钮默认与悬停不同色');
  assert.notEqual(bg('.cta2:hover'), bg('.cta2:active'), '次按钮悬停与按下不同色');
  assert.notEqual(bg('.bn-p'), bg('.bn-p:hover'), '确认按钮悬停变色');
  assert.notEqual(bg('.bn-p:hover'), bg('.bn-p:active'), '确认按钮按下变色');
  assert.notEqual(bg('.bn-dg'), bg('.bn-dg:hover'), '危险按钮悬停变色');
  assert.notEqual(bg('.bn-dg:hover'), bg('.bn-dg:active'), '危险按钮按下变色');
  assert.ok(css.includes('button:focus-visible') && css.includes('outline:3px solid var(--focus-ring)'), '键盘焦点有可见外环');
  assert.ok(css.includes('.cta:disabled') && css.includes('cursor:not-allowed'), '禁用态有非点击光标');
});

test('护眼与低刺激：平涂卡片、无持续动画、无霓虹发光、尊重减少动态偏好', () => {
  const css = cssOf();
  const rule = (sel) => {
    let i = css.indexOf(sel + '{');
    if (i < 0) i = css.indexOf(sel + ',');
    assert.ok(i >= 0, '缺少规则 ' + sel);
    const b = css.indexOf('{', i);
    return css.slice(b, css.indexOf('}', b));
  };
  assert.ok(rule('.pc').includes('background:var(--card)'), '总积分卡为平涂白卡，不用彩色渐变');
  assert.ok(rule('.ck-cd.full').includes('background:var(--success)'), '满勤格平涂成功绿，不用渐变高光');
  assert.ok(rule('.pc-brick').includes('display:none'), '去掉卡通积木装饰');
  assert.ok(rule('.fbrick').includes('display:none'), '登录页去掉漂浮积木');
  assert.ok(rule('.login-logo').includes('animation:none'), '登录 logo 不再无限弹跳');
  assert.ok(!/animation:[^;}]*infinite/.test(css), '没有任何无限循环动画');
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'), '尊重系统「减少动态效果」');
  assert.ok(!/box-shadow:[^;}]*\d{2,}px\s+\d{2,}px/.test(css.slice(css.indexOf(':root{'), css.indexOf('body{'))), 'shadows 不超过柔和范围（无大范围发光）');
  assert.ok(!/text-shadow/.test(css), '不使用文字发光');
});

test('可读性：关键文字/按钮配色通过 WCAG AA 4.5:1', () => {
  const pairs = [
    ['正文 on 页面底', '#1C2A33', '#EEF3F5', 7],
    ['正文 on 卡片', '#1C2A33', '#FFFFFF', 7],
    ['次要文字 on 卡片', '#3F4F59', '#FFFFFF', 4.5],
    ['弱化文字 on 卡片', '#5F717C', '#FFFFFF', 4.5],
    ['主按钮白字 on 品牌蓝', '#FFFFFF', '#1F5FBF', 4.5],
    ['主色深字 on 主色浅底', '#164896', '#E4EEFB', 4.5],
    ['次按钮深字 on 活力橙浅底', '#9E4509', '#FCEDE0', 4.5],
    ['成功按钮白字', '#FFFFFF', '#187A50', 4.5],
    ['危险按钮白字', '#FFFFFF', '#C23B36', 4.5],
    ['警告深字 on 警告浅底', '#7A4E0A', '#FBF0DA', 4.5],
  ];
  for (const [name, fg, bg, min] of pairs) {
    const r = contrast(fg, bg);
    assert.ok(r >= min, name + ' 对比度 ' + r.toFixed(2) + ' 应 ≥ ' + min);
  }
});

test('打卡状态与选中态底色强化：完成率四色级（<40%红/40%橙/60%蓝/80%绿）与按钮三态、选中实底', () => {
  const css = cssOf();
  const rule = (sel) => {
    let i = css.indexOf(sel + '{');
    if (i < 0) i = css.indexOf(sel + ',');
    assert.ok(i >= 0, '缺少规则 ' + sel);
    const b = css.indexOf('{', i);
    return css.slice(b, css.indexOf('}', b));
  };
  const bg = (sel) => (rule(sel).match(/background:([^;}]+)/) || [])[1];
  // 1) 日历格：完成率四档色级 <40% 红 / ≥40% 橙 / ≥60% 蓝 / ≥80% 绿（100% 绿实底白字）
  assert.equal(bg('.ck-cd.none'), 'var(--danger-mid)', '<40%（含未打卡）用强化浅红底');
  assert.equal(bg('.ck-cd.low'), 'var(--warn-mid)', '40%~59% 用强化浅橙底');
  assert.equal(bg('.ck-cd.part'), 'var(--primary-mid)', '60%~79% 用强化浅蓝底');
  assert.equal(bg('.ck-cd.high'), 'var(--success-mid)', '80%~99% 用强化浅绿底');
  assert.equal(bg('.ck-cd.full'), 'var(--success)', '100% 用成功绿实底白字');
  for (const [cls, bgv] of [['.ck-lg.none', 'var(--danger-mid)'], ['.ck-lg.low', 'var(--warn-mid)'], ['.ck-lg.part', 'var(--primary-mid)'], ['.ck-lg.high', 'var(--success-mid)'], ['.ck-lg.full', 'var(--success)']]) {
    assert.ok(css.includes(cls + '{background:' + bgv), '图例色块与格子同色：' + cls);
  }
  // 2) 任务操作按钮：蓝 / 绿 / 红三种状态各用强化浅底
  assert.equal(bg('.ck-b'), 'var(--primary-mid)', '孩子打卡按钮强化蓝底');
  assert.equal(bg('.ck-b.p'), 'var(--success-mid)', '确认/补卡按钮强化绿底');
  assert.equal(bg('.ck-b.d'), 'var(--danger-mid)', '删除按钮强化红底');
  // 3) 选中态按钮：主要筛选/分段用主色实底白字，浅底选中项统一换强化浅底
  for (const sel of ['.ftb.on', '.qz-chip.on', '.qz-wrongbtn.on']) {
    assert.equal(bg(sel), 'var(--primary)', sel + ' 选中用主色实底');
  }
  assert.ok(css.includes('#segUp.on{background:var(--success);color:var(--on-primary)'), '加分选中绿实底白字');
  assert.ok(css.includes('#segDown.on{background:var(--danger);color:var(--on-primary)'), '扣分选中红实底白字');
  assert.ok(css.includes('.ti.on{color:var(--primary);background:var(--primary-mid)'), '底部页签选中加浅蓝底');
  assert.equal(bg('.bank-row.on'), 'var(--primary-mid)', '题库选中换强化浅底');
  assert.equal(bg('.fx-vis-row.on'), 'var(--primary-mid)', '专注可见项选中换强化浅底');
  assert.equal(bg('.ck-day.on'), 'var(--primary)', '星期选中用主色实底');
  // 强化浅底上的文字仍保持足够对比（deep 文字 vs mid 底）
  const pairs = [
    ['主色深字 on 强化蓝底', '#164896', '#C8DDF9', 4.5],
    ['成功深字 on 强化绿底', '#0D5C3A', '#B7E3CC', 4.5],
    ['危险深字 on 强化红底', '#9C2A26', '#F6C7C4', 4.5],
    ['警告深字 on 强化橙底', '#7A4E0A', '#FBE1B0', 4.5],
    ['白字 on 成功绿实底', '#FFFFFF', '#187A50', 4.5],
  ];
  for (const [name, fg, b, min] of pairs) {
    const r = contrast(fg, b);
    assert.ok(r >= min, name + ' 对比度 ' + r.toFixed(2) + ' 应 ≥ ' + min);
  }
});

test('专注页签与主应用统一主题：沿用曜石蓝 token、清除旧蓝/暖色与发光', () => {
  const html = readFileSync(INDEX_PATH.replace('index.html', 'focus.html'), 'utf8');
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  assert.ok(html.includes('<meta name="theme-color" content="#EEF3F5" />'), '专注页状态栏底色同步');
  for (const kv of ['--bg:#EEF3F5', '--card:#FFFFFF', '--card2:#E9F0F3', '--line:#DCE5EA', '--txt:#1C2A33', '--primary:#1F5FBF', '--primary-mid:#C8DDF9', '--success:#187A50', '--danger:#C23B36']) {
    assert.ok(css.includes(kv), '专注页缺少统一 token：' + kv);
  }
  for (const old of ['#e6f1fa', '#d8e8f6', '#bfd6ea', '#6aa5dc', '#3f7cbf', '#FBF7EF', '#F6F1E7', '#EE6F5F', '#C9503F', '#d9823d']) {
    assert.ok(!css.includes(old), '专注页旧主题色已清除：' + old);
  }
  assert.ok(!/radial-gradient|0 0 14px/.test(css), '背景改平涂、标题圆点去发光');
  assert.ok(!/html\.fx-embedded\s*\{/.test(css), '嵌入模式不再覆盖一套暖色主题');
  assert.ok(css.includes('.tab.on{ background:var(--primary); color:var(--on-primary)'), '专注页签选中与主应用一致：主色实底白字');
  assert.ok(css.includes('.seg button.on{ background:var(--primary); color:var(--on-primary)'), '分段选中主色实底');
  assert.ok(css.includes('.btn.primary{ background:var(--primary); border-color:var(--primary); color:var(--on-primary)'), '主按钮统一品牌蓝/白字');
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce)'), '专注页尊重减少动态效果');
});

test('页面与交互基本可用：标签栏/主按钮仍正常，manifest 与状态栏跟随新底色', async () => {
  const w = await loadIndex();
  assert.ok(w.document.querySelector('.tb'), '底部导航存在');
  assert.ok(w.document.querySelector('.cta'), '主按钮存在');
  const html = htmlOf();
  assert.ok(html.includes('<meta name="theme-color" content="#EEF3F5">'), '状态栏底色同步');
  assert.ok(html.includes('%231F5FBF'), '站点图标同步品牌蓝');
  const manifest = readFileSync(INDEX_PATH.replace('index.html', 'manifest.json'), 'utf8');
  assert.ok(manifest.includes('"theme_color": "#EEF3F5"') && manifest.includes('"background_color": "#EEF3F5"'), 'manifest 配色同步');
  const css = cssOf();
  assert.ok(css.includes('.ti.on .t-ico::before{content:none}'), '去掉页签红点卡通装饰');
  assert.ok(css.includes('box-shadow:inset 0 2px 0 var(--primary)'), '页签选中改为顶部指示条');
});
