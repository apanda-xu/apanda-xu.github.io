import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const script = resolve('scripts/prepare-public.mjs');
function fixture(t, failure = false) {
  const root = mkdtempSync(join(tmpdir(), 'portfolio-filter-'));
  t.after(() => {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.ok(root.includes('portfolio-filter-'));
    rmSync(root, { recursive: true, force: true });
  });
  const content = join(root,'src/content/projects');
  mkdirSync(content,{recursive:true});
  for (const [name,id] of [['visible',1],['restricted',2]]) {
    writeFileSync(join(content,name+'.md'),`---\nrepo: apanda-xu/${name}\nrepoId: ${id}\nvisibility: public\nsourceSha: ${'a'.repeat(40)}\nbranch: main\ntitle: ${name}\n---\nArticle\n`);
  }
  const loader = join(root,'mock-fetch.mjs');
  writeFileSync(loader, `globalThis.fetch=async(url)=>{const name=url.split('/').at(-1);if(${failure} && name==='visible')return {status:403,ok:false};return {status:200,ok:true,json:async()=>({id:name==='visible'?1:2,full_name:'apanda-xu/'+name,private:name!=='visible',visibility:name==='visible'?'public':'private',owner:{login:'apanda-xu'}})}};`);
  return { root, content, loader: pathToFileURL(loader).href };
}

test('publication removes restricted content only from an explicit CI checkout', t => {
  const {root,content,loader} = fixture(t);
  const result = spawnSync(process.execPath,['--import',loader,script,'--filter-build'],{cwd:root,env:{...process.env,CI:'true',GITHUB_ACTIONS:'true',GH_TOKEN:''},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.ok(existsSync(join(content,'visible.md')));
  assert.equal(existsSync(join(content,'restricted.md')),false);
});
test('local invocation cannot remove an article', t => {
  const {root,content,loader} = fixture(t);
  const result = spawnSync(process.execPath,['--import',loader,script,'--filter-build'],{cwd:root,env:{...process.env,CI:'false',GITHUB_ACTIONS:'false',GH_TOKEN:''},encoding:'utf8'});
  assert.notEqual(result.status,0);
  assert.ok(existsSync(join(content,'restricted.md')));
  assert.match(result.stderr,/Local sources will not be deleted/);
});
test('permission API failure aborts before changing the checkout', t => {
  const {root,content,loader} = fixture(t,true);
  const result = spawnSync(process.execPath,['--import',loader,script,'--filter-build'],{cwd:root,env:{...process.env,CI:'true',GITHUB_ACTIONS:'true',GH_TOKEN:''},encoding:'utf8'});
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/GitHub request failed \(403\)/);
  assert.ok(existsSync(join(content,'visible.md')));
  assert.ok(existsSync(join(content,'restricted.md')));
});
