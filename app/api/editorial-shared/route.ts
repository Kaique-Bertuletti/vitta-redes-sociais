import {
 identity,
 reply,
 sameOrigin,
 sb
} from '../_shared/security';

export const dynamic='force-dynamic';

export async function GET(req:Request){

 const publicView=
  new URL(req.url).searchParams.get('public')==='1';

 if(!await identity(req)){
  return reply({
   error:'Acesso não autorizado'
  },401);
 }

 try{

  const rows=await sb(
   '/rest/v1/editorial_state?id=eq.1&select=revision,state'
  );

  const row=rows[0];

  if(!row||!Array.isArray(row.state?.plans)){
   return reply({
    error:'Banco indisponível'
   },503);
  }

  if(!publicView)return reply(row);

  const plans=row.state.plans.filter(
   (p:unknown)=>
    obj(p)&&
    !p.match&&
    p.status!=='Publicado'&&
    [
     'id',
     'title',
     'date',
     'theme',
     'project',
     'format',
     'status'
    ].every(k=>typeof p[k]==='string')
  ).map((p:Record<string,unknown>)=>({
   id:p.id,
   title:p.title,
   date:p.date,
   theme:p.theme,
   project:p.project,
   format:p.format,
   status:p.status,
   caption:'',
   manual:true
  }));

  return reply({
   state:{
    plans,
    edits:{}
   }
  });

 }catch{

  return reply({
   error:'Banco indisponível'
  },503);

 }
}

const obj=(v:unknown):v is Record<string,unknown>=>
 !!v&&typeof v==='object'&&!Array.isArray(v);

const text=(v:unknown,n=500)=>
 typeof v==='string'&&v.length<=n;

export async function PUT(req:Request){

 if(!sameOrigin(req)){
  return reply({},403);
 }

 const u=await identity(req);

 if(!u||!['admin','marketing'].includes(u.role)){
  return reply({
   error:'Sem permissão de edição'
  },403);
 }

 try{

  const raw=await req.text();

  if(raw.length>1000000){
   return reply({
    error:'Limite de dados excedido'
   },413);
  }

  const {revision,state}=JSON.parse(raw);

  if(
   !Number.isSafeInteger(revision)||
   !obj(state)||
   !Array.isArray(state.plans)||
   !obj(state.edits)||
   state.plans.length>3000||
   Object.keys(state.edits).length>10000
  ){
   return reply({
    error:'Dados inválidos'
   },400);
  }

  const plans=state.plans.map(p=>{

   if(
    !obj(p)||
    !text(p.id,80)||
    !text(p.title)||
    !text(p.date,10)||
    !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))||
    !text(p.caption,10000)||
    ![
     'theme',
     'project',
     'format',
     'status'
    ].every(k=>text(p[k]))
   ){
    throw Error('Plano inválido');
   }

   return {
    id:p.id,
    title:p.title,
    date:p.date,
    caption:p.caption,
    theme:p.theme,
    project:p.project,
    format:p.format,
    status:p.status,
    owner:text(p.owner)?p.owner:'',
    match:text(p.match,80)?p.match:undefined,
    manual:true
   };

  });

  const edits=Object.fromEntries(

   Object.entries(state.edits).map(([id,e])=>{

    if(!/^\d{1,30}$/.test(id)||!obj(e)){
     throw Error('Classificação inválida');
    }

    return [
     id,
     Object.fromEntries(
      Object.entries(e).filter(
       ([k,v])=>
        [
         'title',
         'theme',
         'project',
         'reelKind'
        ].includes(k)&&text(v)
      )
     )
    ];

   })

  );

  const rows=await sb(
   '/rest/v1/editorial_state?id=eq.1&revision=eq.'+
   revision,
   {
    method:'PATCH',
    headers:{
     Prefer:'return=representation'
    },
    body:JSON.stringify({
     state:{
      plans,
      edits
     },
     revision:revision+1,
     updated_by:u.id,
     updated_at:new Date().toISOString()
    })
   }
  );

  return rows.length
   ?reply(rows[0])
   :reply({
    error:'Outra pessoa editou o calendário. Recarregue antes de salvar.'
   },409);

 }catch{

  return reply({
   error:'Não foi possível salvar os dados.'
  },400);

 }
}
