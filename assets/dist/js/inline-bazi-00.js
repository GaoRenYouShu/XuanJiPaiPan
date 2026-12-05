
/* ============ 事业财运：按章节1-7，纯文本表格化 + 文字层兜底 ============
 * 1 本命基调 | 2 十神关系 | 3 神煞纳音十二长生 | 4 六亲与命局特征
 * 5 风险预警 | 6 职业机遇 | 7 名利层级
 * 铁律：单元格纯文本（无<b>/<span>等HTML标签）；空格以"-"；禁斜杠与全角竖线符号；
 *       无法表格化的总结性文字以"补充说明"附加在表格后。
 */
function scl(s){ return String(s==null?'':s).replace(/[。；；\s]+$/,'').trim(); }
function cutYunTail(s){ return cardCutYunTail(s); }
function escT(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\uFF0F/\u2502|]/g,'、'); }
/* escC = escT 基础上删除十神个数信息（"命局X个"等无意义计数） */
function escC(s){ return escT(String(s==null?'':s).replace(/命局\d+个[、，,；;]?/g,'')); }
/* 文字段尾统一补句号。排除：已有结束标点（。！？…）、冒号未完、纯标点、占位（- 等）、纯数字、短标签（≤2字）。
 * 分号、逗号、顿号结尾→转句号；括号结尾→括号外补句号；按 [[BR]] 分段逐段处理。 */
function addPeriods(s){
  if(s==null) return s;
  return String(s).split('[[BR]]').map(seg=>{
    let x=seg.replace(/\s+$/,'');
    if(!x) return seg;
    if(/[。！？…]$/.test(x)) return seg;
    if(/[:：]$/.test(x)) return seg;
    if(/^[\s\-—–•。，,、；;：:（）()]+$/.test(x)) return seg;
    if(/^[\d\s.％%]+$/.test(x)) return seg;
    if(x.length<=2) return seg;
    /* 无标点的 ≤6 字短语视为名词、标签（神煞名"天乙贵人"、状态词"平和"等），不加句号 */
    if(x.length<=6 && !/[，,、；;：:。！？…（）()]/.test(x)) return seg;
    if(/[；;]$/.test(x)) return x.slice(0,-1)+'。';
    if(/[，,、]$/.test(x)) return x.slice(0,-1)+'。';
    if(/[）)]$/.test(x)) return x+'。';
    return x+'。';
  }).join('[[BR]]');
}
/* sec(title, rows, heads, lblCol, cls) — 单元格纯文本，空格填-；cls 追加到 table 的 class（供列宽对齐定位）
 * secMerge(title, groups, heads, lblCol) — 首列同类只首行显示其余留空(用于分类合并) */
function sec(title, rows, heads, lblCol, cls){
  if(!rows||!rows.length) return '';
  const hd=heads.map(h=>(typeof h==='string'?{t:h}:h||{t:''}));
  const th=hd.map(h=>'<th>'+escT(h.t)+'</th>').join('');
  const body=rows.map(r=>{
    const tds=r.map((c,i)=>{ const v=(i===0&&c==='')? '': (c===''?'-':c); const isLbl=(lblCol===0&&i===0);
      /* 标签列（≤8字）不加句号；noperiod 列（古籍断语出处等）不加；长文标签列（古籍断语等）与非标签列内容列统一 addPeriods */
      let vv=(isLbl&&(v||'').length<=8)? v : ((hd[i]&&hd[i].noperiod)? v : addPeriods(v));
      vv=String(vv==null?'':vv).replace(/\[\[BR\]\]\s*$/,'');
      return '<td'+((lblCol===0&&i===0)?' class="lbl"':'')+((hd[i]&&hd[i].nowrap)?' class="nowrap"':'')+'>'+escC(vv).replace(/\[\[BR\]\]/g,'<br>')+'</td>'; }).join('');
    return '<tr>'+tds+'</tr>';
  }).join('');
  return '<div class="sub-h">'+escT(noSecNum(title))+'</div><div class="tbl-wrap"><table class="stab'+(cls?' '+cls:'')+'"><tr>'+th+'</tr>'+body+'</table></div>';
}
/* 十神经典断语表（四模块统一渲染）：合并同名分支（按 matchAll 权重序，Map 保持插入序）+ 数量截断。
 * 每模块最多输出 MAX_DUAN 条，超出部分以 sub-note 提示从略，避免某方向命中过多撑长表格、
 * 方向间数量不均。排序已由 REL.tenCombo.matchAll 统一完成（w 降序：核心经典组合→方向专断→刑冲补充），
 * 此处只消费其顺序，不再重复排序。 */
const MAX_DUAN = 15;
function duanTable(title, hits){
  if(!hits || !hits.length) return '';
  const mg = new Map();
  hits.forEach(x=>{
    const o = mg.get(x.tname);
    if(!o) mg.set(x.tname, { say: x.say });
    else if(o.say.indexOf(x.say) < 0) o.say += '；' + x.say;
  });
  const rows = Array.from(mg.entries()).map(([n,o])=>[n, cutYunTail(String(o.say).replace(/<[^>]*>/g,''))]);
  const shown = rows.slice(0, MAX_DUAN);
  let h = sec(title, shown, [{t:'组合',noperiod:true},'判定'], 0, 'stab-ssd');
  if(rows.length > MAX_DUAN) h += '<div class="sub-note">本模块另有 ' + (rows.length - MAX_DUAN) + ' 条十神断语从略（优先输出核心经典组合与方向专断）。</div>';
  return h;
}
/* 首列只显示每组的第一个，其余(该组行)首列留空。组项：[名称,内容] 或 [内容] */
function secCat(title, groups, heads){
  if(!groups||!groups.length) return '';
  const ncol=heads.length;
  const th=heads.map(h=>'<th>'+escT(h)+'</th>').join('');
  const body=[];
  groups.forEach(g=>{
    if(!g[1]||!g[1].length) return;
    for(let k=0;k<g[1].length;k++){
      const it=g[1][k];
      const name=(ncol===3)?(it[0]||''):'';
      const content=(ncol===3)?(it.slice(1).join(' - ')):(it.join(' - '));
      if(!content&&!name) continue;
      let tds='<td class="lbl">'+(k===0?escT(g[0]):'')+'</td>';
      if(ncol===3){ tds+='<td>'+escC(name)+'</td><td>'+escC(addPeriods(content))+'</td>'; }
      else { tds+='<td>'+escC(addPeriods(content))+'</td>'; }
      body.push('<tr>'+tds+'</tr>');
    }
  });
  return '<div class="sub-h">'+escT(noSecNum(title))+'</div><div class="tbl-wrap"><table class="stab"><tr>'+th+'</tr>'+body.join('')+'</table></div>';
}
/* 表格小标题去序号前缀："2.1  十神关系总览"→"十神关系总览"（"1  "、"6.2  "等同理） */
function noSecNum(t){ return String(t==null?'':t).replace(/^\s*\d+(\.\d+)?([.、，]|\s+)\s*/,''); }
function note(html){ return '<div class="sub-note">'+html+'</div>'; }
/* ---------- 1 本命基调（八字重财官） ---------- */
function T1(){
  /* 本命基调表取自生成层终值：八行在事业卡组装处直接出行，
     此处只按原两列排版，不再从卡片文字里切段抠值。 */
  const M=(typeof window!=='undefined'&&window.__BAZI_CORE_MODEL)||{};
  const secs=(M.career&&M.career.sections)||[];
  let rows=null;
  for(let i=0;i<secs.length;i++){
    const s=secs[i];
    if(s.title==='本命基调'&&s.heads&&s.rows&&s.rows.length&&s.rows[0].cells){
      rows=s.rows.map(r=>r.cells.slice(0,2));
      break;
    }
  }
  if(!rows) return '';
  return sec('1  本命基调', rows, ['项目','内容'], 0);
}
/* ---------- 2 十神关系（总览） ---------- */
/* ---------- 2 十神关系（生克组合+十神经典断语）＝直接调顶层资产 REL.ten / REL.tenCombo ---------- */
function T2b(){
  /* 十神经典断语取自生成层终值：命中合并与权重序在事业卡组装处完成，
     此处只按原列头排版并按原上限截断。 */
  const rows=modelRows('career','十神经典断语');
  if(!rows.length) return '';
  let h=sec('2.3  十神经典断语', rows.slice(0, MAX_DUAN), [{t:'组合',noperiod:true},'判定'], 0, 'stab-ssd');
  if(rows.length>MAX_DUAN) h+='<div class="sub-note">本模块另有 '+(rows.length-MAX_DUAN)+' 条十神断语从略（优先输出核心经典组合与方向专断）。</div>';
  return h;
}
/* 生克组合表后补充：格局倾向、十神结构 两段最重要的分析（补注文字在生成层组装，此处按段名直取） */
function T2note(){
  const rows=modelRows('career','十神关系补注');
  if(!rows.length||!rows[0][0]) return '';
  return note(rows[0][0]);
}
/* ---------- 3(4) 神煞  纳音  十二长生（合并一张，分类列仅首行） ---------- */
function T3(){
  /* 神煞、纳音、十二长生三组行取自生成层终值，此处只按原分类合并排版。 */
  const rows=modelRows('career','神煞、纳音与十二长生');
  if(!rows.length) return '';
  const groups=[];
  let cur=null;
  rows.forEach(r=>{
    const cat=r[0]||'';
    if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); }
    cur[1].push([r[1]||'', r[2]||'']);
  });
  return secCat('3  神煞、纳音与十二长生', groups, ['分类','名称','内容']);
}
/* 四柱六亲：柱位→六亲；状态与作用=该柱原文解读直接入栏（行值取自生成层终值） */
function T4(){
  const rows=modelRows('career','六亲与命局特征');
  if(!rows.length) return '';
  return sec('4  六亲与命局特征', rows, ['宫位十神','状态与作用'], 0);
}
/* ---------- 5 风险预警（分类合并：风险、短板、可证伪 仅首行） ---------- */
function T5(){
  /* 风险预警三组行取自生成层终值，此处只按原分类合并排版。 */
  const rows=modelRows('career','风险预警');
  if(!rows.length) return '';
  const groups=[];
  let cur=null;
  rows.forEach(r=>{
    const cat=r[0]||'';
    if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); }
    cur[1].push([r[1]||'']);
  });
  return secCat('5  风险预警', groups, ['分类','提示']);
}
/* 模型段取行：四卡发布的结构化终值按段名直取，不再从卡片文字回解析。 */
function modelRows(cardKey, title){
  const M=(typeof window!=='undefined'&&window.__BAZI_CORE_MODEL)||{};
  const secs=(M[cardKey]&&M[cardKey].sections)||[];
  for(let i=0;i<secs.length;i++){
    const s=secs[i];
    if(s.title===title&&s.heads&&s.rows&&s.rows.length&&s.rows[0].cells) return s.rows.map(r=>r.cells.slice());
  }
  return [];
}
/* ---------- 6 职业机遇 ---------- */
function T6(){
  let h='';
  const jobs=modelRows('career','职业方向与宜忌');
  if(jobs.length) h+=sec('6.1  职业方向与宜忌', jobs, ['宜忌',{t:'十神',nowrap:true},{t:'方向',nowrap:true},'依据'], 0, 'stab-cy');
  const forms=modelRows('career','就业形态');
  if(forms.length) h+=sec('6.2  就业形态', forms, ['形态','契合','判据'], 0, 'stab-cy');
  /* 财库不在此出条：财库定调归表1 本命基调财库栏，开合二说与土库辰戌二说归本命分析墓库速查行，此处不重复输出 */
  const inds=modelRows('career','五行行业对照');
  if(inds.length) h+=sec('6.3  五行行业对照', inds, ['五行','宜忌','行业'], 0, 'stab-inds');
  // 行业成败附加说明：补注文字在生成层组装，此处按段名直取
  const noteRows=modelRows('career','职业机遇补注');
  if(noteRows.length&&noteRows[0][0]) h+=note(noteRows[0][0]);
  const gjRows=modelRows('career','古籍断语');
  if(gjRows.length) h+=sec('6.4  古籍断语', gjRows, ['断语',{t:'出处',noperiod:true}], 0, 'stab-a2');
  return h;
}
/* ---------- 7 名利层级（十行取自生成层终值） ---------- */
function T7(){
  /* 名利层级十行取自生成层终值，此处只按原三列排版并按原规则分段。 */
  const rows=modelRows('career','名利层级').map(r=>r.map(c=>String(c==null?'':c).replace(/<[^>]*>/g,'')));
  if(!rows.length) return '';
  rows.forEach(r=>{ if(r[2]) r[2]=sentBR(r[2]); });
  return sec('7  名利层级', rows, ['维度','层级','说明'], 0, 'stab-a3');
}
/* 说明列每句话分段：仅在句号后换行（[[BR]]），分号（；）为句内并列不换行，避免"长期投入；命理示…"被拆成两行；括号内不换行。 */
function sentBR(s){
  let t=String(s==null?'':s);
  // 逐句断行：句号后换行；成对全角括号内的句号不换行，如"结识。主晚运"整段保持一排
  t=t.replace(/。/g,function(m,off,str){
    const before=str.slice(0,off);
    return (before.lastIndexOf('（')>before.lastIndexOf('）'))? m : m+'[[BR]]';
  });
  return t.replace(/\[\[BR\]\][\s]*\[\[BR\]\]/g,'[[BR]]').replace(/\[\[BR\]\]$/,'');
}
/* ---------- 事业 7 表总渲染 ---------- */
function renderCareer7(card,BZ,A,eS,isMale){
  let h='';
  h+=T1();
  h+=T2b();
  h+=T2note();
  h+=T3();
  h+=T4();
  h+=T5();
  h+=T6();
  h+=T7();
  return h;
}
/* ============ 婚姻、性格健康、家庭子女 V17：按事业财运同样逻辑（章节.子表、纯文本、sub-note补充） ============ */
/* 复用通用工具：sec/secCat/note/scl/cutYunTail */
/* 具体十神判定（相对日主）：五行生克+阴阳。返回 比肩、劫财、食神、伤官、正财、偏财、正官、七杀、正印、偏印 */
/* 地支本气 */
/* ---- 模块通用：层级表（三维 + 综合判定 + 取向） ---- */
function levelBlock(card, title){
  /* 层级表数据取自生成层终值：四卡在算出三维等级与外部内在条件处直接出行，
     此处只按原列头与列宽排版，不再从卡片文字里正则抠取。 */
  const want=String(title||'').replace(/^\d+\s+/,'');
  const M=(typeof window!=='undefined'&&window.__BAZI_CORE_MODEL)||{};
  let rows=null;
  Object.keys(M).forEach(function(k){
    ((M[k]&&M[k].sections)||[]).forEach(function(s){
      if(!rows && s.title===want && s.heads && s.rows && s.rows.length && s.rows[0].cells) rows=s.rows.map(function(r){ return r.cells.map(function(c){ return String(c==null?'':c).replace(/<[^>]*>/g,''); }); });
    });
  });
  if(!rows) return '';
  rows.forEach(function(r){ if(r[2]&&typeof r[2]==='string') r[2]=sentBR(r[2]); });
  return sec(title, rows, ['维度','层级','说明'], 0, 'stab-a3');
}
/* 单元格收尾：去尾随圈序号（②③④…）、补齐失衡全角括号（cutYunTail 剥"、待岁运引出"会留孤儿左括号 */
function cleanCell(s){ return cardCleanCell(s); }
/* ========== 择偶方位两法（宫位法、择偶方向表法）========== */
const GAN_FANG2={'甲':'东','乙':'东','丙':'南','丁':'南','戊':'中央','己':'中央','庚':'西','辛':'西','壬':'北','癸':'北'};
const FANG_CHONG2={'子':'午','午':'子','丑':'未','未':'丑','寅':'申','申':'寅','卯':'酉','酉':'卯','辰':'戌','戌':'辰','巳':'亥','亥':'巳'};
const MONTH_JIAN2=['','寅','卯','辰','巳','午','未','申','酉','戌','亥','子','丑']; /* 1-12 月建落宫 */
/* 宫位法：男命以财星为妻星、女命以官杀为夫星，依夫妻星所临天干地支宫位定配偶方位（以出生地为圆点）。
 * 顺序：① 夫妻星天干透出（跳日干自身）→ 以坐下地支方位为主、天干所主方位为辅；
 *      ② 不现则查地支藏干（含日支）→ 以藏夫妻星之地支方位为据；
 *      ③ 再不现则取夫妻宫（日支）方位。 */
function gongWeiFa(BZ,isMale){ return xjGongWeiFa(BZ,isMale,ZHI_FANG,GAN_FANG2); }
/* 择偶方向表法：按农历出生月日，自月建落宫起一顺数至出生日期，落宫方向及其对冲方向即可能方位；
 * 闰月按当月算、夜子时仍按当天日期查（lunar 已按页面口径取好日期，此处直接取月日）。 */
function zeOuBiaoFa(BZ){ return xjZeOuBiaoFa(BZ,MONTH_JIAN2,FANG_CHONG2,ZHI_FANG); }
function renderMarry7(card,BZ,A,eS,isMale){
  let h='';
  // 1.1 十神经典断语（直调顶层 REL.tenCombo，marry 方向＋婚姻主题句，性别由顶层门控）
  try{
    const _cb=REL.tenCombo.buildCtx(BZ);
    const _mHits=REL.tenCombo.matchAll(_cb,{dirs:['marry'],theme:'marry'});
    h+=duanTable('1.1  十神经典断语', _mHits);
  }catch(e){}
  // 1.2 配偶星与夫妻宫（行值取自生成层终值）
  const spRows=modelRows('marry','配偶星与夫妻宫');
  if(spRows.length){
    spRows.forEach(r=>{ if(r[1]) r[1]=sentBR(r[1]); });
    h+=sec('1.2  配偶星与夫妻宫', spRows.filter(r=>r[1]&&r[1].length>1), ['项目','判定'], 0);
  }
  // 2 神煞、纳音与十二长生（三组行取自生成层终值）
  const shaRows=modelRows('marry','神煞、纳音与十二长生');
  if(shaRows.length){
    const groups=[]; let cur=null;
    shaRows.forEach(r=>{ const cat=r[0]||''; if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); } cur[1].push([r[1]||'', r[2]||'']); });
    h+=secCat('2  神煞、纳音与十二长生', groups, ['分类','名称','内容']);
  }
  // 3 六亲与婚恋特征（行值取自生成层终值）
  const sixRows=modelRows('marry','六亲与婚恋特征');
  if(sixRows.length) h+=sec('3  六亲与婚恋特征', sixRows, ['六亲','状态与作用'], 0);
  // 4 婚缘宜忌（三组行取自生成层终值）
  const riskRows=modelRows('marry','婚缘宜忌');
  if(riskRows.length){
    const groups=[]; let cur=null;
    riskRows.forEach(r=>{ const cat=r[0]||''; if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); } cur[1].push([r[1]||'']); });
    h+=secCat('4  婚缘宜忌', groups, ['分类','提示']);
  }
  // 5.1 婚缘机遇与择偶方向（行值取自生成层终值）
  const zeRows=modelRows('marry','婚缘机遇与择偶方向');
  if(zeRows.length){
    zeRows.forEach(r=>{ if(r[1]) r[1]=sentBR(r[1]); });
    h+=sec('5.1  婚缘机遇与择偶方向', zeRows.filter(r=>r[1]&&r[1].length>2), ['项目','内容'], 0);
  }
  const hyRows=modelRows('marry','婚缘说明补注');
  if(hyRows.length&&hyRows[0][0]) h+=note(hyRows[0][0]);
  // 5.2 古籍断语：取生成层结构化行
  const gjRows=modelRows('marry','古籍断语');
  if(gjRows.length) h+=sec('5.2  古籍断语', gjRows, ['断语',{t:'出处',noperiod:true}], 0, 'stab-a2');
  // 6 感情质量层级
  h+=levelBlock(card,'6  感情质量层级');
  return h;
}
function renderHealth7(card,BZ,A,eS,isMale){
  let h='';
  // ---- 1 身心基调：日主、阴阳、喜忌、性格、格局、总结（行值取自生成层终值）----
  const rows1=modelRows('health','身心基调');
  h+=sec('1  身心基调', rows1.filter(r=>r[1]), ['项目','内容'], 0, 'stab-a1');
  /* 十神性格健康总览并入“十神经典断语”表（同一数据源，不重复出表） */
  // 2b 十神经典断语（直调顶层，health 方向；六亲、身心断语按 cats 过滤、性别门控）
  // 统一走 duanTable（合并同名 + 权重序截断）
  try{
    const _cb=REL.tenCombo.buildCtx(BZ);
    const _hHits=REL.tenCombo.matchAll(_cb,{dirs:['health'],theme:'health'});
    h+=duanTable('2  十神经典断语', _hHits);
  }catch(e){};
  // ---- 3 神煞纳音十二长生（行值取自生成层终值）----
  { const shaRows=modelRows('health','神煞、纳音与十二长生');
    if(shaRows.length){
      const groups=[]; let cur=null;
      shaRows.forEach(r=>{ const cat=r[0]||''; if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); } cur[1].push([r[1]||'', r[2]||'']); });
      h+=secCat('3  神煞、纳音与十二长生', groups, ['分类','名称','内容']);
    }
    const xjRows=modelRows('health','神煞喜忌');
    if(xjRows.length&&xjRows[0][0]) h+=note(cleanCell(scl(xjRows[0][0]))+'。');
  }
  // ---- 4 六亲脏腑与命局特征（行值取自生成层终值）----
  { const sixRows=modelRows('health','六亲脏腑与命局特征').filter(r=>r[1]);
    if(sixRows.length) h+=sec('4  六亲脏腑与命局特征', sixRows, ['项目','状态与作用'], 0)
      +note('脏腑一项所言为先天易感倾向与调养方向，非诊断结论；身体不适请就医。'); }
  // ---- 5 风险预警（三组行取自生成层终值）----
  { const riskRows=modelRows('health','风险预警');
    if(riskRows.length){
      const groups=[]; let cur=null;
      riskRows.forEach(r=>{ const cat=r[0]||''; if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); } cur[1].push([r[1]||'']); });
      h+=secCat('5  风险预警', groups, ['分类','提示']);
    } }
  // ---- 6.1 养护调护方向（行值取自生成层终值）----
  { const yhRows=modelRows('health','养护调护方向');
    if(yhRows.length) h+=sec('6.1  养护调护方向', yhRows, ['项目','内容'], 0); }
  // ---- 6.2 寿元根基（行值取自生成层终值，首句总述单列补注）----
  const syRows=modelRows('health','寿元根基');
  if(syRows.length) h+=sec('6.2  寿元根基', syRows.filter(r=>r[1]), ['项目','内容'], 0);
  const syNoteRows=modelRows('health','寿元根基补注');
  if(syNoteRows.length&&syNoteRows[0][0]) h+='<div class="sub-note">'+syNoteRows[0][0]+'</div>';
  // 古籍断语：取生成层结构化行
  const gjRows=modelRows('health','古籍断语').map(r=>[cleanCell(r[0]), r[1]]);
  if(gjRows.length) h+=sec('6.3  古籍断语', gjRows, ['断语',{t:'出处',noperiod:true}], 0, 'stab-a2');
  // ---- 7 身心素质层级 ----
  h+=levelBlock(card,'身心素质层级');
  return h;
}
/* ================= 四、家庭子女 ================= */
function renderFamily7(card,BZ,A,eS,isMale){
  let h='';
  /* 十神家庭子女总览并入“十神经典断语”表（同一数据源，不重复出表） */
  // 1b 十神经典断语（直调顶层，family 方向；六亲、子女、手足断语按 cats 过滤、性别门控）
  // 统一走 duanTable（合并同名 + 权重序截断）
  try{
    const _cb=REL.tenCombo.buildCtx(BZ);
    const _fHits=REL.tenCombo.matchAll(_cb,{dirs:['family'],theme:'family'});
    h+=duanTable('1  十神经典断语', _fHits);
  }catch(e){};
  // 2 神煞纳音十二长生（行值取自生成层终值）
  { const shaRows=modelRows('family','神煞、纳音与十二长生');
    if(shaRows.length){
      const groups=[]; let cur=null;
      shaRows.forEach(r=>{ const cat=r[0]||''; if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); } cur[1].push([r[1]||'', r[2]||'']); });
      h+=secCat('2  神煞、纳音与十二长生', groups, ['分类','名称','内容']);
    }
    const xjRows=modelRows('family','神煞喜忌');
    if(xjRows.length&&xjRows[0][0]) h+=note(cleanCell(scl(xjRows[0][0]))+'。');
  }
  // 3 六亲与命局特征（行值取自生成层终值）
  { const sixRows=modelRows('family','六亲与命局特征');
    if(sixRows.length) h+=sec('3  六亲与命局特征', sixRows, ['项目','状态与作用'], 0); }
  // 4 风险预警（三组行取自生成层终值）
  { const riskRows=modelRows('family','风险预警');
    if(riskRows.length){
      const groups=[]; let cur=null;
      riskRows.forEach(r=>{ const cat=r[0]||''; if(!cur||cur[0]!==cat){ cur=[cat,[]]; groups.push(cur); } cur[1].push([r[1]||'']); });
      h+=secCat('4  风险预警', groups, ['分类','提示']);
    } }
  // 5.1 家庭经营方向（行值取自生成层终值）
  { const jyRows=modelRows('family','家庭经营方向');
    if(jyRows.length) h+=sec('5.1  家庭经营方向', jyRows, ['项目','内容'], 0); }
  // 5.2 古籍断语：取生成层结构化行
  const gjRows=modelRows('family','古籍断语');
  if(gjRows.length) h+=sec('5.2  古籍断语', gjRows, ['断语',{t:'出处',noperiod:true}], 0, 'stab-a2');
  // 6 家庭子女缘分层级
  h+=levelBlock(card,'6  家庭子女缘分');
  return h;
}
/* ================= 渲染 ================= */
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
/* ============ 关联数术联动：仅列真正能联动者 ============
 * 传出生信息（基于出生时刻，真联动）：八字合婚、紫微斗数、择日
 * 喜用神联动：奇门遁甲（喜用五行映射九宫）
 * 按当前问事时间（不传出生信息）：六爻、梅花、大六壬、小六壬、太乙，不列入联动 */
const LINK_TOOLS=[
  {id:'hehun',name:'八字合婚',ico:'💑',desc:'以本命盘为一方，自动带入出生信息与出生地，补另一方后合婚',tag:'传出生信息'},
  {id:'ziwei',name:'紫微斗数',ico:'🌟',desc:'以出生时刻与出生地自动排紫微命盘',tag:'传出生信息'},
  {id:'tieban',name:'铁板神数',ico:'🧮',desc:'以出生时刻自动起铁板盘，六亲问卷考时定刻、抽演条文',tag:'传出生信息'},
  {id:'qimen',name:'奇门遁甲',ico:'🧭',desc:'以喜用神五行映射九宫方位，判当前时空所喜方位吉凶',tag:'喜用联动'},
  {id:'xingming',name:'姓名学',ico:'📛',desc:'以喜用神五行参姓名五格数理三才配置，判姓名是否补益命局',tag:'喜用联动'},
  {id:'zeri',name:'择日吉时',ico:'📅',desc:'以本命盘出生信息推算喜用神，精择日课按喜忌加减分',tag:'传出生信息'}
];
/* ============ 名人输入方式 ============
 * 三库皆取自全站共用真源：名单两库（assets/name-celebs.js 策展库与 name-celebs-cbdb.js CBDB 库）
 * 与生辰库（assets/bazi-celebs-db.js），体量大（合计约十一兆）故按需懒加载：
 * 切到名人模式后首次联想或点检索才注入脚本，浏览器缓存后不再重复下载，未用名人检索者零请求。
 * 名单只载全名、朝代与身份短语，不载生辰：排盘须走四柱反查，本模块按人物朝代预置检索跨度并切四柱模式。 */
const CELEB_SPAN={
  '商':'-1600|-1046','西周':'-1046|-771','春秋':'-770|-476','战国':'-475|-221','秦':'-221|-207',
  '西汉':'-202|-8','东汉':'25|220','三国':'220|589','晋':'220|589','南北朝':'220|589',
  '隋':'581|618','唐':'618|907','五代':'907|960','宋':'960|1279','金':'960|1279',
  '元':'1271|1368','明':'1368|1644','清':'1644|1911','民国':'1864|2103'
};
const CELEB_SPAN_KEYS=Object.keys(CELEB_SPAN).sort((a,b)=>b.length-a.length);
function celebSpanOf(dyn){
  if(!dyn) return null;
  if(CELEB_SPAN[dyn]) return CELEB_SPAN[dyn];
  const hit=CELEB_SPAN_KEYS.find(k=>dyn.indexOf(k)>=0);
  return hit?CELEB_SPAN[hit]:null;
}
/* 生辰无载时的措辞：须分活人与古人。
   在世或近现当代人物说"史未载"是错的：人还在世，无史可载，只是本站未收。
   说成本站未收才是实话，也不致让人以为翻过史料确无记载。
   古人则确是史籍未载生辰，两者不可混用同一句。 */
const CELEB_LIVING=/当代|现代|在世/;
function celebNoBirthWord(dyn){
  return CELEB_LIVING.test(dyn||'')
    ? '本站未收其生辰（在世人物的出生信息以本人公开为准，本站不擅收录），无法直接排盘；'
    : '史籍未载其确切生辰，无法直接排盘；';
}
/* 无生辰时的引导语：只说自行排盘，不指路到四柱反查。
   当代人物手里有的是出生年月日，四柱得由公历换算而来，让人去填干支是本末倒置；
   该走哪条输入方式由用户自己定，此处只交还主动权，不替他挑路。 */
const CELEB_NO_BIRTH_TAIL='若你掌握其出生信息，可自行排盘输出。';
/* 三库的在途装载：键到 Promise 的映射。
   同一库被重复请求时（打字触发联想一次、点检索再一次）共用同一次装载，
   否则会挂出两份 script，先到的那两份里若恰是同一库的副本，计数被副本凑满而另一库仍未就绪。 */
const _celebLibPending={};
function _loadCelebLib(src, key){
  if(window[key]) return Promise.resolve();
  if(_celebLibPending[src]) return _celebLibPending[src];
  _celebLibPending[src]=new Promise(res=>{
    const s=document.createElement('script');
    s.src=src;
    s.onload=res; s.onerror=res;
    document.head.appendChild(s);
  });
  return _celebLibPending[src];
}
/* 查库前须确认三库俱在：任一库缺失即开查会漏人，生辰库缺失还会把可排盘者标成无生辰。
   三库合计十一兆、异步抵达，先到者先触发 onload；若按先到即回调，
   首次检索会在另两库还没就绪时开查，策展库里明明有的人被判成"名单未载"，
   且给出的相近人物只来自已到的那一库，看上去像库里真没这个人。
   故一律等齐三库（失败亦放行，交由查库结果如实报未载）再回调。 */
function ensureCelebLibs(cb){
  Promise.all([
    _loadCelebLib('assets/name-celebs.js','NAME_CELEBS'),
    _loadCelebLib('assets/name-celebs-cbdb.js','NM_CBDB_FULL'),
    _loadCelebLib('assets/bazi-celebs-db.js','BAZI_CELEBS_DB')
  ]).then(()=>cb(), ()=>cb());
}
/* 人名查库：策展库优先（含身份短语），CBDB 库按首字桶行文本精确匹配全名 */
function celebLookup(nm){
  if(!nm) return null;
  const cur=window.NAME_CELEBS&&window.NAME_CELEBS[nm];
  if(cur) return {name:nm, dyn:cur.dynasty||'', role:cur.note||''};
  const B=window.NM_CBDB_FULL, bucket=B&&B[nm.charAt(0)];
  if(bucket){
    const rows=bucket.split('\n');
    const row=rows.find(r=>r.startsWith(nm+'\t'));
    if(row){ const c=row.split('\t'); return {name:c[0], dyn:c[1]||'', role:c[2]||''}; }
  }
  return null;
}
/* 人名联想：策展库键名与 CBDB 桶行同扫，前缀命中优先，合并去重各取若干 */
function celebSuggest(q){
  const out=[], seen=new Set();
  /* 生辰标记分两档：生年月日俱全者标可排盘，仅生年可考者标生年可考，两者不得混标 */
  const push=(name,dyn,role)=>{
    if(seen.has(name)||out.length>=12) return;
    seen.add(name);
    const _b=window.BAZI_CELEBS_DB&&window.BAZI_CELEBS_DB[name];
    out.push({name,dyn,role,hasBirth:!!(_b&&_b.y&&!_b.yo),hasYear:!!(_b&&_b.y&&_b.yo)});
  };
  const cur=window.NAME_CELEBS||{};
  Object.keys(cur).forEach(k=>{ if(k.indexOf(q)===0) push(k,cur[k].dynasty||'',cur[k].note||''); });
  const B=window.NM_CBDB_FULL, bucket=B&&B[q.charAt(0)];
  if(bucket){
    bucket.split('\n').forEach(r=>{
      if(!r||r.indexOf('\t')<0) return;
      const c=r.split('\t');
      if(c[0].indexOf(q)===0) push(c[0],c[1]||'',c[2]||'');
    });
  }
  return out;
}
function renderCelebSug(list){
  const box=document.getElementById('celebSug');
  if(!box) return;
  if(!list.length){ box.classList.remove('on'); box.innerHTML=''; return; }
  const esc2=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  box.innerHTML=list.map(p=>`<button type="button" data-nm="${esc2(p.name)}"><b>${esc2(p.name)}</b><span>${esc2(p.dyn)}${p.role?('　'+esc2(p.role)):''}${p.hasBirth?'　生辰可考':(p.hasYear?'　生年可考':'')}</span></button>`).join('');
  box.classList.add('on');
}
function bindCelebInput(){
  /* 联想复用姓名输入框：仅名人模式下响应，其余模式输入姓名不触发查库 */
  const inp=document.getElementById('bName'), box=document.getElementById('celebSug');
  if(!inp||inp._celebBound) return;
  inp._celebBound=true;
  inp.addEventListener('input', ()=>{
    const bm=document.getElementById('bMode');
    if(!bm || bm.value!=='celeb'){ box.classList.remove('on'); return; }
    const q=inp.value.trim();
    if(q.length<2){ box.classList.remove('on'); box.innerHTML=''; return; }
    /* 名库懒加载完成再渲染；回调取输入框现值，防加载期间继续输入导致联想落在旧词上 */
    ensureCelebLibs(()=>{ const cur=inp.value.trim(); if(cur.length>=2) renderCelebSug(celebSuggest(cur)); });
  });
  box.addEventListener('click', e=>{
    const b=e.target&&e.target.closest?e.target.closest('button[data-nm]'):null;
    if(!b) return;
    inp.value=b.getAttribute('data-nm');
    box.classList.remove('on'); box.innerHTML='';
  });
  inp.addEventListener('keydown', e=>{ if(e.key==='Escape'){ box.classList.remove('on'); } });
  inp.addEventListener('blur', ()=>{ setTimeout(()=>{ if(box) box.classList.remove('on'); },200); });
}
/* 名人出生地：库载三级地名取可读文本（市与省同名者不重复并写，区县空则止于市） */
function celebPlaceText(birth){
  const p=birth&&birth.bp;
  if(!p||!p[0]) return '';
  const _seg=p[1]&&p[1]!==p[0]?p[1]:'';
  const _dst=p[2]&&p[2]!==p[1]?p[2]:'';
  return [p[0],_seg,_dst].filter(Boolean).join('');
}
/* 名人出生地经度：由三级地名现查全站坐标真源，库内只存地名不存坐标，免各处重复维护经度表。
   库载只到省者按该省代表经度回折：这一层精度由 celebPlaceNote 在页面上明写，
   读者知其所据是省域代表点而非具体市县，与用户自填出生地未定之情不同，不算暗兜底。
   查不出经度者返回 null，调用方按不校正处理。 */
function celebLng(birth){
  const p=birth&&birth.bp;
  if(!p||!p[0]||typeof findLng!=='function') return null;
  const l=findLng(p[0],p[1]||'',p[2]||'');
  if(typeof l==='number'&&!isNaN(l)) return l;
  if(!p[1]&&!p[2]){
    const pc=provCenter(p[0]);
    if(pc&&typeof pc.lng==='number'&&!isNaN(pc.lng)) return pc.lng;
  }
  return null;
}
/* 直辖市判定：省下只有一个市且市名与省名同，即省与市是一回事（北京、天津、上海、重庆）。
   由坐标真源的表形推得，不另立名单，免得两处维护不一致。 */
function isMunicipal(prov){
  const list=typeof PROV!=='undefined'&&PROV[prov];
  return !!(list&&list.length===1&&list[0].c===prov);
}
/* 名人生地措辞：库载出生地有的只到省，有的细到区县。只到省者按省域代表经度回折，
   措辞须如实说出这一层精度，不让人误以为已落到具体市县。
   无坐标时分三段：有记载而无从校正者说出记载在何处；近现代人物按标准时记录，
   不校正即按标准时出盘；古人记时用地方时，史载时辰本身就是当地时间，再折一次反倒是错盘。
   三段不可混用一句，也不可把本站未收说成史未载。
   可见文字只说校正与否这一专业事实，不说为何校正不了：坐标表的完备程度属后端数据状况，
   写出来即暴露数据来源与校正过程。 */
const CELEB_STD_TIME=/当代|现代|近现代|民国/;
function celebPlaceNote(birth){
  const p=birth&&birth.bp;
  if(!p||!p[0]){
    const _n=birth&&birth.bpName;
    if(_n) return '出生地载于'+_n+'，未作经度校正，按标准时出盘。';
    return CELEB_STD_TIME.test((birth&&birth.dyn)||'')
      ? '出生地未载，按标准时出盘，未经经度校正。'
      : '史未载出生地，按史载地方时排盘，不经经度校正。';
  }
  const _t=celebPlaceText(birth);
  /* 直辖市省即市，省名本身就是市名，再说该省代表经度反而把精度说低了 */
  if(p[1]||isMunicipal(p[0])) return '史载出生地'+_t+'，排盘按该地经度回折真太阳时。';
  return '史载出生地在'+_t+'，具体市县未载，排盘按该省代表经度回折真太阳时。';
}
/* 名人时辰来源措辞：hs 记来源，1 为史载（档案、年谱、自述、权威传记明载），
   2 为传世（命理界长期流通、生平可相印证）。两层措辞分开，不把传世说成史载，
   也不把无记载者说成有记载；无 hs 者即史未详，按午时正计。 */
function celebHourSrc(birth){
  const _z=ZHI_ORDER[Math.floor(((birth&&birth.h!=null?birth.h:12)+1)%24/2)]+'时';
  if(!birth||birth.h==null) return {tag:'时辰史未详，按午时正计', name:'', hs:0};
  if(birth.hs===1) return {tag:'时辰据史载'+_z, name:_z, hs:1};
  if(birth.hs===2) return {tag:'时辰据传世记载'+_z+'（命理界流通之说，非档案明载）', name:_z, hs:2};
  return {tag:'时辰据记载'+_z, name:_z, hs:0};
}
/* 名人出生地归位：库载出生地者按三级地名回填出生地组并开真太阳时，按该地经度回折；
   无库载出生地者关掉太阳时校正，古人记时用地方时，史载时辰本身即当地时间，
   再按某一经度折一次反而是错盘。两种情形都显式设口径：不设则沿用上一次检索或本地存留的
   出生地，古代人物会按别人的经度折算，出的盘无从说明其来历。
   库载只到省者市一级无从落位，改把手动经度框填上该省代表经度：经度在框里看得见，
   配 celebPlaceNote 那句省域精度的说明，读盘者知其所据，不属暗兜底。 */
function applyCelebPlace(birth){
  const p=birth&&birth.bp;
  const su=document.getElementById('bSun');
  const bl=document.getElementById('bLng');
  if(!p||!p[0]){
    if(su) su.value='off';
    if(bl) bl.value='';
    return;
  }
  if(window.__baziPlaceTrio) window.__baziPlaceTrio.set(p[0], p[1], p[2]);
  if(bl) bl.value='';
  if(!p[1]&&!isMunicipal(p[0])){
    const pc=provCenter(p[0]);
    if(bl&&pc&&pc.lng!=null) bl.value=String(pc.lng);
  }
  if(su) su.value='true';
}
/* 历史出生年份口径提示：出生年份早于 1949 时显一条，说明当时中国尚未普及标准时、
   钟面时间多为当地地方时，按史载时辰录入宜取不校正。与名人库对古人时辰"即当地时间、
   再折一次反倒是错盘"的口径一致。纯提示：不改任何缺省，不拦出盘。
   年份取自当前输入方式：公历模式读日期串首段（含公元前负年），农历模式读农历年。 */
function eraTimeNote(){
  const box=document.getElementById('eraNote');
  if(!box) return;
  const mode=(document.getElementById('bMode')||{}).value||'';
  let y=null;
  if(mode==='date'){
    const m=/^\s*(-?\d{1,6})/.exec(((document.getElementById('bDate')||{}).value||''));
    if(m) y=parseInt(m[1],10);
  } else if(mode==='lunar'){
    const v=parseInt(((document.getElementById('bLunarY')||{}).value||''),10);
    if(isFinite(v)) y=v;
  }
  box.hidden=!(y!=null && isFinite(y) && y<1949);
}
/* 检索未得出完备生辰时的收尾：清空结果区与排盘状态。
   本分支的提示直写 formErr 的 textContent 而不走 showFormErr，
   后者带清空本命状态的终止语义，会把刚写上的提示一并抹掉；
   故此处只清 #out 与 _celebHit，不动提示框本身。 */
function clearCelebResult(){
  const _o=document.getElementById('out'); if(_o) _o.innerHTML='';
  window._celebHit=null;
  try{ window.BZ=null; }catch(e){}
}
/* 记下"检索过但无完整生辰"的姓名：名人模式下排盘据此给出如实提示，
   否则用户明明检索过却被告知"请先检索"，既无解释也不知该怎么办。 */
function markCelebBlocked(nm){ window._celebBlocked=nm||null; }
/* 清空八个柱位下拉：下拉为纯选项列表，置空值后无选中项，
   此时点排盘会被 paipanPillar 的"请完整填写四柱干支"拦下，不会带着上一位的干支出盘。
   残留柱位是本页最隐蔽的错源：它长得像已填好的输入，用户无从知道那是别人的八字。 */
function clearPillarInputs(){
  ['pyG','pyZ','pmG','pmZ','pdG','pdZ','ptG','ptZ'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.value='';
  });
  try{ if(typeof pillarChosenDate!=='undefined') pillarChosenDate=null; }catch(e){}
}
/* 名人检索：输出名人生辰与四柱供确认，检索与排盘两段分离 */
function lookupCeleb(){
  clearFormErr();
  const _sug=document.getElementById('celebSug');
  if(_sug) _sug.classList.remove('on');
  const inp=document.getElementById('bName');
  const nm=(inp&&inp.value||'').trim();
  if(!nm){ showFormErr('请输入名人姓名，可从联想列表选择'); return; }
  /* 首次检索需先装载名单库（八兆），点击到出结果之间会有可见间隔；
     不即时反馈会被当成点击没生效而连点，故先报一句正在检索。 */
  const _fe0=document.getElementById('formErr');
  if(_fe0){ _fe0.textContent='正在检索，请稍候…'; _fe0.hidden=false; }
  ensureCelebLibs(()=>{
    const hit=celebLookup(nm);
    const birth=window.BAZI_CELEBS_DB&&window.BAZI_CELEBS_DB[nm];
    const _fe=document.getElementById('formErr');
    if(birth&&birth.y){
      const _pad=n=>String(n).padStart(2,'0');
      /* 乙层：仅生年可考，月日时无考者给出年柱与生卒区间，不可排盘（四柱须年月日时俱全） */
      if(birth.yo){
        /* 清空结果区与本命状态：检索不出完备生辰时留在画面上的会是上一位人物的盘，
           用户无从分辨这张盘属于谁，故此处显式抹除，与 showFormErr 同一收尾口径。
           八个柱位一并清空：残留柱位会在用户切到四柱模式点排盘时被当成这位名人的八字排出。 */
        clearCelebResult();
        clearPillarInputs();
        markCelebBlocked(nm);
        let _yg='';
        try{ _yg=liunianGZ(birth.y)||''; }catch(e){ _yg=''; }
        window._celebHit=null;
        _fe.textContent='已检索到名人：'+nm+'（'+(birth.dyn||'朝代未载')+(birth.role?('，'+birth.role):'')+'）'
          +'，史载生年 '+birth.y+' 年'+(birth.dy?('，卒年 '+birth.dy+' 年'):'')+(_yg?('，年柱 '+_yg):'')
          +'。生辰月日时无考，四柱不全，无法排盘；'+CELEB_NO_BIRTH_TAIL;
        _fe.hidden=false;
        return;
      }
      const _dstr=birth.y+'-'+_pad(birth.m)+'-'+_pad(birth.d);
      const _hasH=birth.h!=null;
      const _tstr=_hasH?(_pad(birth.h)+':'+_pad(birth.mi||0)):'12:00';
      const _hs=celebHourSrc(birth);
      window._celebHit={name:nm, birth};
      markCelebBlocked(null);
      /* 出生地归位：库载出生地者按三级地名填入出生地组并开真太阳时；
         无记载者显式关掉校正，按史载地方时排盘 */
      const _place=celebPlaceText(birth);
      applyCelebPlace(birth);
      /* 四柱须按与排盘同一口径取：库载出生地者先折真太阳时再起柱，
         否则检索报出的时柱与排盘所出之时柱会差一位，同一次检索自相矛盾 */
      let lunarTxt='', gz='';
      try{
        const _lng=_place?celebLng(birth):null;
        const _hh=_hasH?birth.h:12, _mm=_hasH?(birth.mi||0):0;
        const _s=(_lng!=null&&typeof trueSolarTime==='function')?trueSolarTime(birth.y,birth.m,birth.d,_hh,_mm,_lng,'true'):null;
        const _sy=_s?_s.y:birth.y, _sm=_s?_s.m:birth.m, _sd=_s?_s.d:birth.d, _sh=_s?_s.h:_hh, _smi=_s?_s.mi:_mm;
        const _lu=Solar.fromYmdHms(_sy,_sm,_sd,_sh,_smi,0).getLunar();
        lunarTxt='，农历'+_lu.getMonthInChinese()+'月'+_lu.getDayInChinese();
        const _c=_lu.getEightChar();
        gz=_c.getYear()+' '+_c.getMonth()+' '+_c.getDay()+' '+_c.getTime();
      }catch(e){}
      _fe.textContent='已检索到名人：'+nm+'（'+(birth.dyn||'朝代未载')+(birth.role?('，'+birth.role):'')+'），生于公历 '+_dstr+lunarTxt+'，'+_hs.tag+(_hasH?('（'+_tstr+'）'):'')+'，四柱 '+gz+'。'+celebPlaceNote(birth)+'核对无误后点“排盘”出盘。';
      /* 显示提示框：摘下 hidden 即显示，显隐一律走属性，不经样式直写 */
      _fe.hidden=false;
      return;
    }
    if(hit){
      /* 未得完备生辰者一律不代为切模式：切到四柱模式后八个柱位仍留着上一次的残留干支，
         用户照着提示点排盘，排出的是别人的八字却冠以这位名人的姓名，属最严重的误导。
         此处只清空结果区与残留柱位，模式不动，由用户自己决定走公历还是四柱。
         检索跨度照旧按朝代预置（切模式后仍在），但不谎称已为其排盘。 */
      clearCelebResult();
      clearPillarInputs();
      markCelebBlocked(nm);
      const span=celebSpanOf(hit.dyn);
      /* 有跨度才写到检索跨度上：写着"已按某朝预置"却没真改是最坏的提示，
         用户信了这句话去查，查到的年份仍是上一次残留的区间。无跨度即如实不说。 */
      let _spanTxt='';
      if(span){ const ps=document.getElementById('pSpan'); if(ps){ ps.value=span; applyPillarSpan(); _spanTxt='已按'+(hit.dyn||'该朝')+'预置四柱检索跨度，'; } }
      savePillarSel();
      _fe.textContent='已检索到名人：'+hit.name+'（'+(hit.dyn||'朝代未载')+(hit.role?('，'+hit.role):'')+'）。'+celebNoBirthWord(hit.dyn)+_spanTxt+'若你掌握其出生信息，可自行排盘输出。';
      _fe.hidden=false;
      return;
    }
    const sug=celebSuggest(nm.slice(0,2));
    clearCelebResult();
    showFormErr('名单未载“'+nm+'”'+(sug.length?('。相近人物：'+sug.slice(0,5).map(p=>p.name+'（'+p.dyn+'）').join('、')):'，请核对姓名或改用公历、四柱输入'));
  });
}
/* 名人模式排盘：只消费检索结果；无检索结果或姓名与检索时不一致，须先检索 */
function paipanCeleb(){
  clearFormErr();
  const inp=document.getElementById('bName');
  const nm=(inp&&inp.value||'').trim();
  const pending=window._celebHit;
  if(!pending || pending.name!==nm){
    /* 检索过但无完整生辰者单独措辞：沿用"请先检索"是假话，用户明明刚检索过 */
    if(window._celebBlocked===nm){ clearPillarInputs(); showFormErr('“'+nm+'”无完整生辰可排；'+CELEB_NO_BIRTH_TAIL); return; }
    showFormErr('请先点“检索”确认名人生辰，再点“排盘”出盘。'); return;
  }
  const birth=pending.birth;
  /* 检索未得出完备生辰（无记录或仅生年可考）时不得出盘：
     此处若放行，排出来的会是表单里残留的日期或别人的柱位，却冠以这位名人的姓名。
     名人模式下的排盘只消费检索证实的生辰，其余一律拦断在此并清空残留。 */
  if(!birth || !birth.y || birth.yo){ clearCelebResult(); clearPillarInputs(); showFormErr('“'+nm+'”无完整生辰可排；'+CELEB_NO_BIRTH_TAIL); return; }
  /* 生辰确载：切公历模式填日期直接排盘；时辰库载者按史载填入，未载按午时正计 */
  const _pad=n=>String(n).padStart(2,'0');
  const _dstr=birth.y+'-'+_pad(birth.m)+'-'+_pad(birth.d);
  const _hasH=birth.h!=null;
  const _tstr=_hasH?(_pad(birth.h)+':'+_pad(birth.mi||0)):'12:00';
  const _hs=celebHourSrc(birth);
  const bm=document.getElementById('bMode');
  bm.value='date'; toggleBaziMode();
  /* 出生地在切模式后再归位一次：模式切换会走本地保存的表单还原，先切后填方不被还原值盖掉 */
  applyCelebPlace(birth);
  const bd=document.getElementById('bDate'), bt=document.getElementById('bTime');
  bd.value=_dstr; bt.value=_tstr;
  bd.dispatchEvent(new Event('change',{bubbles:true}));
  savePillarSel();
  let lunarTxt='';
  try{ const _lu=Solar.fromYmdHms(birth.y,birth.m,birth.d,_hasH?birth.h:12,_hasH?(birth.mi||0):0,0).getLunar(); lunarTxt='，农历'+_lu.getMonthInChinese()+'月'+_lu.getDayInChinese(); }catch(e){}
  let ok=false;
  try{ go(); ok=!!(window.BZ&&window.BZ.gans&&window.BZ.gans.length===4); }catch(e){ ok=false; }
  /* 提示直接写提示框元素，不走 showFormErr：该函数带清空结果区与置空本命状态的终止语义，会抹掉刚排出的盘 */
  const _fe=document.getElementById('formErr');
  _fe.textContent = ok
    ? ('已按检索结果排盘：'+nm+'（'+(birth.dyn||'朝代未载')+'），生于公历 '+_dstr+lunarTxt+'，'+_hs.tag+(_hasH?('（'+_tstr+'）'):('，如掌握史载时辰可调整出生时间后重排'))+'。'+celebPlaceNote(birth))
    : ('已检索到 '+nm+'（生于公历 '+_dstr+'），但自动排盘未完成；请在公历模式手动填入该日期后点排盘。');
  /* 显示提示框：摘下 hidden 即显示，显隐一律走属性，不经样式直写 */
  _fe.hidden=false;
}
/* ============ 时辰未定：十二时辰候选盘 ============
 * 年月日与性别可考而时辰无考时，按当日十二时辰各排一盘，列成对照表供点选：
 * 每行给该时辰的完整四柱与命理要点（旺衰档、格局、时干十神），
 * 点选任意一行即以该候选走日期模式同一条装配链渲染完整盘，并在盘首标注候选来历。
 * 子时按当日 00:00 取（早子时）；出生在 23 时之后者日柱或归次日，表内另有说明。
 * 一期只列事实，不按已知事实自动反推打分。 */
const HOURS12=[
  {z:'子',h:0},{z:'丑',h:2},{z:'寅',h:4},{z:'卯',h:6},{z:'辰',h:8},{z:'巳',h:10},
  {z:'午',h:12},{z:'未',h:14},{z:'申',h:16},{z:'酉',h:18},{z:'戌',h:20},{z:'亥',h:22}
];
let _hourlessPick=null;   /* 已点选的候选时辰支，未选为 null */
let _hourlessCache=null;  /* { sig, rows }：同一输入签名下十二盘只装配一次，点选换盘不再重算 */
/* 候选行所需事实：装配走 buildBaziState（与日期、四柱两模式同源），
   旺衰与格局走 getAnalysis（与页内解读同源），时干十神取该候选自己的盘。 */
function hourlessRow(opt, hour){
  const pad=n=>String(n).padStart(2,'0');
  const built=buildBaziState(Object.assign({}, opt, { time: pad(hour)+':00' }));
  const An=getAnalysis(built.BZ);
  const c=built.cols[3];
  return { built, An, c };
}
/* 点选候选：候选不在输入签名内，显式失效去重守卫，令本次点选必重排 */
function pickHourless(z){
  _hourlessPick=z;
  lastPaipanSig='';
  try{ paipan(); }catch(e){}
}
function paipanHourless(){
  clearFormErr();
  const dv=document.getElementById('bDate').value;
  if(!dv){ showFormErr('请选择出生日期'); return; }
  const sex=parseInt(document.getElementById('bSex').value);
  const ziMode=document.getElementById('bZi').value;
  const sunMode=(document.getElementById('bSun')||{}).value||'off';
  const dstMode=(document.getElementById('bDst')||{}).value||'auto';
  const yearAxis=(document.getElementById('bYearAxis')||{}).value||'lichun';
  kongAxis=document.getElementById('bKong').value; /* 空亡基准轴：写回全局，供渲染期 kongOf 使用 */
  qiYunSect=(document.getElementById('bQiYun')||{}).value==='2'?2:1;
  changShengSect=(document.getElementById('bCsSect')||{}).value==='2'?2:1;
  /* 经度三源与日期模式同口径：手动经度、区县经度、出生地组联动写入的 CITY_LNG。
     三源皆空即出生地未知，此时不得回退任一城市经度顶上。 */
  const manualLng=document.getElementById('bLng').value;
  const distName=document.getElementById('bDist').value;
  let lng;
  if(manualLng!=='') lng=parseFloat(manualLng);
  else if(distName!==''){ lng=findLng(document.getElementById('bProv').value, document.getElementById('bCity').value, distName); }
  else lng=CITY_LNG;
  if(lng==null||isNaN(lng)){
    if(sunMode!=='off'){ showFormErr(SUN_NO_PLACE_MSG); return; }
    lng=null;
  }
  const _pto=(typeof placeTimeOpts==='function')?placeTimeOpts():{overseas:false, baseLng:120, localDst:false};
  const opt={ date:dv, sex, ziMode, sunMode, dst:_pto.overseas?'off':dstMode, yearAxis, lng, kongAxis, baseLng:_pto.baseLng, localDst:_pto.localDst };
  const sig=paipanSig();
  if(!(_hourlessCache&&_hourlessCache.sig===sig)){
    try{
      _hourlessCache={ sig, rows: HOURS12.map(c=>hourlessRow(opt, c.h)) };
    }catch(e){ _hourlessCache=null; showFormErr((e&&e.message)||String(e)); return; }
    _hourlessPick=null; /* 输入一变，旧点选随旧候选表作废 */
  }
  const rows=_hourlessCache.rows;
  const pad=n=>String(n).padStart(2,'0');
  let h='<div class="hourless-box"><div class="confirm-h">时辰未定：十二时辰候选盘</div>';
  h+='<div class="sub-note">出生日期 '+esc(dv)+'，性别 '+(sex?'男':'女')+'。下表按当日十二时辰各排一盘，点选任意一行即以该时辰渲染完整命盘；子时按当日 00:00 取（早子时），出生在 23 时之后者日柱或归次日，可回公历模式另行核对。</div>';
  h+='<table class="confirm-tb hourless-tb"><thead><tr><th>时辰</th><th>四柱</th><th>旺衰</th><th>格局</th><th>时干十神</th><th></th></tr></thead><tbody>';
  HOURS12.forEach((c,i)=>{
    const r=rows[i];
    h+='<tr'+(c.z===_hourlessPick?' class="cur"':'')+' onclick="pickHourless(\''+c.z+'\')">'
      +'<td class="hl-hour"><b>'+c.z+'时</b></td>'
      +'<td>'+gzColorSpan(r.built.cols.map(x=>x.gz).join(' '))+'</td>'
      +'<td>'+esc(r.An.strength||'无')+'</td>'
      +'<td>'+esc(r.An.geName||'无')+'</td>'
      +'<td>'+esc(r.c.ssg||'无')+'</td>'
      +'<td><button type="button" class="btn">排盘</button></td></tr>';
  });
  h+='</tbody></table>';
  h+='<div class="sub-note">以已知事实反推：先取确知的事实缩小范围，如时干十神所主之事、旺衰档与格局，与上表相符者再点选排盘核对。本表只列事实，不作自动打分。</div>';
  h+='</div>';
  let picked=-1;
  if(_hourlessPick!=null) picked=HOURS12.findIndex(c=>c.z===_hourlessPick);
  if(picked>=0){
    const built=rows[picked].built;
    BZ=built.BZ; CTX=built.CTX;
    yearGZcur=built.yearGZ; /* date 模式为数组 ['庚','午']，供 kongOf 取年柱旬空 */
    /* 挂农历对象（表法定配偶方位用）：校正跨日后 lunar 会指向次日，表法须按出生当天农历查 */
    { const _ls=built.lunar.getSolar(), _rs=built.stdDate||built.rawSolar;
      BZ.lunar=(_ls.getYear()===_rs.y&&_ls.getMonth()===_rs.m&&_ls.getDay()===_rs.d)?built.lunar:built.lunar.next(-1); }
    const rs=built.rawSolar;
    const R={ mode:'hourless', y:rs.y, m:rs.m, d:rs.d, h:rs.h, mi:rs.mi, lng, sunMode,
      raw:built.rawSolar, std:built.stdDate, tsInfo:built.tsInfo, ziNote:built.ziNote,
      dstNote:built.dstNote, axisNote:built.axisNote, lunar:built.lunar,
      pj:built.lunar.getPrevJieQi(), nj:built.lunar.getNextJieQi(),
      sex, dayGan:built.BZ.dayGan, cols:built.cols, ec:built.ec,
      dualA2:null, dualBZ2:null, dualBuilt2:null };
    h+='<div class="confirm-banner hourless-banner">候选盘（时辰未定）：'+_hourlessPick+'时<span>以该时辰 '+pad(HOURS12[picked].h)+':00 排出，非出生时辰之确认</span></div>';
    h+=renderBaziPage(R, BZ);
  }
  document.getElementById('out').innerHTML=h;
  if(picked>=0){ renderDyn(BZ); drawYunChart(BZ); }
  const foot=document.createElement('div');
  foot.className='notice notice-bottom';
  foot.innerHTML='以上为依格局、五行、十神、神煞及大运流年流月流日的常规推演，各派结论可能不同，仅供文化研究与参考；健康与人生重大决定请务必咨询专业人士，切勿迷信。';
  document.getElementById('out').appendChild(foot);
  if(picked>=0 && !baziInitDone) restoreYunSel(); /* 首次渲染：恢复已保存的岁运选择，在 renderDyn 默认选择之后覆盖 */
  applyModState(); /* 刷新重排后读回三大模块折叠状态，避免展开被复位 */
  if(picked>=0 && typeof tableizeCore==='function' && !document.getElementById('proto')){ try{ tableizeCore(BZ); }catch(e){} }
  if(typeof setupMingJuCol==='function'){
    try{
      if(document.fonts && document.fonts.ready){
        document.fonts.ready.then(function(){ try{ setupMingJuCol(); }catch(e){} }).catch(function(){ try{ setupMingJuCol(); }catch(e){} });
      } else { setupMingJuCol(); }
    }catch(e){ try{ setupMingJuCol(); }catch(e2){} }
  }
  if(typeof setupMingJuCol==='function' && !window._setupMingJuColBound){
    window._setupMingJuColBound = true;
    let _rT;
    window.addEventListener('resize', ()=>{ clearTimeout(_rT); _rT = setTimeout(setupMingJuCol, 150); });
  }
}
function buildLinkParams(){
  const BZ=window.BZ;
  if(!BZ||!BZ.gans) return '';
  let A=null; try{ A=(typeof getAnalysis==='function')?getAnalysis(BZ):null; }catch(e){}
  const xi=(A&&A.synthesis&&A.synthesis.xiWxEff&&A.synthesis.xiWxEff.length)?A.synthesis.xiWxEff:(A&&A.fu&&A.fu.xiWx&&A.fu.xiWx.length?A.fu.xiWx:[]);
  const ji=(A&&A.synthesis&&A.synthesis.jiWxEff&&A.synthesis.jiWxEff.length)?A.synthesis.jiWxEff:(A&&A.fu&&A.fu.ji&&A.fu.ji.length?A.fu.ji:[]);
  const p=new URLSearchParams();
  p.set('fromBazi','1');
  p.set('dayGan', BZ.dayGan||'');
  p.set('yearGZ', (BZ.gans&&BZ.zhis)?(BZ.gans[0]+BZ.zhis[0]):'');
  p.set('sex', (BZ.sex===1||BZ.sex==='男')?'男':'女');
  if(xi.length) p.set('xi', xi.join(','));
  if(ji.length) p.set('ji', ji.join(','));
  /* 联动参数须是当前这张盘自己的输入项，不能沿用表单残留值。
     四柱模式下日期、时间两框隐藏却保留着上一次公历模式的值，照发会让联动页按别人的生辰重排，
     两页结论对不上而用户无从察觉；故非公历、农历模式一律不向下游发日期与时间。 */
  ['bProv','bCity','bDist','bLng'].forEach(id=>{
    const el=document.getElementById(id); if(el) p.set(id, el.value||'');
  });
  const _datable=(document.getElementById('bMode').value==='date'||document.getElementById('bMode').value==='lunar');
  if(_datable) ['bDate','bTime'].forEach(id=>{
    const el=document.getElementById(id); if(el) p.set(id, el.value||'');
  });
  /* 联动页仍读布尔 bTrue，此处由太阳时口径派生（off 之外均为启用），并同发 bSun 供后续升级 */
  const bs=document.getElementById('bSun');
  if(bs){ const _sm=bs.value||'true'; p.set('bSun', _sm); p.set('bTrue', _sm==='off'?'0':'1'); }
  return p;
}
function openLink(page){
  const BZ=window.BZ;
  if(!BZ||!BZ.gans){ showFormErr('请先完成排盘，再进行关联分析'); return; }
  const p=buildLinkParams();
  window.location.href=page+'?'+p.toString();
}
function renderLinkCards(){
  const el=document.getElementById('linkList'); if(!el) return;
  el.innerHTML=LINK_TOOLS.map(t=>`<a class="link-item" onclick="return openLink('${t.id}.html')" href="javascript:" title="${t.desc}">
    <span class="li-ico">${t.ico}</span>
    <span class="li-name">${t.name}</span>
    <span class="li-desc">${t.desc}</span>
    <span class="li-tag">${t.tag}</span>
  </a>`).join('');
}
function go(){
  let err=null;
  try{ paipan(); }catch(e){ err=(e&&e.message)?e.message:String(e); }
  const BZ=window.BZ;
  /* 核心解读四模块就地表格化。 */
  tableizeCore(BZ, err);
}
/* ---- 人生议题应期（四卡共用）----
 * 议题卡其余各表讲命局里"有没有、长什么样"，本表答"什么时候应"。
 * 数据与岁运引动表、流年事件表同源同口径：结论表对每步大运、流年、流月给九域事件与吉凶档，
 * 此处只按议题对应的域过滤聚合，不另设判法，
 * 免两处口径分叉。大运行只列该议题确有引动的十年，按行运先后排；近年应期给未来三年内
 * 确有引动的流年，历史盘（出生距今超过一百二十年）无"近年"可谈，不给流年行；
 * 近三个月应期以当下节气月顺推两月，逐月按同一口径标引，历史盘同不出此行。 */
function yingQiBlock(topic, BZ, A){
  try{
    /* 议题对应的事件域，域名为域表原名；一卡对应数域时句首冠域名，以别婚姻与感情、事业与财运 */
    const KEYS = topic==='感情' ? ['婚姻','感情'] : (topic==='事业' ? ['事业','财运'] : [topic]);
    const tagged = KEYS.length>1;
    const evOf = s => (s.events||[]).filter(e=>KEYS.indexOf(e.d)>=0);
    const evKey = e => e.d+'|'+e.text;
    const hasTrig = s => s && evOf(s).length>0;
    if(typeof baziDaYunSteps!=='function' || typeof baziYunDong!=='function' || typeof evalGZ!=='function' || typeof yunStructural!=='function') return '';
    const yd=baziYunDong(BZ, A||getAnalysis(BZ), baziDaYunSteps(BZ));
    if(!yd || !yd.steps || !yd.steps.length) return '';
    /* 每步取两条，带宫位、关系、神煞等实引之证者先出，其余按优先级；实引之证的判据与分项解读同取 yunStructural */
    const pickEv = s => evOf(s).slice().sort((a,b)=>(yunStructural(b)?0:1)-(yunStructural(a)?0:1) || a.pri-b.pri).slice(0,2);
    const txt = es => es.map(e=>(tagged?e.d+'：':'')+e.text).join('；').replace(/[。；]+$/,'');
    const pick = s => txt(pickEv(s));
    const rows=yd.steps.filter(s=>!s.empty && hasTrig(s)).map(s=>{
      const y2=(s.year&&BZ.birthYear>0)?(s.age+' 岁[[BR]]'+s.year+'–'+(s.year+9)+' 年'):(s.age!=null?(s.age+' 岁'):'');
      return [s.gz, y2, s.rating||'', pick(s)];
    });
    let near='', nearM='';
    const _lineCell=es=>es.map(e=>(tagged?e.d+'：':'')+e.text+'。').join('');
    const cy=baziNowDate().getFullYear();
    if(BZ.birthYear>0 && (cy-BZ.birthYear+1)<=120){
      const hits=[], yTxt=new Map();
      const _ci=(typeof currentDyIndex==='function')?currentDyIndex(BZ):null;
      const _base=(_ci!=null&&BZ.dys&&BZ.dys[_ci])?BZ.dys[_ci].getGanZhi():null;
      /* 当月所行大运的引动句：月级断语若与所行大运原句全同，属复述十年主题，不再于月行重出 */
      const _curDyStep=yd.steps.filter(s=>!s.empty&&s.year&&s.year<=cy&&s.year+9>=cy)[0];
      const _dSet=_curDyStep?new Set(pickEv(_curDyStep).map(evKey)):null;
      for(let i=0;i<4;i++){
        const y=cy+i;
        try{
          const gz=liunianGZ(y);
          const ev=evalGZ(BZ, A, {gz, gan:gz[0], zhi:gz[1], age:y-BZ.birthYear+1, year:y, kind:'流年'}, _base||null);
          if(hasTrig(ev)){ const es=pickEv(ev).filter(e=>!(_dSet&&_dSet.has(evKey(e)))); if(es.length){ hits.push([y+' 年', gz, _lineCell(es)]); yTxt.set(y, new Set(es.map(evKey))); } }
        }catch(e){}
      }
      near = hits.length ? sec('近年应期', hits, [{t:'年份',noperiod:true},{t:'干支',noperiod:true},'应期'], 0, 'stab-yq') : note('近年无'+(topic==='感情'?'婚恋':topic)+'方面的显著引动。');
      /* 近三个月应期：当下节气月与随后两月（月柱在六十甲子中连排，顺推一位、两位即得），
         逐月按流年同一口径 evalGZ 标引、按本卡 KEY 过滤，不另立判法；月柱起于立春，
         子丑两月仍属上一干支年，故按寅首月序推各月所属流年与虚岁；月级引动逐句与
         所含流年之近年行、所行大运之引动行比对，同文之句不重述，免同一引动于两行并出 */
      try{
        const tn=baziNowDate(), Y=tn.getFullYear();
        const ec=Solar.fromYmd(Y, tn.getMonth()+1, tn.getDate()).getLunar().getEightChar();
        const ygz=ec.getYear(), mgz=ec.getMonth();
        if(ygz && mgz){
          const yStart=(liunianGZ(Y)===ygz)?Y:Y-1;
          const p0=(ZHI_ORDER.indexOf(mgz[1])-2+12)%12, k0=gzIndexOf(mgz);
          const hitsM=[];
          for(let j=0;j<3;j++){
            try{
              const gz=gzAtIndex(k0+j), yy=yStart+Math.floor((p0+j)/12);
              /* 流月只并当年流年干支算翻转，不寄大运 */
              const ev=evalGZ(BZ, A, {gz, gan:gz[0], zhi:gz[1], age:yy-BZ.birthYear+1, year:yy, kind:'流月'}, null, liunianGZ(yy));
              if(!hasTrig(ev)) continue;
              const ySet=yTxt.get(yy);
              const es=pickEv(ev).filter(e=>!(ySet&&ySet.has(evKey(e)))&&!(_dSet&&_dSet.has(evKey(e))));
              if(es.length) hitsM.push([gz[1]+'月', gz, _lineCell(es)]);
            }catch(e){}
          }
          nearM = hitsM.length ? sec('近三个月应期', hitsM, [{t:'月份',noperiod:true},{t:'干支',noperiod:true},'应期'], 0, 'stab-yq') : note('近三个月无'+(topic==='感情'?'婚恋':topic)+'方面的显著引动。');
        }
      }catch(e){}
    }
    /* 行运与吉凶两列是标签与档位、非完整句，过 noperiod 免加句号；引动列为论述句照常加句号 */
    let h= rows.length ? sec('应期', rows, ['大运',{t:'行运',noperiod:true},{t:'吉凶',noperiod:true},(topic==='感情'?'婚恋':topic)+'引动'], 0)
      : '<div class="sub-h">应期</div>'+note((topic==='感情'?'婚恋':topic)+'在大运层面无明显引动，以原局之气平稳推之。');
    h+=near;
    h+=nearM;
    return h;
  }catch(e){ return ''; }
}
/* 四卡与议题标引前缀的对应：婚姻感情卡取婚姻与感情两类标引，其余各取一prefix */
const YQ_TOPIC={'事业财运':'事业','婚姻感情':'感情','性格健康':'健康','家庭子女':'家庭'};
/* 就地表格化：把核心解读里 事业财运、婚姻感情、性格健康、家庭子女 四个 life-card 的源文
 * 替换为表格化板块（人生议题），其余 life-card 不动；BZ 来自 paipan() 的 window.BZ */
function tableizeCore(BZ, err){
  if(!BZ) return;
  const A=(typeof getAnalysis==='function')?getAnalysis(BZ):null;
  const eS=(typeof wxElementScore==='function')?wxElementScore(BZ):null;
  const isMale=(BZ.sex===1||BZ.sex==='男');
  const MODS=[['事业财运',renderCareer7,'yiti-career'],['婚姻感情',renderMarry7,'yiti-marry'],['性格健康',renderHealth7,'yiti-health'],['家庭子女',renderFamily7,'yiti-family']];
  // 先收集四模块 life-card：一个都找不到说明当前已是表格化状态（paipan 性能守卫拦截、DOM 未重建），
  // 直接返回并保留现有"人生议题"板块，严禁"先删后找"，守卫拦截场景会凭空删掉整个板块
  const cards=document.querySelectorAll('#zr-core .life-card');
  const hits=[];
  cards.forEach(card=>{
    const h5=card.querySelector('h5'); if(!h5) return;
    const mod=MODS.find(m=>m[0]===h5.textContent.trim()); if(!mod) return;
    const p=card.querySelector('p');
    const cardTxt=p?p.textContent:'';
    if(!cardTxt) return;
    hits.push({card, mod, name:mod[0], cardTxt});
  });
  if(!hits.length) return; /* 已是表格化状态，保持现状 */
  // 有源文 card → 重排后重建：先移除旧的"人生议题"板块（防重复），再逐卡表格化
  const oldYiti=document.getElementById('mod-yiti'); if(oldYiti) oldYiti.parentNode.removeChild(oldYiti);
  const yitiSecs=[];
  hits.forEach(({card,mod,name,cardTxt})=>{
    let html='';
    try{ html=mod[1](cardTxt, BZ, A, eS, isMale); }
    catch(e2){ console.error('[人生议题]', e2); html='<div class="subnote">本模块暂不可用。</div>'; }
    /* 应期：四卡统一收尾，按卡名取议题标引（数据与岁运引动同源，见 yingQiBlock 头注） */
    const tp=YQ_TOPIC[name];
    if(tp){ try{ html+=yingQiBlock(tp, BZ, A); }catch(e2){} }
    // 内部折叠块与其他 zr-mod（干支关系、量化四柱等）同机制：默认闭合，带 id 供折叠状态持久化
    yitiSecs.push('<details class="zr-mod zr-quant" id="'+mod[2]+'"><summary>'+escT(name)+'</summary><div class="zr-mod-b">'+html+'</div></details>');
    if(card.parentNode) card.parentNode.removeChild(card);
  });
  // 四模块独立成"人生议题"折叠板块（与基础信息、本命分析、易理象数、运势分析同机制：初始折叠、状态可保存），插到运势分析前
  const out=document.getElementById('out');
  const sec=document.createElement('section');
  sec.className='mod collapsed'; /* 与 mod-life/mod-yun 一致：默认折叠 */
  sec.id='mod-yiti';
  sec.innerHTML='<div class="mod-head" onclick="toggleMod(\'mod-yiti\')"><span class="mod-caret">▾</span><span class="gua-ico">'+((window._guaIcons&&window._guaIcons.yiti)||'☴')+'</span><span class="mod-title">人生议题</span><span class="mod-sub">事业财运 婚姻感情 性格健康 家庭子女</span></div><div class="mod-body">'+yitiSecs.join('')+'</div>';
  const yun=document.getElementById('mod-yun');
  if(yun&&out) out.insertBefore(sec, yun);
  else if(out) out.appendChild(sec);
  // 板块已入 DOM → 应用保存的折叠状态（与三大板块同一机制；paipan 内提前调用的 applyModState 此时 mod-yiti 尚不存在）
  if(typeof applyModState==='function'){ try{ applyModState(); }catch(e){} }
  // 动态列宽：逐表按首列内容字数判定（短标签→收缩；长文如古籍断语→auto 折行），剩余宽度让给文字多的内容列
  layoutYitiTables(sec);
  // 列宽对齐（以命局断事、事业古籍、事业层级为基准校准同组列宽）；字体加载后或延迟确保宽度已布局
  try{
    if(typeof alignLblCols==='function'){
      const _run=()=>{ try{ alignLblCols(document); }catch(e){ const _t=setTimeout(()=>{ try{ alignLblCols(document); }catch(e2){} clearTimeout(_t); }, 80); } };
      if(document.fonts && document.fonts.ready){ document.fonts.ready.then(_run).catch(_run); } else { setTimeout(_run, 60); }
      _run();
    }
  }catch(e){}
}
/* 短标签列（首列）宽度、换行方案：按【本列最长词字数】决定。
 *   最长 ≤3 字（日主、祖辈宫、红艳煞…）：整列 nowrap 整词单行，列宽 auto（=最长词宽）→ 绝不单字孤行。
 *   最长 ≥4 字（宫位十神、官印相生、综合判定…）：整列在 2.6em（≈2 字宽，≤3 字上限）内折行 → 每行 2 字（2+2），无单字孤行。
 * 其余列（首列外）不动；末列长文本由 CSS 自适应、不锁宽。 */
function layoutYitiTables(root){
  if(!root) return;
  /* 仅移动端（≤760px）排除 stab-ssd（十神经典断语"组合"列）：该列在移动端由 CSS @media 规则控制 4 字折行；
     桌面端宽度充裕，stab-ssd 照常走 nowrap 整词单行 + 列宽按最长词自适应，禁止换行挤压。 */
  const isMob = window.innerWidth <= 760;
  root.querySelectorAll('#mod-yiti table.stab:not(.stab-a2)' + (isMob ? ':not(.stab-ssd)' : '')).forEach(t=>{
    const th=t.querySelector('tr');
    if(!th) return;
    /* 首列短标签：整词单行 nowrap，列宽由内容（最长词）自适应，绝对不折行、不出现单字孤行。
       2/3/4 字标签均整词一行；列宽按本表最长短标签词宽自然分配。 */
    Array.from(t.querySelectorAll('tr')).forEach(tr=>{
      const c=tr.cells&&tr.cells[0]; if(!c) return;
      c.style.setProperty('white-space','nowrap','important');
      c.style.removeProperty('width'); c.style.removeProperty('max-width'); c.style.removeProperty('min-width');
    });
  });
}
/* 列宽对齐（alignLblCols）：把同组表格的对应列设成同宽，保证视觉整齐。
 *   组2 ::stab-a2 第2列 → 古籍断语"出处"列，按内容量取整条单行宽，上限取可用宽一半
 *   组1 ::stab-a1 首列 → 以命局断事(stab-ds)"项目"列为基准，对齐 事业十神"十神"、身心基调"项目"首列（仅桌面）
 *   组3 ::stab-a3 第1、2列 → 以第一张(事业)"维度、层级"列为基准，对齐其他卡层级"维度、层级"列（仅桌面）
 * 响应式(≤760px)下组1、组3不写列宽，交还 CSS 自适应（清掉桌面端残留的 inline 宽度）。 */
function alignLblCols(root){
  root = root || document;
  const isResp = window.innerWidth <= 760;
  const clearCol = (t, idxs) => { t.querySelectorAll('tr').forEach(r=>{ idxs.forEach(i=>{ const c=r.cells&&r.cells[i]; if(c){ c.style.removeProperty('width'); c.style.removeProperty('min-width'); c.style.removeProperty('max-width'); } }); }); };
  const applyW = (c, colW) => { if(!c||!colW||colW<=0) return; c.style.setProperty('width', colW+'px','important'); c.style.setProperty('min-width', colW+'px','important'); c.style.setProperty('max-width', colW+'px','important'); };
  const firstCellW = t => { const h=t.querySelector('tr:first-child>th:first-child'); if(h&&h.offsetWidth>0) return h.offsetWidth; const tr=t.querySelector('tr'); if(tr&&tr.cells&&tr.cells[0]) return tr.cells[0].offsetWidth; return 0; };
  /* 量某表指定列"整条不折行"的自然渲染宽（含左右 padding/border 与 2px 余量）。
     探测 span 挂 body（挂表格内 absolute 会塌陷为 0 宽），字体逐属性复制（禁 font shorthand）。 */
  const measureCol = (t, idx) => {
    const ref = t.querySelector('tr > td:nth-child(' + (idx+1) + ')') || t.querySelector('tr > th:nth-child(' + (idx+1) + ')');
    if(!ref) return 0;
    const cs = window.getComputedStyle(ref);
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;left:-99999px;top:-99999px;white-space:nowrap;'
      + 'font-family:' + cs.fontFamily + ';'
      + 'font-size:' + cs.fontSize + ';'
      + 'font-weight:' + cs.fontWeight + ';'
      + 'letter-spacing:' + (cs.letterSpacing || 'normal') + ';';
    document.body.appendChild(probe);
    let textW = 1;
    t.querySelectorAll('tr').forEach(r=>{
      const c = r.cells && r.cells[idx]; if(!c) return;
      const s = (c.textContent || '').trim(); if(!s) return;
      probe.textContent = s;
      const w = probe.getBoundingClientRect().width;
      if(w > textW) textW = w;
    });
    document.body.removeChild(probe);
    const padSum = (parseFloat(cs.paddingLeft)||0) + (parseFloat(cs.paddingRight)||0)
                 + (parseFloat(cs.borderLeftWidth)||0) + (parseFloat(cs.borderRightWidth)||0);
    return Math.ceil(textW + padSum + 2);
  };
  // 响应式：先清掉桌面端写入的首列、次列内联宽度，交还 CSS 自适应（组1、组3 在响应式下不写宽）
  if(isResp) root.querySelectorAll('table.stab').forEach(t=>clearCol(t,[0,1]));
  // 组2：古籍断语出处列(第2列)。出处列按内容量取整条单行宽，上限取可用宽一半，
  //   使断语列在窄屏下保有主体宽度；断语列占余宽随文折行。各表独立量取。
  root.querySelectorAll('table.stab-a2').forEach(t=>{
    const host = (t.parentNode && t.parentNode.clientWidth > 0) ? t.parentNode : t;
    let avail = host.clientWidth || 0;
    // 模块默认折叠，表所在的 .mod-body 为 display:none 量不到宽；取最近的可见祖先（折叠态下即模块本身）宽度作容器宽
    for(let p = t.parentElement; p && !avail; p = p.parentElement) avail = p.clientWidth || 0;
    if(!avail) return;
    const w2 = measureCol(t, 1);
    if(w2 <= 0) return;
    const colW = Math.min(w2, Math.round(avail * 0.5));
    t.querySelectorAll('tr').forEach(r=>{ if(r.cells&&r.cells[1]) applyW(r.cells[1], colW); });
  });
  // 响应式下组1、组3 不写宽，交还 CSS 自适应
  if(isResp) return;
  // 组1：stab-ds 首列 → 全部 stab-a1 首列
  const ds = root.querySelector('table.stab-ds');
  if(ds){ const bw = firstCellW(ds); if(bw>0) root.querySelectorAll('table.stab-a1').forEach(t=>{ t.querySelectorAll('tr').forEach(r=>{ if(r.cells&&r.cells[0]) applyW(r.cells[0],bw); }); }); }
  // 组3：第一张 stab-a3 第1、2列 → 其余 stab-a3 第1、2列
  const a3 = root.querySelectorAll('table.stab-a3');
  if(a3.length){ const ref = a3[0]; clearCol(ref,[0,1]);
    const bw1=(()=>{const h=ref.querySelector('tr:first-child>th:nth-child(1)'); return (h&&h.offsetWidth>0)?h.offsetWidth:0;})();
    const bw2=(()=>{const h=ref.querySelector('tr:first-child>th:nth-child(2)'); return (h&&h.offsetWidth>0)?h.offsetWidth:0;})();
    if(bw1>0||bw2>0) a3.forEach(t=>{ if(t===ref) return; t.querySelectorAll('tr').forEach(r=>{
      if(r.cells&&r.cells[0]&&bw1>0) applyW(r.cells[0],bw1);
      if(r.cells&&r.cells[1]&&bw2>0) applyW(r.cells[1],bw2);
    }); }); }
}
/* 展开含 stab 表格的板块、折叠块后补跑对齐（折叠态 offsetWidth=0 测不到宽，展开后需重算）。 */
function _alignNowYiti(el){
  try{ if(typeof layoutYitiTables==='function') layoutYitiTables(el); }catch(e){}
  try{ if(typeof alignLblCols==='function') alignLblCols(el); }catch(e){}
}
function _scheduleYitiAlign(el){
  if(!el) return;
  if(typeof requestAnimationFrame!=='function'){ try{ setTimeout(()=>_alignNowYiti(el),60); }catch(e){} return; }
  requestAnimationFrame(()=>requestAnimationFrame(()=>{ try{ _alignNowYiti(el); }catch(e){} }));
}
/* 包裹原生 toggleMod：展开（去 collapsed）后补跑对齐；原始逻辑不变 */
(function(){
  if(typeof window.toggleMod==='function' && !window._toggleModWrapped){
    const _orig=window.toggleMod; window.toggleMod=function(id){ const r=_orig.apply(this,arguments); const el=document.getElementById(id); if(el && !el.classList.contains('collapsed')) _scheduleYitiAlign(el); return r; }; window._toggleModWrapped=true;
  }
})();
