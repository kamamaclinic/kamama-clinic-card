const test=require('node:test'),assert=require('node:assert/strict');
test('date input accepts Israeli dates, preserves day/month order and rejects invalid dates',async()=>{
 const {parseDisplayDate,displayDate}=await import('../src/date-format.mjs');
 for(const [text,iso] of [['03.02.2027','2027-02-03'],['28.12.2026','2026-12-28'],['29.02.2028','2028-02-29']]){
  assert.equal(parseDisplayDate(text),iso);assert.equal(displayDate(iso),text);
 }
 for(const text of ['02/03/2027','2027-02-03','29.02.2027','31.04.2027','00.12.2026','15.13.2026','03.02.0000','03.02.27',''])assert.equal(parseDisplayDate(text),null);
});
