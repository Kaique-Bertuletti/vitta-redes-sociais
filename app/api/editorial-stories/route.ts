import {
 identity,
 reply,
 sb,
 config
} from '../_shared/security';

export const dynamic='force-dynamic';

export async function GET(req:Request){

 const guest=
  new URL(req.url).searchParams.get('public')==='1';

 if(!await identity(req)){
  return reply({
   error:'Acesso não autorizado'
  },401);
 }

 try{

  const rows=await sb(
   '/rest/v1/instagram_stories?select='+
   (
    guest
     ?'id,media_type,published_at,storage_path,views,reach,insights_synced_at'
     :'id,title,media_type,published_at,storage_path,views,reach,insights_synced_at'
   )+
   (guest?'&source=eq.instagram_api':'')+
   '&order=published_at.desc&limit=1000'
  );

  const logs=await sb(
   '/rest/v1/sync_logs?sync_type=eq.stories&select=status,finished_at&order=started_at.desc&limit=1'
  );

  const {url}=config();

  const items=await Promise.all(

   rows.map(async (s:{
    id:string;
    title:string;
    media_type:string;
    published_at:string;
    storage_path:string|null;
    views:number|null;
    reach:number|null;
    insights_synced_at:string|null;
   })=>{

    let image;

    if(
     s.storage_path&&
     /^\d+\.(jpg|png|webp)$/.test(s.storage_path)
    ){

     try{

      const j=await sb(
       '/storage/v1/object/sign/instagram-stories/'+
       s.storage_path,
       {
        method:'POST',
        body:JSON.stringify({
         expiresIn:1800
        })
       }
      );

      if(
       typeof j.signedURL==='string'&&
       j.signedURL.startsWith(
        '/object/sign/instagram-stories/'
       )
      ){

       image=url+'/storage/v1'+j.signedURL;

      }

     }catch{
      // Mantém o registro disponível mesmo
      // quando a miniatura não pode ser carregada.
     }
    }

    return {
     id:s.id,
     caption:guest?'Story':s.title||'Story',
     media_type:s.media_type,
     media_product_type:'STORY',
     timestamp:s.published_at,
     thumbnail_url:image,
     views:s.views??null,
     reach:s.reach??null,
     insights_synced_at:s.insights_synced_at??null
    };

   })

  );

  return reply({
   items,
   lastSync:logs[0]??null,
   partial:rows.length===1000
  });

 }catch{

  return reply({
   error:'Histórico de Stories indisponível'
  },503);

 }
}
