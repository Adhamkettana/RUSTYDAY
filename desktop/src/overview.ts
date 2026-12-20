import { type Block,type Item,formatTime,forecast,pretty } from './engine'

type Action={label:string,action:string,value:string}
type Page={title:string,body:string,options:Action[]}
export function overview(
 route:string,offset:string,rows:{tasks:Item[],goals:Item[],items:Item[],anchor:number,schedule:{blocks:Block[]}},
 now:number, ar:boolean,enabled:(key:string)=>boolean, locked:(x:Item)=>boolean,
):Page|undefined{
 const ui=(en:string,eg:string)=>ar?eg:en
 const option=(label:string,action:string,value='')=>({label,action,value})
 const short=(s:string)=>s.replace(/[\r\n\t]/g,' ').slice(0,85)
 const day=(n:number)=>{const d=new Date(n);return d.getDate()+'/'+(d.getMonth()+1)+'/'+d.getFullYear()}
 const pageSize=6
 const opts:Action[]=[]
 const first=(n:number)=>Math.min(Math.max(0,Math.trunc(Number(offset)||0)),Math.max(0,Math.ceil(n/pageSize)-1))*pageSize
 function panel(title:string,body:string,n:number){
   const i=first(n)
   if(i>0)opts.push(option(ui('Previous','السابق'),route,String(i/pageSize-1)))
   if(i+pageSize<n)opts.push(option(ui('Next','التالي'),route,String(i/pageSize+1)))
   opts.push(option(ui('Open full editor','افتح المحرر الكامل'),'editRoute',route))
   return {title:title+(n>pageSize?'  ·  '+(i/pageSize+1)+' / '+Math.ceil(n/pageSize):''),body,options:opts}
 }
 if(route==='Goals'&&enabled('module.goals')&&enabled('feature.dashboard.goal_progress')){
   const n=rows.goals.length
   for(const goal of rows.goals.slice(first(n),first(n)+pageSize)){
     const f=forecast(goal,rows.items,now,enabled('feature.planning.estimates'),rows.anchor)
     const status=locked(goal)?ui('Waiting for prerequisites','مستني المتطلبات'):f.units+' '+(goal.unit||ui('units','وحدة'))+' · '+pretty(f.minutes)
     opts.push(option(short(goal.title)+'  ·  '+status,'goalInfo',goal.id))
   }
   if(n&&enabled('module.goals.scenarios'))opts.push(option(ui('Compare workload options','قارن اختيارات المذاكرة'),'scenarios'))
   return panel(ui('Goals','الأهداف'),n?ui('Remaining today · select a goal for details','المتبقي النهارده · اختار هدف للتفاصيل'):ui('Add a course or exam in the full editor.','ضيف كورس أو امتحان من المحرر.'),n)
 }
 if(route==='goalInfo'&&enabled('module.goals')&&enabled('feature.dashboard.goal_progress')){
   const g=rows.goals.find(t=>t.id===offset)
   if(!g)return
   const f=forecast(g,rows.items,now,enabled('feature.planning.estimates'),rows.anchor)
   const unit=g.unit||ui('units','وحدة')
   const lines=[Math.round(100*f.fraction)+'% · '+f.left+' '+unit+' '+ui('remaining','باقي'),
       ui('Today','النهارده')+' · '+f.units+' '+unit+' · '+pretty(f.minutes)]
   if(g.due)lines.push(ui('Deadline','الموعد')+' · '+day(g.due))
   if(f.missed.length)lines.push(ui('Checks left','شروط لسه ناقصة')+' · '+f.missed.length)
   if(locked(g))lines.push(ui('Complete prerequisites first.','خلّص المتطلبات الأول.'))
   else if(f.left>0)opts.push(option(ui('Record progress','سجّل التقدم')+'  +'+Math.min(f.left,1)+' '+unit,'record',g.id))
   opts.push(option(ui('Back to goals','ارجع للأهداف'),'Goals',String(Math.floor(rows.goals.indexOf(g)/pageSize))))
   opts.push(option(ui('Open full editor','افتح المحرر الكامل'),'editRoute','Goals'))
   return {title:short(g.title),body:lines.join('\n'),options:opts}
 }
 if(route==='Checklist'&&enabled('module.tasks.checklist')&&enabled('feature.dashboard.checklist')){
   const n=rows.tasks.length
   for(const t of rows.tasks.slice(first(n),first(n)+pageSize)){
     opts.push(option((t.done?'✓  ':'○  ')+short(t.title),'taskInfo',t.id))
   }
   return panel(ui('Checklist','قائمة المهام'),n?ui('Select a task to start or update it.','اختار مهمة عشان تبدأ أو تعدّل حالتها.'):ui('No active tasks.','مفيش مهام مفتوحة.'),n)
 }
 if(route==='taskInfo'&&enabled('module.tasks.checklist')&&enabled('feature.dashboard.checklist')){
   const t=rows.tasks.find(i=>i.id===offset)
   if(!t)return
   if(!t.done&&!locked(t)&&enabled('feature.focus.pomodoro')&&!rows.items.some(i=>i.kind==='timer'))opts.push(option(ui('Start focus','ابدأ التركيز'),'focusItem',t.id))
   if(t.done||!locked(t))opts.push(option(t.done?ui('Reopen','افتح تاني'):ui('Mark done','علّمها خلصت'),'check',t.id))
   opts.push(option(ui('Back to checklist','ارجع للمهام'),'Checklist',String(Math.floor(rows.tasks.indexOf(t)/pageSize))))
   opts.push(option(ui('Open full editor','افتح المحرر الكامل'),'editRoute','Checklist'))
   return {title:short(t.title),body:[t.minutes?pretty(t.minutes):'',t.due?day(t.due):'',locked(t)?ui('Blocked','مستني المتطلبات'):''].filter(Boolean).join(' · '),options:opts}
 }
 if(route==='Schedule'&&enabled('module.schedule.timeline')){
    const slots=rows.schedule.blocks.filter(b=>b.end>now)
    const n=slots.length
    const lines=slots.slice(first(n),first(n)+pageSize).map(b=>formatTime(b.start)+'–'+formatTime(b.end)+'    '+short(b.label).slice(0,48))
    return panel(ui('Schedule','الجدول'),lines.join('\n')||ui('No upcoming blocks.','مفيش مواعيد جاية.'),n)
 }
}
