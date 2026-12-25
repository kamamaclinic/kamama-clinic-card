const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
async function helpers(){return import('../src/notification-settings.mjs')}
async function fixture({loadError=false,writeError=false}={}){
 const api=await helpers();const server={...api.DEFAULT_NOTIFICATION_SETTINGS,updated_at:'old'};const writes=[];
 const client={from(table){
  assert.equal(table,'notification_settings');
  return {
   select(){
    return {eq(key,id){
     assert.equal(id,'main');
     return {async maybeSingle(){return loadError?{error:{message:'test'}}:{data:{...server},error:null}}};
    }};
   },
   update(patch){
    return {eq(key,id){
     assert.equal(id,'main');
     return {select(){
      return {async single(){
       writes.push({...patch});
       if(writeError)return {data:null,error:{message:'test'}};
       Object.assign(server,patch);return {data:{...server},error:null};
      }};
     }};
    }};
   }
  };
 }};
 return {api,server,writes,client};
}
let transformed;
async function component(name,f,props={}){
 if(!transformed){const {transformWithOxc}=await import('../node_modules/vite/dist/node/index.js');const s=fs.readFileSync(require('node:path').join(__dirname,'../src/main.jsx'),'utf8');transformed=(await transformWithOxc(s.slice(s.indexOf('function NotificationSettings('),s.indexOf('function Admin(){')),'settings.jsx',{jsx:{runtime:'classic'}})).code;}
 const slots=[],effects=[];let cursor=0;const browser={location:{href:'unchanged'}};
 const ctx={...f.api,supabase:f.client,window:browser,Card:'Card',Button:'Button',Bell:'Bell',Settings:'Settings',ShieldCheck:'ShieldCheck',LogOut:'LogOut',downloadCardBackup:async()=>{},Number,
  React:{createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(c=>c!==null&&c!==undefined&&c!==false)})},
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value}]},
  useRef(initial){const i=cursor++;if(!(i in slots))slots[i]={current:initial};return slots[i]},
  useEffect(fn){const i=cursor++;if(!(i in slots)){slots[i]=true;effects.push(fn)}}};
 vm.createContext(ctx);vm.runInContext(transformed,ctx);
 function render(){cursor=0;return ctx[name](props)}
 let tree=render();for(const effect of effects)effect();await new Promise(resolve=>setImmediate(resolve));tree=render();
 return {render,browser,tree};
}
function nodes(tree){if(!tree||typeof tree!=='object')return [];return [tree,...(tree.children||[]).flatMap(nodes)]}
function text(tree){if(typeof tree==='string'||typeof tree==='number')return String(tree);return (tree?.children||[]).map(text).join(' ')}
test('inactivity checkbox saves immediately and remains checked with two months after reopening settings',async()=>{
 const f=await fixture();const first=await component('NotificationSettings',f);
 let checkbox=nodes(first.tree).find(n=>n.type==='input'&&n.props.type==='checkbox');assert.equal(checkbox.props.checked,false);
 await checkbox.props.onChange({target:{checked:true}});assert.equal(f.server.notify_card_inactivity,true);
 const reopened=await component('NotificationSettings',f);checkbox=nodes(reopened.tree).find(n=>n.type==='input'&&n.props.type==='checkbox');assert.equal(checkbox.props.checked,true);
 assert(nodes(reopened.tree).some(n=>n.type==='input'&&n.props.max==='24'&&n.props.value===2));
 assert.deepEqual(Object.keys(f.writes[0]).sort(),['notify_card_inactivity','updated_at']);
});
test('turning the reminder off is also persisted and unrelated settings remain unchanged',async()=>{
 const f=await fixture();f.server.notify_card_inactivity=true;const screen=await component('NotificationSettings',f);await nodes(screen.tree).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:false}});
 assert.equal(f.server.notify_card_inactivity,false);assert.equal(f.server.card_half_year_days,183);assert.equal(f.server.notify_card_purchase,true);
});
test('failed saves show an error and do not pretend the checkbox was saved',async()=>{
 const f=await fixture({writeError:true});const screen=await component('NotificationSettings',f);await nodes(screen.tree).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
 const tree=screen.render();assert(nodes(tree).some(n=>n.props.role==='alert'));assert.equal(nodes(tree).find(n=>n.type==='input'&&n.props.type==='checkbox').props.checked,false);assert.equal(f.server.notify_card_inactivity,false);
});
test('failed settings loads do not expose editable fallback defaults',async()=>{
 const f=await fixture({loadError:true});const screen=await component('NotificationSettings',f);assert.equal(nodes(screen.tree).filter(n=>n.type==='input').length,0);assert(nodes(screen.tree).some(n=>n.props.role==='alert'));assert.equal(f.writes.length,0);
});
test('numeric settings persist on blur and half-year is a separate noneditable explanation',async()=>{
 const f=await fixture();const screen=await component('NotificationSettings',f);const input=nodes(screen.tree).find(n=>n.type==='input'&&n.props.value===30);await input.props.onBlur({target:{value:'21'}});assert.equal(f.server.card_expiry_days,21);assert.equal(f.server.card_half_year_days,183);assert(!nodes(screen.render()).some(n=>n.type==='input'&&n.props.value===183));assert(text(screen.render()).includes('כחצי שנה'));
 for(const value of ['',0,366,1.5])assert.throws(()=>f.api.normalizeNotificationValue('card_expiry_days',value));
 assert.throws(()=>f.api.normalizeNotificationValue('card_half_year_days',183));
});
test('both administration pages expose cards, gifts and settings; backup stays inside settings',async()=>{
 const f=await fixture();for(const activePage of ['cards','gifts']){const screen=await component('AdminHeader',f,{activePage,onSignOut(){}});const value=text(screen.tree);for(const label of ['כרטיסיות','שוברי מתנה','הגדרות'])assert(value.includes(label));assert(!value.includes('הורדת גיבוי'));const toggle=nodes(screen.tree).find(n=>n.type==='button'&&n.props['aria-expanded']===false);toggle.props.onClick();assert(nodes(screen.render()).some(n=>typeof n.type==='function'&&n.type.name==='NotificationSettings')); }
});
test('navigation is blocked synchronously while a settings save is in progress',async()=>{
 const f=await fixture();const screen=await component('AdminHeader',f,{activePage:'cards',onSignOut(){}});const messages=nodes(screen.tree).find(n=>n.type==='button'&&n.props['aria-expanded']===false);messages.props.onClick();
 const settings=nodes(screen.render()).find(n=>typeof n.type==='function'&&n.type.name==='NotificationSettings');settings.props.onSavingChange(true);
 const gifts=nodes(screen.tree).find(n=>n.type==='button'&&text(n)==='שוברי מתנה');gifts.props.onClick();assert.equal(screen.browser.location.href,'unchanged');settings.props.onSavingChange(false);gifts.props.onClick();assert.equal(screen.browser.location.href,'/admin/gifts');
});
