const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/main.jsx'),'utf8');
function fixture({accept=true,remaining=240,archive=false,failInsert=false}={}){
 const client={id:'fixture-client',name:'Synthetic Client',card_number:17,total_minutes:300,used_minutes:300-remaining,expires_at:'2099-12-31',note:'Keep history',view_token:'unchanged-token'};
 const untouched={id:'other-client',used_minutes:12,note:'Preserve'};
 const writes=[],prompts=[],alerts=[],history=[],notices=[],busy={current:false};
 const ctx={selected:client,showArchive:archive,txInFlight:busy,desc:'Synthetic treatment',Number,Math,
  confirm:message=>(prompts.push(message),accept),alert:message=>alerts.push(message),setSavingTx:()=>{},
  notify:async(...args)=>notices.push(args),load:async()=>{},loadAdminHistory:async()=>{},
  supabase:{from(table){return {
   insert(row){return {select(){return {async single(){if(failInsert)return {error:{message:'Synthetic storage failure'}};history.push({...row});writes.push({table,row});return {data:{id:'fixture-transaction'}};}};}};},
   update(patch){return {async eq(column,id){assert.equal(id,client.id);writes.push({table,patch});Object.assign(client,patch);return {error:null};}};}
  };}}
 };
 const start=source.indexOf('  function applyMinutes('),end=source.indexOf('  async function quickCharge300()',start);
 vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
 return {ctx,client,untouched,writes,prompts,alerts,history,notices};
}
test('every preset requires confirmation with client, amount and resulting balance, then records the exact deduction',async()=>{
 for(const minutes of [45,60,90,120]){
  const f=fixture();await f.ctx.applyMinutes(minutes);
  assert.equal(f.prompts.length,1);assert(f.prompts[0].includes('Synthetic Client'));assert(f.prompts[0].includes(`דקות לניקוב: ${minutes}`));assert(f.prompts[0].includes(`יתרה לאחר הניקוב: ${240-minutes} דקות`));
  assert.equal(f.client.used_minutes,60+minutes);assert.equal(f.history[0].minutes,-minutes);assert.equal(f.notices.length,1);
  assert.equal(f.client.view_token,'unchanged-token');assert.equal(f.client.note,'Keep history');assert.equal(f.untouched.used_minutes,12);
 }
});
test('cancelling confirmation leaves balances, history and notification delivery untouched',async()=>{
 const f=fixture({accept:false});await f.ctx.applyMinutes(60);assert.equal(f.writes.length,0);assert.equal(f.notices.length,0);assert.equal(f.client.used_minutes,60);assert.equal(f.ctx.txInFlight.current,false);
});
test('custom minutes use the same confirmation and reject empty, negative, fractional and invalid input without writing',async()=>{
 const valid=fixture();await valid.ctx.applyMinutes('75');assert.equal(valid.history[0].minutes,-75);assert.equal(valid.prompts.length,1);
 for(const value of ['',0,-45,'-60','1.5','NaN','Infinity']){const f=fixture();await f.ctx.applyMinutes(value);assert.equal(f.writes.length,0);assert.equal(f.prompts.length,0);assert.equal(f.alerts.length,1);}
});
test('insufficient balance and archived cards cannot be punched',async()=>{
 for(const options of [{remaining:30},{archive:true}]){const f=fixture(options);await f.ctx.applyMinutes(60);assert.equal(f.writes.length,0);assert.equal(f.prompts.length,0);}
});
test('rapid repeated clicks cannot create two transactions while a save is pending',async()=>{
 const f=fixture();await Promise.all([f.ctx.applyMinutes(60),f.ctx.applyMinutes(60)]);assert.equal(f.history.length,1);assert.equal(f.client.used_minutes,120);assert.equal(f.prompts.length,1);
});
test('a failed history insert never modifies the card balance or sends a notification',async()=>{
 const f=fixture({failInsert:true});await f.ctx.applyMinutes(60);assert.equal(f.client.used_minutes,60);assert.equal(f.writes.length,0);assert.equal(f.notices.length,0);assert.equal(f.alerts.length,1);assert.equal(f.ctx.txInFlight.current,false);
});
test('the card index starts collapsed; search results display without opening it',()=>{
 const start=source.indexOf('  const displayedClients = showArchive ? archivedClients : clients;');const end=source.indexOf('  async function check()',start);
 assert(source.includes('const [showIndex,setShowIndex]=useState(false)'));
 function visible(query,showIndex){const ctx={query,showIndex,showArchive:false,clients:[{id:'one',name:'Synthetic One',phone:'0501111111',card_number:17},{id:'two',name:'Synthetic Two',phone:'0502222222',card_number:18}],archivedClients:[]};vm.createContext(ctx);vm.runInContext(source.slice(start,end)+';this.result=visibleClients.map(c=>c.id)',ctx);return Array.from(ctx.result);}
 assert.deepEqual(visible('',false),[]);assert.deepEqual(visible('  ',false),[]);assert.deepEqual(visible('One',false),['one']);assert.deepEqual(visible('050222',false),['two']);assert.deepEqual(visible('',true),['one','two']);
});
