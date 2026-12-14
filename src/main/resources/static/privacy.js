let googleEnabled=false;
async function googleSignIn(){
 if(!googleEnabled){
  $('#login [role]').textContent='Google sign-in requires an OAuth client. See the Google setup section of README.md.';
  return;
 }
 try{
  const r=await fetch('/google/start',{method:'POST',headers:{'X-CSRF-TOKEN':token}});
  if(!r.ok)throw Error();
  location.assign((await r.json()).url);
 }catch{notify('Unable to start Google sign-in. Refresh and try again.')}
}
function googleProfile(){
 if(data.linked)return button('Unlink Google',()=>change('employee/unlink',{}));
 return googleEnabled?button('Link Google account',googleSignIn):'<small>Google linking requires administrator setup.</small>';
}
const to64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const from64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const utf8=new TextEncoder();
function settings(iv,id,start,end){
 return {name:'AES-GCM',iv,additionalData:utf8.encode(['roster-v1',id,start,end].join('|'))};
}
function privateFields(){
 if(!crypto.subtle)throw Error('Open Roster over HTTPS or localhost.');
 return '<label>Private reason<input id="privateReason" maxlength="250" required autocomplete="off" spellcheck="false"></label>'+
 '<label>Key for this request<input id="privateKey" readonly autocomplete="off" value="'+to64(crypto.getRandomValues(new Uint8Array(32)))+'"></label>'+
 '<small>Save this key and share it privately with HR outside Roster. Anyone with the key and encrypted record can read the reason. Lost keys cannot be recovered.</small>'+
 '<label class="confirm"><input type="checkbox" required> I saved the key</label>';
}
async function seal(fields){
 const reason=$('#privateReason').value.trim();
 if(!reason)throw Error('Enter a reason.');
 const key=await crypto.subtle.importKey('raw',from64($('#privateKey').value),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt(settings(iv,data.people[0].id,fields.get('starts'),fields.get('ends')),key,utf8.encode(reason));
 fields.set('encrypted','v1:'+to64(iv)+':'+to64(cipher));
}
function reveal(row){
 form('Private leave reason','<label>Request key<input id="unlock" type="password" autocomplete="off" required></label><p id="plain"></p>',null,'Decrypt');
 editor.onsubmit=async e=>{
  e.preventDefault();
  $('#plain').textContent='';
  try{
   const [,iv,cipher]=row.encrypted.split(':');
   const raw=from64($('#unlock').value.trim());
   if(raw.length!==32)throw Error();
   const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
   const plain=await crypto.subtle.decrypt(settings(from64(iv),row.employee,row.starts,row.ends),key,from64(cipher));
   $('#plain').textContent=new TextDecoder().decode(plain);
   $('dialog [role]').textContent='';
   $('#unlock').value='';
  }catch{$('dialog [role]').textContent='Incorrect key or modified request.'}
 };
}
