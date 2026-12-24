/* ===== 成就徽章（里程碑）：由现有数据实时计算，不改历史数据、不新增同步字段 =====
   数据来源：
   - 打卡：账号账本 ad.records 中家长确认的打卡流水（itemId='ck_reward'，每完成一个任务一条）
   - 刷题：账号桶 ad.quizDone（{bankId:[已完成题下标]}，双端拉取后都有）
   - 专注：本机专注历史 sp_fx__<手机号>:history（与专注成绩共用前缀，条数=完成的练习局数）
   - 积分：账号账本中所有正分流水之和（累计获得，不扣兑换） */
var ACH_BADGES=[
  {id:'ck_first',icon:'🌱',name:'启程之星',desc:'完成第一次打卡',group:'打卡',test:function(s){return s.ckTotal>=1}},
  {id:'ck_streak7',icon:'⭐',name:'坚持一周',desc:'连续打卡 7 天',group:'打卡',test:function(s){return s.streak>=7}},
  {id:'ck_streak30',icon:'🏆',name:'坚持一月',desc:'连续打卡 30 天',group:'打卡',test:function(s){return s.streak>=30}},
  {id:'ck_30',icon:'📅',name:'打卡小能手',desc:'累计完成 30 次打卡',group:'打卡',test:function(s){return s.ckTotal>=30}},
  {id:'ck_100',icon:'🎯',name:'打卡达人',desc:'累计完成 100 次打卡',group:'打卡',test:function(s){return s.ckTotal>=100}},
  {id:'focus_10',icon:'🧠',name:'专注新星',desc:'完成 10 局专注练习',group:'专注',test:function(s){return s.focusRuns>=10}},
  {id:'focus_50',icon:'🔥',name:'专注达人',desc:'完成 50 局专注练习',group:'专注',test:function(s){return s.focusRuns>=50}},
  {id:'focus_100',icon:'💎',name:'专注大师',desc:'完成 100 局专注练习',group:'专注',test:function(s){return s.focusRuns>=100}},
  {id:'quiz_50',icon:'✏️',name:'刷题小将',desc:'累计答对 50 题',group:'刷题',test:function(s){return s.quizDone>=50}},
  {id:'quiz_200',icon:'📚',name:'刷题达人',desc:'累计答对 200 题',group:'刷题',test:function(s){return s.quizDone>=200}},
  {id:'pts_100',icon:'🪙',name:'积分小富翁',desc:'累计获得 100 分',group:'积分',test:function(s){return s.earned>=100}},
  {id:'pts_500',icon:'👑',name:'积分大富翁',desc:'累计获得 500 分',group:'积分',test:function(s){return s.earned>=500}}
];
function achFmtDate(d){
  var m=d.getMonth()+1,day=d.getDate();
  return d.getFullYear()+'-'+(m<10?'0'+m:''+m)+'-'+(day<10?'0'+day:''+day);
}
function achStreakDays(daySet){ // 连续打卡天数：今天有记录从今天算，今天还没打卡从昨天算（不因当天未结束而清零）
  var d=new Date();
  if(!daySet[achFmtDate(d)])d.setDate(d.getDate()-1);
  var n=0;
  for(var i=0;i<2000;i++){
    if(!daySet[achFmtDate(d)])break;
    n++;d.setDate(d.getDate()-1);
  }
  return n;
}
function achStats(){
  var st={ckTotal:0,streak:0,earned:0,quizDone:0,focusRuns:0};
  var a=(typeof ad!=='undefined'&&ad)?ad:{};
  var isArr=function(v){return Object.prototype.toString.call(v)==='[object Array]'};
  var recs=(a&&isArr(a.records))?a.records:[];
  var days={},i;
  for(i=0;i<recs.length;i++){
    var r=recs[i];
    if(!r||typeof r!=='object')continue;
    var sc=Number(r.score)||0;
    if(sc>0)st.earned+=sc;
    if(r.itemId==='ck_reward'){
      st.ckTotal++;
      if(typeof r.date==='string'&&r.date)days[r.date]=1;
    }
  }
  st.earned=Math.round(st.earned*100)/100;
  st.streak=achStreakDays(days);
  var qd=a.quizDone;
  if(qd&&typeof qd==='object'&&!isArr(qd)){
    for(var k in qd){if(isArr(qd[k]))st.quizDone+=qd[k].length;}
  }
  try{
    var u=(typeof currentUser!=='undefined'&&currentUser)?currentUser:'';
    var raw=localStorage.getItem('sp_fx__'+u+':history');
    if(raw){var arr=JSON.parse(raw);if(isArr(arr))st.focusRuns=arr.length;}
  }catch(e){}
  return st;
}
function achList(st){
  st=st||achStats();
  var out=[];
  for(var i=0;i<ACH_BADGES.length;i++){
    var b=ACH_BADGES[i];
    out.push({id:b.id,icon:b.icon,name:b.name,desc:b.desc,group:b.group,on:!!b.test(st)});
  }
  return out;
}
function achHtml(mode){
  var list=achList(),on=0,i;
  for(i=0;i<list.length;i++)if(list[i].on)on++;
  if(mode==='strip'){
    var h='<div class="ach-card">'
      +'<div class="ach-h"><div class="ach-t">我的徽章</div><div class="ach-c">已点亮 '+on+' / '+list.length+'</div></div>'
      +'<div class="ach-strip">';
    for(i=0;i<list.length;i++){
      var b=list[i],al=escHtml(b.name+'：'+b.desc+(b.on?'，已点亮':'，未点亮'));
      h+='<div class="ach-mi'+(b.on?' on':' off')+'" title="'+escHtml(b.name+'：'+b.desc)+'" aria-label="'+al+'">'
        +'<span class="ach-ic" aria-hidden="true">'+b.icon+'</span><span class="ach-mn">'+escHtml(b.name)+'</span></div>';
    }
    h+='</div>';
    h+='<div class="ach-hint">'+(on>=list.length?'全部 '+list.length+' 枚徽章已点亮，太厉害了！':'继续加油，完成更多任务就能点亮新徽章')+'</div>';
    return h+'</div>';
  }
  var f='<div class="ach-card">'
    +'<div class="ach-h"><div class="ach-t">成就徽章</div><div class="ach-c">已点亮 '+on+' / '+list.length+'</div></div>'
    +'<div class="ach-grid">';
  for(i=0;i<list.length;i++){
    var x=list[i];
    f+='<div class="ach-i'+(x.on?' on':' off')+'" title="'+escHtml(x.name+'：'+x.desc)+'">'
      +'<span class="ach-ic" aria-hidden="true">'+x.icon+'</span><span class="ach-nm">'+escHtml(x.name)+'</span><span class="ach-ds">'+escHtml(x.desc)+'</span></div>';
  }
  return f+'</div></div>';
}
/* 刷新徽章：孩子端记录页顶部徽章条 + 报告页徽章墙（家长端报告页同样展示） */
function achRefresh(){
  var rec=document.getElementById('achRec');
  if(rec){
    if(typeof sessionRole!=='undefined'&&sessionRole==='kid'){rec.innerHTML=achHtml('strip');rec.style.display='';}
    else{rec.innerHTML='';rec.style.display='none';}
  }
  var rp=document.getElementById('achReport');
  if(rp){rp.innerHTML=achHtml('full');}
}
