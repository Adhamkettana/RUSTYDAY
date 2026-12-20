import React,{useState,useRef,useEffect} from 'react'
import {fetchTickets,type Ticket} from './publicIssues'
import {getFlags,save,pref,write,current} from './store'
import {on} from './flags'
import {make} from './engine'
export function IssuePicker(){
 const [repo,change]=useState(''),[list,results]=useState<Ticket[]>([]),[selected,pick]=useState<string[]>([])
 const [busy,setBusy]=useState(false),[status,statusText]=useState('')
 const [enabled,toggle]=useState(pref('githubIssues')==='1')
 const request=useRef<AbortController|undefined>(undefined)
 const allowed=()=>pref('private')!=='1'&&pref('githubIssues')==='1'&&on('integration.github',getFlags())&&on('module.tasks',getFlags())
 const active=enabled&&allowed()
 const ar=pref('ui')==='ar'
 const tr=(a:string,b:string)=>ar?b:a
 const cancel=()=>{request.current?.abort();request.current=undefined}
 const reset=()=>{cancel();setBusy(false);results([]);pick([]);statusText('')}
 useEffect(()=>{if(!active)reset();return cancel},[active])
 async function read(){
   if(busy||!allowed())return
   reset()
   const controller=new AbortController()
   request.current=controller
   setBusy(true)
   const timeout=setTimeout(()=>controller.abort(),15000)
   try{
     const items=await fetchTickets(repo,controller.signal)
     if(controller.signal.aborted||!allowed()||request.current!==controller)return
     results(items)
     if(!items.length)statusText(tr('No open issues in this page.','مفيش مشكلات مفتوحة في الصفحة دي.'))
   }catch(e){
     if(request.current===controller)statusText(controller.signal.aborted?'Request timed out.':String(e))
   }finally{
     clearTimeout(timeout)
     if(request.current===controller){setBusy(false);request.current=undefined}
   }
 }
 function commit(){
   if(!allowed())return reset()
   const rows=list.filter(t=>selected.includes(t.id)&&!current()[t.id])
   if(!rows.length)return statusText('No new tasks to add.')
   write(...rows.map(t=>make('task','#'+t.number+' · '+t.title,{id:t.id,minutes:25,mod:'tasks',url:t.url,origin:'github',restricted:true})))
   pick([])
   statusText(tr('Added to checklist · ','اتضاف لقائمة المهام · ')+rows.length)
 }
 return <div className="inset stack" dir={ar?'rtl':'ltr'}>
  <label className="checkrow"><input type="checkbox" checked={enabled} onChange={e=>{reset();save('githubIssues',e.target.checked?'1':'0');toggle(e.target.checked)}}/>
  {tr('Public GitHub issue picker','اختيار مشكلات GitHub العامة')}</label>
  {enabled&&<>
   <small>{tr('Preview sends the public repository name to GitHub. Select titles to add as 25-minute tasks. No account token, comments, code, or background refresh.','المعاينة بتبعت اسم المستودع العام لـ GitHub. اختار العناوين اللي عايزها كمهام مدتها ٢٥ دقيقة. مفيش تحديث في الخلفية.')}</small>
   <input dir="ltr" placeholder="owner/repository" value={repo} onChange={e=>{reset();change(e.target.value)}}/>
   <button className="outline" disabled={!active||!repo.trim()} onClick={busy?reset:read}>{busy?tr('Cancel','إلغاء'):tr('Preview issues','معاينة المشكلات')}</button>
   {!active&&<small>Enable Tasks and exit private mode to preview.</small>}
   {list.map(t=><label key={t.id} className="checkrow"><input type="checkbox" disabled={!!current()[t.id]} checked={selected.includes(t.id)} onChange={e=>pick(e.target.checked?[...selected,t.id]:selected.filter(id=>id!==t.id))}/><span dir="auto">#{t.number} · {t.title}{current()[t.id]?' · '+tr('Already imported','اتضافت قبل كده'):''}</span></label>)}
   {selected.length>0&&<button className="primary" onClick={commit}>{tr('Add selected tasks','ضيف المهام المختارة')} · {selected.length}</button>}
   {status&&<small role="status">{status}</small>}
  </>}
 </div>
}
