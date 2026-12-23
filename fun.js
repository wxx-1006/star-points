/* ===== 娱乐页签：早餐转盘（今天吃什么） =====
   选项存账号桶 funPool，随 cfgAt 配置时间戳跨设备同步（sync.js CONF_KEYS）；
   家长端可编辑选项，孩子端只读选项、可直接转盘。
   转盘用内联 SVG 画扇区（无图片、无第三方库），旋转只改 transform，低刺激无闪烁。 */
var FUN_DEFAULT=['包子 + 豆浆','油条 + 豆浆','小米粥 + 鸡蛋','三明治 + 牛奶','煎饼果子','馄饨','番茄鸡蛋面','鸡蛋饼'];
var FUN_MAX=12;
var FUN_COLORS=8; // 与 style.css 的 .fw-c0 ~ .fw-c7 一一对应（均为白字对比度 ≥4.5:1 的深色）
var funRot=0,funSpinning=false,funLast='',funLastIdx=-1,funTimer=null;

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
/* 未配置过（undefined）用默认推荐；用户清空（[]）就保持空，尊重用户已删光的选择 */
function funOpts(){
  var raw=(typeof ad!=='undefined'&&ad&&Object.prototype.toString.call(ad.funPool)==='[object Array]')?ad.funPool:FUN_DEFAULT;
  return funNorm(raw);
}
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
    s+='<text class="fw-empty-t" x="100" y="112" text-anchor="middle">'+(sessionRole==='kid'?'等待家长添加早餐':'先在下方添加选项')+'</text>';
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
  if(!pool.length){h+='<div class="fw-empty-tip">还没有早餐选项'+(parent?'，在下方输入框添加':'，请家长端添加')+'</div>';return h}
  h+='<div class="fw-chips">';
  for(var i=0;i<pool.length;i++){
    h+='<span class="fw-chip"><span>'+escHtml(pool[i])+'</span>';
    if(parent)h+='<button type="button" onclick="funRemoveOption('+i+')" aria-label="删除 '+escHtml(pool[i])+'">✕</button>';
    h+='</span>';
  }
  return h+'</div>';
}
function funShowResult(win){
  var res=document.getElementById('fwRes');
  if(!res)return;
  if(win){
    res.className='fw-res show';
    res.innerHTML='<div class="fw-res-l">今天就吃</div><div class="fw-res-v">'+escHtml(win)+'</div>';
    return;
  }
  var pool=funOpts();
  res.className='fw-res idle';
  var kid=sessionRole==='kid';
  res.innerHTML=pool.length>=2?'点中间「开始」，交给转盘决定今天吃什么'
    :(pool.length?(kid?'等家长再添加 1 个选项就可以转啦':'再添加 1 个选项就可以转啦')
      :(kid?'请家长先添加早餐选项':'先在下方添加 2 个以上选项'));
}
/* 落定放大展示（逐字弹跳）：转盘压暗后退，结果卡在盘心居中放大；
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
  var label='<div class="fw-zoom-l">今天就吃</div>';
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
  var wheel=document.getElementById('fwWheel');
  if(wheel)wheel.style.transition='scale .28s ease, opacity .28s ease';
  z.innerHTML=funZoomHtml(win);
  z.setAttribute('aria-label','今天就吃 '+win+'，点击关闭');
  z.className='fw-zoom on';
  var stage=z.parentNode;
  if(stage&&stage.classList)stage.classList.add('zoom-on');
  var res=document.getElementById('fwRes');
  if(res)res.className='fw-res show ghost';
  try{z.focus({preventScroll:true})}catch(e){}
}
function funZoomClear(){
  var z=document.getElementById('fwZoom');
  if(!z)return;
  z.className='fw-zoom';
  z.innerHTML='';
  var stage=z.parentNode;
  if(stage&&stage.classList)stage.classList.remove('zoom-on');
  var res=document.getElementById('fwRes');
  if(res&&res.className.indexOf('ghost')>=0)res.className='fw-res show';
}
function funCloseZoom(){
  var z=document.getElementById('fwZoom');
  if(!z||z.className.indexOf('on')<0)return;
  var wheel=document.getElementById('fwWheel');
  if(wheel)wheel.style.transition='scale .2s ease, opacity .2s ease';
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
  var pool=funOpts();
  if(funLast&&pool.indexOf(funLast)<0)funLast=''; // 选项被删掉后旧结果不再展示
  wheel.innerHTML=funWheelHtml(pool);
  wheel.style.transition='none';
  wheel.style.transform='rotate('+(funRot%360)+'deg)';
  funShowResult(funLast);
  var optBox=document.getElementById('fwOpts');
  if(optBox)optBox.innerHTML=funOptsHtml(pool);
  var sub=document.getElementById('fwSub');
  if(sub)sub.textContent='共 '+pool.length+' 个选项 · 转一转，早餐不纠结';
  var btn=document.getElementById('fwSpin');
  if(btn){btn.disabled=false;btn.textContent=funLast?'再来':'开始';}
  var addRow=document.getElementById('fwAddRow'),resetBtn=document.getElementById('fwResetBtn'),optSec=document.getElementById('fwOptSec');
  var parent=sessionRole==='parent';
  if(optSec)optSec.style.display=parent?'':'none'; // 孩子端整块早餐选项区不展示，只保留转盘
  if(addRow)addRow.style.display=parent?'':'none';
  if(resetBtn)resetBtn.style.display=parent?'':'none';
}
function funShow(){funRender()}
function funSavePool(pool){
  if(sessionRole!=='parent'||!ad)return false;
  ad.funPool=pool;
  ad.cfgAt=Date.now(); // 多端合并按配置最后修改时间取新侧
  sd(ad);
  funRender();
  return true;
}
function funInputKey(e){
  if(!e||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  if(e.preventDefault)e.preventDefault();
  funAddOption();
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
function funAddOption(){
  if(sessionRole!=='parent'){toast('早餐选项由家长设置','err');return false}
  var inp=document.getElementById('fwInput');
  if(!inp)return false;
  var names=funSplitInput(inp.value);
  if(!names.length){toast('请输入早餐选项','err');return false}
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
  if(sessionRole!=='parent'){toast('早餐选项由家长设置','err');return false}
  var pool=funOpts();
  if(i<0||i>=pool.length)return false;
  pool.splice(i,1);
  return funSavePool(pool);
}
function funResetPool(){
  if(sessionRole!=='parent'){toast('早餐选项由家长设置','err');return false}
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
  var pool=funOpts();
  if(pool.length<2){
    toast(sessionRole==='kid'?'请家长先设置至少 2 个早餐选项':(pool.length?'再添加 1 个选项就可以转啦':'请先添加至少 2 个早餐选项'),'err');
    return;
  }
  funZoomClear();
  var n=pool.length,seg=360/n;
  var k=Math.floor(Math.random()*n);
  var spread=Math.max(0,Math.min(seg/2-6,12)); // 落点抖动：不总停在正中心，也保证指针不越界
  var jitter=(Math.random()*2-1)*spread;
  var target=(360-((((k+0.5)*seg+jitter)%360)+360)%360)%360;
  var cur=((funRot%360)+360)%360;
  var delta=(target-cur+360)%360;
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
  funTimer=setTimeout(function(){funFinish(pool,k)},dur+120);
}
function funFinish(pool,k){
  funSpinning=false;
  funLastIdx=k;
  var name=(pool&&pool[k]!=null)?pool[k]:((pool&&pool[0])||'');
  funLast=name;
  var wheel=document.getElementById('fwWheel');
  if(wheel){ // 落定后把累计角度归一，避免数值越滚越大
    wheel.style.transition='none';
    wheel.style.transform='rotate('+(funRot%360)+'deg)';
  }
  funRot=funRot%360;
  var btn=document.getElementById('fwSpin');
  if(btn){btn.disabled=false;btn.textContent='再来';}
  funShowResult(name);
  funOpenZoom(name);
}
