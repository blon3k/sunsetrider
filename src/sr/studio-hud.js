import frames from '../../assets/studio/hud-frames.js';

// Neo Studios shared spinbar, ported unchanged from Muertos Madness / Overload (studio-ui.js).
// Same layout measurements, popups and skip-bonus flow; only the atlas is the Sunset Rider recolour.
// This module owns presentation only; main.js owns RGS calls and results.
const sheet = new URL('../../assets/studio/neo-hud-sunset.png', import.meta.url).href;
const SKIP_PREF = 'sunsetrider.skipBonus.noConfirm';
let choiceWaiters = [];
function finishChoice() { for (const resolve of choiceWaiters.splice(0)) resolve(); }
export const bonusSkip = {
  available: false, requested: false, confirming: false, draining: false,
  begin() { this.available=false; this.requested=false; this.confirming=false; this.draining=false; finishChoice(); },
  wait() { return this.confirming ? new Promise(resolve=>choiceWaiters.push(resolve)) : Promise.resolve(); },
  confirm() { if(!this.available)return this.cancel(); this.requested=true; this.confirming=false; finishChoice(); window.dispatchEvent(new CustomEvent('studioSkipBonus')); },
  cancel() { this.confirming=false; finishChoice(); },
  reset() { this.begin(); }
};

const tile = '#16181c';
const fakeEvent = {stopPropagation(){},preventDefault(){}};
const textCanvas = document.createElement('canvas').getContext('2d');
const moneyText = (text,size,weight=800) => {textCanvas.font=`${weight} ${size}px Rubik, Arial`;return textCanvas.measureText(text).width;};
function el(tag,cls,parent) { const x=document.createElement(tag); if(cls)x.className=cls;if(parent)parent.appendChild(x);return x; }
function box(node,x,y,w,h) { node.style.left=`${x}px`;node.style.top=`${y}px`;if(w!==undefined)node.style.width=`${w}px`;if(h!==undefined)node.style.height=`${h}px`; }
function readout(parent,name) {
  const node=el('div',`studio-readout studio-${name}`,parent), label=el('span','studio-label',node),value=el('strong','studio-value',node);
  let config={};
  return {node,label,value,place(x,labelBase,amountBase,labelSize,amountSize,width,align='left'){
    config={x,labelBase,amountBase,labelSize,amountSize,width,align};box(node,x,0,width,268);node.style.textAlign=align;
    if(align==='center')node.style.marginLeft=`${-width/2}px`;else if(align==='right')node.style.marginLeft=`${-width}px`;else node.style.marginLeft='0';
  },set(title,amount){
    label.textContent=title;value.textContent=amount;node.title=amount;
    const ls=Math.min(config.labelSize,config.labelSize*config.width/Math.max(1,moneyText(title,config.labelSize,700)));
    const vs=Math.min(config.amountSize,config.amountSize*config.width*.9/Math.max(1,moneyText(amount,config.amountSize)));
    label.style.fontSize=`${ls}px`;value.style.fontSize=`${vs}px`;
    label.style.top=`${config.labelBase-ls*.935}px`;value.style.top=`${config.amountBase-vs*.935}px`;
  }};
}
function button(parent,key,action,skins,label) {
  const b=el('button','studio-button studio-'+key,parent);b.type='button';b.setAttribute('aria-label',label);
  const picture=el('span','studio-sprite',b);picture.style.backgroundImage=`url("${sheet}")`;
  const count=el('span','studio-count',b);let hover=false,active=false,disabled=false,current='';
  b.addEventListener('pointerenter',()=>{hover=true;refresh();});b.addEventListener('pointerleave',()=>{hover=false;refresh();});
  b.addEventListener('click',e=>{e.stopPropagation();if(!b.disabled)action(e);});
  function refresh(){const name=disabled?(skins.disabled||skins.normal):active?(skins.active||skins.normal):hover?(skins.hover||skins.normal):skins.normal;
    if(name!==current){const f=frames[name].frame;picture.style.backgroundPosition=`${-f.x}px ${-f.y}px`;box(picture,0,0,f.w,f.h);picture.style.left='50%';picture.style.top='50%';picture.style.marginLeft=`${-f.w/2}px`;picture.style.marginTop=`${-f.h/2}px`;current=name;}
    b.disabled=disabled;b.classList.toggle('is-active',active);picture.style.opacity=disabled&&!skins.disabled?'.45':'1';
  }
  refresh();return {node:b,picture,place(cx,cy,w,h,iconScale=1){box(b,cx-w/2,cy-h/2,w,h);picture.style.transform=`scale(${iconScale})`;},state(d,a=false,newSkins){disabled=!!d;active=!!a;if(newSkins)skins=newSkins;refresh();},count(text,white=false){count.textContent=text;count.classList.toggle('white',white);},label(text){b.setAttribute('aria-label',text);}};
}
const skins={
 menu:{normal:'hud_settings',hover:'hud_settings_hover',active:'hud_settings_active',disabled:'hud_settings_disabled'},
 logo:{normal:'hud_logo',hover:'hud_logo_hover'},off:{normal:'hud_logo_off'},
 spin:{normal:'hud_spin',hover:'hud_spin_hover',disabled:'hud_spin_disabled'},stop:{normal:'hud_stop'},
 turbo:{normal:'hud_turbo',hover:'hud_turbo_hover',active:'hud_turbo_active',disabled:'hud_turbo_disabled'},
 auto:{normal:'hud_auto',hover:'hud_auto_hover',active:'hud_auto_active',disabled:'hud_auto_disabled'},
 up:{normal:'hud_up',hover:'hud_up_hover',disabled:'hud_up_disabled'},down:{normal:'hud_down',hover:'hud_down_hover',disabled:'hud_down_disabled'}
};

export function mountStudioHUD(api,{bonus=false}={}) {
  const host=el('div','neo-studio-hud',document.body);host.dataset.stage=bonus?'bonus':'base';
  const root=el('div','studio-stage',host),main=el('div','studio-main-tile',root),controls=el('div','studio-control-tile',root);
  const betTile=el('div','studio-bet-chip',root);
  const popupHost=el('div','studio-popup-layer',host);
  let popup=null,popupNode=null,raf=0,lastSignature='',layoutSignature='',state={},disposed=false;
  const reads={balance:readout(root,'balance'),win:readout(root,'win'),total:readout(root,'total'),free:readout(root,'free'),bet:readout(root,'bet')};
  function closePopup(){popup=null;popupNode?.remove();popupNode=null;lastSignature='';}
  const btn={
    menu:button(root,'menu',()=>openPopup(popup==='settings'?null:'settings'),skins.menu,'Open menu'),
    logo:button(root,'logo',()=>{closePopup();if(state.modeKey&&state.modeKey!=='base')api.disable?.();else api.shop?.();},skins.logo,'Play modes'),
    turbo:button(root,'turbo',()=>api.turbo?.(),skins.turbo,'Enable turbo'),
    spin:button(root,'spin',()=>{closePopup();api.spin?.();},skins.spin,'Spin'),
    auto:button(root,'auto',()=>{if(state.running){api.stopAuto?.();closePopup();}else openPopup(popup==='auto'?null:'auto');},skins.auto,'Autoplay'),
    up:button(root,'up',()=>api.adjust?.(1),skins.up,'Increase bet'),
    down:button(root,'down',()=>api.adjust?.(-1),skins.down,'Decrease bet')
  };
  const betClick=el('button','studio-bet-hit',root);betClick.type='button';betClick.setAttribute('aria-label','Bet amount');betClick.onclick=()=>{if(!betClick.disabled)openPopup(popup==='bet'?null:'bet');};
  const skip=el('button','studio-skip',root);skip.type='button';skip.setAttribute('aria-label','Skip bonus');
  skip.innerHTML='<svg viewBox="0 0 74 54" aria-hidden="true"><path d="M2 2 27 27 2 52V2Zm23 0 25 25-25 25V2ZM54 2h9v50h-9z"/></svg><span>SKIP<small>BONUS</small></span>';
  skip.onclick=()=>{if(!bonusSkip.available||bonusSkip.requested)return;let noConfirm=false;try{noConfirm=localStorage.getItem(SKIP_PREF)==='1';}catch{}if(noConfirm)bonusSkip.confirm();else{bonusSkip.confirming=true;showSkipConfirm();}};
  function showSkipConfirm(){
    closePopup();const wrap=el('div','studio-confirm-wrap',document.body);wrap.setAttribute('role','presentation');
    const modal=el('section','studio-confirm-panel',wrap);modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Skip bonus confirmation');
    const title=el('h1','',modal);title.textContent='SKIP BONUS';const sub=el('p','studio-confirm-subtitle',modal);sub.textContent=`${state.freeSpins} free spin${state.freeSpins===1?'':'s'} left`;
    const p=el('p','',modal);p.textContent='Jump to the end of this bonus and show its total win. The result stays the same.';
    const label=el('label','studio-check',modal),check=el('input','',label);check.type='checkbox';label.append(" Don't ask again");
    const footer=el('div','studio-confirm-actions',modal),cancel=el('button','',footer),confirm=el('button','primary',footer);cancel.textContent='CANCEL';confirm.textContent='SKIP BONUS';
    const finish=accepted=>{window.removeEventListener('keydown',keys);wrap.remove();if(accepted){if(check.checked)try{localStorage.setItem(SKIP_PREF,'1');}catch{}bonusSkip.confirm();}else bonusSkip.cancel();};
    const keys=e=>{if(e.key==='Escape'){e.preventDefault();finish(false);}if(e.key==='Tab'){const nodes=[check,cancel,confirm],i=nodes.indexOf(document.activeElement);e.preventDefault();nodes[(i+(e.shiftKey?2:1))%3].focus();}};
    cancel.onclick=()=>finish(false);confirm.onclick=()=>finish(true);wrap.onclick=e=>{if(e.target===wrap)finish(false);};window.addEventListener('keydown',keys);cancel.focus();
    host.addEventListener('studio-dispose',()=>finish(false),{once:true});
  }
  function openPopup(kind){
    closePopup();if(!kind)return;popup=kind;popupNode=el('section','studio-popup studio-popup-'+kind,popupHost);popupNode.setAttribute('role','dialog');popupNode.setAttribute('aria-label',kind==='bet'?'Play amount options':kind==='auto'?'Autoplay rounds':'Settings');
    if(kind==='settings'){
      const grid=el('div','studio-settings',popupNode);
      for(const [title,key]of [['Music','music'],['SFX','sfx']]){const line=el('label','',grid),text=el('span','',line);text.textContent=title;const input=el('input','',line);input.type='range';input.min=0;input.max=100;input.value=state[key]??100;input.setAttribute('aria-label',`${title} volume`);input.oninput=()=>api[key]?.(Number(input.value));}
      const info=el('button','studio-info-button',grid);info.textContent='GAME INFORMATION';info.onclick=()=>{closePopup();api.info?.();};
    }else{
      const title=el('h2','',popupNode);title.textContent=kind==='auto'?'AUTOPLAY':`${state.social?'SPIN':'BET'} AMOUNT`;
      const sub=el('p','studio-popup-sub',popupNode);sub.textContent=kind==='auto'?'SELECT NUMBER OF ROUNDS':`SELECT ${state.social?'SPIN':'BET'} AMOUNT`;
      const options=el('div','studio-options',popupNode);
      const levels=kind==='auto'?[10,25,50,100,200,500,1000,9999]:state.levels||[];
      levels.forEach((value,index)=>{const option=el('button','studio-option',options);option.type='button';option.setAttribute('role','option');option.textContent=kind==='auto'?(value===9999?'\u221e':String(value)):state.levelLabels[index];option.setAttribute('aria-selected',String(kind==='auto'?state.autoChoice===value:state.baseBet===value));option.onclick=()=>{if(kind==='auto')api.chooseAuto?.(value);else api.setBet?.(value);closePopup();};});
    }
    updatePopupPosition();fitOptions();document.fonts?.ready?.then(fitOptions);
  }
  // Bet labels vary a lot by currency ("$1.00" vs "CA$1,000.00"). Measure the widest one so the grid
  // drops to fewer columns instead of letting amounts spill out of their boxes.
  function fitOptions(){const grid=popup==='bet'&&popupNode?popupNode.querySelector('.studio-options'):null;if(!grid||!grid.firstElementChild)return;grid.style.gridTemplateColumns='max-content';const widest=Math.ceil(grid.firstElementChild.getBoundingClientRect().width);grid.style.gridTemplateColumns='';if(widest>0)grid.style.setProperty('--studio-option-min',`${widest}px`);}
  function updatePopupPosition(){if(!popupNode)return;const anchor=popup==='settings'?btn.menu.node:popup==='bet'?betClick:btn.auto.node;const a=anchor.getBoundingClientRect(),maxW=Math.min(innerWidth-24,popup==='settings'?340:popup==='bet'?420:360);popupNode.style.maxWidth=`${maxW}px`;popupNode.style.width=`${maxW}px`;popupNode.style.left=`${Math.max(12,Math.min(innerWidth-maxW-12,a.left+a.width/2-maxW/2))}px`;popupNode.style.bottom=`${Math.max(14,innerHeight-a.top+14)}px`;}
  function layout(){
    const w=innerWidth,h=innerHeight,phone=h>w&&w<720,landscape=h<=450&&w>h;
    host.classList.toggle('is-phone',phone);host.classList.toggle('is-bonus',bonus);
    const design=phone?1166:bonus?2194:2324;
    let scale,bottom;
    if(phone){const s=w/1080;scale=Math.min(.89*s,(w-32)/1166);bottom=Math.max(34,80*s);root.style.height='440px';box(main,0,290,1166,150);box(controls,262,44,642,172);box(betTile,462.5,313,241,104);
      // phone: every button about 12% bigger, menu and mode buttons pulled in towards the spin button
      btn.menu.place(146,130,204,204,204/156);btn.logo.place(1020,130,204,204,204/225);btn.spin.place(583,130,300,300,300/268);btn.auto.place(816,130,128,140,1.17);btn.up.place(764,365,104,104);btn.down.place(402,365,104,104);
      btn.turbo.place(bonus?1109.5:350,bonus?141.5:130,bonus?95:118,bonus?93:140,bonus?.65:1.17);
      reads.balance.place(40,342,403,30,49,296);reads.win.place(1126,342,403,30,49,296,'right');reads.bet.place(583,342,403,30,49,205,'center');reads.total.place(330.5,126,169,30,46,239);reads.free.place(746.5,126,167,30,43,200,'center');box(betClick,462.5,300,241,140);box(skip,881.5,59,164.5,151);
    }else{
      const screenScale=Math.min(w/1920,h/1080),boost=landscape?1:Math.max(1,Math.min(1.25,10.5/(25*.5*screenScale)));
      scale=screenScale*(landscape?.667:.5)*boost;scale=Math.min(scale,(w-24)/design);bottom=(landscape?18:28)*screenScale;root.style.height='268px';box(main,bonus?426:427,58,bonus?1473:1305,152);box(controls,1759,58,565,152);
      btn.menu.place(78,134,156,152);btn.logo.place(292.5,134,225,226);btn.spin.place(2032.5,134,268,268);btn.auto.place(2235.5,134,110,120);btn.turbo.place(bonus?1832:1837.5,134,110,120);btn.up.place(1667.5,111,90,46);btn.down.place(1667.5,157,90,46);
      reads.balance.place(474,120,169.5,31,54,330);reads.win.place(871,120,169.5,31,54,390);reads.bet.place(bonus?1540:1373,120,169.5,31,54,bonus?235:242);reads.free.place(871,120,169.5,31,54,210);reads.total.place(1140,120,169.5,31,54,330);box(betClick,bonus?1516:1349,58,bonus?280:291,152);box(skip,1926,58,268,152);
    }
    root.style.width=`${design}px`;root.style.left=`${w/2-design*scale/2}px`;root.style.bottom=`${bottom}px`;root.style.transform=`scale(${scale})`;root.style.transformOrigin='bottom left';
    btn.spin.node.hidden=btn.auto.node.hidden=btn.up.node.hidden=btn.down.node.hidden=bonus;btn.logo.node.hidden=bonus&&phone;reads.total.node.hidden=reads.free.node.hidden=!bonus;reads.win.node.hidden=bonus&&!phone;controls.hidden=bonus&&!phone;betTile.hidden=!phone;betClick.disabled=bonus;
    lastSignature=''; // Refit amounts after viewport/configuration changes.
    updatePopupPosition();
  }
  const pointer=e=>{if(popup&&!host.contains(e.target))closePopup();};
  const keys=e=>{if(e.defaultPrevented||e.repeat)return;if(e.key==='Escape')closePopup();if(e.code==='Space'&&!state.spacebarDisabled&&!bonus&&!popup&&!bonusSkip.confirming&&!state.infoOpen&&!state.buyOpen&&!e.target.closest('input,textarea,select,[contenteditable=true]')){e.preventDefault();api.spin?.();}};
  window.addEventListener('pointerdown',pointer);window.addEventListener('keydown',keys);
  function tick(){if(disposed)return;state=api.getState();const ls=`${innerWidth}/${innerHeight}/${bonus?1:0}`;if(ls!==layoutSignature){layoutSignature=ls;layout();}
    const signature=JSON.stringify([state,bonusSkip.available,bonusSkip.requested,popup]);
    if(signature!==lastSignature){lastSignature=signature;host.hidden=!!state.buyOpen||!!state.replayHidden;host.dataset.mode=state.modeKey||'base';
      reads.balance.set('BALANCE',state.balance||'0.00');reads.win.set('WIN',bonus?state.spinWin||state.win||'0.00':state.win||'0.00');reads.total.set('TOTAL WIN',state.win||'0.00');reads.free.set('FREE SPINS',String(state.freeSpins||0));reads.bet.set(bonus?(state.social?'SPIN':'BET'):state.modeTitle||(state.social?'SPIN':'BET'),state.bet||'0.00');
      btn.menu.state(false,popup==='settings');btn.logo.state(bonus||state.shopDisabled,false,state.modeKey&&state.modeKey!=='base'?skins.off:skins.logo);btn.logo.label(state.modeKey&&state.modeKey!=='base'?'Disable active mode':state.social?'Play menu':'Buy menu');
      btn.turbo.state(!!state.turboDisabled,state.turbo!=='off');btn.turbo.label(state.turbo==='off'?'Enable turbo':state.turbo==='turbo'?'Enable super turbo':'Disable turbo');btn.turbo.node.classList.toggle('is-twin',state.turbo==='superturbo');
      btn.spin.state(!!state.spinDisabled,false,state.running||state.roundActive?skins.stop:skins.spin);btn.spin.label(state.running?'Stop Autoplay':state.roundActive?'Stop':'Spin');btn.spin.count(state.running?(Number(state.autoCount)>=9999?'\u221e':String(state.autoCount||'')):state.autoChoice?(state.autoChoice>=9999?'\u221e':String(state.autoChoice)):'');
      btn.auto.state(!!state.autoDisabled,state.running||!!state.autoChoice);btn.auto.label(state.running?'Stop Autoplay':'Autoplay');btn.up.state(!state.canInc);btn.down.state(!state.canDec);btn.up.label(state.social?'Increase spin':'Increase bet');btn.down.label(state.social?'Decrease spin':'Decrease bet');betClick.disabled=bonus||!!state.betDisabled;betClick.setAttribute('aria-label',state.social?'Open quick spin menu':'Open quick bet menu');
      skip.hidden=!bonus||!bonusSkip.available;skip.disabled=bonusSkip.requested;skip.classList.toggle('is-skipping',bonusSkip.requested);if(popup&&((state.roundActive&&popup!=='settings')||state.infoOpen||state.buyOpen))closePopup();
    }
    raf=requestAnimationFrame(tick);
  }
  layout();tick();return()=>{disposed=true;cancelAnimationFrame(raf);window.removeEventListener('pointerdown',pointer);window.removeEventListener('keydown',keys);closePopup();host.dispatchEvent(new Event('studio-dispose'));host.remove();};
}
