import { CaretDown, ChatCircle } from '@phosphor-icons/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { requestAI } from '../services/aiTransport.ts';
import './MemoryPanel.css';

type Entry = {id:string;category:string;value:string;day?:string;stale:boolean;source:string};
type State = {owner:string;premium:boolean;enabled:boolean;learn:boolean;revision:number;items:Entry[]};
type Command = Record<string,unknown>;
type Props = {owner:string;language:'es'|'en'};

export default function MemoryPanel({owner,language}:Props){
  const [open,setOpen]=useState(false);
  const [state,setState]=useState<State>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const seq=useRef(0);
  const en=language==='en';
  const send=useCallback(async(memory:Command)=>{
    const id=++seq.current;
    setBusy(true);
    setError(false);
    try{
      const data:State=await requestAI({memory,language},undefined,{expectedOwner:owner});
      if(data.owner!==owner||!Array.isArray(data.items))throw Error();
      if(seq.current===id)setState(data);
    }catch{
      if(seq.current===id){setState(undefined);setError(true);}
    }finally{if(seq.current===id)setBusy(false);}
  },[owner,language]);
  useEffect(()=>{
    if(!open)return;
    const refresh=()=>void send({op:'list'});
    refresh();
    const resume=()=>{if(document.visibilityState==='visible')refresh();};
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',resume);
    return ()=>{seq.current++;window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',resume);};
  },[open,send]);
  return <details className="profile-panel profile-disclosure memory-panel" onToggle={e=>{
    setOpen(e.currentTarget.open);
    if(!e.currentTarget.open)setState(undefined);
  }}>
    <summary className="profile-section-title"><ChatCircle size={20} aria-hidden="true" />
      {en ? 'My Coach' : 'Mi Coach'}<CaretDown size={18} aria-hidden="true" />
    </summary>
    <h3 className="profile-subheading">{en ? 'CALORI memory' : 'Memoria de CALORI'} · Ultra</h3>
    {busy&&<p role="status">{en?'Syncing…':'Sincronizando…'}</p>}
    {error&&<p role="alert">{en?'Unavailable or changed on another device.':'No disponible o cambió en otro dispositivo.'}
      <button type="button" onClick={()=>send({op:'list'})}>{en?'Reload':'Recargar'}</button></p>}
    {open&&state?.owner===owner&&<MemorySettings en={en} state={state} busy={busy} send={send}/>}
  </details>;
}

export function MemorySettings({state,en,busy,send}:{state:State;en:boolean;busy:boolean;send:(cmd:Command)=>void}){
  const t=(es:string,english:string)=>en?english:es;
  const {enabled,learn,premium,revision,items}=state;
  const groups=[
    ['food','Alimentación','Food'],['meal','Platos confirmados','Confirmed meals'],
    ['sport','Deportes','Sports'],['workout','Entrenamientos','Workouts'],['style','Comunicación','Communication']
  ];
  const commit=(cmd:Command,question?:string)=>{
    if(!question||window.confirm(question))send({...cmd,revision});
  };
  const toggle=(use:boolean,auto:boolean)=>commit({op:'settings',enabled:use,learn:auto},
    use&&!enabled?t('¿Usar tus recuerdos para personalizar respuestas entre dispositivos?','Use memories across devices to personalize answers?'):
    auto&&!learn?t('¿Guardar preferencias y referencias a nuevos registros confirmados?','Save preferences and links to new confirmed logs?'):undefined);
  return <div aria-busy={busy}>
    <p>{t('Vos elegís qué recuerda CALORI. Tus recuerdos se sincronizan entre dispositivos.','You choose what CALORI remembers. Memories sync across devices.')}</p>
    {!premium&&<p>{t('Uso pausado. Podés gestionar tus recuerdos sin Ultra.','Use paused. Manage memories without Ultra.')}</p>}
    <label>{t('Usar memoria','Use memory')}<input type="checkbox" role="switch" checked={premium&&enabled} disabled={busy||!premium} onChange={()=>toggle(!enabled,false)}/></label>
    <label>{t('Aprendizaje automático','Automatic learning')}<input type="checkbox" role="switch" checked={premium&&enabled&&learn} disabled={busy||!enabled||!premium} onChange={()=>toggle(true,!learn)}/></label>
    <p>{t('Aprende de preferencias y registros confirmados. Evitá datos sensibles. Borrar recuerdos conserva tus registros y chats.','Learns from preferences and confirmed logs. Avoid sensitive data. Removing memories keeps logs and chats.')}</p>
    {!items.length&&<p>{t('Todavía no hay recuerdos.','No memories yet.')}</p>}
    {groups.map(([key,es,english])=>{
      const entries=items.filter(i=>i.category===key);
      if(!entries.length)return null;
      return <section key={key}><h4>{t(es,english)}</h4>
        {entries.map(i=><div className="memory-row" key={i.id}>
          <div>{i.value}<small>{i.day??(i.source==='manual'?t('Confirmado','Confirmed'):t('Declarado','Declared'))}
            {i.stale&&t(' · Revisar vigencia',' · Review needed')}</small></div>
          <div>
            <button type="button" disabled={busy} aria-label={t('Editar ','Edit ')+i.value} onClick={()=>{
              const value=window.prompt(t('Editar sólo este recuerdo (hasta 120 caracteres)','Edit only this memory (up to 120 characters)'),i.value)?.trim();
              if(!value)return;
              if(value.length>120){window.alert(t('Máximo 120 caracteres.','Maximum 120 characters.'));return;}
              commit({op:'edit',id:i.id,value},t('¿Guardar el cambio?','Save change?'));
            }}>{t('Editar','Edit')}</button>
            <button type="button" disabled={busy} aria-label={t('Olvidar ','Forget ')+i.value}
              onClick={()=>commit({op:'remove',ids:[i.id]},t('¿Olvidar ','Forget ')+i.value+'?')}>{t('Olvidar','Forget')}</button>
          </div></div>)}</section>;
    })}
    {!!items.length&&<button type="button" className="memory-clear" disabled={busy}
      onClick={()=>commit({op:'clear'},t('¿Eliminar todos los recuerdos y desactivar la memoria? No se puede deshacer.','Delete all memories and disable memory? This cannot be undone.'))}>
      {t('Borrar todos los recuerdos','Delete all memories')}</button>}
  </div>;
}
