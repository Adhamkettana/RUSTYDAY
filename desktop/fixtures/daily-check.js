// Shared acceptance fixture. This file only runs in the Rust test binary or instrumentation APK.
function checkDayCore(platform) {
  const now = new Date(2026, 1, 6, 0, 40).getTime()
  const minute = 60000
  const date = new Date(2026, 1, 6).getTime()
  const raw = {}
  let seed = 0
  function fixture(id, kind, mod, fields) {
    raw[id] = { id, title: id, kind, mod, rev: now-600, at: now-600, ...fields }
  }
  function check(condition, msg) { if (!condition) throw new Error(msg) }
  let db=raw
  function act(action,value='',at=now) {
    const req={now:at,seed:'test'+(++seed),action,value,prefs:{platform}}
    const result=JSON.parse(rustyDayStep(JSON.stringify(db),JSON.stringify(req)))
    if(result.update)db=JSON.parse(result.update)
    return result
  }
  function pick(result, action, index=0) {
    const option=result.panel.options.filter(o=>o.action===action)[index]
    check(option,'missing action '+action)
    return act(action,option.value)
  }
  const due=date+12*60*minute
  fixture('exam','goal','university',{due,total:4,min:2,minutes:35})
  fixture('day','day','sleep',{start:date-6*60*minute,minutes:60})
  fixture('evening','session','tasks',{at:date-320*minute,spans:[[date-350*minute,date-320*minute]],minutes:30})
  fixture('night','session','tasks',{at:date+20*minute,spans:[[date-20*minute,date+20*minute]],minutes:40})
  fixture('review','task','tasks',{minutes:30})
  const first=act('day')
  check(first.panel.body.includes('70 min focused'),'original study-day total')
  const options=pick(first,'wakeOptions')
  const corrected=pick(options,'correctDay',7)
  check(corrected.update&&db.day.start===date-240*minute,'correct wake +2h')
  check(!pick(options,'correctDay',7).update,'stale correction rejected')
  const nap=pick(pick(act('day'),'napOptions'),'logNap',3)
  check(nap.update&&act('day').panel.body.includes('30 min of naps'),'manual nap')
  check(act('week').panel.body.includes('40 min'),'corrected study-day total')
  const dates=act('dates').panel.body
  check(dates.includes('20 min')&&dates.includes('50 min'),'split at midnight, no lost minutes')
  check(Object.values(db).filter(r=>r.kind==='day').length===1,'single study day')
  check(db.night.minutes===40&&db.evening.minutes===30&&db.exam.due===due,'unchanged history and exam')
  const end=pick(act('day'),'endOptions')
  check(pick(end,'closeDay',3).update && db.day.reason==='Low energy' && db.day.carried===1,'carryover')
  check(!pick(end,'closeDay',3).update,'duplicate close ignored')

  const text='Outing 01:15-02:15 travel 20 min'
  const preview=act('capture',text)
  check(preview.view.preview.includes('20 min travel each way')&&!preview.update,'review travel')
  const saved=act('approve',preview.view.approval)
  const outing=Object.values(db).find(r=>r.kind==='event')
  check(outing.travel===20&&outing.start===date+75*minute&&outing.end===date+135*minute,'event')
  check(db.exam.due===due&&db.exam.min===2,'exam minimum preserved')
  const token=saved.view.undo
  check(token&&act('undo',token).update&&db[outing.id].del,'undo untouched event')
  const second=act('save',text)
  const other=Object.values(db).find(r=>r.kind==='event'&&!r.del)
  other.changeId='edited-on-phone'
  other.title='Changed outing'
  check(!act('undo',second.view.undo).update && !db[other.id].del,'concurrent edit protected')
  db.review.minutes=10
  act('focusItem','review')
  const ext=act('extend')
  check(ext.update&&db.timer.minutes===15,'first extension ends at travel boundary')
  check(!act('extend').update&&db.timer.minutes===15,'travel blocks next extension')
  const finish=act('finish')
  act('saveTime',finish.review.token)
  act('break','10')
  check(!act('extend').update,'break is not a focus block')
  return 'passed'
}
