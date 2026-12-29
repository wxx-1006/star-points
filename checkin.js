// ===== 每日打卡（家长确认制）=====
//   任务按日期规则生成：每日 / 工作日 / 每日轮流(3日轮换) / 周三·周六 / 周末 / 早读；
//   语文作文训练按三阶段计划（2026-10-08 起）显示当日具体内容。
//   流程：孩子端「我已完成」=申请(c=1，不计完成)；家长端「确认完成」=完成(d=1)并 +5 分
//   （ck_reward 系统流水不可删除；家长也可不经申请直接确认）。加分只发一次（r 标记防重，不随状态回退）；
//   分值：每个任务按配置分值（默认 5）；当日全部必打卡完成额外 +10（ck_must_bonus）、当日完成率 100% 额外 +20（ck_bonus），均为不可删流水。
//   状态按账号存本机 sp_ck__<phone>，云同步 sync-checkin.json（双端可推，逐字段并集合并：申请/完成/加分只进不退）。
var CK_PT=5;               // 默认每项任务分值（可在配置中按任务调整）
var CK_EPOCH='2026-10-08'; // 每日轮流任务轮换基准日
// 学科配色：任务卡背景/描边 + 学科角标
var CK_SUBJ={
  chinese:{n:'语文',c:'#C25B5B',bg:'#FDF1F0',bd:'#F1D9D8'},
  math:{n:'数学',c:'#3C72A4',bg:'#EEF4FD',bd:'#D4E3F5'},
  english:{n:'英语',c:'#3E7D33',bg:'#EFF6EC',bd:'#D5E8D2'},
  science:{n:'科学',c:'#6B5BA8',bg:'#F3F0FB',bd:'#DFD7F0'},
  other:{n:'其他',c:'#8F8578',bg:'#F7F5F0',bd:'#E8E2D6'}
};
// 默认打卡任务（仅对「已有打卡记录」的老账号沿用，数据不动；全新账号从空白开始，任务由家长自行创建）
// recur 循环：{type:'daily'} | {type:'weekly',days:[0-6]}(0=周日) | {type:'monthly',days:[1-31]} | {type:'rotate',rot:0-2}(3天一轮)
// zw:1 = 备注按语文作文三阶段计划随日期自动显示（用户填写自定义备注后转为静态备注）
var CK_DEFAULT_TASKS=[
  {id:'m1',name:'早读任务',subj:'chinese',min:15,pt:5,note:'文言文 / 知行合 / 同步作文',recur:{type:'daily'}},
  {id:'d1',name:'语文天天练',subj:'chinese',min:10,pt:5,recur:{type:'daily'}},
  {id:'d2',name:'英语背单词',subj:'english',min:10,pt:5,recur:{type:'daily'}},
  {id:'d3',name:'英语RAZ分级阅读',subj:'english',min:15,pt:5,recur:{type:'daily'}},
  {id:'d4',name:'舒尔特方格',subj:'other',min:10,pt:5,recur:{type:'daily'}},
  {id:'d5',name:'课外阅读',subj:'other',min:30,pt:5,recur:{type:'daily'}},
  {id:'w1',name:'数学拔尖',subj:'math',min:15,pt:5,recur:{type:'weekly',days:[1,2,3,4,5]}},
  {id:'w2',name:'英语自然拼读',subj:'english',min:10,pt:5,recur:{type:'weekly',days:[1,2,3,4,5]}},
  {id:'w3',name:'睡前英语音频',subj:'english',min:10,pt:5,recur:{type:'weekly',days:[1,2,3,4,5]}},
  {id:'w4',name:'语文作文训练',subj:'chinese',min:10,pt:10,zw:1,recur:{type:'weekly',days:[1,2,3,4,5]}},
  {id:'r1',name:'数学精准学',subj:'math',min:20,pt:5,recur:{type:'rotate',rot:0}},
  {id:'r2',name:'科学精准学',subj:'science',min:15,pt:5,recur:{type:'rotate',rot:1}},
  {id:'r3',name:'语文听写',subj:'chinese',min:15,pt:5,recur:{type:'rotate',rot:2}},
  {id:'ws1',name:'语文阅读理解',subj:'chinese',min:20,pt:5,recur:{type:'weekly',days:[3,6]}},
  {id:'e1',name:'数学加油包',subj:'math',pt:5,note:'华罗庚 / 举一反三 / 周周学 / 大白本',recur:{type:'weekend'}},
  {id:'e2',name:'语文作文训练',subj:'chinese',min:10,pt:20,zw:1,recur:{type:'weekend'}},
  {id:'e3',name:'学习机语文练习',subj:'chinese',pt:5,recur:{type:'weekend'}},
  {id:'e4',name:'校内背诵',subj:'other',pt:5,recur:{type:'weekend'}}
];
function ckDays(a,b){var da=new Date(a+'T00:00:00'),db=new Date(b+'T00:00:00');return Math.max(0,Math.round((db-da)/86400000))}
function ckZwStage(ds){ // 语文作文三阶段（按计划图）：1=观察与素材 2=结构与详略 3=细节打磨与情感
  // 计划开始前 / 两阶段间隙 / 计划结束后就近归属，保证每天都有具体作文任务可展示
  if(ds<'2026-11-09')return 1;
  if(ds<'2026-12-07')return 2;
  return 3;
}
function ckZwText(ds){ // 作文训练当日内容（周末两天共用同一内容；计划外日期就近归属阶段）
  var st=ckZwStage(ds),wd=new Date(ds+'T00:00:00').getDay();
  if(wd===0||wd===6){ // 周末任务：周六/周日显示一致
    if(st===1)return '日记扩写：挑本周 1 篇观察日记，扩写成 150-200 字';
    if(st===2)return '整篇首作：300-350 字，必须用五段式，核心段落≥40% 篇幅';
    return (Math.floor(ckDays('2026-12-07',ds)/7)%2===0)
      ?'范文对照精读（习作例文：我家的杏熟了/小木船），摘抄 3 个好句'
      :'整篇作文（300 字以上）+ 写后自查三项（细节≥2处/替换空词/首尾呼应）';
  }
  if(st===1)return '观察日记（3-5 句话片段：日期+地点+看到了什么+想到了什么）';
  if(st===2){
    if(wd===1)return '动作片段：把"他很高兴"改成动作描写（150-200 字）';
    if(wd===4)return '神态+心理片段：把"我很紧张"改成神态心理描写（150-200 字）';
    return '五段式框架练习（开头10%/起因15%/经过40%/结果感受25%/结尾10%）';
  }
  if(wd===2||wd===5)return '首尾升级训练：同一个开头写 3 种（开门见山/设置悬念/环境描写）';
  return '写后自查三项练习（细节描写≥2处/替换空词/开头结尾呼应题目）';
}
// —— 任务配置：存于 sp_ck__<phone> 的 _cfg（{tasks:[],t:最后修改时间}），随 sync-checkin.json 云同步（较新者胜）——
function ckHasState(b){ // 账号是否已有打卡数据（任一日期/任务状态）
  for(var k in b){if(k!=='_cfg')return true}
  return false;
}
function ckCfg(){ // 配置：已有 _cfg 直接用（含空任务列表，即用户删光任务的合法状态）；
  var b=ckBucket(); // 无配置的老账号（已有打卡记录）沿用默认任务、数据不动；全新账号返回空列表，任务由家长自行创建
  if(b._cfg&&b._cfg.tasks)return {tasks:b._cfg.tasks,t:b._cfg.t||0};
  if(ckHasState(b))return {tasks:JSON.parse(JSON.stringify(CK_DEFAULT_TASKS)),t:0};
  return {tasks:[],t:0};
}
function ckCfgSave(tasks){ // 家长端保存配置（孩子端只读，不会走到）；落库前按学科排序，使配置顺序=展示顺序
  tasks=ckSortTasks(tasks);
  var b=ckBucket(),old=b._cfg||{};
  b._cfg={tasks:tasks,t:Date.now(),ed:1}; /* ed=确实是人工编辑过的配置（区别于程序自动生成的默认配置） */
  if(old.retired&&old.retired.length)b._cfg.retired=old.retired; /* 退役任务快照必须保留：历史加分/名称靠它找回 */
  ckSaveBucket(b);
  markCkCfgDirty();
  ckQueue();
  ckSyncPush(); /* 配置改动立即上云，不等 4 秒防抖（用户改完任务往往马上就去看另一台设备） */
}
function ckSortTasks(list){ // 按学科排序：语→数→英→科→其他（同科内保持原顺序，稳定排序）
  var sk=Object.keys(CK_SUBJ);
  return list.slice().sort(function(a,b){
    var xa=sk.indexOf(a.subj||'other');if(xa<0)xa=4;
    var xb=sk.indexOf(b.subj||'other');if(xb<0)xb=4;
    return xa-xb;
  });
}
function ckRecurDesc(t){ // 循环规则的文字描述
  var rc=t.recur||{type:'daily'};
  if(rc.type==='daily')return '每天';
  if(rc.type==='weekday')return '工作日（周一至五）';
  if(rc.type==='weekend')return '周末（周六日 · 两天共用）';
  if(rc.type==='weekly'){
    var nm=['日','一','二','三','四','五','六'],dd=(rc.days||[]).slice().sort(),arr=[];
    for(var i=0;i<dd.length;i++)arr.push('周'+nm[dd[i]]);
    return '每'+arr.join('、');
  }
  if(rc.type==='monthly'){
    var md=(rc.days||[]).slice().sort(function(a,b){return a-b}),arr2=[];
    for(var j=0;j<md.length;j++)arr2.push(md[j]+'号');
    return '每月'+arr2.join('、');
  }
  return '每日轮流·第'+((rc.rot||0)+1)+'位';
}
function ckTasksFor(ds){ // 按日期 + 循环规则生成当日任务清单（配置顺序=展示顺序）
  var wd=new Date(ds+'T00:00:00').getDay(),dom=new Date(ds+'T00:00:00').getDate();
  var tasks=ckCfg().tasks,list=[];
  for(var i=0;i<tasks.length;i++){
    var t=tasks[i],rc=t.recur||{type:'daily'},ok=false;
    if(rc.type==='daily')ok=true;
    else if(rc.type==='weekly')ok=(rc.days||[]).indexOf(wd)>=0;
    else if(rc.type==='monthly')ok=(rc.days||[]).indexOf(dom)>=0;
    else if(rc.type==='weekday')ok=(wd>=1&&wd<=5); // 工作日：周一至周五
    else if(rc.type==='weekend')ok=(wd===0||wd===6); // 周末：周六+周日（两天共用状态）
    else if(rc.type==='rotate'){var df=Math.round((new Date(ds+'T00:00:00')-new Date(CK_EPOCH+'T00:00:00'))/86400000);ok=(((df%3)+3)%3===(rc.rot||0))} // 负数日期（查看历史）也正常轮换（仅旧任务兼容，配置不再新增）
    if(ok)list.push(t);
  }
  return ckSortTasks(list);
}
function ckTaskById(id){ // 当前任务优先；已删除（停用）的任务从退役快照里找，保证历史记录与补记能对上原名原分
  var tasks=ckCfg().tasks;
  for(var i=0;i<tasks.length;i++){if(tasks[i].id===id)return tasks[i]}
  var b=ckBucket(),rt=(b._cfg&&b._cfg.retired)||[];
  for(var j=0;j<rt.length;j++){if(rt[j]&&rt[j].id===id)return rt[j]}
  return null;
}
function ckFmtD(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function ckDayDone(b,ds){ // 某天是否有任务完成（奖励标记不算）
  var day=b[ds];if(!day)return false;
  for(var id in day){
    if(id==='_bonus'||id==='_mbonus')continue;
    if(day[id]&&day[id].d)return true;
  }
  return false;
}
function ckStreak(){ // 连续有完成记录的天数（从今天往前，上限 1500 天以覆盖 1000 天徽章）
  var b=ckBucket(),n=0,d=new Date();
  for(var i=0;i<1500;i++){
    if(!ckDayDone(b,ckFmtD(d)))break;
    n++;d.setDate(d.getDate()-1);
  }
  return n;
}
function ckWeekDone(){ // 本周（周一至今）完成的天数
  var b=ckBucket(),n=0,d=new Date(),dow=d.getDay();
  d.setDate(d.getDate()-((dow===0)?6:(dow-1)));
  for(var i=0;i<7;i++){
    if(ckDayDone(b,ckFmtD(d)))n++;
    d.setDate(d.getDate()+1);
  }
  return n;
}
var CK_MILESTONES=[{d:3,icon:'🌱'},{d:7,icon:'⭐'},{d:14,icon:'🔥'},{d:30,icon:'🏆'},{d:90,icon:'💎'},{d:180,icon:'👑'},{d:360,icon:'🌈'},{d:500,icon:'🥇'},{d:1000,icon:'🎖️'}]; // 里程碑徽章（纯视觉）
function ckBadgesHtml(){ // 连续打卡徽章：达到即点亮，不写文字
  var st=ckStreak(),h='';
  for(var i=0;i<CK_MILESTONES.length;i++){
    var m=CK_MILESTONES[i];
    h+='<span class="ck-badge'+(st>=m.d?' on':'')+'" title="连续打卡 '+m.d+' 天">'+m.icon+'</span>';
  }
  return '<div class="ck-badges">'+h+'</div><div class="ck-badge-note">连续打卡 3 / 7 / 14 / 30 / 90 / 180 / 360 / 500 / 1000 天依次点亮</div>';
}
var ckCalYM=null; // 日历当前显示的年月（可翻看历史月份）
var ckCalOpen=false; // 默认只显示本周；点「展开月历」显示整月
function ckCalToggle(){ ckCalOpen=!ckCalOpen; ckShow(); }
function ckDayStat(b,ds){ // 某天打卡统计：{total,done,pct}；st.d 才算完成（待确认不算、已补卡算）
  var tasks=ckTasksFor(ds),done=0;
  for(var i=0;i<tasks.length;i++){
    var t=tasks[i],k=ckKeyFor(ds,t),st=(b[k]&&b[k][t.id])||{};
    if(st.d)done++;
  }
  var total=tasks.length;
  return {total:total,done:done,pct:total?Math.round(done/total*100):0};
}
function ckDayCell(b,ds,label,extra){ // 日历格子：日期 + 完成率 + 完成项 + 迷你进度条
  var s=ckDayStat(b,ds),future=ds>today(),full=s.total>0&&s.done>=s.total;
  var cls='ck-cd'+(extra?' '+extra:'');
  if(!s.total)cls+=' free';
  else if(future)cls+=' futur';
  else if(full)cls+=' full';
  else if(s.pct>=80)cls+=' high';
  else if(s.pct>=60)cls+=' part';
  else if(s.pct>=40)cls+=' low';
  else cls+=' none';
  if(ds===ckDate)cls+=' cur';
  var inner='<span class="ck-cd-d">'+label+'</span>';
  if(s.total){
    if(future)inner+='<span class="ck-cd-plan">共'+s.total+'项</span>';
    else inner+='<span class="ck-cd-pct">'+s.pct+'%</span>'
      +'<span class="ck-cd-num">'+s.done+'/'+s.total+'</span>'
      +'<span class="ck-cd-bar"><i style="width:'+s.pct+'%"></i></span>';
  }
  return '<span class="'+cls+'" onclick="ckCalPick(\''+ds+'\')" role="button" aria-label="'+ds+' 完成率 '+(s.total?s.pct+'%，已完成 '+s.done+'/'+s.total+' 项':(future?'共 '+s.total+' 项计划':'无任务'))+'">'+inner+'</span>';
}
function ckCalendarHtml(){ // 打卡日历：默认本周 7 天，展开为整月；格内直接展示当日完成率与完成项，点日期切任务列表
  var b=ckBucket(),now=new Date();
  if(!ckCalYM)ckCalYM={y:now.getFullYear(),m:now.getMonth()};
  var y=ckCalYM.y,m=ckCalYM.m;
  var head='<div class="sec-h"><div class="st-t">打卡日历</div>'
    +'<span class="ck-cal-toggle" onclick="ckCalToggle()">'+(ckCalOpen?'收起 ▴':'展开月历 ▾')+'</span></div>';
  var wdHead='<div class="ck-cal ck-cal-week"><span class="ck-wd">一</span><span class="ck-wd">二</span><span class="ck-wd">三</span><span class="ck-wd">四</span><span class="ck-wd">五</span><span class="ck-wd">六</span><span class="ck-wd">日</span></div>';
  var note='<div class="ck-cal-note"><span class="ck-lg none"></span>低于40% <span class="ck-lg low"></span>≥40% <span class="ck-lg part"></span>≥60% <span class="ck-lg high"></span>≥80% <span class="ck-lg full"></span>全部完成 · 格内为当日完成率与完成项</div>';
  if(!ckCalOpen){ /* 周视图：本周一 ~ 本周日 */
    var wd=new Date(),dow=wd.getDay(),back=(dow===0)?6:(dow-1);
    wd.setDate(wd.getDate()-back);
    var cells='';
    for(var wi=0;wi<7;wi++){
      var wds=ckFmtD(wd);
      cells+=ckDayCell(b,wds,wd.getDate());
      wd.setDate(wd.getDate()+1);
    }
    return '<div class="sec ck-cal-sec">'+head+wdHead
      +'<div class="ck-cal ck-cal-week">'+cells+'</div>'+note+'</div>';
  }
  var days=new Date(y,m+1,0).getDate();
  var firstDow=(new Date(y,m,1).getDay()+6)%7; /* 0=周一：与周视图、盲盒统计口径一致（周一为一周首日） */
  var p2=function(n){return (n<10?'0':'')+n};
  var cells='';
  for(var i=0;i<firstDow;i++)cells+='<span class="ck-cd empty"></span>';
  for(var d=1;d<=days;d++){
    var ds=y+'-'+p2(m+1)+'-'+p2(d);
    cells+=ckDayCell(b,ds,d);
  }
  return '<div class="sec ck-cal-sec">'+head
    +'<div class="ck-cal-h"><button type="button" onclick="ckCalShift(-1)" aria-label="上个月">‹</button>'
    +'<span class="ck-ym">'+y+' 年 '+(m+1)+' 月</span>'
    +'<button type="button" onclick="ckCalShift(1)" aria-label="下个月">›</button></div>'
    +wdHead
    +'<div class="ck-cal">'+cells+'</div>'+note+'</div>';
}
function ckCalShift(n){ // 翻月（上/下）
  if(!ckCalYM)return;
  var m=ckCalYM.m+n,y=ckCalYM.y;
  if(m<0){m=11;y--;} else if(m>11){m=0;y++;}
  ckCalYM={y:y,m:m};
  ckShow();
}
function ckCalPick(ds){ // 点日历某天：下方任务列表切到该日期
  ckDate=ds;
  ckShow();
}
/* 满勤盲盒：上周（周一~周日）7 天全完成 → 本周可抽一次（家长端操作，孩子端只提示） */
function ckLastWeekFull(){ // 上周 = 周一为首日的 7 天（周一~周日），与日历展示口径一致
  var b=ckBucket(),d=new Date(),dow=d.getDay();
  var back=(dow===0)?7:dow;
  d.setDate(d.getDate()-back-6); // 上周一
  for(var i=0;i<7;i++){
    if(!ckDayDone(b,ckFmtD(d)))return false;
    d.setDate(d.getDate()+1);
  }
  return true;
}
function ckWeekTagOf(date){ // ISO 周：周一为首日、周四决定所属年（跨年也正确）
  var t=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  var day=t.getUTCDay()||7; /* 周日=7 */
  t.setUTCDate(t.getUTCDate()+4-day); /* 移到本周四 */
  var yearStart=new Date(Date.UTC(t.getUTCFullYear(),0,1));
  var week=Math.ceil((((t-yearStart)/86400000)+1)/7);
  return t.getUTCFullYear()+'-W'+String(week).padStart(2,'0');
}
function ckWeekTag(){ return ckWeekTagOf(new Date()); }
function ckBlindIsThisWeek(){ // 本周是否已抽过盲盒：账本时间戳优先（家长端），其次打卡桶标记（孩子端抽的会写这里），最后老周标记
  var tw=ckWeekTag();
  if(ad&&ad.ckBlindAt)return ckWeekTagOf(new Date(ad.ckBlindAt))===tw;
  var bm=(ckBucket()._blind)||null;
  if(bm&&bm.at)return ckWeekTagOf(new Date(bm.at))===tw;
  return !!(ad&&ad.ckBlindWeek===tw); /* 老数据没有时间戳时退回周标记 */
}
function ckBlindboxHtml(){
  if(!ckLastWeekFull())return '';
  var w=ckWeekTag();
  if(ckBlindIsThisWeek()){
    var bmx=ckBucket()._blind,pend=sessionRole==='kid'&&bmx&&bmx.pts>0&&(ad?!ad.ckBlindAt:true);
    return '<div class="sync-hint" style="margin:10px 16px 0">🎁 上周全勤，盲盒已抽过啦'+(pend?'（抽到 '+bmx.pts+' 分）':'')+'</div>';
  }
  return '<div style="margin:10px 16px 0"><button class="bn bn-p" style="height:42px;width:100%" onclick="ckBlindboxOpen()">🎁 抽全勤盲盒（上周全勤）</button></div>'; /* 家长端和孩子端都能自己抽 */
}
function ckBlindPool(){ // 盲盒奖励池（家长端可在设置页配置；未配置时用默认）
  var src=ad||((typeof ld==='function')?ld():null); // ad 尚未加载时退回本地缓存，避免误用默认池
  var p=src&&src.ckBlindPool;
  if(p&&p.length)return p;
  return [{n:'+5 分',p:5},{n:'+10 分',p:10},{n:'+20 分',p:20}];
}
function ckBlindPoolRead(){ // 读取设置页当前输入
  var box=document.getElementById('blindPoolBox');
  if(!box)return ckBlindPool();
  var rows=box.querySelectorAll('[data-i]'),pool=[];
  for(var i=0;i<rows.length;i++){
    var n=((document.getElementById('bpN'+i)||{}).value||'').trim();
    var p=parseInt(((document.getElementById('bpP'+i)||{}).value||''),10)||0;
    if(n&&p>0)pool.push({n:n,p:p});
  }
  return pool;
}
function ckBlindPoolRender(){ // 设置页：盲盒奖励列表
  var box=document.getElementById('blindPoolBox');
  if(!box)return;
  if(box.contains(document.activeElement))return; /* 正在输入时不重排，避免打断 */
  var pool=ckBlindPool(),h='';
  for(var i=0;i<pool.length;i++){
    h+='<div style="display:flex;gap:6px;margin-bottom:6px" data-i="'+i+'">'
      +'<input class="fi" style="flex:2;min-width:0" id="bpN'+i+'" value="'+escHtml(pool[i].n||'')+'" placeholder="奖励名称，如 +10 分">'
      +'<input class="fi" style="flex:0 0 78px" id="bpP'+i+'" type="number" min="1" value="'+(pool[i].p||0)+'" placeholder="分值">'
      +'<button class="bn bn-q" style="flex:0 0 40px;padding:0" onclick="ckBlindPoolDel('+i+')" aria-label="删除">✕</button>'
      +'</div>';
  }
  box.innerHTML=h;
}
function ckBlindPoolAdd(){
  if(sessionRole!=='parent')return;
  var pool=ckBlindPoolRead();pool.push({n:'',p:5});
  ad.ckBlindPool=pool;ad.cfgAt=Date.now();sd(ad);ckBlindPoolRender();
}
function ckBlindPoolDel(i){
  if(sessionRole!=='parent')return;
  var pool=ckBlindPoolRead();pool.splice(i,1);
  ad.ckBlindPool=pool.length?pool:[{n:'+5 分',p:5}];ad.cfgAt=Date.now();sd(ad);ckBlindPoolRender();
}
function ckBlindPoolSave(){
  if(sessionRole!=='parent')return;
  var pool=ckBlindPoolRead();
  if(!pool.length){toast('至少保留一项有效奖励','err');return}
  /* cfgAt 显式打时间戳：多端合并按它取「谁最后改的」，不依赖 sd() 的首帧快照是否已建立 */
  ad.ckBlindPool=pool;ad.cfgAt=Date.now();sd(ad);ckBlindPoolRender();
  toast('盲盒奖励已保存（共 '+pool.length+' 项）','ok');
}
function ckConfirmBlindLater(pts,at){ /* 抽完后的静默复核：GitHub 读接口有缓存，刚写完立刻读常拿到旧快照，
     所以这里只做「隔几秒再确认一次」，确认不到就补推，绝不因此给用户报假失败 */
  var tries=0;
  function check(){
    tries++;
    ghApiGet(GH_CK_API).then(function(g){
      var u=(g&&g.obj&&g.obj[currentUser])||{},rb=u._blind;
      if(rb&&rb.pts===pts&&(rb.at||0)>=at-2000)return; /* 云端已确认 */
      if(ckLastPushSHA&&g&&g.sha&&g.sha!==ckLastPushSHA)return; /* 读到的还是旧快照（缓存）→ 无法判断，交给下次推送 */
      if(tries>=2)return;
      markCkPending(); /* 本地标记保留：下次进页面/切前台会自动补推，家长端按周幂等不会重复给分 */
      setTimeout(function(){ckSyncPush()},4000);
      setTimeout(check,12000);
    }).catch(function(){});
  }
  setTimeout(check,5000);
}
function ckBlindAwarded(w){ /* 本周盲盒是否已入账：按 id 前缀 + itemId 判断。
   不能再用「id 精确等于 ckb_<周>」——同一周抽两次会撞 id，合并时按 id 去重会吞掉一条（11-21 与 11-23 两条 ckb_2026-W48 就是这么丢的） */
  if(!ad||!ad.records||!w)return false;
  var pre='ckb_'+w;
  for(var i=0;i<ad.records.length;i++){
    var r=ad.records[i];
    if(r&&r.itemId==='ck_blindbox'&&String(r.id||'').indexOf(pre)===0)return true;
  }
  return false;
}
function ckKidHasPendingAward(){ /* 孩子端：本机还有"自己抽中的盲盒流水"没推上去（推送失败时用于自动补推） */
  if(sessionRole!=='kid'||!ad||!ad.records)return false;
  var bm=ckBucket()._blind;
  if(!bm||typeof bm.pts!=='number'||!bm.at)return false;
  var rid='ckb_'+(bm.week||ckWeekTagOf(new Date(bm.at)))+'_'+bm.at;
  for(var i=0;i<ad.records.length;i++){
    if(ad.records[i]&&ad.records[i].id===rid)return true;
  }
  return false;
}
var ckBlindBusy=false;
function ckBlindboxOpen(){ // 抽盲盒：家长端直接写账本；孩子端先拉最新账本配置（奖池）再当场入账并上云
  if(!sessionRole||!currentUser){toast('请先登录','err');return}
  if(ckBlindBusy)return;
  if(!ckLastWeekFull()){toast('上周未全勤，暂无盲盒','err');return}
  if(ckBlindIsThisWeek()){toast('本周盲盒已抽过','err');return}
  if(sessionRole==='kid'){
    if(!getSyncToken()){ /* 无同步令牌：结果上不了云 → 明确阻止，绝不假成功 */
      toast('本设备未配置同步令牌，抽盲盒结果无法同步给家长','err');
      ckTokOpen();
      return;
    }
    /* 关键：家长端配置的盲盒奖池在账本 ckBlindPool 里，孩子端必须抽之前先拉一次最新账本。
       之前直接读本机 ad（首屏还没拉回来时 ad=null 甚至直接落到默认 5/10/20），
       家长改了奖池孩子仍抽到默认选项与描述语。 */
    ckBlindBusy=true;
    return syncPull(currentUser).then(function(data){
      ckBlindBusy=false;
      if(data){
        /* 云端/本机缓存暂无奖池而内存里已有（如同一设备刚从家长端切来）→ 保留内存奖池 */
        if(!(data.ckBlindPool&&data.ckBlindPool.length)&&ad&&ad.ckBlindPool&&ad.ckBlindPool.length)data.ckBlindPool=ad.ckBlindPool;
        ad=data;
      }
      if(!ckLastWeekFull()){toast('上周未全勤，暂无盲盒','err');return}
      if(ckBlindIsThisWeek()){toast('本周盲盒已抽过','err');ckShow();return}
      ckBlindboxDraw();
    }).catch(function(){ckBlindBusy=false;toast('网络异常，请稍后重试','err')});
  }
  ckBlindboxDraw();
}
function ckBlindboxDraw(){ // 按当前 ad 里的奖池随机抽取并落账（家长/孩子共用）
  var w=ckWeekTag();
  var pool=ckBlindPool(),pick=pool[Math.floor(Math.random()*pool.length)];
  var pts=parseInt(pick.p,10)||0;
  if(pts<=0){toast('盲盒奖励未配置有效分值','err');return}
  var nm=pick.n||('+'+pts+' 分');
  var now=Date.now();
  if(sessionRole==='kid'){
    /* 孩子端抽中后【当场入账】：写打卡桶 _blind（兼容旧版/兜底）+ 直接写账本流水并上云。
       之前只写 _blind、等家长端打开才兑现 → 家长端一打开就是 +分，孩子端还是旧分数，双端必然差这几分。 */
    if(!getSyncToken()){toast('本设备未配置同步令牌，抽盲盒结果无法同步给家长','err');ckTokOpen();return}
    var b=ckBucket();
    b._blind={week:w,name:nm,pts:pts,at:now};
    ckSaveBucket(b);
    var ridK='ckb_'+w+'_'+now; /* 与家长端兑现用同一个 id（含时间戳）：两端合并按 id 去重，绝不会重复给分 */
    var led=ad||ld();
    led.records=led.records||[];
    var hasK=false;
    for(var ki=0;ki<led.records.length;ki++){if(led.records[ki]&&led.records[ki].id===ridK){hasK=true;break}}
    if(!hasK){
      led.records.push({id:ridK,date:today(),timestamp:now,type:'up',itemId:'ck_blindbox',name:nm,category:'打卡',score:pts,note:'上周全勤盲盒（孩子端自己抽中）'});
    }
    led.ckBlindWeek=w;
    led.ckBlindAt=now;
    ad=led;
    sdKid(led);          /* 孩子端专用保存：落本机 + 重算总分（不走 sd 的只读守卫） */
    markCkPending();
    try{renderAll(ad)}catch(e){}
    ckShow();            /* 立即刷新：这一屏就能看到自己的分数变了 */
    ckSyncPush();        /* 打卡桶 _blind 走打卡通道（自带 60 秒重试，家长端兜底兑现用） */
    syncPush(led,true).then(function(ok){ /* 账本通道：成功即双端都能拉到；失败保持待推标记，下次拉取/联网自动补推 */
      if(!ok){
        toast('抽到「'+nm+'」！但同步失败：'+(syncErr||'网络异常')+'（本机已到账，会自动重试）','err');
        if(/HTTP (401|403)/.test(syncErr))ckTokOpen();
        return;
      }
      toast('🎁 抽到「'+nm+'」！已到账 +'+pts+' 分','ok');
      ckConfirmBlindLater(pts,now); /* 后台静默复核：只用于补推，不再用它否定已经成功的推送 */
    });
    return;
  }
  ad.records.push({id:'ckb_'+w+'_'+now,date:today(),timestamp:now,type:'up',itemId:'ck_blindbox',name:nm,category:'打卡',score:pts,note:'上周全勤盲盒（'+nm+'）'});
  ad.ckBlindWeek=w;
  ad.ckBlindAt=now;
  sd(ad);
  render();ckShow();
  toast('🎁 抽到「'+nm+'」！','ok');
}
function ckMotivate(){ // 正向激励徽章：连续打卡天数 + 本周完成天数
  var st=ckStreak(),wk=ckWeekDone();
  if(!st&&!wk)return '';
  return '<div class="ck-motivate">🔥 已连续打卡 <b>'+st+'</b> 天 · 本周完成 <b>'+wk+'</b> 天</div>';
}
function ckAddDays(ds,n){var d=new Date(ds+'T00:00:00');d.setDate(d.getDate()+n);return ckFmtD(d)}
function ckStateKey(ds){ // 周末任务两天共用状态（以周六为锚）：周六完成→周日同显已完成，且只加一次分
  var d=new Date(ds+'T00:00:00');
  if(d.getDay()===0){d.setDate(d.getDate()-1);return ckFmtD(d)}
  return ds;
}
function ckKeyFor(ds,t){ // 仅周末任务共用周末状态键（周六为锚：任一天完成即算周末完成）；其余任务按各自日期独立计
  var wk=(t.recur&&t.recur.type==='weekend')||t.type==='weekend';
  return wk?ckStateKey(ds):ds;
}
var CK_GRACE_DAYS=2; // 可补做窗口：今天 + 昨天 + 前天都能补做，得分与当天一致；必打卡扣分在任务日 24 点后即扣，补做后自动冲抵
/* 必打卡扣分生效起点（硬保护）：早于该日期的任务一律不结算、不补扣、不改历史数据。
   规则/配置再怎么改，也不会回头动这里之前的日子。 */
var CK_PEN_START='2026-12-08';
function ckEditable(ds){ return !!ds&&ds>=ckAddDays(today(),-CK_GRACE_DAYS) }
// —— 状态：{[date]:{[taskId]:{c:孩子已申请,d:家长确认完成,r:已加分,t:最后操作时间}}}（date=状态键，周末任务以周六为锚）——
var ckDate=today(),ckPullAt=0;
function ckBucket(){try{return JSON.parse(localStorage.getItem('sp_ck__'+currentUser))||{}}catch(e){return {}}}
function ckSaveBucket(b){try{localStorage.setItem('sp_ck__'+currentUser,JSON.stringify(b))}catch(e){}}
function ckRetiredUnion(){ /* 合并"已删任务快照"（按 id 去重，先出现的为准）：历史加分/原任务名靠它找回 */
  var out=[],seen={},i,j,s;
  for(j=0;j<arguments.length;j++){
    var arr=arguments[j]||[];
    for(i=0;i<arr.length;i++){s=arr[i];if(s&&s.id&&!seen[s.id]){seen[s.id]=1;out.push(s)}}
  }
  return out;
}
function ckMergeAll(a,b,mode){ // 双端合并：d/r 逐字段取大（完成/加分只进不退）；c（申请）以最后操作时间较新者为准；_cfg/_blind 是顶层标记，不当日期遍历。mode='pull' 时任务配置以云端为准
  var out={},ds,tid;
  for(ds in a)if(ds!=='_cfg'&&ds!=='_blind')out[ds]=a[ds];
  for(ds in b){
    if(ds==='_cfg'||ds==='_blind')continue; /* _blind 是盲盒抽取结果，按 at 整块取新，不能当日期逐字段拆（否则 pts/at 被改写成对象） */
    if(!out[ds]){out[ds]=b[ds];continue}
    for(tid in b[ds]){
      var x=out[ds][tid],y=b[ds][tid];
      if(!x){out[ds][tid]=y;continue}
      var nb=((y.t||0)>=(x.t||0))?y:x; // c 取较新操作的一侧；d/r/m 仍取大，防止旧申请覆盖已确认状态
      var mx=Math.max(x.m||0,y.m||0), xx=Math.max(x.x||0,y.x||0);
      /* x=豁免（家长已删除该扣分，只进不退）：有豁免时 m 必须归 0。
         否则 max(m) 让 m=1 永远合并不回来，ckMustSweep 每次都要把 m 清 0 并改 t → 无限推送循环
         （实测 12-16 14:04 起云端每 6 秒一次 ck-sync，只改 t）。 */
      out[ds][tid]={c:nb.c||0,d:Math.max(x.d||0,y.d||0),r:Math.max(x.r||0,y.r||0),m:xx?0:mx,x:xx,dd:nb.dd||0,t:Math.max(x.t||0,y.t||0)}; /* dd 随较新侧（实际完成日）；x=家长已删除该扣分（豁免）标记，只进不退 */
    }
  }
  var ca=a?a._cfg:null,cb=b?b._cfg:null;
  if(mode==='pull'){
    /* 拉取时以【云端配置为准】：本机只要没有"还没推出去的任务改动"，就直接采用云端任务列表。
       以前一律比 t 取大，导致新设备一打开「管理任务」就写了个 t=当前时间 的本机默认配置，
       之后永远压住云端配置 → 两端任务列表永久分叉（2026-12-08 用户报的"任务不同步"）。
       只有本机确有未上云的改动（dirty）且不比云端旧时，才保留本机。 */
    var keepLocal=!!(ca&&ckCfgDirty()&&(ca.t||0)>=(cb?cb.t||0:0));
    if(cb&&!keepLocal){
      out._cfg=cb;
      /* 采用云端配置时把本地独有的 retired 快照并进去：已删任务的原名/原分靠它找回历史记录 */
      var uni=ckRetiredUnion(cb.retired,ca&&ca.retired);
      if(uni.length)out._cfg.retired=uni;
    }else if(ca)out._cfg=ca;
  }else{
    if(ca&&(!cb||((ca.t||0)>=(cb.t||0))))out._cfg=ca;
    else if(cb)out._cfg=cb;
  }
  var ba=a?a._blind:null,bb=b?b._blind:null; /* 盲盒标记：整块取 at 较新的一侧 */
  if(ba&&(!bb||((ba.at||0)>=(bb.at||0))))out._blind=ba;
  else if(bb)out._blind=bb;
  return out;
}
function ckSweepStale(){ // 孩子申请（待家长确认）超过 24 小时未确认 → 自动重置回初始状态，可重新申请
  var b=ckBucket(),changed=false,now=Date.now();
  for(var ds in b){
    if(ds==='_cfg'||ds==='_blind')continue;
    var day=b[ds];
    for(var id in day){
      if(id==='_bonus')continue;
      var st=day[id];
      if(st&&st.c&&!st.d&&(now-(st.t||0))>=86400000){
        day[id]={c:0,d:0,r:st.r||0,m:st.m||0,x:st.x||0,dd:st.dd||0,t:now};changed=true;
      }
    }
  }
  if(changed){ckSaveBucket(b);ckQueue();}
}
// —— 云同步（sync-checkin.json，双端可推；未配置 token 时静默跳过）——
var GH_CK_API='https://api.github.com/repos/'+GH_REPO+'/contents/sync-checkin.json';
var CK_PENDING_KEY='sp_ck_sync_pending';
var ckSyncSHA='',ckSyncTimer=null,ckSyncBusy=false,ckSyncErr='',ckCloudCnt=-1,ckSyncPromise=null,ckLastPushSHA='';
function ckDateKeys(o){var n=0,k;if(!o||typeof o!=='object')return 0;for(k in o)if(k!=='_cfg'&&k!=='_blind')n++;return n}
function markCkPending(){try{localStorage.setItem(CK_PENDING_KEY,'1')}catch(e){}}
function clearCkPending(){try{localStorage.removeItem(CK_PENDING_KEY)}catch(e){}}
function hasCkPending(){try{return localStorage.getItem(CK_PENDING_KEY)==='1'}catch(e){return false}}
/* 任务配置的"未上云"标记：只有它存在时，拉取才允许用本机配置压住云端配置；推成功后清除 */
var CK_CFG_DIRTY='sp_ck_cfg_dirty';
function markCkCfgDirty(){try{localStorage.setItem(CK_CFG_DIRTY,'1')}catch(e){}}
function clearCkCfgDirty(){try{localStorage.removeItem(CK_CFG_DIRTY)}catch(e){}}
function ckCfgDirty(){try{return localStorage.getItem(CK_CFG_DIRTY)==='1'}catch(e){return false}}
function ckQueue(){ // 状态变更防抖上云（4 秒）
  if(!currentUser||!getSyncToken())return;
  markCkPending();
  if(ckSyncTimer)clearTimeout(ckSyncTimer);
  ckSyncTimer=setTimeout(ckSyncPush,4000);
}
function ckSyncPush(){ // 返回 Promise<boolean>：推成功 true；无 token/未待推/失败 false
  /* 已在推送中：返回同一个进行中的 Promise，不能直接 false —— ckShow 触发的推送会抢在前面，
     调用方（如孩子端抽盲盒）就会拿到假的「同步失败」 */
  if(ckSyncTimer){clearTimeout(ckSyncTimer);ckSyncTimer=null}
  if(ckSyncBusy)return ckSyncPromise||Promise.resolve(false);
  if(!hasCkPending()||!currentUser||!getSyncToken())return Promise.resolve(false);
  ckSyncBusy=true;ckSyncErr='';
  ckSyncPromise=syncChannelPush({
    api:GH_CK_API, msg:'ck-sync:'+currentUser, maxRetry:3,
    local:function(){return ckBucket()},
    merge:function(local,remoteAll){
      var remote=remoteAll[currentUser]||{};
      var merged=ckMergeAll(local,remote); // 只进不退合并，不覆盖
      ckSaveBucket(merged);
      var all={};for(var k in remoteAll)all[k]=remoteAll[k];
      all[currentUser]=merged;
      return {all:all,merged:merged};
    }
  }).then(function(res){
    ckSyncBusy=false;ckSyncPromise=null;
    ckLastPushSHA=(res&&res.sha)||'';
    if(res.ok){ckSyncErr='';clearCkPending();clearCkCfgDirty();ckCloudCnt=ckDateKeys(res.merged)}
    else{markCkPending();ckSyncErr=res.code?('同步失败（HTTP '+res.code+(res.msg?'：'+res.msg:'')+'）'):'网络异常，稍后自动重试'}
    if(curTab==='checkin')ckShow();
    return !!res.ok;
  });
  if(curTab==='checkin')ckShow(); /* 刷新放到 Promise 建好之后：刷新触发的推送会复用这个 Promise */
  return ckSyncPromise;
}
function ckSyncPull(cb){ // 进打卡页拉取：合并云端申请/完成状态后刷新；cb=合并完成后的回调（必打卡结算挂在此处，避免本地缺孩子端申请状态被误扣）
  if(!currentUser)return;
  if(!getSyncToken()){if(cb)cb();return} // 未配置同步：本地即全部真相，立即回调
  fetch(GH_CK_API+'?t='+Date.now(),{cache:'no-store',headers:{'Authorization':'token '+getSyncToken()}})
    .then(function(r){
      if(!r.ok){ckSyncErr='拉取失败（HTTP '+r.status+'）';if(cb)cb();if(hasCkPending())ckSyncPush();else if(curTab==='checkin')ckShow();return}
      return r.json().then(function(meta){
        ckSyncSHA=meta.sha||'';
        if(!meta.content){ckCloudCnt=0;if(cb)cb();if(hasCkPending())ckSyncPush();return}
        var all={};try{all=JSON.parse(b64ToUtf8(meta.content))}catch(e){}
        ckCloudCnt=ckDateKeys(all[currentUser]);
        var remote=(all[currentUser]||{});
        var merged=ckMergeAll(ckBucket(),remote,'pull'); /* 任务配置以云端为准（本机有未推改动时除外） */
        ckSaveBucket(merged);
        if(remote._cfg&&merged._cfg===remote._cfg)clearCkCfgDirty(); /* 已采用云端配置 → 本机不再有"待推配置" */
        ckSyncErr='';
        if(cb)cb(); // 合并完成后先回调（此时孩子端申请/完成状态已在本地，结算不会误判）
        if(hasCkPending())ckSyncPush();
        if(curTab==='checkin')ckShow();
      });
    })
    .catch(function(){ckSyncErr='网络异常，稍后自动重试';if(cb)cb();if(curTab==='checkin')ckShow()});
}
window.addEventListener('online',function(){if(hasCkPending())ckSyncPush()});
setInterval(function(){if(hasCkPending()&&!ckSyncBusy)ckSyncPush()},60000); // 网络不稳：待同步内容每分钟自动补推
document.addEventListener('visibilitychange',function(){ // 切回页面/切换设备查看时立即对齐最新状态
  if(document.hidden)return;
  if(hasCkPending()&&!ckSyncBusy)ckSyncPush();
  if(curTab==='checkin'){ckPullAt=0;ckShow()}
});
// —— 操作 ——
// —— 打卡鼓励短句：孩子端点「我已完成」后，按任务与真实打卡数据随机弹出一句（39 句定稿，不新增同步字段）——
var CK_CHEER_MS=2500;
var ckCheerTimer=null,ckCheerRecent=[];
function ckCheerWeek(ds){ // ds 所在自然周（周一~周日）
  var d=new Date(ds+'T00:00:00'),off=(d.getDay()+6)%7;
  d.setDate(d.getDate()-off);
  var s=ckFmtD(d);
  return {s:s,e:ckAddDays(s,6)};
}
function ckCheerHas(b,k,id){var st=b[k]&&b[k][id];return !!(st&&(st.c||st.d))} // 孩子已申请或家长已确认，都算孩子做了
function ckCheerStats(viewDate,id){
  var t=ckTaskById(id)||{name:''},b=ckBucket(),td=today(),week=ckCheerWeek(td);
  var N=0,total=0,k;
  for(k in b){
    if(k==='_cfg'||k==='_blind')continue;
    if(ckCheerHas(b,k,id)){total++;if(k>=week.s&&k<=week.e)N++}
  }
  /* 连续天数：从查看日期往前逐日看该任务是否完成；同一状态键只计一天（周末任务两天共用一个键） */
  var K=0,seen={},step=viewDate;
  for(var i=0;i<400;i++){
    var kk=ckKeyFor(step,t);
    if(seen[kk]){step=ckAddDays(step,-1);continue}
    seen[kk]=1;
    if(ckCheerHas(b,kk,id)){K++;step=ckAddDays(step,-1)}
    else break;
  }
  var tasks=ckTasksFor(viewDate),done=0;
  for(var j=0;j<tasks.length;j++){var tt=tasks[j];if(ckCheerHas(b,ckKeyFor(viewDate,tt),tt.id))done++}
  var subj=(t.subj&&CK_SUBJ[t.subj])?CK_SUBJ[t.subj].n:'';
  var wd=new Date(td+'T00:00:00').getDay();
  return {
    task:t.name||'这项任务',subj:subj,subjKey:t.subj||'other',min:t.min||0,
    N:N,K:K,total:total,
    done:done,totalT:tasks.length,left:Math.max(0,tasks.length-done),
    today:viewDate===td,hour:new Date().getHours(),weekend:(wd===0||wd===6)
  };
}
var CK_CHEER_TPL=[ // kind=num 表示含真实数字，挑选时优先
  /* 一、本周次数型 */
  {id:'n1',num:1,ok:function(c){return c.N>=2},f:function(c){return '本周「'+c.task+'」已经完成 '+c.N+' 次了，也太厉害了吧！'}},
  {id:'n2',num:1,ok:function(c){return c.N>=2},f:function(c){return '「'+c.task+'」这周第 '+c.N+' 次打卡——你好像真的把它变成习惯了。'}},
  {id:'n3',num:1,ok:function(c){return c.N>=3},f:function(c){return '数了数，这是你这周第 '+c.N+' 次完成「'+c.task+'」，稳定得有点让人佩服。'}},
  {id:'n4',num:1,ok:function(c){return c.N>=2},f:function(c){return '又拿下一次「'+c.task+'」，这周已经 '+c.N+' 次，悄悄变强的感觉怎么样？'}},
  {id:'n5',num:1,ok:function(c){return c.N>=1},f:function(c){return '「'+c.task+'」× '+c.N+'！这个数字，是你一次次点出来的。'}},
  {id:'n6',num:1,ok:function(c){return c.N>=1},f:function(c){return '第 '+c.N+' 次完成「'+c.task+'」，别人还在说“明天开始”，你已经在路上了。'}},
  /* 二、连续坚持型 */
  {id:'k7',num:1,ok:function(c){return c.K>=2},f:function(c){return '连续 '+c.K+' 天完成「'+c.task+'」，这份坚持比加分还珍贵。'}},
  {id:'k8',num:1,ok:function(c){return c.K>=2&&c.today},f:function(c){return '今天也没有断掉「'+c.task+'」，已经连着 '+c.K+' 天啦。'}},
  {id:'k9',num:1,ok:function(c){return c.K>=3},f:function(c){return '连着 '+c.K+' 天了，习惯正在悄悄长出来，别停呀。'}},
  {id:'k10',num:1,ok:function(c){return c.K>=2},f:function(c){return '「'+c.task+'」连续 '+c.K+' 天打卡！嘴上不说，行动倒是很诚实嘛。'}},
  {id:'k11',num:1,ok:function(c){return c.K>=2},f:function(c){return '第 '+c.K+' 天坚持「'+c.task+'」——最难的不是开始，是像你这样一直没放弃。'}},
  {id:'k12',num:1,ok:function(c){return c.K>=3},f:function(c){return '连续 '+c.K+' 天，你已经把「'+c.task+'」从“任务”做成了“日常”。'}},
  /* 三、今日进度型 */
  {id:'p13',num:1,ok:function(c){return c.today&&c.left>=1&&c.done>=1},f:function(c){return '今天第 '+c.done+' 项任务搞定！离全部完成只差 '+c.left+' 项了。'}},
  {id:'p14',num:1,ok:function(c){return c.today&&c.left>=1&&c.done>=2},f:function(c){return '今天已经拿下 '+c.done+' 项，状态在线哦。'}},
  {id:'p15',num:1,ok:function(c){return c.today&&c.left>=1},f:function(c){return '这一项完成，今天的清单又短了一截，剩下的 '+c.left+' 项慢慢来。'}},
  {id:'p16',num:1,ok:function(c){return c.today&&c.totalT>=1&&c.left===0},f:function(c){return '今天 '+c.totalT+' 项任务全部完成，收工！给自己鼓个掌吧。'}},
  {id:'p17',num:1,ok:function(c){return c.today&&c.left>=1},f:function(c){return '「'+c.task+'」完成，今天还剩 '+c.left+' 项——不着急，一件一件来。'}},
  /* 四、任务 / 学科专属感 */
  {id:'t18',num:0,ok:function(c){return c.today&&!!c.subj&&c.subjKey!=='other'},f:function(c){return c.subj+'任务「'+c.task+'」拿下，今天脑子转得挺快嘛。'}},
  {id:'t19',num:1,ok:function(c){return c.min>0},f:function(c){return '专注 '+c.min+' 分钟的「'+c.task+'」结束，这份耐心值得记一功。'}},
  {id:'t20',num:0,ok:function(){return true},f:function(c){return '搞定「'+c.task+'」！这个任务以后可以进你的“擅长清单”了。'}},
  {id:'t21',num:0,ok:function(){return true},f:function(c){return '「'+c.task+'」+1，小任务也能攒出大进步。'}},
  {id:'t22',num:0,ok:function(){return true},f:function(c){return '每次做「'+c.task+'」都这么认真，这点真的很难得。'}},
  {id:'t23',num:0,ok:function(){return true},f:function(c){return '「'+c.task+'」完成 ✅ 今天的你，比昨天又多会了一点点。'}},
  /* 五、幽默 / 夸张型 */
  {id:'h24',num:0,ok:function(){return true},f:function(c){return '叮！检测到「'+c.task+'」已完成，认真值 +1。'}},
  {id:'h25',num:0,ok:function(){return true},f:function(c){return '你完成「'+c.task+'」的速度，比我转早餐转盘还快。'}},
  {id:'h26',num:0,ok:function(c){return c.today},f:function(c){return '今日「'+c.task+'」已拿下，谁是这个家最自律的小孩？我不说。'}},
  {id:'h27',num:0,ok:function(){return true},f:function(c){return '「'+c.task+'」完成，连我都想给你鼓掌——虽然我没有手。'}},
  {id:'h28',num:0,ok:function(){return true},f:function(c){return '又一个任务倒下了：「'+c.task+'」，已确认击败。'}},
  {id:'h29',num:0,ok:function(){return true},f:function(c){return '这么认真地完成「'+c.task+'」，奖励你一句：今天你超酷的。'}},
  /* 六、互动提问 / 成长型 */
  {id:'q30',num:0,ok:function(){return true},f:function(c){return '完成「'+c.task+'」的感觉怎么样？是不是比开始之前轻松多了？'}},
  {id:'q31',num:1,ok:function(c){return c.N>=1},f:function(c){return '这周「'+c.task+'」已经 '+c.N+' 次了，下周要不要试试挑战 '+(c.N+1)+' 次？'}},
  {id:'q32',num:0,ok:function(){return true},f:function(c){return '做完「'+c.task+'」啦，今天最想为自己骄傲的一件小事是什么？'}},
  {id:'q33',num:0,ok:function(){return true},f:function(c){return '如果给这次「'+c.task+'」打分，你给自己几颗星？'}},
  {id:'q34',num:1,ok:function(c){return c.total>=2},f:function(c){return '累计完成「'+c.task+'」'+c.total+' 次了，这个数字还在往上长。'}},
  {id:'q35',num:0,ok:function(c){return c.total===1},f:function(c){return '第一次完成「'+c.task+'」？记住这一刻，好的开始已经出现了。'}},
  {id:'q36',num:1,ok:function(c){return c.total>=2},f:function(c){return '累计 '+c.total+' 次「'+c.task+'」，坚持这件事，你做得明明白白。'}},
  /* 七、时间场景型 */
  {id:'w37',num:0,ok:function(c){return c.today&&c.hour<11},f:function(c){return '这么早就把「'+c.task+'」完成了，今天开头很漂亮。'}},
  {id:'w38',num:0,ok:function(c){return c.today&&c.hour>=19},f:function(c){return '晚上还记得「'+c.task+'」，忙了一天也没忘，真靠谱。'}},
  {id:'w39',num:0,ok:function(c){return c.today&&c.weekend},f:function(c){return '周末还在完成「'+c.task+'」，难怪你越来越厉害。'}}
];
function ckCheerPick(st){
  var all=[],i,x;
  for(i=0;i<CK_CHEER_TPL.length;i++){x=CK_CHEER_TPL[i];if(x.ok(st))all.push(x)}
  var pool=all.filter(function(o){return ckCheerRecent.indexOf(o.id)<0}); // 不连着重复最近 4 句
  if(!pool.length)pool=all;
  var np=pool.filter(function(o){return o.num}); // 有真实数字时优先展示
  if(np.length&&Math.random()<0.7)pool=np;
  var p=pool[Math.min(pool.length-1,Math.floor(Math.random()*pool.length))]||CK_CHEER_TPL[0];
  ckCheerRecent.push(p.id);
  if(ckCheerRecent.length>4)ckCheerRecent.shift();
  return p.f(st);
}
function ckCheerShow(st){
  var el=document.getElementById('ckCheer'),tx=document.getElementById('ckCheerTx');
  if(!el||!tx)return;
  var msg='';try{msg=ckCheerPick(st)}catch(e){}
  if(!msg)return;
  tx.textContent=msg;
  el.classList.remove('show');
  void el.offsetWidth; // 连续点击时重启动画
  el.classList.add('show');
  if(ckCheerTimer)clearTimeout(ckCheerTimer);
  ckCheerTimer=setTimeout(function(){el.classList.remove('show');ckCheerTimer=null},CK_CHEER_MS);
}
function ckClaim(ds,id){ // 孩子端：我已完成（=申请，不计完成，待家长确认）
  if(sessionRole!=='kid')return;
  if(!ckEditable(ckDate)){toast('只能补做今天和前两天的任务','err');return}
  if(!getSyncToken()){toast('本设备未配置同步令牌，申请无法同步给家长','err');ckTokOpen();return}
  var b=ckBucket(),st=(b[ds]&&b[ds][id])||{};
  if(st.d)return;
  b[ds]=b[ds]||{};b[ds][id]={c:1,d:0,r:st.r||0,dd:today(),t:Date.now()}; /* dd=实际申请日：周末任务两天共用状态，加分记实际完成日 */
  ckSaveBucket(b);ckQueue();ckShow();
  ckCheerShow(ckCheerStats(ckDate,id)); // 按任务与真实打卡数据弹一句鼓励（2.5 秒自动收起）
}
function ckConfirm(ds,id){ // 家长端：确认完成（可不经孩子申请直接确认）→ 完成 + 发放原分值（今天/昨天同权）
  if(sessionRole!=='parent')return;
  if(!ckEditable(ckDate)){toast('只能确认今天和前两天的任务（更早请用补卡）','err');return}
  var b=ckBucket(),st=(b[ds]&&b[ds][id])||{};
  if(st.d)return;
  b[ds]=b[ds]||{};b[ds][id]={c:st.c||0,d:1,r:1,dd:st.dd||today(),t:Date.now()}; /* dd 沿用孩子申请日（直接确认则为确认日） */
  ckSaveBucket(b);ckQueue();
  if(!st.r)ckAward(ds,id); // r 标记防重：同日期同任务只加一次分（加分后不随状态回退）
  ckClearPenalty(ds,id); // 本次补做该任务：撤销它当日的必打卡扣分（补做不该等于白扣）
  ckMustBonus(ckDate); // 当日必打卡全部完成 → 额外 +10
  ckDayBonus(ckDate); // 当日全部完成 → 额外 +20 全勤奖励
  ckShow();render();
}
function ckAward(ds,id){ // 加分：ck_reward 系统流水（删除入口已拦截），计入总分；分值按任务配置（默认 5）
  /* 流水日期：补做昨天/前天的任务记在「任务所属日」(ds)，不进今天/补做当天的账；
     周末任务周三补做前可在周六或周日完成，若实际完成日仍属同一次周末任务则记实际完成日（dd），不在周末内则归周六 */
  var t=ckTaskById(id);if(!t)return;
  var bs=ckBucket(),bd=bs[ds]||{},st=bd[id]||{},rd=(st.dd&&ckKeyFor(st.dd,t)===ds)?st.dd:ds;
  var pts=t.pt||CK_PT,rid='ck_'+ds+'_'+id,has=false;
  for(var i=0;i<ad.records.length;i++){if(ad.records[i].id===rid){has=true;break}}
  if(has)return; // 账本已有该流水：防重复加分（兜底）
  ad.records.push({id:rid,date:rd,timestamp:Date.now(),type:'up',itemId:'ck_reward',name:t.name+'（打卡）',category:'打卡',score:pts,note:'每日打卡·家长确认'});
  ad.totalPoints+=pts;
  sd(ad);
  toast('已完成「'+t.name+'」，+'+pts+' 分','ok');
}
function ckFixAwardDates(){ // 自愈：打卡加分流水的日期归到「任务所属日」（id 里的日期），修掉早期按"实际确认日"记账把补做积分挪到今天的问题；周末任务在同一周末内完成的保留实际完成日
  if(sessionRole!=='parent'||!ad||!ad.records)return 0; /* 孩子端不落库：改了也存不下来，会每次进页面重复执行 */
  var n=0;
  for(var i=0;i<ad.records.length;i++){
    var r=ad.records[i];
    if(!r||r.itemId!=='ck_reward')continue;
    var mt=/^ck_(\d{4}-\d{2}-\d{2})_([\s\S]+)$/.exec(String(r.id||''));
    if(!mt)continue;
    var ds=mt[1];
    if(r.date===ds)continue;
    var t=ckTaskById(mt[2]);
    if(t&&r.date&&ckKeyFor(r.date,t)===ds)continue; /* 周末任务：完成日在同一周末（周六/周日）→ 保留完成日 */
    r.date=ds;n++;
  }
  if(n)sd(ad);
  return n;
}
function ckPenRid(ds,id){return 'ckm_'+ds+'_'+id}
function ckClearPenalty(ds,id){ // 任务补做成功后撤销该日的必打卡扣分：任务已完成，扣分不成立（否则「补做」等于白扣）
  if(sessionRole!=='parent'||!ad||!ad.records)return 0;
  var rid=ckPenRid(ds,id),back=0;
  for(var i=ad.records.length-1;i>=0;i--){
    var r=ad.records[i];
    if(r&&r.id===rid){back+=(r.score||0);ad.records.splice(i,1)}
  }
  if(!back)return 0;
  ad.del=ad.del||{};ad.del['r:'+rid]=Date.now(); /* 墓碑：防云端旧副本把扣分洗回来 */
  ad.totalPoints=(ad.totalPoints||0)-back; /* back 为负 → 等于把扣掉的分加回 */
  sd(ad);
  return back;
}
function ckPenaltyExempt(rid){ // 删除某条必打卡扣分后的收尾：清「已扣」标记 + 写豁免标记 x=1，自动结算不再补扣、界面不再显示已扣
  var mt=/^ckm_(\d{4}-\d{2}-\d{2})_(.+)$/.exec(String(rid||''));
  if(!mt)return;
  var ds=mt[1],id=mt[2],b=ckBucket(),hit=false;
  for(var k in b){
    if(k==='_cfg'||k==='_blind')continue;
    var day=b[k];if(!day||!day[id])continue;
    if(k!==ds&&k!==ckStateKey(ds))continue; /* 只处理与这条扣分同源的日期键（周末任务的状态键为周六锚） */
    var st=day[id];
    day[id]={c:st.c||0,d:st.d||0,r:st.r||0,m:0,x:1,dd:st.dd||0,mk:st.mk,t:Date.now()};
    hit=true;
  }
  if(!hit){ // 没有状态键（极少见）：直接写豁免标记，保证不会凭空再扣
    b[ds]=b[ds]||{};
    var s0=b[ds][id]||{};
    b[ds][id]={c:s0.c||0,d:s0.d||0,r:s0.r||0,m:0,x:1,dd:s0.dd||0,mk:s0.mk,t:Date.now()};
  }
  ckSaveBucket(b);ckQueue();
}
function ckDelPenalty(ds,id){ // 家长端：删除某条必打卡扣分（误扣/手动豁免）——总分加回、留墓碑、写豁免标记，之后不再自动补扣
  if(sessionRole!=='parent'||!ad||!ad.records)return;
  var rid=ckPenRid(ds,id),back=0;
  for(var i=ad.records.length-1;i>=0;i--){
    var r=ad.records[i];
    if(r&&r.id===rid){back+=(r.score||0);ad.records.splice(i,1)}
  }
  if(!back&&!(ad.del&&ad.del['r:'+rid])){toast('没有找到这条扣分记录','err');return}
  ad.del=ad.del||{};ad.del['r:'+rid]=Date.now(); /* 墓碑：云端旧副本不复活、自动结算也不补记 */
  if(back){ad.totalPoints=(ad.totalPoints||0)-back;sd(ad)} // back 为负 → 加回总分
  ckPenaltyExempt(rid);
  ckShow();render();
  toast('已删除该扣分'+(back?'，总分 +'+Math.abs(back)+' 分':''),'ok');
}
function ckPenaltyDueAt(ds,t){ // 必打卡应扣时点：任务日 24 点后（次日 00:00 起）；周末任务两天共用 → 周日 24 点后（周一 00:00 起）
  var wk=!!(t&&((t.recur&&t.recur.type==='weekend')||t.type==='weekend'));
  var due=new Date(ds+'T00:00:00');
  due.setDate(due.getDate()+(wk?2:1));
  return due.getTime();
}
function ckFixPenaltyTimes(){ /* 自愈：旧版本/提前结算写下的扣分流水，时间戳早于应扣时点 → 只把时间戳校正到应扣时点。
     不删流水、不改总分：删记录会因云端旧副本无墓碑而在下次合并时复活，导致每次进页面都「撤销 N 条」空转 */
  if(sessionRole!=='parent'||!ad||!ad.records)return 0;
  var n=0;
  for(var i=0;i<ad.records.length;i++){
    var r=ad.records[i];
    if(!r||String(r.id||'').indexOf('ckm_')!==0)continue;
    var mt=/^ckm_(\d{4}-\d{2}-\d{2})_(.+)$/.exec(String(r.id));
    if(!mt)continue;
    if(mt[1]<CK_PEN_START)continue; /* 生效起点之前的历史流水不动 */
    var due=ckPenaltyDueAt(mt[1],ckTaskById(mt[2]));
    if(due>Date.now())continue; /* 还没到应扣时点（宽限期内）：本次不动，等过了时点再校正 */
    if(!(r.timestamp<due))continue;
    r.timestamp=due;n++;
  }
  if(n)sd(ad);
  return n;
}
function ckMakeup(ds,id){ // 家长端：超过宽限期的历史任务补卡——加原分值一半（向下取整），任务标为已补卡完成（防重复补卡/确认）
  if(sessionRole!=='parent')return;
  if(ckEditable(ckDate)){toast('今天和前两天的任务请直接「确认完成」，得分与当天一致','err');return}
  var t=ckTaskById(id);if(!t)return;
  var b=ckBucket(),k=ckKeyFor(ds,t),st=(b[k]&&b[k][id])||{};
  if(st.d)return;
  var half=Math.floor((t.pt||CK_PT)/2);
  b[k]=b[k]||{};b[k][id]={c:0,d:1,r:1,mk:half,m:st.m||0,t:Date.now()};
  ckSaveBucket(b);ckQueue();
  var rid='ckmk_'+ds+'_'+id,has=false;
  for(var i=0;i<ad.records.length;i++){if(ad.records[i].id===rid){has=true;break}}
  if(!has){
    ad.records.push({id:rid,date:ds,timestamp:Date.now(),type:'up',itemId:'ck_makeup',name:t.name+'（补卡）',category:'打卡',score:half,note:'过期任务补卡，加原分值一半'});
    ad.totalPoints+=half;sd(ad);
  }
  ckClearPenalty(ds,id); // 补卡也属"任务已完成"：撤销当日必打卡扣分
  ckMustBonus(ds); // 补卡后若当日必打卡已全完成 → 补发 +10
  ckShow();
  toast('已补卡「'+t.name+'」，+'+half+' 分','ok');
}
function ckMustBonus(ds){ // 当日全部必打卡任务完成 → 额外 +10 分（ck_must_bonus 流水；每日期一次；当天无必打卡任务不发）
  var b=ckBucket();
  if(b[ds]&&b[ds]._mbonus&&b[ds]._mbonus.r)return;
  var tasks=ckTasksFor(ds),hasMust=false;
  for(var i=0;i<tasks.length;i++){
    var t=tasks[i];
    if(!t.must)continue;
    hasMust=true;
    var k=ckKeyFor(ds,t);
    if(!(b[k]&&b[k][t.id]&&b[k][t.id].d))return; // 有必打卡任务未完成 → 不发
  }
  if(!hasMust)return;
  b[ds]=b[ds]||{};b[ds]._mbonus={r:1,t:Date.now()};
  ckSaveBucket(b);ckQueue();
  var bid='ckmb_'+ds,hasB=false;
  for(var j=0;j<ad.records.length;j++){if(ad.records[j].id===bid){hasB=true;break}}
  if(!hasB){
    ad.records.push({id:bid,date:ds,timestamp:Date.now(),type:'up',itemId:'ck_must_bonus',name:'当日必打卡全部完成',category:'打卡',score:10,note:'当日所有必打卡任务完成 额外奖励 10 分'});
    ad.totalPoints+=10;
    sd(ad);
  }
  toast('当日必打卡任务全部完成，额外 +10 分！','ok');
}
function ckDayBonus(ds){ // 当日完成率 100% → 额外 +20 分（ck_bonus 系统流水不可删除；每个日期只发一次）
  var b=ckBucket();
  if(b[ds]&&b[ds]._bonus&&b[ds]._bonus.r)return;
  var tasks=ckTasksFor(ds);
  if(!tasks.length)return; // 当天无任务不发全勤
  for(var i=0;i<tasks.length;i++){var k=ckKeyFor(ds,tasks[i]);if(!(b[k]&&b[k][tasks[i].id]&&b[k][tasks[i].id].d))return}
  b[ds]=b[ds]||{};b[ds]._bonus={r:1,t:Date.now()};
  ckSaveBucket(b);ckQueue();
  var bid='ckb_'+ds,hasB=false;
  for(var j=0;j<ad.records.length;j++){if(ad.records[j].id===bid){hasB=true;break}}
  if(!hasB){
    ad.records.push({id:bid,date:ds,timestamp:Date.now(),type:'up',itemId:'ck_bonus',name:'当日打卡全部完成',category:'打卡',score:20,note:'当日完成率100% 额外奖励 20 分'});
    ad.totalPoints+=20;
    sd(ad);
  }
  toast('当日任务全部完成，额外 +20 分！','ok');
}
function ckReconcileAwards(){ // 自愈：打卡状态已确认加分、但账本流水缺失（如加分后账本推送失败被云端覆盖）→ 补回流水与总分
  if(sessionRole!=='parent'||!currentUser||!ad||!ad.records)return;
  var b=ckBucket(),changed=false,ds,id,reAdd=0,tp0=ad.totalPoints||0;
  /* —— 兑现孩子端自己抽的盲盒：孩子端只写打卡桶 _blind，家长端在这里补写账本流水（幂等）—— */
  var bm=b._blind;
  if(bm&&typeof bm.pts==='number'&&bm.pts>0){ /* 旧版合并 bug 会把 _blind 写成任务状态对象，必须挡掉 */
    /* 周码由抽取时间戳推出：孩子端自己入账用的是同一个 at，两端算出的 id 必然一致
       （孩子设备周码/时钟算错也不会落错周，更不会因为 id 不同而重复给分） */
    var bwk=bm.at?ckWeekTagOf(new Date(bm.at)):ckWeekTag();
    var bat=bm.at||Date.now();
    if(!ckBlindAwarded(bwk)&&!(bm.week&&ckBlindAwarded(bm.week))){
      ad.records.push({id:'ckb_'+bwk+'_'+bat,date:today(),timestamp:bat,type:'up',itemId:'ck_blindbox',name:bm.name||('+'+bm.pts+' 分'),category:'打卡',score:bm.pts,note:'上周全勤盲盒（孩子端抽中，家长端兑现）'});
      ad.totalPoints+=bm.pts;changed=true;reAdd++;
    }
    if(!ad.ckBlindAt||(bm.at||0)>ad.ckBlindAt){ad.ckBlindAt=bm.at||Date.now();ad.ckBlindWeek=bwk;changed=true;}
  }
  for(ds in b){
    if(ds==='_cfg'||ds==='_blind')continue;
    var day=b[ds];
    for(id in day){
      if(id==='_bonus')continue;
      var st=day[id];
      if(!(st&&st.d&&st.r))continue;
      var rid='ck_'+ds+'_'+id,has=false;
      for(var i=0;i<ad.records.length;i++){if(ad.records[i].id===rid){has=true;break}}
      if(has)continue;
      var t=ckTaskById(id);
      if(!t){ /* 任务已删除且无快照（早期数据）：按完成时的分值兜底补回，绝不因删任务丢掉历史加分 */
        var p0=(st.mk!=null)?st.mk:CK_PT;
        ad.records.push({id:rid,date:ds,timestamp:st.t||Date.now(),type:'up',itemId:'ck_reward',name:'打卡（历史任务）',category:'打卡',score:p0,note:'历史打卡补记（原任务已删除）'});
        ad.totalPoints+=p0;changed=true;reAdd++;continue;
      }
      if(st.mk!=null){ // 补卡状态：自愈补的是半分补卡流水（ckmk_），不按全分
        var mrid='ckmk_'+ds+'_'+id,mhas=false;
        for(var mi=0;mi<ad.records.length;mi++){if(ad.records[mi].id===mrid){mhas=true;break}}
        if(!mhas){ad.records.push({id:mrid,date:ds,timestamp:st.t||Date.now(),type:'up',itemId:'ck_makeup',name:t.name+'（补卡）',category:'打卡',score:st.mk,note:'过期任务补卡，加原分值一半'});ad.totalPoints+=st.mk;changed=true;reAdd++}
        continue;
      }
      var pts=t.pt||CK_PT;
      var rd2=(st.dd&&ckKeyFor(st.dd,t)===ds)?st.dd:ds; /* 与 ckAward 同口径：补做记任务所属日，周末任务记实际完成日 */
      ad.records.push({id:rid,date:rd2,timestamp:st.t||Date.now(),type:'up',itemId:'ck_reward',name:t.name+'（打卡）',category:'打卡',score:pts,note:'每日打卡·家长确认'});
      ad.totalPoints+=pts;changed=true;reAdd++;
    }
    if(day._mbonus&&day._mbonus.r){ // 必打卡档自愈
      var mbid='ckmb_'+ds,mhasB=false;
      for(var mj=0;mj<ad.records.length;mj++){if(ad.records[mj].id===mbid){mhasB=true;break}}
      if(!mhasB){
        ad.records.push({id:mbid,date:ds,timestamp:day._mbonus.t||Date.now(),type:'up',itemId:'ck_must_bonus',name:'当日必打卡全部完成',category:'打卡',score:10,note:'当日所有必打卡任务完成 额外奖励 10 分'});
        ad.totalPoints+=10;changed=true;reAdd++;
      }
    }
    if(day._bonus&&day._bonus.r){
      var bid='ckb_'+ds,hasB=false;
      for(var j=0;j<ad.records.length;j++){if(ad.records[j].id===bid){hasB=true;break}}
      if(!hasB){
        ad.records.push({id:bid,date:ds,timestamp:day._bonus.t||Date.now(),type:'up',itemId:'ck_bonus',name:'当日打卡全部完成',category:'打卡',score:20,note:'当日完成率100% 额外奖励 20 分'});
        ad.totalPoints+=20;changed=true;reAdd++;
      }
    }
  }
  if(changed){sd(ad);var gain=(ad.totalPoints||0)-tp0;toast('已补回 '+reAdd+' 条打卡积分'+(gain>0?'（+'+gain+' 分）':''),'ok');if(curTab==='checkin')ckShow();else render();}
  return reAdd;
}
// —— 渲染 ——
function ckShift(n){ // 日视图 ±1 天；最多查看今天起 7 天内
  var ds=ckAddDays(ckDate,n);
  if(ds>ckAddDays(today(),7))return;
  ckDate=ds;ckShow();
}
function ckPurgePenaltiesByName(kw){ /* 按任务名清理扣分（用户指定）：删流水 + 加回总分 + 写墓碑 + 打豁免标记，防云端旧副本复活/再自动补扣。幂等 */
  if(sessionRole!=='parent'||!ad||!ad.records||!kw)return 0;
  var b=ckBucket(),n=0;
  for(var i=ad.records.length-1;i>=0;i--){
    var r=ad.records[i];
    if(!r||(r.score||0)>=0)continue;
    var nz=function(x){return String(x||'').replace(/\s+/g,'').toUpperCase()};
    var kwN=nz(kw);
    if(nz(r.name).indexOf(kwN)<0&&nz(r.note).indexOf(kwN)<0)continue; /* 忽略空格/大小写：「S 级默写」「s级默写」都能匹配 */
    ad.records.splice(i,1);
    ad.del=ad.del||{};ad.del['r:'+r.id]=Date.now();
    var mt=/^ckm_(\d{4}-\d{2}-\d{2})_(.+)$/.exec(String(r.id));
    if(mt){
      var id=mt[2],t=ckTaskById(id),kk=t?ckKeyFor(mt[1],t):mt[1];
      var st=(b[kk]&&b[kk][id])||(b[mt[1]]&&b[mt[1]][id]);
      if(st){st.m=0;st.x=1;st.t=Date.now();b[kk]=b[kk]||{};b[kk][id]=st;}
    }
    n++;
  }
  if(!n)return 0;
  ckSaveBucket(b);ckQueue();markPendingSync();sd(ad);
  return n;
}
function ckRollbackBulkPenalties(){ /* 一次性回滚：v1.5.0 的墓碑清洗让结算回头重扫历史，批量补扣了过去的必打卡。
     这里把「今天之前」的已扣分全部撤销、加回总分，并给那些日子打永久豁免标记 x（只进不退，双端一致），
     之后无论规则怎么改都不会再自动扣这些日子。幂等。 */
  if(sessionRole!=='parent'||!ad||!ad.records)return 0;
  var b=ckBucket(),n=0;
  for(var i=ad.records.length-1;i>=0;i--){
    var r=ad.records[i];
    if(!r||String(r.id||'').indexOf('ckm_')!==0)continue;
    var mt2=/^ckm_(\d{4}-\d{2}-\d{2})_(.+)$/.exec(String(r.id));
    var ds=mt2?mt2[1]:String(r.date||''); /* 以 id 里的任务日为准（流水自带的 date 可能被旧版本写歪） */
    if(!ds||ds>=CK_PEN_START)continue; /* 只回滚生效起点之前的历史 */
    ad.records.splice(i,1);
    ad.del=ad.del||{};ad.del['r:'+r.id]=Date.now(); /* 墓碑：防云端旧副本合并回来 */
    if(mt2){
      var id=mt2[2],t=ckTaskById(id),kk=t?ckKeyFor(mt2[1],t):mt2[1];
      var st=(b[kk]&&b[kk][id])||(b[mt2[1]]&&b[mt2[1]][id]);
      if(st){st.m=0;st.x=1;st.t=Date.now();b[kk]=b[kk]||{};b[kk][id]=st;}
    }
    n++;
  }
  if(!n)return 0;
  ckSaveBucket(b);ckQueue();
  markPendingSync();sd(ad);
  return n;
}
function ckMustSweep(now){ // 必打卡结算：任务日 24 点后（次日 00:00）仍未完成即扣分；周末任务(两天共用)在周日 24 点后扣；补做后由 ckClearPenalty 冲抵；now 供测试注入
  now=now||new Date();
  if(!currentUser)return;
  var tds=ckFmtD(now);
  var tasks=ckCfg().tasks,musts=[];
  for(var i=0;i<tasks.length;i++){if(tasks[i].must)musts.push(tasks[i])}
  if(!musts.length)return;
  var isWk=function(t){return (t.recur&&t.recur.type==='weekend')||t.type==='weekend'};
  var b=ckBucket(),changed=false,anyPenalty=false;
  var scan=function(ds){
    if(ds>=tds)return; /* 今天还没过 24 点：不结算 */
    if(ds<CK_PEN_START)return; /* 生效起点之前的历史：永久冻结，不结算、不补扣、不改数据 */
    var day=ckTasksFor(ds),ids={},ti;
    for(ti=0;ti<day.length;ti++)ids[day[ti].id]=day[ti];
    for(var m=0;m<musts.length;m++){
      var t=musts[m];
      if(!ids[t.id])continue;
      if(t.ct&&ds<ckFmtD(new Date(t.ct)))continue; /* 任务创建之前的日子不追扣（新加任务不会倒扣历史） */
      if(isWk(t)&&ckFmtD(now)<ckAddDays(ds,2))continue; /* 周末任务：周六/周日当天不扣，周日 24 点后才扣 */
      var k=ckKeyFor(ds,t),st=(b[k]&&b[k][t.id])||{},rid=ckPenRid(ds,t.id);
      if(st.d||st.c)continue;
      /* 家长手动删除过这条扣分（墓碑）或已置豁免标记 → 视为豁免：永不自动补扣，并清掉「已扣」标记，界面回到可补做状态 */
      if(st.x||(ad&&ad.del&&ad.del['r:'+rid])){
        /* 豁免条目：只需清掉历史遗留的 m=1（不推进 t，避免每次扫描都判成"有改动"触发推送） */
        if(st.m){b[k]=b[k]||{};b[k][t.id]={c:st.c||0,d:st.d||0,r:st.r||0,m:0,x:1,dd:st.dd||0,mk:st.mk,t:st.t||0};changed=true}
        continue;
      }
      if(st.m){ // 已标记扣分：孩子端先结算时只写标记、不写账本流水（孩子端数据不落库），家长端补记扣分流水
        if(sessionRole==='parent'&&ad&&ad.records){
          var has0=false;
          for(var j0=0;j0<ad.records.length;j0++){if(ad.records[j0].id===rid){has0=true;break}}
          if(!has0){
            ad.records.push({id:rid,date:ds,timestamp:st.t||Date.now(),type:'down',itemId:'ck_must',name:t.name+'（必打卡未完成）',category:'打卡',score:-(t.pt||CK_PT),note:isWk(t)?'必打卡周末任务周日24点后仍未完成，自动扣分':'必打卡任务日24点后仍未完成，自动扣分'});
            ad.totalPoints-=(t.pt||CK_PT);
            markPendingSync();sd(ad); // 静默补记（后台修账，不弹提示避免每次进页面反复提醒）
          }
        }
        continue;
      }
      b[k]=b[k]||{};
      b[k][t.id]={c:st.c||0,d:0,r:st.r||0,m:1,t:Date.now()};
      changed=true;
      if(sessionRole==='parent'&&ad&&ad.records){
        var has=false;
        for(var j=0;j<ad.records.length;j++){if(ad.records[j].id===rid){has=true;break}}
        if(!has){
          ad.records.push({id:rid,date:ds,timestamp:Date.now(),type:'down',itemId:'ck_must',name:t.name+'（必打卡未完成）',category:'打卡',score:-(t.pt||CK_PT),note:isWk(t)?'必打卡周末任务周日24点后仍未完成，自动扣分':'必打卡任务日24点后仍未完成，自动扣分'});
          ad.totalPoints-=(t.pt||CK_PT);
          markPendingSync(); // 防随即 pull 用云端旧账本覆盖刚写的扣分流水
          anyPenalty=true;
        }
      }
    }
  };
  /* 当天 24 点后起算：过去 7 天主动补扫（不依赖 bucket 键存在——孩子连续多天未打卡/未开应用也能正确补扣）；
     更早且有键的历史由下方遍历兜底 */
  for(var bwd=1;bwd<=7;bwd++)scan(ckAddDays(tds,-bwd));
  for(var k2 in b){if(k2!=='_cfg'&&k2!=='_blind'&&k2<tds)scan(k2)}
  /* 周末任务兜底：bucket 可能没有周末键（孩子整周末没打卡），周一~周五主动补扫上一个周六锚键 */
  var dow=now.getDay();
  if(dow>=1&&dow<=5)scan(ckAddDays(tds,-((dow+1)%7)));
  if(changed){ckSaveBucket(b);ckQueue()}
  if(anyPenalty){sd(ad);toast('必打卡任务有超时未完成，已自动扣分','err')}
}
function ckShow(){
  var host=document.getElementById('ckList');
  if(!host||!currentUser)return;
  /* 不再在这里自动改动历史账本：清理类操作一律由服务端/显式操作完成（见 CHANGELOG v1.5.3） */
  if(ckDate>ckAddDays(today(),7))ckDate=ckAddDays(today(),7);
  /* 结算时序：必须先拉云端合并孩子端的申请/完成状态，再跑超时重置与必打卡结算——
     否则本地缺刚提交的 c/d 状态会误扣（修复"明明打卡了还被扣分"）。
     30 秒内已拉过则本地状态新鲜，直接结算。 */
  if(Date.now()-ckPullAt>30000){ckPullAt=Date.now();ckSyncPull(function(){ckSweepStale();ckMustSweep();ckReconcileAwards()})}
  else{ckSweepStale();ckMustSweep();ckReconcileAwards()}
  ckFixPenaltyTimes(); /* 旧版本遗留提前扣分：静默把时间戳校正到应扣时点（不删流水、不弹提示、幂等） */
  var fd=ckFixAwardDates(); /* 历史遗留：补做昨天/前天的任务，积分曾被记到确认当天，这里归回任务所属日 */
  if(fd>0)toast('已把 '+fd+' 条打卡积分归到任务当天日期','ok');
  var tasks=ckTasksFor(ckDate),b=ckBucket();
  var syncHtml='';
  if(!getSyncToken())syncHtml='<span class="ck-sync err" onclick="ckTokOpen()" title="点击配置同步令牌">同步未开启，点击配置令牌</span>';
  else if(ckSyncBusy)syncHtml='<span class="ck-sync">同步中…</span>';
  else if(ckSyncErr)syncHtml='<span class="ck-sync err" onclick="ckSyncPush()" title="点击立即重试">同步异常：'+escHtml(ckSyncErr)+'</span>';
  else if(hasCkPending())syncHtml='<span class="ck-sync">待同步…</span>'; // 已同步时不显示任何状态文字
  var maxD=ckAddDays(today(),7);
  var html=''; /* 日期由下方日历选择：不显示日期标题/统计行；当日完成率与完成项直接展示在日历格内 */
  if(!tasks.length){ // 全新账号：无任务，引导家长自行创建
    html+='<div class="es" style="padding:40px 16px">'+esBricks()+'<div class="et">'+(sessionRole==='parent'?'还没有打卡任务，点右上角「管理任务」创建':'家长还没有创建打卡任务哦')+'</div></div>';
    host.innerHTML=html;
    document.getElementById('ckTip').innerHTML='<span>'+(sessionRole==='kid'?'打卡任务由家长在「管理任务」中创建后，这里就会显示':'打卡任务由你自行创建：支持每天/每周/每月/轮流循环，可设学科、时长、分值与备注')+'</span>'+syncHtml
      +(sessionRole==='parent'?'<button class="ck-cfg-btn" onclick="ckCfgOpen()">管理任务</button>':'');
    return;
  }
  var i;
  html+=ckMotivate()
    +ckBadgesHtml()
    +ckCalendarHtml()
    +ckBlindboxHtml();
  for(i=0;i<tasks.length;i++){
    var t=tasks[i],k=ckKeyFor(ckDate,t),st=(b[k]&&b[k][t.id])||{};
    var sm=CK_SUBJ[t.subj]||CK_SUBJ.other;
    var note=t.zw?ckZwText(ckDate):(t.note||'');
    var bd=st.d?'#B9DDB2':(st.c?'#E8D49A':sm.bd); // 已完成绿描边 / 待确认黄描边 / 学科本色
    if(t.must)note+=(note?' · ':'')+'必打卡，24点前未完成将扣分';
    var mustPending=t.must&&!st.d&&!st.m&&!st.x; // 必打卡且未完成未扣分（也没被删除扣分豁免）：描边加重区分
    var editable=ckEditable(ckDate); // 今天与前一天：可正常操作，得分与当天一致
    var expired=!editable&&!st.d&&!st.c; // 更早的日期仍未打卡（无家长确认也无孩子申请）：过期未打卡，只能用补卡
    var penalized=!!(st.m&&!st.d&&!st.x); // 已扣分且未豁免：显示「已扣X分」，家长可点掉（补做后自动冲抵）
    var penPts=t.pt||CK_PT;
    if(penalized&&ad&&ad.records){ // 显示实际扣掉的分数（配置改过分值时以流水为准）
      for(var pi=0;pi<ad.records.length;pi++){var pr=ad.records[pi];if(pr&&pr.id===ckPenRid(k,t.id)){penPts=Math.abs(pr.score||0)||penPts;break}}
    }
    var ptChip=penalized
      ?'<span class="ck-min ck-pen"'+(sessionRole==='parent'?' onclick="ckDelPenalty(\''+k+'\',\''+t.id+'\')" title="点击删除这条必打卡扣分（总分加回，且不再自动补扣）"':' title="必打卡任务当天24点前未完成，已扣分"')+'>已扣'+penPts+'分'+(sessionRole==='parent'?' ✕':'')+'</span>'
      :'<span class="ck-min">+'+(t.pt||CK_PT)+'分</span>';
    html+='<div class="ck-item'+(mustPending?' must-pending':'')+'" style="background:'+sm.bg+';border-color:'+bd+'">'
      +'<div class="ck-i-l"><div class="ck-nm"><span class="ck-subj" style="background:'+sm.c+'">'+sm.n+'</span>'+escHtml(t.name)+(t.must?'<span class="ck-mustb">必打卡</span>':'')+(t.min?'<span class="ck-min">'+t.min+'min</span>':'')+ptChip+'</div>'
      +(note?'<div class="ck-zw">'+escHtml(note)+'</div>':'')
      +'</div>';
    if(st.d){
      html+='<div class="ck-st done">'+(st.mk!=null?'✅ 已补卡<span>+'+st.mk+' 分</span>':'✅ 已完成<span>+'+(t.pt||CK_PT)+' 分</span>')+'</div>';
    }else if(ckDate>today()){
      html+='<div class="ck-st wait">计划中</div>'; // 未来日期仅查看计划，不可操作
    }else if(sessionRole==='kid'){
      /* 昨天遗漏的任务仍可申请（得分与当天一致）；更早的日期只显示「过期未打卡」不可操作 */
      html+=st.c?'<div class="ck-st wait">⏳ 待家长确认</div>'
        :(expired?'<div class="ck-st exp">过期未打卡</div>':'<button class="ck-b" onclick="ckClaim(\''+k+'\',\''+t.id+'\')">我已完成</button>');
    }else{
      html+=expired?'<div class="ck-st exp">过期未打卡</div><button class="ck-b p" onclick="ckMakeup(\''+k+'\',\''+t.id+'\')">补卡 +'+Math.floor((t.pt||CK_PT)/2)+' 分</button>'
        :'<button class="ck-b p" onclick="ckConfirm(\''+k+'\',\''+t.id+'\')">'+(st.c?'孩子已打卡，请确认！':'确认完成')+'</button>';
    }
    html+='</div>';
  }
  host.innerHTML=html;
  var tipTxt='每日打卡完成获得相应积分，当天24点前未完成必打卡任务将扣除相应积分，补做后自动加回，补卡得一半积分。';
  document.getElementById('ckTip').innerHTML='<span>'+tipTxt+'</span>'+syncHtml
    +(sessionRole==='parent'?'<button class="ck-cfg-btn" onclick="ckCfgOpen()">管理任务</button>':'');
}
// —— 打卡任务配置（家长端）：列表 / 新增 / 编辑 / 删除 ——
function ckCfgOpen(){
  if(sessionRole!=='parent')return;
  /* 不能在打开管理页时凭空写一份"当前时间戳"的配置：那样会永久压住云端配置（任务不同步的根因）。
     没配置时 ckCfg() 已经能给出默认列表（有历史）或空列表（全新账号），只在用户真正保存时才落库。 */
  ckCfgRender();
  document.getElementById('mCkCfg').classList.add('show');
}
function ckCfgClose(){document.getElementById('mCkCfg').classList.remove('show')}
function ckCfgRender(){
  var raw=ckCfg().tasks,tasks=ckSortTasks(raw),html='<button class="ck-cfg-add" onclick="ckCfgEdit(-1)">＋ 新增任务</button>';
  for(var i=0;i<tasks.length;i++){
    var t=tasks[i],sm=CK_SUBJ[t.subj]||CK_SUBJ.other,oi=raw.indexOf(t); /* 原数组下标：编辑/删除按原始索引操作 */
    var note=t.zw?'备注：按作文三阶段计划自动显示':(t.note||'');
    if(t.must)note+=(note?' · ':'')+'必打卡，24点前未完成将扣分';
    html+='<div class="ck-cfg-row">'
      +'<div class="ck-cfg-i"><div class="ck-nm"><span class="ck-subj" style="background:'+sm.c+'">'+sm.n+'</span>'+escHtml(t.name)+(t.must?'<span class="ck-mustb">必打卡</span>':'')+(t.min?'<span class="ck-min">'+t.min+'min</span>':'')+'<span class="ck-min">+'+(t.pt||CK_PT)+'分</span></div>'
      +'<div class="ck-zw">'+escHtml(ckRecurDesc(t))+(note?' · '+escHtml(note):'')+'</div></div>'
      +'<div class="ck-cfg-btns"><button class="ck-b" onclick="ckCfgEdit('+oi+')">编辑</button><button class="ck-b d" onclick="ckCfgDel('+oi+')">删除</button></div>'
      +'</div>';
  }
  html+='<div class="ck-cfg-btns" style="margin-top:10px">'
    +'<button class="ck-b" style="flex:1" onclick="ckCfgPullCloud()">从云端同步任务</button>'
    +'<button class="ck-b" style="flex:1" onclick="ckCfgPushNow()">把本机任务上传</button></div>'
    +'<div class="ck-cfg-tip">任务配置会自动同步到所有设备（进打卡页时会拉取云端配置）。若两端不一致：本机这份是对的 → 把本机任务上传；云端那份是对的 → 从云端同步任务。历史打卡记录与积分都不受影响。</div>';
  document.getElementById('ckCfgBody').innerHTML=html;
}
function ckCfgPushNow(){ // 手动：把本机任务配置强制推到云端（覆盖云端的任务列表）
  if(sessionRole!=='parent')return;
  if(!getSyncToken()){toast('本设备未配置同步令牌','err');ckTokOpen();return}
  var b=ckBucket();
  b._cfg=b._cfg||{tasks:ckCfg().tasks,t:0};
  b._cfg.t=Date.now();b._cfg.ed=1;
  ckSaveBucket(b);
  markCkPending();markCkCfgDirty();
  ckSyncPush().then(function(ok){
    if(ok)toast('已上传：云端任务配置已更新为本机这 '+ckCfg().tasks.length+' 个任务','ok');
    else toast('上传失败：'+(ckSyncErr||'网络异常'),'err');
  });
}
function ckCfgPullCloud(){ // 手动：用云端任务配置覆盖本机（历史打卡记录/积分不动）
  if(sessionRole!=='parent')return;
  if(!getSyncToken()){toast('本设备未配置同步令牌','err');ckTokOpen();return}
  sc2('从云端同步任务','将用云端的任务列表覆盖本机任务配置。历史打卡记录和积分都不受影响。',function(){
    fetch(GH_CK_API+'?t='+Date.now(),{cache:'no-store',headers:{'Authorization':'token '+getSyncToken()}})
      .then(function(r){return r.json()})
      .then(function(meta){
        var all={};try{all=meta&&meta.content?JSON.parse(b64ToUtf8(meta.content)):{}}catch(e){all={}}
        var rc=all[currentUser]&&all[currentUser]._cfg;
        if(!rc||!rc.tasks||!rc.tasks.length){toast('云端还没有任务配置，请先在配置过任务的设备上「把本机任务上传」','err');return}
        var b=ckBucket(),old=b._cfg||{};
        b._cfg={tasks:rc.tasks,t:rc.t||0,ed:1};
        var uni=ckRetiredUnion(rc.retired,old.retired);
        if(uni.length)b._cfg.retired=uni;
        ckSaveBucket(b);clearCkCfgDirty();
        ckCfgRender();ckShow();
        toast('已按云端同步 '+rc.tasks.length+' 个任务','ok');
      })
      .catch(function(){toast('拉取失败：网络异常','err')});
  });
}
function ckCfgEdit(idx){
  var tasks=ckCfg().tasks;
  var t=idx>=0?tasks[idx]:{id:'t'+Date.now(),name:'',subj:'other',min:10,pt:CK_PT,note:'',recur:{type:'daily'}};
  var h='<div class="fg"><label class="fl">任务名称</label><input class="fi" id="ckfName" maxlength="20" value="'+escHtml(t.name)+'" placeholder="如：语文天天练"></div>'
    +'<div class="fg"><label class="fl">学科</label><select class="fi" id="ckfSubj">';
  for(var s in CK_SUBJ)h+='<option value="'+s+'"'+(t.subj===s?' selected':'')+'>'+CK_SUBJ[s].n+'</option>';
  h+='</select></div>'
    +'<div class="fg"><label class="fl">是否必打卡</label><select class="fi" id="ckfMust"><option value="0"'+(t.must?'':' selected')+'>否</option><option value="1"'+(t.must?' selected':'')+'>是</option></select></div>'
    +'<div class="fg"><label class="fl">循环方式</label><select class="fi" id="ckfType" onchange="ckCfgTypePick()">';
  var types=[['daily','每天'],['weekday','工作日（周一至五）'],['weekend','周末（周六日·共用）'],['weekly','每周（选星期）'],['monthly','每月（选几号）']];
  if((t.recur||{}).type==='rotate')types.push(['rotate','每日轮流（3 天一轮）']); // 仅旧轮流任务可见，兼容不新增
  for(var k=0;k<types.length;k++)h+='<option value="'+types[k][0]+'"'+((t.recur||{}).type===types[k][0]?' selected':'')+'>'+types[k][1]+'</option>';
  h+='</select><div id="ckfPick"></div></div>'
    +'<div class="fg" style="display:flex;gap:10px"><div style="flex:1"><label class="fl">预计时长（分钟，0=不显示）</label><input class="fi" id="ckfMin" type="number" min="0" max="600" value="'+(t.min||0)+'"></div>'
    +'<div style="flex:1"><label class="fl">分值</label><input class="fi" id="ckfPt" type="number" min="1" max="100" value="'+(t.pt||CK_PT)+'"></div></div>'
    +'<div class="fg"><label class="fl">备注（展示在任务下方的灰色文字）</label><input class="fi" id="ckfNote" maxlength="60" value="'+escHtml(t.note||'')+'" placeholder="'+(t.zw?'留空则按作文三阶段计划自动显示当日内容':'选填')+'"></div>'
    +'<div class="ck-cfg-btns" style="margin-top:14px"><button class="ck-b p" style="flex:1" onclick="ckCfgSubmit('+idx+')">保存</button><button class="ck-b" style="flex:1" onclick="ckCfgRender()">取消</button></div>';
  document.getElementById('ckCfgBody').innerHTML=h;
  ckCfgTypePick(t.recur);
}
function ckCfgTypePick(recur){ // 按循环方式渲染选择器（星期多选 / 日期多选 / 轮换位）
  recur=recur||{};
  var type=document.getElementById('ckfType').value;
  var el=document.getElementById('ckfPick');
  if(type==='daily'){el.innerHTML='<div class="ck-cfg-tip">每天都会出现在打卡列表</div>';return}
  if(type==='weekday'){el.innerHTML='<div class="ck-cfg-tip">周一至周五出现，周末不出现</div>';return}
  if(type==='weekend'){el.innerHTML='<div class="ck-cfg-tip">周六和周日出现，且两天共用打卡状态：任一天完成即算周末完成</div>';return}
  if(type==='weekly'){
    var days=(recur.days)||[],nm=['日','一','二','三','四','五','六'],vals=[0,1,2,3,4,5,6],h='<div class="ck-days">';
    for(var i=0;i<7;i++)h+='<label class="ck-day'+(days.indexOf(vals[i])>=0?' on':'')+'"><input type="checkbox" value="'+vals[i]+'"'+(days.indexOf(vals[i])>=0?' checked':'')+' onchange="this.parentNode.classList.toggle(\'on\',this.checked)">'+nm[i]+'</label>';
    el.innerHTML=h+'</div>';return;
  }
  if(type==='monthly'){
    var md=(recur.days)||[],h2='<div class="ck-days">';
    for(var d=1;d<=31;d++)h2+='<label class="ck-day'+(md.indexOf(d)>=0?' on':'')+'"><input type="checkbox" value="'+d+'"'+(md.indexOf(d)>=0?' checked':'')+' onchange="this.parentNode.classList.toggle(\'on\',this.checked)">'+d+'</label>';
    el.innerHTML=h2+'</div>';return;
  }
  var rot=(recur.rot)||0,h3='<select class="fi" id="ckfRot">';
  for(var r=0;r<3;r++)h3+='<option value="'+r+'"'+(rot===r?' selected':'')+'>轮换第 '+(r+1)+' 位</option>';
  el.innerHTML=h3+'</select><div class="ck-cfg-tip">轮换任务与其它「每日轮流」任务共用 3 天循环序列，按基准日依次出现</div>';
}
function ckCfgSubmit(idx){
  var name=document.getElementById('ckfName').value.trim();
  if(!name){toast('请填写任务名称','err');return}
  var subj=document.getElementById('ckfSubj').value;
  var type=document.getElementById('ckfType').value,recur={type:type};
  if(type==='weekly'){
    var cbs=document.querySelectorAll('#ckfPick input:checked'),days=[];
    for(var i=0;i<cbs.length;i++)days.push(parseInt(cbs[i].value,10));
    if(!days.length){toast('每周循环请至少选择一个星期','err');return}
    days.sort(function(a,b){return ((a+6)%7)-((b+6)%7)}); // 周一~周日排序
    /* 归一化：恰好勾满工作日 → 存为工作日类型；恰好勾周六+周日 → 存为周末类型（两天共用状态） */
    if(days.length===5&&days.join(',')==='1,2,3,4,5'){type='weekday';recur={type:'weekday'}}
    else if(days.length===2&&days.join(',')==='6,0'){type='weekend';recur={type:'weekend'}}
    else recur.days=days;
  }else if(type==='monthly'){
    var cbs2=document.querySelectorAll('#ckfPick input:checked'),md=[];
    for(var j=0;j<cbs2.length;j++)md.push(parseInt(cbs2[j].value,10));
    if(!md.length){toast('每月循环请至少选择一个日期','err');return}
    md.sort(function(a,b){return a-b});recur.days=md;
  }else if(type==='rotate'){
    recur.rot=parseInt(document.getElementById('ckfRot').value,10)||0;
  }
  var min=parseInt(document.getElementById('ckfMin').value,10)||0;
  var pt=parseInt(document.getElementById('ckfPt').value,10)||CK_PT;
  var note=document.getElementById('ckfNote').value.trim();
  var must=document.getElementById('ckfMust').value==='1'?1:0;
  var tasks=ckCfg().tasks;
  var t=idx>=0?tasks[idx]:{id:'t'+Date.now(),ct:Date.now()}; /* ct=任务创建时间：早于它创建的日子不追扣 */
  t.name=name;t.subj=subj;t.recur=recur;t.min=min;t.pt=pt;t.note=note;t.must=must;
  delete t.sub;delete t.type;delete t.rot;delete t.zw; // 统一为新结构
  if(!note&&idx>=0&&tasks[idx].zw)t.zw=1; // 原动态作文任务且备注留空 → 保留按计划自动显示
  if(idx>=0)tasks[idx]=t;else tasks.push(t);
  ckCfgSave(tasks);
  ckCfgRender();ckShow();
  toast('已保存，「'+name+'」已更新','ok');
}
function ckCfgDel(idx){
  var tasks=ckCfg().tasks;
  var name=tasks[idx]?tasks[idx].name:'';
  sc2('删除打卡任务','删除「'+name+'」？已完成的记录与积分都会保留，只是从今天起不再安排。',function(){
    var del=tasks[idx];
    if(del){
      var b=ckBucket();
      b._cfg=b._cfg||{};
      b._cfg.retired=b._cfg.retired||[];
      var snap={};for(var k in del)snap[k]=del[k];
      snap.retiredAt=Date.now();
      b._cfg.retired.push(snap);
      var seen={},rr=[]; /* 同 id 只保留最新一份快照 */
      for(var i=b._cfg.retired.length-1;i>=0;i--){var r0=b._cfg.retired[i];if(!r0||seen[r0.id])continue;seen[r0.id]=1;rr.unshift(r0);}
      b._cfg.retired=rr;
      ckSaveBucket(b);
    }
    tasks.splice(idx,1);ckCfgSave(tasks);ckCfgRender();ckShow();
  });
}
// —— 打卡同步令牌（孩子端无设置页签，可在打卡页直接配置）——
function ckTokOpen(){
  document.getElementById('ckTokInput').value=getSyncToken();
  document.getElementById('mCkTok').classList.add('show');
  setTimeout(function(){var i=document.getElementById('ckTokInput');i.focus();i.select()},120);
}
function ckTokClose(){document.getElementById('mCkTok').classList.remove('show')}
function ckTokSave(){
  var v=document.getElementById('ckTokInput').value.trim();
  if(!v){toast('请填写令牌','err');return}
  try{localStorage.setItem(TOKEN_KEY,v)}catch(e){}
  ckTokClose();
  if(!currentUser){ // 登录页：配好令牌后立即重新查找账本（只检测不直接登录，找到后提示输入 PIN）
    toast('令牌已保存，正在查找账本…','ok');
    if(typeof checkLoginPhone==='function')checkLoginPhone();
    return;
  }
  ckPullAt=0;
  if(typeof syncPull==='function'){
    toast('令牌已保存，正在同步数据…','ok');
    syncPull(currentUser).then(function(d){if(d&&sessionRole){ad=d;renderAll(d)}});
    if(curTab==='checkin')ckShow();
  }else{ckShow()}
  if(typeof updateSyncUI==='function')updateSyncUI();
}
