const test=require('node:test'),assert=require('node:assert/strict');
const fixture=()=>({format:'kamama-card-business-backup-v1',project_ref:'fixture',snapshot_at:'2026-12-25T22:00:00Z',data:{clients:[{id:'client',view_token:'preserved-link',used_minutes:60}],gift_vouchers:[{id:'gift',code:'preserved-code'}],notification_log:[],notification_settings:[{id:'main'}],transactions:[{id:'tx',client_id:'client',minutes:-60}]},schema:{tables:['clients','gift_vouchers','notification_log','notification_settings','transactions'].map(name=>({name}))}});
test('backup validation preserves all rows and tokens and rejects missing tables or history links',async()=>{
 const {validateCardBackup}=await import('../src/card-backup.mjs');const backup=fixture(),before=JSON.stringify(backup);
 assert.equal(validateCardBackup(backup).transactions,1);assert.equal(JSON.stringify(backup),before);
 const incomplete=fixture();delete incomplete.data.gift_vouchers;assert.throws(()=>validateCardBackup(incomplete));
 const orphan=fixture();orphan.data.transactions[0].client_id='missing';assert.throws(()=>validateCardBackup(orphan));
 const duplicate=fixture();duplicate.data.clients.push({...duplicate.data.clients[0]});assert.throws(()=>validateCardBackup(duplicate));
});
test('download uses the protected RPC, exports the complete snapshot and cleans up the download URL',async()=>{
 const {downloadCardBackup}=await import('../src/card-backup.mjs');const backup=fixture();let blob,clicked=0,removed=0,revoked=0;
 const original={document:global.document,create:URL.createObjectURL,revoke:URL.revokeObjectURL,timer:global.setTimeout};
 try{
  global.document={body:{appendChild(){}},createElement:()=>({click(){clicked++},remove(){removed++}})};
  URL.createObjectURL=b=>(blob=b,'blob:fixture');URL.revokeObjectURL=()=>revoked++;global.setTimeout=fn=>fn();
  const counts=await downloadCardBackup({rpc:async name=>{assert.equal(name,'export_card_backup');return {data:backup,error:null}}});
  assert.equal(counts.clients,1);assert.equal(clicked,1);assert.equal(removed,1);assert.equal(revoked,1);assert.deepEqual(JSON.parse(await blob.text()),backup);
  await assert.rejects(downloadCardBackup({rpc:async()=>({error:{message:'denied'}})}));assert.equal(clicked,1);
 }finally{global.document=original.document;URL.createObjectURL=original.create;URL.revokeObjectURL=original.revoke;global.setTimeout=original.timer;}
});
