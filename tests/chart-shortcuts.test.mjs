import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

const source = await readFile(new URL('../src/components/ChartShortcuts.tsx',import.meta.url),'utf8');
const code = ts.transpileModule(source.replace(/import '.+css';/g,''),{compilerOptions:{
  jsx:ts.JsxEmit.ReactJSX, module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023,
}}).outputText.replace(/from ['"]([^'"]+)['"]/g,(_,id)=>'from '+JSON.stringify(import.meta.resolve(id)));
const {default: Shortcuts} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

test('Sticky navigation tracks the scroll owner and keeps explicit shared-row and end selections', async t => {
  const {window} = new JSDOM('<main><div></div></main>');
  const {document} = window;
  const main = document.querySelector('main'), host = main.firstElementChild;
  let callback, resize, observers=0, height=2300;
  class Observer {
    constructor(cb){ resize=cb; observers++; }
    observe(){}
    disconnect(){observers--;}
  }
  const stubs = {
    window,document,IS_REACT_ACT_ENVIRONMENT:true,ResizeObserver:Observer,
    requestAnimationFrame: cb=>{callback=cb;return 1;},cancelAnimationFrame:()=>{callback=null;},
    matchMedia:()=>({matches:true}),getComputedStyle:()=>({paddingTop:'0',top:'6px',scrollPaddingBottom:'0'}),
  };
  Object.assign(globalThis,stubs);
  const root=createRoot(host);
  t.after(()=>{
    act(()=>root.unmount());
    window.close();
    for(const key of Object.keys(stubs))delete globalThis[key];
  });
  const ids=['summary','activity','macros','weight','compare'];
  const positions=[200,800,800,1600,2000];
  Object.defineProperties(main,{scrollHeight:{get:()=>height},clientHeight:{value:650}});
  Object.defineProperty(window.HTMLElement.prototype,'offsetHeight',{get:()=>52});
  main.scrollTo=({top})=>{main.scrollTop=top;};
  window.HTMLElement.prototype.getBoundingClientRect=function(){
    const index=ids.indexOf(this.dataset.section);
    return {top:index<0?0:positions[index]-main.scrollTop,height:300};
  };
  const flush=()=>act(()=>{const run=callback;callback=null;run?.();});
  const show=(scope,compare,empty=false)=>{
    act(()=>root.render(React.createElement(React.Fragment,null,
      React.createElement(Shortcuts,{scope,compare,empty,takeWeightJump:()=>false,en:true}),
      ...ids.slice(0,compare?5:4).map(id=>React.createElement('section',{key:id,'data-section':id,tabIndex:-1})))));
    flush();
  };
  const click=i=>{act(()=>host.querySelectorAll('button')[i].click());flush();assert.equal(document.activeElement.dataset.section,ids[i]);};
  const current=()=>host.querySelector('[aria-current]')?.textContent;
  const move=top=>{main.scrollTop=top;main.dispatchEvent(new window.Event('scroll'));};
  show('January',true);
  assert.equal(current(),'Summary');
  for (const [i,name] of ['Summary','Activity','Macros','Weight','Compare'].entries()){
    click(i);assert.equal(current(),name);
  }
  click(1);const anchor=main.scrollTop;click(2);assert.equal(main.scrollTop,anchor);
  move(0);flush();move(200);move(500);move(740);flush();assert.equal(current(),'Activity');
  move(1650);flush();assert.equal(current(),'Compare');
  positions[2]=1200;resize();move(1150);flush();assert.equal(current(),'Macros');
  height=600;move(0);show('February',false);
  assert.equal(host.querySelectorAll('button').length,4);
  assert.equal(current(),'Summary');
  assert.equal(observers,1);
  show('new owner',false,true);
  assert.equal(observers,0);
  assert.equal(host.querySelector('nav').hidden,true);
});
