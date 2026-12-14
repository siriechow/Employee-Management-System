const $=s=>document.querySelector(s), dialog=$('dialog'),editor=$('#editor');
let data,token,view='Dashboard',page=0,filtered=[],cols={},timer;
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const money=n=>Number(n).toLocaleString('en-IN',{style:'currency',currency:'INR'});
const handlers=new Map();
const button=(label,fn,style='')=>{
 const id=crypto.randomUUID();
 handlers.set(id,fn);
 return `<button type="button" class="${style}" data-handler="${id}">${label}</button>`;
};
document.addEventListener('click',e=>handlers.get(e.target.closest('button')?.dataset.handler)?.());
$('#logout').onclick=logout;
$('#theme').onclick=theme;
$('#cancel').onclick=()=>dialog.close();
$('#google').onclick=googleSignIn;
dialog.addEventListener('close',()=>{$('#fields').replaceChildren();editor.onsubmit=null});
function theme(){
 document.body.classList.toggle('dark');
 localStorage.theme=document.body.className;
}
document.body.className=localStorage.theme||'';
function notify(message){
 clearTimeout(timer);$('#notice').textContent=message;$('#notice').hidden=false;
 timer=setTimeout(()=>$('#notice').hidden=true,4000);
}
async function post(path,params){
 const res=await fetch('/'+path,{method:'POST',headers:{'X-CSRF-TOKEN':token},body:new URLSearchParams(params)});
 if(res.status===429)throw Error('Too many attempts. Wait one minute.');
 if(!res.ok)throw Error(path==='login'?'Incorrect username or password.':res.status===403||res.status===401?'Session unavailable. Refresh and sign in again.':(await res.text())||'Request failed.');
}
async function logout(){await post('logout',{});location.reload()}
$('#login').onsubmit=async e=>{
 e.preventDefault();
 try{await post('login',new FormData(e.target));location.reload()}
 catch(err){$('#login p[role]').textContent=err.message}
};
async function start(){
 const state=await (await fetch('/csrf')).json();
 token=state.token;
 googleEnabled=state.google;
 $('#googleHint').textContent=googleEnabled?'Link your Google account in My profile before first use.':'Google setup pending';
 const outcome=new URLSearchParams(location.search).get('google');
 if(outcome){
  history.replaceState(null,'','/');
  notify(outcome==='linked'?'Google account linked.':'Google sign-in failed. Link the matching work account in My profile first.');
 }
 if(!state.signedIn){$('#login').hidden=false;return}
 $('#shell').hidden=false;
 await reload();
}
async function reload(){
 const res=await fetch('/data');
 if(res.status===401)return location.reload();
 if(!res.ok)throw Error(await res.text());
 data=await res.json();
 $('#identity').textContent=data.admin?'Administrator':data.people[0].name;
 $('#date').textContent=new Date(data.today+'T00:00:00').toLocaleDateString('en-IN',{dateStyle:'full'})+' · IST';
 go(view);
}
async function change(path,params){
 try{await post(path,params);await reload();notify('Changes saved')}
 catch(e){notify(e.message)}
}
function form(title,html,path,submit='Save'){
 $('dialog h2').textContent=title;
 $('#fields').innerHTML=html;
 $('dialog [role]').textContent='';
 $('dialog .primary').textContent=submit;
 editor.onsubmit=async e=>{
  e.preventDefault();
  const btn=$('dialog .primary');btn.disabled=true;
  try{
   if(path){const fields=new FormData(editor);if(path==='employee/leave')await seal(fields);await post(path,fields);dialog.close();await reload();notify('Changes saved')}
   else print();
  }catch(err){$('dialog [role]').textContent=err.message}
  finally{btn.disabled=false}
 };
 dialog.showModal();
}
const input=(key,label,value='',type='text',attrs='required maxlength="80"')=>`<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${esc(value)}">`;
const options=items=>items.map(s=>`<option>${esc(s)}</option>`).join('');
function person(id=0){
 const p=data.people.find(x=>x.id===id)||{};
 form(id?'Edit employee':'Add employee',hidden('id',id)+input('name','Full name',p.name)+input('email','Work email',p.email,'email','required maxlength="160"')+
 input('role','Job title',p.job_title)+input('department','Department',p.department,'text','list="depts" required maxlength="80"')+
 `<datalist id="depts">${options(data.departments.map(d=>d.name))}</datalist>`+
 input('password',id?'Set or reset password (optional)':'Login password (optional)','','password','minlength="10" maxlength="72" autocomplete="new-password" placeholder="At least 10 characters"'),'admin/save');
}
function removePerson(id){
 form('Delete employee?',hidden('id',id)+'Permanently delete '+esc(data.people.find(x=>x.id===id).name)+' and all associated attendance, leave and payslips?','admin/delete','Delete');
}
function requestLeave(){
 const attr='required min="'+data.today+'"';
 form('Request leave',input('starts','First day',data.today,'date',attr)+input('ends','Last day',data.today,'date',attr)+privateFields(),'employee/leave','Submit request');
}
function payroll(){
 if(!data.people.length)return notify('Add an employee first.');
 const attr='required min="0" step=".01"';
 form('Issue payslip',`<label>Employee<select name="employee">${data.people.map(p=>`<option value="${p.id}">${esc(p.name)} · ${esc(p.email)}</option>`).join('')}</select></label>`+
 input('period','Pay month',data.today.slice(0,7),'month','required')+input('gross','Gross pay (₹)','','number',attr)+input('deductions','Deductions (₹)',0,'number',attr)+'<p>One final payslip per employee per month.</p>','admin/pay','Issue payslip');
}
function slip(i){
 const p=filtered[i];
 form('Payslip · '+p.period,`<h2>${esc(p.name)} · #${p.employee}</h2><p>Gross pay &nbsp; ${money(p.gross)}</p><p>Deductions &nbsp; ${money(p.deductions)}</p><h2>Net pay &nbsp; ${money(p.net)}</h2>`,null,'Print / PDF');
}
async function photo(file){
 if(!file)return;
 try{
 const img=await createImageBitmap(file),canvas=document.createElement('canvas'),size=Math.min(img.width,img.height);
 canvas.width=canvas.height=240;
 canvas.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,240,240);
 await change('employee/photo',{photo:canvas.toDataURL('image/jpeg',.8)});
 }catch{notify('Choose a valid image.')}
}
function go(next){
 handlers.clear();view=next;page=0;
 const {admin,people,departments,attendance,leave,pay,today}=data;
 const tabs=admin?['Dashboard','Employees','Departments','Attendance','Leave','Payroll','Activity']:['Dashboard','My profile','Attendance','Leave','Payslips'];
 $('nav').innerHTML=tabs.map((s,i)=>button(['◫','◎','▤','◷','◇','▥','≡'][i]+' &nbsp; '+s,()=>go(s),s===view?'selected':'')).join('');
 $('#title').textContent=view;
 const active=attendance.filter(r=>r.dayText===today),pending=leave.filter(r=>r.status==='Pending');
 const clock=admin?'':active[0]?.departure?'<span class="tag">Shift complete</span>':button(active.length?'Check out':'Check in',()=>change('employee/clock',{action:active.length?'out':'in'}),'primary');
 const actions=$('#actions'),content=$('#content');
 actions.innerHTML='';content.innerHTML='';
 if(view==='Dashboard'){
  actions.innerHTML=admin?button('+ Add employee',()=>person(),'primary'):clock;
  const metrics=admin?[['Employees',people.length,'Employees'],['Checked in today',active.length,'Attendance'],['Pending leave',pending.length,'Leave']]:
  [['Days attended',attendance.filter(r=>r.dayText.startsWith(today.slice(0,7))).length,'Attendance'],['Pending leave',pending.length,'Leave'],['Payslips',pay.length,'Payslips']];
  const bars=admin?departments.map(d=>[d.name,d.total]):['Pending','Approved','Rejected'].map(s=>[s,leave.filter(r=>r.status===s).length]);
  const max=Math.max(1,...bars.map(r=>r[1]));
  content.innerHTML='<div class="grid">'+metrics.map(([label,n,tab])=>`<article><small>${label}</small><b>${n}</b>${button('View →',()=>go(tab))}</article>`).join('')+'</div>'+
   `<article><h2>${admin?'Team size by department':'Leave requests by status'}</h2>${bars.map(([label,n])=>`<div class="bar">${esc(label)}<div><span style="width:${100*n/max}%"></span></div>${n}</div>`).join('')||'<p>Add employees to see team sizes.</p>'}</article>`+
   '<section><h2>Recent leave requests</h2>'+table(leave.slice(0,5),{name:'Employee',starts:'From',ends:'To',status:'Status'})+'</section>';
  return;
 }
 if(view==='My profile'){
  const p=people[0];
  content.innerHTML=`<article class="profile">${avatar(p)}<div><h2>${esc(p.name)}</h2>${esc(p.job_title)} · ${esc(p.department)}<br>${esc(p.email)}<label>Update photo<input type="file" accept="image/*" id="picture"></label>${googleProfile()}</div></article>`;
  $('#picture').onchange=e=>photo(e.target.files[0]);
  return;
 }
 if(view==='Employees')actions.innerHTML=button('+ Add employee',()=>person(),'primary');
 if(view==='Departments')actions.innerHTML=button('+ Department',()=>form('New department',input('department','Name'),'admin/department'),'primary');
 if(view==='Attendance')actions.innerHTML=clock;
 if(view==='Leave'&&!admin)actions.innerHTML=button('+ Request leave',requestLeave,'primary');
 if(view==='Payroll')actions.innerHTML=button('+ Issue payslip',payroll,'primary');
 const payrollCols={name:'Employee',period:'Month',gross:'Gross',deductions:'Deductions',net:'Net pay'};
 const config={
 Employees:[people,{id:'ID',name:'Employee',email:'Email',job_title:'Job title',department:'Department'}],
 Departments:[departments,{name:'Department',total:'Employees'}],
 Attendance:[attendance,{name:'Employee',dayText:'Date',arrival:'Check-in',departure:'Check-out'}],
 Leave:[leave,{name:'Employee',starts:'From',ends:'To',reason:'Reason',status:'Status'}],
 Payroll:[pay,payrollCols],Payslips:[pay,payrollCols],Activity:[data.activity,{created:'Date & time',actor:'User',event:'Activity'}]};
 const [rows,columns]=config[view];cols=columns;
 const key=view==='Employees'?'department':view==='Leave'?'status':view==='Attendance'?'dayText':view==='Payroll'?'period':'';
 content.innerHTML=`<section><div class="tools"><input type="search" placeholder="Search ${view.toLowerCase()}" aria-label="Search"><select aria-label="Filter" ${key?'':'hidden'}><option value="">All ${cols[key]||''}</option>${options([...new Set(rows.map(r=>r[key]))])}</select>${button('Excel',excel)+button('CSV',csv)}${button('Print / PDF',printReport)}</div><div id="results"></div></section>`;
 const search=$('.tools input'),filter=$('.tools select');
 function update(){
  filtered=rows.filter(r=>(!filter.value||r[key]===filter.value)&&Object.keys(cols).some(k=>String(r[k]).toLowerCase().includes(search.value.toLowerCase())));
  paginate(0);
 }
 search.oninput=filter.onchange=update;update();
}

function avatar(p){return p.photo?`<img alt="" src="${esc(p.photo)}">`:''}
function controls(r,i){
 switch(view){
 case 'Employees':return button('Edit',()=>person(r.id))+button('Delete',()=>removePerson(r.id),'danger');
 case 'Departments':return r.total?'':button('Remove',()=>change('admin/department',{department:r.name,remove:1}));
 case 'Leave':return data.admin&&r.status==='Pending'?['Approved','Rejected'].map(s=>button(s.slice(0,-(s==='Approved'?1:2)),()=>change('admin/decision',{id:r.id,status:s}))).join(''):'';
 case 'Payroll':case 'Payslips':return button('View',()=>slip(i));
 default:return '';
 }
}
function table(rows,columns,offset=0){
 if(!rows.length)return '<p>No records to display.</p>';
 const actions=rows.map((r,i)=>controls(r,offset+i)),show=actions.some(Boolean);
 return '<table><thead><tr>'+Object.values(columns).map(s=>'<th>'+s+'</th>').join('')+(show?'<th>Actions</th>':'')+'</tr></thead><tbody>'+
 rows.map((r,i)=>'<tr>'+Object.keys(columns).map(k=>{
 let value=esc(r[k]??'—');
 if(k==='reason'&&r.encrypted)value=button('Decrypt',()=>reveal(r));
 if(k==='name')value=avatar(r)+value;
 if(k==='status')value=`<span class="tag ${value}">${value}</span>`;
 if(['gross','net','deductions'].includes(k))value=money(r[k]);
 return '<td>'+value+'</td>';
 }).join('')+(show?'<td>'+actions[i]+'</td>':'')+'</tr>').join('')+'</tbody></table>';
}
function paginate(n){
 document.querySelectorAll("#results [data-handler]").forEach(el=>handlers.delete(el.dataset.handler));
 page=n;const start=n*10;
 $('#results').innerHTML=table(filtered.slice(start,start+10),cols,start)+`<footer>${filtered.length} records · Page ${page+1} ${page?button('Previous',()=>paginate(page-1)):''}${filtered.length>start+10?button('Next',()=>paginate(page+1)):''}</footer>`;
}
function printReport(){
 $('#results').innerHTML='<h2>'+view+'</h2>'+table(filtered,cols);
 print();paginate(page);
}
function csv(){
 const lines=[Object.values(cols),...filtered.map(r=>Object.keys(cols).map(k=>r[k]))];
 const text=lines.map(row=>row.map(value=>'"'+String(value??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv'}));
 a.download=view+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
start().catch(e=>notify(e.message));
