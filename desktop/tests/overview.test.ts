import {test} from 'node:test'
import assert from 'node:assert/strict'
import {step} from '../src/offline'
import {make,minute,type DB} from '../src/engine'
for(const platform of ['android','windows'])test(platform+' opens native pages without writing, then credits exactly the selected goal',()=>{
 const now=new Date(2026,1,12,9).getTime()
 const db:DB={}
 for(let i=0;i<21;i++){
  const id='g'+i
  db[id]=make('goal','Course '+i,{id,mod:'courses',due:now+(i+1)*1440*minute,minutes:25,total:12,unit:'lecture'})
  db['t'+i]=make('task','Review '+i,{id:'t'+i,minutes:20})
 }
 const act=(action:string,value='',ar=false)=>step(db,{action,value,now,seed:'test',prefs:{platform,ar}})
 const first=act('Goals')
 assert.ok(!first.update)
 assert.equal(first.panel?.options.filter(i=>i.action==='goalInfo').length,6)
 const next=act('Goals','1').panel!.options[0]
 assert.equal(next.value,'g6')
 const goal=act('goalInfo','g6',true)
 assert.match(goal.panel!.body,/النهارده/)
 assert.equal(act('editRoute','Goals').route,'Goals')
 const recorded=JSON.parse(act('record','g6').update!)
 assert.equal(Object.values(recorded as DB).filter(t=>t.kind==='log'&&t.goal==='g6').length,1)
 assert.equal(act('Checklist','3').panel?.options.filter(i=>i.action==='taskInfo').length,3)
 assert.ok(act('taskInfo','t8').panel?.options.some(x=>x.action==='check'))
 assert.ok(act('Schedule').panel?.body)
 db.f=make('flag','module.goals',{id:'f',done:false})
 assert.equal(act('Goals').panel,undefined)
})
