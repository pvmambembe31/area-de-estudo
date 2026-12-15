'use strict';
const q = s => document.querySelector(s);
const entry = q('#entrada');
const form = q('#acesso');
const status = q('#retorno');
let launched=false;
function endpoint(){
 const u=new URL(window.STUDY_API);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('O endereço HTTPS do servidor ainda não foi configurado.');
 return u.href.replace(/\/$/,'');
}
async function openHub(base, token, warning=''){
 const request=(path,init={})=>fetch(base+path,{...init,headers:{...(token?{Authorization:'Bearer '+token}:{}),...init.headers},credentials:token?'omit':'include',cache:'no-store',redirect:'error'});
 const load=async path=>{const r=await request(path); if(!r.ok)throw Error('O servidor não liberou o material.');return r;};
 const [initial,names]=await Promise.all([load('/progresso').then(r=>r.json()),load('/lista').then(r=>r.json())]);
 const contents=Object.create(null), urls=Object.create(null); let ix=0;
 await Promise.all(Array.from({length:8},async()=>{while(ix<names.length){
   const n=names[ix++]; if(!/^(index\.html|assets\/(?:[\w.-]+\/)*[\w.-]+|materiais\/[\w.-]+\.pdf)$/.test(n)) throw Error('Lista de materiais inválida.');
   const r=await load('/material/'+n);
   if(n==='index.html')contents[n]=await r.text(); else urls[n]=URL.createObjectURL(await r.blob());
 }}));
 const doc=new DOMParser().parseFromString(contents['index.html'],'text/html');
 // Only the protected app's known body elements and explicitly listed scripts.
 for(const node of doc.body.querySelectorAll('script,iframe,object,embed'))node.remove();
 const bar=document.createElement('div');bar.id='sync-hub';
 const syncText=document.createElement('span');syncText.setAttribute('role','status');syncText.textContent=warning||'Conectado ao Debian.';
 const logout=document.createElement('button');logout.type='button';logout.textContent='Sair';
 bar.append(syncText,logout);
 const aside=doc.body.querySelector('aside');aside.append(bar);
 let local=initial.state===null?null:JSON.stringify(initial.state), revision=initial.revision;
 let pending=false, busy=false, conflict=false,timer;
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(flush,400);};
 async function flush(){
  if(busy||!pending||conflict)return;
  busy=true;const payload=local;
  try{
   const res=await request('/progresso',{method:'PUT',headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:payload});
   if(res.status===412){conflict=true;syncText.textContent='Outro aparelho salvou uma versão mais nova. Exporte sua cópia em Evolução antes de atualizar.';return;}
   if(!res.ok)throw Error('Não salvo');
   revision=(await res.json()).revision;
   if(local===payload){pending=false;syncText.textContent='Progresso salvo no Debian.';}
   else schedule();
  }catch(e){syncText.textContent='Sem conexão: mantenha a aba aberta ou exporte uma cópia em Evolução.';clearTimeout(timer);timer=setTimeout(flush,5000);}
  finally{busy=false;}
 }
 window.studyHub={files:urls,store:{getItem:()=>local,setItem:(_,v)=>{local=v;pending=true;if(!conflict){syncText.textContent='Salvando no Debian…';schedule();}}}};
 window.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue='';}});
 logout.onclick=async()=>{
  await flush();
  if(pending){syncText.textContent='Há alterações não salvas. Confira a conexão ou exporte em Evolução.';return;}
  try{const r=await request('/sair',{method:'POST'});if(!r.ok)throw Error();location.reload();}
  catch(e){syncText.textContent='Não consegui encerrar a sessão. Confira a conexão e tente Sair de novo.';}
 };
 document.body.replaceChildren(...Array.from(doc.body.children).map(el=>document.importNode(el,true)));
 // Move bar handlers to the live tree without cloning them.
 document.querySelector('#sync-hub').replaceWith(bar);
 const css=document.createElement('link');css.rel='stylesheet';css.href=urls['assets/style.css'];document.head.append(css);
 for(const file of ['curso.js','colecao.js','app.js']){
  const src=urls['assets/'+file];if(!src)throw Error('Arquivos do curso incompletos.');
  await new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s);});
 }
}
q('#mostrarSenha').onclick=()=>{
 const field=q('#senha'), control=q('#mostrarSenha'), visible=field.type==='password';
 field.type=visible?'text':'password';
 control.textContent=visible?'Ocultar senha':'Mostrar senha';
 control.setAttribute('aria-pressed',String(visible));
};
form.onsubmit=async e=>{
 e.preventDefault();if(launched)return;
 const button=q('#entrar');button.disabled=true;
 try{
  let base;try{base=endpoint();}catch(e){throw Error('O endereço do servidor ainda não foi configurado.');}
  status.textContent='Conferindo acesso…';
  const keep=q('#manter').checked;
  const res=await fetch(base+'/entrar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:q('#usuario').value,senha:q('#senha').value,manter:keep}),credentials:keep?'include':'omit',cache:'no-store',redirect:'error'});
  q('#senha').value='';
  if(res.status===401)throw Error('Usuário ou senha não conferem.');
  if(res.status===429)throw Error('Muitas tentativas. Espere um minuto.');
  if(!res.ok)throw Error('O Debian não conseguiu validar o acesso.');
  launched=true;status.textContent='Abrindo materiais…';
  const session=await res.json();
  const kept=keep&&session.manter&&await remembered(base);
  await openHub(base,kept?'':session.token,keep&&!kept?'O navegador não manteve esta sessão; salve a senha no gerenciador se quiser.':'');
 }catch(e){
  launched=false;
  if(!document.body.contains(entry)){document.body.replaceChildren(entry);}
  status.textContent=e instanceof TypeError?'Não consegui conectar ao Debian. Confira se o servidor está online.':e.message;
 }finally{button.disabled=false;}
};

async function remembered(base){
 try {
  const r=await fetch(base+'/sessao',{credentials:'include',cache:'no-store',redirect:'error'});
  return r.ok&&(await r.json()).ativa===true;
 }catch(e){return false;}
}
(async()=>{
 let base;try{base=endpoint();}catch(e){return;}
 const enter=q('#entrar');enter.disabled=true;
 try{
  const caps=await fetch(base+'/info',{cache:'no-store',redirect:'error'});
  if(!caps.ok||!(await caps.json()).lembrar)return;
  q('#opcaoManter').hidden=false;
  if(await remembered(base)){launched=true;status.textContent='Retomando sua sessão…';await openHub(base,'');}
 }catch(e){launched=false;if(!document.body.contains(entry))document.body.replaceChildren(entry);status.textContent='Entre novamente para continuar.';}
 finally{enter.disabled=false;}
})();
