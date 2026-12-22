import { useEffect, useMemo, useState } from 'react';
import { Heart, Search, Sparkles, Gift, Link2, Play, Plus, LogIn, LogOut, Eye, EyeOff } from 'lucide-react';

const categories = ['Todos','Amor','Flores','Animais fofos','Aniversário','Amizade','Bom dia','Boa tarde','Boa noite','Saudade','Agradecimento'];
const samples = [
  {id:'sample-1',title:'Buquê de rosas',category:'Flores',emoji:'💐',color:'#ffe4ed'},
  {id:'sample-2',title:'Ursinho apaixonado',category:'Amor',emoji:'🧸',color:'#fce8d8'},
  {id:'sample-3',title:'Gatinho carinhoso',category:'Animais fofos',emoji:'🐱',color:'#eee7ff'},
  {id:'sample-4',title:'Borboletas',category:'Amizade',emoji:'🦋',color:'#e2f5ff'},
  {id:'sample-5',title:'Girassóis',category:'Flores',emoji:'🌻',color:'#fff3cf'},
  {id:'sample-6',title:'Parabéns especial',category:'Aniversário',emoji:'🎂',color:'#ffe4d6'},
  {id:'sample-7',title:'Bom dia florido',category:'Bom dia',emoji:'🌷',color:'#ffe5ef'},
  {id:'sample-8',title:'Coelhinho fofo',category:'Animais fofos',emoji:'🐰',color:'#f2eaff'},
  {id:'sample-9',title:'Coração com carinho',category:'Amor',emoji:'💌',color:'#ffe2e7'}
];
const tokenKey = 'correio_animado_session';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
async function api(path, options = {}) {
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(API_BASE + path, {
    ...options,
    headers: { 'Content-Type':'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a solicitação.');
  return data;
}
function cloudinaryTransform(url,transform){return typeof url==='string'?url.replace('/upload/','/upload/'+transform+'/'):'';}
function cloudinaryPoster(url){return typeof url==='string'?url.replace('/upload/','/upload/so_0,f_jpg/'):'';}
function SurprisePage() {
  const [card,setCard] = useState(null), [opened,setOpened] = useState(false), [error,setError] = useState('');
  useEffect(() => {
    const token = window.location.pathname.split('/').filter(Boolean).pop();
    api('/api/cards/shared/' + encodeURIComponent(token)).then(d=>setCard(d.card)).catch(e=>setError(e.message));
  },[]);
  return <main className="surprise-page"><div className="surprise-box">
    {error ? <><div className="big-emoji">💌</div><h1>Surpresa não encontrada</h1><p>{error}</p></> : !card ? <p>Preparando sua surpresa…</p> : <>
      <div className="eyebrow">UMA MENSAGEM ESPECIAL</div>
      <button className="gift-open" onClick={()=>setOpened(true)} aria-label="Abrir presente">{opened ? '💖' : '🎁'}</button>
      <h1>{opened ? (card.recipient_name || 'Para você') : 'Você recebeu um presente!'}</h1>
      {opened ? <>{card.settings?.animationTitle&&<h2>{card.settings.animationTitle}</h2>}<p className="surprise-message">{card.message}</p><p>Com carinho, {card.sender_name || 'alguém especial'} ♥</p><p className="surprise-cta">Também crie sua surpresa em <a href={window.location.origin}>{window.location.host}</a></p>{card.uploaded_media_type==='video'&&card.uploaded_media_url&&<><video controls playsInline src={card.uploaded_media_url}/><div className="download-options"><a className="secondary" href={cloudinaryTransform(card.uploaded_media_url,'fl_attachment,f_mp4')} target="_blank" rel="noreferrer">Abrir / baixar MP4</a><a className="secondary" href={cloudinaryTransform(card.uploaded_media_url,'fl_attachment,f_gif')} target="_blank" rel="noreferrer">Abrir GIF animado</a></div></>} {card.uploaded_media_type==='image'&&card.uploaded_media_url&&<img src={card.uploaded_media_url} alt="Imagem da surpresa"/>} {!card.uploaded_media_url&&card.media_type==='video'&&card.media_url&&<video controls playsInline src={card.media_url}/>} {!card.uploaded_media_url&&card.media_type!=='video'&&card.media_url&&<img src={card.thumbnail_url||card.media_url} alt={card.animation_title||'Animação'}/>} {!card.uploaded_media_url&&!card.media_url&&<div className="big-emoji">{card.settings?.animationEmoji||'💌'}</div>} {card.uploaded_audio_url&&<audio controls src={card.uploaded_audio_url}/} {card.rendered_mp4_url && <video controls playsInline src={card.rendered_mp4_url}/>} </> : <p>Toque no presente para revelar sua mensagem.</p>}
    </>}
  </div></main>;
}
function SubscriptionReturnPage(){
  const [status,setStatus]=useState('Verificando o pagamento com o Mercado Pago…');
  const [active,setActive]=useState(false);
  useEffect(()=>{
    let timer;
    let attempts=0;
    const check=async()=>{
      attempts++;
      try{
        const data=await api('/api/subscriptions/me');
        if(data.subscription?.status==='active'){setActive(true);setStatus('Assinatura confirmada. Sua criação de cartões está liberada.');if(timer)clearInterval(timer);}
        else setStatus(data.subscription?.status==='pending'?'Pagamento recebido ou em processamento. Aguardando confirmação segura do Mercado Pago…':'Ainda aguardando a confirmação do pagamento…');
      }catch(error){setStatus(error.message);}
      if(attempts>=15&&timer)clearInterval(timer);
    };
    check();timer=setInterval(check,4000);
    return ()=>{if(timer)clearInterval(timer);};
  },[]);
  return <main className="surprise-page"><div className="surprise-box"><div className="eyebrow">ASSINATURA CORREIO ANIMADO</div><div className="big-emoji">{active?'💖':'⏳'}</div><h1>{active?'Tudo certo!':'Estamos confirmando'}</h1><p>{status}</p><a className="primary" href="/">Voltar ao Correio Animado</a></div></main>;
}
export default function App(){
 const isSurprise = window.location.pathname.startsWith('/surpresa/');
 const isSubscriptionReturn = window.location.pathname.startsWith('/assinatura/retorno');
 const [category,setCategory]=useState('Todos'),[search,setSearch]=useState(''),[selected,setSelected]=useState(samples[0]),[to,setTo]=useState(''),[from,setFrom]=useState(''),[message,setMessage]=useState('Uma mensagem especial para você!'),[fontColor,setFontColor]=useState('#672b8f'),[duration,setDuration]=useState(7);
 const [apiStatus,setApiStatus]=useState('Verificando conexão…'),[items,setItems]=useState(samples),[user,setUser]=useState(null),[subscription,setSubscription]=useState({status:'inactive'}),[mode,setMode]=useState('login'),[name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[bootstrapToken,setBootstrapToken]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[shareUrl,setShareUrl]=useState(''),[uploadedMedia,setUploadedMedia]=useState(null),[uploadedAudio,setUploadedAudio]=useState(null),[myCards,setMyCards]=useState([]),[adminOverview,setAdminOverview]=useState(null),[adminAnimations,setAdminAnimations]=useState([]),[adminSubscriptions,setAdminSubscriptions]=useState([]),[adminPayments,setAdminPayments]=useState([]),[adminTitle,setAdminTitle]=useState(''),[adminCategory,setAdminCategory]=useState('Flores'),[adminDescription,setAdminDescription]=useState(''),[adminAsset,setAdminAsset]=useState(null);
 useEffect(()=>{
   api('/api/health').then(d=>{const missing=[!d.integrations?.cloudinary&&'Cloudinary',!d.integrations?.mercadoPago&&'Mercado Pago',!d.integrations?.webhook&&'Webhook',!d.integrations?.publicUrl&&'URL pública'];setApiStatus(d.database==='connected'?(missing.filter(Boolean).length?'API e banco conectados; falta configurar '+missing.filter(Boolean).join(', '):'API, banco e integrações conectados'):d.database==='not_configured'?'API ativa; banco aguardando configuração':'API ativa; banco com erro');}).catch(()=>setApiStatus('API aguardando configuração'));
   api('/api/templates').then(d=>{if(d.items?.length){setItems(d.items.map((x,i)=>({...x,emoji:['💐','🧸','🐱','🦋','🌻','🎂','🌷','🐰','💌'][i%9],color:['#ffe4ed','#fce8d8','#eee7ff','#e2f5ff'][i%4]})));}}).catch(()=>{});
   const saved=sessionStorage.getItem(tokenKey);
   if(saved) api('/api/me').then(d=>{setUser(d.user);loadMyCards();if(d.user.role==='admin')loadAdmin();return api('/api/subscriptions/me');}).then(d=>setSubscription(d.subscription)).catch(()=>{sessionStorage.removeItem(tokenKey);});
 },[]);
 const filtered=useMemo(()=>items.filter(x=>(category==='Todos'||x.category===category)&&x.title.toLowerCase().includes(search.toLowerCase())),[category,search,items]);
 if(isSurprise) return <SurprisePage/>;
 if(isSubscriptionReturn) return <SubscriptionReturnPage/>;
 async function submitAuth(e){
   e.preventDefault(); setBusy(true); setNotice('');
   try { const d=await api(mode==='register'?'/api/auth/register':'/api/auth/login',{method:'POST',body:JSON.stringify(mode==='register'?{name,email,password}:{email,password})});
     sessionStorage.setItem(tokenKey,d.token);setUser(d.user);loadMyCards();if(d.user.role==='admin')loadAdmin();const sub=await api('/api/subscriptions/me');setSubscription(sub.subscription);setNotice('Acesso à conta realizado com sucesso.');
   } catch(e){setNotice(e.message);} finally{setBusy(false);}
 }
 async function cancelSubscription(){
   if(!window.confirm('Deseja realmente cancelar a renovação da assinatura?'))return;
   setBusy(true);setNotice('');
   try{await api('/api/subscriptions/cancel',{method:'POST',body:'{}'});const d=await api('/api/subscriptions/me');setSubscription(d.subscription);setNotice('Assinatura cancelada no Mercado Pago.');}
   catch(e){setNotice(e.message);}finally{setBusy(false);}
 }
 async function startCheckout(){
   setBusy(true);setNotice('');
   try {const d=await api('/api/subscriptions/checkout',{method:'POST',body:'{}'});if(!d.checkoutUrl)throw new Error('O Mercado Pago não retornou o endereço de pagamento.');window.location.assign(d.checkoutUrl);}
   catch(e){setNotice(e.message);setBusy(false);}
 }
 async function loadMyCards(){try{const data=await api('/api/cards/mine');setMyCards(data.items||[]);}catch(e){setMyCards([]);}}
 async function loadAdmin(){try{const [overview,list,subs,payments]=await Promise.all([api('/api/admin/overview'),api('/api/admin/animations'),api('/api/admin/subscriptions'),api('/api/admin/payments')]);setAdminOverview(overview);setAdminAnimations(list.items||[]);setAdminSubscriptions(subs.items||[]);setAdminPayments(payments.items||[]);}catch(e){setNotice(e.message);}}
 async function uploadAdminAsset(file){if(!file)return;if(file.size>50*1024*1024){setNotice('O arquivo deve ter até 50 MB.');return;}const type=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':null;if(!type){setNotice('Selecione uma imagem ou vídeo.');return;}setBusy(true);try{const signed=await api('/api/admin/media/signature',{method:'POST',body:'{}'});const form=new FormData();form.append('file',file);form.append('api_key',signed.apiKey);form.append('timestamp',String(signed.timestamp));form.append('folder',signed.folder);form.append('signature',signed.signature);const response=await fetch('https://api.cloudinary.com/v1_1/'+encodeURIComponent(signed.cloudName)+'/auto/upload',{method:'POST',body:form});const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'Falha no upload.');setAdminAsset({url:data.secure_url,type});setNotice('Arquivo do catálogo enviado.');}catch(e){setNotice(e.message);}finally{setBusy(false);}}
 async function createAdminAnimation(){if(!adminTitle.trim()||!adminCategory.trim())return;setBusy(true);try{await api('/api/admin/animations',{method:'POST',body:JSON.stringify({title:adminTitle,category:adminCategory,description:adminDescription,mediaUrl:adminAsset?.url||null,thumbnailUrl:adminAsset?.type==='image'?adminAsset.url:null,mediaType:adminAsset?.type||'animation'})});setAdminTitle('');setAdminDescription('');setAdminAsset(null);await loadAdmin();setNotice('Modelo cadastrado no catálogo.');}catch(e){setNotice(e.message);}finally{setBusy(false);}}
 async function uploadMedia(file){
   if(!file)return;
   if(file.size>50*1024*1024){setNotice('O arquivo deve ter até 50 MB.');return;}
   if(!user||subscription.status!=='active'){setNotice('Entre e ative sua assinatura antes de enviar mídia.');return;}
   const type=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':file.type.startsWith('audio/')?'audio':null;
   if(!type){setNotice('Selecione uma imagem, vídeo ou áudio.');return;}
   setBusy(true);setNotice('Preparando envio seguro…');
   try{
     const signed=await api('/api/media/signature',{method:'POST',body:'{}'});
     const form=new FormData();form.append('file',file);form.append('api_key',signed.apiKey);form.append('timestamp',String(signed.timestamp));form.append('folder',signed.folder);form.append('signature',signed.signature);
     const response=await fetch('https://api.cloudinary.com/v1_1/'+encodeURIComponent(signed.cloudName)+'/auto/upload',{method:'POST',body:form});
     const result=await response.json();
     if(!response.ok)throw new Error(result.error?.message||'Falha no envio da mídia.');
     if(type==='audio')setUploadedAudio({url:result.secure_url,type});else setUploadedMedia({url:result.secure_url,type});setNotice('Mídia enviada e armazenada com sucesso.');
   }catch(e){setNotice(e.message);}finally{setBusy(false);}
 }
 async function renderAnimatedCard(){
   if(!user||subscription.status!=='active'){setNotice('Entre e ative sua assinatura antes de renderizar.');return;}
   if(typeof MediaRecorder==='undefined'){setNotice('Este navegador não oferece gravação de vídeo. Use um navegador atualizado.');return;}
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;
   const ctx=canvas.getContext('2d');if(!ctx){setNotice('Não foi possível iniciar o renderizador.');return;}
   ctx.scale(2/3,2/3);
   let artwork=null,sourceVideo=null;
   const videoUrl=uploadedMedia?.type==='video'?uploadedMedia.url:(selected.media_type==='video'?selected.media_url:null);
   const artworkUrl=uploadedMedia?.type==='image'?uploadedMedia.url:selected.thumbnail_url||(selected.media_type==='image'?selected.media_url:null);
   if(videoUrl){sourceVideo=document.createElement('video');sourceVideo.crossOrigin='anonymous';sourceVideo.muted=true;sourceVideo.loop=true;sourceVideo.playsInline=true;sourceVideo.preload='auto';sourceVideo.src=videoUrl;await new Promise(resolve=>{sourceVideo.onloadeddata=resolve;sourceVideo.onerror=resolve;});if(sourceVideo.videoWidth&&sourceVideo.videoHeight){try{await sourceVideo.play();}catch{sourceVideo=null;}}else sourceVideo=null;}
   if(artworkUrl){artwork=new Image();artwork.crossOrigin='anonymous';await new Promise(resolve=>{artwork.onload=resolve;artwork.onerror=resolve;artwork.src=artworkUrl;});if(!artwork.complete||!artwork.naturalWidth)artwork=null;}
   const stream=canvas.captureStream(30);
   let audioElement=null,audioContext=null;
   const AudioContextClass=window.AudioContext||window.webkitAudioContext;
   if(uploadedAudio&&AudioContextClass){
     try{
       audioContext=new AudioContextClass();await audioContext.resume();
       audioElement=new Audio();audioElement.crossOrigin='anonymous';audioElement.src=uploadedAudio.url;
       const source=audioContext.createMediaElementSource(audioElement);const destination=audioContext.createMediaStreamDestination();
       source.connect(destination);source.connect(audioContext.destination);await audioElement.play();
       destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
     }catch(error){setNotice('O vídeo será gerado sem música neste navegador. A música continuará no link surpresa.');}
   }
   const mime=typeof MediaRecorder.isTypeSupported==='function'?['video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type)):'video/webm';
   if(!mime){setNotice('Este navegador não oferece um formato de vídeo compatível.');return;}
   const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000});
   const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onstop=()=>{audioElement?.pause();sourceVideo?.pause();audioContext?.close();stream.getTracks().forEach(track=>track.stop());const blob=new Blob(chunks,{type:mime});const ext=mime.includes('mp4')?'mp4':'webm';const file=new File([blob],'correio-animado.'+ext,{type:mime});uploadMedia(file);};
   const totalDuration=duration*1000;const started=performance.now();setBusy(true);setNotice('Renderizando seu cartão animado…');
   const draw=now=>{
     const elapsed=now-started;const progress=Math.min(elapsed/totalDuration,1);
     const gradient=ctx.createLinearGradient(0,0,1080,1920);gradient.addColorStop(0,'#faeefa');gradient.addColorStop(1,'#ffe7ef');ctx.fillStyle=gradient;ctx.fillRect(0,0,1080,1920);
     ctx.textAlign='center';ctx.fillStyle='#c45a92';ctx.font='bold 38px Arial';ctx.fillText('CORREIO ANIMADO',540,170);
     const bob=Math.sin(elapsed/360)*22;if(sourceVideo&&sourceVideo.readyState>=2){ctx.save();ctx.translate(540,420+bob);ctx.beginPath();ctx.arc(0,0,205,0,Math.PI*2);ctx.clip();const scale=Math.max(410/sourceVideo.videoWidth,410/sourceVideo.videoHeight);const width=sourceVideo.videoWidth*scale,height=sourceVideo.videoHeight*scale;ctx.drawImage(sourceVideo,-width/2,-height/2,width,height);ctx.restore();}else if(artwork){ctx.save();ctx.translate(540,420+bob);ctx.beginPath();ctx.arc(0,0,205,0,Math.PI*2);ctx.clip();ctx.drawImage(artwork,-205,-205,410,410);ctx.restore();}else{ctx.font='220px Arial';ctx.fillText(selected.emoji||'💌',540,530+bob);}
     ctx.fillStyle=fontColor;ctx.font='bold 66px Georgia';ctx.fillText(to||'Alguém especial',540,720);
     ctx.font='42px Arial';ctx.fillStyle='#53365f';
     const words=message.split(/\s+/);let line='',lines=[],maxWidth=850;
     for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;}if(line)lines.push(line);
     lines.slice(0,5).forEach((text,index)=>ctx.fillText(text,540,850+index*62));
     ctx.font='bold 38px Georgia';ctx.fillStyle='#8d4d83';ctx.fillText('Com carinho, '+(from||'alguém especial')+' ♥',540,1250);
     for(let n=0;n<24;n++){const x=(n*173+elapsed*0.035)%1080;const y=(n*97+elapsed*0.11)%1500+180;ctx.globalAlpha=.2+((n%4)*.12);ctx.font='32px Arial';ctx.fillStyle='#d86b9e';ctx.fillText(n%2?'♥':'✦',x,y);}ctx.globalAlpha=1;
     if(elapsed>totalDuration-2300){const fade=Math.min((elapsed-(totalDuration-2300))/700,1);ctx.fillStyle='rgba(54,28,67,'+(.82*fade)+')';ctx.fillRect(0,0,1080,1920);ctx.fillStyle='#fff';ctx.font='bold 62px Georgia';ctx.fillText('Envie carinho pelo mundo.',540,780);ctx.font='42px Arial';ctx.fillText('Crie sua próxima surpresa em:',540,900);ctx.font='bold 52px Arial';ctx.fillText(window.location.host,540,1000);ctx.font='34px Arial';ctx.fillText('Correio Animado • R$ 5,00 por mês',540,1100);}
     if(elapsed<totalDuration)requestAnimationFrame(draw);else recorder.stop();
   };
   recorder.start();requestAnimationFrame(draw);
 }
 async function createCard(){
   setBusy(true);setNotice('');setShareUrl('');
   try {const d=await api('/api/cards',{method:'POST',body:JSON.stringify({recipientName:to,senderName:from,message,animationId:typeof selected.id==='string'&&!selected.id.startsWith('sample-')?selected.id:null,mediaUrl:uploadedMedia?.url||null,mediaType:uploadedMedia?.type||null,audioUrl:uploadedAudio?.url||null,settings:{fontColor,duration,animationEmoji:selected.emoji,animationTitle:selected.title}})});setShareUrl(d.shareUrl);loadMyCards();setNotice('Link surpresa criado. Copie e envie para quem você quiser.');}
   catch(e){setNotice(e.message);} finally{setBusy(false);}
 }
 async function activateFirstAdmin(){if(!user||!bootstrapToken.trim()){setNotice('Informe o código temporário configurado no Render.');return;}setBusy(true);setNotice('');try{const data=await api('/api/admin/bootstrap',{method:'POST',body:JSON.stringify({email:user.email}),headers:{'x-admin-bootstrap-token':bootstrapToken.trim()}});sessionStorage.setItem(tokenKey,data.token);setUser(data.user);setBootstrapToken('');await loadAdmin();setNotice('Administrador ativado. Remova ADMIN_BOOTSTRAP_TOKEN do Render e faça o redeploy para encerrar a ativação inicial.');}catch(e){setNotice(e.message);}finally{setBusy(false);}}
 function logout(){sessionStorage.removeItem(tokenKey);setUser(null);setSubscription({status:'inactive'});setNotice('Você saiu da sua conta.');}
 return <div className="app">
  <header><a className="brand" href="#"><span className="brand-icon"><Heart fill="currentColor"/></span> correio<span>animado</span></a><nav><a href="#catalogo">Explorar</a><a href="#como-funciona">Como funciona</a><a href="#planos">Assinatura</a></nav>{user?<button className="login" onClick={logout}><LogOut size={17}/> Sair</button>:<a className="login" href="#conta"><LogIn size={17}/> Entrar</a>}</header>
  <main><section className="hero"><div className="hero-copy"><div className="eyebrow"><Sparkles size={15}/> Pequenos gestos, grandes emoções</div><h1>Transforme carinho em uma <em>surpresa animada.</em></h1><p>Crie cartões personalizados com animações, música e mensagens que chegam direto ao coração.</p><div className="hero-actions"><a className="primary" href="#catalogo">Criar meu cartão <Sparkles size={17}/></a><a className="secondary" href="#como-funciona">Conhecer a plataforma</a></div><small><span className="status-dot"/> {apiStatus}</small></div><div className="hero-art"><div className="orbit orbit-one"></div><div className="orbit orbit-two"></div><div className="floating-card"><span>PARA VOCÊ</span><div className="big-emoji">💌</div><strong>Com carinho</strong><p>Uma surpresa feita especialmente para você.</p><div className="card-hearts">♥ ♥ ♥</div></div><span className="float flower">🌸</span><span className="float bear">🧸</span><span className="float sparkle">✨</span></div></section>
  <section className="catalog" id="catalogo"><div className="section-heading"><div><div className="eyebrow">UM MUNDO DE POSSIBILIDADES</div><h2>Escolha uma emoção</h2><p>Encontre a animação perfeita para dizer o que sente.</p></div><div className="search"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar animação..."/></div></div><div className="chips">{categories.map(c=><button key={c} className={category===c?'chip active':'chip'} onClick={()=>setCategory(c)}>{c}</button>)}</div><div className="cards">{filtered.map((item,i)=><article className="template" key={item.id} onClick={()=>setSelected(item)}><div className="template-art" style={{background:item.color}}>{(item.thumbnail_url||(item.media_type==='image'&&item.media_url))?<img src={item.thumbnail_url||item.media_url} alt={item.title}/>:item.media_type==='video'&&item.media_url?<img src={cloudinaryPoster(item.media_url)} alt={item.title}/>:<span>{item.emoji}</span>}<i>✦</i></div><div className="template-info"><div><strong>{item.title}</strong><small>{item.category}</small></div><button aria-label="Selecionar"><Plus size={18}/></button></div></article>)}</div></section>
  <section className="editor" id="como-funciona"><div className="section-heading"><div><div className="eyebrow">SEU TOQUE ESPECIAL</div><h2>Personalize sua mensagem</h2><p>Escolha um modelo e deixe a mensagem com a sua cara.</p></div></div><div className="editor-grid"><div className="preview" style={{background:selected.color||'#ffe4ed'}}><div className="preview-label">PRÉ-VISUALIZAÇÃO</div>{uploadedMedia?.type==='video'?<video className="editor-media" controls src={uploadedMedia.url}/>:uploadedMedia?.type==='image'?<img className="editor-media" src={uploadedMedia.url} alt="Mídia do cartão"/>:uploadedMedia?.type==='audio'?<audio controls src={uploadedMedia.url}/>:(selected.thumbnail_url||(selected.media_type==='image'&&selected.media_url))?<img className="editor-media" src={selected.thumbnail_url||selected.media_url} alt={selected.title}/>:selected.media_type==='video'&&selected.media_url?<video className="editor-media" muted playsInline controls src={selected.media_url}/>:<div className="preview-emoji">{selected.emoji||'💌'}</div>}<h3 style={{color:fontColor}}>{to||'Alguém especial'},</h3><p style={{color:fontColor}}>{message}</p><small>Com carinho, {from||'alguém que gosta de você'} ♥</small></div><div className="form-editor"><label>Nome de quem vai receber<input value={to} onChange={e=>setTo(e.target.value)} placeholder="Ex.: Maria"/></label><label>Seu nome<input value={from} onChange={e=>setFrom(e.target.value)} placeholder="Como quer assinar?"/></label><label>Sua mensagem<textarea rows="4" maxLength="3000" value={message} onChange={e=>setMessage(e.target.value)}/><small>{message.length}/3000 caracteres</small></label><label className="upload-field">Adicionar foto, vídeo ou áudio<input type="file" accept="image/*,video/*,audio/*" disabled={busy||!user||subscription.status!=='active'} onChange={e=>uploadMedia(e.target.files?.[0])}/>{uploadedMedia&&<small>Mídia anexada ao cartão: {uploadedMedia.type}</small>}{uploadedAudio&&<small>Áudio anexado ao cartão.</small>}</label><div className="editor-options"><label>Duração do vídeo<select value={duration} onChange={e=>setDuration(Number(e.target.value))}><option value={5}>5 segundos</option><option value={7}>7 segundos</option><option value={10}>10 segundos</option></select></label><label>Cor da mensagem<input type="color" value={fontColor} onChange={e=>setFontColor(e.target.value)}/></label>{uploadedAudio&&<audio controls src={uploadedAudio.url}/>}{uploadedMedia?.type==='video'&&<div className="download-options"><a className="secondary" href={cloudinaryTransform(uploadedMedia.url,'fl_attachment,f_mp4')} target="_blank" rel="noreferrer">Baixar MP4</a><a className="secondary" href={cloudinaryTransform(uploadedMedia.url,'fl_attachment,f_gif')} target="_blank" rel="noreferrer">Baixar GIF</a></div>}<p className="audio-help">A música será reproduzida na página do link surpresa.</p></div><button className="primary full" onClick={()=>document.querySelector('.preview')?.scrollIntoView({behavior:'smooth',block:'center'})}> <Play size={17}/> Pré-visualização</button><button className="primary full" disabled={busy||!user||subscription.status!=='active'} onClick={renderAnimatedCard}><Play size={17}/> Gerar vídeo animado</button><button className="primary full" disabled={busy||!user||subscription.status!=='active'} onClick={createCard}><Link2 size={16}/> Criar link surpresa</button>{(!user||subscription.status!=='active')&&<small>Entre na conta e confirme sua assinatura para criar e compartilhar cartões.</small>}{shareUrl&&<div className="share-result"><strong>Seu link surpresa</strong><input readOnly value={shareUrl} onFocus={e=>e.target.select()}/><button className="secondary" onClick={()=>navigator.clipboard.writeText(shareUrl)}>Copiar link</button><a className="secondary" href={'https://wa.me/?text='+encodeURIComponent('Preparei uma surpresa para você: '+shareUrl)} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a><a className="secondary" href={'mailto:?subject='+encodeURIComponent('Uma surpresa para você')+'&body='+encodeURIComponent('Preparei uma surpresa para você: '+shareUrl)}>Enviar por e-mail</a></div>}</div></div></section>
  <section className="steps" id="planos"><div className="eyebrow">UMA ASSINATURA, MUITAS SURPRESAS</div><h2>Seu carinho sem limites de criatividade</h2><div className="step-grid"><div><b>01</b><Gift/><h3>Escolha</h3><p>Encontre animações para datas e pessoas especiais.</p></div><div><b>02</b><Heart/><h3>Personalize</h3><p>Escreva, escolha cores e prepare sua surpresa.</p></div><div><b>03</b><Sparkles/><h3>Compartilhe</h3><p>Envie um link surpresa personalizado.</p></div></div><div className="plans single-plan"><div className="featured-plan"><span>ASSINATURA MENSAL</span><h3>Correio Animado</h3><strong>R$ 5,00<small>/mês</small></strong><p>Acesso aos recursos de criação para assinantes. Pagamento recorrente pelo Mercado Pago.</p>{user?<><p>Estado da assinatura: <b>{({active:'Ativa',pending:'Aguardando pagamento',past_due:'Pagamento atrasado',paused:'Pausada',cancelled:'Cancelada',inactive:'Inativa'}[subscription.status]||subscription.status)}</b></p><button className="primary" disabled={busy||subscription.status==='active'} onClick={startCheckout}>{subscription.status==='active'?'Assinatura ativa':'Assinar por R$ 5,00/mês'}</button>{['active','pending','past_due','paused'].includes(subscription.status)&&<button className="secondary" disabled={busy} onClick={cancelSubscription}>Cancelar renovação</button>}</>:<a className="primary" href="#conta">Criar conta para assinar</a>}</div></div></section>
  <section className="account-placeholder" id="conta"><div className="eyebrow">SUA CONTA</div>{user?<><h2>Olá, {user.name}</h2><p>Conta conectada: {user.email}</p><p>Assinatura: {subscription.status||'inativa'}</p>{user.role!=='admin'&&<div className="auth-form"><h3>Ativação do primeiro administrador</h3><p>Use somente depois de configurar ADMIN_EMAIL e ADMIN_BOOTSTRAP_TOKEN no Render. Esta ativação é de uso único.</p><label>Código temporário do Render<input type="password" autoComplete="off" value={bootstrapToken} onChange={e=>setBootstrapToken(e.target.value)} placeholder="Código temporário"/></label><button className="secondary" disabled={busy||!bootstrapToken.trim()} onClick={activateFirstAdmin}>Ativar painel administrativo</button></div>}<button className="secondary" onClick={logout}>Sair da conta</button><div className="my-cards"><h3>Meus cartões ({myCards.length})</h3>{myCards.map(card=><div key={card.id}><b>{card.recipient_name||'Cartão sem destinatário'}</b><p>{card.message}</p><a href={card.shareUrl} target="_blank" rel="noreferrer">Abrir surpresa</a><a href={'https://wa.me/?text='+encodeURIComponent('Preparei uma surpresa para você: '+card.shareUrl)} target="_blank" rel="noreferrer">Compartilhar</a></div>)}</div></>:<><h2>{mode==='login'?'Entre na sua conta':'Crie seu cadastro'}</h2><form className="auth-form" onSubmit={submitAuth}>{mode==='register'&&<label>Seu nome<input required minLength="2" value={name} onChange={e=>setName(e.target.value)} placeholder="Nome completo"/></label>}<label>E-mail<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="seu@email.com"/></label><label>Senha<div className="password-field"><input required type={showPassword?'text':'password'} minLength="8" autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres"/><button type="button" className="password-toggle" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?'Ocultar senha':'Mostrar senha'}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label><button className="primary" disabled={busy}>{busy?'Aguarde…':mode==='login'?'Entrar':'Criar cadastro'}</button></form><button className="text-switch" onClick={()=>setMode(mode==='login'?'register':'login')}>{mode==='login'?'Ainda não tem conta? Cadastre-se':'Já tem conta? Entrar'}</button></>}</section><>{user&&user.role==='admin'&&<section className="admin-panel"><div className="eyebrow">ADMINISTRAÇÃO</div><h2>Painel do catálogo</h2>{adminOverview&&<div className="admin-stats"><span>Usuários: <b>{adminOverview.users}</b></span><span>Assinantes ativos: <b>{adminOverview.activeSubscribers}</b></span><span>Cartões: <b>{adminOverview.cards}</b></span><span>Modelos: <b>{adminOverview.animations}</b></span></div>}<button className="secondary" onClick={loadAdmin}>Atualizar painel</button><h3>Cadastrar animação</h3><form className="auth-form" onSubmit={e=>{e.preventDefault();createAdminAnimation();}}><label>Título<input required value={adminTitle} onChange={e=>setAdminTitle(e.target.value)}/></label><label>Categoria<input required value={adminCategory} onChange={e=>setAdminCategory(e.target.value)}/></label><label>Descrição<textarea value={adminDescription} onChange={e=>setAdminDescription(e.target.value)}/></label><label>Imagem ou vídeo<input type="file" accept="image/*,video/*" onChange={e=>uploadAdminAsset(e.target.files?.[0])}/>{adminAsset&&<small>Arquivo enviado: {adminAsset.type}</small>}</label><button className="primary" disabled={busy}>Salvar no catálogo</button></form><h3>Modelos cadastrados ({adminAnimations.length})</h3><ul className="admin-list">{adminAnimations.slice(0,30).map(item=><li key={item.id}><span>{item.title} — {item.category} {item.active?'':'(inativo)'}</span><button className="secondary" onClick={async()=>{try{await api('/api/admin/animations/'+item.id,{method:'PATCH',body:JSON.stringify({active:!item.active})});await loadAdmin();}catch(e){setNotice(e.message);}}}>{item.active?'Desativar':'Ativar'}</button></li>)}</ul><h3>Assinaturas e assinantes ({adminSubscriptions.length})</h3><div className="admin-subscriptions">{adminSubscriptions.map((sub,i)=><div key={sub.provider_subscription_id||sub.email+i}><b>{sub.name}</b><span>{sub.email}</span><span>{sub.plan_name} — R$ {(Number(sub.price_cents||0)/100).toFixed(2).replace('.',',')}/mês</span><span>Estado: {sub.status}</span></div>)}<h3>Eventos de pagamento ({adminPayments.length})</h3><div className="admin-subscriptions">{adminPayments.slice(0,20).map(event=><div key={event.provider_event_id}><b>{event.event_type}</b><span>Processado: {event.processed_at?new Date(event.processed_at).toLocaleString('pt-BR'):'não'}</span><span>{JSON.stringify(event.payload)}</span></div>)}</div></div></section>}</>{notice&&<div className="notice" role="status">{notice}</div>}</main><footer><a className="brand" href="#"><Heart fill="currentColor"/> correio<span>animado</span></a><p>Feito para aproximar corações. ♥</p><small>© 2026 Correio Animado</small></footer>
 </div>;
}
