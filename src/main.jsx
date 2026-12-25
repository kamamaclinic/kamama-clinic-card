import { displayDate } from './date-format.mjs'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { supabase } from './supabaseClient'
import { Clock, Eye, Lock, LogOut, Minus, Plus, Search, ShieldCheck, Copy, Trash2, Gift, MessageCircle, Printer, CalendarClock, Phone, Globe, MapPin, CheckCircle2, Bell, Mail, Pencil, Settings } from 'lucide-react'
import { motion } from 'framer-motion'
import './styles.css'
import { downloadCardBackup } from './card-backup.mjs'
import { DEFAULT_NOTIFICATION_SETTINGS, loadNotificationSettings, normalizeNotificationValue, saveNotificationField } from './notification-settings.mjs'
import { cardNotificationNotice, isTransientCardNotice } from './notification-notice.mjs'

const CARD_SIZE = 300

function minutesToText(minutes){
  const safe = Math.max(0, Number(minutes||0));
  const h = Math.floor(safe/60); const m = safe%60;
  if(h && m) return `${h} שעות ו-${m} דקות`;
  if(h) return h === 1 ? 'שעה אחת' : `${h} שעות`;
  return `${m} דקות`;
}

function isExpired(date){
  if(!date) return false;
  const today = new Date(); today.setHours(0,0,0,0);
  const target = new Date(date); target.setHours(23,59,59,999);
  return target < today;
}

function isExpiringSoon(date){
  if(!date) return false;
  const today = new Date(); today.setHours(0,0,0,0);
  const target = new Date(date); target.setHours(23,59,59,999);
  const days = (target - today) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 30;
}

function oneYearFromToday(){
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0,10);
}

function addOneYear(date){
  const d = new Date(date || new Date());
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0,10);
}

function generateGiftCode(){
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const code = 'GIFT-' + Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('').toUpperCase();
  return code;
}

function giftStatus(gift){
  if(gift.redeemed) return { label:'נוצל', color:'#777', border:'#777' };
  if(isExpired(gift.expiry_date)) return { label:'פג תוקף', color:'#ff4d4f', border:'#ff4d4f' };
  if(isExpiringSoon(gift.expiry_date)) return { label:'עומד לפוג בקרוב', color:'#ffb84d', border:'#ffb84d' };
  return { label:'פעיל', color:'#059669', border:'#059669' };
}

function cardStatus(card){
  const remaining = Math.max(0, Number(card.total_minutes||0) - Number(card.used_minutes||0));

  if(remaining <= 0) return { label:'הכרטיסייה הסתיימה', color:'#777', border:'#777' };
  if(isExpired(card.expires_at)) return { label:'פג תוקף', color:'#ff4d4f', border:'#ff4d4f' };
  if(isExpiringSoon(card.expires_at)) return { label:'פג תוקף בקרוב', color:'#ffb84d', border:'#ffb84d' };

  return { label:'פעיל', color:'#059669', border:'#059669' };
}

function giftLink(code){
  return `${window.location.origin}/gift/${code}`;
}

function validEmail(value){
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

async function sendAdminNotification(session, event, payload){
  const response = await fetch('/api/send-card-notification', {
    method:'POST',
    headers:{
      'content-type':'application/json',
      authorization:`Bearer ${session?.access_token || ''}`
    },
    body:JSON.stringify({event, ...payload})
  });
  const data = await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error || 'לא ניתן לשלוח הודעה כרגע.');
  return data;
}

function whatsappGiftMessage(gift){
  const from = gift.from_name ? `\nהמתנה נשלחה באהבה מאת ${gift.from_name}.` : '';
  return `שלום ${gift.recipient_name || ''} 🌿

איזה כיף, מחכה לך שובר מתנה לטיפול אצל יניב מלמד.${from}

פרטי השובר, משך הטיפול והתוקף מופיעים בקישור הבא:
${giftLink(gift.code)}

לתיאום מומלץ לשלוח הודעת וואטסאפ למספר 0524204411.`;
}

function getRoute(){
  const parts = window.location.pathname.split('/').filter(Boolean)

  return {
    section: parts[0] || 'admin',
    page: parts[1] || '',
    token: parts[1] || null
  }
}

function Card({children, className=''}){ return <div className={`card ${className}`}>{children}</div> }
function Button({children,onClick,type='button',variant='',disabled=false}){ return <button type={type} disabled={disabled} onClick={onClick} className={`btn ${variant}`}>{children}</button> }
function Stat({icon:Icon,label,value}){ return <div className="stat"><div className="statLabel"><Icon size={16}/>{label}</div><div className="statValue">{value}</div></div> }

function ClientCard({card, history=[], historyError='', onRetryHistory, emailEditor=false, onSaveEmail}){
  const expired = isExpired(card.expires_at)
  const status = cardStatus(card)
  const remaining = expired ? 0 : Math.max(0, card.total_minutes - card.used_minutes)
  const percent = Math.round((remaining / CARD_SIZE) * 100)
  const progressWidth = Math.max(0, Math.min(100, percent))
  const [email,setEmail] = useState(card.email || '')
  const [emailStatus,setEmailStatus] = useState('')
  const [editingEmail,setEditingEmail] = useState(!card.email)

  useEffect(()=>{
    setEmail(card.email || '');
    setEmailStatus('');
    setEditingEmail(!card.email);
  },[card.id, card.email])

  async function saveEmail(){
    const cleanEmail = email.trim();
    if(cleanEmail && !validEmail(cleanEmail)){
      setEmailStatus('יש להזין כתובת אימייל תקינה.');
      return;
    }
    try{
      await onSaveEmail?.(cleanEmail);
      setEmailStatus(cleanEmail ? 'כתובת האימייל נשמרה. מעתה יישלחו אליה עדכונים ותזכורות.' : 'כתובת האימייל הוסרה.');
      setEditingEmail(!cleanEmail);
    }catch(error){
      setEmailStatus(error.message || 'לא ניתן לשמור את כתובת האימייל כרגע.');
    }
  }

  return <motion.div initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} className="clientWrap">
    <Card>
      <div className="hero">
        <div className="pill"><Eye size={16}/> צפייה בכרטיסייה</div>
        <h1>שלום {card.name}</h1>
        <p>כאן אפשר לראות את יתרת הזמן בכרטיסיית הטיפולים שלך.</p>
      </div>

      <div className="content">
        {(
          <div className="infoBox" style={{border:`2px solid ${status.border}`}}>
            <b style={{color:status.color}}>
              {status.label}
            </b>
          </div>
        )}

        <div className="statsGrid">
          <Stat icon={ShieldCheck} label="מספר כרטיסייה" value={card.card_number ? `#${card.card_number}` : '—'} />
          <Stat icon={Clock} label="יתרה זמינה" value={minutesToText(remaining)} />
          <Stat icon={ShieldCheck} label="בתוקף עד" value={displayDate(card.expires_at) || 'לא הוגדר'} />
        </div>

        <div className="progressText">
          <span>יתרה ביחס לכרטיסייה רגילה</span>
          <span>{percent}%</span>
        </div>
        <div className="progress"><div style={{width:`${progressWidth}%`}} /></div>

<div className="infoBox">
  <b>📅 קביעת טיפול</b>

  <p>
    רוצה לקבוע טיפול חדש? לחץ על הכפתור כדי לראות את הזמנים הפנויים.
  </p>

  <Button
    variant="green"
    onClick={() =>
      window.open(
        "https://kamama-booking.vercel.app/",
        "_blank"
      )
    }
  >
    📅 קביעת טיפול
  </Button>
</div>
        
        <div className="infoBox">
          <b>פרטים</b>
          <p>נוסף בתאריך: {displayDate(card.purchased_at) || '—'}</p>
          <p>הערה: {card.note || '—'}</p>
        </div>

        {emailEditor && <div className="infoBox">
          <b><Mail size={16}/> עדכונים למייל</b>
          {editingEmail ? <>
            <p>אפשר להשאיר ריק. אם תוזן כתובת אימייל, יישלחו אליה עדכונים ותזכורות לכרטיסייה.</p>
            <div className="emailEditor">
              <input type="email" dir="ltr" placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)} />
              <Button onClick={saveEmail} variant="green">שמירה</Button>
            </div>
            {card.email && <Button onClick={()=>{ setEmail(card.email); setEditingEmail(false); setEmailStatus('') }} variant="outline">ביטול</Button>}
          </> : <div className="savedEmailState">
            <p>כתובת אימייל לעדכונים נשמרה בכרטיסייה.</p>
            <Button onClick={()=>setEditingEmail(true)} variant="outline"><Pencil size={16}/> עריכת אימייל</Button>
          </div>}
          {emailStatus && <small className={emailStatus.includes('תקינה') || emailStatus.includes('לא ניתן') ? 'error' : 'hint'}>{emailStatus}</small>}
        </div>}

        <h2>היסטוריית פעולות</h2>
        <div className="history">
          {historyError ? <div role="alert"><p className="error">{historyError}</p>{onRetryHistory && <Button onClick={onRetryHistory}>נסה שוב</Button>}</div> : history.length === 0 ? <div className="empty">אין עדיין פעולות בכרטיסייה.</div> : history.map((x)=>
            <div className="histRow" key={x.id}>
              <div>
                <b>{x.description || 'פעולה'}</b>
                <small>{displayDate(x.created_at)}</small>
              </div>
              <b className={x.minutes < 0 ? 'red' : x.minutes > 0 ? 'green' : ''} style={x.minutes === 0 ? {color:'#888'} : {}}>
                {x.minutes > 0 ? '+' : ''}{x.minutes} דק׳
              </b>
            </div>
          )}
        </div>
      </div>
    </Card>
  </motion.div>
}

function ClientPage({token}){
  const [card,setCard]=useState(null); const [history,setHistory]=useState([]); const [loading,setLoading]=useState(true); const [err,setErr]=useState('')
  const [historyError,setHistoryError]=useState('')

  async function load(){
    setLoading(true); setErr(''); setHistoryError(''); setHistory([])
    try {
    const {data,error}=await supabase.rpc('get_client_card',{token})
    if(error){ setErr(error.message); setLoading(false); return }
    if(!data || data.length===0){ setErr('הכרטיסייה לא נמצאה.'); setLoading(false); return }

    const found=data[0]
    const {data:emailData} = await supabase.rpc('get_client_email_by_token',{p_token:token})
    setCard({...found, email:emailData || found.email || ''})

    const {data:tx,error:txError}=await supabase.rpc('get_client_transactions',{token})
    if(txError) setHistoryError('לא ניתן לטעון את היסטוריית הפעולות כרגע. נסה שוב.')
    else setHistory(tx||[])

    } catch {
      setErr('לא ניתן לטעון את הכרטיסייה כרגע. נסה לרענן את הדף.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(()=>{load()},[token])

  if(loading) return <Shell><div className="center">טוען כרטיסייה...</div></Shell>
  if(err) return <Shell><Card><div className="content"><h1>אופס</h1><p>{err}</p></div></Card></Shell>
  async function saveEmail(email){
    const {error} = await supabase.rpc('update_client_email_by_token',{p_token:token,p_email:email})
    if(error) throw new Error('לא ניתן לשמור את כתובת האימייל כרגע.')
    setCard(prev=>({...prev,email}))
  }

  return <Shell><ClientCard card={card} history={history} historyError={historyError} onRetryHistory={load} emailEditor onSaveEmail={saveEmail}/></Shell>
}

function ClientGiftPage({code}){
  const [gift,setGift]=useState(null);
  const [loading,setLoading]=useState(true);
  const [err,setErr]=useState('');

  async function load(){
    setLoading(true);

    const response = await fetch(`/api/gift?code=${encodeURIComponent(code)}`, {cache:'no-store'}).catch(()=>null);
    const payload = response ? await response.json().catch(()=>({})) : {};
    const data = payload.gift;
    const error = response?.ok ? null : {message:'לא ניתן לטעון את השובר כרגע. נסו שוב.'};

    if(error){
      setErr(error.message);
      setLoading(false);
      return;
    }

    if(!data){
      setErr('שובר המתנה לא נמצא.');
      setLoading(false);
      return;
    }

    setGift(data);
    setLoading(false);
  }

  useEffect(()=>{
    load();
  },[code]);

  if(loading){
    return <Shell>
      <div className="center">טוען שובר מתנה...</div>
    </Shell>
  }

  if(err){
    return <Shell>
      <Card>
        <div className="content">
          <h1>אופס</h1>
          <p>{err}</p>
        </div>
      </Card>
    </Shell>
  }

  const status = giftStatus(gift);

  return <Shell>

    <div className="clientWrap">

      <Card>

        <div className="hero">

          <div className="pill">
            <Gift size={16}/> שובר מתנה
          </div>

          <h1>שלום {gift.recipient_name}</h1>

          <p>
            מחכה לך טיפול מתנה 🌿
          </p>

        </div>

        <div className="content">

          <div
            className="infoBox"
            style={{border:`2px solid ${status.border}`}}
          >
            <b style={{color:status.color}}>
              {status.label}
            </b>
          </div>

          <div className="statsGrid">

            <Stat
              icon={CalendarClock}
              label="משך הטיפול"
              value={`${gift.minutes} דקות`}
            />

            <Stat
              icon={ShieldCheck}
              label="בתוקף עד"
              value={displayDate(gift.expiry_date) || '—'}
            />

            <Stat
              icon={Gift}
              label="מספר שובר"
              value={gift.code}
            />

          </div>

          {gift.from_name && (
            <div className="infoBox">
              <b>המתנה מאת</b>
              <p>{gift.from_name}</p>
            </div>
          )}

          <div className="infoBox">
            <b>ברכה</b>
            <p>{gift.blessing || '—'}</p>
          </div>

          <div className="infoBox">
            <b>יצירת קשר</b>

            <p>
              טלפון:
              {' '}
              0524204411
            </p>

            <p>
              אם אין מענה מומלץ ליצור קשר בוואטסאפ.
            </p>

            <p>
              כתובת:
              {' '}
              עזריאל 11, ירושלים
            </p>

            <p>
              אתר:
              {' '}
              www.kamama.co.il
            </p>
          </div>

        </div>

      </Card>

    </div>

  </Shell>
}

function Login({onDone}){
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [err,setErr]=useState(''); const [loading,setLoading]=useState(false)

  async function submit(e){
    e.preventDefault(); setLoading(true); setErr('')
    const {error}=await supabase.auth.signInWithPassword({email,password})
    if(error) setErr('ההתחברות נכשלה. בדוק אימייל וסיסמה.')
    else onDone()
    setLoading(false)
  }

  return <Shell><div className="clientWrap"><Card><div className="hero"><div className="pill"><Lock size={16}/> כניסת מנהל</div><h1>Kamama Clinic Card</h1><p>כניסה מאובטחת לניהול כרטיסיות.</p></div><form onSubmit={submit} className="content form"><input placeholder="אימייל" value={email} onChange={e=>setEmail(e.target.value)} /><input placeholder="סיסמה" type="password" value={password} onChange={e=>setPassword(e.target.value)} />{err && <p className="error">{err}</p>}<Button type="submit" disabled={loading}>{loading?'מתחבר...':'כניסה'}</Button></form></Card></div></Shell>
}

function NotificationSettings({onSavingChange=()=>{}}){
  const [settings,setSettings]=useState(DEFAULT_NOTIFICATION_SETTINGS);
  const [loading,setLoading]=useState(true);
  const [ready,setReady]=useState(false);
  const [saving,setSaving]=useState(false);
  const [status,setStatus]=useState('');
  const [failed,setFailed]=useState(false);
  const saved=useRef(null);
  const inFlight=useRef(false);
  const mounted=useRef(true);

  async function load(){
    setLoading(true);setReady(false);setStatus('');setFailed(false);
    try{
      const value=await loadNotificationSettings(supabase);
      if(mounted.current){saved.current=value;setSettings(value);setReady(true);}
    }catch(error){if(mounted.current){setStatus(error.message);setFailed(true);}}
    finally{if(mounted.current)setLoading(false);}
  }
  useEffect(()=>{mounted.current=true;load();return()=>{mounted.current=false}},[]);

  async function persist(field,value){
    if(!ready || inFlight.current) return false;
    let normalized;
    try{normalized=normalizeNotificationValue(field,value);}
    catch(error){setStatus(error.message);setFailed(true);setSettings(current=>({...current,[field]:saved.current[field]}));return false;}
    if(normalized===saved.current[field]) return true;
    inFlight.current=true;setSaving(true);onSavingChange(true);setFailed(false);setStatus('שומר...');
    setSettings(current=>({...current,[field]:normalized}));
    try{
      const value=await saveNotificationField(supabase,field,normalized);
      saved.current={...saved.current,[field]:value[field],updated_at:value.updated_at};
      if(mounted.current){setSettings(current=>({...current,[field]:value[field]}));setStatus('השינוי נשמר אוטומטית.');}
      return true;
    }catch(error){
      if(mounted.current){setSettings(current=>({...current,[field]:saved.current[field]}));setStatus(error.message);setFailed(true);}
      return false;
    }finally{inFlight.current=false;setSaving(false);onSavingChange(false);}
  }

  async function save(){
    if(!ready || inFlight.current) return;
    for(const field of ['card_expiry_days','gift_expiry_days','card_inactivity_months']){
      if(!await persist(field,settings[field])) return;
    }
    setFailed(false);setStatus('כל השינויים נשמרו.');
  }

  const earlyDays=Number(settings.card_half_year_days)||183;
  return <Card className="notificationSettings"><div className="content">
    <div className="rowBetween"><div><h2><Bell size={19}/> הודעות ותזכורות</h2><p>הודעות נשלחות רק כשיש כתובת אימייל בכרטיסייה או בשובר. הסימונים נשמרים מיד; מספרים נשמרים ביציאה מהשדה.</p></div></div>
    {loading && <p role="status">טוען את ההגדרות השמורות...</p>}
    {status && <p className={failed?'error':'hint'} role={failed?'alert':'status'}>{status}</p>}
    {!loading && !ready && <Button onClick={load} variant="outline">ניסיון טעינה נוסף</Button>}
    {ready && <>
      <h3>תזכורות לפני פקיעת התוקף</h3>
      <div className="infoBox"><b>תזכורת מוקדמת לכרטיסייה</b><p>{earlyDays===183?'כחצי שנה':`${earlyDays} ימים`} לפני פקיעת התוקף ({earlyDays} ימים). נשלחת רק כשנותרה יותר ממחצית הדקות בכרטיסייה.</p></div>
      <div className="fields">
        <label>תזכורת קרובה לכרטיסייה — ימים לפני הפקיעה<input type="number" min="1" max="365" step="1" value={settings.card_expiry_days} disabled={saving} onChange={e=>setSettings({...settings,card_expiry_days:e.target.value})} onBlur={e=>persist('card_expiry_days',e.target.value)}/></label>
        <label>תזכורת לשובר מתנה — ימים לפני הפקיעה<input type="number" min="1" max="365" step="1" value={settings.gift_expiry_days} disabled={saving} onChange={e=>setSettings({...settings,gift_expiry_days:e.target.value})} onBlur={e=>persist('gift_expiry_days',e.target.value)}/></label>
      </div>
      <h3>תזכורת לאחר תקופה ללא טיפול</h3>
      <div className="notificationToggles">
        <label><input type="checkbox" checked={Boolean(settings.notify_card_inactivity)} disabled={saving} onChange={e=>persist('notify_card_inactivity',e.target.checked)}/> הפעלת תזכורת אוטומטית ללא טיפול</label>
      </div>
      <label>כמה חודשים מהטיפול האחרון?<input type="number" min="1" max="24" step="1" disabled={saving || !settings.notify_card_inactivity} value={settings.card_inactivity_months} onChange={e=>setSettings({...settings,card_inactivity_months:e.target.value})} onBlur={e=>persist('card_inactivity_months',e.target.value)}/></label>
      <p className="hint">תזכורת אחת לכל תקופה ללא טיפול, לפי גריעת הדקות האחרונה. נשלחת רק לכרטיסייה בתוקף עם יתרה ואימייל, וכוללת את יתרת הדקות וקישור לקביעת טיפול. חידוש כרטיסייה מתחיל את התקופה מחדש.</p>
      <h3>הודעות על פעולות</h3>
      <div className="notificationToggles">
        <label><input type="checkbox" checked={Boolean(settings.notify_card_purchase)} disabled={saving} onChange={e=>persist('notify_card_purchase',e.target.checked)}/> מייל בעת חידוש או רכישת כרטיסייה</label>
        <label><input type="checkbox" checked={Boolean(settings.notify_gift_purchase)} disabled={saving} onChange={e=>persist('notify_gift_purchase',e.target.checked)}/> מייל רכישה עבור שובר מתנה</label>
        <label><input type="checkbox" checked={Boolean(settings.notify_card_transactions)} disabled={saving} onChange={e=>persist('notify_card_transactions',e.target.checked)}/> מייל על כל טעינה או גריעת זמן בכרטיסייה</label>
      </div>
      <div className="actions"><Button onClick={save} variant="green" disabled={saving}><Settings size={16}/> {saving?'שומר...':'שמירת שינויים'}</Button></div>
    </>}
  </div></Card>
}

function AdminHeader({activePage,onSignOut,busy=false}){
  const [showNotifications,setShowNotifications]=useState(false);
  const [settingsSaving,setSettingsSaving]=useState(false);
  const [backupBusy,setBackupBusy]=useState(false);
  const [backupNotice,setBackupNotice]=useState('');
  const savingRef=useRef(false);
  const blocked=busy||settingsSaving||backupBusy;
  function settingsBusy(value){savingRef.current=value;setSettingsSaving(value);}
  function navigate(path){if(!savingRef.current && !busy && !backupBusy)window.location.href=path;}
  async function exportBackup(){
    if(blocked || savingRef.current)return;
    setBackupBusy(true);setBackupNotice('');
    try{const counts=await downloadCardBackup(supabase);setBackupNotice(`קובץ הגיבוי נשלח להורדה: ${counts.clients} כרטיסיות, ${counts.transactions} פעולות היסטוריה ו-${counts.gift_vouchers} שוברים. שמור אותו במקום פרטי.`);}
    catch(error){setBackupNotice(error.message||'יצירת הגיבוי נכשלה. לא בוצע שינוי בנתונים.');}
    finally{setBackupBusy(false);}
  }
  return <>
    <header className="top">
      <div><div className="pill"><ShieldCheck size={16}/> אזור ניהול</div><h1>{activePage==='gifts'?'שוברי מתנה':'כרטיסיות טיפולים'}</h1>
        <nav className="actions adminNavigation" aria-label="תפריט ניהול">
          <button type="button" className={`btn ${activePage==='cards'?'':'outline'}`} aria-current={activePage==='cards'?'page':undefined} disabled={blocked} onClick={()=>navigate('/admin')}>כרטיסיות</button>
          <button type="button" className={`btn ${activePage==='gifts'?'':'outline'}`} aria-current={activePage==='gifts'?'page':undefined} disabled={blocked} onClick={()=>navigate('/admin/gifts')}>שוברי מתנה</button>
          <button type="button" className="btn outline" aria-expanded={showNotifications} disabled={blocked} onClick={()=>{if(!savingRef.current)setShowNotifications(open=>!open)}}><Bell size={16}/> הודעות</button>
          <Button onClick={exportBackup} variant="outline" disabled={blocked}>{backupBusy?'מכין גיבוי…':'הורדת גיבוי'}</Button>
        </nav>
      </div>
      <Button onClick={()=>{if(!savingRef.current)onSignOut()}} variant="outline" disabled={blocked}><LogOut size={16}/> יציאה</Button>
    </header>
    {backupNotice && <div className="notice" role="status">{backupNotice}</div>}
    {showNotifications && <NotificationSettings onSavingChange={settingsBusy}/>}
  </>
}

function Admin(){
  const [session,setSession]=useState(null);
  const [clients,setClients]=useState([]);
  const [archivedClients,setArchivedClients]=useState([]);
  const [adminHistory,setAdminHistory]=useState([]);
  const [showArchive,setShowArchive]=useState(false);
  const [selectedId,setSelectedId]=useState(null);
  const [query,setQuery]=useState('');
  const [showIndex,setShowIndex]=useState(false);
  const [savingTx,setSavingTx]=useState(false);
  const txInFlight=useRef(false);
  const customMinutesInput=useRef(null);
  const [minutes,setMinutes]=useState('60');
  const [desc,setDesc]=useState('טיפול');
  const [loading,setLoading]=useState(true);
  const [emailNotice,setEmailNotice]=useState('');
  useEffect(()=>{
    if(!isTransientCardNotice(emailNotice)) return;
    const timer=setTimeout(()=>setEmailNotice(''),5000);
    return ()=>clearTimeout(timer);
  },[emailNotice]);
  useEffect(()=>{setEmailNotice('')},[selectedId]);


  const selected=useMemo(
    ()=>[...clients, ...archivedClients].find(c=>c.id===selectedId) || null,
    [clients, archivedClients, selectedId]
  )

  const displayedClients = showArchive ? archivedClients : clients;
  const searchQuery = query.trim();
  const matchingClients = displayedClients.filter(c=>`${c.name||''} ${c.phone||''} ${c.card_number||''}`.includes(searchQuery));
  const visibleClients = searchQuery ? matchingClients : showIndex ? displayedClients : [];

  async function check(){
    const {data}=await supabase.auth.getSession();
    setSession(data.session);
    setLoading(false);
    if(data.session) load()
  }

  async function load(){ 
    const {data: activeData, error: activeError}=await supabase.from('clients').select('*').is('archived_at', null).order('created_at',{ascending:false}); 
    const {data: archiveData}=await supabase.from('clients').select('*').not('archived_at', 'is', null).order('archived_at',{ascending:false}); 
    if(!activeError){
      setClients(activeData||[]);
      setArchivedClients(archiveData||[]);
    } 
  }

  async function loadAdminHistory(clientId){
    if(!clientId){ setAdminHistory([]); return; }
    const {data}=await supabase.from('transactions').select('*').eq('client_id', clientId).order('created_at',{ascending:false});
    setAdminHistory(data||[]);
  }

  useEffect(()=>{check()},[])
  useEffect(()=>{ if(session && selected?.id) loadAdminHistory(selected.id); else setAdminHistory([]) },[session, selectedId])

  if(loading) return <Shell><div className="center">טוען...</div></Shell>
  if(!session) return <Login onDone={check}/>

  async function signOut(){ await supabase.auth.signOut(); setSession(null) }

  async function notify(event, payload){
    try{
      const result = await sendAdminNotification(session,event,payload);
      setEmailNotice(cardNotificationNotice(result));
    }catch(error){
      setEmailNotice(error.message || 'לא ניתן לשלוח הודעת מייל כרגע.');
    }
  }

async function updateClient(patch){
  if(!selected) return;

  const id = selected.id;

  setClients(prev =>
    prev.map(c =>
      c.id === id ? {...c, ...patch} : c
    )
  );

  setArchivedClients(prev =>
    prev.map(c =>
      c.id === id ? {...c, ...patch} : c
    )
  );

  await supabase
    .from('clients')
    .update(patch)
    .eq('id', id);
}

  async function createClient(){
    const now = new Date().toISOString();
    const {data}=await supabase.from('clients').insert({name:'מטופל חדש', used_minutes:0, current_cycle_started_at: now}).select().single();
    await load();
    if(data?.id) setSelectedId(data.id)
  }

  async function deleteClient(){
    if(!selected) return;
    const ok = confirm('האם אתה בטוח שברצונך להעביר את הכרטיסייה לארכיון?');
    if(!ok) return;
    await supabase.from('clients').update({ archived_at: new Date().toISOString() }).eq('id', selected.id);
    setSelectedId(null);
    await load();
  }

  async function restoreClient(id){
    await supabase.from('clients').update({ archived_at: null }).eq('id', id);
    setShowArchive(false);
    setSelectedId(null);
    await load();
  }

  async function permanentlyDeleteClient(id){
    const ok = confirm('מחיקה סופית! הכרטיסייה תימחק לצמיתות ולא ניתן יהיה לשחזר אותה. האם אתה בטוח?');
    if(!ok) return;
    await supabase.from('clients').delete().eq('id', id);
    setSelectedId(null);
    await load();
  }

  function applyMinutes(value, deduct=true){
    const requested = Number(value);
    if(!Number.isSafeInteger(requested) || requested <= 0){
      alert('יש להזין מספר שלם וחיובי של דקות.');
      return;
    }
    return addTx(deduct ? -requested : requested);
  }

  async function addTx(amount){
    if(!selected || showArchive || txInFlight.current) return;
    if(!Number.isSafeInteger(amount) || amount === 0){
      alert('יש להזין מספר שלם וחיובי של דקות.');
      return;
    }
    const remaining = Math.max(0, Number(selected.total_minutes) - Number(selected.used_minutes));
    if(amount < 0 && Math.abs(amount) > remaining){
      alert(`אין מספיק דקות בכרטיסייה. היתרה היא ${remaining} דקות.`);
      return;
    }
    txInFlight.current = true;
    try{
      if(amount < 0 && !confirm(`אישור ניקוב כרטיסייה\n\nלקוח: ${selected.name || 'ללא שם'}\nכרטיסייה: #${selected.card_number || '—'}\nדקות לניקוב: ${Math.abs(amount)}\nיתרה נוכחית: ${remaining} דקות\nיתרה לאחר הניקוב: ${remaining - Math.abs(amount)} דקות\n\nלאשר את הניקוב?`)) return;
      setSavingTx(true);
      const newUsed = amount < 0 ? Number(selected.used_minutes) + Math.abs(amount) : Math.max(0, Number(selected.used_minutes) - amount);
      const {data:transaction, error:transactionError} = await supabase.from('transactions').insert({client_id:selected.id, minutes:amount, description:desc}).select().single();
      if(transactionError) throw transactionError;
      const {error:updateError} = await supabase.from('clients').update({used_minutes:newUsed}).eq('id',selected.id);
      if(updateError){
        alert('הפעולה נרשמה בהיסטוריה, אך עדכון היתרה נכשל. יש לרענן ולבדוק את הכרטיסייה לפני ניסיון נוסף.');
        return;
      }
      if(transaction?.id) await notify('card-transaction',{id:selected.id,transactionId:transaction.id});
      await load();
      await loadAdminHistory(selected.id);
    }catch(error){
      alert(error.message || 'לא ניתן לשמור את הפעולה כרגע. יש לבדוק את הכרטיסייה לפני ניסיון נוסף.');
    }finally{
      txInFlight.current = false;
      setSavingTx(false);
    }
  }

  async function quickCharge300(){
    if(!selected) return;

    const expired = isExpired(selected.expires_at);
    const now = new Date().toISOString();
    const expiredRecordTime = new Date(Date.now() - 1000).toISOString();
    const currentRemaining = Math.max(0, selected.total_minutes - selected.used_minutes);
    const transferredRemaining = expired ? 0 : currentRemaining;
    const newTotal = transferredRemaining + CARD_SIZE;

    const ok = confirm(
      expired
        ? `הכרטיסייה פגה תוקף. ${minutesToText(currentRemaining)} שלא נוצלו יתועדו בהיסטוריה, והכרטיסייה החדשה תתחיל עם 300 דקות. להמשיך?`
        : `לחדש כרטיסייה: היתרה הקיימת (${minutesToText(transferredRemaining)}) תתווסף ל-300 דקות חדשות. להמשיך?`
    );
    if(!ok) return;

    if(expired && currentRemaining > 0){
      await supabase.from('transactions').insert({
        client_id:selected.id,
        minutes:0,
        description:`דקות שלא נוצלו עקב פקיעת תוקף: ${currentRemaining} דקות`,
        created_at: expiredRecordTime
      });
    }

    await supabase.from('clients').update({
      total_minutes: newTotal,
      used_minutes: 0,
      expires_at: oneYearFromToday(),
      purchased_at: new Date().toISOString().slice(0,10),
      current_cycle_started_at: now
    }).eq('id', selected.id);

    await supabase.from('transactions').insert({
      client_id:selected.id,
      minutes:CARD_SIZE,
      description: expired
        ? 'רכישת כרטיסייה חדשה - 300 דקות'
        : `רכישת כרטיסייה חדשה - 300 דקות + העברת יתרה קודמת של ${transferredRemaining} דקות`,
      created_at: now
    });

    await notify('card-purchase',{id:selected.id});

    await load();
    await loadAdminHistory(selected.id);
  }

  function copyLink(){
    if(!selected) return;
    const link=`${window.location.origin}/card/${selected.view_token}`;
    navigator.clipboard.writeText(link);
    alert('הקישור הועתק')
  }

  function toggleArchive(){
    setShowArchive(!showArchive);
    setSelectedId(null);
    setQuery('');
    setShowIndex(false);
  }

  return <Shell>
<AdminHeader activePage="cards" onSignOut={signOut} busy={savingTx}/>

    {emailNotice && <div className="notice">{emailNotice}</div>}

    <div className="adminGrid">
      <Card><div className="content">
        <div className="rowBetween">
          <h2>{showArchive ? 'ארכיון' : 'מטופלים'}</h2>
<div className="actions" style={{flexWrap:'nowrap'}}>
  
            <Button onClick={toggleArchive} variant="outline">{showArchive ? 'חזרה לפעילים' : 'ארכיון'}</Button>
            {!showArchive && <Button onClick={createClient}><Plus size={16}/> חדש</Button>}
          </div>
        </div>

        <div className="search"><Search size={16}/><input placeholder="חיפוש לפי שם / טלפון / מספר כרטיסייה" value={query} onChange={e=>setQuery(e.target.value)} /></div>

        <button type="button" className="cardIndexToggle" aria-expanded={showIndex} aria-controls="admin-card-index" onClick={()=>setShowIndex(open=>!open)}>
          {showIndex ? 'סגירת האינדקס' : showArchive ? 'כל הכרטיסיות בארכיון' : 'כל הכרטיסיות'} ({displayedClients.length})
          <span aria-hidden="true">{showIndex ? '▴' : '▾'}</span>
        </button>
        {!searchQuery && !showIndex && <p className="hint">חפש לקוח לניקוב, או פתח את אינדקס הכרטיסיות.</p>}
        {searchQuery && <p className="hint" role="status">{matchingClients.length ? `נמצאו ${matchingClients.length} כרטיסיות` : 'לא נמצאו כרטיסיות מתאימות.'}</p>}
        {(searchQuery || showIndex) && <div id="admin-card-index" className="adminCardIndex">
        {visibleClients.map(c=>{
const remaining = Math.max(0, c.total_minutes-c.used_minutes);
const status = cardStatus(c);

          return <button className={`clientBtn ${selected?.id===c.id?'active':''}`} key={c.id} onClick={()=>setSelectedId(c.id)} style={{border:`2px solid ${status.border}`}}>
            <b>{c.name}</b>
            <small>כרטיסייה #{c.card_number || '—'} · נותרו {minutesToText(remaining)}</small>
<div style={{color:status.color,fontSize:'12px',marginTop:'4px'}}>
  {status.label}
</div>
          </button>
        })}
        {!searchQuery && !visibleClients.length && <p className="hint">אין כרטיסיות להצגה.</p>}
        </div>}
      </div></Card>

      {selected ? <Card><div className="content">
        <div className="rowBetween">
          <div>
            <h2>{selected.name}</h2>
            <p>כרטיסייה #{selected.card_number || '—'} · יתרה זמינה: {minutesToText(isExpired(selected.expires_at) ? 0 : selected.total_minutes-selected.used_minutes)}</p>
{(() => {
  const status = cardStatus(selected);

  return (
    <p style={{color:status.color,fontWeight:'bold'}}>
      {status.label}
    </p>
  );
})()}
          </div>

          <div className="actions">
            <Button onClick={copyLink} variant="outline"><Copy size={16}/> קישור</Button>
            {showArchive ? <>
              <Button onClick={()=>restoreClient(selected.id)} variant="green">שחזר</Button>
              <Button onClick={()=>permanentlyDeleteClient(selected.id)} variant="danger"><Trash2 size={16}/> מחק סופית</Button>
            </> : <Button onClick={deleteClient} variant="danger"><Trash2 size={16}/> מחק</Button>}
          </div>
        </div>

        <div className="fields">
          <label>שם<input value={selected.name||''} onChange={e=>updateClient({name:e.target.value})}/></label>
          <label>טלפון<input value={selected.phone||''} onChange={e=>updateClient({phone:e.target.value})}/></label>
          <label>אימייל לעדכונים<input type="email" dir="ltr" value={selected.email||''} onChange={e=>updateClient({email:e.target.value})}/></label>
          <label>מספר כרטיסייה<input type="number" value={selected.card_number||''} onChange={e=>updateClient({card_number:Number(e.target.value)})}/></label>
          <label>דקות בכרטיסייה<input type="number" value={selected.total_minutes||0} onChange={e=>updateClient({total_minutes:Number(e.target.value)})}/></label>
          <label>תוקף<input type="date" lang="he-IL" value={selected.expires_at||''} onChange={e=>updateClient({expires_at:e.target.value})}/></label>
        </div>

        <label>הערה<textarea value={selected.note||''} onChange={e=>updateClient({note:e.target.value})}/></label>

        {!showArchive && <div className="charge">
          <h3>ניקוב כרטיסייה</h3>
          <label>תיאור הטיפול<input value={desc} onChange={e=>setDesc(e.target.value)} disabled={savingTx}/></label>
          <div className="quickPunchActions" aria-label="ניקוב מהיר">
            {[45,60,90,120].map(value=><Button key={value} onClick={()=>applyMinutes(value)} variant="danger" disabled={savingTx || value > Math.max(0, selected.total_minutes-selected.used_minutes)}><Minus size={16}/> {value} דקות</Button>)}
            <Button onClick={()=>{customMinutesInput.current?.focus();customMinutesInput.current?.select()}} variant="outline" disabled={savingTx}>דקות אחרות</Button>
          </div>
          <div className="customPunchActions">
            <label>מספר דקות לבחירה<input ref={customMinutesInput} type="number" min="1" step="1" value={minutes} disabled={savingTx} onChange={e=>setMinutes(e.target.value.replace(/^0+(?=\d)/,''))}/></label>
            <Button onClick={()=>applyMinutes(minutes)} variant="danger" disabled={savingTx}><Minus size={16}/> ניקוב דקות</Button>
          </div>
          <p className="hint">כל ניקוב דורש אישור עם שם הלקוח והיתרה שתישאר.</p>
          {savingTx && <p className="hint" role="status">שומר את הפעולה…</p>}
          <div className="actions" style={{marginTop:'16px'}}>
            <Button onClick={quickCharge300} variant="green" disabled={savingTx}><Plus size={16}/> חידוש כרטיסייה 300 דקות</Button>
            <Button onClick={()=>applyMinutes(minutes, false)} variant="outline" disabled={savingTx}><Plus size={16}/> טעינת דקות לבחירה</Button>
          </div>
        </div>}

        <ClientCard card={selected} history={adminHistory} />
      </div></Card> : <Card><div className="content">{showArchive ? 'בחר כרטיסייה מהארכיון.' : 'חפש לקוח ובחר את הכרטיסייה שלו, או פתח את האינדקס.'}</div></Card>}
    </div>
  </Shell>
}

function AdminGifts(){
const [session,setSession]=useState(null);
const [gifts,setGifts]=useState([]);
const [selectedId,setSelectedId]=useState(null);
const [query,setQuery]=useState('');
const [showArchive,setShowArchive]=useState(false);
const [loading,setLoading]=useState(true);
const [emailNotice,setEmailNotice]=useState('');

  const selected = gifts.find(g=>g.id===selectedId) || null;

  const displayedGifts = gifts.filter(g =>
  showArchive ? g.redeemed : !g.redeemed
);

  async function load(){
    setLoading(true);

    const {data}=await supabase
      .from('gift_vouchers')
      .select('*')
      .order('created_at',{ascending:false});

    setGifts(data || []);
    setLoading(false);
  }

async function check(){
  const {data}=await supabase.auth.getSession();

  setSession(data.session);

  if(data.session){
    load();
  } else {
    setLoading(false);
  }
}

useEffect(()=>{
  check();
},[]);

  async function createGift(){
    const today = new Date().toISOString().slice(0,10);

    const {data}=await supabase
      .from('gift_vouchers')
      .insert({
        code: generateGiftCode(),
        recipient_name:'מקבל המתנה',
        buyer_name:'',
        from_name:'',
        phone:'',
        minutes:60,
        purchase_date:today,
        expiry_date:addOneYear(today),
        blessing:'מתנה קטנה לגוף ולנפש 🌿',
        redeemed:false,
        internal_note:''
      })
      .select()
      .single();

    await load();

    if(data?.id){
      setSelectedId(data.id);
    }
  }

async function updateGift(patch){
  if(!selected) return;

  const id = selected.id;

  setGifts(prev =>
    prev.map(g =>
      g.id === id ? {...g, ...patch} : g
    )
  );

  await supabase
    .from('gift_vouchers')
    .update(patch)
    .eq('id', id);
}

  function copyGiftLink(){
    if(!selected) return;

    navigator.clipboard.writeText(giftLink(selected.code));
    alert('קישור השובר הועתק');
  }

  function copyWhatsapp(){
    if(!selected) return;

    navigator.clipboard.writeText(
      whatsappGiftMessage(selected)
    );

    alert('הודעת וואטסאפ הועתקה');
  }

async function signOut(){
  await supabase.auth.signOut();
  setSession(null);
}

async function sendGiftPurchase(){
  if(!selected) return;
  try{
    const result = await sendAdminNotification(session,'gift-purchase',{id:selected.id});
    if(result.status === 'sent') setEmailNotice('הודעת רכישת השובר נשלחה.');
    else if(result.reason === 'missing_email') setEmailNotice('לא נשלחה הודעה: יש להוסיף אימייל למקבל המתנה.');
    else if(result.reason === 'disabled') setEmailNotice('שליחת הודעות רכישה לשוברים כבויה בהגדרות.');
    else setEmailNotice('הודעת רכישת השובר כבר נשלחה.');
  }catch(error){
    setEmailNotice(error.message || 'לא ניתן לשלוח הודעה כרגע.');
  }
}

if(loading){
  return <Shell><div className="center">טוען שוברים...</div></Shell>
}

if(!session){
  return <Login onDone={check}/>
}

  return <Shell>

    <AdminHeader activePage="gifts" onSignOut={signOut}/>

    {emailNotice && <div className="notice">{emailNotice}</div>}

    <div className="adminGrid">

      <Card>
        <div className="content">

<div className="rowBetween">

  <h2>
    {showArchive ? 'ארכיון שוברים' : 'שוברי מתנה'}
  </h2>

  <div className="actions">

    <Button
      onClick={()=>{
        setShowArchive(!showArchive);
        setSelectedId(null);
      }}
      variant="outline"
    >
      {showArchive ? 'חזרה לפעילים' : 'ארכיון'}
    </Button>

    {!showArchive && (
      <Button onClick={createGift}>
        <Plus size={16}/> חדש
      </Button>
    )}

  </div>

</div>
          
          <div className="search">
            <Search size={16}/>
            <input
              placeholder="חיפוש לפי שם / קוד"
              value={query}
              onChange={e=>setQuery(e.target.value)}
            />
          </div>

          {displayedGifts
            .filter(g=>
              `${g.recipient_name||''} ${g.code||''}`
                .toLowerCase()
                .includes(query.toLowerCase())
            )
            .map(g=>{

              const status = giftStatus(g);

              return (
                <button
                  key={g.id}
                  className={`clientBtn ${selected?.id===g.id?'active':''}`}
                  onClick={()=>setSelectedId(g.id)}
                  style={{border:`2px solid ${status.border}`}}
                >
                  <b>{g.recipient_name}</b>

                  <small>
                    {g.code} · {g.minutes} דקות
                  </small>

                  <div style={{
                    color:status.color,
                    fontSize:'12px',
                    marginTop:'4px'
                  }}>
                    {status.label}
                  </div>
                </button>
              )
            })}

        </div>
      </Card>

      {selected ? (
        <Card>
          <div className="content">

            <div className="rowBetween">
              <div>
                <h2>{selected.recipient_name}</h2>
                <p>{selected.code}</p>
              </div>

              <div className="actions">
                <Button onClick={copyGiftLink} variant="outline">
                  <Copy size={16}/> קישור
                </Button>

                <Button onClick={copyWhatsapp} variant="outline">
                  <MessageCircle size={16}/> וואטסאפ
                </Button>
              </div>
            </div>

            <div className="fields">

              <label>
                שם מקבל המתנה
                <input
                  value={selected.recipient_name||''}
                  onChange={e=>updateGift({
                    recipient_name:e.target.value
                  })}
                />
              </label>

              <label>
                טלפון
                <input
                  value={selected.phone||''}
                  onChange={e=>updateGift({
                    phone:e.target.value
                  })}
                />
              </label>

              <label>
                אימייל למקבל המתנה
                <input
                  type="email"
                  dir="ltr"
                  placeholder="name@example.com"
                  value={selected.recipient_email||''}
                  onChange={e=>updateGift({
                    recipient_email:e.target.value
                  })}
                />
              </label>

              <label>
                ממי המתנה
                <input
                  value={selected.from_name||''}
                  onChange={e=>updateGift({
                    from_name:e.target.value
                  })}
                />
              </label>

              <label>
                דקות טיפול
                <input
                  type="number"
                  value={selected.minutes||60}
                  onChange={e=>updateGift({
                    minutes:Number(e.target.value)
                  })}
                />
              </label>

              <label>
                תוקף
                <input
                  type="date" lang="he-IL"
                  value={selected.expiry_date||''}
                  onChange={e=>updateGift({
                    expiry_date:e.target.value
                  })}
                />
              </label>

            </div>

            <label>
              ברכה
              <textarea
                value={selected.blessing||''}
                onChange={e=>updateGift({
                  blessing:e.target.value
                })}
              />
            </label>

            <label>
              הערה פנימית
              <textarea
                value={selected.internal_note||''}
                onChange={e=>updateGift({
                  internal_note:e.target.value
                })}
              />
            </label>

            <div className="actions" style={{marginTop:'16px'}}>
              <Button onClick={sendGiftPurchase} variant="green">
                <Mail size={16}/> שליחת הודעת רכישה
              </Button>
              <Button
                variant={selected.redeemed ? 'outline' : 'green'}
                onClick={()=>updateGift({
                  redeemed:!selected.redeemed
                })}
              >
                <CheckCircle2 size={16}/>
                {selected.redeemed ? 'בטל ניצול' : 'סמן כנוצל'}
              </Button>

              <Button
                onClick={()=>window.open(giftLink(selected.code),'_blank')}
                variant="outline"
              >
                <Eye size={16}/> צפייה כלקוח
              </Button>
            </div>

          </div>
        </Card>
      ) : (
        <Card>
          <div className="content">
            בחר שובר מתנה מהרשימה.
          </div>
        </Card>
      )}

    </div>

  </Shell>
}

function Shell({children}){ return <main><div className="app">{children}</div></main> }
function App(){
  const route = getRoute()

  if(route.section === 'card' && route.token){
    return <ClientPage token={route.token}/>
  }

if(route.section === 'gift' && route.token){
  return <ClientGiftPage code={route.token}/>
}

  if(route.section === 'admin' && route.page === 'gifts'){
    return <AdminGifts/>
  }

  return <Admin/>
}
createRoot(document.getElementById('root')).render(<App />)



