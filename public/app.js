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
let data,L,N,token=DEMO?'':pref('session'),page='Beranda',busy=false,mask=false,dark=false,versionWarned=false;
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
  if(busy)return;busy=true;document.body.classList.add('busy');status49();
  try{await fn()}catch(e){fail(e)}finally{busy=false;document.body.classList.remove('busy');status49()}
}
const extraPages=['Keluarga','Kalender','Utang','Favorit','Aktivitas','Perangkat'];
const extra=()=>data.extra||{debts:[],audit:[],trash:[],splits:[],favorites:[],version:0};
const plusRequest=(action,more={})=>({action,req:rand(),sv:data.s.v,version:extra().version,...more});
const splitNames=['Uang belanja','Tabungan','Perawatan','Dana darurat','Pribadi'];
function splitView(s){
 const x=extra().splits.find(x=>x.id===s.end.id);
 if(x)return section('Alokasi sesi')+card(x.parts.map((n,i)=>line43(splitNames[i],rp(n))).join(''));
 return s.net>0?btn('split:'+s.end.id,'Bagi pendapatan sesi','wide primary section'):''
}
function splitForm(id){
 const s=L.sessions.find(z=>z.end?.id===id);
 ok_(s&&s.net>0,'Tidak ada pendapatan bersih untuk dibagi.');
 const a=L.lines.findIndex(r=>r.t.id===s.start.id),b=L.lines.findIndex(r=>r.t.id===id);
 const net=estimateNet(L.lines.slice(a,b+1),jarakSesi(s),driverConfig()).net;
 const base=plusRequest('split',{id});
 const suggested=Math.min(net,s.net),kmReserve=(jarakSesi(s)||0)*(opts49().km||0);
 const part=suggested>0&&kmReserve?Math.min(100,Math.round(kmReserve*100/suggested)):10;
 const rest=100-part,house=Math.floor(rest*4/9),saving=Math.floor(rest*2/9),emergency=Math.floor(rest/9);
 const frac0=[house,saving,part,emergency,rest-house-saving-emergency];
 openForm('Bagi pendapatan',number('total','Bersih yang dibagi (Rp)',Math.min(Math.max(0,net),s.net),1)+splitNames.map((name,i)=>number('f'+i,name+' (%)',frac0[i])).join('')+'<div id="pieces" class="info"></div>'+wallet('w','Asal uang belanja',1)+wallet('to','Dompet penerima',0,false)+muted('Uang belanja dicatat langsung di kedua buku. Empat bagian lain menjadi penanda di ringkasan sesi, tanpa memotong saldo. Sisa pembulatan masuk Pribadi.')+'<label class="row"><input type="checkbox" name="confirmed">Uang belanja sudah diberikan dan belum dicatat</label>',async q=>{
 const frac=splitNames.map((_,i)=>q['f'+i]);ok_(sum_(frac)===100&&q.total<=s.net,'Total harus 100% dan tidak melebihi bersih tercatat.');
 if(confirm('Simpan pembagian ini sekali untuk sesi terpilih?'))await save({...base,...q,frac})
 });
 function update(){const q=values($('editor')),ns=splitNames.map((_,i)=>Math.floor(q.total*q['f'+i]/100));if(ns.every(Number.isFinite)){ns[4]+=q.total-ns.reduce((a,b)=>a+b,0);$('pieces').innerHTML=splitNames.map((n,i)=>line43(n,rp(ns[i]))).join('')}}
 $('editor').oninput=update;update()
}
function line43(a,b){return '<div class="between info"><span>'+E(a)+'</span><b>'+E(b)+'</b></div>'}
// Penjumlahan tampilan yang tahan angka lama tidak bersih.
const safeSum=a=>(Array.isArray(a)?a:[]).reduce((s,n)=>s+(Number.isFinite(n)?Math.round(n):0),0);
function family(){
 const f=data.family;
 if(!f)return blank('Muat ulang untuk mengambil ringkasan keluarga.');
 const bills=billList().filter(z=>!z.paid),soon=bills.filter(z=>z.left<=7);
 const daysLeft=new Date(Date.UTC(+today().slice(0,4),+today().slice(5,7),0)).getUTCDate()-Number(today().slice(-2))+1;
 const free=f.income-f.out-f.saved-sum_(bills.map(z=>z.sisa));
 return section('Keluarga · bulan berjalan')+card(muted('Perkiraan aman per hari')+'<h1>'+rp(Math.max(0,Math.floor(free/daysLeft)))+'</h1>'+muted('Surplus bulan ini dikurangi alokasi tabungan, dana darurat, dan tagihan belum dibayar. Dibagi '+daysLeft+' hari tersisa.'))+
 metrics([['Pemasukan',rp(f.income)],['Pengeluaran',rp(f.out)],['Surplus',rp(f.income-f.out)],['Rasio alokasi',f.income?percent(f.saved,f.income)+'%':'—'],['Uang belanja diterima',rp(f.given)],['Sisa perkiraan',rp(f.given-f.spent)]])+
 card(muted('Sisa belanja = transfer ke pasangan dikurangi seluruh pengeluaran pasangan bulan ini. Transfer internal dikecualikan dari arus kas. Rasio memakai tabungan dan dana darurat dari pembagian sesi.'))+
 section('Tertunggak & 7 hari ke depan','page:Tagihan')+card(soon.map(z=>line43(z.name+' · '+due(z.left),rp(z.sisa))).join('')||'Tidak ada tagihan mendesak.')+
 (N?section('Riwayat pembagian')+extra().splits.slice().reverse().map(z=>card(muted(z.at.replace('T',' '))+z.parts.map((v,i)=>line43(splitNames[i],rp(v))).join(''))).join(''):'')
}
function left43(d){return d.amount-sum_(d.payments.map(x=>x.amount))}
function debts(){
 const ds=extra().debts;
 return metrics(['Utang','Piutang'].map(k=>[k,rp(sum_(ds.filter(d=>d.kind===k).map(left43)))]))+section('Catatan cicilan','newDebt','Tambah')+muted('Pokok dicatat sebagai pengingat. Saat mencicil Anda bisa memilih pencatatan di dompet.')+
 (ds.map(d=>card('<b>'+E(d.name)+'</b>'+line43(d.kind+' · '+dateText(d.due),rp(left43(d)))+bar(d.amount-left43(d),d.amount,2)+muted('Pokok '+rp(d.amount))+d.payments.map(z=>line43(z.at.slice(0,10),rp(z.amount))).join('')+(left43(d)?btn('repay:'+d.id,d.kind==='Utang'?'Bayar cicilan':'Terima cicilan','soft wide'):'Lunas'))).join('')||blank('Belum ada utang atau piutang.'))
}
function debtForm(id){
 const d=extra().debts.find(z=>z.id===id),base=plusRequest(d?'installment':'debt',d?{id}:{});
 openForm(d?'Cicilan · '+d.name:'Utang dan piutang',d?number('amount','Nominal cicilan',left43(d),1)+wallet('w','Dompet')+'<label class="row"><input name="record" type="checkbox" checked>Catat juga sebagai '+(d.kind==='Utang'?'pengeluaran':'pemasukan')+'</label>'+muted('Lepas centang jika sudah dicatat. Cicilan merupakan catatan terpisah dari jurnal.'):select('kind','Jenis',['Utang','Piutang'],'Utang')+field('name','Nama atau keterangan')+number('amount','Pokok','',1)+field('due','Jatuh tempo',today(),'date'),submitter(base))
}
function favoritePage(){
 return section('Transaksi favorit')+muted('Pilih detail transaksi biasa di Riwayat untuk menandainya. Periksa kembali sebelum menyimpan.')+
 (extra().favorites.map(id=>data.rows.find(t=>t.id===id)).filter(Boolean).map(t=>card(row(t)+btn('reuse:'+t.id,'Gunakan lagi','wide soft'))).join('')||blank('Belum ada favorit.'))
}
function activity(){
 return section('Tempat sampah')+muted('Sepuluh penghapusan terakhir sejak versi 4.3, kecuali transfer pasangan. Pemulihan memeriksa saldo dan urutan sesi.')+
 (extra().trash.map(t=>card(line43(t.cat,rp(t.amount||t.fee||0))+muted(t.at.replace('T',' '))+btn('restore:'+t.id,'Pulihkan','soft wide'))).join('')||blank('Kosong'))+
 section('Riwayat perubahan')+muted('60 aktivitas terakhir pada profil ini.')+extra().audit.map(e=>card(line43(e.label,e.at.replace('T',' '))+muted(data.name+' · '+(e.id?e.id.slice(-8):'')+(e.v?' · versi awal '+e.v:'')))).join('')
}
let day43='';
function calendar(){
 if(!day43)day43=today();
 const m=day43.slice(0,7),first=new Date(m+'-01T00:00Z'),end=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const events={};function add(day,i,label){if(day.startsWith(m))(events[day]??=[]).push({i,label})}
 for(const r of L.lines){if(r.inc)add(r.t.at,0,'');if(r.out)add(r.t.at,1,'');if(!r.inc&&!r.out)add(r.t.at,5,'')}
 const day=n=>m+'-'+String(n).padStart(2,'0');
 for(const b of data.s.bill){
 const remaining=billLeft(b),current=m===month_();
 const label=!current?'Jadwal · '+rp(b.amount):remaining===0?'Lunas':(b.paidAmount?'Sisa ':'Tagihan ')+rp(remaining);
 add(day(Math.min(end,b.day)),2,b.name+' · '+label)
 }
 for(const k of ['tax','stnk'])add(data.s.vehicle[k]||'',3,parts[k]);
 for(const d of extra().debts)if(left43(d))add(d.due,1,d.kind+' · '+d.name);
 for(const z of extra().splits)add(z.at,4,'Alokasi sesi · '+rp(z.parts[1]+z.parts[3]));
 for(const g of data.s.saving)if(g.due)add(g.due,4,'Target '+g.name);
 const colors=['#119470','#dc4758','#2172e5','#ed8e22','#904fde','#778899'];
 const cells=Array.from({length:end},(_,i)=>{const d=day(i+1);const dots=[...new Set(Object.entries(events).filter(([k])=>k.startsWith(d)).flatMap(([,es])=>es.map(e=>e.i)))];return btn('day43:'+d,(i+1)+'<div>'+dots.map(j=>'<i style="display:inline-block;width:5px;height:5px;border-radius:50%;background:'+colors[j]+'"></i>').join('')+'</div>',(d===day43?'picked ':'')+(d===today()?'markToday':''))}).join('');
 return section('Kalender','day43:'+today(),'Hari ini')+card('<div class="between">'+btn('month43:-1','‹','round','Bulan sebelumnya')+'<b>'+E(first.toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}))+'</b>'+btn('month43:1','›','round','Bulan berikutnya')+'</div><div class="cal43">'+['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(x=>muted(x)).join('')+'<span></span>'.repeat((first.getUTCDay()+6)%7)+cells+'</div>'+muted('🟢 Masuk · 🔴 Keluar / utang · 🔵 Tagihan · 🟠 Kendaraan · 🟣 Tabungan · ⚪ Lainnya'))+
 section(dateText(day43,true))+Object.entries(events).filter(([k])=>k.startsWith(day43)).flatMap(([,es])=>es).filter(e=>e.label).map(e=>card(E(e.label))).join('')+
 (L.lines.filter(r=>r.t.at.startsWith(day43)).map(r=>row(r.t)).join('')||blank('Tidak ada transaksi.'))
}
function insight43(){
 const days7=L.lines.filter(r=>r.t.at.slice(0,10)>=ago(6)),prev=L.lines.filter(r=>r.t.at.slice(0,10)<ago(6)&&r.t.at.slice(0,10)>=ago(13));
 const a=stats(days7),b=stats(prev),items=[];
 if(b.out)items.push('Pengeluaran 7 hari '+(a.out>b.out?'naik ':'turun ')+Math.abs(percent(a.out-b.out,b.out))+'% dibanding 7 hari sebelumnya.');
 if(N){
   const v=estimateNet(days7,null,driverConfig()),u=estimateNet(prev,null,driverConfig());
   if(u.gross)items.push('Pendapatan driver '+(v.gross>=u.gross?'naik ':'turun ')+Math.abs(percent(v.gross-u.gross,u.gross))+'%.');
   if(v.gross)items.push('BBM tercatat menyerap '+percent(v.fuel,v.gross)+'% dari pendapatan driver selama 7 hari.');
   const hours={};for(const r of days7)if(r.t.count){const h=r.t.at.slice(11,13);hours[h]=(hours[h]||0)+r.inc}
   const peak=Object.keys(hours).sort((a,b)=>hours[b]-hours[a])[0];if(peak)items.push('Penghasilan order tertinggi pukul '+peak+'.00–'+peak+'.59 WIB.');
 }
 for(const z of data.s.budget.slice(0,3))items.push(z.name+' · sisa '+rp(z.amount-sum_(z.used))+' bulan ini.');
 return section('Analisis otomatis')+card(items.map(x=>'<p>'+E(x)+'</p>').join('')||muted('Tambahkan transaksi untuk melihat perbandingan.'))
}

const componentNames={ban:'Ban',rem:'Kampas rem',aki:'Aki'};
function partsForm(){
 const v=data.s.parts||{};
 openForm('Pengingat komponen',Object.entries(componentNames).map(([k,title],i)=>number(k,title+' terakhir (km)',v[k]?.km??data.s.vehicle.km??0)+number(k+'Int','Interval pilihan Anda (km)',v[k]?.interval??'',1)).join(''),submitter(plusRequest('equipment')))
}
function componentAlerts(){
 const km=careKm(data.s.vehicle);
 return Object.entries(data.s.parts||{}).map(([k,x])=>{const n=km==null?null:x.km+x.interval-km;return {text:componentNames[k]+' · '+(n==null?'menunggu odometer':n<0?'lewat '+(-n)+' km':'sisa '+n+' km'),score:n==null?999:n/200}})
}
function fuelForm(service=false){
 const base={action:'save',type:'Keluar',driver:N&&!service,req:rand()};
 openForm(service?'Biaya bengkel':'Isi BBM',wallet('w','Dompet')+number('amount','Biaya aktual', '',1)+number('odo','Odometer saat ini',data.s.vehicle.km??'')+
 (service?field('shop','Bengkel')+field('task','Pekerjaan / komponen'):field('liters','Liter aktual','','number','min="0.001" step="0.001" required')+'<label class="row"><input name="full" type="checkbox">Tangki penuh setelah isi</label>')+field('at','Waktu WIB',stamp_(),'datetime-local'),q=>{
 const note=service?'#bengkel '+q.odo+' km · '+q.shop+' · '+q.task:'#bbm '+q.odo+' km · '+q.liters+' L'+(q.full?' · penuh':'');
 return save({...base,cat:service?'Perawatan':'Bensin',at:q.at,w:q.w,amount:q.amount,note})
 })
}
function garage(){
 let last=null,lit=0,totalLit=0,distance=0,maintenance=0;
 const entries=[];
 for(const {t,out} of L.lines){
  if(t.type!=='Keluar')continue;
  const match=t.note.match(/^#bbm (\d+) km · ([\d.]+) L/);
  if(match&&+match[2]>0){
   const km=+match[1],volume=+match[2];lit+=volume;
   if(t.note.endsWith('penuh')){if(last!=null&&km>last){totalLit+=lit;distance+=km-last}last=km;lit=0}
   entries.unshift(card(row(t)+muted(t.note+' · '+rp(Math.round(out/volume))+'/liter')))
  }else if(t.cat==='Perawatan'){maintenance+=out;entries.unshift(card(row(t)+muted(t.note)))}
 }
 const km=sum_(L.sessions.map(s=>jarakSesi(s)||0));
 return section('Ban, rem dan aki','parts43','Atur')+card(muted('Setelah mengganti komponen, perbarui odometer melalui Atur.'))+
 section('Buku kendaraan saya')+'<div class="two">'+btn('fuel43','Isi BBM','primary')+btn('shop43','Biaya bengkel','soft')+'</div>'+
 (N?metrics([['Aktual penuh ke penuh',distance?(distance/totalLit).toFixed(2)+' km/l':'—'],['Patokan',driverConfig().rate+' km/l'],['Perawatan per km sesi',km?rp(Math.round(maintenance/km)):'—'],['Disisihkan untuk motor',rp(sum_(extra().splits.map(x=>x.parts[2])))]])+muted('Angka aktual memerlukan dua pengisian penuh dan semua isi sela. Biaya per km memakai semua biaya perawatan pribadi dan jarak sesi lengkap.'):'')+
 section('Riwayat BBM dan bengkel')+(entries.join('')||blank('Belum ada pengisian atau perawatan.'))
}
function print43(rows){
 return '<div class="print43"><h2>Rincian transaksi · '+E(data.name)+'</h2><p>'+E(period)+' · '+dateText(today(),true)+'</p><table><thead><tr><th>Tanggal</th><th>Uraian</th><th>Masuk</th><th>Keluar</th></tr></thead><tbody>'+rows.map(({t,inc,out})=>'<tr><td>'+E(t.at.replace('T',' '))+'</td><td>'+E(t.cat)+'<br>'+E(t.note)+'</td><td>'+rp(inc)+'</td><td>'+rp(out)+'</td></tr>').join('')+'</tbody></table></div>'
}
let installPrompt,flushing=false,queueState='',lastActivity=Date.now(),syncError='';
const localKey=()=> 'plus43.'+data.p;
function pending(p){try{return JSON.parse(pref('pending43.'+p)||'[]')}catch{return []}}
function stash(p,list){
 const name='pending43.'+p,raw=JSON.stringify(list);pref(name,raw);ok_(pref(name)===raw,'Antrean tidak dapat disimpan. Periksa ruang perangkat.')
}
function dbKey(p){
 return new Promise((resolve,reject)=>{
 const req=indexedDB.open('DompetKu43',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('keys');
 req.onerror=()=>reject(Error('Penyimpanan offline tidak tersedia.'));
 req.onsuccess=async()=>{
  const db=req.result;
  try{
   const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   const tx=db.transaction('keys','readwrite'),s=tx.objectStore('keys'),read=s.get(p);
   read.onsuccess=()=>{if(!read.result)s.put(key,p)};
   tx.oncomplete=()=>{db.close();resolve(read.result||key)};
   tx.onabort=()=>reject(Error('Kunci perangkat tidak tersedia.'))
  }catch(e){reject(e)}
 }
 })
}
async function enqueue(q){
 const p=data.p,key=await dbKey(p),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(q)));
 const list=pending(p);
 if(!list.some(x=>x.req===q.req))list.push({req:q.req,iv:[...iv],cipher:[...new Uint8Array(cipher)]});
 stash(p,list);closeModal();render();notify('Tersimpan di perangkat. Saldo diperbarui setelah sinkronisasi.')
}
async function unseal(p,item){
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(item.iv)},await dbKey(p),new Uint8Array(item.cipher));
 const q=JSON.parse(new TextDecoder().decode(bytes));
 ok_(q.action==='save'&&!q.id&&q.req===item.req&&['Masuk','Keluar','Order'].includes(q.type),'Catatan offline tidak valid.');return q
}
async function flush43(){
 if(!data||flushing||!navigator.onLine||!token||modal.open||!pending(data.p).length)return;
 const p=data.p,session=token;flushing=true;syncError='';epoch++;
 try{
  while(data?.p===p&&session===token){
    const item=pending(p)[0];if(!item)break;
    const q=await unseal(p,item);if(token!==session)break;
    const result=await rpc('api',session,q);
    stash(p,pending(p).filter(x=>x.req!==item.req));
    if(session!==token)break;
    if(!modal.open)accept(result)
  }
 }catch(e){if(session===token){syncError=e.message;fail(e)}}
 finally{flushing=false;if(data?.p===p&&!modal.open)render()}
}
async function queuePage(){
 const p=data.p,rows=await Promise.all(pending(p).map(async item=>{
 const q=await unseal(p,item);return card(line43(q.cat||q.type,rp(q.amount||q.fee||0))+muted(q.at.replace('T',' '))+btn('drop43:'+item.req,'Buang dari antrean','danger'))
 }));
 if(data?.p===p)openForm('Antrean offline',muted(syncError||'Periksa Riwayat sebelum membuang antrean.')+rows.join('')+btn('flush43','Coba lagi','primary'))
}
function reminders43(){
 const out=billList().filter(x=>!x.paid&&x.left<=7).map(x=>x.name+' · '+due(x.left));
 for(const d of extra().debts)if(left43(d)&&days(d.due)<=7)out.push(d.name+' · '+due(days(d.due)));
 for(const z of data.s.budget)if(sum_(z.used)>=z.amount*.8)out.push(z.name+' · anggaran '+percent(sum_(z.used),z.amount)+'%');
 for(const z of reminders())if(z.score<=1)out.push(z.text);
 return out
}
async function ping43(force=false){
 if(!navigator.onLine||!data||!pref(localKey()+'.notify')||!('Notification'in window)||Notification.permission!=='granted'||!navigator.serviceWorker)return;
 const list=reminders43(),key=localKey()+'.sent',id=today()+'-'+list.join('|').split('').reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,0);
 if(!force&&(!list.length||pref(key)===id))return;
 const reg=await navigator.serviceWorker.getRegistration();if(!reg)return;
 await reg.showNotification('DompetKu',{body:list.length?list.length+' pengingat menunggu. Buka aplikasi untuk melihat.':'Pengingat aktif.',tag:'dompetku',icon:'/icon192.png'});
 pref(key,id)
}
function devicePage(){
 const key=localKey();
 return section('Keamanan')+card(muted('Setelah 5 menit tanpa aktivitas, masuk kembali dengan PIN. Jika tidak ada koneksi, masuk setelah tersambung.')+btn('lock43',pref(key+'.nolock')?'Aktifkan kunci otomatis':'Matikan kunci otomatis','soft wide')+btn('lockNow','Kunci sekarang','wide'))+
 section('Pasang di HP')+card(muted('Android · Menu Chrome → Instal aplikasi. iPhone · Safari → Bagikan → Tambah ke Layar Utama.')+(installPrompt?btn('install43','Pasang DompetKu','primary wide'):''))+
 section('Offline')+card(muted('Setelah masuk, catat Masuk, Keluar atau Order saat terputus. Biarkan aplikasi terbuka. Antrean terenkripsi di perangkat dan dikirim berurutan saat online. Jangan hapus data situs sebelum sinkronisasi.')+btn('queue43','Antrean · '+pending(data.p).length,'soft wide'))+
 section('Pengingat')+card(muted('Diperiksa ketika aplikasi dibuka dan selama aktif. Notifikasi sistem memerlukan izin perangkat.')+btn('notify43',pref(key+'.notify')?'Matikan notifikasi':'Aktifkan notifikasi','soft wide')+reminders43().map(x=>'<p>'+E(x)+'</p>').join(''))
}
function lock43(){
 if(!data)return;
 const p=data.p;if(navigator.onLine)rpc('api',token,{action:'logout'}).catch(()=>{});lastActivity=Date.now();syncError='';signOut();mode='login';auth(p)
}
function watchLock(){
 if(data&&!pref(localKey()+'.nolock')&&Date.now()-lastActivity>=300000&&!busy&&!flushing)lock43()
}
for(const ev of ['pointerdown','keydown','touchstart','scroll'])document.addEventListener(ev,()=>{watchLock();lastActivity=Date.now()},{capture:true,passive:true});
setInterval(()=>{watchLock();remember43()},3000);document.addEventListener('visibilitychange',watchLock);
window.addEventListener('online',()=>perform(flush43));
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
if(location.protocol==='https:'&&'serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>notify('Mode offline belum tersedia.'));
function remember43(){if(data){pref('auto43',pref(localKey()+'.nolock')?'0':'1');pref('active43',String(lastActivity))}}
function after43(){
 if(!data)return;
 lastActivity=Date.now();remember43();
 ping43().catch(()=>{});
 if(pending(data.p).length&&navigator.onLine)setTimeout(()=>perform(flush43),200)
}
async function more43(k,x){
 switch(k){
 case 'lockNow':lock43();break;
 case 'lock43':{const key=localKey()+'.nolock';pref(key,pref(key)?'':'1');render();break}
 case 'queue43':await queuePage();break;
 case 'flush43':ok_(navigator.onLine,'Perangkat masih offline.');closeModal();await flush43();break;
 case 'drop43':if(!flushing&&confirm('Hapus dari antrean perangkat? Periksa Riwayat lebih dahulu.')){stash(data.p,pending(data.p).filter(q=>q.req!==x));closeModal();render()}break;
 case 'install43':if(installPrompt){await installPrompt.prompt();installPrompt=null;render()}break;
 case 'notify43':{
  const key=localKey()+'.notify';
  if(pref(key))pref(key,'');else{
    ok_('Notification'in window&&navigator.serviceWorker,'Notifikasi tidak didukung. Coba pasang aplikasi di HP.');
    ok_(await Notification.requestPermission()==='granted','Aktifkan izin notifikasi lewat setelan situs.');
    pref(key,'1');await ping43(true)
  }render();break}
 case 'fuel43':fuelForm();break;
 case 'shop43':fuelForm(true);break;
 case 'parts43':partsForm();break;
 case 'newDebt':debtForm();break;
 case 'repay':debtForm(x);break;
 case 'split':if(N)splitForm(x);break;
 case 'markFav':await save(plusRequest('favorite',{id:x}));break;
 case 'reuse':{const t=data.rows.find(y=>y.id===x);if(t)transaction(t.type,{...t,id:null,at:stamp_()});break}
 case 'restore':if(confirm('Pulihkan transaksi ini ke saldo dan jurnal?'))await save(plusRequest('restore',{id:x}));break;
 case 'day43':day43=x;render();break;
 case 'month43':{const d=new Date(day43.slice(0,7)+'-01T00:00Z');d.setUTCMonth(d.getUTCMonth()+Number(x));day43=d.toISOString().slice(0,10);render();break}
 }
}

function auth(p=''){
  closeModal();chosen=p;digits='';document.body.className='';
  const title=!p?'DompetKu 5.6.1':mode==='create'?(confirmPin?'Ulangi PIN':'Buat PIN pertama'):'Masukkan PIN';
  shell.innerHTML='<main class="auth"><div class="logo">'+icon('Dompet')+'</div><h1>'+title+'</h1><p>'+(!p?'Pilih nama untuk membuka buku Anda':p==='nurul'?'Hanif':'Dinda')+'</p>'+
    (!p?'<div class="two">'+['Hanif','Dinda'].map((name,i)=>btn('choose:'+profiles_[i],'<span class="avatar '+(i?'rose':'')+'">'+name[0]+'</span>'+name,'person')).join('')+'</div>':
    '<div class="dots" id="dots">○○○○</div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'x',0,'b'].map(k=>btn('digit:'+k,k==='x'?icon('close'):k==='b'?icon('back'):k,'',k==='x'?'Kembali':k==='b'?'Hapus digit':'')).join('')+'</div>')+'</main>'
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
      activation=confirmPin=digits=chosen='';await refresh();after43()
    }catch(e){
      confirmPin='';
      if(mode==='create'&&/aktivasi|sudah dibuat/i.test(e.message)){activation='';auth()}
      else auth(chosen);
      throw e
    }
  }
}
function signOut(){
  offset56=year56=0;focus56=[];map56='Keluar';
  visited49=warning49='';epoch++;token='';pref('session','');digits=activation=chosen=syncError='';clearTimeout(timer);$('toast').textContent='';data=L=null;page='Beranda';search=billing=confirmPin='';chip='Semua';auth()
}
function accept(r){
  ok_(r&&r.data&&Array.isArray(r.data.rows)&&r.data.s&&Array.isArray(r.data.open),'Jawaban backend tidak lengkap. Periksa deployment Apps Script dan APPS_SCRIPT_URL.');
  data=r.data;N=data.p==='nurul';L=ledger_(data.open,data.rows.map(tanpaBengkel));
  mask=!!pref(data.p+'mask');dark=!!pref(data.p+'theme');
  render();if(r.message)notify(r.message);
  if(data.apiVersion!==44&&!versionWarned){
    versionWarned=true;
    notify('Versi backend '+(data.apiVersion??'tidak dikenal')+' tidak sama dengan frontend 4.4 (apiVersion 44). Sebagian fitur mungkin tidak bekerja; perbarui Code.gs lalu deploy New version.')
  }
}
async function refresh(){const seq=++epoch;const r=await rpc('api',token,{action:'read'});if(seq===epoch)accept(r)}
function biayaBengkel(t){
  return t.type==='Keluar' && (/^(perawatan|servis|bengkel|ganti oli)(\s|$)/i.test(String(t.cat||'').trim()) || /^#bengkel\b/i.test(t.note||''))
}
function tanpaBengkel(t){
  return t.driver && biayaBengkel(t)?{...t,driver:false}:t
}
async function save(q){
  q=tanpaBengkel(q);if(duplicate49(q)&&!confirm('Ada transaksi serupa dalam tiga menit. Tetap simpan?'))return;
  if(!navigator.onLine){ok_(q.action==='save'&&!q.id&&['Masuk','Keluar','Order'].includes(q.type),'Hubungkan internet untuk tindakan ini.');return enqueue(q)}
  epoch++;let r;
  try{r=await rpc('api',token,q)}catch(e){
    if(q.action==='save'&&!q.id&&['Masuk','Keluar','Order'].includes(q.type)&&/Jawaban belum diterima|Waktu tunggu habis|Koneksi ke Apps Script gagal/.test(e.message)&&confirm('Koneksi terputus. Simpan permintaan yang sama dalam antrean perangkat? Kiriman ulang memakai ID yang sama.'))return enqueue(q);
    throw e
  }
  closeModal();accept(r);
  if(N&&q.type==='Selesai'&&!q.id&&q.action==='save'){
    const session=L.sessions.find(s=>s.start.id===q.start);
    if(session?.end){openForm('Ringkasan sesi',shiftSummary(session));return}
  }
  if(!r.message)notify('Perubahan tersimpan.')
}
function nav(a,side=false){
  const label=side?pretty56(a):a;
  return btn((actions().includes(a)?'new:':'page:')+a,icon(({Kirim:'Transfer',Keuangan:'Dompet',Lainnya:'menu',Tugas:'Riwayat',Aset:'Laporan',Agenda:'Kalender',Belanja:'Tagihan',Pos:'Anggaran',Jurnal:'Riwayat',Impian:'Tabungan',Keluarga:'Rencana'})[a]||a)+E(label),page===a?(side?'soft':'sel'):'')
}

function opts49(){
 try{return JSON.parse(pref(data.p+'.49'))||{}}catch{return {}}
}
function change49(q){pref(data.p+'.49',JSON.stringify({...opts49(),...q}));closeModal();render()}
function custom49(){
 const c=opts49();
 openForm('Tampilan & batas pribadi',muted('Tersimpan di perangkat ini.')+select('color','Aksen',['Biru','Hijau','Ungu'],c.color)+select('size','Huruf',['Biasa','Besar','Ekstra besar'],c.size)+select('layout','Beranda',['Saldo dahulu','Rencana dahulu','Ringkas'],c.layout)+number('reserve','Dana khusus di luar tabungan (Rp)',c.reserve||0)+W.map((w,i)=>number('min'+i,'Minimum · '+w,c['min'+i]||0)).join('')+(N?number('km','Usulan dana perawatan per km',c.km||0)+number('tank','Kapasitas tangki (ml)',c.tank||0)+number('service','Anggaran servis berikutnya',c.service||0):''),change49)
}
const month49=n=>new Date(Date.UTC(+today().slice(0,4),+today().slice(5,7)-1-n,1)).toISOString().slice(0,7);
function rows49(n=0){return L.lines.filter(r=>r.t.at.startsWith(month49(n)))}
function finance49(){
 const c=opts49(),day=+today().slice(-2),left=days(month49(-1)+'-01'),rows=rows49(),bill=billList().filter(b=>!b.paid),due=sum_(bill.map(b=>b.sisa)),held=sum_(data.allocated)+(c.reserve||0);
 const safe=L.total-held-due-total56(list56('pos'))-total56(list56('rutin').filter(t=>t.flow==='Keluar'&&t.paid!==month_()&&t.first<=month_())),flow=stats(rows),forecast=L.total+Math.round((flow.inc-flow.out)*(left-1)/day);
 return {safe,held,due,forecast,left,daily:Math.max(0,Math.floor(safe/left))}
}
function money49(){
 const c=opts49(),v=finance49();
 return section('Ruang belanja','plan49','Rincian')+metrics([['Aman dibelanjakan',rp(Math.max(0,v.safe)),'plan49'],['Batas hari ini',rp(v.daily),'plan49']])+W.map((w,i)=>c['min'+i]>L.bal[i]?btn('wallet49:'+i,E(w)+' di bawah minimum · '+rp(L.bal[i]),'alert wide'):'').join('')+(v.safe<0?muted('Kekurangan untuk komitmen '+rp(-v.safe)):'')
}
function plan49(){
 const v=finance49(),a=rows49(),b=rows49(1),cats=new Map();
 for(const [i,list] of [a,b].entries())for(const {t,out} of list)if(out&&!t.pair){const pair=cats.get(t.cat)||[0,0];pair[i]+=out;cats.set(t.cat,pair)}
 openForm('Proyeksi bulan ini',line43('Saldo buku ini',rp(L.total))+line43('Tabungan pribadi & dana khusus',rp(v.held))+line43('Seluruh sisa tagihan bersama',rp(v.due))+line43('Pos & rutin',rp(L.total-v.held-v.due-v.safe))+line43('Sisa setelah komitmen',rp(v.safe))+line43('Batas per hari · '+v.left+' hari',rp(v.daily))+line43('Proyeksi saldo akhir',rp(v.forecast))+muted('Proyeksi mengikuti arus rata-rata bulan ini. Perhitungan batas menganggap semua tagihan bersama dibayar dari buku ini.')+section('Naik ≥30% dari bulan lalu')+([...cats].filter(([,x])=>x[1]&&x[0]>=1.3*x[1]).map(([k,x])=>line43(k,rp(x[1])+' → '+rp(x[0]))).join('')||muted('Belum ada lonjakan.'))+btn('custom49','Atur batas & dana','wide soft'))
}
function ride49(){
 const c=driverConfig(),a=byDay(),{km,hours}=shiftDay(today()),v=estimateNet(a,km,c),gap=c.goal-v.net;
 const eta=hours&&v.net>0&&gap>0?new Date(Date.now()+25200000+gap*hours*36e5/v.net):null;
 const ranks=new Map();
 for(const r of L.lines)if(r.t.type==='Order'&&r.t.at>=ago(27)){const k=['Min','Sen','Sel','Rab','Kam','Jum','Sab'][new Date(r.t.at.slice(0,10)).getUTCDay()]+' '+r.t.at.slice(11,13)+'.00';ranks.set(k,(ranks.get(k)||0)+r.inc)}
 const top=[...ranks].sort((a,b)=>b[1]-a[1])[0];
 return section('Mode Narik','focus49',opts49().focus?'Kembali normal':'Perbesar tombol')+metrics([['Perkiraan target',gap<=0?'Tercapai':eta&&isFinite(+eta)?eta.toISOString().slice(5,16).replace('T',' · ')+' WIB':'Butuh durasi sesi'],['Biaya per order',v.count?rp(Math.round((v.other+v.cost)/v.count)):'—'],['Jam teratas · 28 hari',top?top[0]+' · '+rp(top[1]):'—','hours49'],['Usulan dana servis',km==null?'Butuh jarak':rp(km*(opts49().km||0)),'custom49']])+muted('Jam berdasarkan fee dan tip. Usulan dana tidak memotong saldo. Gunakan saat berhenti.')+btn('perf49','Bandingkan kinerja','wide soft')
}
function perf49(){
 const sets=[['7 hari terakhir',L.lines.filter(r=>r.t.at>=ago(6))],['7 hari sebelumnya',L.lines.filter(r=>r.t.at>=ago(13)&&r.t.at<ago(6))],['Bulan ini',rows49()],['Bulan lalu',rows49(1)]];
 openForm('Laba driver tercatat',sets.map(([title,list],i)=>{const d=estimateNet(list,null,driverConfig());return card('<b>'+title+'</b>'+line43('Kotor · '+d.count+' order',rp(d.gross))+line43('BBM dan operasional',rp(d.other+d.fuel))+line43('Bersih',rp(d.cash))+btn('drill49:'+i,'Rincian','soft'))}).join(''))
}
function petrol49(){
 const c=opts49(),rate=driverConfig().rate;let ml=null,odo=0,expenses=0,dist=0;
 for(const s of L.sessions)if(s.end)dist+=jarakSesi(s)||0;
 for(const r of L.lines){
  const m=/^#bbm (\d+) km · ([\d.]+) L/.exec(r.t.note||'');
  if(biayaBengkel(r.t)||r.t.type==='Keluar'&&(m||r.t.driver&&/^(bbm|bensin|pertalite|pertamax|bahan bakar)\b/i.test(r.t.cat)))expenses+=r.out;
  if(!m||!c.tank||r.t.type!=='Keluar')continue;
  if(r.t.note.endsWith('penuh'))ml=c.tank;
  else if(ml!=null)ml=Math.min(c.tank,Math.max(0,ml-(+m[1]-odo)*1000/rate)+Number(m[2])*1000);
  odo=+m[1]
 }
 const now=Math.max(odo,data.s.vehicle.km||0,L.km||0),rest=Math.max(0,ml/1000-(now-odo)/rate);
 return section('Jangkauan kendaraan','custom49','Atur')+card((ml==null?muted('Atur kapasitas tangki, lalu catat pengisian penuh dan odometer.'):line43('Perkiraan tersisa',rest.toFixed(2)+' L · '+Math.floor(rest*rate)+' km')+muted('Isi kembali sebelum '+(now+Math.floor(Math.max(0,rest-c.tank/5000)*rate))+' km · cadangan 20% · '+rate+' km/l'))+line43('BBM + bengkel per km sesi',dist?rp(Math.round(expenses/dist)):'—')+line43('Anggaran servis berikutnya',rp(c.service||0)))
}
function lineList49(title,rows){
 openForm(title,rows.length?'<div class="stack">'+rows.slice().reverse().map(r=>row(r.t)).join('')+'</div>':blank('Belum ada transaksi.'))
}
function balanceTrail49(){
 return Array.from({length:6},(_,i)=>{
  const before=month49(i-1)+'-01',list=L.lines.filter(r=>r.t.at<before);
  const balance=list.length?sum_(list.at(-1).after):sum_(data.open);
  return line43(month49(i),rp(balance))
 }).join('')
}
function reports49(){
 const a=stats(rows49()),b=stats(rows49(1)),rows=filtered(),max=Math.max(a.inc,b.inc,a.out,b.out,1);
 const equity=L.total+total56(list56("aset"))+sum_(extra().debts.map(d=>(d.kind==='Utang'?-1:1)*left43(d)));
 return section('Perbandingan bulanan')+card([a,b].map((d,i)=>'<b>'+month49(i)+'</b>'+line43('Masuk',rp(d.inc))+bar(d.inc,max,2)+line43('Keluar',rp(d.out))+bar(d.out,max,1)+btn('month49:'+i,'Rincian','link')).join(''))+section('Perubahan saldo · 6 bulan')+card(balanceTrail49()+line43('Kekayaan bersih saat ini',rp(equity))+muted('Saldo dan aset ditambah piutang, dikurangi utang tersisa.'))+section('Perubahan per dompet · '+period)+metrics(walletSet56().map(i=>[W[i],rp(sum_(rows.map(r=>r.delta[i]))),'wallet49:'+i+':period']))+(N?btn('perf49','Laporan driver','wide soft'):'')+btn('page:Keluarga','Laporan keluarga','wide soft')
}


async function plus49(op,q={}){
 const key=token,p=data.p,r=await rpc('api',key,{action:'plus49',op,...q});
 ok_(data&&data.p===p&&key===token,'Sesi berubah.');return r
}
function transfers49(){return L.lines.filter(r=>r.t.pair)}
function shopping49(s){
 const rows=transfers49(),week=ago((new Date(today()).getUTCDay()+6)%7),given=d=>sum_(rows.filter(r=>r.t.at>=d).map(r=>r.t.amount));
 const normal=s.items.filter(t=>!t.request);
 const items=s.items.map(t=>card('<div class="between"><b>'+E((t.request?'Permintaan · ':'')+t.name)+'</b>'+rp(t.amount)+'</div><div class="group">'+btn('toggle49:'+t.id+':'+s.v,t.done?'✓ Selesai':'Tandai selesai',t.done?'primary':'soft')+btn('remove49:'+t.id+':'+s.v,'Hapus','link')+'</div>')).join('');
 openForm('Belanja keluarga',line43('Minggu ini',rp(given(week))+' / '+rp(s.week))+line43('Bulan ini',rp(given(month_()))+' / '+rp(s.month))+btn('goals49:'+s.v,'Atur target','soft')+btn('given49','Riwayat pemberian','link')+section('Estimasi belanja')+line43('Semua barang',rp(sum_(normal.map(t=>t.amount))))+line43('Belum dibeli',rp(sum_(normal.filter(t=>!t.done).map(t=>t.amount))))+btn('item49:'+s.v,'Tambah barang','primary wide')+(!N?btn('item49:'+s.v+':request','Minta uang belanja','soft wide'):'')+muted('Daftar bersama. Centang tidak memindahkan uang. Catat transaksi secara terpisah.')+items+btn('shop49','Muat ulang','link'))
}
function devices49(r){
 const dt=n=>new Date(n).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'});
 openForm('Sesi & pemeriksaan',line43('Server','Terhubung · WIB')+line43('Jurnal',L.total===sum_(data.open)+sum_(L.lines.map(r=>sum_(r.delta)))?'Saldo konsisten':'Periksa saldo')+line43('Menunggu dikirim',String(pending(data.p).length))+
 (N?section('Backup harian')+muted('Sekitar 03.00 WIB. Terpisah dari jadwal mingguan, berbagi retensi delapan salinan per buku.')+line43('Harian',r.status||'Belum ada')+line43('Mingguan',r.weekly||'Belum ada')+btn('daily49:'+(r.daily?'off':'on'),r.daily?'Matikan harian':'Aktifkan harian','soft')+btn('preview49','Pratinjau cadangan','link'):'')+
 section('Sesi yang masih berlaku')+r.devices.map(s=>card('<b>'+(s.current?'Perangkat ini':'Sesi lain')+'</b>'+muted('Masuk '+dt(s.since)+' · berakhir '+dt(s.until)))).join('')+section('Riwayat akses · sejak 4.9')+(r.history||[]).map(d=>line43(d.kind,dt(d.until-2592000000))).join('')+btn('exit49','Keluar dari semua perangkat','danger wide'))
}
function batch49(){
 const sessionKey=token,reqs=Array.from({length:5},()=>rand()),at=stamp_(),done=new Set(),sent=new Map();
 openForm('Catat beberapa pengeluaran',wallet('w','Dompet')+muted('Hingga 5 baris. Diproses berurutan. Baris yang sudah tersimpan tetap tercatat.')+reqs.map((_,i)=>'<div class="two">'+field('c'+i,'Kategori '+(i+1),'','text','maxlength="64"')+number('n'+i,'Rupiah','',1,true)+'</div>').join(''),async q=>{
  ok_(navigator.onLine,'Perlu internet.');let book;
  for(let i=0;i<5;i++){
   if(done.has(i))continue;
   if(!sent.has(i)&&!q['c'+i]&&!q['n'+i])continue;
   ok_(q['c'+i]?.trim()&&q['n'+i]>0,'Lengkapi baris '+(i+1));
  }
  for(let i=0;i<5;i++){
   if(done.has(i)||!q['c'+i])continue;
   const item={action:'save',sv:sent.has(i)?JSON.parse(sent.get(i)).sv:data.s.v,type:'Keluar',w:q.w??Number($('editor').elements.w.value),amount:q['n'+i],cat:q['c'+i].trim(),at,req:reqs[i],note:'',driver:false};
   if(sent.has(i))ok_(JSON.stringify(item)===sent.get(i),'Periksa riwayat sebelum mengubah percobaan sebelumnya.');
   if(!sent.has(i)&&duplicate49(item)&&!confirm('Baris '+(i+1)+' mirip transaksi sebelumnya. Tetap simpan?'))return;
   sent.set(i,JSON.stringify(item));
   ok_(sessionKey===token&&modal.open,'Sesi berubah.');book=await rpc('api',token,item);ok_(sessionKey===token&&modal.open,'Periksa riwayat.');done.add(i);epoch++;accept(book);
   for(const k of ['c'+i,'n'+i,'w'])$('editor').elements[k].disabled=true;
  }
  ok_(done.size,'Isi sedikitnya satu pengeluaran.');closeModal();notify(done.size+' pengeluaran tersimpan.')
 })
}
function duplicate49(q){
 return q.action==='save'&&!q.id&&['Masuk','Keluar','Order','Transfer'].includes(q.type)&&L.lines.some(({t})=>t.req!==q.req&&t.type===q.type&&Math.abs(Date.parse(t.at)-Date.parse(q.at))<=180000&&['w','amount','cat','to','fee','cash','online','mode','count'].every(k=>(t[k]||0)===(q[k]||0)))
}
function calc49(s){
 ok_(/^\d+(?:[+*/-]\d+)*$/.test(s),'Lengkapi hitungan.');
 const nums=s.split(/[+*/-]/).map(Number),ops=s.match(/[+*/-]/g)||[];
 let a=0,b=nums[0];ops.forEach((op,i)=>{const n=nums[i+1];if(op==='*')b*=n;else if(op==='/')b/=n;else{a+=b;b=op==='+'?n:-n}});
 return num_(Math.round(a+b))
}
function pad49(){
 const form=$('editor'),el=form.elements.amount;
 if(!el)return;
 el.addEventListener('input',()=>{const out=form.querySelector('.pad49 output');if(out){delete out.dataset.expr;out.textContent=el.value}});
 el.closest('label').insertAdjacentHTML('afterend','<details class="pad49"><summary>Keypad & kalkulator</summary><output></output><div>'+['7','8','9','÷','4','5','6','×','1','2','3','−','0','00','000','+','C','⌫','=','Pakai'].map(x=>btn('key49:'+x,x,x==='Pakai'?'primary':'soft')).join('')+'</div></details>')
}
function key49(x){
 const out=modal.querySelector('.pad49 output'),el=$('editor').elements.amount;
 let v=out.dataset.expr??el.value;
 if(x==='='||x==='Pakai'){v=String(calc49(v));if(x==='Pakai'){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));out.closest('details').open=false}}
 else if(x==='C')v='';else if(x==='⌫')v=v.slice(0,-1);else if(v.length<36)v+=({'×':'*','÷':'/','−':'-'})[x]||x;
 out.dataset.expr=v;out.textContent=v||'0'
}
async function act49(k,x,y){
 switch(k){
 case 'emergency49':{const d=data.s.saving.find(t=>key_(t.name)==='dana darurat');manage('saving',d?.id);if(!d)$('editor').elements.namedItem('name').value='Dana darurat';return}
 case 'top49':{
 const rows=filtered(),name=ranked491(rows)[0]?.[0];
 const matched=rows.filter(r=>r.out&&category491(r)===name);
 openForm(name||'Kategori terbesar',matched.length?line43('Total pengeluaran',rp(sum_(matched.map(r=>r.out))))+'<div class="stack">'+matched.reverse().map(r=>r.t.type==='Transfer'?btn('detail:'+r.t.id,'<span class="fill"><b>Admin transfer</b>'+muted(W[r.t.w]+' → '+W[r.t.to]+' · '+r.t.at.replace('T',' '))+'</span><b>'+rp(r.out)+'</b>','line'):row(r.t)).join('')+'</div>':blank('Belum ada pengeluaran.'));return
}
case 'flow49':{
 const list=x==='day'?byDay():filtered();
 return lineList49('Rincian transaksi',list.filter(r=>y==='in'?r.inc:y==='out'?r.out:r.inc||r.out))
}
case 'rideRows49':{
 if(!N)return;
 const [a,b]=x.split('.');const list=a?L.lines.slice(L.lines.findIndex(r=>r.t.id===a),L.lines.findIndex(r=>r.t.id===b)+1):byDay();
 return lineList49('Rincian kinerja',list.filter(r=>y==='0'?r.t.type==='Order':y==='4'?r.net<0&&/^(bbm|bensin|pertalite|pertamax|bahan bakar)(\s|$)/i.test(r.t.cat.trim()):r.net||r.t.type==='Order'||r.t.km!=null))
}
case 'key49':return key49(x);
 case 'custom49':return custom49();
 case 'plan49':return plan49();
 case 'batch49':return batch49();
 case 'focus49':return change49({focus:!opts49().focus});
 case 'perf49':if(N)perf49();return;
 case 'hours49':if(N)lineList49('Order · 28 hari',L.lines.filter(r=>r.t.type==='Order'&&r.t.at>=ago(27)));return;
 case 'drill49':if(N)lineList49('Kinerja',(+x<2?L.lines.filter(r=>+x?r.t.at>=ago(13)&&r.t.at<ago(6):r.t.at>=ago(6)):rows49(+x-2)).filter(r=>r.net||r.t.type==='Order'));return;
 case 'wallet49':return lineList49(W[x],(y?filtered():L.lines).filter(r=>r.delta[x]));
 case 'month49':return lineList49(month49(+x),rows49(+x));
 case 'given49':return lineList49('Uang belanja',transfers49());
 case 'shop49':return shopping49(await plus49('list'));
 case 'goals49':{const s=await plus49('list');return openForm('Target pemberian',number('week','Mingguan',s.week)+number('month','Bulanan',s.month),async q=>shopping49(await plus49('goals',{...q,v:s.v})))}
 case 'item49':return openForm(y?'Permintaan uang':'Barang belanja',field('name',y?'Keperluan':'Nama barang','','text','required maxlength="50"')+number('amount',y?'Nominal':'Estimasi subtotal','',y?1:0),async q=>shopping49(await plus49('add',{...q,request:!!y,v:+x})));
 case 'toggle49':case 'remove49':if(k==='toggle49'||confirm('Hapus dari daftar bersama?'))shopping49(await plus49(k==='toggle49'?'check':'remove',{id:x,v:+y}));return;
 case 'devices49':return devices49(await plus49('devices'));
 case 'daily49':if(N&&confirm('Ubah jadwal harian? Hanya delapan salinan terakhir per buku disimpan.')){await plus49('daily',{on:x==='on'});devices49(await plus49('devices'))}return;
 case 'exit49':if(confirm('Akhiri seluruh sesi profil ini termasuk perangkat ini?')){await plus49('exit');signOut()}return;
 case 'preview49':if(N){const s=await plus49('preview');openForm('Daftar cadangan',muted('Pratinjau metadata Drive. Pemulihan tetap melalui editor pemilik.')+(s.copies.map(t=>card('<b>'+E(t.name)+'</b>'+muted(new Date(t.date).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB · '+t.size+' bita'))).join('')||blank('Belum ada salinan.')))}return;
 }
}


function status49(){
 const el=$('status49');if(!el||!data)return;
 el.textContent=(busy?'Memproses…':navigator.onLine?'Daring':'Luring')+' · '+pending(data.p).length+' antre'
}
let visited49='',warning49='';
function checkVisit49(){
 if(!token||DEMO||visited49===token||!navigator.onLine)return;
 const key=token;visited49=key;
 plus49('visit',{mobile:/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)}).then(r=>{
  if(token!==key)return;warning49=r.warning||'';
  if(warning49)notify('Periksa backup · '+warning49)
 }).catch(()=>{if(visited49===key)visited49=''})
}
function pro49(){
 checkVisit49();
 const c=opts49(),main=$('content');
 document.body.dataset.tint=c.color||'Biru';document.body.dataset.large=c.size||'Biasa';
 document.body.classList.toggle('ride49',!!(page==='Driver'&&N&&c.focus));
 document.querySelector('header .fill').insertAdjacentHTML('beforeend','<small id="status49"></small>');status49();
 const add=(html,first=false)=>main.insertAdjacentHTML(first?'afterbegin':'beforeend',html);
 if(page==='Beranda'){
  const dueItems=list56('rutin').filter(t=>t.paid!==month_()&&due56(t)<=today());if(dueItems.length)add(btn('page:Rutin',dueItems.length+' jadwal rutin perlu diperiksa','alert wide'),true);
  if(N&&warning49)add(btn('devices49',E('Periksa backup · '+warning49),'wide alert'),true);
  main.querySelectorAll('.wallets .tile,.hero .two>div').forEach((el,i)=>{
 const action=i<2?'flow49:day:'+(i?'out':'in'):'wallet49:'+(i-2);
 el.outerHTML=btn(action,el.innerHTML,i<2?'flowBtn49':'tile')
 });
 const html=money49()+'<div class="two section">'+btn('batch49','Catat sekaligus','soft')+btn('page:Belanja','Belanja bersama','soft')+'</div>';
  if(c.layout==='Rencana dahulu')add(html,true);else main.querySelector('.hero')?.insertAdjacentHTML('afterend',html);
  if(c.layout==='Ringkas')main.querySelectorAll('button.tile').forEach(x=>x.style.display='none')
 }
 if(page==='Pengaturan')add(btn('custom49','Tampilan & batas pribadi','wide primary')+btn('devices49','Periksa sesi & koneksi','wide soft'),true);
 if(page==='Driver'&&N){const region=main.querySelector('#rideDay');if(region)region.insertAdjacentHTML('afterend',ride49());else add(ride49())}
 if(page==='Kendaraan'&&N)add(petrol49()+section('Riwayat komponen')+(['Ban','Rem','Aki'].map(name=>{const rs=L.lines.filter(r=>biayaBengkel(r.t)&&key_(r.t.note+' '+r.t.cat).split(/[^a-z]+/).includes(name.toLowerCase()));return card('<b>'+name+'</b>'+muted('Sebutkan nama komponen pada catatan bengkel.')+rs.slice().reverse().map(r=>row(r.t)).join(''))}).join('')));
 if(page==='Keluarga')add(btn('shop49','Belanja & permintaan bersama','wide primary')+btn('emergency49','Target dana darurat','soft wide'),true);
 if(page==='Kalender'){
 const day=day43||today(),history=L.lines.filter(r=>r.t.at>=ago(29)&&r.t.at.slice(0,10)<=today()&&!r.t.bill);
 const v=stats(history),fixed=sum_(billList().filter(t=>t.left===days(day)).map(t=>t.sisa));
 add(btn('plan49','Proyeksi akhir bulan','wide soft')+(day>=today()?card(muted('Estimasi '+day+' · rata-rata 30 hari di luar tagihan')+line43('Masuk',rp(Math.round(v.inc/30)))+line43('Keluar + sisa tagihan terjadwal',rp(Math.round(v.out/30)+fixed))):''),true)
 }
 if(page==='Riwayat')add(btn('batch49','Catat beberapa pengeluaran','soft wide'),true);
 if(page==='Laporan')add(reports49());
 if(page==='Perangkat'||page==='Backup')add(btn('devices49','Sesi, diagnostik'+(N?' & cadangan':''),'wide primary'),true);
 const last=transfers49().at(-1)?.t;
 if(!N&&last&&pref('received49')!==last.id){
  if(pref('received49')&&last.type==='Masuk'&&transfers49().some(r=>r.t.id===pref('received49')))notify('Uang belanja diterima · '+rp(last.amount));
  pref('received49',last.id)
 }
}
for(const ev of ['online','offline'])window.addEventListener(ev,status49);
let touch49;
document.addEventListener('touchstart',e=>{
 const t=e.touches[0];touch49=data&&!modal.open&&t&&e.target.closest('main')?{x:t.clientX,y:t.clientY,top:scrollY,action:e.target.closest('[data-a]')?.dataset.a}:null
},{passive:true});
document.addEventListener('touchend',e=>{
 const b=touch49,t=e.changedTouches[0];touch49=null;
 if(!b||!data||modal.open||busy||!t)return;
 const dx=t.clientX-b.x,dy=t.clientY-b.y;
 if(b.top===0&&dy>105&&Math.abs(dx)<45&&navigator.onLine)return perform(refresh);
 if(page==='Riwayat'&&b.action?.startsWith('detail:')&&Math.abs(dx)>85&&Math.abs(dy)<38){
  const id=b.action.split(':')[1],r=data.rows.find(z=>z.id===id);
  if(r&&!r.pair)perform(()=>clickAction((dx>0?'edit:':'delete:')+id))
 }
},{passive:true})



// DompetKu 5.6
const labels56={pos:'Pos keuangan',aset:'Aset & investasi',rutin:'Transaksi rutin',simulasi:'Kalkulator cicilan',barang:'Belanja keluarga',agenda:'Agenda bersama',tugas:'Tugas rumah',jurnal:'Jurnal keluarga',impian:'Impian keluarga',dokumen:'Dokumen penting',nota:'Riwayat belanja'};
const shared56=k=>['barang','nota','agenda','tugas','jurnal','impian','dokumen'].includes(k);
const store56=k=>data.studio56?.[shared56(k)?'club':'mine']||{v:0,items:[]};
const list56=k=>store56(k).items.filter(i=>i.kind===k&&!decodeFleet(i));
const line56=(a,b)=>line43(a,typeof b==='number'?rp(b):b);
const total56=items=>sum_(items.map(t=>t.amount));
const nice56=m=>new Date(m+'-01T00:00:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
const due56=(t,m=month_())=>m+'-'+String(Math.min(t.day,new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate())).padStart(2,'0');
let focus56=[],offset56=0,map56='Keluar',year56=0;
const walletSet56=()=>focus56.length?focus56:W.map((_,i)=>i);
function groups56(){
 return [['Utama',['Beranda','Keuangan',...(N?['Driver']:[]),'Kalender','Keluarga']],['Keuangan',['Riwayat','Anggaran','Pos','Tagihan','Rutin','Tabungan','Utang','Aset','Kalkulator','Laporan','Favorit']],['Keluarga Kita',['Belanja','Agenda','Tugas','Jurnal','Impian','Dokumen','Kendaraan']],['Catatan',actions()],['Kelola',[...(N?['Rencana','Rekonsiliasi','Backup']:[]),'Aktivitas','Perangkat','Pengaturan']]]
}
const mapKinds56={Pos:'pos',Rutin:'rutin',Aset:'aset',Kalkulator:'simulasi',Belanja:'barang',Agenda:'agenda',Tugas:'tugas',Jurnal:'jurnal',Impian:'impian',Dokumen:'dokumen'};
const route56=()=>Object.fromEntries(Object.entries(mapKinds56).map(([p,k])=>[p,()=>collection56(k)]));
const pretty56=p=>labels56[mapKinds56[p]]||({Keluarga:'Keluarga Kita',Keuangan:'Ringkasan',Kirim:'Transfer ke Istri',Rutin:'Transaksi rutin',Lainnya:'Semua fitur'}[p]||labels[p]||p);
function menu56(){
 return groups56().map(([h,items])=>'<details class="section56" '+(items.includes(page)||h==='Utama'?'open':'')+'><summary>'+E(h)+'</summary>'+items.map(p=>nav(p,true)).join('')+'</details>').join('')
}
function finder56(query=''){
 const term=key_(query),matches=new Set();
 return groups56().map(([h,items])=>{
  const result=items.filter(p=>!matches.has(p)&&key_(h+' '+pretty56(p)+' '+p).includes(term));
  result.forEach(p=>matches.add(p));
  return result.length?section(h)+'<div class="two">'+result.map(p=>nav(p,true)).join('')+'</div>':''
 }).join('')||blank('Tidak ada fitur yang cocok.')
}
function find56(){
 openForm('Cari fitur','<input id="search56" type="search" placeholder="Coba ketik belanja, pos, tagihan…" aria-label="Cari fitur"><div id="matches56">'+finder56()+'</div>');
 $('search56').oninput=e=>$('matches56').innerHTML=finder56(e.target.value);$('search56').focus()
}
function tabs56(){return N?['Beranda','Keuangan','Driver','Kalender','Lainnya']:['Beranda','Keuangan','Lainnya']}
function range56(){
 const set=walletSet56();
 return {set,bal:sum_(set.map(w=>L.bal[w])),saved:sum_(set.map(w=>data.allocated[w])),pos:total56(list56('pos').filter(t=>set.includes(t.w))),planned:total56(list56('rutin').filter(t=>t.flow==='Keluar'&&set.includes(t.w)&&t.paid!==month_()&&t.first<=month_()))}
}
function summary56(){
 const {set,bal,saved,pos,planned}=range56(),due=sum_(billList().filter(b=>!b.paid).map(b=>b.sisa)),reserve=opts49().reserve||0;
 const net=bal-saved-pos-planned-due-reserve;
 return '<div class="workspace56"><div>'+section('Dompet aktif','choose56','Pilih beberapa')+
 card(btn('clear56','Semua dompet · '+W.length,focus56.length?'wide soft':'wide primary')+W.map((w,i)=>btn('pick56:'+i,'<span>'+E(w)+'</span><strong>'+rp(L.bal[i])+'</strong>','wallet56 '+(set.includes(i)?'marked56':''))).join(''))+
 card(line56('Saldo aktif',bal)+line56('Tabungan',saved)+line56('Pos',pos)+line56('Rutin tersisa',planned)+line56('Tagihan bersama',due)+line56('Dana khusus',reserve)+'<div class="free56">'+muted(net<0?'Kekurangan':'Uang bebas')+'<h2>'+rp(Math.abs(net))+'</h2></div>'+muted('Tagihan dan dana khusus dihitung penuh. Pisahkan komitmen agar tidak dicadangkan dua kali.'))+
 '</div><div>'+heat56()+'</div></div>'+section('Kelola keuangan')+'<div class="four">'+groups56()[1][1].map(p=>nav(p,true)).join('')+'</div>'
}
function choose56(){
 const set=walletSet56();
 openForm('Pilih dompet',W.map((w,i)=>'<label class="row"><input name="w'+i+'" type="checkbox" '+(set.includes(i)?'checked':'')+'>'+E(w)+'</label>').join(''),q=>{
  const selected=W.map((w,i)=>i).filter(i=>q['w'+i]);ok_(selected.length,'Pilih minimal satu dompet.');
  focus56=selected.length===6?[]:selected;closeModal();render()
 },'Terapkan')
}
function heatRows56(m,mode){
 const set=walletSet56();
 return L.lines.filter(r=>r.t.at.startsWith(m)&&(mode==='Driver'?N&&r.t.type==='Order':mode==='Keluar'?r.out&&set.includes(r.t.w):r.inc&&r.delta.some((v,i)=>v>0&&set.includes(i))))
}
function heat56(){
 const m=month49(offset56),start=new Date(m+'-01T00:00Z'),end=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate(),sums=Array(end).fill(0);
 for(const r of heatRows56(m,map56))sums[+r.t.at.slice(8,10)-1]+=map56==='Keluar'?r.out:r.inc;
 const max=Math.max(...sums),sum=sum_(sums);
 const short=n=>mask?'••':n>=1e6?(n/1e6).toFixed(1).replace('.0','')+'jt':n>=1000?Math.round(n/100)/10+'rb':String(n);
 const planned=list56('rutin').filter(t=>m>=t.first&&t.paid!==m&&t.paid<m&&walletSet56().includes(t.w)).map(t=>due56(t,m));
 const dates=sums.map((n,i)=>{
  const d=m+'-'+String(i+1).padStart(2,'0'),level=n?Math.ceil(4*n/max):0;
  return btn('date56:'+d,'<b>'+(i+1)+(planned.includes(d)?' •':'')+'</b><small>'+(n?short(n):'')+'</small>','shade56 l'+level+(d===today()?' now56':''),d+' '+rp(n))
 }).join('');
 return section('Kalender '+(map56==='Driver'?'fee & tip':'arus kas'))+card('<div class="between">'+btn('move56:1','‹','round','Sebelumnya')+'<b>'+nice56(m)+'</b>'+btn('move56:-1','›','round','Berikutnya')+'</div><div class="group">'+['Keluar','Masuk',...(N?['Driver']:[])].map(t=>btn('map56:'+t,t,'chip '+(map56===t?'primary':'soft'))).join('')+'</div>'+
 '<div class="two gridSummary56">'+line56('Total',sum)+line56('Puncak',max)+'</div><div class="grid56 '+(map56==='Keluar'?'expense56':'')+'">'+['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(muted).join('')+'<span></span>'.repeat((start.getUTCDay()+6)%7)+dates+'</div>'+muted('Warna lebih pekat berarti nominal lebih besar. • Jadwal rutin. Ketuk tanggal untuk melihat rincian.')+
 (map56==='Driver'?muted('Semua order, sebelum biaya operasional.'):btn('choose56','Filter dompet · '+walletSet56().length,'link')))
}
function day56(d){
 const rows=heatRows56(d,map56),events=[...list56('agenda'),...list56('tugas')].filter(t=>t.date===d);
 openForm(dateText(d,true),events.map(t=>line56(labels56[t.kind],t.name)).join('')+list56('rutin').filter(t=>t.first<=d.slice(0,7)&&due56(t,d.slice(0,7))===d).map(t=>line56(t.name,t.amount)).join('')+(rows.map(r=>row(r.t)).join('')||muted('Tidak ada transaksi sesuai filter.'))+(d<=today()?btn('note56:'+d,'Catat pada tanggal ini','primary wide'):'')+btn('agenda56:'+d,'Tambah agenda','soft wide'))
}
function loan56(q){
 const r=q.rate/120000,n=q.months,a=q.amount;
 ok_(a>0&&n>0&&n<=600&&r>=0&&r<=1,'Periksa nominal, tenor, dan bunga tahunan.');
 const due=r===0?a/n:q.group==='Flat'?a/n+a*r:a*r/(1-Math.pow(1+r,-n));
 return line56('Per bulan',Math.round(due))+line56('Total bunga',Math.round(due*n-a))+line56('Total cicilan',Math.round(due*n))
}
function group56(k){
 return {aset:['Emas','Kendaraan','Rumah','Tanah','Deposito','Investasi','Lainnya'],tugas:['Bersama',...data.names],agenda:['Keluarga','Kencan','Momen','Sekolah','Kesehatan'],simulasi:['Flat','Anuitas']}[k]
}
function editor56(k,t={},initial=''){
 const mode=t.id?'Edit':'Tambah',v=store56(k).v,req=rand(),group=group56(k);
 let h=field('name','Nama',t.name||'','text','required maxlength="64"');
 if(group)h+=select('group',k==='tugas'?'Penanggung jawab':'Jenis',group,t.group);
 if(k==='barang')h+=field('group','Kelompok',t.group||'Dapur','text','required maxlength="32"')+'<label class="row"><input type="checkbox" name="repeat" '+(t.repeat?'checked':'')+'>Kebutuhan rutin</label>';
 if(['pos','aset','barang','impian','rutin','simulasi'].includes(k))h+=number('amount',({aset:'Nilai terkini',impian:'Target',simulasi:'Pokok pinjaman',barang:'Subtotal barang'})[k]||'Nominal (Rp)',t.amount??'',k==='barang'?0:1);
 if(['pos','rutin'].includes(k))h+=wallet('w','Dompet',t.w);
 if(k==='pos')h+=muted('Alokasi di dalam saldo. Jangan masukkan dana yang sudah ada di Tabungan atau Tagihan.');
 if(['agenda','tugas','impian','jurnal'].includes(k))h+=field('date','Tanggal',t.date||initial||today(),'date');
 if(['dokumen','agenda','tugas','jurnal','impian'].includes(k))h+=field('note',k==='dokumen'?'Tautan Google Drive atau Docs':'Catatan bersama',t.note||'',k==='dokumen'?'url':'text','maxlength="450"');
 if(k==='simulasi')h+=number('months','Tenor (bulan)',t.months||12,1)+field('rate','Bunga per tahun (%)',(t.rate||0)/100,'number','min="0" max="1000" required step="0.01"')+'<div id="calc56"></div>'+muted('Estimasi tanpa biaya tambahan. Simulasi tidak menambah utang.');
 if(k==='rutin')h+=select('flow','Arus',['Keluar','Masuk'],t.flow)+number('day','Tanggal bulanan (1–31)',t.day||1,1)+select('mode','Pencatatan',['Pengingat','Konfirmasi','Otomatis'],t.mode)+muted('Tanggal 29–31 menyesuaikan akhir bulan. Otomatis diperiksa sekitar pukul 06.00 WIB, termasuk jadwal bulan ini yang sudah jatuh tempo. Tidak mengirim uang.')+'<label class="row"><input type="checkbox" name="agree">Saya setuju pencatatan otomatis. Jadwal ini belum ada di Tagihan.</label>';
 openForm(mode+' · '+labels56[k],h,async q=>{
  if(k==='simulasi'){q.rate=Math.round(q.rate*100);loan56(q)}
  if(k==='rutin'){ok_(q.day<=31,'Maksimum tanggal 31.');ok_(q.mode!=='Otomatis'||q.agree,'Centang persetujuan untuk mode otomatis.')}
  await write56(k,'put',{...q,id:t.id,req,v})
 });
 if(k==='simulasi'){
  const show=()=>{const q=values($('editor'));q.rate=Math.round(q.rate*100);try{$('calc56').innerHTML=loan56(q)}catch{$('calc56').textContent='Lengkapi angka untuk melihat simulasi.'}};
  $('editor').addEventListener('input',show);show()
 }
}
async function write56(kind,op,q){
 const session=token;
 const state=await rpc('api',session,{action:'studio56',kind,op,v:store56(kind).v,req:rand(),...q});
 if(!data||token!==session)return;
 data.studio56=state;closeModal();render();
 if(op==='checkout'||op==='run'){await refresh();notify('Tercatat di jurnal.')}else notify('Tersimpan.')
}


function routine56(t){
 const paid=t.paid===month_(),due=due56(t),late=due<=today();
 return line56(t.flow+' · '+W[t.w],t.amount)+muted(t.mode+' · '+due+' · '+(paid?'Tercatat':t.failed===month_()?'Gagal otomatis, periksa saldo':late?'Jatuh tempo':'Terjadwal'))+(!paid&&late?btn('run56:'+t.id,'Catat sekarang','primary wide'):'')
}
function item56(t){
 const k=t.kind,acts=':'+k+':'+t.id;
 let h='<div class="between"><b>'+E(t.name)+'</b>'+(t.amount!=null&&k!=='rutin'?'<strong>'+rp(t.amount)+'</strong>':'')+'</div>';
 h+=muted([t.group,t.date,t.repeat?'Rutin':'',t.author?data.names[t.author==='nurul'?0:1]:''].filter(Boolean).join(' · '));
 if(k==='rutin')h+=routine56(t);
 if(k==='pos')h+=muted(W[t.w]);
 if(k==='aset')h+=muted(t.history.map(x=>x.m+' '+rp(x.n)).join(' · '));
 if(k==='simulasi')h+=muted(t.months+' bulan · '+t.rate/100+'% per tahun')+loan56(t);
 if(k==='dokumen'&&/^https:\/\/(drive|docs)\.google\.com\//i.test(t.note))h+='<a rel="noreferrer noopener" href="'+E(t.note)+'" target="_blank">Buka dokumen ↗</a>';
 else if(t.note)h+='<p>'+E(t.note)+'</p>';
 return card(h+'<div class="group">'+(['tugas','barang'].includes(k)?btn('check56'+acts,t.done?'✓ Selesai':'Tandai selesai',t.done?'primary':'soft'):'')+(k!=='nota'?btn('edit56'+acts,'Edit','soft'):'')+btn('delete56'+acts,k==='nota'?'Hapus ringkasan':'Hapus','link')+'</div>')
}
function collection56(k){
 if(!data.studio56)return card(muted('Data tambahan belum tersedia. Muat ulang untuk mencoba lagi.')+btn('reload','Muat ulang','soft'));
 const items=list56(k),a=items.slice().reverse(),count=items.length;
 let h=section(labels56[k],'edit56:'+k,'+ Tambah')+muted(shared56(k)?'Bersama · terlihat oleh kedua profil':'Pribadi · hanya untuk profil ini');
 if(k==='barang'){
  const chosen=items.filter(t=>t.done),groups=[...new Set(items.map(t=>t.group))].sort();
  return h+card(line56('Estimasi semua',total56(items))+line56('Diambil · '+chosen.length+' dari '+count,total56(chosen))+
  btn('scan56','Pindai struk','soft wide')+(chosen.length?btn('checkout56','Selesaikan belanja','primary wide'):'')+btn('shop49','Daftar lama & permintaan uang','link'))+
  (groups.map(g=>section(g)+items.filter(t=>t.group===g).map(item56).join('')).join('')||blank('Tambahkan barang dan kelompoknya.'))+
  section('Riwayat belanja')+muted('Nilai saat belanja diselesaikan. Perubahan transaksi selanjutnya ada di Riwayat.')+list56('nota').slice().reverse().map(item56).join('')
 }
 if(k==='aset'){
  const assets=total56(items),net=assets+L.total+sum_(extra().debts.map(d=>(d.kind==='Utang'?-1:1)*left43(d)));
  h+=card(line56('Aset di luar dompet',assets)+line56('Kekayaan bersih',net)+muted('Saldo dan aset ditambah piutang, dikurangi utang. Jangan hitung saldo dompet sebagai aset lagi.'))+trail56(items)
 }
 if(k==='pos')h+=card(W.map((w,i)=>{const p=total56(items.filter(t=>t.w===i)),free=L.bal[i]-p-data.allocated[i];return line56(w+' · sisa',free)+(free<0&&p?muted('Tinjau alokasi pos'): '')}).join(''));
 if(k==='rutin')h+=card(line56('Keluar belum tercatat',total56(items.filter(t=>t.flow==='Keluar'&&t.paid!==month_())))+line56('Masuk belum tercatat',total56(items.filter(t=>t.flow==='Masuk'&&t.paid!==month_())))+muted('Pengingat tidak otomatis dicatat. Pilih Catat sekarang saat sudah terjadi.'));
 if(['agenda','tugas','impian'].includes(k))a.sort((x,y)=>Number(!!x.done)-Number(!!y.done)||x.date.localeCompare(y.date));
 if(k==='dokumen')h+=muted('Hanya tautan yang dibagikan. Izin file diatur oleh pemilik melalui Google Drive.');
 if(k==='jurnal')h+=muted('Refleksi bulan ini · Apa yang ingin kita capai bersama?');
 return h+'<div class="two cards56">'+a.map(item56).join('')+'</div>'+(!count?blank('Belum ada catatan. Gunakan + Tambah.'):'')
}
function trail56(assets){
 const cur=month_(),debts=extra().debts;
 const hist=Array.from({length:6},(_,j)=>{
  const m=month49(5-j),last=L.lines.filter(r=>r.t.at.slice(0,7)<=m).at(-1);
  const base=sum_(last?last.after:data.open);
  const value=sum_(assets.map(t=>t.history.filter(x=>x.m<=m).at(-1)?.n||0));
  const loan=sum_(debts.map(d=>(d.kind==='Utang'?-1:1)*(d.amount-sum_(d.payments.filter(x=>(x.at||cur).slice(0,7)<=m).map(x=>x.amount)))));
  return {m,n:base+value+loan}
 });
 const max=Math.max(1,...hist.map(x=>Math.abs(x.n)));
 return section('Estimasi kekayaan · 6 bulan')+card(hist.map(x=>line56(nice56(x.m),x.n)+bar(Math.abs(x.n),max,x.n<0?1:2)).join('')+muted('Estimasi dari catatan yang masih ada. Pokok utang tanpa tanggal mulai dianggap ada sejak awal grafik.'))
}
function yearly56(){
 const y=Number(today().slice(0,4))-year56,months=Array.from({length:12},(_,i)=>y+'-'+String(i+1).padStart(2,'0')),rows=L.lines.filter(r=>r.t.at.startsWith(y+'-')&&selected56(r)),d=stats(rows);
 return section('Laporan tahunan')+card('<div class="between">'+btn('year56:1','‹','round','Tahun sebelumnya')+'<b>'+y+'</b>'+btn('year56:-1','›','round','Tahun berikutnya')+'</div>'+line56('Masuk',d.inc)+line56('Keluar',d.out)+line56('Surplus',d.inc-d.out)+muted('Bulan · masuk / keluar')+months.map(m=>{const a=stats(rows.filter(r=>r.t.at.startsWith(m)));return btn('annual56:'+m,'<span>'+nice56(m)+'</span><b>'+rp(a.inc)+' / '+rp(a.out)+'</b>','wallet56')}).join('')+btn('excel56','Ekspor tahunan · CSV Excel','wide soft'))
}
function annualFile56(){
 ok_(!mask,'Tampilkan saldo sebelum mengekspor.');
 const y=Number(today().slice(0,4))-year56;
 const rows=[['Waktu WIB','Kategori','Dompet','Masuk','Keluar','Order','Catatan'],...L.lines.filter(r=>r.t.at.startsWith(y+'-')&&selected56(r)).map(({t,inc,out})=>[t.at,t.cat,W[t.w],inc,out,t.count||0,t.note])];
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='DompetKu-'+y+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function driver56(){
 const m=month_(),rows=rows49(),d=stats(rows),groups=new Map();
 for(const r of rows){
  if(!r.net&&r.t.type!=='Order')continue;
  const day=r.t.at.slice(0,10),g=groups.get(day)||{net:0,count:0};g.net+=r.net;g.count+=r.t.count||0;groups.set(day,g)
 }
 const sorted=[...groups].sort((a,b)=>b[1].net-a[1].net),n=sorted.filter(x=>x[1].count).length;
 return section('Evaluasi · '+nice56(m))+card(line56('Bersih tercatat',d.net)+line56('Rata-rata per hari narik',n?rp(Math.round(d.net/n)):'—')+line56('Bersih per order',d.count?rp(Math.round(d.net/d.count)):'—')+muted('Berdasarkan transaksi operasional. Biaya perawatan dan proyeksi BBM tidak dikurangkan.')+sorted.slice(0,5).map(([day,a])=>btn('ride56:'+day,E(dateText(day))+' · '+a.count+' order <b>'+rp(a.net)+'</b>','wallet56')).join('')+btn('order56','Riwayat order bulan ini','wide soft')+btn('mapRide56','Kalender pendapatan','wide soft'))
}
function scan56(){
 openForm('Pindai struk','<input id="receipt56" aria-label="Foto struk" type="file" accept="image/*" capture="environment"><canvas style="width:100%;max-height:240px;object-fit:contain" id="canvas56"></canvas>'+muted('Foto diproses di perangkat. Periksa angka sebelum mencatat. Jika kamera tidak membaca struk, ketik atau tempel teksnya.')+'<div id="msg56" role="status"></div><textarea id="ocr56" placeholder="Teks struk atau total"></textarea>'+number('amount','Total yang diperiksa','',1)+muted('Barang yang dicentang akan diselesaikan. Tanpa pilihan barang, formulir pengeluaran akan dibuka.'),q=>checkout56(q.amount),'Periksa pembayaran');
 const area=$('ocr56'),msg=$('msg56'),input=$('receipt56'),canvas=$('canvas56'),amount=$('editor').elements.amount;
 area.oninput=()=>{const n=parse56(area.value);amount.value=n||''};
 input.onchange=async()=>{
  const file=input.files[0];if(!file)return;
  amount.value='';area.value='';msg.textContent='Membaca foto…';
  try{
   const pic=await createImageBitmap(file),scale=Math.min(1,1500/Math.max(pic.width,pic.height));
   canvas.width=Math.round(pic.width*scale);canvas.height=Math.round(pic.height*scale);
   canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);pic.close();
   if(window.TextDetector){
    const hits=await Promise.resolve().then(()=>new TextDetector().detect(canvas)).catch(()=>[]);
    area.value=hits.map(t=>t.rawValue).join('\n')
   }
   if(!parse56(area.value))area.value=digits56(canvas).join('\n');
   area.oninput();msg.textContent=amount.value?'Periksa hasil. Nilai yang terbaca bisa keliru.':'Angka belum terbaca. Ketik total dari foto.'
  }catch{msg.textContent='Tidak bisa membaca foto ini. Silakan ketik total.'}
 }
}
function parse56(s){
 const rows=s.split(/\r?\n/),read=t=>Number((t.replace(/(?:[.,]00)\s*$/,'').match(/\d[\d.,]*/g)||[]).at(-1)?.replace(/\D/g,'')||0);
 const hit=rows.find(t=>/\b(?:grand\s*)?total\b/i.test(t)&&!/(sub|item|diskon)/i.test(t));
 return read(hit||'')||Math.max(0,...rows.filter(t=>!/(tunai|cash|kembali|tanggal|struk|hp|telp)/i.test(t)).map(read).filter(x=>x<=999999999))
}
function checkout56(n){
 const selected=list56('barang').filter(t=>t.done);
 if(!selected.length)return transaction('Keluar',{cat:'Belanja dapur',amount:n,note:'Belanja dari struk'});
 const v=store56('barang').v,req=rand();
 openForm('Konfirmasi belanja',muted(selected.map(t=>t.name).join(', '))+wallet('w','Dompet pembayaran')+number('amount','Nominal dibayar',n||total56(selected),1)+muted('Satu pengeluaran di buku ini. Barang rutin tetap tersedia untuk belanja berikutnya.'),q=>write56('barang','checkout',{...q,v,req,confirmed:true}),'Catat pengeluaran')
}
async function action56(k,x,y){
 document.body.classList.remove('open');
 const t=list56(x).find(i=>i.id===y);
 switch(k){
 case 'fleet56':return fleetForm(x);
 case 'dropCar56':if(fleet().some(t=>t.id===x)&&confirm('Hapus kendaraan tambahan ini dari kedua profil? Riwayat transaksi tetap tersimpan.'))return write56('jurnal','delete',{id:x});return;
 case 'find56':return find56();
 case 'clear56':focus56=[];break;
 case 'pick56':focus56=[+x];break;
 case 'choose56':return choose56();
 case 'move56':offset56=Math.max(-12,Math.min(120,offset56+Number(x)));break;
 case 'map56':map56=N||x!=='Driver'?x:'Keluar';break;
 case 'date56':return day56(x);
 case 'note56':return transaction(map56==='Driver'&&N?'Order':map56,{at:x+'T'+stamp_().slice(11)});
 case 'agenda56':return editor56('agenda',{},x);
 case 'edit56':return editor56(x,t);
 case 'check56':return write56(x,'check',{id:y});
 case 'delete56':if(confirm('Hapus catatan ini? Transaksi jurnal tetap utuh.'))return write56(x,'delete',{id:y});return;
 case 'run56':if(confirm('Catat satu transaksi bulan ini? Pastikan belum dicatat manual.'))return write56('rutin','run',{id:x,confirmed:true});return;
 case 'scan56':return scan56();
 case 'checkout56':return checkout56();
 case 'year56':year56=Math.max(0,Math.min(120,year56+Number(x)));break;
 case 'annual56':return lineList49(nice56(x),L.lines.filter(r=>r.t.at.startsWith(x)&&selected56(r)));
 case 'excel56':return annualFile56();
 case 'ride56':if(N)lineList49(dateText(x),L.lines.filter(r=>r.t.at.startsWith(x)&&(r.net||r.t.type==='Order')));return;
 case 'order56':if(N)lineList49('Order bulan ini',rows49().filter(r=>r.t.type==='Order'));return;
 case 'mapRide56':if(N){map56='Driver';offset56=0;page='Kalender';window.scrollTo(0,0)}break;
 }
 render()
}


// Pembaca angka struk lokal untuk browser tanpa TextDetector.
function digits56(canvas){
 function maskOf(c){
  const w=c.width,h=c.height,rgba=c.getContext('2d').getImageData(0,0,w,h).data,values=new Uint8Array(w*h),hist=new Uint32Array(256);
  let sum=0;for(let i=0;i<values.length;i++){const n=(rgba[4*i]+rgba[4*i+1]+rgba[4*i+2])/3|0;values[i]=n;hist[n]++;sum+=n}
  let left=0,part=0,best=0,cut=128;
  for(let n=0;n<256;n++){left+=hist[n];part+=n*hist[n];const right=w*h-left;if(!left||!right)continue;const score=left*right*(part/left-(sum-part)/right)**2;if(score>best){best=score;cut=n}}
  return (x,y)=>values[y*w+x]<=cut
 }
 function glyph(pixel,x,y,w,h){
  let l=x+w,r=x,u=y+h,b=y;
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)if(pixel(i,j)){l=Math.min(l,i);r=Math.max(r,i);u=Math.min(u,j);b=Math.max(b,j)}
  const bits=[];for(let j=0;j<20;j++)for(let i=0;i<12;i++)bits.push(+pixel(l+Math.floor((i+.5)*(r-l+1)/12),u+Math.floor((j+.5)*(b-u+1)/20)));
  return {bits,h:b-u+1}
 }
 const ref=document.createElement('canvas');ref.width=54;ref.height=64;
 const ctx=ref.getContext('2d'),set=[];
 for(const font of ['Arial','monospace','Verdana','Segoe UI','Courier New'])for(const style of ['normal','bold'])for(let d=0;d<10;d++){
  ctx.fillStyle='white';ctx.fillRect(0,0,54,64);ctx.fillStyle='black';ctx.font=style+' 44px '+font;ctx.fillText(String(d),6,50);set.push({d,...glyph(maskOf(ref),0,0,54,64)})
 }
 const w=canvas.width,h=canvas.height,pixel=maskOf(canvas);
 function runs(n,hit){let start=-1;const out=[];for(let i=0;i<=n;i++)if(i<n&&hit(i)){if(start<0)start=i}else if(start>=0){out.push([start,i-start]);start=-1}return out}
 const bands=runs(h,y=>{for(let x=0;x<w;x++)if(pixel(x,y))return true;return false}),found=[];
 for(const [y,height] of bands.slice(-100)){
  if(height<8||height>180)continue;
  let digits='',prev=0;
  const parts=runs(w,x=>{for(let j=y;j<y+height;j++)if(pixel(x,j))return true;return false});
  for(const [x,width] of parts.slice(-26)){
   if(x-prev>height*.62)digits+=' ';prev=x+width;
   const a=glyph(pixel,x,y,width,height);
   if(a.h<.4*height)continue;
   if(width>height*1.12){digits+=' ';continue}
   let best=64,val=' ';
   for(const t of set){let err=0;for(let j=0;j<240&&err<best;j++)if(t.bits[j]!==a.bits[j])err++;if(err<best){best=err;val=t.d}}
   digits+=val
  }
  const number=digits.trim().split(/\s+/).at(-1);if(/^\d{3,9}$/.test(number))found.push(number)
 }
 return found
}



function render(){
  if(![...Object.keys(mapKinds56),"Keuangan","Lainnya",...tabs(),...features,...extraPages,'Pengaturan',...(N?['Backup','Rekonsiliasi']:[])].includes(page))page='Beranda';
  document.body.className='inside'+(dark?' dark':'');
  const priorScroll=document.querySelector('aside')?.scrollTop||0;
  const side='<aside><div class="row"><span class="logo">'+icon('Dompet')+'</span><strong>DompetKu 5.6.1</strong></div>'+
    btn('find56','Cari fitur…','find56')+menu56()+btn('reload',icon('Riwayat')+'Muat ulang')+btn('logout',icon('out')+'Ganti nama / keluar','danger')+'</aside>';
  shell.innerHTML='<div id="shade" data-a="drawer"></div>'+side+'<div id="app"><header><div id="menu">'+btn('drawer',icon('menu'),'round','Menu')+'</div><div class="fill"><h1>'+E(pretty56(page))+'</h1>'+muted(dateText(today())+' · WIB'+(DEMO?' · Demo':''))+'</div>'+
    btn('find56','⌕','round','Cari fitur')+btn('mask',icon(mask?'hide':'eye'),'round','Samarkan saldo')+btn('theme',icon(dark?'sun':'moon'),'round','Ganti tema')+'</header><main id="content"></main></div>'+
    '<nav>'+tabs56().map(x=>nav(x)).join('')+'</nav>'+btn('add',icon('plus'),'fab','Catat transaksi');
  const pages={...route56(),Keuangan:summary56,Lainnya:()=>btn('find56','Cari fitur…','soft wide')+finder56(),Keluarga:()=>section('Keluarga Kita')+'<div class="four">'+groups56()[2][1].map(p=>nav(p,true)).join("")+'</div>'+family(),Kalender:()=>heat56()+calendar(),Utang:debts,Favorit:favoritePage,Aktivitas:activity,Perangkat:devicePage,Beranda:home,Driver:()=>driver()+driver56(),Rencana:()=>featureCards()+alerts(),Riwayat:historyPage,Laporan:()=>btn('choose56','Dompet · '+(focus56.length?focus56.map(w=>W[w]).join(', '):'Semua'),'soft wide')+muted('Arus, kategori, laporan tahunan dan ekspor mengikuti dompet terpilih. Untuk order lintas dompet, pendapatan dihitung utuh satu kali. Kekayaan dan perbandingan bulanan memakai seluruh buku.')+report()+yearly56(),Anggaran:budget,Tabungan:savings,Kendaraan:()=>vehicle()+garage(),Tagihan:bills,Backup:backup,Rekonsiliasi:reconcile,Pengaturan:settings};
  document.querySelector('aside').scrollTop=priorScroll;
  $('content').innerHTML=(pending(data.p).length?btn('queue43','Antrean offline · '+pending(data.p).length,'soft wide'):'')+pages[page]();pro49()
}
function byDay(){return L.lines.filter(x=>x.t.at.startsWith(today()))}
function stats(lines){
  const get=k=>safeSum(lines.map(r=>r[k]));return {inc:get('inc'),out:get('out'),net:get('net'),count:safeSum(lines.map(r=>r.t.count||0))}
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
  return hero+quick+'<div class="group">'+btn('page:Favorit','Favorit','soft chip')+btn('page:Utang','Utang & piutang','soft chip')+btn('page:Perangkat','Perangkat','soft chip')+'</div>'+'<div class="two section">'+btn('page:Keluarga','Arus kas keluarga','soft')+btn('page:Kalender','Kalender','soft')+'</div>'+section('Fitur utama')+featureCards()+alerts()+extra+insight43()+section('Dompet saya','page:Pengaturan','Atur')+
    '<div class="wallets">'+W.map((w,i)=>'<div class="tile"><div class="row">'+badge('Dompet',i)+'<b>'+w+'</b></div><strong>'+rp(L.bal[i])+'</strong></div>').join('')+'</div>'+
    section('Transaksi terbaru','page:Riwayat')+'<div class="stack">'+(L.lines.slice(-5).reverse().map(x=>row(x.t)).join('')||blank('Belum ada transaksi. Tekan + untuk mencatat.'))+'</div>'
}


const percent=(n,d)=>d?Math.round(n/d*100):0;
function bar(n,d,i=0){return '<div class="bar"><i style="background:'+palette[i]+';width:'+Math.min(100,percent(n,d))+'%"></i></div>'}
function billLeft(x){if(x.paid&&!Number.isSafeInteger(x.paidAmount))return 0;return Math.max(0,x.amount-(Number.isSafeInteger(x.paidAmount)?x.paidAmount:0))}
function billList(){
  const m=month_(),last=new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate();
  return data.s.bill.map(x=>({...x,sisa:billLeft(x),left:Math.min(last,x.day)-Number(today().slice(-2))})).sort((a,b)=>a.left-b.left)
}
const parts={oil:'Ganti oli',service:'Servis',tax:'Pajak',stnk:'STNK'};
function careKm(v){
 const a=[v.km,...(v.ready?[v.oil,v.service]:[])].filter(Number.isSafeInteger);
 return a.length?Math.max(...a):null
}
function decodeFleet(t){
 if(t.kind!=='jurnal'||!t.note?.startsWith('DK-V1:'))return;
 try{
  const v=JSON.parse(t.note.slice(6));
  if(['km','oil','service','oilInt','serviceInt'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)&&v.oilInt&&v.serviceInt&&['tax','stnk'].every(k=>typeof v[k]==='string'&&(!v[k]||/^\d{4}-\d\d-\d\d$/.test(v[k])&&new Date(v[k]).toISOString().startsWith(v[k]))))
   return {...v,name:t.name,id:t.id,ready:true}
 }catch{}
}
function fleet(){return store56('jurnal').items.map(decodeFleet).filter(Boolean)}
function fleetForm(id){
 const t=id?fleet().find(x=>x.id===id):{km:0,oil:0,service:0,oilInt:2000,serviceInt:4000};
 ok_(t&&data.studio56,'Muat ulang data kendaraan.');
 const v=store56('jurnal').v,req=rand();
 let h=muted('Bersama · kilometer kendaraan ini dicatat terpisah dari sesi Driver.')+
 field('name','Nama kendaraan',t.name||'','text','required maxlength="64"')+number('km','Odometer sekarang (km)',t.km);
 for(const k of ['oil','service'])h+='<div class="two">'+number(k,parts[k]+' terakhir (km)',t[k])+number(k+'Int','Interval (km)',t[k+'Int'],1)+'</div>';
 for(const k of ['tax','stnk'])h+=field(k,'Jatuh tempo '+parts[k],t[k]||'','date','');
 openForm(id?'Edit kendaraan':'Tambah kendaraan',h,async ({name,...q})=>{
  name=name.trim();
  ok_(name&&!fleet().some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase()),'Masukkan nama kendaraan yang berbeda.');
  ok_(Math.max(q.oil,q.service)<=q.km,'Odometer sekarang harus mencakup kilometer perawatan terakhir.');
  const note='DK-V1:'+JSON.stringify(q);
  ok_(decodeFleet({kind:'jurnal',note}),'Periksa kilometer, interval dan tanggal.');
  await write56('jurnal','put',{id:id||undefined,name,note,date:today(),v,req})
 })
}
function fleetCards(){
 return section('Kendaraan lain','fleet56','+ Tambah kendaraan')+fleet().map(t=>card('<div class="between"><b>'+E(t.name)+'</b>'+btn('fleet56:'+t.id,'Edit','soft')+'</div>'+muted(t.km+' km')+reminders(t).map(x=>'<div class="info">'+E(x.text)+'</div>').join('')+btn('dropCar56:'+t.id,'Hapus kendaraan','link'))).join('')+section('Kendaraan utama · Driver')
}

function reminders(car){
  const v=car||data.s.vehicle,r=[],km=careKm(v);
  for(const k of Object.keys(parts)){
    const dist=k==='oil'||k==='service';
    if(dist?(!v.ready||km==null):!v[k])continue;
    const n=dist?v[k]+v[k+'Int']-km:days(v[k]);
    r.push({text:parts[k]+' · '+(dist?(n<0?'lewat ':'sisa ')+Math.abs(n).toLocaleString('id-ID')+' km':due(n)),score:n/(dist?200:30)})
  }
  if(!car)for(const t of fleet())for(const z of reminders(t))r.push({...z,text:t.name+' · '+z.text});
  return r.concat(!car||car===data.s.vehicle?componentAlerts():[]).sort((a,b)=>a.score-b.score)
}
function featureCards(){
  const s=data.s,v=s.vehicle,next=billList().find(x=>!x.paid),r=reminders();
  function summary(list,k){
    const t=sum_(list.map(x=>x.amount)),u=sum_(list.map(x=>sum_(x[k]))),b=k==='used',over=b&&list.some(x=>sum_(x.used)>x.amount);
    return '<strong>'+rp(u)+'</strong>'+muted('dari '+rp(t)+' · '+percent(u,t)+'%')+bar(u,t,over?1:b?0:2)+(b?muted('Sisa '+rp(t-u)):'')+(over?'<span class="tag warn">Lewat batas</span>':'')
  }
  const items=[s.budget.length?summary(s.budget,'used'):muted('Atur anggaran'),
    (v.ready||r.length?'<b>'+E(r[0]?.text||'Menunggu odometer')+'</b>':muted('Atur data kendaraan'))+muted('Km acuan utama · '+(careKm(v)??'—')+' km'),
    s.saving.length?summary(s.saving,'parts'):muted('Buat target tabungan'),
    next?'<b>'+E(next.name)+'</b><strong>'+rp(next.sisa)+'</strong>'+muted(due(next.left)+(next.paidAmount?' · sudah dibayar '+rp(next.paidAmount):'')):muted(s.bill.length?'Semua lunas bulan ini':'Tambah tagihan')];
  return '<div class="four">'+features.map((k,i)=>btn('page:'+k,'<span class="between">'+badge(k,i)+icon('next')+'</span><b>'+k+'</b>'+items[i],'feature')).join('')+'</div>'
}
function alerts(){
  let a='';
  const warn=(t,action,label)=>a+='<div class="alert between"><span>'+E(t)+'</span>'+btn(action,label,'link')+'</div>';
  if(N&&L.bal[4]<data.target)warn('ShopeePay '+rp(L.bal[4])+' · saran isi '+rp(topAmount()),'top','Top up');
  for(const x of data.s.budget){
    const n=sum_(x.used);if(n>=.8*x.amount)warn(x.name+' · '+(n>x.amount?'lewat batas, ':'')+percent(n,x.amount)+'% terpakai','page:Anggaran','Lihat')
  }
  billList().filter(x=>!x.paid&&x.left<=7).forEach(x=>warn(x.name+' · '+due(x.left)+' · sisa '+rp(x.sisa),'pay:'+x.id,'Bayar'));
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
  return fleetCards()+card('<div class="between"><div>'+muted('Odometer sesi · '+data.names[0])+ (careKm(v)!==v.km?muted('Acuan perawatan '+careKm(v)+' km · berdasarkan catatan perawatan terbaru. Periksa odometer sesi berikutnya.'):'')+'<strong>'+(v.km??'—')+' km</strong></div>'+btn('manage:vehicle','Atur kendaraan','soft')+'</div>'+reminders(v).map(x=>'<div class="info">'+E(x.text)+'</div>').join(''))+
    section('Catat perawatan')+'<div class="stack">'+Object.keys(parts).map(k=>'<div class="line"><div><b>'+parts[k]+'</b>'+muted(v[k+'Int']?'Terakhir '+v[k]+' km · tiap '+v[k+'Int']+' km':v[k]?dateText(v[k]):'Belum diatur')+'</div>'+btn('care:'+k,'Catat biaya','soft')+'</div>').join('')+'</div>'
}
function bills(){
  return '<input type="search" class="search" id="billSearch" placeholder="Cari tagihan" value="'+E(billing)+'">'+section('Aksi cepat')+'<div class="two">'+btn('manage:bill',icon('plus')+'Tambah tagihan')+btn('new:Keluar',icon('Keluar')+'Catat biaya')+'</div><div id="billRows">'+billRows()+'</div>'
}
function billRows(){
  const list=billList().filter(x=>key_(x.name).includes(key_(billing)));
  return [false,true].map(paid=>section(paid?'Sudah dibayar':'Tagihan mendatang')+'<div class="stack">'+(list.filter(x=>!!x.paid===paid).map(x=>card('<div class="row">'+badge('Tagihan',paid?2:0)+'<div class="fill"><b>'+E(x.name)+'</b>'+muted(paid?'Dibayar '+x.paid:due(x.left)+(x.paidAmount?' · sudah dibayar '+rp(x.paidAmount)+' dari '+rp(x.amount):''))+'</div><b>'+rp(paid?x.amount:x.sisa)+'</b></div><div class="between">'+muted('Setiap tanggal '+x.day+(paid||!x.paidAmount?'':' · sisa tagihan'))+'<div class="group">'+btn('manage:bill:'+x.id,'Edit','link')+(paid?'':btn('pay:'+x.id,'Bayar','soft chip'))+'</div></div>')).join('')||blank('Tidak ada tagihan.'))+'</div>').join('')
}
function metrics(list){return '<div class="two">'+list.map(([k,v,action])=>{
  const content=muted(k)+'<strong>'+E(v)+'</strong>';
  return action?btn(action,content+'<small class="link">Lihat rincian ›</small>','card costLink'):card(content)
}).join('')+'</div>'}
document.title='DompetKu 5.6.1';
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
  const charges=[]; let gross=0,fuel=0,other=0,count=0;
  for(const r of lines){
    if(r.t.type==='Order'){gross+=r.inc;count+=r.t.count}
    if(r.net<0){
      if(r.t.type==='Keluar'&&r.t.driver&&/^(bbm|bensin|pertalite|pertamax|bahan bakar)(\s|$)/i.test(r.t.cat.trim()))fuel-=r.net;
      else {other-=r.net;charges.push(r)}
    }
  }
  const estimate=km!=null&&cfg.price?Math.round(km*cfg.price/cfg.rate):null;
  const cost=fuel||estimate||0;
  return {gross,count,fuel,other,charges,estimate,cost,net:gross-other-cost,cash:gross-other-fuel,estimated:!fuel&&estimate!=null}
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
function driverCharges(start,end){
  if(!N)return;
  let rows=byDay();
  if(start){
    const a=L.lines.findIndex(r=>r.t.id===start&&r.t.type==='Mulai');
    const b=L.lines.findIndex(r=>r.t.id===end&&r.t.start===start);
    if(a<0||b<=a)return openForm('Sesi berubah',muted('Muat ulang halaman Driver.'));
    rows=L.lines.slice(a,b+1)
  }
  const {charges,other}=estimateNet(rows,null,driverConfig());
  const items=charges.reverse().map(({t,net})=>{
    const transfer=t.type==='Transfer';
    const title=transfer?'Admin transfer':t.cat;
    const wallet=transfer?W[t.w]+' → '+W[t.to]:W[t.w];
    return '<div class="card" style="overflow-wrap:anywhere"><div class="between"><b>'+E(title)+'</b><strong>'+rp(-net)+'</strong></div>'+
      muted(wallet+' · '+t.at.replace('T',' ')+' WIB')+(t.note?muted(t.note):'')+
      '<div class="two section">'+btn('detail:'+t.id,'Detail','soft')+(t.pair?'':btn('edit:'+t.id,'Edit','primary'))+'</div></div>'
  }).join('');
  openForm('Biaya lain & admin','<div class="between info">'+muted(start?'Total sesi ini':'Total hari ini')+'<b>'+rp(other)+'</b></div>'+
    (items?muted('Untuk transfer, hanya biaya admin yang dihitung.')+'<div class="stack section">'+items+'</div>':blank('Belum ada biaya lain atau admin.')))
}
function costView(v,km,h,scope=''){
  const unit=(n,d)=>d>0?rp(Math.round(n/d)):'—';
  const fields=[['Pendapatan kotor',rp(v.gross)],['Biaya lain & admin',rp(v.other)],['Jarak',km==null?'—':km+' km'],['Estimasi BBM',km==null?'—':literBBM(km)],['Biaya BBM tercatat',rp(v.fuel)],['Perkiraan biaya BBM',v.estimate==null?'—':rp(v.estimate)],['Bersih per jam',unit(v.net,h)],['Bersih per km',unit(v.net,km)]];
  return metrics(fields.map((item,i)=>i===1?[...item,'driverCharges'+scope]:[...item,'rideRows49:'+scope.slice(1).replace(':','.')+':'+i]))+card('<div class="between">'+muted('Bersih tercatat')+'<b>'+rp(v.cash)+'</b></div>'+muted(v.fuel?'Memakai pembelian BBM operasional. Estimasi tidak dipotong lagi.':v.estimated?'Estimasi BBM hanya mengurangi proyeksi bersih. Saldo tetap.':'Belum ada biaya BBM operasional. Estimasi perlu harga dan odometer lengkap dalam hari yang sama.'))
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
  return splitView(s)+card('<h2>'+rp(v.net)+'</h2>'+muted((v.estimated?'Estimasi bersih':'Bersih sesi')+' · '+v.count+' order · '+clockText(h*36e5))+(s.diff!=null?muted('Selisih tunai '+rp(s.diff)):''))+costView(v,km,h,':'+s.start.id+':'+s.end.id)
}
function cockpit(rows){
  const cfg=driverConfig(),{km,hours}=shiftDay(today()),v=estimateNet(rows,km,cfg),s=L.active;
  const title=s?'Sedang narik':'Driver hari ini';
  const elapsed=s?'<b id="rideClock">'+clockText(Date.now()-sinceWib(s.start.at))+'</b>':'<b>'+clockText(hours*36e5)+'</b>';
  const warn=L.bal[4]<Math.max(0,data.target)?'<div class="alert between"><span>ShopeePay menipis · isi '+rp(topAmount())+'</span>'+btn('top','Top up','link')+'</div>':'';
  return '<div class="hero" id="rideDay" data-minute="'+stamp_()+'" data-day="'+today()+'"><div class="between"><b>'+title+'</b>'+elapsed+'</div><h1>'+rp(v.net)+'</h1>'+muted((v.estimated?'Estimasi bersih hari ini':'Bersih hari ini')+' · '+v.count+' order')+'<div class="two section"><div>'+muted('ShopeePay')+'<b>'+rp(L.bal[4])+'</b></div><div>'+muted('Tunai Driver')+'<b>'+rp(L.bal[1])+'</b></div></div></div>'+warn+
    section('Catat cepat','focus49',opts49().focus?'Mode biasa':'Mode Narik')+'<div class="two">'+btn('rideOrder:COD','Order COD','primary')+btn('rideOrder:Non-COD','Order Non-COD','primary')+'</div><div class="group">'+['Bensin','Makan','Parkir'].map(k=>btn('rideCost:'+k,k,'soft chip')).join('')+'</div>'+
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
function selected56(r){
 if(!focus56.length)return true;
 if(r.out)return focus56.includes(r.t.w);
 return focus56.some(w=>r.delta[w]!==0)
}
function filtered(){
  const start=period==='Harian'?today():period==='7 hari'?ago(6):period==='Bulanan'?month_()+'-01':'';
  return L.lines.filter(r=>r.t.at>=start&&r.t.at.slice(0,10)<=today()&&selected56(r))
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
function category491(r){return r.t.type==='Transfer'?'Biaya admin':r.t.cat}
function ranked491(rows){
  const cats=new Map();
  for(const r of rows)if(r.out){const k=category491(r);cats.set(k,(cats.get(k)||0)+r.out)}
  return [...cats].sort((a,b)=>b[1]-a[1])
}
function report(){
  const rows=filtered(),d=stats(rows),list=ranked491(rows);let at=0;
  const colors=list.map(([,v],i)=>{let a=at;at+=v/d.out*100;return palette[i%6]+' '+a+'% '+at+'%'}).join(',');
  const chips=(a,vs,val)=>'<div class="group">'+vs.map(k=>btn(a+':'+k,k,'chip '+(val===k?'active':''))).join('')+'</div>';
  return chips('period',['Harian','7 hari','Bulanan','Semua'],period)+section(period+' · '+data.name)+metrics([['Masuk',rp(d.inc),'flow49:period:in'],['Keluar',rp(d.out),'flow49:period:out'],['Surplus',rp(d.inc-d.out),'flow49:period:all'],['Kategori terbesar',list[0]?.[0]||'—','top49']])+
    (N?'<div class="section">'+chips('flow',['Masuk','Keluar'],flow)+'</div>'+graph(rows):'')+
    section('Pengeluaran per kategori')+card('<div class="row">'+(N?'<div class="ring" style="background:conic-gradient('+(colors||'#ddd 0% 100%')+')"></div>':'')+'<div class="fill">'+(list.map(([k,v],i)=>'<div class="between"><span><b style="color:'+palette[i%6]+'">●</b> '+E(k)+'</span><b>'+rp(v)+'</b></div>').join('')||'Belum ada pengeluaran.')+'</div></div>')+
    '<div class="two section">'+btn('csv','Ekspor CSV','primary')+btn('print','Cetak / PDF')+'</div>'+insight43()+print43(rows)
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
    if(type!=='Koreksi')html+='<div class="group">'+nominalCepat(type).map(n=>btn('amount:'+n,rp(n),'soft chip')).join('')+'</div>'
  }
  if(move)html+=number('admin','Biaya admin (opsional)',t.admin??0,0,true)+'<div class="info" id="preview"></div>';
  if(type==='Order')html+=number('fee','Fee total',t.fee??0)+'<div class="two">'+number('cash','Tips tunai',t.cash??0)+number('online','Tips online',t.online??0)+'</div>'+number('count','Jumlah order',t.count??1,1);
  if(['Masuk','Keluar'].includes(type))html+=category(type,t.cat??(!special.action&&!t.id?[...L.lines].reverse().find(r=>r.t.type===type&&!r.t.pair&&!r.t.bill&&!biayaBengkel(r.t))?.t.cat:undefined));
  if(!move&&!session&&type!=='Order')html+=wallet('w','Dompet',t.w);
  if(N&&type==='Keluar')html+='<label class="row"><input type="checkbox" name="driver" '+(t.driver?'checked':'')+'> Biaya operasional driver</label>';
  if(session){
    html+=number('km','Odometer (km, opsional)',t.km??'',0,true);
    if(type==='Selesai'){base.start=t.start||L.active?.start.id;html+=number('physical','Tunai fisik (opsional)',t.physical??'',0,true)}
  }
  if(base.action==='care'){
    const part=base.part;
    html+=['oil','service'].includes(part)?number('mark','Odometer saat perawatan',careKm(data.s.vehicle)??''):field('mark','Jatuh tempo berikutnya','','date')
  }
  html+=field('at','Tanggal dan waktu WIB',at,'datetime-local','required step="60"')+
    '<label>'+(type==='Koreksi'?'Alasan wajib':'Catatan')+'<textarea name="note" rows="2" maxlength="440" '+(type==='Koreksi'?'required':'')+'>'+E(t.note)+'</textarea></label>';
  if(t.bill)html+=muted('Jangan hapus penanda #tagihan.');
  const title=cross?'Transfer ke Istri':special.action==='pay'?'Bayar tagihan':special.action==='care'?'Catat perawatan':type+(session?' narik':'');
  openForm((t.id?'Edit · ':'')+title,html,submitter(base));preview();
  if(N&&type==='Keluar'){
    const {cat,driver}=$('editor').elements;
    const syncCost=()=>{
      const care=biayaBengkel({type,cat:cat.value,note:t.note});
      if(care)driver.checked=false;
      driver.disabled=care;
      driver.closest('label').hidden=care;
      driver.closest('label').style.display=care?'none':'';
    };
    if(cat&&driver){cat.addEventListener('input',syncCost);syncCost()}
  }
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
  if(!session&&type!=='Koreksi'){pad49();if(type==='Order'){const pad=modal.querySelector('.pad49'),m=$('editor').elements.mode;const updatePad=()=>{pad.hidden=m.value!=='COD';if(pad.hidden){pad.open=false;const out=pad.querySelector('output');delete out.dataset.expr;out.textContent=''}};m.addEventListener('change',updatePad);updatePad()}}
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
  openForm(t.cat,html+(!t.bill&&!t.pair&&['Masuk','Keluar','Order'].includes(t.type)?btn('reuse:'+id,'Duplikasi transaksi','soft wide'):'')+(!t.bill&&!t.pair&&['Masuk','Keluar','Order'].includes(t.type)?btn('markFav:'+id,extra().favorites.includes(id)?'Hapus dari favorit':'Jadikan favorit','wide soft'):''))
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
    if(kind==='saving')html+=field('due','Tanggal target (opsional)',x.due||'','date','');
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
    btn('page:Perangkat','Aplikasi, kunci dan pengingat','wide soft section')+btn('page:Aktivitas','Aktivitas dan sampah','wide soft section')+btn('prefs','Nama dan saldo awal'+(N?' · target ShopeePay':''),'soft wide section')+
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
function menuAdd(){openForm('Catat transaksi','<div class="two section">'+btn('edit56:tugas','Tambah tugas','soft')+btn('page:Belanja','Belanja','soft')+actions().map(k=>btn('new:'+k,icon(k==='Kirim'?'Transfer':k)+(k==='Kirim'?'Transfer ke Istri':k),'soft')).join('')+'</div>')}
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
  if(k.endsWith('56'))return action56(k,x,y);
  if(k.endsWith('49'))return act49(k,x,y);
  if(k==='drawer'){document.body.classList.toggle('open');return}
  document.body.classList.remove('open');
  const t=data.rows.find(z=>z.id===x);
  switch(k){
    case 'page':page=x;closeModal();render();window.scrollTo(0,0);if(!DEMO&&navigator.onLine)await refresh();break;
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
    case 'amount':$('editor').elements.amount.value=x;$('editor').elements.amount.dispatchEvent(new Event('input',{bubbles:true}));preview();break;
    case 'cat':$('editor').elements.cat.value=$('cats').options[+x].value;$('editor').elements.cat.dispatchEvent(new Event('input'));break;
    case 'driverCharges':driverCharges(x,y);break;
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
      transaction('Keluar',{cat:'Tagihan',note:bill.name,w:bill.w,amount:billLeft(bill)},{action:'pay',bill:x});break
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
    case 'csv':if(!mask||confirm('Samaran saldo aktif, tetapi ekspor CSV berisi nominal asli. Lanjutkan ekspor?'))csv();break;
    case 'print':window.print();break;
    default:await more43(k,x)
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
  if(!navigator.onLine)return;
  if(DEMO||!data||!token||busy||modal.open||document.hidden||document.body.classList.contains('open')||document.activeElement?.tagName==='INPUT')return;
  if(pending(data.p).length&&!syncError)return perform(flush43);
  ping43().catch(()=>{});
  const seq=++epoch;
  try{
    const r=await rpc('api',token,{action:'read',revision:data?.revision||''});
    if(r.unchanged)return;
    if(seq===epoch&&!busy&&!modal.open&&!document.body.classList.contains('open')&&document.activeElement?.tagName!=='INPUT'&&JSON.stringify(data)!==JSON.stringify(r.data))accept(r)
  }catch(e){if(seq===epoch&&e.message.includes('Sesi berakhir'))fail(e)}
}
document.addEventListener('visibilitychange',sync);setInterval(sync,12000);
if(token&&pref('auto43')==='1'&&Date.now()-Number(pref('active43'))>=300000){
  const stale=token;signOut();
  if(navigator.onLine)rpc('api',stale,{action:'logout'}).catch(()=>{})
}
if(token)perform(async()=>{try{await refresh();after43()}catch(e){auth();throw e}});else auth();
