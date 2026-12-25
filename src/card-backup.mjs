export const BACKUP_TABLES = ['clients','gift_vouchers','notification_log','notification_settings','transactions'];

export function validateCardBackup(snapshot){
  if(snapshot?.format !== 'kamama-card-business-backup-v1') throw new Error('פורמט הגיבוי אינו תקין.');
  const names = Object.keys(snapshot.data || {}).sort();
  if(names.join(',') !== BACKUP_TABLES.join(',')) throw new Error('הגיבוי אינו כולל את כל טבלאות המערכת.');
  if((snapshot.schema?.tables || []).map(t=>t.name).sort().join(',') !== names.join(',')) throw new Error('מבנה הטבלאות חסר בגיבוי.');
  for(const name of names){
    const rows=snapshot.data[name];
    if(!Array.isArray(rows) || new Set(rows.map(r=>r.id)).size !== rows.length) throw new Error('רשומות הגיבוי אינן תקינות.');
  }
  const clients=new Set(snapshot.data.clients.map(c=>c.id));
  if(snapshot.data.transactions.some(t=>t.client_id && !clients.has(t.client_id))) throw new Error('חסרות כרטיסיות עבור פעולות בהיסטוריה.');
  return Object.fromEntries(names.map(name=>[name,snapshot.data[name].length]));
}

export async function downloadCardBackup(client){
  const {data:snapshot,error}=await client.rpc('export_card_backup');
  if(error) throw new Error('לא ניתן ליצור גיבוי כרגע. ודא שאתה מחובר כמנהל ונסה שוב.');
  const counts=validateCardBackup(snapshot);
  const blob=new Blob([JSON.stringify(snapshot,null,2)+'\n'],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=`kamama-cards-backup-${new Date(snapshot.snapshot_at).toISOString().replace(/[:.]/g,'-')}.json`;
  document.body.appendChild(link);
  link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  return counts;
}
