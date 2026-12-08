import { loadIndex, mkAd, sleep } from './tests/lib.mjs';
const PHONE='13750878364';
function mkCloud(checkin){
  const store={'sync-data.json':'{}','sync-checkin.json':JSON.stringify(checkin||{})};
  let seq=0;
  return {store,fetch:(url,opts={})=>{
    const file=/sync-checkin\.json/.test(String(url))?'sync-checkin.json':'sync-data.json';
    if(opts.method==='PUT'){const b=JSON.parse(opts.body);store[file]=Buffer.from(b.content,'base64').toString('utf8');
      return Promise.resolve({ok:true,status:200,json:async()=>({content:{sha:'s'+(++seq)}})});}
    return Promise.resolve({ok:true,status:200,json:async()=>({sha:'s'+(++seq),content:Buffer.from(store[file]).toString('base64')})});
  }};
}
const cloud=mkCloud({[PHONE]:{_cfg:{tasks:[{id:'a',name:'云端任务A',subj:'chinese',pt:5,recur:{type:'daily'}},
                                              {id:'b',name:'云端任务B',subj:'math',pt:5,recur:{type:'daily'}}],
                                 t:new Date('2026-12-06T10:06:10').getTime()}}});
const B=await loadIndex(); B.currentUser=PHONE; B.sessionRole='parent';
B.localStorage.setItem('sp_gh_token','tok'); B.ad=mkAd(); B.fetch=cloud.fetch;
B.ckCfgOpen();
console.log('打开管理后本地 _cfg =', B.ckBucket()._cfg===undefined?'未写入(正常)':'写了 t='+new Date(B.ckBucket()._cfg.t).toISOString());
const body=B.document.getElementById('ckCfgBody').innerHTML;
console.log('面板含两个手动按钮:', body.includes('从云端同步任务')&&body.includes('把本机任务上传'));
B.ckPullAt=0; B.ckShow(); await sleep(300);
console.log('拉取后任务 =', B.ckBucket()._cfg.tasks.map(t=>t.name).join(','));
console.log('=> 已同步到云端任务?', B.ckBucket()._cfg.tasks.some(t=>t.name==='云端任务A'));
console.log('打卡页显示:', B.ckTasksFor(B.today()).map(t=>t.name).join(','));
