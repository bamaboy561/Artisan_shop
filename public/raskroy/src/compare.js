import { matOpts, sawSize, cutGroups } from './core/index.js';

const sum = (rows,fn) => rows.reduce((n,x)=>n+fn(x),0);
const fmt = n => n == null ? '—' : n.toLocaleString('ru-RU',{maximumFractionDigits:3});
const metrics = [
  ['parts','Размещено деталей, шт.'],['sheets','Целых листов, шт.'],['stock','Остатков со склада, шт.'],
  ['area','Взято материала, м²'],['loss','Вне деталей, м²'],['fill','Заполнение, %'],
  ['cut','Резы с торцовкой, м'],['glue','Оклейка, м'],['edge','Расход кромки, м'],['total','Смета, сом']
];

function inputKey(P,base) {
  const materials = P.materials.map(({manual,params,...m})=>{
    const o = matOpts({params},base);
    return [m,o.kerf,o.trimL??o.trim,o.trimW??o.trim,o.grain,o.minPart,o.sizeMode,o.useStock,o.toolD];
  });
  return JSON.stringify([P.parts,materials,P.bands,P.grooves,P.linear,base.joint,base.edgeAdd,base.edgeWaste]);
}

export function rememberInput(P,base) {
  if (Object.keys(P.gibResults || {}).length) P.gibInput = inputKey(P,base);
}

export function totals(P,R,E) {
  const sheets=R.mats.flatMap(x=>x.r.sheets);
  const parts=sum(sheets,s=>s.items.length), requested=sum(P.parts,p=>p.count);
  const area=sum(sheets,s=>s.L*s.W)/1e6;
  const used=sum(sheets,s=>sum(s.items,i=>i.l*i.w))/1e6;
  const ok=parts===requested && parts>0 && !R.mats.some(x=>x.r.errors.length || x.r.unplaced.length || x.r.tooBig.length || x.r.small.length);
  return {ok,requested,parts,sheets:sheets.filter(s=>!s.stock).length,stock:sheets.filter(s=>s.stock).length,
    area,loss:Math.max(0,area-used),fill:area ? used/area*100 : null,
    cut:R.mats.some(x=>x.mode==='cnc') ? null : sum(R.mats,x=>x.r.cut),
    glue:sum(R.edges,e=>e.glue),edge:sum(R.edges,e=>e.mat),total:ok && !E.missing.length && !P.importReview?.warnings?.length ? E.total : null};
}

let active=null, page=0, selection=new Set(), current;
export function compareView(root,ctx) {
  const {P,R,E,change,store,esc,toast,setUi,sheetSvg}=ctx;
  if (current!==P.uid) { current=P.uid; active=null; page=0; selection.clear(); }
  const x=R.mats.find(x=>x.m.id===active)||R.mats[0];
  if (!x) {root.innerHTML='<div class="panel empty">Добавьте листовой материал в «Детали и раскрой».</div>';return;}
  const {m,r,o}=x;
  active=m.id;
  const mats=P.materials, parts=P.parts.filter(p=>p.material===active);
  const t=totals(P,R,E), key=inputKey(P,R.base), refKey='compare_'+P.uid;
  const saved=store.get(refKey,null);
  const ref=saved || {data:P.gibResults || {},key:P.gibInput};
  const stale=Object.keys(ref.data).length && ref.key!==key;
  const groups=cutGroups(r.sheets,o.stack);
  page=Math.max(0,Math.min(page,groups.length-1));
  const g=groups[page];
  const message=[...r.unplaced,...r.tooBig,...r.small,...r.errors].map(i=>'№'+i.p.id+' · '+(i.why || i.msg || 'меньше минимального размера'));
  const q=s=>root.querySelector(s), all=s=>Array.from(root.querySelectorAll(s));
  const refresh=()=>compareView(root,ctx);
  const opt=(v,n,b)=>`<option value="${esc(v)}" ${b?'selected':''}>${esc(n)}</option>`;
  const number=(attr,v,title,min=0,step='any')=>`<input type="number" class="inp" min="${min}" step="${step}" aria-label="${esc(title)}" title="${esc(title)}" ${attr} value="${esc(v??'')}">`;
  const money=(a,v)=>number(a+' placeholder="Прайс"',v,'Цена в сомах');
  const format=(f,i)=>`<tr data-f="${i}"><td>${i<0?'Основной':'Доп. '+(i+1)}</td>
    <td>${number('data-l',f.l,'Длина листа',1)}</td><td>${number('data-w',f.w,'Ширина листа',1)}</td>
    <td>${number('data-qty placeholder="∞"',f.qty,'Доступно листов',0,1)}</td>
    <td>${m.supplied?'Привозной':money('data-price',f.price)}</td>
    <td>${i<0?r.mainCount:r.formatsUsed.filter(s=>s.format.id===f.id).length}</td>
    <td>${i<0?'':`<button class="btn xs" data-remove="${i}" aria-label="Удалить формат">×</button>`}</td></tr>`;
  const sideChoices=Object.entries(P.bands).map(([k,b])=>opt(k,b.name)).join('');
  const table=metrics.map(([k,name])=>{
    const a=t[k], b=ref.data[k], d=stale||!t.ok||a==null||b==null ? null : +(a-b).toFixed(3);
    return [name,a,b,d];
  });
  root.innerHTML=`<div class="bench">
    <div class="bench-head"><div><h2>Сравнение раскроя</h2><span>${esc(P.importReview?.fileName || P.name)} · ${mats.length} мат. · ${P.parts.length} поз.</span></div>
    <div class="row"><button class="btn" id="benchCSV">Скачать CSV</button><button class="btn primary" id="openMap">Открыть карты →</button></div></div>
    ${!t.ok?`<div class="bench-error">Расчёт неполный · размещено ${t.parts} из ${t.requested}. Проверьте материалы с отметкой «!» и лимиты листов. Сравнение приостановлено.</div>`:''}
    ${P.importReview?.warnings?.length?`<details class="bench-error"><summary>Замечания импорта · ${P.importReview.warnings.length}. Выпуск заблокирован</summary>${P.importReview.warnings.map(s=>'<p>'+esc(s)+'</p>').join('')}</details>`:''}
    <div class="bench-grid"><div>
    <section class="panel"><div class="bench-head"><h3>Материалы и форматы</h3>
    <label><input id="supplied" type="checkbox" ${m.supplied?'checked':''}> Листы клиента</label></div>
    <div class="bench-tabs">${R.mats.map(({m:a,r:b},i)=>`<button data-m="${i}" aria-pressed="${active===a.id}">${b.errors.length+b.unplaced.length+b.tooBig.length+b.small.length?'! ':''}${esc(a.name)} · ${a.t} мм <b>${b.fullCount} л.</b></button>`).join('')}</div>
    <div class="bench-scroll"><table><thead><tr><th>Формат</th><th>Длина</th><th>Ширина</th><th>В наличии</th><th>Сом/лист</th><th>Взято</th><th></th></tr></thead>
    <tbody>${format({l:m.L,w:m.W,qty:m.qty,price:m.price},-1)}${(m.formats||[]).map(format).join('')}</tbody></table></div>
    <div class="bench-head"><button class="btn sm" id="newFormat">＋ Формат</button><span>Размеры в мм · ∞ без лимита</span><button id="saveFormats" class="btn sm">Применить форматы</button></div>
    </section>
    <section class="panel"><div class="bench-head"><h3>Карта раскроя</h3>
    <select id="strategy" class="inp" aria-label="Приоритет оптимизации">${[['area','Меньше площадь'],['sheets','Меньше листов'],['cut','Короче рез']].map(([k,n])=>opt(k,n,k===(o.priority||'area'))).join('')}</select></div>
    <div class="bench-info">${x.mode==='cnc'?'Нестинг':'Пила'} · ${r.k} мм　 Торцовка ${o.trimL??o.trim} / ${o.trimW??o.trim} мм　 ${fmt(r.cut)} м реза　 ${r.stockUsed.length} ост. со склада</div>
    ${message.length?`<div class="bench-error">${esc([...new Set(message)].slice(0,5).join(' · '))}</div>`:''}
    ${r.manual?'<p>Зафиксирована ручная карта. Вернитесь к автоматической раскладке для смены приоритета.</p>':''}
    ${g?`<div class="bench-map">${sheetSvg(g.s,o,x.mode==='cnc',true)}</div>
    <div class="bench-head"><button class="btn sm" id="prev" ${!page?'disabled':''}>←</button><b>Карта ${page+1} / ${groups.length} · ${g.s.L} × ${g.s.W} · ${g.n} шт. · ${g.s.items.length} дет./лист</b><button class="btn sm" id="next" ${page+1>=groups.length?'disabled':''}>→</button></div>`:'<p>Нет размещённых деталей.</p>'}
    </section></div>
    <section class="panel bench-results"><div class="bench-head"><h3>Весь заказ</h3><span>${t.parts} / ${t.requested} дет.</span></div>
    ${stale?'<p class="bench-error">Исходные данные изменены. Для разницы нужен новый отчёт GibLab.</p>':''}
    <div class="bench-scroll"><table><thead><tr><th>Показатель</th><th>Artisan</th><th>GibLab</th><th>Разница</th></tr></thead><tbody>
    ${table.map(([n,a,b,d],i)=>`<tr><td>${n}</td><td><b>${fmt(a)}</b></td><td>${number('data-ref="'+metrics[i][0]+'" placeholder="—"'+(i===5?' max="100"':''),b,'GibLab · '+n,0,i<3?1:'any')}</td><td>${d>0?'+':''}${fmt(d)}</td></tr>`).join('')}</tbody></table></div>
    <p>${saved?'Данные отчёта сохранены в этом браузере.':Object.keys(ref.data).length?'Счётчики взяты из файла GibLab. Сверьте их с отчётом.':'Введите итоги из отчёта GibLab. Пустые поля не считаются нулём.'} Разница = Artisan − GibLab.</p>
    <div class="bench-head"><button class="btn sm" id="resetRef">Очистить ввод</button><button class="btn sm primary" id="saveRef">Сохранить отчёт</button></div>
    <details><summary>Как считаем показатели</summary><p>Взятая площадь включает складские остатки. Вне деталей — вся площадь за вычетом пильных прямоугольников, включая торцовку, пропил и полезные остатки. Заполнение считается по площади. Резы суммируются по каждому листу без пакетирования. Сравнивайте при одинаковом составе работ и запасах.</p></details>
    ${t.total==null?'<p>Смета скрыта до полного расчёта, проверки импорта и заполнения цен.</p>':''}
    </section></div>
    ${R.edges.length?`<details class="panel"><summary><b>Кромка и цены · ${R.edges.length} вида</b>　 Оклейка ${fmt(t.glue)} м · расход ${fmt(t.edge)} м</summary>
    <div class="bench-scroll"><table><thead><tr><th>Кромка</th><th>Толщина</th><th>Сторон</th><th>Оклейка, м</th><th>Расход, м</th><th>Клиента</th><th>Сом/м ленты</th><th>Сом/м работы</th></tr></thead><tbody>
    ${R.edges.map(e=>{const b=P.bands[e.ref];return `<tr data-edge><td>${esc(e.name)}</td><td>${b.t} мм</td><td>${e.sides}</td><td>${fmt(e.glue)}</td><td>${fmt(e.mat)}</td><td><input aria-label="Кромка клиента" type="checkbox" data-client ${b.supplied?'checked':''}></td><td>${money('data-tape',b.matPrice)}</td><td>${number('data-rate placeholder="'+esc(R.base.edgePrice)+'"',b.price,'Цена работы за метр')}</td></tr>`}).join('')}</tbody></table></div>
    <button class="btn sm" id="saveEdges">Применить цены кромки</button></details>`:''}
    <section class="panel"><div class="bench-head"><h3>Детали · ${esc(m.name)}</h3><span>${['Пильные размеры','Чистовые размеры','После прифуговки'][o.sizeMode]} · ${parts.length} поз.</span></div>
    <div class="row bench-tools"><b id="selected"></b><select class="inp" id="moveMat" aria-label="Изменить материал"><option value="">Материал без изменений</option>${mats.map((a,i)=>opt(i,a.name+' · '+a.t+' мм')).join('')}</select>
    <select class="inp" id="sides" aria-label="Стороны кромки">${[['t','Верх'],['b','Низ'],['l','Слева'],['r','Справа'],['tblr','По периметру']].map(([k,n])=>opt(k,n)).join('')}</select>
    <select class="inp" id="band" aria-label="Назначить кромку"><option value="">Кромка без изменений</option><option value="-">Снять кромку</option>${sideChoices}</select>
    <button class="btn sm" id="batch">Применить к выбранным</button></div>
    <div class="bench-scroll bench-parts"><table><thead><tr><th><input type="checkbox" id="allRows" aria-label="Выбрать все"></th><th>№ · Деталь</th><th>Длина</th><th>Ширина</th><th>Шт.</th><th>Текстура</th><th>На пилу, мм</th><th>Кромка · В / Н / Л / П</th></tr></thead><tbody>
    ${parts.map((p,i)=>{const saw=sawSize(P,p,o);return `<tr data-p="${i}"><td><input type="checkbox" data-pick aria-label="Выбрать №${p.id}" ${selection.has(p.id)?'checked':''}></td><td>${p.id} · ${esc(p.name)}</td>
    <td>${number('data-dl',p.l,'Длина №'+p.id,0.01)}</td><td>${number('data-dw',p.w,'Ширина №'+p.id,0.01)}</td><td>${number('data-count',p.count,'Количество №'+p.id,1,1)}</td>
    <td><input type="checkbox" data-grain aria-label="Сохранить текстуру №${p.id}" ${p.grain?'checked':''}></td><td><b>${saw.l} × ${saw.w}</b></td><td>${[...'tblr'].map(k=>esc(P.bands[p.edges[k]]?.name||'—')).join(' / ')}</td></tr>`}).join('')}</tbody></table></div>
    <div class="bench-head"><span>Текстура запрещает поворот. Размеры и количество сохраняются одной правкой.</span><button class="btn primary" id="applyParts">Применить и пересчитать</button></div></section>
    </div>`;
  const on=(s,fn)=>{if(q(s)) q(s).onclick=fn;};
  const valid=el=>el.reportValidity();
  const selected=()=>{
    const n=parts.filter(p=>selection.has(p.id)).length;
    q('#selected').textContent='Выбрано '+n;
    q('#allRows').checked=!!parts.length && n===parts.length;
    q('#allRows').indeterminate=n>0 && n<parts.length;
  };
  selected();
  all('[data-pick]').forEach((box,i)=>box.onchange=()=>{selection[box.checked?'add':'delete'](parts[i].id);selected();});
  q('#allRows').onchange=e=>{
    const checked=e.target.checked;
    all('[data-pick]').forEach((box,i)=>{box.checked=checked;selection[checked?'add':'delete'](parts[i].id);});
    selected();
  };
  const dirty=new Set();
  const titles={edges:'Применить цены кромки',ref:'Сохранить отчёт',sheets:'Применить форматы',parts:'Применить и пересчитать'};
  root.querySelector('.bench').oninput=e=>{
    const field=e.target;
    if(field.closest('[data-edge]'))dirty.add('edges');
    if(field.matches('[data-ref]')) {dirty.add('ref');field.closest('tr').lastElementChild.textContent='…';}
    if(field.closest('[data-f]')) dirty.add('sheets');
    if(field.closest('[data-p]') && !field.matches('[data-pick]')) dirty.add('parts');
  };
  // Keep unrelated sections editable only once the current draft is saved.
  const groupOf=field=>field.closest('[data-edge]')?'edges':field.matches('[data-ref]')?'ref':field.closest('[data-f]')?'sheets':field.closest('[data-p]') && !field.matches('[data-pick]')?'parts':null;
  const blockOther=e=>{
    const group=groupOf(e.target);
    if(group && dirty.size && !dirty.has(group)) {
      e.preventDefault();
      toast('Сначала сохраните изменения в текущем разделе');
    }
  };
  const bench=root.querySelector('.bench');
  bench.addEventListener('beforeinput',blockOther);
  bench.addEventListener('click',blockOther,true);
  const ready=section=>{
    if ([...dirty].some(k=>k!==section)) {toast('Сначала нажмите «'+titles[[...dirty][0]]+'»');return false;}
    return true;
  };
  all('[data-m]').forEach(b=>b.onclick=()=>{if(!ready())return;active=mats[+b.dataset.m].id;selection.clear();page=0;refresh();});
  on('#prev',()=>{if(ready()){page--;refresh();}});
  on('#next',()=>{if(ready()){page++;refresh();}});
  on('#openMap',()=>{if(ready())setUi({screen:'project',op:'m:'+m.id,sub:'cut',sheet:page,overview:false,skipStart:true,top:'ops'});});
  q('#strategy').disabled=!!r.manual;
  q('#strategy').onchange=e=>{
    if(!ready()){e.target.value=o.priority||'area';return;}
    const priority=e.target.value;
    change(()=>{m.params={...m.params,priority};page=0;});
  };
  q('#supplied').onchange=e=>{
    if(!ready()){e.target.checked=!!m.supplied;return;}
    change(()=>{m.supplied=e.target.checked;});
  };
  const readFormat=row=>{
    const field=k=>row.querySelector('[data-'+k+']');
    const qty=field('qty'), price=field('price');
    const l=+field('l').value,w=+field('w').value;
    if (!Array.from(row.querySelectorAll('input')).every(valid) || !(l>0&&w>0) || (!qty.value && row.dataset.f!=='-1') || !Number.isSafeInteger(+qty.value)) return null;
    return {l,w,qty:qty.value===''?null:+qty.value,...(price?{price:price.value===''?undefined:+price.value}:{})};
  };
  const bindRemove=()=>all('[data-remove]').forEach(b=>b.onclick=()=>{if(!ready('sheets'))return;b.closest('tr').remove();dirty.add('sheets');});
  bindRemove();
  on('#newFormat',()=>{
    if(!ready('sheets'))return;
    const rows=all('[data-f]');
    rows.at(-1).insertAdjacentHTML('afterend',format({l:m.L,w:m.W,qty:1,id:-1},m.formats?.length+rows.length||rows.length));
    bindRemove();dirty.add('sheets');all('[data-l]').at(-1).select();
  });
  on('#saveFormats',()=>{
    if(!ready('sheets'))return;
    const rows=all('[data-f]'), fs=rows.map(readFormat);
    if(fs.some(f=>!f))return toast('Проверьте размеры и целое количество листов');
    const [a,...extra]=fs;
    change(()=>{
      m.L=a.l;m.W=a.w;m.qty=a.qty;
      if ('price' in a) {m.price=a.price;if(a.price!=null) delete m.priceM2;}
      m.formats=extra.map((f,i)=>{
        const prev=m.formats?.[rows[i+1].dataset.f];
        return {...prev,...f,id:prev?.id??Date.now()+i};
      });
      page=0;
    });
  });
  on('#saveEdges',()=>{
    if(!ready('edges') || !all('[data-edge] input').every(valid))return;
    change(()=>all('[data-edge]').forEach((row,i)=>{
      const b=P.bands[R.edges[i].ref];
      b.supplied=row.querySelector('[data-client]').checked;
      for(const [selector,k] of [['[data-tape]','matPrice'],['[data-rate]','price']]){
        const v=row.querySelector(selector).value;
        if(v==='') delete b[k]; else b[k]=+v;
      }
    }));
  });
  const applyParts=batch=>{
    if(!ready('parts'))return;
    const target=q('#moveMat').value,band=q('#band').value;
    if(batch && (!parts.some(p=>selection.has(p.id)) || (!band && !target))) return toast('Выберите детали и новый материал или кромку');
    const replacements=new Map();
    for(const row of all('[data-p]')){
      const p=parts[row.dataset.p],next={...p,edges:{...p.edges}};
      if(!Array.from(row.querySelectorAll('input')).every(valid))return;
      next.l=+row.querySelector('[data-dl]').value;next.w=+row.querySelector('[data-dw]').value;
      next.count=+row.querySelector('[data-count]').value;next.grain=row.querySelector('[data-grain]').checked;
      if(!(next.l>0&&next.w>0&&next.count>0&&Number.isSafeInteger(next.count)))return toast('Проверьте строку №'+p.id);
      if(batch && selection.has(p.id)){
        if(target){
          const dest=R.mats[+target];
          if(+dest.o.sizeMode!==+o.sizeMode || dest.mode!==x.mode)return toast('Режимы ввода размеров или раскроя отличаются. Сначала согласуйте их.');
          next.material=dest.m.id;
        }
        if(band)for(const side of q('#sides').value)next.edges[side]=band==='-'?null:band;
      }
      const dest=R.mats.find(a=>a.m.id===next.material);
      const saw=sawSize(P,next,dest.o);
      if(!(saw.l>0&&saw.w>0))return toast('Кромка больше детали №'+p.id);
      replacements.set(p,next);
    }
    if(sum(P.parts,p=>(replacements.get(p)||p).count)>10000)return toast('В локальной версии до 10 000 деталей');
    change(()=>{
      P.parts=P.parts.map(p=>replacements.get(p)||p);
      if(batch&&target)active=mats[+target].id;
      selection.clear();page=0;
    });
  };
  on('#batch',()=>applyParts(true));on('#applyParts',()=>applyParts(false));
  if(stale)all('[data-ref]').forEach(el=>{el.placeholder=el.value?'Было '+el.value:'—';el.value='';});
  on('#saveRef',()=>{
    if(!ready('ref'))return;
    const inputs=all('[data-ref]');
    if(!inputs.every(valid))return;
    const data=Object.fromEntries(inputs.filter(i=>i.value!=='').map(i=>[i.dataset.ref,+i.value]));
    if(!Object.keys(data).length)return toast('Внесите хотя бы один показатель GibLab');
    store.set(refKey,{key,data});refresh();
  });
  on('#resetRef',()=>{if(ready('ref')){store.del(refKey);refresh();}});
  on('#benchCSV',()=>{
    if(!ready())return;
    const output=[['Показатель','Artisan',stale?'GibLab (старый заказ)':'GibLab','Разница'],...table,
      ['Статус',!t.ok?'Неполный расчёт':stale?'Исходные данные изменены':'Расчёт выполнен'],
      ['Материал','Толщина','Листы','Остатки','Детали','Резы, м'],
      ...R.mats.map(a=>[a.m.name,a.m.t,a.r.fullCount,a.r.stockUsed.length,sum(a.r.sheets,s=>s.items.length),a.r.cut])];
    const cell=v=>typeof v==='number'?String(+v.toFixed(3)).replace('.',','):'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
    const url=URL.createObjectURL(new Blob(['\ufeff'+output.map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='Artisan-GibLab.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
}
