import { loadIndex, mkAd, sleep } from './tests/lib.mjs';
const PHONE='13750878364';
function mkCloud(checkin){
  const store={'sync-data.json':JSON.stringify({}),'sync-checkin.json':JSON.stringify(checkin||{})};
  let seq=0;
  return {store,fetch:(url,opts={})=>{
    const file=/sync-checkin\.json/.test(String(url))?'sync-checkin.json':'sync-data.json';
    if(opts.method==='PUT'){const b=JSON.parse(opts.body);store[file]=Buffer.from(b.content,'base64').toString('utf8');
      return Promise.resolve({ok:true,status:200,json:async()=>({content:{sha:'s'+(++seq)}})});}
    return Promise.resolve({ok:true,status:200,json:async()=>({sha:'s'+(++seq),content:Buffer.from(store[file]).toString('base64')})});
  },ck:()=>JSON.parse(store['sync-checkin.json'])};
}
async function dev(cloud){
  const w=await loadIndex(); w.currentUser=PHONE; w.sessionRole='parent';
  w.localStorage.setItem('sp_gh_token','tok'); w.ad=mkAd(); w.fetch=cloud.fetch; return w;
}
/* 云端：家长 12-06 保存的 2 个任务 */
const cloudCfg={_cfg:{tasks:[{id:'a',name:'云端任务A',subj:'chinese',pt:5,recur:{type:'daily'}},
                            {id:'b',name:'云端任务B',subj:'math',pt:5,recur:{type:'daily'}}],t:new Date('2026-12-06T10:06:10').getTime()}};
const cloud=mkCloud({[PHONE]:cloudCfg});

/* 设备B：今天第一次打开「管理任务」→ 本地目前没有任何 _cfg */
const B=await dev(cloud);
B.ckCfgOpen();
const lb=B.ckBucket();
console.log('B 打开管理后本地 _cfg.t =', new Date(lb._cfg.t).toISOString(), '任务数', lb._cfg.tasks.length);
console.log('B 云端仍是', new Date(cloud.ck()[PHONE]._cfg.t).toISOString());

/* 之后 B 进打卡页 → 拉取合并 */
B.ckPullAt=0; B.ckShow();
await sleep(300);
const merged=B.ckBucket();
console.log('B 拉取后 _cfg.t =', new Date(merged._cfg.t).toISOString());
console.log('B 拉取后任务 =', merged._cfg.tasks.map(t=>t.name).join(','));
console.log('=> 是否同步到云端任务?', merged._cfg.tasks.some(t=>t.name==='云端任务A'));
console.log('云端是否被B覆盖?', cloud.ck()[PHONE]._cfg.tasks.map(t=>t.name).join(','));
