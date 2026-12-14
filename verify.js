const assert=require('node:assert/strict');
const base=process.env.BASE||'http://127.0.0.1:8787';
function client(){
 let cookie='',token='';
 async function call(path,params,status=200){
  const r=await fetch(base+'/'+path,{headers:{cookie,'X-CSRF-TOKEN':token},method:params?'POST':'GET',body:params?new URLSearchParams(params):undefined});
  cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie;
  const body=await r.text();
  assert.equal(r.status,status,path+' '+r.status+' '+(r.ok?'':body.slice(0,120)));
  if(r.ok&&body)return JSON.parse(body);
 }
 async function login(username,password){
  token=(await call('csrf')).token;
  await call('login',{username,password},204);
  token=(await call('csrf')).token;
 }
 return {call,login};
}
(async()=>{
 const a=client(),u=client();
 await a.call('data',null,401);
 await a.login('admin',process.env.ADMIN_PASSWORD||require('fs').readFileSync('admin.local','utf8').trim());
 const key=Date.now(),department='QA'+key,email=key+'@example.org',password=crypto.randomUUID();
 const p={name:'<Test>',role:'Tester',department,email,password};
 await a.call('admin/save',{...p,email:'bad'},400);
 await a.call('admin/save',p);
 const id=(await a.call('data')).people.find(r=>r.email===email).id;
 try{
 await a.call('admin/save',p,409);
 await a.call('admin/save',{...p,id,name:'Edited'});
 await u.login(email,password);
 const d=await u.call('data');
 assert.equal(d.people.length,1);assert.equal(d.people[0].name,'Edited');
 await u.call('admin/delete',{id},403);
 await u.call('employee/clock',{action:'in'});
 await u.call('employee/clock',{action:'in'},409);
 await u.call('employee/clock',{action:'out'});
 await u.call('employee/leave',{starts:d.today,ends:d.today,reason:'Test'},400);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt']);
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from(['roster-v1',id,d.today,d.today].join('|'))},key,Buffer.from('Test'));
 const leave={starts:d.today,ends:d.today,encrypted:'v1:'+Buffer.from(iv).toString('base64')+':'+Buffer.from(cipher).toString('base64')};
 await u.call('employee/leave',leave);
 await u.call('employee/leave',leave,400);
 const request=(await u.call('data')).leave[0];
 assert.equal(request.encrypted,leave.encrypted);
 assert.equal(request.reason,'Encrypted');
 await a.call('admin/decision',{id:request.id,status:'Approved'});
 await a.call('admin/pay',{employee:id,period:d.today.slice(0,7),gross:1000,deductions:99});
 const after=await u.call('data');
 assert.equal(after.pay[0].net,901);assert.equal(after.leave[0].status,'Approved');assert(after.attendance[0].departure);
 }finally{
 await a.call('admin/delete',{id});
 await a.call('admin/department',{department,remove:'1'});
 }
 await u.call('data',null,400);
 console.log('Passed authentication, CRUD, roles, attendance, leave, payroll and revocation');
})();
