export function repository(input:string){
 const value=input.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'')
 if(!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(value)||['.','..'].includes(value.split('/')[1]))throw Error('Enter a public owner/repository.')
 return value.toLowerCase()
}
export type Ticket={id:string,title:string,url:string,number:number}
export function tickets(repo:string,body:unknown):Ticket[]{
 if(!Array.isArray(body))throw Error('Invalid GitHub response.')
 const unique=new Map<number,Ticket>()
 for(const row of body.slice(0,25)){
   if(!row||row.pull_request||row.state!=='open'||!Number.isSafeInteger(row.number)||row.number<1||typeof row.title!=='string')continue
   const title=row.title.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g,' ').trim().slice(0,155)
   if(!title)continue
   const number=row.number
   unique.set(number,{number,title,id:'github:'+repo+'#'+number,url:'https://github.com/'+repo+'/issues/'+number})
 }
 return Array.from(unique.values())
}
export async function fetchTickets(input:string,signal:AbortSignal){
 const repo=repository(input)
 const response=await fetch('https://api.github.com/repos/'+repo+'/issues?state=open&sort=updated&per_page=25',{
   method:'GET',signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
   headers:{Accept:'application/vnd.github+json'}
 })
 if(response.status===403||response.status===429)throw Error('GitHub limited this request. Try again later.')
 if(!response.ok)throw Error('Public issues unavailable. Check the repository or try later.')
 if(Number(response.headers.get('content-length'))>3000000)throw Error('Response too large. Use manual entry.')
 return tickets(repo,await response.json())
}
