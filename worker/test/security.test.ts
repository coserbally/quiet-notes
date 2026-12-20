import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {key,validateImage,validateVideo,siteSchema} from '../src/index.ts';
class MemoryKV {values=new Map<string,string>();async get(k:string){return this.values.get(k)||null}async put(k:string,v:string){this.values.set(k,v)}async delete(k:string){this.values.delete(k)}async list({prefix}:{prefix:string}){return{keys:[...this.values.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))}}};
const makeEnv=()=>({STORAGE:new MemoryKV(),OWNER_ID:'267226459',REPO:'coserbally/quiet-notes',SITE_URL:'https://coserbally.github.io/quiet-notes',API_URL:'https://test.example',GITHUB_CLIENT_ID:'test-client',GITHUB_CLIENT_SECRET:'test-secret'});
test('anonymous requests cannot read drafts or mutate content',async()=>{const env=makeEnv();for(const path of ['/drafts','/site','/content','/trash']){const r=await worker.fetch(new Request(`https://test.example${path}`),env);assert.equal(r.status,401)}});
test('foreign origins cannot reach authenticated routes',async()=>{const r=await worker.fetch(new Request('https://test.example/drafts',{headers:{Origin:'https://untrusted.example'}}),makeEnv());assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),'https://coserbally.github.io')});
test('login return URL is exact and does not permit open redirects',async()=>{const r=await worker.fetch(new Request('https://test.example/auth/start?redirect=https://evil.example&nonce='+crypto.randomUUID()),makeEnv());assert.equal(r.status,400)});
test('GitHub sign-in is limited to the owner and does not request broad OAuth scopes',async()=>{const env=makeEnv();const url='https://test.example/auth/start?redirect='+encodeURIComponent(env.SITE_URL+'/auth/callback/')+'&nonce='+crypto.randomUUID();const r=await worker.fetch(new Request(url),env);assert.equal(r.status,302);const location=new URL(r.headers.get('Location')!);assert.equal(location.hostname,'github.com');assert.equal(location.searchParams.get('scope'),null);assert.equal(location.searchParams.get('repository_id'),'1488728500')});
test('path traversal is rejected',()=>{for(const id of ['../test','a/b','a\\b','..'])assert.throws(()=>key('moments',id));assert.throws(()=>key('settings','foo'));assert.equal(key('posts','日本'),'src/content/posts/日本.md')});
test('image type spoofing and SVG uploads are rejected',()=>{assert.throws(()=>validateImage({index:0,mime:'image/png',data:btoa('<svg onload="alert(1)"></svg>')}));assert.doesNotThrow(()=>validateImage({index:0,mime:'image/gif',data:btoa('GIF89a-test')}))});
test('life list cannot exceed 25 or contain unsafe links',()=>{const base={name:'Test',intro:'',about:''};assert.equal(siteSchema.safeParse({...base,todos:Array.from({length:26},(_,i)=>({id:String(i),title:'A',status:'wish'}))}).success,false);assert.equal(siteSchema.safeParse({...base,todos:[{id:'1',title:'A',status:'wish',link:'javascript:alert(1)'}]}).success,false)});
test('private drafts persist independently of GitHub and do not leak to anonymous requests',async()=>{const env=makeEnv();const bearer='a'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'never-send-to-browser',expires:Date.now()+100000}));const auth={Authorization:`Bearer ${bearer}`,'Content-Type':'application/json'};const draft={kind:'moments',id:'',expectedSha:'',record:{body:'Private test',date:new Date().toISOString(),images:[]},uploads:[]};const write=await worker.fetch(new Request('https://test.example/drafts',{method:'POST',headers:auth,body:JSON.stringify(draft)}),env);assert.equal(write.status,200);const {id}=await write.json() as {id:string};const read=await worker.fetch(new Request(`https://test.example/drafts/${id}`,{headers:auth}),env);assert.equal(read.status,200);const value=await read.text();assert(value.includes('Private test'));assert(!value.includes('never-send-to-browser'));const anonymous=await worker.fetch(new Request(`https://test.example/drafts/${id}`),env);assert.equal(anonymous.status,401);draft.record.body='Updated';const update=await worker.fetch(new Request('https://test.example/drafts',{method:'POST',headers:auth,body:JSON.stringify({...draft,draftId:id})}),env);assert.equal((await update.json() as {id:string}).id,id)});

test('a different GitHub account cannot create a writing session',async()=>{const env=makeEnv();const state='b'.repeat(64);await env.STORAGE.put(`oauth:${state}`,JSON.stringify({redirect:env.SITE_URL+'/auth/callback/',nonce:crypto.randomUUID()}));const original=globalThis.fetch;globalThis.fetch=async(input:any)=>{const u=String(input);if(u.includes('/login/oauth/access_token'))return Response.json({access_token:'fake-token'});if(u.endsWith('/user'))return Response.json({id:999});throw new Error('Unexpected request');};try{const r=await worker.fetch(new Request(`https://test.example/auth/callback?state=${state}&code=fake`),env);assert.equal(r.status,403);assert(![...env.STORAGE.values.keys()].some(k=>k.startsWith('session:')))}finally{globalThis.fetch=original}});

test('publishing writes one atomic commit and keeps content date intact',async()=>{const env=makeEnv();const bearer='c'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));const original=globalThis.fetch;const requests:{url:string;body:any}[]=[];globalThis.fetch=async(input:any,init:any)=>{const url=String(input);const body=init?.body?JSON.parse(init.body):null;requests.push({url,body});if(url.includes('/contents/src/content/moments/'))return new Response('',{status:404});if(url.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'1'.repeat(40)}});if(url.endsWith('/git/commits/'+'1'.repeat(40)))return Response.json({tree:{sha:'2'.repeat(40)}});if(url.endsWith('/git/trees'))return Response.json({sha:'3'.repeat(40)});if(url.endsWith('/git/commits'))return Response.json({sha:'4'.repeat(40)});if(url.endsWith('/git/refs/heads/main'))return Response.json({object:{sha:'4'.repeat(40)}});throw new Error(`Unexpected ${url}`)};try{const r=await worker.fetch(new Request('https://test.example/content',{method:'POST',headers:{Authorization:`Bearer ${bearer}`},body:JSON.stringify({kind:'moments',id:'test-only',expectedSha:'',record:{date:'2026-12-09T00:47:00+08:00',body:'Test-only content',images:[]},uploads:[]})}),env);assert.equal(r.status,200);const tree=requests.find(x=>x.url.endsWith('/git/trees'))!.body;assert.equal(tree.tree.length,1);assert(tree.tree[0].content.includes('2026-12-09T00:47:00+08:00'));assert(tree.tree[0].content.includes('published: true'));assert.equal(requests.filter(x=>x.url.endsWith('/git/commits')).length,1);assert([...env.STORAGE.values.keys()].some(k=>k.startsWith('job:')))}finally{globalThis.fetch=original}});

test('stale SHA is rejected before a write',async()=>{const env=makeEnv();const bearer='d'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({sha:'f'.repeat(40)});try{const r=await worker.fetch(new Request('https://test.example/content',{method:'POST',headers:{Authorization:`Bearer ${bearer}`},body:JSON.stringify({kind:'moments',id:'existing',expectedSha:'a'.repeat(40),record:{date:new Date().toISOString(),body:'Text',images:[]},uploads:[]})}),env);assert.equal(r.status,409);assert(![...env.STORAGE.values.keys()].some(k=>k.startsWith('job:')))}finally{globalThis.fetch=original}});

test('a completed build is not reported live until its deployment marker matches',async()=>{const env=makeEnv();const bearer='e'.repeat(64);const job='f'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));await env.STORAGE.put(`job:${job}`,JSON.stringify({sha:'a'.repeat(40),url:env.SITE_URL,created:Date.now()}));const original=globalThis.fetch;let live=false;globalThis.fetch=async(input:any)=>{const u=String(input);if(u.includes('/actions/runs'))return Response.json({workflow_runs:[{name:'Deploy blog to GitHub Pages',conclusion:'success'}]});if(u.includes('build.json'))return Response.json({commit:live?'a'.repeat(40):'local'});throw new Error('Unexpected request')};try{const req=()=>new Request(`https://test.example/jobs/${job}`,{headers:{Authorization:`Bearer ${bearer}`}});let r=await worker.fetch(req(),env);assert.equal((await r.json() as any).status,'pending');live=true;r=await worker.fetch(req(),env);assert.equal((await r.json() as any).status,'success')}finally{globalThis.fetch=original}});

test('articles can publish with a title and an empty body',async()=>{const env=makeEnv();const bearer='c'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));const original=globalThis.fetch;const requests:{url:string;body:any}[]=[];globalThis.fetch=async(input:any,init:any)=>{const url=String(input);const body=init?.body?JSON.parse(init.body):null;requests.push({url,body});if(url.includes('/contents/src/content/posts/'))return new Response('',{status:404});if(url.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'1'.repeat(40)}});if(url.endsWith('/git/commits/'+'1'.repeat(40)))return Response.json({tree:{sha:'2'.repeat(40)}});if(url.endsWith('/git/trees'))return Response.json({sha:'3'.repeat(40)});if(url.endsWith('/git/commits'))return Response.json({sha:'4'.repeat(40)});if(url.endsWith('/git/refs/heads/main'))return Response.json({object:{sha:'4'.repeat(40)}});throw new Error(`Unexpected ${url}`)};try{const r=await worker.fetch(new Request('https://test.example/content',{method:'POST',headers:{Authorization:`Bearer ${bearer}`},body:JSON.stringify({kind:'posts',id:'test-only',expectedSha:'',record:{date:'2026-12-09T00:47:00+08:00',category:'travel',title:'Photo journal',body:'',images:[]},uploads:[]})}),env);assert.equal(r.status,200);const tree=requests.find(x=>x.url.endsWith('/git/trees'))!.body;assert.equal(tree.tree.length,1);assert(tree.tree[0].content.includes('2026-12-09T00:47:00+08:00'));assert(tree.tree[0].content.includes('draft: false'));assert.equal(requests.filter(x=>x.url.endsWith('/git/commits')).length,1);assert([...env.STORAGE.values.keys()].some(k=>k.startsWith('job:')))}finally{globalThis.fetch=original}});

test('travel cover upload is committed separately and its opacity is saved',async()=>{
  const env=makeEnv(),bearer='8'.repeat(64);
  await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));
  const original=globalThis.fetch, requests:{url:string;body:any}[]=[];
  globalThis.fetch=async(input:any,init:any)=>{const url=String(input),body=init?.body?JSON.parse(init.body):null;requests.push({url,body});if(url.includes('/contents/src/content/posts/'))return new Response('',{status:404});if(url.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'1'.repeat(40)}});if(url.endsWith('/git/commits/'+'1'.repeat(40)))return Response.json({tree:{sha:'2'.repeat(40)}});if(url.endsWith('/git/blobs'))return Response.json({sha:'5'.repeat(40)});if(url.endsWith('/git/trees'))return Response.json({sha:'3'.repeat(40)});if(url.endsWith('/git/commits'))return Response.json({sha:'4'.repeat(40)});if(url.endsWith('/git/refs/heads/main'))return Response.json({object:{sha:'4'.repeat(40)}});throw new Error(`Unexpected ${url}`)};
  try {
    const payload={kind:'posts',id:'test-cover',record:{date:new Date().toISOString(),category:'travel',destination:'MY',title:'Cover test',body:'',images:[],coverOpacity:35},coverUpload:{mime:'image/png',data:btoa('\x89PNG\r\n\x1a\n'+ 'x'.repeat(32))}};
    const response=await worker.fetch(new Request('https://test.example/content',{method:'POST',headers:{Authorization:`Bearer ${bearer}`},body:JSON.stringify(payload)}),env);
    assert.equal(response.status,200);
    const files=requests.find(x=>x.url.endsWith('/git/trees'))!.body.tree;
    assert.equal(files.length,2);
    assert.match(files[0].path,/^public\/uploads\/.*\.png$/);
    assert.match(files[1].content,/cover: "\/uploads\/.*\.png"/);
    assert.match(files[1].content,/coverOpacity: 35/);
  } finally {globalThis.fetch=original;}
});

const testMp4 = btoa('\x00\x00\x00\x18ftypisom\x00\x00\x00\x00isommp42');
test('video uploads reject spoofed formats, MOV and oversized files',()=>{
  assert.doesNotThrow(()=>validateVideo({mime:'video/mp4',data:testMp4}));
  assert.doesNotThrow(()=>validateVideo({mime:'video/webm',data:btoa('\x1a\x45\xdf\xa3webm')}));
  assert.throws(()=>validateVideo({mime:'video/mp4',data:btoa('<script>alert(1)</script>')}));
  assert.throws(()=>validateVideo({mime:'video/mp4',data:btoa('\x00\x00\x00\x18ftypqt  \x00\x00\x00\x00qt  qt  ')}));
  assert.throws(()=>validateVideo({mime:'video/mp4',data:btoa('a'.repeat(10*1024*1024+1))}));
});
test('private video drafts retain uploads and remain owner-only',async()=>{
  const env=makeEnv(),bearer='9'.repeat(64);
  await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));
  const headers={Authorization:`Bearer ${bearer}`};
  const r=await worker.fetch(new Request('https://test.example/drafts',{method:'POST',headers,body:JSON.stringify({kind:'moments',record:{date:new Date().toISOString(),body:'',images:[]},videoUpload:{mime:'video/mp4',data:testMp4}})}),env);
  assert.equal(r.status,200); const {id}=await r.json() as any;
  const read=await worker.fetch(new Request(`https://test.example/drafts/${id}`,{headers}),env);
  const d=await read.json() as any; assert.equal(d.videoUpload.data,testMp4);assert.equal(d.videoUpload.mime,'video/mp4');
  const anonymous=await worker.fetch(new Request(`https://test.example/drafts/${id}`),env);assert.equal(anonymous.status,401);
});

test('video-only moments publish their video and Markdown in one commit',async()=>{const env=makeEnv();const bearer='c'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));const original=globalThis.fetch;const requests:{url:string;body:any}[]=[];globalThis.fetch=async(input:any,init:any)=>{const url=String(input);const body=init?.body?JSON.parse(init.body):null;requests.push({url,body});if(url.includes('/contents/src/content/moments/'))return new Response('',{status:404});if(url.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'1'.repeat(40)}});if(url.endsWith('/git/commits/'+'1'.repeat(40)))return Response.json({tree:{sha:'2'.repeat(40)}});if(url.endsWith('/git/blobs'))return Response.json({sha:'5'.repeat(40)});if(url.endsWith('/git/trees'))return Response.json({sha:'3'.repeat(40)});if(url.endsWith('/git/commits'))return Response.json({sha:'4'.repeat(40)});if(url.endsWith('/git/refs/heads/main'))return Response.json({object:{sha:'4'.repeat(40)}});throw new Error(`Unexpected ${url}`)};try{const r=await worker.fetch(new Request('https://test.example/content',{method:'POST',headers:{Authorization:`Bearer ${bearer}`},body:JSON.stringify({kind:'moments',id:'test-only',expectedSha:'',record:{date:'2026-12-09T00:47:00+08:00',body:'',images:[]},uploads:[],videoUpload:{mime:'video/mp4',data:testMp4}})}),env);assert.equal(r.status,200);const tree=requests.find(x=>x.url.endsWith('/git/trees'))!.body;assert.equal(tree.tree.length,2);assert(tree.tree[0].path.endsWith('.mp4'));assert(tree.tree[1].content.includes('video: \"/uploads/'));assert(tree.tree[1].content.includes('2026-12-09T00:47:00+08:00'));assert(tree.tree[1].content.includes('published: true'));assert.equal(requests.filter(x=>x.url.endsWith('/git/commits')).length,1);assert([...env.STORAGE.values.keys()].some(k=>k.startsWith('job:')))}finally{globalThis.fetch=original}});

test('private records and media are stored only in KV and reject anonymous reads',async()=>{
  const env=makeEnv(),bearer='8'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));
  const headers={Authorization:`Bearer ${bearer}`},original=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error('Private save must not contact GitHub')};
  try{
    const payload={kind:'moments',record:{date:new Date().toISOString(),body:'Private text',images:[null]},uploads:[{index:0,mime:'image/gif',data:btoa('GIF89a-test')}],videoUpload:{mime:'video/mp4',data:testMp4}};
    let r=await worker.fetch(new Request('https://test.example/private',{method:'POST',headers,body:JSON.stringify(payload)}),env);assert.equal(r.status,200);
    const saved=await r.json() as any;
    const url=`https://test.example/private/item?kind=moments&id=${saved.id}`;
    r=await worker.fetch(new Request(url,{headers}),env);const item=await r.json() as any;assert.equal(item.record.body,'Private text');assert.equal(item.uploads[0].data,payload.uploads[0].data);assert.equal(item.videoUpload.data,testMp4);
    assert.equal((await worker.fetch(new Request(url),env)).status,401);
    assert.equal((await worker.fetch(new Request('https://test.example/private'),env)).status,401);
    const stale=await worker.fetch(new Request('https://test.example/private',{method:'POST',headers,body:JSON.stringify({...payload,id:saved.id,privateVersion:'wrong'})}),env);assert.equal(stale.status,409);
    const trash=await worker.fetch(new Request('https://test.example/private/trash',{method:'POST',headers,body:JSON.stringify({kind:'moments',id:saved.id,version:saved.version})}),env);assert.equal(trash.status,200);assert.equal((await worker.fetch(new Request(url,{headers}),env)).status,404);
    const trashKey=[...env.STORAGE.values.keys()].find(k=>k.startsWith('trash:'))!;
    r=await worker.fetch(new Request(`https://test.example/trash/${trashKey.slice(6)}/restore`,{method:'POST',headers}),env);assert.equal(r.status,200);assert.equal((await r.json() as any).private,true);
    assert.equal((await worker.fetch(new Request(url,{headers}),env)).status,200);
  }finally{globalThis.fetch=original;}
});
test('public to private removes the public file and keeps an authenticated copy',async()=>{
  const env=makeEnv(),bearer='7'.repeat(64);await env.STORAGE.put(`session:${bearer}`,JSON.stringify({token:'fake-token',expires:Date.now()+100000}));
  const headers={Authorization:`Bearer ${bearer}`},original=globalThis.fetch;let tree:any;
  const content='---\ndate: "2026-12-09T00:00:00Z"\nimages: []\npublished: true\n---\nPrivate after change\n';
  globalThis.fetch=async(input:any,init:any)=>{const u=String(input),b=init?.body?JSON.parse(init.body):null;
    if(u.includes('/contents/'))return Response.json({sha:'a'.repeat(40),content:btoa(content)});
    if(u.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'1'.repeat(40)}});
    if(u.endsWith('/git/commits/'+'1'.repeat(40)))return Response.json({tree:{sha:'2'.repeat(40)}});
    if(u.endsWith('/git/trees')){tree=b;return Response.json({sha:'3'.repeat(40)})}
    if(u.endsWith('/git/commits'))return Response.json({sha:'4'.repeat(40)});
    if(u.endsWith('/git/refs/heads/main'))return Response.json({});throw new Error(u);
  };
  try{
    const r=await worker.fetch(new Request('https://test.example/visibility',{method:'POST',headers,body:JSON.stringify({kind:'moments',id:'published-example',expectedSha:'a'.repeat(40),visibility:'private'})}),env);
    assert.equal(r.status,200);assert.equal(tree.tree.length,1);assert.equal(tree.tree[0].sha,null);assert.equal(tree.tree[0].path,'src/content/moments/published-example.md');
    assert([...env.STORAGE.values.keys()].some(k=>k==='private:moments:published-example'));
    assert(![...env.STORAGE.values.keys()].some(k=>k.startsWith('draft:')));
  }finally{globalThis.fetch=original;}
});

test('an essay without a cover can be drafted but cannot go public', async () => {
  const env = makeEnv(), bearer = '3'.repeat(64);
  await env.STORAGE.put('session:'+bearer,JSON.stringify({token:'fake',expires:Date.now()+60000}));
  const post = (path:string, cover='') => worker.fetch(new Request('https://test.example/'+path,{
    method:'POST',headers:{Authorization:'Bearer '+bearer},
    body:JSON.stringify({kind:'posts',record:{category:'life',date:new Date().toISOString(),title:'Essay',cover,images:[]}})
  }),env);
  assert.equal((await post('drafts')).status,200);
  assert.equal((await post('content')).status,400);
  assert.equal((await post('content','/uploads/movie.mp4')).status,400);
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response('',{status:404});
  try {
    assert.equal((await post('content','/uploads/missing.webp')).status,400);
  }finally{globalThis.fetch=original;}
});

test('gallery cover keeps crop parameters outside essay body and images',async()=>{
  const env=makeEnv(), bearer='2'.repeat(64);
  await env.STORAGE.put('session:'+bearer,JSON.stringify({token:'fake',expires:Date.now()+60000}));
  const original=globalThis.fetch;
  let content='';
  globalThis.fetch=async(input:any,init:any)=>{
    const u=String(input);
    if(u.includes('/contents/public/uploads/'))return Response.json({type:'file'});
    if(u.includes('/contents/src/'))return new Response('',{status:404});
    if(u.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'1'.repeat(40)}});
    if(u.endsWith('/git/commits/'+'1'.repeat(40)))return Response.json({tree:{sha:'2'.repeat(40)}});
    if(u.endsWith('/git/trees')){
      const files=JSON.parse(init.body).tree;
      assert.equal(files.length,1);
      content=files[0].content;
      return Response.json({sha:'3'.repeat(40)});
    }
    if(u.endsWith('/git/commits')||u.endsWith('/git/refs/heads/main'))return Response.json({sha:'4'.repeat(40)});
    throw Error('Unexpected URL '+u);
  };
  try{
    const payload={kind:'posts',record:{category:'life',date:new Date().toISOString(),title:'Essay',body:'Original text',images:[],cover:'/uploads/book.webp',coverShape:'wide',coverX:74,coverY:29,coverZoom:145}};
    const result=await worker.fetch(new Request('https://test.example/content',{method:'POST',headers:{Authorization:'Bearer '+bearer},body:JSON.stringify(payload)}),env);
    assert.equal(result.status,200);
    for(const line of ['cover: "/uploads/book.webp"','coverShape: "wide"','coverX: 74','coverY: 29','coverZoom: 145','images: []'])assert.ok(content.includes(line));
    assert.equal(content.split('---\n\n')[1],'Original text\n');
  }finally{globalThis.fetch=original;}
});

test('room changes require ownership, a current revision and a safe atomic media commit',async()=>{
  const env=makeEnv(), bearer='2'.repeat(64), endpoint='https://test.example/room';
  await env.STORAGE.put('session:'+bearer,JSON.stringify({token:'fake',expires:Date.now()+60000}));
  assert.equal((await worker.fetch(new Request(endpoint),env)).status,401);
  const headers={Authorization:'Bearer '+bearer};
  const original=globalThis.fetch;
  let tree:any[]=[];
  globalThis.fetch=async(input,init)=>{
    const url=String(input);
    if(url.includes('/contents/src/data/room.json'))return Response.json({sha:'now',content:btoa('[]')});
    if(url.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'parent'}});
    if(url.endsWith('/git/commits/parent'))return Response.json({tree:{sha:'base'}});
    if(url.endsWith('/git/trees'))tree=JSON.parse(String(init?.body)).tree;
    return Response.json({sha:'new'});
  };
  try {
    const get=await worker.fetch(new Request(endpoint,{headers}),env);
    assert.deepEqual(await get.json(),{items:[],sha:'now'});
    const item={kind:'books',name:'Test',id:'b',image:'',link:'',note:''};
    const save=(changes={})=>worker.fetch(new Request(endpoint,{method:'POST',headers,body:JSON.stringify({items:[item],expectedSha:'now',...changes})}),env);
    assert.equal((await save({expectedSha:'old'})).status,409);
    assert.equal((await save({items:[{...item,link:'javascript:alert(1)'}]})).status,400);
    assert.equal((await save({items:[item,item]})).status,400);
    assert.equal(tree.length,0);
    const result=await save({upload:{id:'b',mime:'image/png',data:btoa('\x89PNG\r\n\x1a\n'+'x'.repeat(32))}});
    assert.equal(result.status,200);
    assert.equal(tree.length,2);
    assert.equal(tree[1].path,'src/data/room.json');
    assert.equal('public'+JSON.parse(tree[1].content)[0].image,tree[0].path);
    const uploadFilm=(kind:string,data:string)=>worker.fetch(new Request(endpoint+'/video',{
      method:'POST',headers,body:JSON.stringify({expectedSha:'now',items:[{...item,kind}],
        videoUpload:{id:'b',mime:'video/mp4',data:btoa(data)}})
    }),env);
    const mp4='0000ftypisom'+'0'.repeat(16);
    assert.equal((await uploadFilm('books',mp4)).status,400);
    assert.equal((await uploadFilm('film','invalid')).status,400);
    assert.equal((await uploadFilm('film',mp4)).status,200);
    assert.equal(tree.length,2);
    assert.match(tree[0].path,/^public\/uploads\/[\w-]+\.mp4$/);
    const film=JSON.parse(tree[1].content)[0];
    assert.equal('public'+film.link,tree[0].path);
    assert.equal((await save({items:[film]})).status,200);
  } finally { globalThis.fetch=original }
});

test('an owner can read and republish a research article without an essay cover', async () => {
  const env = makeEnv();
  const bearer = '7'.repeat(64);
  await env.STORAGE.put('session:' + bearer, JSON.stringify({token: 'fake', expires: Date.now() + 60000}));
  const headers = {Authorization: 'Bearer ' + bearer};
  const endpoint = 'https://test.example/content';
  const id = 'research-example';
  const path = key('posts', id);
  const source = '---\ntitle: QLED\ncategory: research\ndate: "2026-12-11T06:24:00.000Z"\n---\n\nStudy notes\n';
  let tree: {path: string; content: string}[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('/contents/' + path)) return Response.json({sha:'a'.repeat(40), content:btoa(source)});
    if (url.endsWith('/git/ref/heads/main')) return Response.json({object:{sha:'parent'}});
    if (url.endsWith('/git/commits/parent')) return Response.json({tree:{sha:'base'}});
    if (url.endsWith('/git/trees')) tree = JSON.parse(String(init?.body)).tree;
    return Response.json({sha:'new'});
  };
  try {
    const get = await worker.fetch(new Request(endpoint + '?kind=posts&id=' + id, {headers}), env);
    assert.equal(get.status, 200);
    const {record, sha} = await get.json() as any;
    assert.equal(record.category, 'research');
    assert.equal(record.body, 'Study notes');
    record.body = 'Updated notes';
    const post = await worker.fetch(new Request(endpoint, {
      method: 'POST', headers,
      body: JSON.stringify({kind:'posts', id, expectedSha:sha, record}),
    }), env);
    assert.equal(post.status, 200, await post.text());
    assert.equal(tree.length, 1);
    assert.equal(tree[0].path, path);
    assert.match(tree[0].content, /category: "research"/);
    assert.match(tree[0].content, /Updated notes/);
  } finally {
    globalThis.fetch = original;
  }
});

test('legacy guestbook submissions stay private until approved', async () => {
  const env = makeEnv();
  const token = 'a'.repeat(64);
  await env.STORAGE.put('session:' + token, JSON.stringify({token:'fake', expires:Date.now()+100000}));
  const send = (path:string, data?:object, owner=false) => worker.fetch(new Request('https://test.example/guestbook'+path,{
    method:data?'POST':'GET',
    headers:{Origin:'https://coserbally.github.io','Content-Type':'application/json',...(owner?{Authorization:'Bearer '+token}:{})},
    body: JSON.stringify(data),
  }),env);
  const entry = {name:'Guest',message:'Hello'};
  assert.equal((await send('',entry)).status,202);
  assert.equal((await send('',entry)).status,429);
  assert.equal((await send('/manage')).status,401);
  assert.deepEqual((await (await send('')).json()).entries,[]);
  const [pending] = (await (await send('/manage',undefined,true)).json()).entries;
  const id = pending.id;
  assert.equal((await send('/manage',{id,action:'approve'})).status,401);
  assert.equal((await send('/manage',{id,action:'approve'},true)).status,200);
  assert.deepEqual((await (await send('')).json()).entries,[pending]);
  assert.equal((await send('/manage',{id,action:'remove'},true)).status,200);
  assert.deepEqual((await (await send('')).json()).entries,[]);
});

test('guestbook publishes immediately and restricts deletion to the owner', async () => {
  const env = makeEnv();
  const token = 'b'.repeat(64);
  await env.STORAGE.put('session:' + token, JSON.stringify({token:'fake', expires:Date.now()+100000}));
  const send = (path:string, data?:object, owner=false) => worker.fetch(new Request('https://test.example/guestbook'+path,{
    method:data?'POST':'GET',
    headers:{Origin:'https://coserbally.github.io','Content-Type':'application/json',...(owner?{Authorization:'Bearer '+token}:{})},
    body: JSON.stringify(data),
  }),env);
  const input = {name:'',message:'你好 🌙',publish:true};
  const response = await send('',input);
  assert.equal(response.status,201);
  const {entry} = await response.json();
  assert.equal(entry.message,input.message);
  assert.equal(entry.name,'');
  assert.deepEqual((await (await send('')).json()).entries,[entry]);
  assert.deepEqual((await (await send('/manage',undefined,true)).json()).entries,[]);
  assert.equal((await send('',input)).status,429);
  const remove = {id:entry.id,action:'remove'};
  assert.equal((await send('/manage',remove)).status,401);
  assert.equal((await send('/manage',remove,true)).status,200);
  assert.deepEqual((await (await send('')).json()).entries,[]);
});

test('contact accepts anonymous mail only to the fixed inbox and never publishes the body', async () => {
  const messages: any[] = [];
  const env = {...makeEnv(), CONTACT_EMAIL:{send:async (mail:unknown)=>messages.push(mail)}};
  const send=(body:object,origin='https://coserbally.github.io')=>worker.fetch(
    new Request('https://test.example/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  assert.equal((await send({message:'hello'},'https://example.org')).status,403);
  for(const extra of [{to:'other@example.org'},{message:' '},{website:'spam'},{email:'bad'}])
    assert.equal((await send({message:'hello',...extra})).status,400);
  assert.equal((await send({message:'hello'})).status,200);
  assert.equal(messages[0].to,'zepry123@163.com');
  assert.equal(messages[0].replyTo,undefined);
  assert.equal((await send({message:'hello'})).status,429);
  assert.equal(messages.length,1);
  assert.deepEqual([...env.STORAGE.values.values()],['1']);
  env.STORAGE.values.clear();
  env.CONTACT_EMAIL.send=async()=>{throw Error('unavailable')};
  assert.equal((await send({message:'hello'})).status,503);
});
