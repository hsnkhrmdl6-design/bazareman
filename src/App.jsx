import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || '';
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const db = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
const fallbackCats = ['وسایل نقلیه','املاک','موبایل و دیجیتال','خانه و آشپزخانه','خدمات','استخدام','مد و پوشاک','سرگرمی'];
const adminSections = [['listings','آگهی‌ها'],['users','کاربران'],['reports','گزارش تخلف'],['shops','فروشگاه‌ها'],['promotions','تبلیغات'],['payments','پرداخت‌ها'],['sms','پیامک‌ها'],['categories','دسته‌بندی‌ها'],['settings','تنظیمات']];
const money = v => v == null || v === '' ? 'توافقی' : Number(v).toLocaleString('fa-IR') + ' تومان';
const messageOf = e => e?.message || 'خطای نامشخص؛ اتصال و تنظیمات پایگاه‌داده را بررسی کنید.';
const toEnglishDigits = value => String(value).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const normalizeIranPhone = value => { let p=toEnglishDigits(value).replace(/[^+0-9]/g,''); if(p.startsWith('09')) p='+98'+p.slice(1); else if(p.startsWith('9') && p.length===10) p='+98'+p; else if(p.startsWith('0098')) p='+'+p.slice(2); return p; };

export default function App() {
  const [session,setSession] = useState(null), [profile,setProfile] = useState(null);
  const [listings,setListings] = useState([]), [categories,setCategories] = useState([]);
  const [provinces,setProvinces] = useState([]), [cities,setCities] = useState([]);
  const [tab,setTab] = useState(() => window.location.hash === '#admin' ? 'admin' : 'home'), [notice,setNotice] = useState('');
  const [authReady,setAuthReady] = useState(false), [profileReady,setProfileReady] = useState(false);
  const [phone,setPhone] = useState(''), [otp,setOtp] = useState(''), [otpSent,setOtpSent] = useState(false);
  const [search,setSearch] = useState(''), [filterCat,setFilterCat] = useState(''), [filterProvince,setFilterProvince] = useState(''), [filterCity,setFilterCity] = useState('');
  const [title,setTitle] = useState(''), [description,setDescription] = useState(''), [price,setPrice] = useState('');
  const [categoryId,setCategoryId] = useState(''), [provinceId,setProvinceId] = useState(''), [cityId,setCityId] = useState('');
  const [photos,setPhotos] = useState([]), [busy,setBusy] = useState(false);

  useEffect(() => {
    if (!db) { setAuthReady(true); setNotice('اتصال پایگاه‌داده تنظیم نشده است؛ ورود، ثبت آگهی و ذخیره اطلاعات تا اتصال Supabase فعال نمی‌شود.'); return; }
    db.auth.getSession().then(({data,error}) => { if(error) setNotice(messageOf(error)); setSession(data?.session || null); setAuthReady(true); });
    const { data: { subscription } } = db.auth.onAuthStateChange((_event,next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const onHash = () => { if(window.location.hash === '#admin') setTab('admin'); };
    window.addEventListener('hashchange',onHash); return () => window.removeEventListener('hashchange',onHash);
  }, []);
  function openAdmin() { if(window.location.hash !== '#admin') window.location.hash='admin'; setTab('admin'); }
  useEffect(() => {
    if (!db) return;
    loadReferenceData();
    loadListings();
  }, []);
  useEffect(() => {
    if (!db) return;
    if (!session?.user) { setProfile(null); setProfileReady(true); return; }
    setProfileReady(false);
    db.from('profiles').select('*').eq('id',session.user.id).maybeSingle()
      .then(({data,error}) => { setProfile(data || null); setProfileReady(true); if(error) setNotice(messageOf(error)); });
  }, [session]);
  async function loadReferenceData() {
    const [c,p,ct] = await Promise.all([
      db.from('categories').select('id,title').eq('is_active',true).order('sort_order'),
      db.from('provinces').select('id,name').order('name'),
      db.from('cities').select('id,name,province_id').order('name')
    ]);
    if(c.data) setCategories(c.data);
    if(p.data) setProvinces(p.data);
    if(ct.data) setCities(ct.data);
  }
  async function loadListings() {
    if(!db) return;
    const {data,error} = await db.from('listings')
      .select('id,title,description,price,created_at,category_id,province_id,city_id,categories(title),cities(name),provinces(name),listing_images(storage_path)')
      .eq('status','published').order('created_at',{ascending:false}).limit(150);
    if(error) setNotice(messageOf(error));
    else setListings((data || []).map(x => ({...x, photos:(x.listing_images || []).map(i => db.storage.from('listing-images').getPublicUrl(i.storage_path).data.publicUrl)})));
  }
  const visibleListings = useMemo(() => listings.filter(x => {
    const q = search.trim().toLocaleLowerCase();
    return (!q || (x.title+' '+(x.description||'')).toLocaleLowerCase().includes(q))
      && (!filterCat || x.category_id === filterCat)
      && (!filterProvince || String(x.province_id) === String(filterProvince))
      && (!filterCity || String(x.city_id) === String(filterCity));
  }),[listings,search,filterCat,filterProvince,filterCity]);
  async function sendOtp() {
    if(busy) return;
    if(!db) return setNotice('اتصال پایگاه‌داده تنظیم نشده است.');
    const normalized=normalizeIranPhone(phone);
    if(!/^\+989\d{9}$/.test(normalized)) return setNotice('شماره موبایل را به شکل ۰۹۱۲۳۴۵۶۷۸۹ وارد کنید.');
    setBusy(true); const {error} = await db.auth.signInWithOtp({phone:normalized}); setBusy(false);
    if(error) setNotice(messageOf(error)); else { setOtpSent(true); setNotice('درخواست کد ثبت شد؛ اگر پیامک نرسید، تنظیمات ارائه‌دهنده پیامک در Supabase را بررسی کنید.'); }
  }
  async function verifyOtp() {
    if(!db || busy) return;
    if(!otp.trim()) return setNotice('کد پیامک را وارد کنید.');
    setBusy(true); const {error} = await db.auth.verifyOtp({phone:normalizeIranPhone(phone),token:toEnglishDigits(otp).trim(),type:'sms'}); setBusy(false);
    if(error) setNotice(messageOf(error)); else { setTab(window.location.hash === '#admin' ? 'admin' : 'home'); setOtp(''); setOtpSent(false); setNotice('ورود انجام شد.'); }
  }
  async function createListing(e) {
    e.preventDefault();
    if(!session?.user) return setTab('login');
    if(!title.trim()) return setNotice('عنوان آگهی را وارد کنید.');
    if(photos.length > 6) return setNotice('حداکثر ۶ عکس انتخاب کنید.');
    if(photos.some(f => !f.type.startsWith('image/') || f.size > 5*1024*1024)) return setNotice('هر عکس باید تصویر و حداکثر ۵ مگابایت باشد.');
    setBusy(true);
    const {data:row,error} = await db.from('listings').insert({
      owner_id:session.user.id,title:title.trim(),description:description.trim(),
      price:price ? Number(toEnglishDigits(price).replace(/[^\d]/g,'')) : null,
      category_id:categoryId || null,province_id:provinceId ? Number(provinceId) : null,
      city_id:cityId ? Number(cityId) : null,status:'pending'
    }).select('id').single();
    if(error) { setBusy(false); return setNotice(messageOf(error)); }
    let uploadError = null;
    for(let i=0;i<photos.length;i++) {
      const file=photos[i], ext=(file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g,'');
      const path=session.user.id+'/'+row.id+'/'+Date.now()+'-'+i+'.'+ext;
      const uploaded=await db.storage.from('listing-images').upload(path,file,{upsert:false,contentType:file.type});
      if(uploaded.error) { uploadError=uploaded.error; break; }
      const saved=await db.from('listing_images').insert({listing_id:row.id,storage_path:path,sort_order:i});
      if(saved.error) { uploadError=saved.error; break; }
    }
    setBusy(false);
    setTitle('');setDescription('');setPrice('');setPhotos([]);
    setTab('home');
    setNotice(uploadError ? 'آگهی ثبت شد اما بارگذاری عکس کامل نشد: '+messageOf(uploadError) : 'آگهی برای بررسی مدیر ثبت شد؛ پس از تأیید منتشر می‌شود.');
    loadListings();
  }
  async function logout() { await db?.auth.signOut(); window.history.replaceState(null,'',window.location.pathname+window.location.search); setTab('home'); setNotice('از حساب خارج شدید.'); }
  const isAdmin = profile?.role === 'admin' && !profile?.is_blocked;
  const cityOptions = cities.filter(c => !provinceId || String(c.province_id) === String(provinceId));
  return <div className="app" dir="rtl">
    <header><button className="brand" onClick={()=>setTab('home')}>بازار من <small>خرید و فروش آسان در سراسر ایران</small></button><div className="head-actions">{isAdmin&&<button onClick={openAdmin}>پنل مدیریت</button>}<button onClick={()=>setTab(session?'profile':'login')}>{session?'حساب من':'ورود / ثبت‌نام'}</button><button onClick={openAdmin}>مدیریت</button></div></header>
    {notice&&<div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="بستن">×</button></div>}
    {tab==='home'&&<>
      <section className="hero"><h1>هر چیزی را پیدا کن، یا بفروش!</h1><p>آگهی‌های خرید و فروش از سراسر ایران</p><button className="primary" onClick={()=>setTab(session?'new':'login')}>＋ ثبت آگهی رایگان</button></section>
      <section className="filters"><input aria-label="جست‌وجو" placeholder="جست‌وجو در عنوان و توضیحات آگهی…" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select value={filterCat} onChange={e=>setFilterCat(e.target.value)}><option value="">همه دسته‌بندی‌ها</option>{categories.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>
        <select value={filterProvince} onChange={e=>{setFilterProvince(e.target.value);setFilterCity('')}}><option value="">همه استان‌ها</option>{provinces.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select value={filterCity} onChange={e=>setFilterCity(e.target.value)}><option value="">همه شهرها</option>{cities.filter(c=>!filterProvince||String(c.province_id)===String(filterProvince)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </section>
      <h2>دسته‌بندی‌ها</h2><div className="cats">{(categories.length?categories.map(c=>({id:c.id,title:c.title})):fallbackCats.map(title=>({id:'',title}))).map(c=><button key={c.id||c.title} onClick={()=>{if(c.id)setFilterCat(c.id);else setNotice('برای فعال شدن دسته‌بندی‌ها، دسته‌ها را در پایگاه‌داده وارد کنید.')}}>{c.title}</button>)}</div>
      <h2>تازه‌ترین آگهی‌ها <small className="count">{visibleListings.length.toLocaleString('fa-IR')} آگهی</small></h2>
      <div className="ads">{visibleListings.length?visibleListings.map(x=><article key={x.id}>{x.photos?.length?<img className="ad-photo" src={x.photos[0]} alt={x.title}/>:<div className="placeholder">بازار من</div>}<b>{x.title}</b><p>{x.description}</p><strong>{money(x.price)}</strong><small>{[x.cities?.name,x.provinces?.name].filter(Boolean).join('، ') || 'موقعیت ثبت نشده'} · {x.categories?.title || 'بدون دسته'}</small></article>):<p className="muted">{listings.length?'آگهی مطابق جست‌وجوی شما پیدا نشد.':'هنوز آگهی منتشرشده‌ای وجود ندارد.'}</p>}</div>
    </>}
    {tab==='login'&&<section className="panel"><h2>ورود با شماره موبایل</h2><input dir="ltr" inputMode="tel" placeholder="09123456789" value={phone} onChange={e=>setPhone(e.target.value)}/>{otpSent&&<input dir="ltr" inputMode="numeric" placeholder="کد پیامک" value={otp} onChange={e=>setOtp(e.target.value)}/>}<button className="primary" disabled={busy} onClick={otpSent?verifyOtp:sendOtp}>{busy?'لطفاً صبر کنید…':otpSent?'تأیید و ورود':'ارسال کد تأیید'}</button><p className="muted">{window.location.hash === '#admin' ? 'برای اولین ورود مدیر باید شماره حساب تأییدشده را وارد کنید؛ پس از ورود، نشست روی همین دستگاه حفظ می‌شود.' : 'ورود پیامکی فقط پس از تنظیم شماره و ارائه‌دهنده پیامک در Supabase کار می‌کند.'}</p>{window.location.hash === '#admin' && <button type="button" onClick={()=>setTab('admin')}>بازگشت به پنل مدیریت</button>}</section>}
    {tab==='new'&&<form className="panel" onSubmit={createListing}><h2>ثبت آگهی جدید</h2><input required maxLength="100" placeholder="عنوان آگهی" value={title} onChange={e=>setTitle(e.target.value)}/><select value={categoryId} onChange={e=>setCategoryId(e.target.value)}><option value="">انتخاب دسته‌بندی</option>{categories.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select><select value={provinceId} onChange={e=>{setProvinceId(e.target.value);setCityId('')}}><option value="">انتخاب استان</option>{provinces.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><select value={cityId} onChange={e=>setCityId(e.target.value)}><option value="">انتخاب شهر</option>{cityOptions.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><textarea maxLength="5000" placeholder="توضیحات آگهی" value={description} onChange={e=>setDescription(e.target.value)}/><input inputMode="numeric" placeholder="قیمت به تومان (اختیاری)" value={price} onChange={e=>setPrice(e.target.value)}/><label className="upload">انتخاب عکس (حداکثر ۶ عکس، هرکدام ۵ مگابایت)<input type="file" accept="image/*" multiple onChange={e=>setPhotos(Array.from(e.target.files||[]).slice(0,6))}/></label>{photos.length>0&&<div className="photo-names">{photos.map(f=><span key={f.name+f.size}>{f.name}</span>)}</div>}<p className="muted">آگهی پس از بررسی مدیر منتشر می‌شود. پیش از خرید، کالا و فروشنده را بررسی کنید.</p><button className="primary" disabled={busy} type="submit">{busy?'در حال ثبت و بارگذاری…':'ثبت آگهی برای بررسی'}</button></form>}
    {tab==='profile'&&<section className="panel"><h2>حساب کاربری</h2><p>{session?.user?.phone||session?.user?.email}</p>{isAdmin&&<button className="primary" onClick={()=>setTab('admin')}>ورود به پنل مدیریت</button>}<button onClick={logout}>خروج از حساب</button></section>}
    {tab==='admin'&&(!authReady || (session && !profileReady) ? <section className="panel"><h2>پنل مدیریت</h2><p>در حال بررسی دسترسی مدیر…</p></section> : !session ? <section className="panel"><h2>ورود مدیر</h2><p>اگر قبلاً در این گوشی وارد حساب مدیر شده‌اید، بدون وارد کردن دوباره شماره یا ایمیل وارد می‌شوید. نشست قبلی پیدا نشد؛ برای اولین ورود باید حساب مدیر تأیید شود.</p><button className="primary" onClick={()=>setTab('login')}>تأیید حساب مدیر</button></section> : <Admin db={db} profile={profile}/>)}
    <nav><button onClick={()=>setTab('home')}>خانه</button><button onClick={()=>setTab(session?'new':'login')}>ثبت آگهی</button><button onClick={()=>setTab(session?'profile':'login')}>حساب من</button>{isAdmin&&<button onClick={()=>setTab('admin')}>مدیریت</button>}</nav>
  </div>;
}

function Admin({db,profile}) {
  const [section,setSection]=useState('listings'),[rows,setRows]=useState([]),[loading,setLoading]=useState(false),[note,setNote]=useState('');
  const [settingKey,setSettingKey]=useState(''),[settingValue,setSettingValue]=useState('{}'),[newCategory,setNewCategory]=useState('');
  async function reload() {
    if(!db||profile?.role!=='admin'||profile?.is_blocked) return;
    setLoading(true); let result;
    const queries={
      listings:()=>db.from('listings').select('id,title,status,price,created_at').order('created_at',{ascending:false}).limit(150),
      users:()=>db.from('profiles').select('id,phone,display_name,role,is_blocked,created_at').order('created_at',{ascending:false}).limit(150),
      reports:()=>db.from('reports').select('*').order('created_at',{ascending:false}).limit(150),
      shops:()=>db.from('shops').select('*').order('created_at',{ascending:false}).limit(150),
      promotions:()=>db.from('promotions').select('*').order('created_at',{ascending:false}).limit(150),
      payments:()=>db.from('payment_orders').select('*').order('created_at',{ascending:false}).limit(150),
      sms:()=>db.from('sms_logs').select('*').order('created_at',{ascending:false}).limit(150),
      categories:()=>db.from('categories').select('*').order('sort_order'),
      settings:()=>db.from('app_settings').select('*').order('key')
    };
    result=await queries[section](); setLoading(false);
    if(result.error) {setRows([]);setNote(messageOf(result.error));} else setRows(result.data||[]);
  }
  useEffect(()=>{reload();},[section,profile]);
  async function update(table,id,patch) {
    const {error}=await db.from(table).update(patch).eq('id',id);
    setNote(error?messageOf(error):'تغییر ذخیره شد.'); reload();
  }
  async function addCategory() {
    if(!newCategory.trim()) return;
    const slug='cat-'+Date.now();
    const {error}=await db.from('categories').insert({title:newCategory.trim(),slug,is_active:true});
    setNote(error?messageOf(error):'دسته‌بندی اضافه شد.');setNewCategory('');reload();
  }
  async function saveSetting() {
    let value; try{value=JSON.parse(settingValue);}catch{return setNote('مقدار تنظیمات باید JSON معتبر باشد.');}
    const {error}=await db.from('app_settings').upsert({key:settingKey.trim(),value,updated_at:new Date().toISOString()});
    setNote(error?messageOf(error):'تنظیم ذخیره شد.');reload();
  }
  if(profile?.role!=='admin'||profile?.is_blocked) return <section className="panel"><h2>دسترسی غیرمجاز</h2><p>این بخش فقط برای مدیر تأییدشده است.</p></section>;
  return <section className="panel admin"><h2>پنل مدیریت بازار من</h2><div className="admin-tabs">{adminSections.map(([id,label])=><button className={section===id?'selected':''} key={id} onClick={()=>setSection(id)}>{label}</button>)}</div>{note&&<p className="notice">{note}</p>}{loading?<p>در حال دریافت اطلاعات…</p>:null}
    {section==='listings'&&rows.map(x=><div className="adminrow" key={x.id}><b>{x.title}</b><small>{x.status} · {money(x.price)}</small><button onClick={()=>update('listings',x.id,{status:'published'})}>تأیید</button><button onClick={()=>update('listings',x.id,{status:'rejected'})}>رد</button></div>)}
    {section==='users'&&rows.map(x=><div className="adminrow" key={x.id}><span>{x.phone||x.display_name||x.id}</span><small>{x.role}{x.is_blocked?' · مسدود':''}</small>{x.role!=='admin'&&<button onClick={()=>update('profiles',x.id,{is_blocked:!x.is_blocked})}>{x.is_blocked?'رفع مسدودی':'مسدود کردن'}</button>}</div>)}
    {section==='reports'&&rows.map(x=><div className="adminrow" key={x.id}><span>{x.reason} — {x.details}</span><small>{x.status}</small><button onClick={()=>update('reports',x.id,{status:'reviewing'})}>در حال بررسی</button><button onClick={()=>update('reports',x.id,{status:'resolved',resolved_at:new Date().toISOString()})}>مختومه</button></div>)}
    {section==='shops'&&rows.map(x=><div className="adminrow" key={x.id}><span>{x.title}</span><small>{x.is_verified?'تأییدشده':'تأییدنشده'} · {x.is_active?'فعال':'غیرفعال'}</small><button onClick={()=>update('shops',x.id,{is_verified:!x.is_verified})}>{x.is_verified?'لغو تأیید':'تأیید فروشگاه'}</button></div>)}
    {section==='promotions'&&rows.map(x=><div className="adminrow" key={x.id}><span>{x.placement} · {x.listing_id}</span><small>{x.status}</small><button onClick={()=>update('promotions',x.id,{status:'active'})}>فعال‌سازی</button><button onClick={()=>update('promotions',x.id,{status:'rejected'})}>رد</button></div>)}
    {section==='payments'&&rows.map(x=><div className="adminrow" key={x.id}><span>{money(x.amount)} · {x.gateway||'درگاه نامشخص'}</span><small>{x.status}</small></div>)}
    {section==='sms'&&rows.map(x=><div className="adminrow" key={x.id}><span>{x.phone_masked||'شماره ثبت نشده'} · {x.purpose}</span><small>{x.status} · {x.provider||'بدون ارائه‌دهنده'}</small></div>)}
    {section==='categories'&&<><div className="inline-form"><input placeholder="نام دسته‌بندی جدید" value={newCategory} onChange={e=>setNewCategory(e.target.value)}/><button onClick={addCategory}>افزودن</button></div>{rows.map(x=><div className="adminrow" key={x.id}><span>{x.title}</span><small>{x.is_active?'فعال':'غیرفعال'}</small><button onClick={()=>update('categories',x.id,{is_active:!x.is_active})}>{x.is_active?'غیرفعال‌سازی':'فعال‌سازی'}</button></div>)}</>}
    {section==='settings'&&<><div className="adminrow"><input placeholder="کلید تنظیم" value={settingKey} onChange={e=>setSettingKey(e.target.value)}/><textarea placeholder='مقدار JSON، نمونه: {"enabled":false}' value={settingValue} onChange={e=>setSettingValue(e.target.value)}/><button onClick={saveSetting}>ذخیره تنظیم</button></div>{rows.map(x=><div className="adminrow" key={x.key}><b>{x.key}</b><code>{JSON.stringify(x.value)}</code></div>)}</>}
    {!loading&&rows.length===0&&section!=='settings'&&section!=='categories'&&<p className="muted">موردی برای نمایش وجود ندارد.</p>}
    <button onClick={reload}>تازه‌سازی اطلاعات</button>
    <p className="muted">نشست مدیریت روی همین دستگاه حفظ می‌شود؛ برای امنیت از دستگاه عمومی خارج شوید. تغییرات فقط در صورت تنظیم صحیح پایگاه‌داده و مجوزهای مدیر ذخیره می‌شوند. تنظیمات درگاه و پیامک تا زمان اتصال واقعی فعال نیستند.</p>
  </section>;
}
