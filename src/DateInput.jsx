import React, { useEffect, useRef, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { displayDate, parseDisplayDate } from './date-format.mjs'

export default function DateInput({value,onChange}){
  const [draft,setDraft]=useState(displayDate(value));
  const [error,setError]=useState('');
  const text=useRef(null),picker=useRef(null);
  useEffect(()=>{setDraft(displayDate(value));setError('');text.current?.setCustomValidity('')},[value]);
  function commit(){
    const raw=draft.trim();
    const iso=raw?parseDisplayDate(raw):'';
    if(raw && !iso){
      const message='יש להזין תאריך תקין בפורמט יום.חודש.שנה (DD.MM.YYYY).';
      setError(message);text.current?.setCustomValidity(message);return;
    }
    setError('');text.current?.setCustomValidity('');setDraft(iso?displayDate(iso):'');
    if(iso!==(value||''))onChange(iso);
  }
  function choose(iso){
    setDraft(displayDate(iso));setError('');text.current?.setCustomValidity('');
    if(iso!==(value||''))onChange(iso);
  }
  function openPicker(){
    if(!picker.current)return;
    try{if(typeof picker.current.showPicker==='function')picker.current.showPicker();else picker.current.click()}
    catch{text.current?.focus()}
  }
  return <div className="israeliDateField">
    <div className="israeliDateControl" dir="ltr">
      <input ref={text} type="text" inputMode="decimal" autoComplete="off" placeholder="DD.MM.YYYY" maxLength={10}
        aria-label="תאריך בפורמט יום.חודש.שנה" aria-invalid={Boolean(error)} value={draft}
        onChange={e=>{setDraft(e.target.value);setError('');text.current?.setCustomValidity('')}}
        onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape'){setDraft(displayDate(value));setError('');text.current?.setCustomValidity('')}}}/>
      <button type="button" className="israeliDatePickerButton" aria-label="בחירת תאריך ביומן" onClick={openPicker}><CalendarClock size={18}/></button>
      <input ref={picker} className="israeliDateNative" type="date" lang="he-IL" tabIndex={-1} aria-hidden="true" value={value||''} onChange={e=>choose(e.target.value)}/>
    </div>
    {error && <small className="error" role="alert">{error}</small>}
  </div>
}
