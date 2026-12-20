import {test} from 'node:test'
import assert from 'node:assert/strict'
import {repository,tickets} from '../src/publicIssues'
test('public repo picker accepts two path segments and excludes extra paths and credentials',()=>{
 assert.equal(repository('https://github.com/Octocat/Hello-World/'),'octocat/hello-world')
 for (const bad of ['https://127.0.0.1/repo','x/..','x/./y','x/y?token=fake','/','x/y/z','x@y/a'])assert.throws(()=>repository(bad))
})
test('only deduplicated open issue metadata survives review',()=>{
 const ticket={number:3,state:'open',title:'Fix layout',body:'never store',html_url:'https://example.com'}
 const rows=tickets('demo/repo',[ticket,ticket,{...ticket,number:4,state:'closed'},{...ticket,number:9,pull_request:{}}])
 assert.deepEqual(rows,[{title:'Fix layout',id:'github:demo/repo#3',number:3,url:'https://github.com/demo/repo/issues/3'}])
})
