import {config,identity,reply,sameOrigin} from '../_shared/security';
export const dynamic='force-dynamic';
export async function GET(req:Request){const user=await identity(req);return user?reply(user):reply({error:'Entre para acessar o editorial.'},401)}
export async function POST(req:Request){if(!sameOrigin(req))return reply({error:'Origem inválida'},403);try{const {email,password,remember}=await req.json();if(typeof email!=='string'||typeof password!=='string'||email.length>254||password.length>256)return reply({error:'Dados inválidos'},400);const {url,key}=config();const r=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password}),cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)return reply({error:'Credenciais inválidas ou acesso indisponível.'},401);const j=await r.json();const cookie=`vitta_editorial=${j.access_token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.min(3600,j.expires_in||3600)}`;const user=await identity(new Request(req.url,{headers:{cookie:'vitta_editorial='+j.access_token}}));if(!user)return reply({error:'Usuário sem perfil autorizado.'},403);const res=reply(user);res.headers.set('Set-Cookie',cookie);res.headers.append('Set-Cookie',remember===true&&typeof j.refresh_token==='string'?refreshCookie(j.refresh_token):refreshCookie('',0));return res;}catch{return reply({error:'Não foi possível entrar.'},503)}}
export async function DELETE(req:Request){if(!sameOrigin(req))return reply({},403);const r=reply({ok:true});r.headers.set('Set-Cookie','vitta_editorial=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');r.headers.append('Set-Cookie',refreshCookie('',0));return r;}

const refreshCookie=(token:string,age=604800)=>`vitta_editorial_refresh=${encodeURIComponent(token)}; Path=/api/editorial-login; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
export async function PUT(req:Request){
 if(!sameOrigin(req))return reply({error:'Origem inválida'},403);
 const current=await identity(req);if(current)return reply(current);
 const raw=req.headers.get('cookie')?.match(/(?:^|;\s*)vitta_editorial_refresh=([^;]+)/)?.[1];
 if(!raw)return reply({error:'Entre para consultar os registros.'},401);
 try{
  const {url,key}=config();
  const r=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:decodeURIComponent(raw)}),cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)return reply({error:'Sessão indisponível.'},r.status>=500?503:401);
  const j=await r.json();
  if(typeof j.access_token!=='string'||typeof j.refresh_token!=='string')return reply({error:'Sessão inválida.'},401);
  const user=await identity(new Request(req.url,{headers:{cookie:'vitta_editorial='+j.access_token}}));
  if(!user){const res=reply({error:'Perfil sem acesso.'},403);res.headers.append('Set-Cookie',refreshCookie('',0));return res;}
  const res=reply(user);res.headers.append('Set-Cookie',`vitta_editorial=${j.access_token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.min(3600,j.expires_in||3600)}`);res.headers.append('Set-Cookie',refreshCookie(j.refresh_token));return res;
 }catch{return reply({error:'Não foi possível renovar a sessão.'},503);}
}
