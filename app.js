'use strict';
const db = supabase.createClient('https://zaxluwqstbxmtwmwcftd.supabase.co','sb_publishable_2PqoIqmJO5diuCLSfypXzg_0dRrEomW',{auth:{storage:sessionStorage}});
const $ = id => document.getElementById(id);
// textContent only: user data is never parsed as HTML
function el(tag, text, cls){const e=document.createElement(tag); if(text!=null)e.textContent=text; if(cls)e.className=cls; return e;}
const say = (t,bad) => {$('msg').textContent=t; $('msg').className=t?'alert alert-'+(bad?'danger':'success'):'';};
async function run(q){const {data,error}=await q; if(error){say('Could not complete that. Check your input and permissions.',true); throw new Error('request failed');} return data;}
const button=(text,fn)=>{const b=el('button',text,'btn btn-sm btn-outline-primary'); b.onclick=async()=>{b.disabled=true; try{await fn();}catch{} b.disabled=false;}; return b;};
const select=items=>{const s=el('select',null,'form-select w-auto'); items.forEach(([v,t])=>{const o=el('option',t); o.value=v; s.append(o);}); return s;};
const card=(...kids)=>{const d=el('div',null,'row-card'); d.append(...kids); return d;};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());

async function render(){
  const app=$('app'); const {data:{session}}=await db.auth.getSession();
  app.replaceChildren(); $('auth').hidden=!!session; $('out').hidden=!session;
  if(!session) return;
  const me=await run(db.from('profiles').select('*').eq('id',session.user.id).single());
  if(!me.active){await db.auth.signOut(); return say('This account is closed.',true);}
  const [people,doctors,appts]=await Promise.all([
    run(db.from('profiles').select('*')), run(db.rpc('list_doctors')),
    run(db.from('appointments').select('*').gte('visit_date',today()).order('visit_date').order('token_no'))]);
  const name=id=>(doctors.find(d=>d.id===id)||people.find(p=>p.id===id)||{}).full_name||'Unknown';
  app.append(el('h2',me.full_name+' ('+me.role+')','h5'));

  if(me.role!=='doctor'){
    const doc=select(doctors.map(d=>[d.id,d.full_name]));
    const pat=me.role==='patient'?null:select(people.filter(p=>p.role==='patient'&&p.active).map(p=>[p.id,p.full_name+' '+(p.phone||'')]));
    const day=el('input',null,'form-control w-auto'); day.type='date'; day.min=day.value=today();
    app.append(card(...[pat,doc,day,button('Book token',async()=>{const n=await run(db.rpc('book',{doc:doc.value,day:day.value,patient:pat?pat.value:null})); await render(); say('Booked. Your token is '+n+'.');})].filter(Boolean)));
  }
  app.append(el('h3','Queue','h5 mt-3')); if(!appts.length)app.append(el('p','No appointments yet.'));
  for(const a of appts){
    const c=card(el('span',a.token_no,'token'),el('span',[a.visit_date,name(a.patient_id),'Dr: '+name(a.doctor_id),a.status.replace('_',' ')].join(' | ')));
    const move=(label,s)=>c.append(button(label,async()=>{await run(db.rpc('set_status',{appt:a.id,new_status:s})); await render();}));
    if(['booked','in_progress'].includes(a.status)){
      if(me.role!=='patient'){ if(a.status==='booked')move('Call in','in_progress'); move('Done','done'); }
      if(a.status==='booked')move('Cancel','cancelled');
    }
    if(me.role==='doctor'&&a.status!=='cancelled')c.append(button('History',()=>history(a.patient_id,name(a.patient_id),true)));
    app.append(c);
  }
  if(me.role==='patient'){
    app.append(button('My medical history',()=>history(me.id,me.full_name,false)),' ',
      button('Request account deletion',async()=>{await run(db.rpc('request_deletion')); say('Request sent to the administrator.');}));
  }
  if(me.role==='admin'){
    app.append(el('h3','Users','h5 mt-3'));
    for(const p of people.filter(p=>p.id!==me.id&&p.active)){
      const role=select(['patient','doctor','receptionist','admin'].map(r=>[r,r])); role.value=p.role;
      const c=card(el('span',p.full_name),role,button('Save role',async()=>{await run(db.rpc('admin_update',{target:p.id,new_role:role.value})); await render();}));
      if(p.deletion_requested_at)c.append(button('Anonymise account',async()=>{await run(db.rpc('admin_update',{target:p.id,erase:true})); await render();}));
      app.append(c);
    }
  }
}
async function history(id,who,canWrite){
  const rows=await run(db.from('records').select('*').eq('patient_id',id).order('created_at',{ascending:false}));
  $('history')?.remove(); const box=el('section',null,'mt-3'); box.id='history'; box.append(el('h3','History: '+who,'h5'));
  if(!rows.length)box.append(el('p','No records yet.'));
  const area=(label,v='')=>{const t=el('textarea',null,'form-control'); t.placeholder=label; t.maxLength=2000; t.value=v; return t;};
  const {data:{session}}=await db.auth.getSession();
  for(const r of rows){
    const c=card(el('strong',r.created_at.slice(0,10)));
    if(canWrite&&r.doctor_id===session.user.id){
      const d=area('Diagnosis',r.diagnosis),p=area('Prescription',r.prescription);
      c.append(d,p,button('Update record',async()=>{await run(db.from('records').update({diagnosis:d.value.trim(),prescription:p.value.trim()}).eq('id',r.id)); say('Record updated.');}));
    } else c.append(el('span','Diagnosis: '+r.diagnosis),el('span','Prescription: '+r.prescription));
    box.append(c);
  }
  if(canWrite){const d=area('Diagnosis'),p=area('Prescription');
    box.append(d,p,button('Save record',async()=>{await run(db.from('records').insert({patient_id:id,diagnosis:d.value.trim(),prescription:p.value.trim()})); await history(id,who,true); say('Record saved.');}));}
  $('app').append(box);
}
$('auth').onsubmit=async e=>{
  e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const up=e.submitter?.value==='up';
  if(up&&(!f.full_name.trim()||!f.phone))return say('Enter your name and phone to register.',true);
  const {error}=up?await db.auth.signUp({email:f.email,password:f.password,options:{data:{full_name:f.full_name.trim(),phone:f.phone}}})
                  :await db.auth.signInWithPassword({email:f.email,password:f.password});
  if(error)return say(up?'Registration failed.':'Email or password is incorrect.',true);
  e.target.reset(); say(up?'Check your email to confirm, then sign in.':''); render().catch(()=>{});
};
const logout=async()=>{await db.auth.signOut(); location.reload();};
$('out').onclick=logout;
let idle; const poke=()=>{clearTimeout(idle); idle=setTimeout(()=>{if(!$('out').hidden)logout();},15*60*1000);};
['click','keydown','touchstart'].forEach(t=>addEventListener(t,poke)); poke();
render().catch(()=>{});
