export const DEFAULT_NOTIFICATION_SETTINGS = {
  id:'main', card_half_year_days:183, card_expiry_days:30, gift_expiry_days:30,
  notify_card_purchase:true, notify_gift_purchase:true, notify_card_transactions:false,
  notify_card_inactivity:false, card_inactivity_months:2
};
const switches = new Set(['notify_card_purchase','notify_gift_purchase','notify_card_transactions','notify_card_inactivity']);
const dayFields = new Set(['card_expiry_days','gift_expiry_days']);

export function normalizeNotificationValue(field,value){
  if(switches.has(field)){
    if(typeof value!=='boolean') throw new Error('הסימון אינו תקין.');
    return value;
  }
  const maximum=field==='card_inactivity_months'?24:dayFields.has(field)?365:null;
  if(maximum===null) throw new Error('לא ניתן לשנות את השדה הזה מכאן.');
  const number=Number(value);
  if(String(value).trim()==='' || !Number.isInteger(number) || number<1 || number>maximum)
    throw new Error(`יש להזין מספר שלם בין 1 ל-${maximum}.`);
  return number;
}

export async function loadNotificationSettings(client){
  const {data,error}=await client.from('notification_settings').select('*').eq('id','main').maybeSingle();
  if(error || !data) throw new Error('לא ניתן לטעון את ההגדרות השמורות. נסה שוב; לא בוצע שינוי בהגדרות.');
  return {...DEFAULT_NOTIFICATION_SETTINGS,...data};
}

export async function saveNotificationField(client,field,value){
  const normalized=normalizeNotificationValue(field,value);
  const {data,error}=await client.from('notification_settings')
    .update({[field]:normalized,updated_at:new Date().toISOString()})
    .eq('id','main').select('*').single();
  if(error || !data || data[field]!==normalized)
    throw new Error('השינוי לא נשמר. נסה שוב לפני המעבר למסך אחר.');
  return {...DEFAULT_NOTIFICATION_SETTINGS,...data};
}
