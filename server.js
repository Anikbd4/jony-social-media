'use strict';
const express=require('express'),cors=require('cors'),multer=require('multer');
const bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),path=require('path');
const fs=require('fs'),crypto=require('crypto'),nodemailer=require('nodemailer');

/* ═══════════ SIMPLE JSON DB ═══════════ */
const DB_FILE=path.join(__dirname,'db.json');
class DB{
constructor(f){this.file=f;this.data={};this.read();}
read(){try{if(fs.existsSync(this.file))this.data=JSON.parse(fs.readFileSync(this.file,'utf8'));}catch(e){this.data={};}
const d={users:[],posts:[],messages:[],stories:[],notifications:[],pendingUsers:[],twoFactor:[],resetCodes:[]};
for(const k of Object.keys(d))if(!Array.isArray(this.data[k]))this.data[k]=d[k];}
write(){try{fs.writeFileSync(this.file,JSON.stringify(this.data,null,2));}catch(e){console.error('DB',e.message);}}
}
const db=new DB(DB_FILE);db.write();

/* ═══════════ CONFIG ═══════════ */
const PORT=process.env.PORT||3000;
const JWT_SECRET=process.env.JWT_SECRET;
const JWT_2FA_SECRET=process.env.JWT_2FA_SECRET || (JWT_SECRET ? JWT_SECRET + '_2fa' : '');
if(!JWT_SECRET || JWT_SECRET.length < 32){
  console.error('Startup failed: set JWT_SECRET to a random value of at least 32 characters.');
  process.exit(1);
}
if(!JWT_2FA_SECRET || JWT_2FA_SECRET.length < 32){
  console.error('Startup failed: JWT_2FA_SECRET must be at least 32 characters.');
  process.exit(1);
}
const CODE_TTL=10*60*1000, MAX_ATTEMPTS=5;
const MAIL_USER=process.env.MAIL_USER||'';
const MAIL_PASS=process.env.MAIL_PASS||'';
const mailConfigured=Boolean(MAIL_USER && MAIL_PASS);

/* ═══════════ MAILER ═══════════ */
const mailer=mailConfigured
  ? nodemailer.createTransport({service:'gmail',auth:{user:MAIL_USER,pass:MAIL_PASS}})
  : null;
if(mailer){
  mailer.verify().then(()=>console.log('✉️ Mailer ready')).catch(e=>console.error('✉️ Mailer verification failed:',e.message));
} else {
  console.warn('⚠️ Email is not configured. Signup/login OTP and password reset require MAIL_USER and MAIL_PASS.');
}

const genCode=()=>String(crypto.randomInt(100000,999999));
function emailHTML(code,purpose){
const title=purpose==='signup'?'Verify your Nexivos account':'Your Nexivos login code';
const sub=purpose==='signup'?'Use this code to complete sign-up:':'Use this code to finish signing in:';
return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f0f2f5;padding:40px 20px;margin:0">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.08)">
<div style="background:linear-gradient(135deg,#1877f2,#7c3aed);padding:32px 24px;text-align:center;color:#fff">
<div style="font-size:32px;font-weight:900;letter-spacing:2px">Nexivos</div>
<div style="opacity:.85;margin-top:6px;font-size:13px">Connect with friends</div></div>
<div style="padding:32px 28px">
<h2 style="margin:0 0 8px;color:#050505;font-size:22px">${title}</h2>
<p style="color:#65676b;margin:0 0 24px;font-size:14px">${sub}</p>
<div style="background:#e7f3ff;border:2px dashed #1877f2;border-radius:12px;padding:20px;text-align:center;margin-bottom:24px">
<div style="font-size:11px;color:#1877f2;font-weight:700;letter-spacing:1px;margin-bottom:6px">YOUR CODE</div>
<div style="font-size:38px;font-weight:900;letter-spacing:8px;color:#1877f2;font-family:monospace">${code}</div></div>
<p style="color:#8a8d91;font-size:12px;margin:0">Expires in 10 minutes. Ignore if not you.</p></div>
<div style="background:#f0f2f5;padding:16px;text-align:center;color:#8a8d91;font-size:11px">&copy; ${new Date().getFullYear()} Nexivos</div>
</div></body></html>`;}
async function sendCode(to,code,purpose){
if(!mailer)throw new Error('Email is not configured. Add MAIL_USER and MAIL_PASS in Render Environment.');
await mailer.sendMail({from:`"Nexivos" <${MAIL_USER}>`,to,
subject:purpose==='signup'?'Nexivos — Verify your email':'Nexivos — Login code',
html:emailHTML(code,purpose)});}

/* ═══════════ APP ═══════════ */
const app=express();
app.use(cors());
app.use(express.json({limit:'50mb'}));
app.use(express.urlencoded({extended:true,limit:'50mb'}));

/* No-cache for HTML/JS/CSS */
app.use(function(req,res,next){
if(/\.(html?|js|css)$/i.test(req.path)||req.path==='/'||req.path==='/home'){
res.set('Cache-Control','no-store, no-cache, must-revalidate, private');
res.set('Pragma','no-cache');res.set('Expires','0');
}
next();
});
const PUBLIC_DIR=path.join(__dirname,'public');
const UPLOAD_DIR=path.join(__dirname,'uploads');
fs.mkdirSync(UPLOAD_DIR,{recursive:true});
app.use(express.static(PUBLIC_DIR));
app.use('/uploads',express.static(UPLOAD_DIR));

const storage=multer.diskStorage({
destination:(r,f,cb)=>cb(null,UPLOAD_DIR),
filename:(r,f,cb)=>cb(null,Date.now()+'-'+Math.round(Math.random()*1E9)+path.extname(f.originalname))
});
const upload=multer({storage,limits:{fileSize:50*1024*1024}});

/* ═══════════ AUTH MIDDLEWARE ═══════════ */
const auth=(req,res,next)=>{
try{
const t=(req.header('Authorization')||'').replace('Bearer ','').trim();
if(!t)return res.status(401).json({error:'Please login'});
const d=jwt.verify(t,JWT_SECRET);req.userId=d.userId;db.read();
const u=db.data.users.find(x=>x.id===req.userId);
if(!u)return res.status(401).json({error:'Session invalid'});
next();
}catch(e){res.status(401).json({error:'Session expired'});}
};

/* ═══════════ HELPERS ═══════════ */
function notify(userId,type,from,postId){
db.data.notifications.push({
id:Date.now().toString()+Math.random().toString(36).substr(2,5),
userId,type,fromUserId:from,postId:postId||null,read:false,
createdAt:new Date().toISOString()});
}
function sanitize(u){
if(!u)return null;
return{id:u.id,name:u.name,username:u.username||'',avatar:u.avatar,
coverImage:u.coverImage||'',bio:u.bio,occupation:u.occupation||'',
education:u.education||'',location:u.location||'',hometown:u.hometown||'',
relationship:u.relationship||'',hobbies:u.hobbies||'',website:u.website||''};
}
function genUsername(n,us){
let b=String(n||'user').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').substring(0,20);
if(!b)b='user';let u=b,i=1;
while(us.find(x=>x.username===u)){u=b+i;i++;}return u;}
const validEmail=e=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/* ═══════════ REGISTER (2-step) ═══════════ */
app.post('/api/register',async(req,res)=>{
try{
const name=String(req.body.name||'').trim();
const email=String(req.body.email||'').trim().toLowerCase();
const pass=String(req.body.password||'');
if(!name||!email||!pass)return res.status(400).json({error:'All fields required'});
if(!validEmail(email))return res.status(400).json({error:'Invalid email'});
if(pass.length<6)return res.status(400).json({error:'Password must be 6+ chars'});
db.read();
if(db.data.users.find(u=>u.email===email))return res.status(400).json({error:'Email already registered'});
const code=genCode(),hashed=await bcrypt.hash(pass,10);
db.data.pendingUsers=db.data.pendingUsers.filter(p=>p.email!==email);
db.data.pendingUsers.push({id:Date.now().toString(),name,email,password:hashed,
code,expiresAt:Date.now()+CODE_TTL,attempts:0,createdAt:new Date().toISOString()});
db.write();
try{await sendCode(email,code,'signup');}
catch(err){
db.data.pendingUsers=db.data.pendingUsers.filter(p=>p.email!==email);db.write();
return res.status(500).json({error:'Could not send email: '+err.message});}
console.log('[Signup code sent]',email);
res.json({pending:true,email,message:'Verification code sent'});
}catch(e){console.error(e);res.status(500).json({error:'Server error'});}});

app.post('/api/register/verify',async(req,res)=>{
try{
const email=String(req.body.email||'').trim().toLowerCase();
const code=String(req.body.code||'').trim();
if(!email||!code)return res.status(400).json({error:'Email and code required'});
db.read();
const p=db.data.pendingUsers.find(x=>x.email===email);
if(!p)return res.status(400).json({error:'No pending signup'});
if(Date.now()>p.expiresAt){db.data.pendingUsers=db.data.pendingUsers.filter(x=>x.email!==email);db.write();
return res.status(400).json({error:'Code expired'});}
if(p.attempts>=MAX_ATTEMPTS)return res.status(429).json({error:'Too many attempts'});
if(p.code!==code){p.attempts++;db.write();
return res.status(400).json({error:`Invalid code. Attempts left: ${MAX_ATTEMPTS-p.attempts}`});}
const user={id:Date.now().toString(),name:p.name,
username:genUsername(p.name,db.data.users),
email:p.email,password:p.password,avatar:'',coverImage:'',bio:'New on Nexivos!',
occupation:'',education:'',location:'',hometown:'',relationship:'',hobbies:'',website:'',
friends:[],friendRequests:[],sentRequests:[],savedPosts:[],
online:true,lastSeen:new Date().toISOString(),createdAt:new Date().toISOString()};
db.data.users.push(user);
db.data.pendingUsers=db.data.pendingUsers.filter(x=>x.email!==email);db.write();
const token=jwt.sign({userId:user.id},JWT_SECRET,{expiresIn:'30d'});
res.json({token,user:sanitize(user)});
}catch(e){console.error(e);res.status(500).json({error:'Server error'});}});

app.post('/api/register/resend',async(req,res)=>{
try{
const email=String(req.body.email||'').trim().toLowerCase();db.read();
const p=db.data.pendingUsers.find(x=>x.email===email);
if(!p)return res.status(400).json({error:'No pending signup'});
const code=genCode();p.code=code;p.expiresAt=Date.now()+CODE_TTL;p.attempts=0;db.write();
await sendCode(email,code,'signup');
res.json({success:true});
}catch(e){res.status(500).json({error:'Could not resend'});}});

/* ═══════════ LOGIN (2-step) ═══════════ */
app.post('/api/login',async(req,res)=>{
try{
const email=String(req.body.email||'').trim().toLowerCase();
const pass=String(req.body.password||'');
if(!email||!pass)return res.status(400).json({error:'Email and password required'});
db.read();
const user=db.data.users.find(u=>u.email===email);
if(!user)return res.status(400).json({error:'Invalid email or password'});
if(!await bcrypt.compare(pass,user.password))return res.status(400).json({error:'Invalid email or password'});
const code=genCode();
const tempToken=jwt.sign({userId:user.id,purpose:'2fa'},JWT_2FA_SECRET,{expiresIn:'10m'});
db.data.twoFactor=db.data.twoFactor.filter(t=>t.userId!==user.id);
db.data.twoFactor.push({userId:user.id,code,expiresAt:Date.now()+CODE_TTL,attempts:0});
db.write();
try{await sendCode(user.email,code,'login');}
catch(err){return res.status(500).json({error:'Could not send login code: '+err.message});}
console.log('[Login code sent]',user.email);
res.json({twoFactor:true,email:user.email,tempToken,message:'Code sent'});
}catch(e){console.error(e);res.status(500).json({error:'Server error'});}});

app.post('/api/login/verify',async(req,res)=>{
try{
const tempToken=String(req.body.tempToken||'');
const code=String(req.body.code||'').trim();
if(!tempToken||!code)return res.status(400).json({error:'Missing token or code'});
let payload;try{payload=jwt.verify(tempToken,JWT_2FA_SECRET);}
catch{return res.status(400).json({error:'Session expired. Log in again.'});}
if(payload.purpose!=='2fa')return res.status(400).json({error:'Invalid token'});
db.read();
const rec=db.data.twoFactor.find(t=>t.userId===payload.userId);
if(!rec)return res.status(400).json({error:'No active login session'});
if(Date.now()>rec.expiresAt){db.data.twoFactor=db.data.twoFactor.filter(t=>t.userId!==payload.userId);db.write();
return res.status(400).json({error:'Code expired'});}
if(rec.attempts>=MAX_ATTEMPTS)return res.status(429).json({error:'Too many attempts'});
if(rec.code!==code){rec.attempts++;db.write();
return res.status(400).json({error:`Invalid code. Attempts left: ${MAX_ATTEMPTS-rec.attempts}`});}
const user=db.data.users.find(u=>u.id===payload.userId);
if(!user)return res.status(400).json({error:'User not found'});
user.online=true;user.lastSeen=new Date().toISOString();
db.data.twoFactor=db.data.twoFactor.filter(t=>t.userId!==user.id);db.write();
const token=jwt.sign({userId:user.id},JWT_SECRET,{expiresIn:'30d'});
res.json({token,user:sanitize(user)});
}catch(e){console.error(e);res.status(500).json({error:'Server error'});}});

app.post('/api/login/resend',async(req,res)=>{
try{
const tempToken=String(req.body.tempToken||'');
let payload;try{payload=jwt.verify(tempToken,JWT_2FA_SECRET);}
catch{return res.status(400).json({error:'Session expired'});}
db.read();
const user=db.data.users.find(u=>u.id===payload.userId);
if(!user)return res.status(400).json({error:'User not found'});
const code=genCode();
let rec=db.data.twoFactor.find(t=>t.userId===user.id);
if(!rec){rec={userId:user.id,code,expiresAt:0,attempts:0};db.data.twoFactor.push(rec);}
rec.code=code;rec.expiresAt=Date.now()+CODE_TTL;rec.attempts=0;db.write();
await sendCode(user.email,code,'login');
res.json({success:true});
}catch(e){res.status(500).json({error:'Could not resend'});}});

app.post('/api/logout',auth,(req,res)=>{
try{const u=db.data.users.find(x=>x.id===req.userId);
if(u){u.online=false;u.lastSeen=new Date().toISOString();db.write();}
res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ FORGOT PASSWORD ═══════════ */
app.post('/api/forgot-password',async(req,res)=>{
try{
const email=String(req.body.email||'').trim();
if(!email)return res.status(400).json({error:'Email required'});
db.read();
const user=db.data.users.find(u=>u.email===email);
if(!user)return res.status(404).json({error:'No account with this email'});
const code=String(crypto.randomInt(100000,999999));
db.data.resetCodes=db.data.resetCodes.filter(c=>c.email!==email);
db.data.resetCodes.push({email,code,expiresAt:Date.now()+15*60*1000,verified:false});
db.write();
try{await sendCode(email,code,'login');console.log('[Reset sent]',email);}
catch(mailErr){
db.data.resetCodes=db.data.resetCodes.filter(c=>c.email!==email);db.write();
return res.status(500).json({error:'Could not send email: '+mailErr.message});}
res.json({success:true,message:'Reset code sent to '+email});
}catch(e){console.error(e);res.status(500).json({error:'Server error'});}});

app.post('/api/verify-reset-code',async(req,res)=>{
try{
const email=String(req.body.email||'').trim();
const code=String(req.body.code||'').trim();
db.read();
const rec=db.data.resetCodes.find(c=>c.email===email&&c.code===code);
if(!rec)return res.status(400).json({error:'Invalid code'});
if(Date.now()>rec.expiresAt)return res.status(400).json({error:'Code expired'});
rec.verified=true;db.write();
res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/reset-password',async(req,res)=>{
try{
const email=String(req.body.email||'').trim();
const code=String(req.body.code||'').trim();
const newPassword=String(req.body.newPassword||'');
if(newPassword.length<6)return res.status(400).json({error:'Password must be 6+ chars'});
db.read();
const rec=db.data.resetCodes.find(c=>c.email===email&&c.code===code&&c.verified);
if(!rec)return res.status(400).json({error:'Invalid session'});
if(Date.now()>rec.expiresAt)return res.status(400).json({error:'Session expired'});
const user=db.data.users.find(u=>u.email===email);
if(!user)return res.status(404).json({error:'User not found'});
user.password=await bcrypt.hash(newPassword,10);
db.data.resetCodes=db.data.resetCodes.filter(c=>c.email!==email);db.write();
res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ PROFILE ═══════════ */
app.get('/api/me',auth,(req,res)=>{
try{
const u=db.data.users.find(x=>x.id===req.userId);
if(!u)return res.status(401).json({error:'Session invalid'});
const postCount=db.data.posts.filter(p=>p.userId===u.id).length;
res.json({...sanitize(u),email:u.email,friends:u.friends||[],
friendRequests:u.friendRequests||[],sentRequests:u.sentRequests||[],
savedPosts:u.savedPosts||[],postCount,createdAt:u.createdAt});
}catch(e){res.status(500).json({error:'Server error'});}});

app.put('/api/me',auth,upload.single('avatar'),(req,res)=>{
try{
const u=db.data.users.find(x=>x.id===req.userId);
if(!u)return res.status(401).json({error:'Session invalid'});
if(req.body.name&&req.body.name.trim())u.name=req.body.name.trim();
['bio','occupation','education','location','hometown','relationship','hobbies','website']
.forEach(k=>{if(req.body[k]!==undefined)u[k]=req.body[k];});
if(req.file)u.avatar='/uploads/'+req.file.filename;
db.write();
res.json({...sanitize(u),email:u.email,friends:u.friends||[],
friendRequests:u.friendRequests||[],sentRequests:u.sentRequests||[],
savedPosts:u.savedPosts||[]});
}catch(e){res.status(500).json({error:'Server error'});}});

app.put('/api/me/cover',auth,upload.single('cover'),(req,res)=>{
try{
if(!req.file)return res.status(400).json({error:'No image'});
const u=db.data.users.find(x=>x.id===req.userId);
if(!u)return res.status(401).json({error:'Session invalid'});
u.coverImage='/uploads/'+req.file.filename;db.write();
res.json({coverImage:u.coverImage});
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/username/check/:username',auth,(req,res)=>{
try{
db.read();
const u=String(req.params.username||'').toLowerCase().trim();
if(!/^[a-z0-9_]{3,20}$/.test(u))return res.json({available:false,error:'Only a-z,0-9,_'});
const taken=db.data.users.find(x=>x.username===u&&x.id!==req.userId);
res.json({available:!taken,username:u});
}catch(e){res.status(500).json({error:'Server error'});}});

app.put('/api/me/username',auth,(req,res)=>{
try{
db.read();
const u=String(req.body.username||'').toLowerCase().trim().replace(/^@/,'');
if(!/^[a-z0-9_]{3,20}$/.test(u))return res.status(400).json({error:'Invalid username'});
if(db.data.users.find(x=>x.username===u&&x.id!==req.userId))return res.status(400).json({error:'Username taken'});
const user=db.data.users.find(x=>x.id===req.userId);
if(!user)return res.status(401).json({error:'Session invalid'});
user.username=u;db.write();res.json({success:true,username:u});
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ USERS / SEARCH ═══════════ */
app.get('/api/users',auth,(req,res)=>{
try{db.read();const q=req.query.q;let users=db.data.users;
if(q)users=users.filter(u=>u.name.toLowerCase().includes(String(q).toLowerCase()));
res.json(users.map(sanitize).filter(Boolean));
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/users/:id',auth,(req,res)=>{
try{db.read();
const u=db.data.users.find(x=>x.id===req.params.id);
if(!u)return res.status(404).json({error:'User not found'});
const me=db.data.users.find(x=>x.id===req.userId);
const postCount=db.data.posts.filter(p=>p.userId===u.id).length;
const photoCount=db.data.posts.filter(p=>p.userId===u.id&&p.media).length;
res.json({...sanitize(u),friendCount:(u.friends||[]).length,postCount,photoCount,
isFriend:me?(me.friends||[]).includes(u.id):false,isMe:u.id===req.userId,
requestSent:me?(me.sentRequests||[]).includes(u.id):false,
requestReceived:me?(me.friendRequests||[]).includes(u.id):false,
online:u.online||false});
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/users/:id/posts',auth,(req,res)=>{
try{db.read();res.json(db.data.posts.filter(p=>p.userId===req.params.id));}
catch(e){res.status(500).json({error:'Error'});}});
app.get('/api/users/:id/photos',auth,(req,res)=>{
try{db.read();res.json(db.data.posts.filter(p=>p.userId===req.params.id&&p.media));}
catch(e){res.status(500).json({error:'Error'});}});

function scoreMatch(t,q){if(!t)return 0;const a=String(t).toLowerCase(),b=String(q).toLowerCase();
if(a===b)return 100;if(a.startsWith(b))return 80;if(a.includes(' '+b))return 60;
if(a.includes(b))return 40;return 0;}

app.get('/api/search',auth,(req,res)=>{
try{db.read();
const q=String(req.query.q||'').trim().toLowerCase();
const limit=Math.min(parseInt(req.query.limit)||20,50);
if(!q)return res.json({users:[],posts:[],total:0});
const users=[],posts=[];
const su=[];db.data.users.forEach(u=>{if(u.id===req.userId)return;
const s=Math.max(scoreMatch(u.name,q),scoreMatch(u.username||'',q)*.9);
if(s>0)su.push({u:sanitize(u),s,online:u.online});});
su.sort((a,b)=>b.s-a.s);su.slice(0,limit).forEach(x=>users.push({user:x.u,online:x.online}));
const sp=[];db.data.posts.forEach(p=>{
const s=Math.max(scoreMatch(p.text||'',q),scoreMatch(p.userName||'',q)*.7);
if(s>0)sp.push({p,s});});
sp.sort((a,b)=>b.s-a.s);sp.slice(0,limit).forEach(x=>posts.push(x.p));
res.json({users,posts,total:users.length+posts.length,query:q});
}catch(e){res.status(500).json({error:'Search failed'});}});

/* ═══════════ FRIENDS ═══════════ */
app.get('/api/friends/data',auth,(req,res)=>{
try{db.read();
const me=db.data.users.find(u=>u.id===req.userId);
if(!me)return res.status(401).json({error:'Session invalid'});
const all=db.data.users,f=me.friends||[],r=me.friendRequests||[],s=me.sentRequests||[];
res.json({myFriends:all.filter(u=>f.includes(u.id)).map(sanitize).filter(Boolean),
requests:all.filter(u=>r.includes(u.id)).map(sanitize).filter(Boolean),
sentRequests:all.filter(u=>s.includes(u.id)).map(sanitize).filter(Boolean),
suggestions:all.filter(u=>u.id!==me.id&&!f.includes(u.id)&&!r.includes(u.id)&&!s.includes(u.id)).map(sanitize).filter(Boolean)});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/friends/request/:id',auth,(req,res)=>{
try{db.read();
const t=db.data.users.find(u=>u.id===req.params.id);
const me=db.data.users.find(u=>u.id===req.userId);
if(!t||!me)return res.status(404).json({error:'User not found'});
if(t.id===me.id)return res.status(400).json({error:'Cannot add yourself'});
t.friendRequests=t.friendRequests||[];me.sentRequests=me.sentRequests||[];
me.friends=me.friends||[];t.friends=t.friends||[];
if(me.friends.includes(t.id))return res.status(400).json({error:'Already friends'});
if(me.sentRequests.includes(t.id))return res.status(400).json({error:'Already sent'});
if(me.friendRequests.includes(t.id)){
me.friendRequests=me.friendRequests.filter(id=>id!==t.id);
me.friends.push(t.id);t.friends.push(me.id);
t.sentRequests=(t.sentRequests||[]).filter(id=>id!==me.id);
notify(t.id,'friend_accept',me.id);db.write();
return res.json({success:true,autoAccepted:true});}
t.friendRequests.push(me.id);me.sentRequests.push(t.id);
notify(t.id,'friend_request',me.id);db.write();
res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/friends/accept/:id',auth,(req,res)=>{
try{db.read();
const me=db.data.users.find(u=>u.id===req.userId);
const r=db.data.users.find(u=>u.id===req.params.id);
if(!me||!r)return res.status(404).json({error:'User not found'});
me.friends=me.friends||[];r.friends=r.friends||[];me.friendRequests=me.friendRequests||[];
me.friendRequests=me.friendRequests.filter(id=>id!==r.id);
if(!me.friends.includes(r.id))me.friends.push(r.id);
if(!r.friends.includes(me.id))r.friends.push(me.id);
if(r.sentRequests)r.sentRequests=r.sentRequests.filter(id=>id!==me.id);
notify(r.id,'friend_accept',me.id);db.write();
res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/friends/cancel-request/:id',auth,(req,res)=>{
try{db.read();
const me=db.data.users.find(u=>u.id===req.userId);
const t=db.data.users.find(u=>u.id===req.params.id);
if(!me||!t)return res.status(404).json({error:'User not found'});
if(t.friendRequests)t.friendRequests=t.friendRequests.filter(id=>id!==me.id);
if(me.sentRequests)me.sentRequests=me.sentRequests.filter(id=>id!==t.id);
db.write();res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/friends/unfriend/:id',auth,(req,res)=>{
try{db.read();
const me=db.data.users.find(u=>u.id===req.userId);
const t=db.data.users.find(u=>u.id===req.params.id);
if(!me||!t)return res.status(404).json({error:'User not found'});
me.friends=(me.friends||[]).filter(id=>id!==t.id);
t.friends=(t.friends||[]).filter(id=>id!==me.id);
db.write();res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ POSTS ═══════════ */
app.get('/api/posts',auth,(req,res)=>{
try{db.read();let posts=db.data.posts.slice();
const me=db.data.users.find(u=>u.id===req.userId);
const{filter,q}=req.query;
if(filter==='mine'&&me)posts=posts.filter(p=>p.userId===me.id);
else if(filter==='friends'&&me){const f=me.friends||[];posts=posts.filter(p=>f.includes(p.userId));}
else if(filter==='saved'&&me)posts=posts.filter(p=>(me.savedPosts||[]).includes(p.id));
if(q){const lq=String(q).toLowerCase();
posts=posts.filter(p=>(p.text||'').toLowerCase().includes(lq)||(p.userName||'').toLowerCase().includes(lq));}
posts.sort((a,b)=>{if(a.pinned&&!b.pinned)return-1;if(!a.pinned&&b.pinned)return 1;
return new Date(b.createdAt)-new Date(a.createdAt);});
res.json(posts);
}catch(e){res.status(500).json({error:'Failed'});}});

app.post('/api/posts',auth,upload.single('media'),(req,res)=>{
try{db.read();
const u=db.data.users.find(x=>x.id===req.userId);
if(!u)return res.status(401).json({error:'Session invalid'});
const post={id:Date.now().toString(),userId:req.userId,userName:u.name,
userAvatar:u.avatar,userCover:u.coverImage||'',text:req.body.text||'',
media:req.file?'/uploads/'+req.file.filename:'',
mediaType:req.file?(req.file.mimetype.startsWith('video')?'video':'image'):'',
views:0,reactions:{},comments:[],shares:0,pinned:false,edited:false,
createdAt:new Date().toISOString()};
db.data.posts.unshift(post);db.write();res.json(post);
}catch(e){res.status(500).json({error:'Failed'});}});

app.put('/api/posts/:id',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
if(p.userId!==req.userId)return res.status(403).json({error:'Not authorized'});
if(req.body.text!==undefined)p.text=req.body.text;
p.edited=true;p.editedAt=new Date().toISOString();db.write();res.json(p);
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:id/pin',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
if(p.userId!==req.userId)return res.status(403).json({error:'Not authorized'});
if(!p.pinned)db.data.posts.forEach(x=>{if(x.userId===req.userId&&x.id!==p.id)x.pinned=false;});
p.pinned=!p.pinned;db.write();res.json({pinned:p.pinned});
}catch(e){res.status(500).json({error:'Server error'});}});

app.delete('/api/posts/:id',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
if(p.userId!==req.userId)return res.status(403).json({error:'Not authorized'});
db.data.posts=db.data.posts.filter(x=>x.id!==req.params.id);db.write();
res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:id/view',(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
p.views=(p.views||0)+1;db.write();res.json({views:p.views});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:id/react',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
p.reactions=p.reactions||{};const type=req.body.type;
if(p.reactions[req.userId]===type)delete p.reactions[req.userId];
else{p.reactions[req.userId]=type;
if(p.userId!==req.userId)notify(p.userId,'reaction',req.userId,p.id);}
db.write();const counts={};
Object.values(p.reactions).forEach(t=>counts[t]=(counts[t]||0)+1);
res.json({reactions:p.reactions,counts,myReaction:p.reactions[req.userId]||null});
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/posts/:id/reactions',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
const r=p.reactions||{};
const list=Object.entries(r).map(([uid,type])=>{
const u=db.data.users.find(x=>x.id===uid);
return u?{user:sanitize(u),type}:null;}).filter(Boolean);
const counts={};Object.values(r).forEach(t=>counts[t]=(counts[t]||0)+1);
res.json({list,counts,total:list.length});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:id/comment',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
if(!req.body.text||!req.body.text.trim())return res.status(400).json({error:'Empty'});
const u=db.data.users.find(x=>x.id===req.userId);
const c={id:Date.now().toString(),userId:req.userId,userName:u.name,
userAvatar:u.avatar,text:req.body.text.trim(),likes:[],
createdAt:new Date().toISOString()};
p.comments=p.comments||[];p.comments.push(c);
if(p.userId!==req.userId)notify(p.userId,'comment',req.userId,p.id);
db.write();res.json(c);
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:postId/comment/:commentId/like',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.postId);
if(!p)return res.status(404).json({error:'Not found'});
const c=(p.comments||[]).find(x=>x.id===req.params.commentId);
if(!c)return res.status(404).json({error:'Not found'});
c.likes=c.likes||[];
if(c.likes.includes(req.userId)){c.likes=c.likes.filter(id=>id!==req.userId);db.write();
return res.json({liked:false,likes:c.likes.length});}
c.likes.push(req.userId);
if(c.userId!==req.userId)notify(c.userId,'comment_like',req.userId,p.id);
db.write();res.json({liked:true,likes:c.likes.length});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:id/share',auth,(req,res)=>{
try{db.read();
const p=db.data.posts.find(x=>x.id===req.params.id);
if(!p)return res.status(404).json({error:'Not found'});
p.shares=(p.shares||0)+1;db.write();res.json({shares:p.shares});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/posts/:id/save',auth,(req,res)=>{
try{db.read();
const me=db.data.users.find(u=>u.id===req.userId);
if(!me)return res.status(401).json({error:'Session invalid'});
me.savedPosts=me.savedPosts||[];
if(me.savedPosts.includes(req.params.id)){
me.savedPosts=me.savedPosts.filter(id=>id!==req.params.id);db.write();
return res.json({saved:false});}
me.savedPosts.push(req.params.id);db.write();res.json({saved:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/posts/saved/all',auth,(req,res)=>{
try{db.read();
const me=db.data.users.find(u=>u.id===req.userId);
if(!me)return res.status(401).json({error:'Session invalid'});
res.json(db.data.posts.filter(p=>(me.savedPosts||[]).includes(p.id)));
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ STORIES ═══════════ */
app.post('/api/stories',auth,upload.single('media'),(req,res)=>{
try{db.read();if(!req.file)return res.status(400).json({error:'No media'});
const u=db.data.users.find(x=>x.id===req.userId);
const story={id:Date.now().toString(),userId:req.userId,userName:u.name,
userAvatar:u.avatar,media:'/uploads/'+req.file.filename,
mediaType:req.file.mimetype.startsWith('video')?'video':'image',
createdAt:new Date().toISOString()};
db.data.stories.push(story);db.write();res.json(story);
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/stories',(req,res)=>{
try{db.read();const cut=Date.now()-86400000;
const active=db.data.stories.filter(s=>new Date(s.createdAt).getTime()>cut);
if(active.length!==db.data.stories.length){db.data.stories=active;db.write();}
res.json(active);
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ NOTIFICATIONS ═══════════ */
app.get('/api/notifications',auth,(req,res)=>{
try{db.read();
const mine=db.data.notifications.filter(n=>n.userId===req.userId).reverse().slice(0,30);
const uids=[...new Set(mine.map(n=>n.fromUserId))];
const fromUsers=db.data.users.filter(u=>uids.includes(u.id)).map(sanitize).filter(Boolean);
res.json({notifications:mine,users:fromUsers,unreadCount:mine.filter(n=>!n.read).length});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/notifications/read',auth,(req,res)=>{
try{db.read();
db.data.notifications.forEach(n=>{if(n.userId===req.userId)n.read=true;});
db.write();res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ MESSAGES ═══════════ */
app.get('/api/messages/:friendId',auth,(req,res)=>{
try{db.read();
res.json(db.data.messages.filter(m=>
(m.senderId===req.userId&&m.receiverId===req.params.friendId)||
(m.senderId===req.params.friendId&&m.receiverId===req.userId)));
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/messages/:friendId',auth,(req,res)=>{
try{db.read();
if(!req.body.text||!req.body.text.trim())return res.status(400).json({error:'Empty'});
const m={id:Date.now().toString()+Math.random().toString(36).substr(2,5),
senderId:req.userId,receiverId:req.params.friendId,text:req.body.text.trim(),
reactions:{},read:false,createdAt:new Date().toISOString()};
db.data.messages.push(m);db.write();res.json(m);
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/messages/unread/count',auth,(req,res)=>{
try{db.read();
res.json({count:db.data.messages.filter(m=>m.receiverId===req.userId&&!m.read).length});
}catch(e){res.status(500).json({error:'Server error'});}});

app.post('/api/messages/:friendId/read',auth,(req,res)=>{
try{db.read();let ch=false;
db.data.messages.forEach(m=>{
if(m.senderId===req.params.friendId&&m.receiverId===req.userId&&!m.read){m.read=true;ch=true;}});
if(ch)db.write();res.json({success:true});
}catch(e){res.status(500).json({error:'Server error'});}});

app.get('/api/conversations/list',auth,(req,res)=>{
try{db.read();const conv={};
db.data.messages.forEach(m=>{
if(m.senderId===req.userId||m.receiverId===req.userId){
const oid=m.senderId===req.userId?m.receiverId:m.senderId;
if(!conv[oid]||new Date(m.createdAt)>new Date(conv[oid].last.createdAt))
conv[oid]={last:m,unread:0};}});
db.data.messages.forEach(m=>{
if(m.receiverId===req.userId&&!m.read&&conv[m.senderId])conv[m.senderId].unread++;});
const list=Object.entries(conv).map(([uid,d])=>{
const u=db.data.users.find(x=>x.id===uid);
return{user:u?sanitize(u):null,lastMessage:d.last,unreadCount:d.unread};})
.filter(c=>c.user).sort((a,b)=>new Date(b.lastMessage.createdAt)-new Date(a.lastMessage.createdAt));
res.json(list);
}catch(e){res.status(500).json({error:'Server error'});}});

/* ═══════════ HEALTH ═══════════ */
app.get('/api/health',(req,res)=>{
try{db.read();
res.json({ok:true,users:db.data.users.length,posts:db.data.posts.length,
messages:db.data.messages.length,stories:db.data.stories.length,
pendingSignups:db.data.pendingUsers.length,
activeTwoFactor:db.data.twoFactor.length,mailConfigured});
}catch(e){res.status(500).json({error:'Failed'});}});

/* ═══════════ /home — cache-free entry ═══════════ */
app.get('/home',(req,res)=>{
res.set('Cache-Control','no-store, no-cache, must-revalidate');
res.sendFile(path.join(__dirname,'public','index.html'));
});

/* ═══════════ MIGRATE USERNAMES ═══════════ */
db.read();
let mig=false;
db.data.users.forEach(u=>{if(!u.username){u.username=genUsername(u.name,db.data.users);mig=true;}});
if(mig)db.write();

/* ═══════════ START ═══════════ */
app.listen(PORT,()=>{
console.log('\n🚀 Nexivos v14 → http://localhost:'+PORT);
console.log('✉️ SMTP configured: '+mailConfigured);
console.log('📊 Health: http://localhost:'+PORT+'/api/health\n');
});
