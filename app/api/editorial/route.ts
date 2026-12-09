import {identity,reply as deniedReply} from '../_shared/security';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Media = {
 collab?:boolean;
 author?:string;
 collabMetrics?:Record<string,number|null>;
 collabUpdatedAt?:string;
 username?:string;
 like_count?:number;
 comments_count?:number;
 total_views_count?:number;
 shares_count?:number;
 saved_count?:number;
 is_shared_to_feed?:boolean;
 id:string;
 caption?:string;
 media_type?:string;
 media_product_type?:string;
 media_url?:string;
 thumbnail_url?:string;
 permalink?:string;
 timestamp?:string;
};

type GraphPage = {
 data?:Media[];
 paging?:{
  next?:string;
  cursors?:{after?:string}
 };
 error?:{code?:number}
};

export async function GET(req:Request){

 const publicView=new URL(req.url).searchParams.get('public')==='1';

 if(!await identity(req)){
  return deniedReply({error:"Acesso não autorizado"},401);
 }

 const token=(
  process.env.INSTAGRAM_PREVIEW_ACCESS_TOKEN?.trim() ||
  process.env.INSTAGRAM_ACCESS_TOKEN?.trim()
 );

 const account=process.env.INSTAGRAM_ACCOUNT_ID?.trim();
 const headers={'Cache-Control':'private, no-store'};

 if(!token||!account||!/^\d+$/.test(account)){
  return NextResponse.json({
   error:'Credencial do Instagram não configurada.'
  },{status:503,headers});
 }

 const started=Date.now();
 const items=new Map<string,Media>();
 let after:string|undefined;
 const seen=new Set<string>();
 let complete=false;
 let feedField=true;

 try{

  for(let page=0;page<100&&Date.now()-started<25000;page++){

   const url=new URL(`https://graph.facebook.com/v27.0/${account}/media`);

   url.searchParams.set(
    'fields',
    'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp'
   );

   if(feedField){
    url.searchParams.set(
     'fields',
     url.searchParams.get('fields')+',is_shared_to_feed'
    );
   }

   url.searchParams.set('limit','100');

   if(after)url.searchParams.set('after',after);

   let res=await fetch(url,{
    headers:{Authorization:`Bearer ${token}`},
    cache:'no-store',
    signal:AbortSignal.timeout(8000)
   });

   let j:GraphPage=await res.json();

   if(feedField&&j.error?.code===100){

    feedField=false;

    url.searchParams.set(
     'fields',
     url.searchParams.get('fields')!.replace(',is_shared_to_feed','')
    );

    res=await fetch(url,{
     headers:{Authorization:`Bearer ${token}`},
     cache:'no-store',
     signal:AbortSignal.timeout(8000)
    });

    j=await res.json();
   }

   if(!res.ok||j.error||!Array.isArray(j.data)){
    throw new Error(
     `Meta recusou a consulta (HTTP ${res.status}, código ${j.error?.code??'—'}).`
    );
   }

   for(const m of j.data){

    if(m.id&&m.timestamp){

     items.set(m.id,{
      id:m.id,
      is_shared_to_feed:
       typeof m.is_shared_to_feed==='boolean'
        ?m.is_shared_to_feed
        :undefined,
      caption:m.caption,
      media_type:m.media_type,
      media_product_type:m.media_product_type,
      media_url:
       m.media_type==='IMAGE'||m.media_type==='CAROUSEL_ALBUM'
        ?m.media_url
        :undefined,
      thumbnail_url:m.thumbnail_url,
      permalink:m.permalink,
      timestamp:m.timestamp
     });
    }
   }

   if(!j.paging?.next){
    complete=true;
    break;
   }

   after=j.paging.cursors?.after;

   if(!after||seen.has(after))break;

   seen.add(after);
  }

  let collabComplete=false;
  const collabs=new Map<string,Media>();

  const shortcode=(link?:string)=>{

   try{

    const p=new URL(link||'');

    return p.protocol==='https:'&&
     ['www.instagram.com','instagram.com'].includes(p.hostname)
      ?p.pathname.match(/^\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)\/?$/)?.[1]
      :undefined;

   }catch{
    return undefined;
   }
  };

  const safeNum=(n:unknown)=>
   typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:null;

  try{

   let cursor:string|undefined;
   const visited=new Set<string>();

   for(let page=0;page<100&&Date.now()-started<49000;page++){

    const u=new URL(
     `https://graph.facebook.com/v27.0/${account}/collaborative_media`
    );

    u.searchParams.set(
     'fields',
     'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,username,like_count,comments_count,total_views_count,shares_count,saved_count'
    );

    u.searchParams.set('limit','50');

    if(cursor)u.searchParams.set('after',cursor);

    let r=await fetch(u,{
     headers:{Authorization:`Bearer ${token}`},
     cache:'no-store',
     signal:AbortSignal.timeout(8000)
    });

    let j:GraphPage=await r.json();

    if(j.error?.code===100){

     u.searchParams.set(
      'fields',
      'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,username'
     );

     r=await fetch(u,{
      headers:{Authorization:`Bearer ${token}`},
      cache:'no-store',
      signal:AbortSignal.timeout(6500)
     });

     j=await r.json();
    }

    if(!r.ok||j.error||!Array.isArray(j.data))break;

    for(const m of j.data){

     if(
      !/^\d{1,30}$/.test(m.id)||
      !m.timestamp||
      !Number.isFinite(Date.parse(m.timestamp))||
      !shortcode(m.permalink)||
      !['FEED','REELS'].includes(m.media_product_type||'')
     )continue;

     if(m.username?.toLowerCase()==='vittaemsaopaulo')continue;

     collabs.set(m.id,{
      id:m.id,
      caption:m.caption,
      media_type:m.media_type,
      media_product_type:m.media_product_type,
      media_url:
       m.media_type==='IMAGE'||m.media_type==='CAROUSEL_ALBUM'
        ?m.media_url
        :undefined,
      thumbnail_url:m.thumbnail_url,
      permalink:m.permalink,
      timestamp:m.timestamp,
      collab:true,
      author:m.username,
      collabMetrics:{
       views:safeNum(m.total_views_count),
       likes:safeNum(m.like_count),
       comments:safeNum(m.comments_count),
       shares:safeNum(m.shares_count),
       saved:safeNum(m.saved_count),
       reach:null
      },
      collabUpdatedAt:new Date().toISOString()
     });
    }

    if(!j.paging?.next){
     collabComplete=true;
     break;
    }

    cursor=j.paging.cursors?.after;

    if(!cursor||visited.has(cursor))break;

    visited.add(cursor);
   }

  }catch{
   // Mantém o calendário disponível caso a consulta
   // de colaborações apresente alguma falha.
  }

  const codes=new Map<string,string>();

  for(const m of items.values()){

   const code=shortcode(m.permalink);

   if(code)codes.set(code,m.id);
  }

  for(const m of collabs.values()){

   const code=shortcode(m.permalink);

   const duplicate=
    items.has(m.id)
     ?m.id
     :code
      ?codes.get(code)
      :undefined;

   if(duplicate){

    const old=items.get(duplicate)!;

    items.set(duplicate,{
     ...old,
     ...m,
     id:duplicate,
     thumbnail_url:m.thumbnail_url||old.thumbnail_url,
     media_url:m.media_url||old.media_url
    });

   }else{

    items.set(m.id,m);

    if(code)codes.set(code,m.id);
   }
  }

  const visible=[...items.values()].filter(m=>{

   if(!publicView)return true;

   try{

    const p=new URL(m.permalink||'');

    if(
     p.protocol!=='https:'||
     !['www.instagram.com','instagram.com'].includes(p.hostname)||
     !/^\/(p|reel|tv)\/[A-Za-z0-9_-]+\/?$/.test(p.pathname)
    )return false;

    return m.collab===true||
     m.media_product_type==='FEED'||
     (
      m.media_product_type==='REELS'&&
      m.is_shared_to_feed===true
     );

   }catch{
    return false;
   }
  });

  const publicImage=(value?:string)=>{

   try{

    const u=new URL(value||'');

    return u.protocol==='https:'&&
     /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname)&&
     !u.username&&
     !u.password
      ?u.href
      :undefined;

   }catch{
    return undefined;
   }
  };

  const result=publicView
   ?visible.map(({
    id,
    caption,
    media_type,
    media_product_type,
    is_shared_to_feed,
    permalink,
    timestamp,
    media_url,
    thumbnail_url,
    collab,
    author,
    collabMetrics,
    collabUpdatedAt
   })=>({
    id,
    caption,
    media_type,
    media_product_type,
    is_shared_to_feed,
    permalink,
    timestamp,
    collab,
    author,
    collabMetrics,
    collabUpdatedAt,
    media_url:publicImage(media_url),
    thumbnail_url:publicImage(thumbnail_url)
   }))
   :visible;

  return NextResponse.json({
   items:result,
   complete:complete&&collabComplete,
   collabComplete,
   updatedAt:new Date().toISOString()
  },{headers});

 }catch(e){

  return NextResponse.json({
   error:
    e instanceof Error&&e.message.startsWith('Meta recusou')
     ?e.message
     :'Não foi possível consultar o Instagram. Tente novamente.'
  },{status:502,headers});
 }
}
