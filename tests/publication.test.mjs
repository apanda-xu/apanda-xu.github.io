import test from 'node:test';
import assert from 'node:assert/strict';
import { readProjects, isPublishable, inspect, github } from '../scripts/lib/repositories.mjs';

const project = { repo:'apanda-xu/example',repoId:42,branch:'main',sourceSha:'a'.repeat(40) };
const metadata = { full_name:project.repo,id:42,private:false,visibility:'public',owner:{login:'apanda-xu'} };
test('only matching public repository identities can be published', () => {
  assert.equal(isPublishable(project,metadata),true);
  for (const item of [null,{...metadata,private:true},{...metadata,visibility:'private'},{...metadata,id:43},{...metadata,owner:{login:'someone-else'}},{...metadata,full_name:'apanda-xu/renamed'}]) assert.equal(isPublishable(project,item),false);
});
test('update check distinguishes real changes, missing branches and inaccessible repositories', async () => {
  assert.equal((await inspect(project,async path=>path.includes('/commits/')?{sha:project.sourceSha}:metadata)).state,'current');
  assert.equal((await inspect(project,async path=>path.includes('/commits/')?{sha:'b'.repeat(40)}:metadata)).state,'changed');
  assert.equal((await inspect(project,async path=>path.includes('/commits/')?null:metadata)).state,'branch-unavailable');
  assert.equal((await inspect(project,async()=>null)).state,'unavailable');
});
test('API failure never becomes a cached permission decision', async () => {
  await assert.rejects(github('repos/apanda-xu/example',{token:'',fetcher:async()=>({status:403,ok:false})}),/403/);
  assert.equal(await github('repos/apanda-xu/example',{token:'',fetcher:async()=>({status:404,ok:false})}),null);
});
test('all tracked articles have public visibility and immutable source evidence', async () => {
  const projects = await readProjects();
  assert.ok(projects.length > 0);
  for (const project of projects) { assert.equal(project.visibility,'public'); assert.match(project.sourceSha,/^[a-f0-9]{40}$/); }
});
