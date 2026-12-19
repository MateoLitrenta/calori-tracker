import { useRef, useState } from 'react';
import { Minus, Plus, CaretDown } from '@phosphor-icons/react';
import { ageOn, centimeters, inches, kilos, pounds, roundTenth } from '../lib/onbDraft.ts';

export function Calendar({value='',onChange,en}:{value?:string;onChange:(date:string)=>void;en:boolean}){
  const [y,m,d]=value.split('-');
  const year=new Date().getFullYear();
  const age=ageOn(value);
  const labels=en?['Month','Day','Year']:['Día','Mes','Año'];
  const day=Array.from({length:31},(_,i)=>[i+1,String(i+1)]);
  const month=Array.from({length:12},(_,i)=>[i+1,new Intl.DateTimeFormat(en?'en':'es',{month:'long'}).format(new Date(2000,i,1))]);
  const years=Array.from({length:121},(_,i)=>[year-i,String(year-i)]);
  const controls=[{key:'day',options:day,v:d},{key:'month',options:month,v:m},{key:'year',options:years,v:y}];
  if(en)controls.unshift(controls.splice(1,1)[0]);
  const complete=y&&m&&d;
  return <div className="ob-calendar">
    <div>{controls.map(({key,options,v},idx)=><label key={key}>
      {labels[idx]}<select data-testid={key} value={Number(v)||''} onChange={e=>{
        const part=e.target.value.padStart(2,'0');
        onChange([key==='year'?part:y,key==='month'?part:m,key==='day'?part:d].join('-'));
      }}><option disabled value="">—</option>
        {options.map(([n,label])=><option key={n} value={n}>{label}</option>)}</select><CaretDown size={14}/>
    </label>)}</div>
    <p role="status">{complete&&(age===null||age>120?(en?'Check your birth date.':'Revisá tu fecha de nacimiento.'):
      age<18?(en?'Registration is currently limited to adults aged 18 or older.':'Por ahora el registro está disponible a partir de los 18 años.'):
      age+(en?' years old':' años'))}</p>
  </div>;
}

type MeasureProps={height:boolean;value?:number;start:number;onChange:(v?:number)=>void;en:boolean};
export function Measure({height,value,start,onChange,en}:MeasureProps){
  const [imperial,units]=useState(false);
  const [manual,setManual]=useState<{key:string;text:string}>();
  const [pair,setPair]=useState<{ft:string;in:string}>();
  const drag=useRef<{x:number;v:number}|null>(null);
  const min=height?90:25,max=height?240:300;
  const toDisplay=(n:number)=>imperial?(height?inches(n):pounds(n)):n;
  const n=toDisplay(value??start);
  const tick=height?1:0.1;
  const clamp=(input:number)=>Math.min(toDisplay(max),Math.max(toDisplay(min),input));
  const unit=height?(imperial?'ft / in':'cm'):(imperial?'lb':'kg');
  function change(next:number){
    if(!Number.isFinite(next)||next<toDisplay(min)||next>toDisplay(max)){onChange(undefined);return;}
    const converted=imperial?(height?centimeters(0,next):kilos(next)):next;
    onChange(height?Math.min(max,Math.max(min,Math.round(converted))):roundTenth(converted));
  }
  const move=(amount:number)=>{
    setManual(undefined);setPair(undefined);
    let next=clamp(roundTenth(n+amount));
    // A tenth of a pound can round back to the same stored tenth of a kg.
    if(imperial&&!height&&amount&&kilos(next)===value){
      next=clamp(roundTenth(next+Math.sign(amount)*tick));
    }
    change(next);
  };
  const field=(key:string,num:number,suffix:string)=> <label>
    <input aria-label={key==='ft'?(en?'Feet':'Pies'):key==='in'?(en?'Inches':'Pulgadas'):key} data-testid="measure" inputMode={height?'numeric':'decimal'} autoComplete="off"
      value={pair&&(key==='ft'||key==='in')?pair[key]:manual?.key===key?manual.text:value===undefined?'':String(num).replace('.',en?'.':',')}
      placeholder={String(num)} onFocus={e=>e.target.select()} onBlur={()=>{if(value!==undefined)setManual(undefined);}}
      onChange={e=>{
        const text=e.target.value;
        if(!(height?/^\d{0,3}$/:/^\d{0,3}([.,]\d?)?$/).test(text))return;
        if(key==='ft'||key==='in'){
          const current=pair??(value===undefined?{ft:'',in:''}:{ft:String(Math.floor(n/12)),in:String(n%12)});
          const both={...current,[key]:text};
          setPair(both);
          if(!both.ft||!both.in||Number(both.in)>11){onChange(undefined);return;}
          change(Number(both.ft)*12+Number(both.in));return;
        }
        setManual({key,text});
        const x=Number(text.replace(',','.'));
        if(!text||!Number.isFinite(x)){onChange(undefined);return;}
        change(x);
      }}/>
    {suffix}</label>;
  const hint=en?'Drag the scale or type your measurement.':'Deslizá la regla o escribí la medida.';
  return <div className="ob-measure">
    <div className="ob-switch">{[false,true].map(i=><button type="button" key={String(i)} aria-pressed={i===imperial}
      onClick={()=>{units(i);setManual(undefined);setPair(undefined);}}>{height?(i?'ft / in':'cm'):(i?'lb':'kg')}</button>)}</div>
    <div className="ob-numbers">{height&&imperial?<>{field('ft',Math.floor(n/12),'′')}{field('in',n%12,'″')}</>:field(unit,n,unit)}</div>
    <div className="ob-ruler" role="slider" aria-label={height?(en?'Height':'Altura'):(en?'Weight':'Peso')}
      aria-valuemin={toDisplay(min)} aria-valuemax={toDisplay(max)} aria-valuenow={n} aria-valuetext={n+' '+(height&&imperial?'in':unit)}
      tabIndex={0} onKeyDown={e=>{
        const amount=({ArrowRight:tick,ArrowUp:tick,ArrowLeft:-tick,ArrowDown:-tick,PageUp:10*tick,PageDown:-10*tick,Home:toDisplay(min)-n,End:toDisplay(max)-n} as Record<string,number>)[e.key];
        if(amount!==undefined){e.preventDefault();move(amount);}
      }} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,v:n};move(0);}}
      onPointerMove={e=>{if(drag.current)change(clamp(roundTenth(drag.current.v+Math.round((drag.current.x-e.clientX)/9)*tick)));}}
      onLostPointerCapture={()=>{drag.current=null;}}>
      {Array.from({length:61},(_,i)=>{
        const k=Math.round(n/tick)-30+i;
        if(k*tick<toDisplay(min)||k*tick>toDisplay(max)+0.01)return null;
        return <i key={k} style={{left:'calc(50% + '+(i-30)*9+'px)'}} className={k%10===0?'major':k%5===0?'middle':''}>
          {k%10===0&&<span>{roundTenth(k*tick)}</span>}</i>;
      })}
    </div>
    <div className="ob-adjust"><button type="button" aria-label={en?'Decrease':'Disminuir'} onClick={()=>move(-tick)}><Minus/></button>
      <small>{hint}</small><button type="button" aria-label={en?'Increase':'Aumentar'} onClick={()=>move(tick)}><Plus/></button></div>
    {value===undefined&&<p role="status">{height&&imperial?(en?'Enter feet and inches (0 to 11).':'Ingresá pies y pulgadas (0 a 11).'):<>{en?'Enter a value between ':'Ingresá un valor entre '}{toDisplay(min)} – {toDisplay(max)} {unit}</>}</p>}
  </div>;
}
