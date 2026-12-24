/* ===== 娱乐页签：多场景转盘（默认：明天早饭吃什么） =====
   配置存账号桶 funWheels: [{id,name,pool}]，随 cfgAt 配置时间戳跨设备同步（sync.js CONF_KEYS）；
   同时把第一个（默认）转盘的选项镜像写回旧字段 funPool，兼容老版本/老数据。
   家长端可新建/改名/删除转盘并编辑选项；转盘页签在顶部切换；转盘记录带场景标签（默认转盘不显示标签）。
   转盘用内联 SVG 画扇区（无图片、无第三方库），旋转只改 transform，低刺激无闪烁。 */
var FUN_DEFAULT_TITLE='明天早饭吃什么';
var FUN_DEFAULT=['包子 + 豆浆','油条 + 豆浆','小米粥 + 鸡蛋','三明治 + 牛奶','煎饼果子','馄饨','番茄鸡蛋面','鸡蛋饼'];
var FUN_MAX=12;        // 单个转盘最多选项数
var FUN_WHEEL_MAX=6;   // 最多转盘（场景）数
var FUN_WHEEL_NAME_MAX=12;
var FUN_LOG_MAX=100; // 转盘记录只保留最近 100 条（与 sync.js 合并裁剪一致）
var FUN_COLORS=8; // 与 style.css 的 .fw-c0 ~ .fw-c7 一一对应（均为白字对比度 ≥4.5:1 的深色）
var funRot=0,funSpinning=false,funLast='',funLastIdx=-1,funTimer=null,funHisOpen=false,funCurId=null;
var FUN_KID_PENDING_KEY='sp_fun_kid_pending';

function funNorm(arr){
  var out=[];
  if(Object.prototype.toString.call(arr)!=='[object Array]')return out;
  for(var i=0;i<arr.length;i++){
    var s=String(arr[i]==null?'':arr[i]).replace(/^\s+|\s+$/g,'').slice(0,8);
    if(!s)continue;
    if(out.indexOf(s)>=0)continue;
    out.push(s);
    if(out.length>=FUN_MAX)break;
  }
  return out;
}
function funWheelIdOk(id){return /^[A-Za-z0-9_]{1,24}$/.test(id)}
function funNormWheels(list){
  var out=[],seen={};
  if(Object.prototype.toString.call(list)!=='[object Array]')return out;
  for(var i=0;i<list.length;i++){
    var w=list[i];
    if(!w||typeof w!=='object')continue;
    var id=String(w.id||'');
    if(!funWheelIdOk(id)||seen[id])id='w'+Date.now().toString(36)+'_'+i;
    while(seen[id])id+='x';
    seen[id]=1;
    var name=String(w.name==null?'':w.name).replace(/^\s+|\s+$/g,'').slice(0,FUN_WHEEL_NAME_MAX);
    if(!name)name='转盘'+(out.length+1);
    out.push({id:id,name:name,pool:funNorm(w.pool)});
    if(out.length>=FUN_WHEEL_MAX)break;
  }
  return out;
}
/* 转盘列表：新字段 funWheels 优先；老账号/老数据从 funPool 迁移成默认转盘（不写回云端，第一次编辑才落盘） */
function funWheelList(){
  var raw=(typeof ad!=='undefined'&&ad&&Object.prototype.toString.call(ad.funWheels)==='[object Array]')?ad.funWheels:null;
  var out=raw?funNormWheels(raw):[];
  if(out.length)return out;
  var legacy=(typeof ad!=='undefined'&&ad&&Object.prototype.toString.call(ad.funPool)==='[object Array]')?funNorm(ad.funPool):funNorm(FUN_DEFAULT);
  return [{id:'breakfast',name:FUN_DEFAULT_TITLE,pool:legacy}];
}
/* 当前选中的转盘：记住本机选择；被删除/换账号时自动回退到第一个 */
function funCur(){
  var list=funWheelList();
  if(!funCurId){try{funCurId=localStorage.getItem('sp_fun_cur__'+(typeof currentUser!=='undefined'?currentUser:''))||''}catch(e){}}
  var hit=null;
  for(var i=0;i<list.length;i++){if(list[i].id===funCurId){hit=list[i];break}}
  if(!hit){hit=list[0];funCurId=hit.id}
  return {id:hit.id,name:hit.name,pool:hit.pool.slice(),wheels:list};
}
function funWheelName(id){
  var list=funWheelList();
  for(var i=0;i<list.length;i++)if(list[i].id===id)return list[i].name;
  return '';
}
function funOpts(){return funCur().pool}
function funResLabel(w){return (w&&w.id==='breakfast')?'明天就吃':'这次抽到'}
/* 扇区配色下标：相邻扇区、首尾扇区都不同色（扇区色块 8 色循环） */
function funColorIdx(i,n){
  if(n<=FUN_COLORS)return i;
  var idx=Math.floor(i*FUN_COLORS/n);
  if(i>0&&idx===funColorIdx(i-1,n))idx=(idx+1)%FUN_COLORS;
  if(i===n-1&&idx===0)idx=1;
  return idx;
}
function funSegPath(cx,cy,r,a0,a1){
  var rad=Math.PI/180;
  var x0=cx+r*Math.cos(a0*rad),y0=cy+r*Math.sin(a0*rad);
  var x1=cx+r*Math.cos(a1*rad),y1=cy+r*Math.sin(a1*rad);
  var large=(a1-a0)>180?1:0;
  return 'M'+cx+' '+cy+' L'+x0.toFixed(2)+' '+y0.toFixed(2)
    +' A'+r+' '+r+' 0 '+large+' 1 '+x1.toFixed(2)+' '+y1.toFixed(2)+' Z';
}
function funLabelSize(len,n){
  if(len>=7)return 8.5;
  if(len===6)return 9.5;
  if(len===5)return 10.5;
  return n<=6?12.5:(n<=8?11:10);
}
/* 转盘 SVG：扇区 0 从正上方（-90°）起顺时针排列，标签沿半径居中，左半圈翻转保证不倒着读 */
function funWheelHtml(pool){
  var n=pool.length,R=90;
  var s='<svg viewBox="0 0 200 200" aria-hidden="true">';
  s+='<circle class="fw-ring" cx="100" cy="100" r="96"/>';
  if(!n){
    s+='<circle class="fw-empty-c" cx="100" cy="100" r="'+R+'"/>';
    s+='<text class="fw-empty-t" x="100" y="112" text-anchor="middle">'+(sessionRole==='kid'?'等待家长添加早餐':'去设置页添加选项')+'</text>';
    return s+'</svg>';
  }
  var seg=360/n,i;
  for(i=0;i<n;i++){
    if(n===1){
      s+='<circle class="fw-seg fw-c0" cx="100" cy="100" r="'+R+'"/>';
    }else{
      var a0=-90+i*seg;
      s+='<path class="fw-seg fw-c'+funColorIdx(i,n)+'" d="'+funSegPath(100,100,R,a0,a0+seg)+'"/>';
    }
  }
  for(i=0;i<n;i++){
    var mid=-90+(i+0.5)*seg;
    var deg=((mid%360)+360)%360;
    var flip=deg>90&&deg<270;
    var lab=pool[i];
    s+='<g transform="rotate('+mid.toFixed(2)+' 100 100)">';
    s+='<text class="fw-lab" x="155" y="100" text-anchor="middle" dominant-baseline="central" font-size="'+funLabelSize(lab.length,n)+'"'
      +(flip?' transform="rotate(180 155 100)"':'')+'>'+escHtml(lab)+'</text></g>';
  }
  return s+'</svg>';
}
function funOptsHtml(pool){
  var parent=sessionRole==='parent',h='';
  if(!pool.length){h+='<div class="fw-empty-tip">还没有选项'+(parent?'，在下方输入框添加':'，请家长端添加')+'</div>';return h}
  h+='<div class="fw-chips">';
  for(var i=0;i<pool.length;i++){
    h+='<span class="fw-chip"><span>'+escHtml(pool[i])+'</span>';
    if(parent)h+='<button type="button" onclick="funRemoveOption('+i+')" aria-label="删除 '+escHtml(pool[i])+'">✕</button>';
    h+='</span>';
  }
  return h+'</div>';
}
function funTabsHtml(list,cur){
  var h='';
  for(var i=0;i<list.length;i++){
    var w=list[i],on=w.id===cur.id;
    h+='<button type="button" class="fw-wtab'+(on?' on':'')+'" aria-pressed="'+(on?'true':'false')+'" onclick="funPickWheel('+i+')">'+escHtml(w.name)+'</button>';
  }
  return h;
}
function funPickWheel(idx){
  if(funSpinning)return false;
  var list=funWheelList();
  if(idx<0||idx>=list.length)return false;
  var id=list[idx].id;
  if(funCurId!==id){
    funCurId=id;funLast='';funRot=0;funZoomClear();
    try{localStorage.setItem('sp_fun_cur__'+(typeof currentUser!=='undefined'?currentUser:''),id)}catch(e){}
  }
  funRender();
  return true;
}
function funIdleText(pool,cur){
  if(pool.length>=2)return cur.id==='breakfast'?'点中间「开始」，交给转盘决定明天吃什么':'点中间「开始」，看看这次会转到什么';
  if(pool.length===1)return sessionRole==='kid'?'等家长再添加 1 个选项就可以转啦':'再添加 1 个选项就可以转啦';
  return sessionRole==='kid'?'请家长先添加早餐选项':'先在设置页添加 2 个以上选项';
}
function funShowResult(win){
  var res=document.getElementById('fwRes');
  if(!res)return;
  var cur=funCur();
  if(win){
    res.className='fw-res show';
    res.innerHTML='<div class="fw-res-l">'+funResLabel(cur)+'</div><div class="fw-res-v">'+escHtml(win)+'</div>';
    return;
  }
  res.className='fw-res idle';
  res.innerHTML=funIdleText(cur.pool,cur);
}
/* 落定放大展示（逐字弹跳）：结果显示在转盘下方并放大（转盘保持可见）；
   结果每个字依次弹出（间隔 70ms），点结果或按 Enter/空格/Esc 收起回到小结果卡；
   系统开启「减少动态效果」时不拆字、不弹跳，直接静态显示放大结果。 */
function funZoomSize(win){
  var n=String(win).replace(/ /g,'').length; // 不计空格估算视觉字数，短结果用更大字号
  if(n<=4)return 's4';
  if(n===5)return 's5';
  if(n===6)return 's6';
  if(n===7)return 's7';
  return 's8';
}
function funZoomHtml(win){
  var label='<div class="fw-zoom-l">'+funResLabel(funCur())+'</div>';
  var vcls='fw-zoom-v '+funZoomSize(win);
  if(funReduceMotion()){
    return '<div class="fw-zoom-card">'+label+'<div class="'+vcls+'">'+escHtml(win)+'</div></div>';
  }
  var i,c,cls,d=0,chars='';
  for(i=0;i<win.length;i++){
    c=win.charAt(i); cls='fw-zoom-ch';
    if(c===' '){cls+=' sp'; c='&nbsp;';}
    else if(c==='+'){cls+=' op';}
    else{c=escHtml(c)}
    chars+='<span class="'+cls+'" style="animation-delay:'+(120+d)+'ms">'+c+'</span>';
    d+=70;
  }
  return '<div class="fw-zoom-card">'+label+'<div class="'+vcls+'">'+chars+'</div></div>';
}
function funOpenZoom(win){
  var z=document.getElementById('fwZoom');
  if(!z)return;
  var label=funResLabel(funCur());
  z.innerHTML=funZoomHtml(win);
  z.setAttribute('aria-label',label+' '+win+'，点击收起');
  z.className='fw-zoom on';
  var res=document.getElementById('fwRes');
  if(res)res.className='fw-res show ghost'; // 小结果卡暂隐藏，避免与下方放大结果重复
  try{z.focus({preventScroll:true})}catch(e){}
}
function funZoomClear(){
  var z=document.getElementById('fwZoom');
  if(!z)return;
  z.className='fw-zoom';
  z.innerHTML='';
  var res=document.getElementById('fwRes');
  if(res&&res.className.indexOf('ghost')>=0)res.className='fw-res show';
}
function funCloseZoom(){
  var z=document.getElementById('fwZoom');
  if(!z||z.className.indexOf('on')<0)return;
  funZoomClear();
}
function funZoomKey(e){
  if(!e)return;
  var k=e.key;
  if(k==='Enter'||k===' '||k==='Spacebar'||k==='Escape'){
    if(e.preventDefault)e.preventDefault();
    funCloseZoom();
  }
}
function funRender(){
  if(funSpinning)return;
  var wheel=document.getElementById('fwWheel');
  if(!wheel)return;
  funZoomClear();
  var list=funWheelList();
  var cur=funCur();
  var pool=cur.pool;
  if(funLast&&pool.indexOf(funLast)<0)funLast=''; // 选项被删掉后旧结果不再展示
  var tabs=document.getElementById('fwWheelTabs');
  if(tabs){tabs.innerHTML=funTabsHtml(list,cur);tabs.style.display=list.length>1?'':'none';}
  var stabs=document.getElementById('fwSetTabs');
  if(stabs)stabs.innerHTML=funTabsHtml(list,cur);
  var title=document.getElementById('fwTitle');
  if(title)title.textContent=cur.name;
  var nameIn=document.getElementById('fwNameInput');
  if(nameIn&&document.activeElement!==nameIn)nameIn.value=cur.name;
  wheel.innerHTML=funWheelHtml(pool);
  wheel.style.transition='none';
  wheel.style.transform='rotate('+(funRot%360)+'deg)';
  funShowResult(funLast);
  var optBox=document.getElementById('fwOpts');
  if(optBox)optBox.innerHTML=funOptsHtml(pool);
  var sub=document.getElementById('fwSub');
  if(sub)sub.textContent='共 '+pool.length+' 个选项 · 转一转，不纠结';
  var btn=document.getElementById('fwSpin');
  if(btn){btn.disabled=false;btn.textContent=funLast?'再来':'开始';}
  var addRow=document.getElementById('fwAddRow'),resetBtn=document.getElementById('fwResetBtn'),optSec=document.getElementById('fwOptSec'),cnt=document.getElementById('fwCnt'),delBtn=document.getElementById('fwDelWheelBtn');
  var parent=sessionRole==='parent';
  if(optSec)optSec.style.display=parent?'':'none'; // 孩子端不展示转盘管理区
  if(addRow)addRow.style.display=parent?'':'none';
  if(resetBtn)resetBtn.style.display=(parent&&cur.id==='breakfast')?'':'none'; // 恢复默认仅默认早餐转盘
  if(delBtn)delBtn.style.display=(parent&&list.length>1)?'':'none';
  if(cnt)cnt.textContent=list.length+' 个转盘';
  funHisRender();
}
/* ===== 转盘记录：追加写入账号桶 funLog，随账本同步并集合并；
   每条 {id,t,r('parent'|'kid'),n(结果),w(转盘id),wn(转盘名快照)}；默认早餐转盘不显示场景标签 ===== */
function funLogList(){
  var raw=(typeof ad!=='undefined'&&ad&&Object.prototype.toString.call(ad.funLog)==='[object Array]')?ad.funLog:[];
  var out=[];
  for(var i=0;i<raw.length;i++){
    var x=raw[i];
    if(!x||typeof x!=='object'||!x.n)continue;
    out.push({id:String(x.id||''),t:Number(x.t)||0,r:(x.r==='kid'?'kid':'parent'),n:String(x.n),w:String(x.w||''),wn:String(x.wn||'')});
  }
  return out;
}
function funKidHasPending(){try{return localStorage.getItem(FUN_KID_PENDING_KEY)==='1'}catch(e){return false}}
function funKidPendingMark(){try{localStorage.setItem(FUN_KID_PENDING_KEY,'1')}catch(e){}}
function funKidPendingClear(){try{localStorage.removeItem(FUN_KID_PENDING_KEY)}catch(e){}}
function funLogAdd(name,wheel){
  if(!name)return false;
  var d=(typeof ad!=='undefined'&&ad)?ad:(typeof ld==='function'?ld():null);
  if(!d)return false;
  var now=Date.now();
  var role=sessionRole==='kid'?'kid':'parent';
  var wobj=wheel||funCur();
  var rec={id:'fw_'+now+'_'+Math.random().toString(36).slice(2,7),t:now,r:role,n:String(name),w:wobj.id,wn:String(wobj.name||'').slice(0,FUN_WHEEL_NAME_MAX)};
  var list=funLogList();
  list.push(rec);
  list.sort(function(a,b){return a.t-b.t});
  if(list.length>FUN_LOG_MAX)list=list.slice(-FUN_LOG_MAX);
  d.funLog=list;
  ad=d;
  if(role==='kid'){
    /* 孩子端只开放「自己抽的记录」上云：落本机 + 标记待推 + 立即合并推送（与盲盒同一条安全通道） */
    if(typeof sdKid==='function')sdKid(d);
    funKidPendingMark();
    if(typeof getSyncToken==='function'&&getSyncToken()&&typeof syncPush==='function'){
      syncPush(d,true).then(function(ok){if(ok)funKidPendingClear()});
    }
  }else if(typeof sd==='function'){
    sd(d);
  }
  return true;
}
function funFmtTime(t){
  var d=new Date(Number(t)||0),now=new Date();
  var p2=function(n){return n<10?'0'+n:''+n};
  var s=(d.getFullYear()===now.getFullYear()?'':d.getFullYear()+'年')+(d.getMonth()+1)+'月'+d.getDate()+'日 '+p2(d.getHours())+':'+p2(d.getMinutes());
  return s;
}
function funHisHtml(){
  var list=funLogList();
  if(!list.length)return '<div class="fw-empty-tip">还没有转盘记录，转一次就记下来了</div>';
  list=list.slice().reverse(); // 最新在前
  var total=list.length,show=funHisOpen?list:list.slice(0,5),h='<div class="fw-his'+(funHisOpen?' all':'')+'" id="fwHisList">';
  for(var i=0;i<show.length;i++){
    var x=show[i];
    var wtxt=(x.w&&x.w!=='breakfast')?(x.wn||funWheelName(x.w)):'';
    h+='<div class="fw-his-i">'
      +(wtxt?'<span class="fw-his-w">'+escHtml(wtxt)+'</span>':'')
      +'<span class="fw-his-n">'+escHtml(x.n)+'</span>'
      +'<span class="fw-his-t">'+funFmtTime(x.t)+'</span></div>';
  }
  return h+'</div>';
}
function funHisRender(){
  var box=document.getElementById('fwHis'),more=document.getElementById('fwHisMore');
  if(!box)return;
  box.innerHTML=funHisHtml();
  var total=funLogList().length;
  if(more){
    if(total>5){more.style.display='';more.textContent=funHisOpen?'收起':'全部 '+total+' 条'}
    else more.style.display='none';
  }
}
function funHisToggle(){funHisOpen=!funHisOpen;funHisRender()}
function funShow(){funRender()}
function funSaveWheels(list){
  if(sessionRole!=='parent'||!ad)return false;
  list=funNormWheels(list);
  if(!list.length)return false;
  ad.funWheels=list;
  ad.funPool=list[0].pool.slice(); // 兼容旧字段：始终存默认（第一个）转盘选项
  ad.cfgAt=Date.now(); // 多端合并按配置最后修改时间取新侧
  sd(ad);
  funRender();
  return true;
}
function funSavePool(pool){
  if(sessionRole!=='parent'||!ad)return false;
  var cur=funCur(),list=funWheelList();
  for(var i=0;i<list.length;i++){if(list[i].id===cur.id){list[i].pool=funNorm(pool);break}}
  return funSaveWheels(list);
}
function funInputKey(e){
  if(!e||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  if(e.preventDefault)e.preventDefault();
  funAddOption();
}
function funNameKey(e){
  if(!e||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  if(e.preventDefault)e.preventDefault();
  funRenameWheel();
}
function funNewKey(e){
  if(!e||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  if(e.preventDefault)e.preventDefault();
  funNewWheel();
}
/* 批量输入拆分：中英文逗号、顿号、分号、换行都当分隔符（家长一次配多个选项用） */
function funSplitInput(raw){
  var parts=String(raw||'').split(/[，,、;；\n\r]+/),out=[];
  for(var i=0;i<parts.length;i++){
    var v=parts[i].replace(/^\s+|\s+$/g,'');
    if(v)out.push(v);
  }
  return out;
}
function funNewWheel(){
  if(sessionRole!=='parent'){toast('转盘由家长设置','err');return false}
  var inp=document.getElementById('fwNewName');
  var name=String(inp?inp.value:'').replace(/^\s+|\s+$/g,'').slice(0,FUN_WHEEL_NAME_MAX);
  if(!name){toast('请输入转盘名称','err');return false}
  var list=funWheelList();
  if(list.length>=FUN_WHEEL_MAX){toast('最多 '+FUN_WHEEL_MAX+' 个转盘','err');return false}
  for(var i=0;i<list.length;i++)if(list[i].name===name){toast('已经有同名转盘了','err');return false}
  var id='w'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  list.push({id:id,name:name,pool:[]});
  if(inp)inp.value='';
  funCurId=id;funLast='';funRot=0;funZoomClear();
  try{localStorage.setItem('sp_fun_cur__'+(typeof currentUser!=='undefined'?currentUser:''),id)}catch(e){}
  return funSaveWheels(list);
}
function funRenameWheel(){
  if(sessionRole!=='parent'){toast('转盘由家长设置','err');return false}
  var inp=document.getElementById('fwNameInput');
  if(!inp)return false;
  var name=String(inp.value||'').replace(/^\s+|\s+$/g,'').slice(0,FUN_WHEEL_NAME_MAX);
  if(!name){toast('请输入转盘名称','err');return false}
  var cur=funCur(),list=funWheelList();
  for(var i=0;i<list.length;i++){
    if(list[i].id!==cur.id&&list[i].name===name){toast('已经有同名转盘了','err');return false}
  }
  if(cur.name===name)return false;
  for(var j=0;j<list.length;j++){if(list[j].id===cur.id){list[j].name=name;break}}
  return funSaveWheels(list);
}
function funDeleteWheel(){
  if(sessionRole!=='parent'){toast('转盘由家长设置','err');return false}
  var list=funWheelList(),cur=funCur();
  if(list.length<=1){toast('至少保留 1 个转盘','err');return false}
  sc2('删除转盘','删除「'+cur.name+'」？它的选项会一起删除，历史转盘记录仍会保留。',function(){
    var l=funWheelList();
    if(l.length<=1)return;
    var nl=[];
    for(var i=0;i<l.length;i++)if(l[i].id!==cur.id)nl.push(l[i]);
    funCurId=nl[0].id;funLast='';funRot=0;funZoomClear();
    try{localStorage.setItem('sp_fun_cur__'+(typeof currentUser!=='undefined'?currentUser:''),funCurId)}catch(e){}
    funSaveWheels(nl);
  });
  return true;
}
function funAddOption(){
  if(sessionRole!=='parent'){toast('转盘选项由家长设置','err');return false}
  var inp=document.getElementById('fwInput');
  if(!inp)return false;
  var names=funSplitInput(inp.value);
  if(!names.length){toast('请输入选项','err');return false}
  var pool=funOpts(),added=0,dup=0,over=0,i;
  for(i=0;i<names.length;i++){
    var name=names[i].slice(0,8); // 单个选项最多 8 个字，与原有规则一致
    if(!name)continue;
    if(pool.indexOf(name)>=0){dup++;continue}
    if(pool.length>=FUN_MAX){over++;continue}
    pool.push(name);added++;
  }
  if(!added){
    if(over)toast('最多 '+FUN_MAX+' 个选项，太多转盘看不清','err');
    else toast('已经有这个选项了','err');
    return false;
  }
  inp.value='';
  if(over)toast('已添加 '+added+' 个，最多 '+FUN_MAX+' 个选项');
  return funSavePool(pool);
}
function funRemoveOption(i){
  if(sessionRole!=='parent'){toast('转盘选项由家长设置','err');return false}
  var pool=funOpts();
  if(i<0||i>=pool.length)return false;
  pool.splice(i,1);
  return funSavePool(pool);
}
function funResetPool(){
  if(sessionRole!=='parent'){toast('转盘选项由家长设置','err');return false}
  var cur=funCur();
  if(cur.id!=='breakfast'){toast('只有默认转盘可恢复默认选项','err');return false}
  funLast='';
  return funSavePool(funNorm(FUN_DEFAULT));
}
function funReduceMotion(){
  try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch(e){return false}
}
function funSpinDur(){
  return funReduceMotion()?500:4200;
}
/* 转盘角度：CSS rotate 顺时针为正，指针在正上方（-90°）；
   扇区 i 中心在 -90+(i+0.5)*seg，转 R 后落到正上方 → R ≡ -(i+0.5)*seg (mod 360) */
function funSpin(){
  if(funSpinning)return;
  var cur=funCur();
  var pool=cur.pool;
  if(pool.length<2){
    toast(sessionRole==='kid'?'请家长先设置至少 2 个早餐选项':(pool.length?'再添加 1 个选项就可以转啦':'请先添加至少 2 个选项'),'err');
    return;
  }
  funZoomClear();
  var n=pool.length,seg=360/n;
  var k=Math.floor(Math.random()*n);
  var spread=Math.max(0,Math.min(seg/2-6,12)); // 落点抖动：不总停在正中心，也保证指针不越界
  var jitter=(Math.random()*2-1)*spread;
  var target=(360-((((k+0.5)*seg+jitter)%360)+360)%360)%360;
  var curRot=((funRot%360)+360)%360;
  var delta=(target-curRot+360)%360;
  funRot+=360*(4+Math.floor(Math.random()*2))+delta; // 先转 4~5 整圈再落位
  funSpinning=true;funLast='';funLastIdx=-1;
  var dur=funSpinDur();
  var wheel=document.getElementById('fwWheel');
  var btn=document.getElementById('fwSpin');
  var res=document.getElementById('fwRes');
  if(btn){btn.disabled=true;btn.textContent='转…';}
  if(res){res.className='fw-res spin';res.innerHTML='<div class="fw-res-l">转盘转动中…</div>';}
  if(wheel){
    wheel.style.transition='transform '+dur+'ms cubic-bezier(.12,.68,.16,1)';
    wheel.style.transform='rotate('+funRot+'deg)';
  }
  clearTimeout(funTimer);
  funTimer=setTimeout(function(){funFinish(pool,k,cur)},dur+120);
}
function funFinish(pool,k,wheel){
  funSpinning=false;
  funLastIdx=k;
  var name=(pool&&pool[k]!=null)?pool[k]:((pool&&pool[0])||'');
  funLast=name;
  var wEl=document.getElementById('fwWheel');
  if(wEl){ // 落定后把累计角度归一，避免数值越滚越大
    wEl.style.transition='none';
    wEl.style.transform='rotate('+(funRot%360)+'deg)';
  }
  funRot=funRot%360;
  var btn=document.getElementById('fwSpin');
  if(btn){btn.disabled=false;btn.textContent='再来';}
  funShowResult(name);
  funOpenZoom(name);
  funLogAdd(name,wheel); // 落定即记录：角色 + 时间 + 结果 + 转盘场景，并触发同步
  funHisRender();
}
