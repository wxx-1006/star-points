import { loadIndex, mkAd, sleep } from './tests/lib.mjs';
const PHONE='13750878364';
function mkCloud(ledger,checkin){
  const store={'sync-data.json':JSON.stringify(ledger||{}),'sync-checkin.json':JSON.stringify(checkin||{})};
  let seq=0;
  const f=(url,opts={})=>{
    const file=/sync-checkin\.json/.test(String(url))?'sync-checkin.json':'sync-data.json';
    if(opts.method==='PUT'){const b=JSON.parse(opts.body);store[file]=Buffer.from(b.content,'base64').toString('utf8');
      return Promise.resolve({ok:true,status:200,json:async()=>({content:{sha:'s'+(++seq)}})});}
    return Promise.resolve({ok:true,status:200,json:async()=>({sha:'s'+(++seq),content:Buffer.from(store[file]).toString('base64')})});
  };
  return {store,fetch:f,ck:()=>JSON.parse(store['sync-checkin.json'])};
}
async function dev(cloud,role='parent'){
  const w=await loadIndex();
  w.currentUser=PHONE; w.sessionRole=role;
  w.localStorage.setItem('sp_gh_token','tok');
  w.ad=mkAd(); w.fetch=cloud.fetch;
  return w;
}
const cloud=mkCloud({}, {});
const A=await dev(cloud);
A.ckCfgSave([{id:'t1',name:'数学口算',subj:'math',pt:5,must:1,recur:{type:'daily'}},
             {id:'t2',name:'英语跟读',subj:'en',pt:5,must:0,recur:{type:'daily'}}]);
console.log('A pending?', A.localStorage.getItem('sp_ck_sync_pending'));
await sleep(4500); /* 等 ckQueue 的 4 秒防抖 */
const ck1=cloud.ck();
console.log('4.5s 后云端 _cfg', ck1[PHONE] && ck1[PHONE]._cfg ? ck1[PHONE]._cfg.tasks.map(t=>t.name) : '无');

const B=await dev(cloud);
await new Promise(r=>B.ckSyncPull(r));
console.log('B 拉取后任务', JSON.stringify(B.ckCfg().tasks.map(t=>t.name)));
console.log('B 打卡页任务', B.ckTasksFor(B.today()).map(t=>t.name).join(','));
