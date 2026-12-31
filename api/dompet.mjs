// Hanya penerus HTTPS. Akses buku dan semua aturan transaksi di Apps Script.
function reply(body,status=200){
  return Response.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'}})
}
export async function POST(request){
  const endpoint=process.env.APPS_SCRIPT_URL||'';
  const error=(message,code)=>reply({ok:false,error:message},code);
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint))
    return error('Backend belum terhubung. Periksa APPS_SCRIPT_URL di Vercel.',503);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return error('Format permintaan tidak sesuai.',415);
  if(request.headers.get('sec-fetch-site')==='cross-site')return error('Asal permintaan ditolak.',403);
  const raw=await request.text();
  if(raw.length>12000)return error('Permintaan terlalu panjang.',413);
  let q;
  try{q=JSON.parse(raw)}catch{return error('Format JSON tidak sah.',400)}
  if(!['api','login'].includes(q?.method)||!Array.isArray(q.args)||q.args.length>4)return error('Operasi tidak dikenal.',400);
  const signal=AbortSignal.timeout(27000);
  try{
    let result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method:q.method,args:q.args}),redirect:'manual',cache:'no-store',signal});
    if([302,303].includes(result.status)){
      const dest=new URL(result.headers.get('location'));
      if(dest.origin!=='https://script.googleusercontent.com')throw Error();
      result=await fetch(dest,{signal,redirect:'error',cache:'no-store'})
    }
    if(!result.ok||!result.headers.get('content-type')?.includes('application/json'))throw Error();
    const envelope=await result.json();
    if(typeof envelope?.ok!=='boolean')throw Error();
    return reply(envelope)
  }catch{
    return error(signal.aborted?'Waktu tunggu habis. Ulangi Simpan di formulir yang sama agar transaksi tidak dobel.':'Koneksi ke Apps Script gagal. Periksa akses anonim dan URL /exec. Jika menyimpan, ulangi di formulir yang sama.',signal.aborted?504:502)
  }
}
