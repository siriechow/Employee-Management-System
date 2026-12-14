const {chromium}=require(process.env.PW||'playwright');
const assert=require('node:assert/strict');
const url=process.env.BASE||'http://127.0.0.1:8787';
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 const admin=await browser.newPage(),user=await browser.newPage();
 const department='Privacy'+Date.now(),email=department+'@example.org',password=crypto.randomUUID();
 async function login(p,name,pass){
  p.setDefaultTimeout(6500);
  await p.goto(url);
  await p.fill('[name=username]',name);
  await p.fill('[name=password]',pass);
  await p.click('#login .primary');
  await p.waitForSelector('article');
 }
 async function send(path,fields){
  const response=await admin.evaluate(async({path,fields})=>{
   const r=await fetch('/admin/'+path,{method:'POST',headers:{'X-CSRF-TOKEN':token},body:new URLSearchParams(fields)});
   return r.status;
  },{path,fields});
  assert.equal(response,200);
 }
 let id;
 try{
  await user.goto(url);
  if(await user.evaluate(()=>googleEnabled)){
   const redirect=await user.evaluate(async()=> (await (await fetch('/google/start',{method:'POST',headers:{'X-CSRF-TOKEN':token}})).json()).url);
   const address=new URL(redirect);
   assert.equal(address.origin,'https://accounts.google.com');
   assert.equal(address.searchParams.get('code_challenge_method'),'S256');
   await user.goto(url+'/google/callback?state=invalid&code=invalid');
   await user.waitForSelector('#login');
   console.log('Google redirect and invalid state passed');
  }
  await login(admin,'admin',process.env.ADMIN_PASSWORD||require('fs').readFileSync('admin.local','utf8').trim());
  await send('save',{email,password,department,name:'Privacy test',role:'Test'});
  id=await admin.evaluate(async email=>(await (await fetch('/data')).json()).people.find(p=>p.email===email).id,email);
  await login(user,email,password);
  await user.locator('nav button',{hasText:'Leave'}).click();
  await user.click('#actions button');
  const reason=crypto.randomUUID();
  const key=await user.inputValue('#privateKey');
  await user.fill('#privateReason',reason);
  await user.check('.confirm input');
  const capture=user.waitForRequest(r=>r.url().endsWith('/employee/leave'));
  await user.click('dialog .primary');
  const form=new URLSearchParams((await capture).postData());
  assert(form.has('encrypted')&&!form.has('reason'));
  assert(![...form.values()].some(v=>v.includes(reason)||v.includes(key)));
  await user.waitForSelector('#results button:has-text("Decrypt")');
  await admin.reload();
  await admin.locator('nav button',{hasText:'Leave'}).click();
  await admin.locator('tr',{hasText:'Privacy test'}).first().getByText('Decrypt').click();
  await admin.fill('#unlock','invalid');
  await admin.click('dialog .primary');
  await admin.waitForSelector('dialog [role=alert]:has-text("Incorrect")');
  await admin.fill('#unlock',key);
  await admin.click('dialog .primary');
  await admin.waitForFunction(()=>document.querySelector('#plain').textContent.length>0);
  assert.equal(await admin.textContent('#plain'),reason);
  console.log('Browser encryption, wrong-key denial and HR decryption passed');
 }finally{
  try{if(id){await send('delete',{id});await send('department',{department,remove:1})}}
  finally{await browser.close()}
 }
})();
