'use strict';
// BEGIN LEDGER 3.5
const profiles_=['nurul','istri'];
function month_(){return stamp_().slice(0,7)}
const W=['Tunai Pribadi','Tunai Driver','Mandiri','Bank Jateng','ShopeePay','SeaBank'];
function ok_(test,msg){if(!test)throw Error(msg)}
function num_(n,min=0,max=99999999999999){
  ok_(Number.isSafeInteger(n)&&n>=min&&n<=max,'Angka harus bulat dalam batas yang diizinkan (minimal '+min+').');return n
}
function wallet_(i){return num_(i,0,5)}
function stamp_(){return new Date(Date.now()+25200000).toISOString().slice(0,16)}
function date_(d){
  ok_(typeof d==='string'&&/^[12]\d{3}-\d\d-\d\d$/.test(d)&&isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d,'Tanggal tidak sah.');return d
}
function time_(s){
  ok_(typeof s==='string'&&s.length===16&&/T([01]\d|2[0-3]):[0-5]\d$/.test(s),'Jam tidak sah.');date_(s.slice(0,10));return s
}
function sum_(a){return a.reduce((s,n)=>num_(s+n,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER),0)}
function key_(s){return s.trim().toLowerCase().replace(/\s+/g,' ')}
function str_(s,max=64,required=true){
  ok_(typeof s==='string'&&s.length<=max&&(!required||s.trim()),'Teks kosong atau terlalu panjang (maksimal '+max+').');return s.trim()
}
function id_(s){ok_(typeof s==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(s),'Identitas tidak sah.');return s}
function effect_(t){
  time_(t.at);str_(t.note,500,false);str_(t.cat,100);
  let delta=W.map(()=>0),inc=0,out=0,net=0;
  const a=t.amount;
  switch(t.type){
    case 'Masuk': delta[wallet_(t.w)]=inc=num_(a,1);break;
    case 'Keluar':
      out=num_(a,1)+num_(t.admin||0);delta[wallet_(t.w)]=-out;
      if(t.driver)net=-out;break;
    case 'Koreksi':
      str_(t.note,500);ok_(a!==0,'Koreksi nol tidak diperlukan.');
      delta[wallet_(t.w)]=num_(a,-99999999999999);break;
    case 'Transfer':
      ok_(t.w!==t.to,'Pilih dompet berbeda.');out=num_(t.admin);
      delta[wallet_(t.w)]=-num_(a,1)-out;delta[wallet_(t.to)]=a;
      if(t.w===1||t.w===4||t.to===1||t.to===4)net=-out;break;
    case 'Order':{
      ok_(['COD','Non-COD'].includes(t.mode),'Jenis order tidak sah.');
      if(t.mode==='COD')num_(a,1);num_(t.count,1,9999);
      const cash=t.mode==='COD'?a:0;
      inc=net=num_(t.fee)+num_(t.cash)+num_(t.online);
      delta[1]=cash+t.cash;delta[4]=t.fee+t.online-cash;break
    }
    case 'Mulai':case 'Selesai':
      if(t.km!=null)num_(t.km);
      if(t.physical!=null)num_(t.physical);break;
    default:throw Error('Jenis catatan tidak dikenal.')
  }
  return {delta,inc,out,net}
}
function ledger_(open,rows){
  ok_(Array.isArray(open)&&open.length===6,'Saldo awal tidak lengkap.');
  const bal=open.map((x,i)=>num_(x,i===4?-99999999999999:0)),seen=new Set(),lines=[],sessions=[];
  let active=null,km=null;
  const list=[];
  rows.forEach((t,i)=>{
    try{
      id_(t.id);id_(t.req);num_(t.v,1);ok_(!seen.has(t.id),'ID ganda.');seen.add(t.id);
      if(!t.deleted)list.push({t,i,...effect_(t)})
    }catch(e){throw Error('Jurnal baris '+(i+2)+' — '+e.message)}
  });
  list.sort((a,b)=>a.t.at.localeCompare(b.t.at)||a.i-b.i);
  for(const r of list){
    const t=r.t,p='Jurnal baris '+(r.i+2)+' — ';
    r.delta.forEach((v,i)=>{
      bal[i]+=v;ok_(Number.isSafeInteger(bal[i]),p+'Saldo di luar batas.');
      ok_(i===4||bal[i]>=0,p+W[i]+' akan minus pada '+t.at.replace('T',' ')+'.')
    });
    if(t.type==='Mulai'){
      ok_(!active,p+'Sesi sebelumnya masih aktif.');active={start:t,net:0};sessions.push(active)
    }
    if(active)active.net+=r.net;
    if(t.type==='Selesai'){
      ok_(active&&active.start.id===t.start,p+'Penutup memerlukan sesi Mulai yang sesuai.');
      active.end=t;active.diff=t.physical==null?null:t.physical-bal[1];active=null
    }
    if(t.km!=null){
      ok_(km==null||t.km>=km,p+'Odometer tidak boleh mundur.');km=t.km
    }
    r.after=bal.slice();lines.push(r)
  }
  return {bal,lines,km,sessions,active,total:sum_(bal),net:sum_(lines.map(x=>x.net))}
}
// END LEDGER 3.5
const DEMO=false;
async function rpc(method,...args){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
    if(method==='login'&&args[1]==='create')args.push(activation);
    const response=await fetch('/api/dompet',{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,args}),signal:controller.signal});
    const envelope=await response.json();
    if(!response.ok||envelope.ok!==true)throw Error(envelope.error||'Permintaan gagal.');
    return envelope.result
  }catch(e){
    if(e.name==='AbortError'||e instanceof TypeError||e instanceof SyntaxError)throw Error('Jawaban belum diterima. Ulangi Simpan di formulir yang sama agar transaksi tidak dobel. Periksa Riwayat sebelum membuat catatan baru.');
    throw e
  }finally{clearTimeout(timer)}
}
let activation='';

// Antarmuka
const $=id=>document.getElementById(id),modal=$('modal'),shell=$('shell');
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 Dompet:'M20 8H5a2 2 0 010-4h13v4M3 6v12a2 2 0 002 2h15V8m0 4h-5v4h5',
 Beranda:'M3 10l9-7 9 7v10h-6v-6H9v6H3Z',
 Driver:'M5 18a3 3 0 110-6 3 3 0 010 6m14 0a3 3 0 110-6 3 3 0 010 6M5 15l5-7 4 7H5m14 0L14 5h-3M6 8h4',
 Rencana:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 Riwayat:'M3 11a9 9 0 119 10 9 9 0 01-8-5M3 5v6h6m3-4v5l3 2',
 Laporan:'M4 3v17h17M8 15l4-5 3 2 6-8',
 Anggaran:'M10 3a9 9 0 1011 11H10zM14 2v8h8a9 9 0 00-8-8',
 Kendaraan:'M4 10l2-6h12l2 6M3 10h18v8H3zM5 18v2m14-2v2M6 14h2m8 0h2',
 Tabungan:'M6 8q4-5 10-2l4-2-1 5 3 2v5l-4 1-1 4h-3l-1-2H9l-1 2H5v-4q-5-4 1-9M3 11l-2-2m14 2h1M9 8h3',
 Tagihan:'M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6m-6 5h4',
 Pengaturan:'M3 6h6m4 0h8M3 12h12m4 0h2M3 18h3m4 0h11M9 4h4v4H9zM15 10h4v4h-4zM6 16h4v4H6z',
 Masuk:'M19 5L5 19M5 8v11h11',Keluar:'M5 19L19 5M8 5h11v11',Transfer:'M3 7h17l-4-4m5 14H4l4 4',
 Order:'M3 8h18l-2 13H5zM8 9V6a4 4 0 018 0v3',
 Rekonsiliasi:'M3 12l6 6L21 5',Backup:'M5 17a5 5 0 01-1-9 8 8 0 0115 0 5 5 0 010 9M12 21V10l-4 4m4-4 4 4',
 plus:'M12 5v14M5 12h14',menu:'M3 6h18M3 12h18M3 18h12',close:'M5 5l14 14M5 19L19 5',
 eye:'M2 12q10-15 20 0-10 15-20 0M9 12a3 3 0 106 0 3 3 0 10-6 0',
 hide:'M3 3l18 18M2 12q4-6 7-6m5 0q4 0 8 6l-3 4M4 14q6 6 12 4',
 moon:'M20 15A9 9 0 019 3a9 9 0 1011 12',sun:'M7 12a5 5 0 1010 0 5 5 0 10-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 next:'M9 5l7 7-7 7',out:'M10 4H4v16h6m-1-8h12l-5-5m5 5-5 5',back:'M21 5H9l-7 7 7 7h12zM12 9l6 6m0-6-6 6'
};
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[k]||paths.Dompet)+'"/></svg>';
const palette=['#196ee2','#ed8053','#16a487','#9661d3','#ca4e86','#47889d'];
const badge=(k,i=0)=>'<span class="badge" style="background:'+palette[i]+'19;color:'+palette[i]+'">'+icon(k)+'</span>';
const btn=(a,t,c='',label='')=>'<button type="button" data-a="'+E(a)+'" class="'+c+'" '+(label?'aria-label="'+E(label)+'" title="'+E(label)+'"':'')+'>'+t+'</button>';
const section=(t,a='',b='Lihat semua')=>'<div class="between section"><h2>'+E(t)+'</h2>'+(a?btn(a,b,'link'):'')+'</div>';
const blank=t=>'<div class="blank">'+E(t)+'</div>';
const card=t=>'<div class="card">'+t+'</div>';
const muted=t=>'<small>'+E(t)+'</small>';
const money=n=>(n<0?'−':'')+'Rp'+Math.abs(n).toLocaleString('id-ID');
const rp=n=>mask?'••••••':money(n);
const dateText=(s,long=false)=>new Date(s+'T00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',day:'numeric',month:long?'long':'short',year:'numeric'});
const today=()=>stamp_().slice(0,10),ago=n=>new Date(Date.parse(today())-n*86400000).toISOString().slice(0,10);
const days=s=>Math.round((Date.parse(s)-Date.parse(today()))/86400000);
const due=n=>n<0?'Lewat '+(-n)+' hari':n===0?'Jatuh tempo hari ini':n+' hari lagi';
const rand=()=>crypto.randomUUID();
function pref(k,v){try{if(v===undefined)return localStorage.getItem('dk35.'+k);if(v)localStorage.setItem('dk35.'+k,v);else localStorage.removeItem('dk35.'+k)}catch(e){return null}}
let data,L,N,token=DEMO?'':pref('session'),page='Beranda',busy=false,mask=false,dark=false;
let digits='',confirmPin='',mode='',chosen='',submitTask=null,timer,chip='Semua',search='',period='Bulanan',flow='Keluar',billing='',epoch=0;
const features=['Anggaran','Kendaraan','Tabungan','Tagihan'],labels={Kendaraan:'Kendaraan & Perawatan',Tagihan:'Pembayaran',Backup:'Backup otomatis'};
const actions=()=>N?['Masuk','Keluar','Transfer','Order','Koreksi','Kirim']:['Masuk','Keluar'];
const tabs=()=>N?['Beranda','Driver','Rencana','Riwayat','Laporan']:['Beranda','Riwayat','Laporan'];
function notify(t){clearTimeout(timer);$('toast').textContent=t;timer=setTimeout(()=>$('toast').textContent='',6500)}
function closeModal(){modal.close();modal.innerHTML='';submitTask=null}
function fail(e){
  const msg=e.message.replace(/^.*?Error: /,'');
  if(msg.includes('Sesi berakhir'))signOut();
  if(modal.open&&$('error')){$('error').textContent=msg;$('error').scrollIntoView({block:'nearest'})}
  else notify(msg)
}
async function perform(fn){
  if(busy)return;busy=true;document.body.classList.add('busy');
  try{await fn()}catch(e){fail(e)}finally{busy=false;document.body.classList.remove('busy')}
}
function auth(p=''){
  closeModal();chosen=p;digits='';document.body.className='';
  const title=!p?'DompetKu 4.0':mode==='create'?(confirmPin?'Ulangi PIN':'Buat PIN pertama'):'Masukkan PIN';
  const demo=DEMO?'<div class="alert">Demo lokal · PIN awal Nurul 1234 dan Istri 5678.<br>Data contoh kembali semula saat halaman dimuat ulang.</div>':'';
  shell.innerHTML='<main class="auth"><div class="logo">'+icon('Dompet')+'</div><h1>'+title+'</h1><p>'+(!p?'Pilih nama untuk membuka buku Anda':p==='nurul'?'Hanif':'Dinda')+'</p>'+
    (!p?'<div class="two">'+['Hanif','Dinda'].map((name,i)=>btn('choose:'+profiles_[i],'<span class="avatar '+(i?'rose':'')+'">'+name[0]+'</span>'+name,'person')).join('')+'</div>':
    '<div class="dots" id="dots">○○○○</div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'x',0,'b'].map(k=>btn('digit:'+k,k==='x'?icon('close'):k==='b'?icon('back'):k,'',k==='x'?'Kembali':k==='b'?'Hapus digit':'')).join('')+'</div>')+demo+'</main>'
}
async function digit(k){
  if(k==='x'){activation=confirmPin='';return auth()}
  digits=k==='b'?digits.slice(0,-1):digits+k;
  $('dots').textContent='●'.repeat(digits.length)+'○'.repeat(4-digits.length);
  if(digits.length===4){
    if(mode==='create'&&!confirmPin){confirmPin=digits;return auth(chosen)}
    if(mode==='create'&&digits!==confirmPin){confirmPin='';auth(chosen);throw Error('PIN berbeda. Ulangi dari awal.')}
    try{
      const r=await rpc('login',chosen,mode,digits);token=r.token;if(!DEMO){pref('session',token);if(pref('session')!==token)notify('Penyimpanan peramban diblokir. Sesi hanya aktif di halaman ini.')}
      activation=confirmPin=digits=chosen='';await refresh()
    }catch(e){
      confirmPin='';
      if(mode==='create'&&/aktivasi|sudah dibuat/i.test(e.message)){activation='';auth()}
      else auth(chosen);
      throw e
    }
  }
}
function signOut(){
  epoch++;token='';pref('session','');data=L=null;page='Beranda';search=billing=confirmPin='';chip='Semua';auth()
}
function accept(r){
  data=r.data;N=data.p==='nurul';L=ledger_(data.open,data.rows);
  mask=!!pref(data.p+'mask');dark=!!pref(data.p+'theme');
  render();if(r.message)notify(r.message)
}
async function refresh(){const seq=++epoch;const r=await rpc('api',token,{action:'read'});if(seq===epoch)accept(r)}
async function save(q){
  epoch++;const r=await rpc('api',token,q);
  closeModal();accept(r);
  if(N&&q.type==='Selesai'&&!q.id&&q.action==='save'){
    const session=L.sessions.find(s=>s.start.id===q.start);
    if(session?.end){openForm('Ringkasan sesi',shiftSummary(session));return}
  }
  if(!r.message)notify('Perubahan tersimpan.')
}
function nav(a,side=false){
  const label=a==='Kirim'?'Transfer ke Istri':a;
  return btn((actions().includes(a)?'new:':'page:')+a,icon(a==='Kirim'?'Transfer':a)+E(label),page===a?(side?'soft':'sel'):'')
}
function render(){
  if(![...tabs(),...features,'Pengaturan',...(N?['Backup','Rekonsiliasi']:[])].includes(page))page='Beranda';
  document.body.className='inside'+(dark?' dark':'');
  const groups=[['Utama',tabs()],['Catatan',actions()],['Fitur utama',features],['Kelola',N?['Rekonsiliasi','Backup','Pengaturan']:['Pengaturan']]];
  const side='<aside><div class="row"><span class="logo">'+icon('Dompet')+'</span><strong>DompetKu 4.0</strong></div>'+
    groups.map(([h,g])=>'<h3>'+h+'</h3>'+g.map(a=>nav(a,true)).join('')).join('')+btn('reload',icon('Riwayat')+'Muat ulang')+btn('logout',icon('out')+'Ganti nama / keluar','danger')+'</aside>';
  shell.innerHTML='<div id="shade" data-a="drawer"></div>'+side+'<div id="app"><header><div id="menu">'+btn('drawer',icon('menu'),'round','Menu')+'</div><div class="fill"><h1>'+(labels[page]||page)+'</h1>'+muted(dateText(today())+' · WIB'+(DEMO?' · Demo':''))+'</div>'+
    btn('mask',icon(mask?'hide':'eye'),'round','Samarkan saldo')+btn('theme',icon(dark?'sun':'moon'),'round','Ganti tema')+'</header><main id="content"></main></div>'+
    '<nav>'+tabs().map(x=>nav(x)).join('')+'</nav>'+btn('add',icon('plus'),'fab','Catat transaksi');
  const pages={Beranda:home,Driver:driver,Rencana:()=>featureCards()+alerts(),Riwayat:historyPage,Laporan:report,Anggaran:budget,Tabungan:savings,Kendaraan:vehicle,Tagihan:bills,Backup:backup,Rekonsiliasi:reconcile,Pengaturan:settings};
  $('content').innerHTML=pages[page]()
}
function byDay(){return L.lines.filter(x=>x.t.at.startsWith(today()))}
function stats(lines){
  const get=k=>sum_(lines.map(r=>r[k]));return {inc:get('inc'),out:get('out'),net:get('net'),count:sum_(lines.map(r=>r.t.count||0))}
}
function row(t){
  const e=effect_(t),k=t.type,amt=e.inc||e.out&&k!=='Transfer'&&-e.out||(t.mode==='Non-COD'?0:t.amount)||0;
  const title=k==='Transfer'?W[t.w]+' → '+W[t.to]:t.cat;
  return btn('detail:'+t.id,badge(k,k==='Masuk'?2:k==='Keluar'?1:0)+'<span class="fill"><b>'+E(title)+'</b>'+muted((W[t.w]||k)+' · '+t.at.slice(11))+'</span><b class="'+(e.inc?'pos':k==='Keluar'?'neg':'')+'">'+(amt?rp(amt):icon('next'))+'</b>','line')
}
function salamWib(){
  const h=Number(stamp_().slice(11,13));
  return 'Selamat '+(h<11?'pagi':h<15?'siang':h<19?'sore':'malam')
}
function nominalCepat(type){
  const counts=new Map();
  for(const {t} of L.lines)if(t.type===type&&t.mode!=='Non-COD'&&t.amount>0)counts.set(t.amount,1+(counts.get(t.amount)||0));
  const biasa=[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)||b-a).slice(0,4);
  return [...new Set([...biasa,5000,10000,20000,35000,50000,100000])].slice(0,6)
}
function home(){
  const d=stats(byDay());
  const hero='<div class="hero"><div class="between"><div><b>' +salamWib()+', '+E(data.name)+'</b><small>Total saldo · 6 dompet</small></div>'+btn('reload',icon('Riwayat'),'round','Muat ulang')+'</div><h1>'+rp(L.total)+'</h1><div class="two"><div><small>↙ Masuk hari ini</small><b>'+rp(d.inc)+'</b></div><div><small>↗ Keluar hari ini</small><b>'+rp(d.out)+'</b></div></div></div>';
  const quick='<div class="'+(N?'quick':'two section')+'">'+actions().slice(0,4).map((k,i)=>btn('new:'+k,badge(k,[2,1,0,3][i])+(N?k:i?'Catat Pengeluaran':'Catat Pemasukan'))).join('')+'</div>';
  const extra=N?'<div class="two section">'+btn('page:Laporan',muted('Insight · arus hari ini')+'<strong>'+rp(d.inc-d.out)+'</strong>'+muted(d.inc>=d.out?'Pemasukan menutup pengeluaran':'Pengeluaran lebih tinggi'),'tile')+btn('page:Driver',muted('Driver hari ini')+'<strong>'+rp(d.net)+'</strong>'+muted(d.count+' order · bersih'),'tile')+'</div>'+btn('new:Kirim',icon('Transfer')+'Transfer ke Istri','wide soft'):'';
  return hero+quick+section('Fitur utama')+featureCards()+alerts()+extra+section('Dompet saya','page:Pengaturan','Atur')+
    '<div class="wallets">'+W.map((w,i)=>'<div class="tile"><div class="row">'+badge('Dompet',i)+'<b>'+w+'</b></div><strong>'+rp(L.bal[i])+'</strong></div>').join('')+'</div>'+
    section('Transaksi terbaru','page:Riwayat')+'<div class="stack">'+(L.lines.slice(-5).reverse().map(x=>row(x.t)).join('')||blank('Belum ada transaksi. Tekan + untuk mencatat.'))+'</div>'
}


const percent=(n,d)=>d?Math.round(n/d*100):0;
function bar(n,d,i=0){return '<div class="bar"><i style="background:'+palette[i]+';width:'+Math.min(100,percent(n,d))+'%"></i></div>'}
function billList(){
  const m=month_(),last=new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate();
  return data.s.bill.map(x=>({...x,left:Math.min(last,x.day)-Number(today().slice(-2))})).sort((a,b)=>a.left-b.left)
}
const parts={oil:'Ganti oli',service:'Servis',tax:'Pajak',stnk:'STNK'};
function reminders(){
  const v=data.s.vehicle,r=[];
  for(const k of Object.keys(parts)){
    const dist=k==='oil'||k==='service';
    if(dist?(!v.ready||v.km==null):!v[k])continue;
    const n=dist?v[k]+v[k+'Int']-v.km:days(v[k]);
    r.push({text:parts[k]+' · '+(dist?(n<0?'lewat ':'sisa ')+Math.abs(n).toLocaleString('id-ID')+' km':due(n)),score:n/(dist?200:30)})
  }
  return r.sort((a,b)=>a.score-b.score)
}
function featureCards(){
  const s=data.s,v=s.vehicle,next=billList().find(x=>!x.paid),r=reminders();
  function summary(list,k){
    const t=sum_(list.map(x=>x.amount)),u=sum_(list.map(x=>sum_(x[k]))),b=k==='used',over=b&&list.some(x=>sum_(x.used)>x.amount);
    return '<strong>'+rp(u)+'</strong>'+muted('dari '+rp(t)+' · '+percent(u,t)+'%')+bar(u,t,over?1:b?0:2)+(b?muted('Sisa '+rp(t-u)):'')+(over?'<span class="tag warn">Lewat batas</span>':'')
  }
  const items=[s.budget.length?summary(s.budget,'used'):muted('Atur anggaran'),
    (v.ready?'<b>'+E(r[0]?.text||'Menunggu odometer')+'</b>':muted('Atur data kendaraan'))+muted('Odometer · '+(v.km??'—')+' km'),
    s.saving.length?summary(s.saving,'parts'):muted('Buat target tabungan'),
    next?'<b>'+E(next.name)+'</b><strong>'+rp(next.amount)+'</strong>'+muted(due(next.left)):muted(s.bill.length?'Semua lunas bulan ini':'Tambah tagihan')];
  return '<div class="four">'+features.map((k,i)=>btn('page:'+k,'<span class="between">'+badge(k,i)+icon('next')+'</span><b>'+k+'</b>'+items[i],'feature')).join('')+'</div>'
}
function alerts(){
  let a='';
  const warn=(t,action,label)=>a+='<div class="alert between"><span>'+E(t)+'</span>'+btn(action,label,'link')+'</div>';
  if(N&&L.bal[4]<data.target)warn('ShopeePay '+rp(L.bal[4])+' · saran isi '+rp(topAmount()),'top','Top up');
  for(const x of data.s.budget){
    const n=sum_(x.used);if(n>=.8*x.amount)warn(x.name+' · '+(n>x.amount?'lewat batas, ':'')+percent(n,x.amount)+'% terpakai','page:Anggaran','Lihat')
  }
  billList().filter(x=>!x.paid&&x.left<=7).forEach(x=>warn(x.name+' · '+due(x.left),'pay:'+x.id,'Bayar'));
  reminders().filter(x=>x.score<=1).forEach(x=>warn(x.text,'page:Kendaraan','Lihat'));
  data.allocated.forEach((n,i)=>{if(n>0&&n>L.bal[i])warn('Alokasi '+W[i]+' melebihi saldo.','page:Tabungan','Atur')});return a
}
function topAmount(){return Math.ceil((data.target-L.bal[4])/5000)*5000}
function sharedList(k){
  const b=k==='budget',list=data.s[k],title=b?'Anggaran bulan ini':'Target tabungan';
  return section(title,'manage:'+k,b?'Tambah anggaran':'Buat target')+'<div class="stack">'+
    (list.map(x=>{
      const vals=b?x.used:x.parts,u=sum_(vals);
      return card('<div class="between"><h2>'+E(x.name)+'</h2>'+btn('manage:'+k+':'+x.id,'Edit','link')+'</div><strong>'+rp(u)+' / '+rp(x.amount)+'</strong>'+bar(u,x.amount,u>x.amount?1:2)+muted(percent(u,x.amount)+'% · '+(b?'Sisa ':'Kurang ')+rp(x.amount-u))+
        '<div class="two section">'+vals.map((n,i)=>'<div>'+muted(data.names[i])+'<b>'+rp(n)+'</b></div>').join('')+'</div>'+
        (b?'':muted(W.map((w,i)=>x.mine[i]?w+' '+rp(x.mine[i]):'').filter(Boolean).join(' · '))+btn('allocate:'+x.id,'Atur alokasi saya','wide soft')))
    }).join('')||blank(b?'Atur batas per kategori pengeluaran.':'Buat target tabungan pertama.'))+'</div>'
}
function budget(){return muted('Gabungan pengeluaran dua buku sesuai nama kategori.')+sharedList('budget')+alerts()}
function savings(){return muted('Alokasi menandai bagian saldo yang disisihkan. Saldo dompet tetap.')+sharedList('saving')+alerts()}
function vehicle(){
  const v=data.s.vehicle;
  return card('<div class="between"><div>'+muted('Odometer terakhir Nurul')+'<strong>'+(v.km??'—')+' km</strong></div>'+btn('manage:vehicle','Atur kendaraan','soft')+'</div>'+reminders().map(x=>'<div class="info">'+E(x.text)+'</div>').join(''))+
    section('Catat perawatan')+'<div class="stack">'+Object.keys(parts).map(k=>'<div class="line"><div><b>'+parts[k]+'</b>'+muted(v[k+'Int']?'Terakhir '+v[k]+' km · tiap '+v[k+'Int']+' km':v[k]?dateText(v[k]):'Belum diatur')+'</div>'+btn('care:'+k,'Catat biaya','soft')+'</div>').join('')+'</div>'
}
function bills(){
  return '<input type="search" class="search" id="billSearch" placeholder="Cari tagihan" value="'+E(billing)+'">'+section('Aksi cepat')+'<div class="two">'+btn('manage:bill',icon('plus')+'Tambah tagihan')+btn('new:Keluar',icon('Keluar')+'Catat biaya')+'</div><div id="billRows">'+billRows()+'</div>'
}
function billRows(){
  const list=billList().filter(x=>key_(x.name).includes(key_(billing)));
  return [false,true].map(paid=>section(paid?'Sudah dibayar':'Tagihan mendatang')+'<div class="stack">'+(list.filter(x=>!!x.paid===paid).map(x=>card('<div class="row">'+badge('Tagihan',paid?2:0)+'<div class="fill"><b>'+E(x.name)+'</b>'+muted(paid?'Dibayar '+x.paid:due(x.left))+'</div><b>'+rp(x.amount)+'</b></div><div class="between">'+muted('Setiap tanggal '+x.day)+'<div class="group">'+btn('manage:bill:'+x.id,'Edit','link')+(paid?'':btn('pay:'+x.id,'Bayar','soft chip'))+'</div></div>')).join('')||blank('Tidak ada tagihan.'))+'</div>').join('')
}
function metrics(list){return '<div class="two">'+list.map(([k,v])=>card(muted(k)+'<strong>'+E(v)+'</strong>')).join('')+'</div>'}
document.title='DompetKu 4.0';
const driverKey='nurul.driver.v4';
function driverConfig(){
  let q={};try{q=JSON.parse(pref(driverKey))||{}}catch{}
  const valid=(x,n)=>Number.isSafeInteger(x)&&x>0&&x<=n;
  return {goal:valid(q.goal,1e12)?q.goal:150000,rate:valid(q.rate,1000)?q.rate:45,price:valid(q.price,1e7)?q.price:0}
}
function driverSettings(){
  const v=driverConfig();
  openForm('Target dan BBM',number('goal','Target bersih harian (Rp)',v.goal,1)+number('rate','Jarak per liter (km)',v.rate,1)+number('price','Harga BBM per liter (Rp)',v.price||'',1,true)+muted('Tersimpan di perangkat ini. Kosongkan harga untuk memakai biaya tercatat saja. Perubahan menghitung ulang estimasi tanpa mengubah jurnal.'),q=>{
    ok_(q.goal>=1&&q.goal<=1e12&&q.rate>=1&&q.rate<=1000&&(q.price==null||q.price>=1&&q.price<=1e7),'Periksa target, jarak, dan harga per liter.');
    const raw=JSON.stringify(q);pref(driverKey,raw);ok_(pref(driverKey)===raw,'Penyimpanan perangkat tidak tersedia.');
    closeModal();render();notify('Pengaturan driver tersimpan.')
  })
}
function sinceWib(at){return Date.parse(at+':00+07:00')}
function clockText(ms){
  const n=Math.max(0,Math.floor(ms/1000));
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')
}
function tickDriver(){
  if(!data||!N||page!=='Driver')return;
  const timer=$('rideClock');
  if(timer&&L.active)timer.textContent=clockText(Date.now()-sinceWib(L.active.start.at));
  if($('rideDay')&&!modal.open&&($('rideDay').dataset.day!==today()||L.active&&$('rideDay').dataset.minute!==stamp_()))render()
}
setInterval(tickDriver,1000);
function estimateNet(lines,km,cfg){
  let gross=0,fuel=0,other=0,count=0;
  for(const r of lines){
    if(r.t.type==='Order'){gross+=r.inc;count+=r.t.count}
    if(r.net<0){
      if(r.t.type==='Keluar'&&r.t.driver&&/^(bbm|bensin|pertalite|pertamax|bahan bakar)(\s|$)/i.test(r.t.cat.trim()))fuel-=r.net;
      else other-=r.net
    }
  }
  const estimate=km!=null&&cfg.price?Math.round(km*cfg.price/cfg.rate):null;
  const cost=fuel||estimate||0;
  return {gross,count,fuel,other,estimate,cost,net:gross-other-cost,cash:gross-other-fuel,estimated:!fuel&&estimate!=null}
}
function shiftDay(day){
  const start=sinceWib(day+'T00:00'),end=start+86400000;
  let duration=0,km=0,missing=false,complete=0;
  for(const s of L.sessions){
    const a=sinceWib(s.start.at),z=s.end?sinceWib(s.end.at):Date.now();
    if(z<start||a>=end||z===start&&a<start)continue;
    duration+=Math.max(0,Math.min(end,z)-Math.max(start,a));
    const dist=jarakSesi(s);
    if(dist==null||a<start||z>end)missing=true;
    else{km+=dist;complete++}
  }
  return {hours:duration/36e5,km:complete&&!missing?km:null}
}
function costView(v,km,h){
  const unit=(n,d)=>d>0?rp(Math.round(n/d)):'—';
  const fields=[['Pendapatan kotor',rp(v.gross)],['Biaya lain & admin',rp(v.other)],['Jarak',km==null?'—':km+' km'],['Estimasi BBM',km==null?'—':literBBM(km)],['Biaya BBM tercatat',rp(v.fuel)],['Perkiraan biaya BBM',v.estimate==null?'—':rp(v.estimate)],['Bersih per jam',unit(v.net,h)],['Bersih per km',unit(v.net,km)]];
  return metrics(fields)+card('<div class="between">'+muted('Bersih tercatat')+'<b>'+rp(v.cash)+'</b></div>'+muted(v.fuel?'Memakai pembelian BBM operasional. Estimasi tidak dipotong lagi.':v.estimated?'Estimasi BBM hanya mengurangi proyeksi bersih. Saldo tetap.':'Belum ada biaya BBM operasional. Estimasi perlu harga dan odometer lengkap dalam hari yang sama.'))
}
function goalView(v,h,cfg){
  const gap=Math.max(0,cfg.goal-v.net),p=Math.max(0,Math.floor(v.net/cfg.goal*100));
  const forecast=gap&&v.net>0&&v.count?('Perkiraan '+Math.ceil(gap*v.count/v.net)+' order lagi'+(h>0?' · ±'+Math.ceil(gap*h*60/v.net)+' menit':'')+' berdasarkan rata-rata hari ini.'):'';
  return section('Target harian','ridePrefs','Atur')+card('<div class="between"><b>'+rp(cfg.goal)+'</b><strong>'+(gap?p+'%':'Tercapai ✓')+'</strong></div>'+bar(Math.min(100,p),100,2)+muted(gap?'Kurang '+rp(gap):'Target tercapai. Lebih '+rp(-cfg.goal+v.net))+(forecast?muted(forecast):''))
}
function shiftSummary(s){
  const a=L.lines.findIndex(r=>r.t.id===s.start.id),b=L.lines.findIndex(r=>r.t.id===s.end.id);
  const km=jarakSesi(s),h=(sinceWib(s.end.at)-sinceWib(s.start.at))/36e5;
  const v=estimateNet(L.lines.slice(a,b+1),km,driverConfig());
  return card('<h2>'+rp(v.net)+'</h2>'+muted((v.estimated?'Estimasi bersih':'Bersih sesi')+' · '+v.count+' order · '+clockText(h*36e5))+(s.diff!=null?muted('Selisih tunai '+rp(s.diff)):''))+costView(v,km,h)
}
function cockpit(rows){
  const cfg=driverConfig(),{km,hours}=shiftDay(today()),v=estimateNet(rows,km,cfg),s=L.active;
  const title=s?'Sedang narik':'Driver hari ini';
  const elapsed=s?'<b id="rideClock">'+clockText(Date.now()-sinceWib(s.start.at))+'</b>':'<b>'+clockText(hours*36e5)+'</b>';
  const warn=L.bal[4]<Math.max(0,data.target)?'<div class="alert between"><span>ShopeePay menipis · isi '+rp(topAmount())+'</span>'+btn('top','Top up','link')+'</div>':'';
  return '<div class="hero" id="rideDay" data-minute="'+stamp_()+'" data-day="'+today()+'"><div class="between"><b>'+title+'</b>'+elapsed+'</div><h1>'+rp(v.net)+'</h1>'+muted((v.estimated?'Estimasi bersih hari ini':'Bersih hari ini')+' · '+v.count+' order')+'<div class="two section"><div>'+muted('ShopeePay')+'<b>'+rp(L.bal[4])+'</b></div><div>'+muted('Tunai Driver')+'<b>'+rp(L.bal[1])+'</b></div></div></div>'+warn+
    section('Catat cepat')+'<div class="two">'+btn('rideOrder:COD','Order COD','primary')+btn('rideOrder:Non-COD','Order Non-COD','primary')+'</div><div class="group">'+['Bensin','Makan','Parkir'].map(k=>btn('rideCost:'+k,k,'soft chip')).join('')+'</div>'+
    btn('new:'+(s?'Selesai':'Mulai'),s?'Selesai narik':'Mulai narik','wide '+(s?'danger':'soft'))+btn('repeat','Ulangi order terakhir','link wide')+
    goalView(v,hours,cfg)+section('Kinerja hari ini')+muted('Waktu narik hari ini · '+clockText(hours*36e5))+costView(v,km,hours)+(!cfg.price?btn('ridePrefs','Isi harga BBM per liter','soft wide'):'')
}

function jarakSesi(s){
  return s?.end?.km!=null&&s.start.km!=null?s.end.km-s.start.km:null
}
function literBBM(km){
  return (km/driverConfig().rate).toLocaleString('id-ID',{maximumFractionDigits:2})+' liter'
}
function ringkasanBBM(sessions){
  const jarak=sessions.map(jarakSesi).filter(n=>n!=null),total=sum_(jarak);
  return section('Estimasi BBM')+card((jarak.length?'<strong>'+literBBM(total)+'</strong>'+muted(total.toLocaleString('id-ID')+' km · '+jarak.length+' sesi selesai dengan odometer lengkap'):muted('Isi odometer saat mulai dan selesai narik untuk melihat estimasi.'))+muted('Patokan '+driverConfig().rate+' km/liter · Saldo tidak dipotong.'))
}
function driver(){
  const rows=byDay(),d=stats(rows),last=L.sessions.at(-1),hours={},daily={};
  for(const r of L.lines){
    const h=r.t.at.slice(11,13),day=r.t.at.slice(0,10);
    if(r.t.count)hours[h]=(hours[h]||0)+r.t.count;
    if(r.net||r.t.count)daily[day]=(daily[day]||0)+r.net
  }
  let detail='';
  if(last){
    const a=last.start,z=last.end,h=((Date.parse((z?z.at:stamp_())+'Z')-Date.parse(a.at+'Z'))/36e5),km=z&&a.km!=null&&z.km!=null?z.km-a.km:0;
    detail=section(z?'Sesi terakhir':'Sesi aktif')+card(row(a)+(z?row(z):'')+muted('Bersih sesi '+rp(last.net)+' · per jam '+(h>0?rp(Math.round(last.net/h)):'—')+' · per km '+(km>0?rp(Math.round(last.net/km)):'—'))+
      (jarakSesi(last)!=null?muted('Jarak '+km+' km · Estimasi BBM '+literBBM(km)):'')+
      (last.diff!=null?'<b>Selisih tunai '+rp(last.diff)+'</b>':''))
  }
  if(last?.end)detail+=btn('rideSummary','Ringkasan sesi terakhir','soft wide');
  return cockpit(rows)+detail+ringkasanBBM(L.sessions)+section('Jam ramai · semua order')+
    card(Object.entries(hours).sort((a,b)=>b[1]-a[1]).map(([h,n])=>'<div class="between"><b>'+h+'.00 WIB</b>'+n+' order</div>'+bar(n,Math.max(...Object.values(hours)))).join('')||'Belum ada order.')+
    section('Bersih per hari')+card(Object.entries(daily).reverse().map(([day,n])=>'<div class="between">'+dateText(day)+'<b>'+rp(n)+'</b></div>').join('')||'Belum ada pendapatan.')+section('Order hari ini')+'<div class="stack">'+(rows.filter(r=>r.t.count).reverse().map(r=>row(r.t)).join('')||blank('Belum ada order hari ini.'))+'</div>'
}
function historyPage(){
  const d=stats(L.lines.filter(r=>r.t.at.startsWith(month_()))),ratio=percent(d.out,d.inc+d.out);
  const summary=card('<div class="between"><div>'+muted('Pengeluaran bulan ini')+'<h1>'+rp(d.out)+'</h1>'+muted('Pemasukan '+rp(d.inc))+'</div><div class="ring" style="width:70px;background:conic-gradient(#176dd9 '+ratio+'%,var(--pale) 0)"></div></div>');
  return summary+'<input class="search" id="find" type="search" value="'+E(search)+'" placeholder="Cari catatan atau nominal">'+
  '<div class="group">'+['Semua','Masuk','Keluar'].map(x=>btn('chip:'+x,x,'chip '+(chip===x?'active':''))).join('')+'</div><div id="results">'+results()+'</div>'
}
function results(){
  const word=key_(search).replace(/\./g,'');let prev='',out='';
  for(const {t,inc,out:expense} of [...L.lines].reverse()){
    if((chip==='Masuk'&&!inc&&t.type!=='Masuk')||(chip==='Keluar'&&!expense))continue;
    if(!key_([t.type,t.cat,t.note,W[t.w],W[t.to],t.at,t.mode==='Non-COD'?'':t.amount,inc,expense,t.fee,t.admin].join(' ')).replace(/\./g,'').includes(word))continue;
    const d=t.at.slice(0,10);
    if(d!==prev){out+=(prev?'</div>':'')+section(d===today()?'Hari ini':d===ago(1)?'Kemarin':dateText(d,true))+'<div class="stack">';prev=d}
    out+=row(t)
  }
  return out?out+'</div>':blank('Tidak ada catatan yang cocok.')
}
function filtered(){
  const start=period==='Harian'?today():period==='7 hari'?ago(6):period==='Bulanan'?month_()+'-01':'';
  return L.lines.filter(r=>r.t.at>=start&&r.t.at.slice(0,10)<=today())
}
function graph(rows){
  const f=flow==='Masuk'?'inc':'out',daily=new Map();
  for(const r of rows){const k=r.t.at.slice(0,10);daily.set(k,(daily.get(k)||0)+r[f])}
  const n=period==='Harian'?1:period==='7 hari'?7:period==='Bulanan'?+today().slice(-2):Math.max(1,1-days(rows[0]?.t.at.slice(0,10)||today()));
  const points=[],scale=Math.max(1,...daily.values());
  function point(i,d){return (10+480*i/Math.max(n-1,1)).toFixed(1)+','+(143-128*(daily.get(d)||0)/scale).toFixed(1)}
  if(n>5000){
    const set=new Set([0,n-1]);for(const k of daily.keys()){const i=n-1+days(k);for(const j of [i-1,i,i+1])if(j>=0&&j<n)set.add(j)}
    for(const i of [...set].sort((a,b)=>a-b))points.push(point(i,ago(n-1-i)))
  }else for(let i=0;i<n;i++)points.push(point(i,ago(n-1-i)));
  if(n===1)points.push('490,'+points[0].split(',')[1]);
  return card('<div class="between"><b>'+flow+' per hari</b>'+muted('Puncak '+rp(Math.max(0,...daily.values())))+'</div><svg class="chart" viewBox="0 0 500 150" preserveAspectRatio="none"><defs><linearGradient id="blue" x2="0" y2="1"><stop stop-color="#2084ed" stop-opacity=".42"/><stop offset="1" stop-color="#2084ed" stop-opacity=".02"/></linearGradient></defs><polygon fill="url(#blue)" points="10,145 '+points.join(' ')+' 490,145"/><polyline fill="none" stroke="#227ee3" stroke-width="3" points="'+points.join(' ')+'"/></svg><div class="between">'+muted(dateText(ago(n-1)))+muted(dateText(today()))+'</div>')
}
function report(){
  const rows=filtered(),d=stats(rows),cats=new Map();
  rows.forEach(r=>{if(r.out){const k=r.t.type==='Transfer'?'Biaya admin':r.t.cat;cats.set(k,(cats.get(k)||0)+r.out)}});
  const list=[...cats].sort((a,b)=>b[1]-a[1]);let at=0;
  const colors=list.map(([,v],i)=>{let a=at;at+=v/d.out*100;return palette[i%6]+' '+a+'% '+at+'%'}).join(',');
  const chips=(a,vs,val)=>'<div class="group">'+vs.map(k=>btn(a+':'+k,k,'chip '+(val===k?'active':''))).join('')+'</div>';
  return chips('period',['Harian','7 hari','Bulanan','Semua'],period)+section(period+' · '+data.name)+metrics([['Masuk',rp(d.inc)],['Keluar',rp(d.out)],['Surplus',rp(d.inc-d.out)],['Kategori terbesar',list[0]?.[0]||'—']])+
    (N?'<div class="section">'+chips('flow',['Masuk','Keluar'],flow)+'</div>'+graph(rows):'')+
    section('Pengeluaran per kategori')+card('<div class="row">'+(N?'<div class="ring" style="background:conic-gradient('+(colors||'#ddd 0% 100%')+')"></div>':'')+'<div class="fill">'+(list.map(([k,v],i)=>'<div class="between"><span><b style="color:'+palette[i%6]+'">●</b> '+E(k)+'</span><b>'+rp(v)+'</b></div>').join('')||'Belum ada pengeluaran.')+'</div></div>')+
    '<div class="two section">'+btn('csv','Ekspor CSV','primary')+btn('print','Cetak / PDF')+'</div>'
}
function csvCell(v){
  let s=String(v??'');if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"'
}
function csv(){
  const rows=[['Tanggal WIB','Jenis','Kategori','Dompet','Tujuan','Nominal','Admin','Fee','Tips tunai','Tips online','Jumlah order','Masuk','Keluar','Catatan'],
    ...filtered().map(({t,inc,out})=>[t.at,t.type,t.cat,W[t.w],W[t.to],t.mode==='Non-COD'?'':t.amount,t.admin,t.fee,t.cash,t.online,t.count,inc,out,t.note])];
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='DompetKu-'+data.p+'-'+today()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}


function field(k,title,v='',type='text',attrs='required'){
  return '<label>'+E(title)+'<input name="'+k+'" type="'+type+'" value="'+E(v)+'" '+attrs+'></label>'
}
const number=(k,t,v='',min=0,optional=false)=>field(k,t,v,'number','step="1" '+(min===null?'':'min="'+min+'" inputmode="numeric" ')+(optional?'':'required'));
function select(k,title,list,v,idx=false){
  return '<label>'+E(title)+'<select name="'+k+'" '+(idx?'data-num="1"':'')+'>'+list.map((s,i)=>'<option value="'+E(idx?i:s)+'" '+((idx?i:s)===v?'selected':'')+'>'+E(s)+'</option>').join('')+'</select></label>'
}
const wallet=(k,title,v=0,show=true)=>select(k,title,W.map((w,i)=>w+(show?' · '+rp(L.bal[i]):'')),v,true);
function openForm(title,html,fn,submit='Simpan'){
  if(modal.open)closeModal();
  modal.innerHTML='<form id="editor"><div class="between"><h2>'+E(title)+'</h2>'+btn('close',icon('close'),'round','Tutup')+'</div>'+html+'<div id="error" role="alert"></div>'+(fn?'<button class="primary wide" type="submit">'+E(submit)+'</button>':'')+'</form>';
  submitTask=fn;modal.showModal();modal.scrollTop=0
}
function values(form){
  const q={};for(const e of form.elements){
    if(!e.name||e.disabled)continue;
    q[e.name]=e.type==='checkbox'?e.checked:e.type==='number'||e.dataset.num?(e.value===''?null:Number(e.value)):e.value
  }
  return q
}
function submitter(base){
  const req=rand();return v=>save({...base,...v,req})
}
function category(type,val){
  const list=N?(type==='Masuk'?['Gaji','Usaha','Hadiah','Lainnya']:['Belanja dapur','Transport','Bensin','Makan','Perawatan','Tagihan','Lainnya']):
    (type==='Masuk'?['Uang belanja','Gaji/penghasilan','Hadiah','Lainnya']:['Belanja dapur','Anak','Transport','Kesehatan','Rumah tangga','Pribadi','Lainnya']);
  const options=[...new Set(list.concat(type==='Keluar'?data.s.budget.map(x=>x.name):[]))];
  return field('cat','Kategori',val||'','text','list="cats" required maxlength="64" placeholder="Pilih atau ketik sendiri"')+'<datalist id="cats">'+options.map(x=>'<option value="'+E(x)+'"></option>').join('')+'</datalist><div class="group">'+options.map((x,i)=>btn('cat:'+i,E(x),'chip soft')).join('')+'</div>'
}
function transaction(type,t={},special={}){
  if(!N&&!['Masuk','Keluar'].includes(type))return;
  const at=t.at||stamp_(),cross=type==='Kirim',move=cross||type==='Transfer',session=['Mulai','Selesai'].includes(type);
  const base={action:cross?'send':'save',type,sv:data.s.v,...special};
  if(t.id){base.id=t.id;base.v=t.v}
  let html='';
  if(cross)html='<div class="alert">Catat uang yang sudah Anda berikan. Aplikasi tidak mengirim uang sungguhan.</div>';
  if(move)html+=wallet('w','Dompet asal',t.w)+wallet('to',cross?'Dompet Istri':'Dompet tujuan',t.to??(cross?0:4),!cross);
  if(type==='Order')html+=select('mode','Jenis order',['COD','Non-COD'],t.mode);
  if(!session){
    html+=number('amount',type==='Order'?'Nilai order (Rp)':cross?'Nominal diterima (Rp)':type==='Koreksi'?'Selisih bertanda, contoh -5000':'Nominal (Rp)',t.amount??'',type==='Koreksi'?null:1);
    if(type!=='Koreksi')html+='<div class="group">'+nominalCepat(type).map(n=>btn('amount:'+n,money(n),'soft chip')).join('')+'</div>'
  }
  if(move)html+=number('admin','Biaya admin (opsional)',t.admin??0,0,true)+'<div class="info" id="preview"></div>';
  if(type==='Order')html+=number('fee','Fee total',t.fee??0)+'<div class="two">'+number('cash','Tips tunai',t.cash??0)+number('online','Tips online',t.online??0)+'</div>'+number('count','Jumlah order',t.count??1,1);
  if(['Masuk','Keluar'].includes(type))html+=category(type,t.cat);
  if(!move&&!session&&type!=='Order')html+=wallet('w','Dompet',t.w);
  if(N&&type==='Keluar')html+='<label class="row"><input type="checkbox" name="driver" '+(t.driver?'checked':'')+'> Biaya operasional driver</label>';
  if(session){
    html+=number('km','Odometer (km, opsional)',t.km??'',0,true);
    if(type==='Selesai'){base.start=t.start||L.active?.start.id;html+=number('physical','Tunai fisik (opsional)',t.physical??'',0,true)}
  }
  if(base.action==='care'){
    const part=base.part;
    html+=['oil','service'].includes(part)?number('mark','Odometer saat perawatan',data.s.vehicle.km??''):field('mark','Jatuh tempo berikutnya','','date')
  }
  html+=field('at','Tanggal dan waktu WIB',at,'datetime-local','required step="60"')+
    '<label>'+(type==='Koreksi'?'Alasan wajib':'Catatan')+'<textarea name="note" rows="2" maxlength="440" '+(type==='Koreksi'?'required':'')+'>'+E(t.note)+'</textarea></label>';
  if(t.bill)html+=muted('Jangan hapus penanda #tagihan.');
  const title=cross?'Transfer ke Istri':special.action==='pay'?'Bayar tagihan':special.action==='care'?'Catat perawatan':type+(session?' narik':'');
  openForm((t.id?'Edit · ':'')+title,html,submitter(base));preview();
  if(type==='Order'){
    const {mode,amount}=$('editor').elements;
    const label=amount.closest('label'),chips=label.nextElementSibling;
    const sync=()=>{
      const cod=mode.value==='COD';
      amount.disabled=!cod;amount.required=cod;
      label.style.display=cod?'':'none';chips.style.display=cod?'':'none';
      if(!cod)amount.value='';
    };
    mode.addEventListener('change',sync);sync()
  }
}
function preview(){
  if(!$('preview'))return;
  const q=values($('editor')),n=(q.amount||0)+(q.admin||0);
  $('preview').textContent='Total keluar '+rp(n)+' · Diterima '+rp(q.amount||0)+' · Sisa asal '+rp(L.bal[q.w]-n)
}
function detail(id){
  const {t,inc,out,after,delta}=L.lines.find(r=>r.t.id===id);
  let fields=[['Jenis',t.type],['Waktu',t.at.replace('T',' ')+' WIB'],['Dompet',W[t.w]],['Tujuan',W[t.to]],['Nominal',t.mode==='Non-COD'?null:t.amount],['Admin',t.admin],['Fee',t.fee],['Tips tunai',t.cash],['Tips online',t.online],['Jumlah order',t.count?.toString()],['Odometer',t.km==null?null:t.km+' km'],['Tunai fisik',t.physical],['Selisih',t.physical==null?null:t.physical-after[1]],['Masuk',inc||null],['Keluar',out||null],['Catatan',t.note]];
  delta.forEach((n,i)=>{if(n)fields.push(['Perubahan '+W[i],n],['Saldo sesudah · '+W[i],after[i]])});
  const html=fields.filter(([,v])=>v!=null&&v!=='').map(([k,v])=>'<div class="between info">'+muted(k)+'<b>'+E(typeof v==='number'?rp(v):v)+'</b></div>').join('')+
    (t.pair?(N?btn('cancel:'+id,'Batalkan transfer','wide danger'):muted('Transfer dari buku Nurul hanya dapat dilihat.')):'<div class="two">'+btn('edit:'+id,'Edit','soft')+btn('delete:'+id,['Mulai','Selesai'].includes(t.type)?'Batalkan sesi / catatan':'Hapus','danger')+'</div>');
  openForm(t.cat,html)
}
function manage(kind,id){
  const v=kind==='vehicle',x=v?data.s.vehicle:data.s[kind].find(x=>x.id===id)||{};
  const base={action:'shared',kind,sv:data.s.v};if(id)base.id=id;
  let html='';
  if(v){
    for(const k of ['oil','service'])html+='<div class="two">'+number(k,parts[k]+' terakhir (km)',x[k])+number(k+'Int','Interval (km)',x[k+'Int'],1)+'</div>';
    for(const k of ['tax','stnk'])html+=field(k,'Jatuh tempo '+parts[k],x[k],'date','')
  }else{
    html=field('name',kind==='budget'?'Nama kategori':'Nama',x.name||'','text','required maxlength="64"')+
      number('amount',kind==='budget'?'Batas bulanan':kind==='saving'?'Target':'Nominal bulanan',x.amount,1);
    if(kind==='bill')html+=field('day','Tanggal setiap bulan',x.day||1,'number','min="1" max="31" required')+wallet('w','Dompet bawaan saya',x.w);
    if(id)html+=btn('remove:'+kind+':'+id,'Hapus dari daftar bersama','danger')
  }
  openForm(({budget:'Anggaran',saving:'Tabungan',bill:'Tagihan berulang',vehicle:'Data kendaraan'})[kind],html,submitter(base))
}
function allocate(id){
  const x=data.s.saving.find(x=>x.id===id);
  openForm('Alokasi · '+x.name,muted('Masukkan total yang disisihkan pada dompet ini. Isi 0 untuk melepas alokasi.')+
    wallet('w','Dompet saya')+number('amount','Alokasi pada dompet ini',x.mine[0]),submitter({action:'shared',kind:'saving',allocate:true,id,sv:data.s.v}));
  $('editor').elements.w.onchange=e=>$('editor').elements.amount.value=x.mine[+e.target.value]
}
function settings(){
  return card('<div class="row"><span class="avatar">'+E(data.name[0])+'</span><div class="fill"><h2>'+E(data.name)+'</h2>'+muted(N?'Buku Nurul':'Buku Istri')+'</div></div>'+
    btn('prefs','Nama dan saldo awal'+(N?' · target ShopeePay':''),'soft wide section')+
    '<div class="stack">'+btn('pin','Ganti PIN','soft')+btn('theme','Tema · '+(dark?'Gelap':'Terang'))+btn('mask','Samaran · '+(mask?'Aktif':'Nonaktif'))+btn('logout','Ganti nama / keluar','danger')+'</div>')+
    (N?btn('ridePrefs','Target harian dan BBM','wide soft section')+section('Pengelolaan')+'<div class="two">'+btn('page:Backup','Backup otomatis')+btn('page:Rekonsiliasi','Rekonsiliasi')+'</div>':'')
}
function prefs(){
  const v=data.v,old=data.open.slice(),req=rand();
  openForm('Pengaturan buku',field('name','Nama panggilan',data.name,'text','required maxlength="28"')+
    (N?number('target','Target ShopeePay',data.target):'')+section('Saldo awal')+muted('Saldo sebelum seluruh transaksi, bukan saldo hari ini.')+
    W.map((w,i)=>number('w'+i,w,old[i],i===4?null:0)).join(''),q=>{
      const open=W.map((w,i)=>q['w'+i]);
      if(data.rows.length&&open.some((x,i)=>x!==old[i])&&!confirm('Saldo awal berubah. Semua saldo sejak transaksi pertama akan dihitung ulang. Lanjutkan?'))return;
      return save({action:'settings',req,v,name:q.name,open,confirmed:true,...(N?{target:q.target}:{})})
    })
}
function pinForm(){
  const attr='required pattern="[0-9]{4}" inputmode="numeric" maxlength="4" autocomplete="off"';
  openForm('Ganti PIN',field('old','PIN lama','','password',attr)+field('pin','PIN baru','','password',attr)+field('again','Ulangi PIN baru','','password',attr)+muted('Semua sesi lain akan berakhir.'),async q=>{
    ok_(q.pin===q.again,'PIN baru berbeda.');
    const r=await rpc('api',token,{action:'pin',old:q.old,pin:q.pin});
    token=r.token;if(!DEMO)pref('session',token);closeModal();notify('PIN berhasil diganti.')
  })
}
function backup(){
  return card('<h2>'+(data.auto?'Jadwal aktif':'Jadwal nonaktif')+'</h2><p class="section">Setiap Senin sekitar 02.00 WIB. Delapan salinan terbaru per buku disimpan di folder DompetKu Backup.</p>'+
    muted(DEMO?'Simulasi lokal tanpa akses Drive.':data.ready?'Buku Nurul dan Istri':'Buku Istri belum dibuat.')+
    '<div class="two section">'+btn('schedule',data.auto?'Matikan':'Aktifkan','soft')+btn('backup','Backup sekarang','primary')+'</div>')
}
function reconcile(){
  return card('<h2>Samakan dengan saldo nyata</h2><p class="section">Selisih dicatat sebagai koreksi per dompet. Periksa angka sebelum menyimpan.</p>'+
    W.map((w,i)=>'<div class="between info">'+w+'<b>'+rp(L.bal[i])+'</b></div>').join('')+btn('actual','Isi saldo nyata','wide primary'))
}
function menuAdd(){openForm('Catat transaksi','<div class="two section">'+actions().map(k=>btn('new:'+k,icon(k==='Kirim'?'Transfer':k)+(k==='Kirim'?'Transfer ke Istri':k),'soft')).join('')+'</div>')}
async function clickAction(a){
  const [k,x,y]=a.split(':');
  if(k==='choose'){
    const status=await rpc('login',x,'status');mode=status.first?'create':'login';activation=confirmPin='';
    if(status.first){
      openForm('Aktivasi '+(x==='nurul'?'Nurul':'Istri'),'<p class="info">Masukkan kode sekali pakai dari properti AKTIVASI_'+x.toUpperCase()+' di proyek Apps Script pemilik. Ini hanya diperlukan saat membuat PIN.</p>'+field('code','Kode aktivasi','','password','required autocomplete="off"'),q=>{activation=q.code.trim();auth(x)},'Buat PIN');
      return
    }
    return auth(x)
  }
  if(k==='digit')return digit(x);
  if(k==='close')return closeModal();
  if(!data)return;
  if(k==='drawer'){document.body.classList.toggle('open');return}
  document.body.classList.remove('open');
  const t=data.rows.find(z=>z.id===x);
  switch(k){
    case 'page':page=x;closeModal();render();window.scrollTo(0,0);if(!DEMO)await refresh();break;
    case 'reload':await refresh();notify('Data diperbarui.');break;
    case 'theme':case 'mask':pref(data.p+k,(k==='theme'?dark:mask)?'':'1');accept({data});break;
    case 'logout':try{await rpc('api',token,{action:'logout'})}finally{signOut()}break;
    case 'add':menuAdd();break;
    case 'ridePrefs':if(N)driverSettings();break;
    case 'rideOrder':if(N)transaction('Order',{mode:x});break;
    case 'rideCost':if(N)transaction('Keluar',{driver:true,w:1,cat:x});break;
    case 'rideSummary':if(N&&L.sessions.at(-1)?.end)openForm('Ringkasan sesi',shiftSummary(L.sessions.at(-1)));break;
    case 'new':transaction(x);break;
    case 'top':transaction('Transfer',{to:4,w:L.bal[1]>=topAmount()?1:2,amount:topAmount()});break;
    case 'repeat':{
      const z=[...L.lines].reverse().find(r=>r.t.type==='Order');
      ok_(z,'Belum ada order.');transaction('Order',{...z.t,id:null,at:stamp_()});break
    }
    case 'amount':$('editor').elements.amount.value=x;preview();break;
    case 'cat':$('editor').elements.cat.value=$('cats').options[+x].value;break;
    case 'detail':detail(x);break;
    case 'edit':transaction(t.type,t);break;
    case 'cancel':case 'delete':
      if(confirm(k==='cancel'?'Batalkan transfer di kedua buku?':'Hapus catatan ini dan hitung ulang saldo?'))await save({action:k,id:x,v:t.v,pair:t.pair||'',sv:data.s.v,req:rand()});break;
    case 'manage':manage(x,y);break;
    case 'remove':if(confirm('Hapus untuk kedua profil?'))await save({action:'shared',kind:x,id:y,remove:true,sv:data.s.v,req:rand()});break;
    case 'allocate':allocate(x);break;
    case 'care':transaction('Keluar',{cat:'Perawatan',note:parts[x]},{action:'care',part:x});break;
    case 'pay':{
      const bill=data.s.bill.find(b=>b.id===x);
      transaction('Keluar',{cat:'Tagihan',note:bill.name,w:bill.w,amount:bill.amount},{action:'pay',bill:x});break
    }
    case 'prefs':prefs();break;
    case 'pin':pinForm();break;
    case 'schedule':case 'backup':await save({action:k,on:!data.auto,req:rand()});break;
    case 'actual':{
      const req=rand();openForm('Rekonsiliasi saldo',W.map((w,i)=>number('w'+i,w,L.bal[i],null)).join(''),q=>save({action:'reconcile',req,previous:L.bal,actual:W.map((w,i)=>q['w'+i])}));break
    }
    case 'chip':chip=x;render();break;
    case 'period':period=x;render();break;
    case 'flow':flow=x;render();break;
    case 'csv':csv();break;
    case 'print':window.print();break
  }
}
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(el)perform(()=>clickAction(el.dataset.a))});
document.addEventListener('input',e=>{
  if(e.target.id==='find'){search=e.target.value;$('results').innerHTML=results()}
  if(e.target.id==='billSearch'){billing=e.target.value;$('billRows').innerHTML=billRows()}
  if(modal.open)preview()
});
modal.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeModal()});
modal.addEventListener('submit',e=>{
  e.preventDefault();if(!submitTask)return;
  perform(async()=>{
    const b=e.target.querySelector('[type=submit]'),text=b.textContent;b.textContent='Menyimpan…';b.disabled=true;$('error').textContent='';
    try{await submitTask(values(e.target))}finally{b.disabled=false;b.textContent=text}
  })
});
document.addEventListener('keydown',e=>{
  if(!chosen||busy)return;
  if(/^[0-9]$/.test(e.key)||['Escape','Backspace'].includes(e.key)){
    e.preventDefault();perform(()=>digit(e.key==='Backspace'?'b':e.key==='Escape'?'x':e.key))
  }
});
async function sync(){
  if(DEMO||!data||!token||busy||modal.open||document.hidden||document.body.classList.contains('open')||document.activeElement?.tagName==='INPUT')return;
  const seq=++epoch;
  try{
    const r=await rpc('api',token,{action:'read',revision:data?.revision||''});
    if(r.unchanged)return;
    if(seq===epoch&&!busy&&!modal.open&&!document.body.classList.contains('open')&&document.activeElement?.tagName!=='INPUT'&&JSON.stringify(data)!==JSON.stringify(r.data))accept(r)
  }catch(e){if(seq===epoch&&e.message.includes('Sesi berakhir'))fail(e)}
}
document.addEventListener('visibilitychange',sync);setInterval(sync,12000);
if(token)perform(async()=>{try{await refresh()}catch(e){auth();throw e}});else auth();
