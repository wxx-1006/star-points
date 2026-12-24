/* 测试公共库：统一加载 index.html / focus.html 到 jsdom，并提供断言辅助 */
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const INDEX_PATH = path.join(ROOT, 'index.html');
export const FOCUS_PATH = path.join(ROOT, 'focus.html');

export const notFoundFetch = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });

/* 拆分后 index.html 里是 <script src="xxx.js">，jsdom 默认不加载外部脚本；
   这里把业务脚本内联回 HTML 让其按原顺序执行（quiz.js 保持 src，jsdom 跳过，与拆分前行为一致） */
const INLINE_FILES = ['core.js', 'sync.js', 'ledger.js', 'checkin.js', 'focus-sync.js', 'ach.js', 'fun.js'];

/** 加载 index.html 到 jsdom（默认 fetch 全部 404，不触网） */
export async function loadIndex(opts = {}) {
  let html = readFileSync(INDEX_PATH, 'utf8');
  for (const f of INLINE_FILES) {
    const code = readFileSync(path.join(ROOT, f), 'utf8');
    /* index.html 里的 src 带 ?v= 版本号（破 Pages 缓存），这里按"文件名 + 可选版本号"匹配 */
    const re = new RegExp(`<script src="${f}(\\?[^"]*)?"></script>`);
    if (!re.test(html)) throw new Error(`index.html 缺少 <script src="${f}">，测试无法内联`);
    html = html.replace(re, () => `<script>\n${code}\n</script>`);
  }
  const dom = new JSDOM(html, {
    url: opts.url || 'https://star.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) { if (opts.seed) opts.seed(w); w.fetch = opts.fetch || notFoundFetch; }
  });
  await new Promise((r) => setTimeout(r, 300));
  return dom.window;
}

/** 加载 focus.html 到 jsdom */
export async function loadFocus(opts = {}) {
  const html = readFileSync(FOCUS_PATH, 'utf8');
  const dom = new JSDOM(html, {
    url: opts.url || 'https://star.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) { w.fetch = opts.fetch || notFoundFetch; }
  });
  await new Promise((r) => setTimeout(r, 300));
  return dom.window;
}


/** 构造一份可用的账本（ad） */
export function mkAd(extra = {}) {
  return Object.assign({
    records: [], exchanges: [], totalPoints: 0, del: {},
    quizStreak: {}, upItems: [], downItems: [], shopItems: {}
  }, extra);
}

/** 打卡任务配置：写入本地桶 */
export function seedCkTasks(w, phone, tasks) {
  /* 配置时间设为 30 天前：模拟"任务早已配置好"，否则配置日隔离会让历史日期不参与结算 */
  w.localStorage.setItem('sp_ck__' + phone, JSON.stringify({ _cfg: { tasks, t: Date.now() - 30 * 86400000 } }));
}

/** 记一条流水 */
export function rec(w, o) {
  return Object.assign({ id: 'r' + Math.random().toString(36).slice(2, 8), date: w.today(), timestamp: Date.now(), type: 'up', category: '学习', score: 1, name: '测试' }, o);
}

/** 等待若干毫秒 */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
