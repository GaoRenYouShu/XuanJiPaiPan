/* ============================================================
   八字增强引擎 bazi-data.js
   依赖全局: Solar / Lunar (lunar-javascript)，app.js (GAN_WX/ZHI_WX/wxSpan)
   提供：
     - 行政区划经度库 PROV（省市区、县，本地内置，含东经）
     - 真太阳时校正 trueSolarTime()（本地天文算法，参考寿星天文历 EoT）
     - 早晚子时修正 + 五鼠遁 wuShuDun()
     - 十二长生(地势、自坐) getChangSheng()
     - 空亡 kongWang()
     - 四柱神煞引擎 pillarSha()（日干、年支、月支、日柱专属）
     - 五行统计与旺相休囚死 wangXiang()
     - 天干、地支 合化，生克 关系分析
     - 纳音 NAYIN_INFO（六十甲子逐条释义）
     - 详情词典 DICT（十神、神煞、纳音、长生、旺相、合化）
   ============================================================

   -------- 动态文案编码约定（本引擎尤须遵守）--------
   本文件大量动态拼接中文解读文案。全角括号只包裹确定不含全角括号的纯文本或标量；
   多值需分隔时改用间隔号或冒号，绝不写“开括号加拼接变量加闭括号”去包可能含括号的动态串。
   反例：把可能含括号的拼接串再包一层全角括号，拼成后即成括号套括号。
   静态检查按源码逐行扫描，扫不到运行时拼接产生的嵌套，故此处全靠书写时自查括号成对。
   ============================================================================ */

/* ===========================================================
   行政区划经度库（东经，度），本地内置，精确到区、县
   数据源自公开地理坐标，精确到 0.01°（对真太阳时误差 < 0.04 分，可忽略）
   真太阳时算法参考寿星天文历（sxwnl）：平太阳时 + 均时差 + 经度差
   经纬度表 PROV/PROV_COORD/PROV_CENTER 与 findLng/findLat/coordOf/provCenter
   由 assets/latlng.js 提供（全站唯一真源，需先于本文件加载）
   =========================================================== */

/* ---------- 起测时刻锚点：八字域读取名（真源 app.js 的 __xjAnchor / xjNowDate） ----------
 * 分享还原时锚点置为分享所记起测时刻，重排的流年、当前大运、流月流日
 * 与现年皆按该时刻取；日常排盘锚点为 null，取真实当下。 */
function baziNowDate(){ return xjNowDate(); }
function baziNowStr(){ return xjNowStr(); }

/* ---------- 五行生克 ---------- */
const WX_SHENG = {木:'火',火:'土',土:'金',金:'水',水:'木'}; // 我生
const WX_KE    = {木:'土',火:'金',土:'水',金:'木',水:'火'}; // 我克
/* 五行取本气阳干（全站单点真源）：把五行折成可入十二长生的阳干。
 * 用途：纳音自坐（纳音五行在本柱地支的十二长生，nayinZizuo）、事业议题喜用干回推（WX_TO_STEM[喜用五行]）等。
 * 阳干长生即该五行之气生处，如金（庚）长生在巳、死于子，故甲子纳音海中金在子为死。 */
const WX_TO_STEM = {木:'甲',火:'丙',土:'戊',金:'庚',水:'壬'};
/* ---------- 八字岁运事件判据矩阵 ----------
   域表定域序、上限、适用年龄档与依据；规则表每条带域、条件、得失、优先级、证据与出处。
   条件只认本步实引：运干与运支本气的十神、本步地支与原局各支的冲合刑害破暗合伏吟自刑、三合三会、
   天干合冲与天克地冲天合地合、本步所临神煞、空亡、墓库财库、岁运并临。原局之象只作门槛，不单独出句。
   年龄只有两档：未满十八岁为未成年档，满十八岁为成年档。
   出处：古籍篇名取站内神煞本义表与断语库已登记者，站内自定取法逐条写明本站取法。 */
const BAZI_AGE_ADULT = 18;
const BAZI_PAL = ['年','月','日','时'];
const BAZI_ZI_XING = ['辰','午','酉','亥'];
const BAZI_MU_KU = ['辰','戌','丑','未'];
let _baziCatGods = null;
/* 类名到具体十神：比劫、食伤、财星、官杀、印星五类，印枭为印星别名。 */
function baziCatGods(cat){
  if(!_baziCatGods){
    _baziCatGods = {};
    Object.keys(TEN_CLASS).forEach(g=>{ const c=TEN_CLASS[g]; (_baziCatGods[c]=_baziCatGods[c]||[]).push(g); });
  }
  return _baziCatGods[cat==='印枭'?'印星':cat]||[];
}
/* 证据：类目加所指，回指某柱、某十神、某关系、某神煞或某运 */
function baziEv(list){ return list.map(p=>({ k:p[0], v:p[1] })); }
function baziHit(text, gain, ev){ return { text:text, gain:gain, ev:baziEv(ev) }; }
function baziRule(id, d, pri, when, basis, src){ return { id:id, d:d, pri:pri, when:when, basis:basis, src:src }; }
/* 十神落位：得引句首为某十神，原局见此星者于首逗号处补一句原局落位 */
function baziWithPos(text, p){
  if(!p) return text;
  const i=text.indexOf('，');
  return i<0?(text+'，原局在'+p):(text.slice(0,i)+'，原局在'+p+text.slice(i));
}
/* 十神得引：本步干支见该十神，其五行属喜出得句、属忌出失句，无涉不出句 */
function baziGodHit(F, god, xiText, jiText){
  if(!F.has(god)) return null;
  const t = F.tagGod(god), p = F.pos(god);
  if(t==='喜') return baziHit(baziWithPos(xiText, p), '得', [['十神',god],['运',F.word+F.gz]]);
  if(t==='忌') return baziHit(baziWithPos(jiText, p), '失', [['十神',god],['运',F.word+F.gz]]);
  return null;
}
function baziGodRule(id, d, pri, god, xiText, jiText, basis, src, gate){
  return baziRule(id, d, pri, F=>(gate&&!gate(F))?null:baziGodHit(F, god, xiText, jiText), basis, src);
}
const baziMinorGate = F=>F.band==='minor';

const BAZI_DOMAINS = [
  { d:'学业', cap:3, bands:['minor','adult'], empty:'本步文昌学堂不临，印星、食伤、官星与财星比劫俱无引动',
    basis:'印星主文书学业，食伤主才艺表达，官星主名分考试，文昌学堂主文思；成年进修取印星临运与食伤官星同动',
    src:'《三命通会·论文昌》《渊海子平·论学堂》；成年考试、编制为本站取法' },
  { d:'事业', cap:4, bands:['adult'], empty:'本步月令无冲合，将星不临，官杀、印星、食伤、财星、比劫俱无引动',
    basis:'月令为提纲，官杀主名位压力，印星主靠山文书，财星主经营资源，食伤主才艺输出；官印相生主体制名分，财杀同临主专技服务与开业',
    src:'《子平真诠·论用神》《三命通会·论官杀》《渊海子平·论格局》；专技服务、咨询顾问、自主开业为本站取法' },
  { d:'财运', cap:3, bands:['adult'], empty:'本步财星、财库、比劫、劫煞与月柱财路俱无引动',
    basis:'财星主财禄经营，财库主蓄藏，比劫主分夺，月柱主收入结构',
    src:'《三命通会·论财》《子平真诠·论财》；比劫夺财兼财库空亡逢冲、高风险投机易破财为本站取法' },
  { d:'婚姻', cap:3, bands:['adult'], empty:'本步配偶星、夫妻宫与红鸾天喜孤辰寡宿俱无引动',
    basis:'男以财为妻、女以官杀为夫，日支为夫妻宫，红鸾天喜主婚喜，孤辰寡宿主孤寡；正星透者以正星为配偶星，正星不透以偏星为配偶星',
    src:'《三命通会·论妻妾》《渊海子平·论婚姻》《星平会海》；正星不透取偏星为配偶星为本站取法' },
  { d:'感情', cap:2, bands:['adult'], empty:'本步桃花不临，夫妻宫无冲，偏缘之星无引动',
    basis:'桃花主情缘；男命偏财、女命七杀于正星已透之时为偏缘之星',
    src:'《三命通会·卷三·论咸池》；正偏分域为本站取法' },
  { d:'家庭', cap:3, bands:['minor','adult'], empty:'本步祖辈宫、父母宫、子女宫俱无冲合刑害，印星财星比劫与丧门吊客披麻俱无引动',
    basis:'年祖月父日妻时子，偏财为父、正印为母、比劫为手足，男官杀女食伤为子女',
    src:'《三命通会·论六亲》《三命通会·论子息》《渊海子平·论六亲》《渊海子平》流年神煞；偏财受比劫争主父辈财务高风险投资易损为本站取法' },
  { d:'迁移', cap:2, bands:['minor','adult'], empty:'本步驿马不临，四生之支无冲',
    basis:'驿马主奔驰远行，四生之冲主道路车马之动',
    src:'《三命通会·论驿马》' },
  { d:'官非', cap:2, bands:['adult'], empty:'本步无三刑逢冲、伤官见官、官杀为忌之象，勾绞官符天罗地网不助刑忌',
    basis:'刑主刑伤官非，勾绞主合同牵连，官符主词讼，天罗地网男忌天罗女忌地网，伤官见官主犯上口舌',
    src:'《三命通会·论刑》《三命通会·卷三·论勾绞》《三命通会·卷三·总论诸神煞》《三命通会·论天罗地网》；财官合绊、职场上级施压为本站取法' },
  { d:'健康', cap:3, bands:['minor','adult'], empty:'本步所临五行无喜无忌，印星食伤病符不临，攻身冲刑叠煞之象俱不成',
    basis:'五行配五脏，七杀主攻身，羊刃血刃主血光，驿马叠煞主交通，病符主旧疾',
    src:'《滴天髓·疾病》《三命通会·论疾病》《三命通会·卷三·论羊刃》《三命通会》血刃歌诀；木旺克土主肝风脑血管为本站取法' }
];

const BAZI_EVENT_MATRIX = [
  /* 学业 */
  baziRule('study.wenchang','学业',10,F=>F.sha.indexOf('文昌')<0?null:baziHit(F.band==='minor'?'文昌临运，考试文书、竞赛有利':'文昌临运，考试、文书、进修有利','得',[['神煞','文昌'],['运支',F.z]]),
    '文昌主文思考试','《三命通会·论文昌》'),
  baziRule('study.xuetang','学业',10,F=>F.sha.indexOf('学堂')<0?null:baziHit(F.band==='minor'?'学堂临运，进修研学、升学有利':'学堂临运，进修、研学有利','得',[['神煞','学堂'],['运支',F.z]]),
    '学堂主学问研习','《三命通会·论学堂词馆》'),
  baziRule('study.move','学业',20,F=>(F.band==='minor'&&F.sha.indexOf('驿马')>=0&&(F.rel(1)==='冲'||F.rel(2)==='冲'))?baziHit('驿马逢冲，易有异地求学或转学','动',[['神煞','驿马'],['关系','冲'+(F.rel(1)==='冲'?'月支':'日支')],['运支',F.z]]):null,
    '驿马主奔驰远行，逢冲主异地变动','《三命通会·论驿马》'),
  baziGodRule('study.zhengyin','学业',30,'正印','正印得引，师长提携、学业进步','正印为忌，思多行少、课业易滞','印星主文书学业','《渊海子平·论学堂》',baziMinorGate),
  baziGodRule('study.pianyin','学业',30,'偏印','偏印得引，专技研习、冷门学科有利','偏印为忌，偏科分心、情绪起伏','偏印主专技研习','《渊海子平·论学堂》',baziMinorGate),
  baziGodRule('study.shishen','学业',30,'食神','食神得引，才艺表达、兴趣发展','食神为忌，懒散拖延、注意力散','食伤主才艺表达','《渊海子平·论学堂》',baziMinorGate),
  baziGodRule('study.shangguan','学业',30,'伤官','伤官得引，才华显露、竞赛有利','伤官为忌，言行顶撞、纪律扣分','伤官主才华显露','《渊海子平·论学堂》',baziMinorGate),
  baziGodRule('study.zhengguan','学业',30,'正官','正官得引，升学节点、纪律自觉','正官为忌，课业压力、师长约束','官星主名分考试','《渊海子平·论学堂》',baziMinorGate),
  baziGodRule('study.qisha','学业',30,'七杀','七杀得引，竞争突围、体育竞技有利','七杀为忌，压力过大、防校园冲突','七杀主竞争压力','《渊海子平·论学堂》',baziMinorGate),
  baziRule('study.cai','学业',30,F=>(F.band==='minor'&&F.has('财星'))?baziHit(F.tagGod('正财')==='忌'?'财星为忌、易分心外物、开销宜控':'财星得引，零用宽裕',F.tagGod('正财')==='忌'?'失':'得',[['十神','财星'],['运',F.word+F.gz]]):null,
    '财星主用度，为忌则分心外物','《渊海子平·论学堂》'),
  baziGodRule('study.bi','学业',30,'比肩','比肩得引，同学互助、竞争得胜','比肩为忌，同辈竞争、心神易分','比肩主同辈互助与竞争','《渊海子平·论学堂》',baziMinorGate),
  baziGodRule('study.jie','学业',30,'劫财','劫财得引，同学互助','劫财为忌，攀比超支、注意力分散','劫财主攀比分夺','《渊海子平·论学堂》',baziMinorGate),
  baziRule('study.exam','学业',20,F=>(F.band==='adult'&&F.kind==='流年'&&F.baseHasCat('印星')&&(F.hasCat('食伤')||F.hasCat('官杀')))?baziHit('印星在运、食伤或官星临运，考试、进修、研究生、资格与编制可期','得',[['运','大运'+F.baseGZ],['十神','印星'],['运','流年'+F.gz]]):null,
    '印星在运主文书，食伤官星临运主考试成名分','《三命通会·论文昌》；成年考试、编制为本站取法'),
  /* 事业 */
  baziRule('career.monthChong','事业',5,F=>F.rel(1)!=='冲'?null:baziHit('月令提纲逢冲，岗位或行业易变动，经营中断或换轨之象','失',[['宫位','月支'+F.N.mz],['关系','冲'],['运支',F.z]]),
    '月令为提纲，逢冲则根基动摇','《子平真诠·论用神》'),
  baziRule('career.monthHe','事业',5,F=>F.rel(1)!=='合'?null:baziHit('月令提纲逢合，合作、岗位合并或行业整合','动',[['宫位','月支'+F.N.mz],['关系','合'],['运支',F.z]]),
    '月令逢合主牵绊整合','《子平真诠·论用神》'),
  baziRule('career.jiangxing','事业',12,F=>{
      if(F.sha.indexOf('将星')<0||!F.hasCat('官杀')) return null;
      const ji=F.tagGod('正官')==='忌';
      return baziHit('将星临运而'+(ji?'官杀为忌，权责压身、管理费力':'官星得引，掌权统御、利管理'),ji?'失':'得',[['神煞','将星'],['十神','官杀'],['运支',F.z]]);
    },'将星主权力统御，须官杀同临方显','《三命通会·论将星华盖》'),
  baziRule('career.mix','事业',15,F=>{
      const mix=(F.stepMain.has('正官')&&F.tou('七杀'))||(F.stepMain.has('七杀')&&F.tou('正官'))||(F.stepMain.has('正官')&&F.stepMain.has('七杀'));
      if(!mix) return null;
      const ji=F.tagGod('正官')==='忌';
      return baziHit(ji?'官杀混杂，压力与竞争并见，宜择一而从':'官杀并见，权责与竞争同来，宜分工授权',ji?'失':'动',[['十神','官杀'],['运',F.word+F.gz]]);
    },'官杀混杂主竞争压力并见','《三命通会·论官杀》'),
  baziRule('career.guanYin','事业',20,F=>{
      const gs=F.hasCat('官杀'), ys=F.hasCat('印星');
      if(!((gs&&ys)||(ys&&F.lingCat('官杀'))||(gs&&F.lingCat('印星')))) return null;
      const gt=F.tagGod('正官'), yt=F.tagGod('正印'), bad=[];
      if(gt==='忌') bad.push('官为忌，职位压力大、名分难副');
      if(yt==='忌') bad.push('印为忌，靠山与文书带压力、过程受阻');
      if(gt==='喜'&&yt==='喜') return baziHit('官印相生，公职、编制、体制内职位与职务晋升可进','得',[['十神','官杀'],['十神','印星'],['运',F.word+F.gz]]);
      return baziHit('官印相生，公职、编制、职务晋升可期'+(bad.length?'；'+bad.join('，'):''),bad.length?'动':'得',[['十神','官杀'],['十神','印星'],['运',F.word+F.gz]]);
    },'官星生印、印生身，官印相生主体制名分','《三命通会·论官杀》《子平真诠·论用神》'),
  baziRule('career.caiGuan','事业',25,F=>{
      if(!F.hasCat('正官')) return null;
      if(!(F.hasCat('财星')||F.lingCat('财星'))) return null;
      const t=F.tagGod('正财');
      if(t==='喜') return baziHit('财官相生，业绩带职位、经营得名','得',[['十神','财星'],['十神','正官'],['运',F.word+F.gz]]);
      if(t==='忌') return baziHit('财生官而财为忌，因财累官、防财务拖累职位','失',[['十神','财星'],['十神','正官'],['运',F.word+F.gz]]);
      return null;
    },'财生官，财官相生主以业得位','《三命通会·论财》《三命通会·论官杀》'),
  baziRule('career.caiSha','事业',25,F=>(F.hasCat('财星')&&F.hasCat('七杀'))?baziHit('财杀同临，专技服务、咨询顾问、自主开业可期'+(F.tagGod('七杀')==='忌'?'；杀为忌，竞争与压力并见':'；杀为喜，可凭本业立身'),F.tagGod('七杀')==='忌'?'动':'得',[['十神','财星'],['十神','七杀'],['运',F.word+F.gz]]):null,
    '财杀同临主以技艺营业立身','《三命通会·论财》；专技服务、咨询顾问、自主开业为本站取法'),
  baziRule('career.shiSha','事业',30,F=>(F.tou('七杀')&&F.tou('食神')&&(F.has('食神')||F.has('七杀'))&&F.tagGod('七杀')==='忌')?baziHit('食神制杀，以专业能力压住竞争、可掌实权'+((F.has('食神')||F.has('伤官'))&&F.tagGod('食神')==='忌'?'；食伤为忌，过则泄身，宜量力':''),'得',[['十神','七杀'],['十神','食神'],['运',F.word+F.gz]]):null,
    '食神制杀，以食神制住七杀之攻','《三命通会·论食神》《子平真诠·论用神》'),
  baziRule('career.shangguan','事业',30,F=>{
      if(!(F.has('伤官')&&F.tou('正官'))) return null;
      if(F.tagGod('正官')==='喜') return null;
      if(F.tagGod('伤官')==='喜') return baziHit('伤官去官，突破体制、创业或自由职业可议','动',[['十神','伤官'],['十神','正官'],['运',F.word+F.gz]]);
      return baziHit('伤官去官而食伤为忌，去官力减、不宜进取','失',[['十神','伤官'],['十神','正官'],['运',F.word+F.gz]]);
    },'伤官见官为祸百端，伤官去官主突破名分','《渊海子平·论伤官》'),
  baziGodRule('career.zhengguan','事业',30,'正官','正官得引，官运、管理职责、制度内升职可进','正官为忌，考核压力、上司约束、升职受阻','正官主名分职责','《三命通会·论官杀》'),
  baziGodRule('career.qisha','事业',30,'七杀','七杀得引，权柄、竞岗、管理岗位可争','七杀为忌，压力、小人、突发变动','七杀主权柄压力','《三命通会·论官杀》'),
  baziRule('career.guanBan','事业',28,F=>{
      const r=F.grel.filter(x=>x.he&&x.i!==2)[0];
      if(!r||!F.hasCat('官杀')||F.tagGod('正官')!=='喜') return null;
      return baziHit('官星临运而被合绊，名分之事受牵制，升迁多阻','失',[['十神','官杀'],['关系','天干合'],['宫位',r.pal+'干'+r.pg],['运',F.word+F.gz]]);
    },'官星为喜，运干与原局作合则官星被绊','《子平真诠·论用神》；官星合绊为本站取法'),
  baziGodRule('career.zhengyin','事业',35,'正印','正印得引，靠山、资质、文书有利','正印为忌，依赖、决策迟缓','印星主靠山文书','《三命通会·论印绶》'),
  baziGodRule('career.pianyin','事业',35,'偏印','偏印得引，专技、研究、副业可进','偏印为忌，孤军、方向摇摆','偏印主专技研究','《三命通会·论印绶》'),
  baziGodRule('career.shishen','事业',35,'食神','食神得引，方案、口碑、稳定输出','食神为忌，懒散、错失时机','食神主才艺输出','《三命通会·论食神》'),
  baziGodRule('career.shangguan','事业',35,'伤官','伤官得引，才华、创新、跳槽可议','伤官为忌，口舌、离职冲动','伤官主才华创新','《渊海子平·论伤官》'),
  baziGodRule('career.bi','事业',35,'比肩','比肩得引，同辈合作、团队扩编','比肩为忌，分利、同辈竞争','比肩主同辈合作；原局无比劫方论','《三命通会·论比肩》',F=>!F.natal('比劫')),
  baziGodRule('career.jie','事业',35,'劫财','劫财得引，合伙进取','劫财为忌，合伙纠纷、利益被分','劫财主合伙分利；原局无比劫方论','《三命通会·论劫财》',F=>!F.natal('比劫')),
  /* 财运 */
  baziRule('wealth.monthChong','财运',5,F=>(F.rel(1)==='冲'&&F.natalCat('财星'))?baziHit('月柱财路逢冲，收入结构、客户群或置产房产易变','失',[['宫位','月支'+F.N.mz],['关系','冲'],['十神','财星'],['运支',F.z]]):null,
    '月柱主收入结构，财星逢冲主财路变动','《三命通会·论财》'),
  baziRule('wealth.ku','财运',10,F=>F.ku.is?baziHit(F.word+'逢财库，财源聚集，得失看冲合','动',[['墓库',F.z],['运支',F.z]]):null,
    '财库主蓄藏','《三命通会·论财》'),
  baziRule('wealth.caiJi','财运',25,F=>(F.hasCat('财星')&&F.tagGod('正财')==='忌')?baziHit('财星为忌而临运，投机、高风险投资、合伙易致破财，得财亦防耗损','失',[['十神','财星'],['运',F.word+F.gz]]):null,
    '财为忌神，临运反致耗损','《三命通会·论财》'),
  baziRule('wealth.biKong','财运',25,F=>{
      if(!(F.hasCat('比劫')&&F.ji.has(F.dwx)&&(F.kong||F.kuHit))) return null;
      const ev=[['十神','比劫'],['运支',F.z]];
      if(F.kong) ev.push(['空亡','日柱旬空']);
      if(F.kuHit) ev.push(['墓库',F.ku.zhi]);
      return baziHit('比劫夺财而财库空亡逢冲，投资、合伙、高风险投机易破财','失',ev);
    },'比劫夺财，遇空亡墓库则破耗','《三命通会·论比肩》；财库空亡逢冲易破财为本站取法'),
  baziRule('wealth.biDuo','财运',25,F=>{
      if(!(F.hasCat('比劫')&&F.natalCat('财星')&&F.ji.has(F.dwx))||F.kong||F.kuHit) return null;
      return baziHit('比劫夺财，合伙分利、投机借贷宜慎、担保宜慎','失',[['十神','比劫'],['十神','财星'],['运',F.word+F.gz]]);
    },'比劫夺财，比劫临运分利，遇空亡墓库者由彼条出句','《三命通会·论比肩》《三命通会·论劫财》'),
  baziRule('wealth.biCai','财运',25,F=>(F.hasCat('比劫')&&F.natalCat('财星')&&F.xi.has(F.dwx))?baziHit('比劫帮身，合伙可分担重财，宜借同辈之力','得',[['十神','比劫'],['十神','财星'],['运',F.word+F.gz]]):null,
    '比劫帮身，身弱得同辈之力','《三命通会·论比肩》'),
  baziGodRule('wealth.zhengcai','财运',30,'正财','正财得引，薪资、固定收入、经营置产可期','正财为忌，固定开销、房贷房租、账目纠纷','正财主薪资资产','《三命通会·论财》'),
  baziGodRule('wealth.piancai','财运',30,'偏财','偏财得引，外快、提成、投资机会','偏财为忌，人情开销多，防受骗','偏财主意外之财','《三命通会·论财》'),
  baziRule('wealth.caiKeYin','财运',35,F=>(F.hasCat('财星')&&F.tagGod('正财')==='忌'&&F.tagGod('正印')==='喜'&&F.natalCat('印星'))?baziHit('财旺克印，因财损名或资质受扰','失',[['十神','财星'],['十神','印星'],['运',F.word+F.gz]]):null,
    '财克印，财旺则印受损','《三命通会·论财》《三命通会·论印绶》'),
  baziRule('wealth.kuHe','财运',38,F=>(F.ku.zhi&&(F.ku.inNatal||F.ku.inBase)&&F.ku.he)?baziHit('支'+F.z+'合财库'+F.ku.zhi+'，库门锁闭、财藏待冲开','动',[['关系','合'],['墓库',F.ku.zhi],['运支',F.z]]):null,
    '财库逢合则闭','《三命通会·论财》'),
  baziRule('wealth.kuKai','财运',38,F=>(F.ku.zhi&&(F.ku.inNatal||F.ku.inBase)&&F.ku.kai)?baziHit('支'+F.z+(F.ku.chong?'冲开':'刑开')+'财库'+F.ku.zhi+'，财源开合、得失多在此时','动',[['关系',F.ku.chong?'冲':'刑'],['墓库',F.ku.zhi],['运支',F.z]]):null,
    '财库逢冲刑则开','《三命通会·论财》'),
  baziRule('wealth.baseKu','财运',40,F=>(F.ku.inBase&&F.kind!=='大运')?baziHit('大运'+F.baseGZ+'为财库，十年蓄财之机','得',[['墓库',F.ku.zhi],['运','大运'+F.baseGZ]]):null,
    '财库主蓄藏','《三命通会·论财》'),
  baziRule('wealth.baseKuChong','财运',40,F=>{
      if(!(F.ku.inBase&&F.kind!=='大运')) return null;
      const hit=F.N.zhis.map((pz,i)=>pairIn(F.baseZ,pz,DIZHI_CHONG)?{ i:i, pz:pz }:null).filter(Boolean);
      return hit.length?baziHit(hit.map(h=>'大运支'+F.baseZ+'冲'+BAZI_PAL[h.i]+'支'+h.pz).join('，')+'，库门开合、财动','动',[['关系','冲'],['墓库',F.ku.zhi],['运','大运'+F.baseGZ]]):null;
    },'财库逢冲则开，财有所动','《三命通会·论财》'),
  baziRule('wealth.baseCai','财运',40,F=>(F.kind!=='大运'&&F.baseHasCat('财星')&&!F.hasCat('财星'))?baziHit('所行大运带财星，十年财路之象','动',[['十神','财星'],['运','大运'+F.baseGZ]]):null,
    '财星临运主经营进财','《三命通会·论财》'),
  /* 婚姻 */
  baziRule('marry.spouse','婚姻',10,F=>{
      const god=F.isMale?'正财':'正官';
      if(!F.has(god)) return null;
      const t=F.tagGod(god), p=F.pos(god), head=F.isMale?'妻星引动，婚缘、配偶与家中钱财之事多变化':'夫星引动，婚缘、名分与配偶之事多变化';
      const tail=t==='忌'?(F.isMale?'；为忌，关系带压力、因钱起争':'；为忌，关系受管束、压力增加'):(t==='喜'?'；为喜，关系可进':'');
      return baziHit(baziWithPos(god+'临运，'+head+tail, p),t==='忌'?'失':(t==='喜'?'得':'动'),[['十神',god],['运',F.word+F.gz]]);
    },'男以正财为妻、女以正官为夫，配偶星临运则婚姻之事动','《三命通会·论妻妾》《渊海子平·论婚姻》'),
  baziRule('marry.pianSpouse','婚姻',10,F=>{
      const god=F.isMale?'偏财':'七杀', zheng=F.isMale?'正财':'正官';
      if(!(F.has(god)&&!F.tou(zheng))) return null;
      const t=F.tagGod(god), p=F.pos(god);
      const tail=t==='忌'?'；为忌，关系带压力、易生摩擦':(t==='喜'?'；为喜，关系可进':'');
      return baziHit(baziWithPos(god+'临运，'+zheng+'不透，以'+god+'为配偶星，婚缘与配偶之事多变化'+tail, p),t==='忌'?'失':(t==='喜'?'得':'动'),[['十神',god],['运',F.word+F.gz]]);
    },'正星不透，以偏星为配偶星','《三命通会·论妻妾》；正星不透取偏星为本站取法'),
  baziRule('marry.fuyin','婚姻',15,F=>F.rel(2)!=='伏吟'?null:baziHit('夫妻宫伏吟，旧事重提、关系反复，防分手或退婚','失',[['宫位','日支'+F.N.dz],['关系','伏吟'],['运支',F.z]]),
    '夫妻宫伏吟主旧事反复','《渊海子平·论婚姻》'),
  baziRule('marry.yangyang','婚姻',15,F=>{
      if(!F.thd(2)) return null;
      const rw=F.grel.filter(r=>r.i===2&&r.he).map(r=>r.huaWx).concat(F.zrel.filter(r=>r.i===2&&r.rel==='合').map(r=>r.huaWx)).filter(Boolean);
      const rok=rw.some(w=>F.tag(w)==='喜'), rbad=rw.some(w=>F.tag(w)==='忌');
      const text=rok&&!rbad?'与日柱天合地合，鸳鸯合，婚缘信号强，关系紧密、家庭喜庆':(rbad&&!rok?'与日柱天合地合，鸳鸯合，婚缘强而合化为忌，关系牵绊、防因合生扰':'与日柱天合地合，鸳鸯合，婚缘信号强、喜忌交参，关系牵绊与助力并见');
      return baziHit(text,rok&&!rbad?'得':(rbad&&!rok?'失':'动'),[['宫位','日柱'],['关系','天合地合'],['运支',F.z]]);
    },'岁运与日柱天合地合成鸳鸯合，主和合婚缘','《三命通会·论妻妾》'),
  baziRule('marry.yinXie','婚姻',20,F=>(F.isMale||!(F.hasCat('印星')&&F.tagGod('正印')==='忌'&&F.touCat('官杀')))?null:baziHit('印星泄官，夫星之力受泄，关系易生隔阂，宜多沟通','失',[['十神','印星'],['十神','官杀'],['运',F.word+F.gz]]),
    '官生印而印为忌，夫星之力被印星泄去','《三命通会·论妻妾》；印星泄官为本站取法'),
  baziRule('marry.dayHe','婚姻',20,F=>F.rel(2)!=='合'?null:(F.spouseXi?baziHit('夫妻宫逢合、配偶星为喜，婚缘可成、关系加深、家庭喜庆','得',[['宫位','日支'+F.N.dz],['关系','合'],['运支',F.z]]):baziHit('夫妻宫逢合，牵绊加深、关系易成难断','动',[['宫位','日支'+F.N.dz],['关系','合'],['运支',F.z]])),
    '夫妻宫逢合主关系牵绊','《渊海子平·论婚姻》'),
  baziRule('marry.dayAnHe','婚姻',20,F=>F.rel(2)!=='暗合'?null:baziHit('夫妻宫暗合，暗中有情、关系不明朗，防外缘牵绊','动',[['宫位','日支'+F.N.dz],['关系','暗合'],['运支',F.z]]),
    '夫妻宫暗合主暗中牵连','《渊海子平·论婚姻》'),
  baziRule('marry.dayChong','婚姻',20,F=>{
      if(F.rel(2)!=='冲') return null;
      const far=F.sha.indexOf('驿马')>=0?'或异地':'', ev=[['宫位','日支'+F.N.dz],['关系','冲'],['运支',F.z]];
      return F.spouseJi?baziHit('夫妻宫逢冲、配偶星为忌，关系波动，防分离'+far,'失',ev):baziHit('夫妻宫逢冲，聚少离多'+far+'，防分离、居所变动','失',ev);
    },'夫妻宫逢冲主关系动摇','《渊海子平·论婚姻》'),
  baziRule('marry.dayXing','婚姻',20,F=>{
      if(F.rel(2)!=='刑') return null;
      const ev=[['宫位','日支'+F.N.dz],['关系','刑'],['运支',F.z]];
      return F.spouseJi?baziHit('夫妻宫逢刑、配偶星为忌，防争执分手、旧事重提','失',ev):baziHit('夫妻宫逢刑，摩擦反复、关系不稳，防口舌旧事','失',ev);
    },'夫妻宫逢刑主摩擦','《渊海子平·论婚姻》'),
  baziRule('marry.dayHai','婚姻',20,F=>F.rel(2)!=='害'?null:baziHit('夫妻宫逢害，暗损隔阂、沟通不畅','失',[['宫位','日支'+F.N.dz],['关系','害'],['运支',F.z]]),
    '夫妻宫逢害主暗损隔阂','《渊海子平·论婚姻》'),
  baziRule('marry.dayPo','婚姻',20,F=>F.rel(2)!=='破'?null:baziHit('夫妻宫逢破，破耗离散、承诺易变','失',[['宫位','日支'+F.N.dz],['关系','破'],['运支',F.z]]),
    '夫妻宫逢破主破耗离散','《渊海子平·论婚姻》'),
  baziRule('marry.hongluan','婚姻',25,F=>F.sha.indexOf('红鸾')<0?null:baziHit('红鸾临运，婚缘动、婚姻喜庆','得',[['神煞','红鸾'],['运支',F.z]]),
    '红鸾主婚喜','《星平会海》'),
  baziRule('marry.tianxi','婚姻',25,F=>F.sha.indexOf('天喜')<0?null:baziHit('天喜临运，婚喜、添丁或家庭喜庆','得',[['神煞','天喜'],['运支',F.z]]),
    '天喜主喜讯婚喜','《星平会海》'),
  baziRule('marry.guchen','婚姻',30,F=>F.sha.indexOf('孤辰')<0?null:baziHit('孤辰临运，婚缘宜迟、独处多','失',[['神煞','孤辰'],['运支',F.z]]),
    '孤辰主独立孤克','《三命通会·论孤辰寡宿》'),
  baziRule('marry.guasu','婚姻',30,F=>F.sha.indexOf('寡宿')<0?null:baziHit('寡宿临运，婚缘宜迟、亲缘淡','失',[['神煞','寡宿'],['运支',F.z]]),
    '寡宿主孤寡','《三命通会·论孤辰寡宿》'),
  /* 感情 */
  baziRule('love.taohua','感情',10,F=>F.sha.indexOf('桃花')<0?null:baziHit('桃花临运，情缘显露、异性缘增，防外缘牵扯','动',[['神煞','桃花'],['运支',F.z]]),
    '桃花主情缘异性缘','《三命通会·卷三·论咸池》'),
  baziRule('love.chong','感情',15,F=>(F.rel(2)==='冲'&&(F.sha.indexOf('桃花')>=0||F.sha.indexOf('红鸾')>=0))?baziHit('冲带桃花，感情易起波折、关系反复','失',[['宫位','日支'+F.N.dz],['关系','冲'],['神煞',F.sha.indexOf('桃花')>=0?'桃花':'红鸾'],['运支',F.z]]):null,
    '桃花逢冲主情缘波动','《三命通会·卷三·论咸池》'),
  baziRule('love.pian','感情',20,F=>{
      const god=F.isMale?'偏财':'七杀', zheng=F.isMale?'正财':'正官';
      if(!(F.has(god)&&F.tou(zheng))) return null;
      const t=F.tagGod(god), p=F.pos(god);
      const head=F.isMale?'异性缘、外缘多变化，防外缘牵扯':'偏缘之情多变化，防外缘牵扯';
      const tail=t==='忌'?(F.isMale?'；为忌，感情牵扯、外缘耗神':'；为忌，冲突与压力并见'):(t==='喜'?'；为喜，机缘可进':'');
      return baziHit(baziWithPos(god+'临运，'+head+tail, p),t==='忌'?'失':'动',[['十神',god],['运',F.word+F.gz]]);
    },'正星已透之时，偏星临运主偏缘','《三命通会·卷三·论咸池》；正偏分域为本站取法'),
  /* 家庭 */
  baziRule('family.yearDong','家庭',10,F=>{
      const r=F.rel(0);
      if(r!=='冲'&&r!=='刑'&&r!=='害') return null;
      return baziHit(F.band==='minor'?'祖辈宫动、家宅根基有变':'祖辈宫动，宜留意祖辈健康与家声','失',[['宫位','年支'+F.N.yz],['关系',r],['运支',F.z]]);
    },'年柱为祖辈宫，逢冲刑害则祖辈宫动','《三命通会·论六亲》'),
  baziRule('family.yearHe','家庭',10,F=>F.rel(0)!=='合'?null:baziHit('祖辈宫合，家宅和睦、长辈助力','得',[['宫位','年支'+F.N.yz],['关系','合'],['运支',F.z]]),
    '年柱为祖辈宫，逢合主和睦','《三命通会·论六亲》'),
  baziRule('family.monthChong','家庭',10,F=>F.rel(1)!=='冲'?null:baziHit(F.band==='minor'?'父母宫冲，家宅变动、学业心境易受扰':'父母宫冲，父母或居所易有变动，宜留意父母健康','失',[['宫位','月支'+F.N.mz],['关系','冲'],['运支',F.z]]),
    '月柱为父母宫，逢冲则父母宫动','《三命通会·论六亲》'),
  baziRule('family.monthHe','家庭',10,F=>F.rel(1)!=='合'?null:baziHit(F.band==='minor'?'父母宫合，家宅安宁、学业得靠':'父母宫合，家宅和睦、长辈助力','得',[['宫位','月支'+F.N.mz],['关系','合'],['运支',F.z]]),
    '月柱为父母宫，逢合主家宅安宁','《三命通会·论六亲》'),
  baziRule('family.monthXing','家庭',15,F=>F.rel(1)!=='刑'?null:baziHit('父母宫刑，家事摩擦、口舌是非','失',[['宫位','月支'+F.N.mz],['关系','刑'],['运支',F.z]]),
    '月柱为父母宫，逢刑主家事摩擦','《三命通会·论六亲》'),
  baziRule('family.monthHai','家庭',15,F=>F.rel(1)!=='害'?null:baziHit('父母宫害，暗损牵累、旧事反复','失',[['宫位','月支'+F.N.mz],['关系','害'],['运支',F.z]]),
    '月柱为父母宫，逢害主暗损牵累','《三命通会·论六亲》'),
  baziRule('family.piancai','家庭',20,F=>{
      if(!F.stepMain.has('偏财')) return null;
      const risk=(F.touCat('比劫')||F.lingCat('比劫'))&&F.hasCat('财星')&&F.z!==F.N.dz&&(F.muHit||F.kuHit||F.kong), ji=F.tagGod('偏财')==='忌', p=F.pos('偏财');
      const text=risk?'偏财受比劫争，父辈财务、高风险投资或借贷易受损':(ji?'偏财为忌，宜留意父辈健康与财务，防代际耗财':'偏财得引，父辈助力、财务之事可期');
      return baziHit(baziWithPos(text, p),(risk||ji)?'失':'得',[['十神','偏财'],['运',F.word+F.gz]]);
    },'偏财为父，偏财临运主父辈之事','《三命通会·论六亲》；偏财受比劫争主父辈财务高风险投资易损为本站取法'),
  baziRule('family.zhengyin','家庭',20,F=>{
      if(!F.stepMain.has('正印')) return null;
      const ji=F.tagGod('正印')==='忌', p=F.pos('正印');
      const text=ji?'正印为忌，宜留意母辈健康与文书':'正印得引，母辈、文书、房产之事可期';
      return baziHit(baziWithPos(text, p),ji?'失':'得',[['十神','正印'],['运',F.word+F.gz]]);
    },'正印为母，正印临运主母辈之事','《三命通会·论六亲》'),
  baziRule('family.bi','家庭',25,F=>{
      const god=F.stepMain.has('比肩')?'比肩':(F.stepMain.has('劫财')?'劫财':'');
      if(!god) return null;
      const ji=F.tagOfGod(god)==='忌', p=F.pos(god);
      return baziHit(baziWithPos(god+'得引，手足、同辈之事易动'+(ji?'；比劫为忌，竞争分合、往来耗神':'；比劫为喜，得同辈助力'), p),ji?'失':'得',[['十神',god],['运',F.word+F.gz]]);
    },'比劫为手足同辈，比劫临运主同辈之事','《三命通会·论六亲》'),
  baziRule('family.sangdiao','家庭',30,F=>{
      const s=F.sha.indexOf('丧门')>=0?'丧门':(F.sha.indexOf('吊客')>=0?'吊客':'');
      const hit=F.zrel.filter(r=>(r.i===0||r.i===1)&&['冲','刑','害'].indexOf(r.rel)>=0);
      return (s&&F.band==='adult'&&hit.length)?baziHit(s+'临运，'+BAZI_PAL[hit[0].i]+'支'+hit[0].rel+'，谨防长辈健康、丧吊之事','失',[['神煞',s],['宫位',BAZI_PAL[hit[0].i]+'支'+hit[0].pz],['关系',hit[0].rel],['运支',F.z]]):null;
    },'丧门吊客主孝服丧吊，小煞须祖辈宫父母宫动方显','《渊海子平》流年神煞'),
  baziRule('family.pima','家庭',30,F=>{
      const hit=F.zrel.filter(r=>(r.i===0||r.i===1)&&['冲','刑','害'].indexOf(r.rel)>=0);
      return (F.band==='adult'&&F.sha.indexOf('披麻')>=0&&hit.length)?baziHit('披麻临运，'+BAZI_PAL[hit[0].i]+'支'+hit[0].rel+'，长辈孝服之忧、宜慎','失',[['神煞','披麻'],['宫位',BAZI_PAL[hit[0].i]+'支'+hit[0].pz],['关系',hit[0].rel],['运支',F.z]]):null;
    },'披麻主孝服，小煞须祖辈宫父母宫动方显','《渊海子平》流年神煞'),
  baziRule('family.timeDong','家庭',20,F=>(F.band==='adult'&&(F.rel(3)==='冲'||F.rel(3)==='刑'))?baziHit('子女宫动，子女缘有波动','失',[['宫位','时支'+F.N.tz],['关系',F.rel(3)],['运支',F.z]]):null,
    '时柱为子女宫，逢冲刑则子女宫动','《三命通会·论子息》'),
  baziRule('family.timeHe','家庭',20,F=>(F.band==='adult'&&F.rel(3)==='合')?baziHit('子女宫合，子女事有喜、添丁之应','得',[['宫位','时支'+F.N.tz],['关系','合'],['运支',F.z]]):null,
    '时柱为子女宫，逢合主子女之喜','《三命通会·论子息》'),
  baziRule('family.child','家庭',30,F=>{
      if(F.band!=='adult') return null;
      const gods=F.isMale?['七杀','正官']:['伤官','食神'];
      const god=gods.filter(g=>F.stepMain.has(g))[0];
      if(!god) return null;
      const ji=F.tagOfGod(god)==='忌', p=F.pos(god);
      return baziHit(baziWithPos(god+'临运，子女星得引，生育或子女之事可期；'+god+(ji?'为忌，子女养育多操心':'为喜，子女助力可期'), p),ji?'失':'得',[['十神',god],['运',F.word+F.gz]]);
    },'男以官杀为子女星，女以食伤为子女星','《三命通会·论子息》'),
  /* 迁移 */
  baziRule('move.yima','迁移',10,F=>{
      if(F.sha.indexOf('驿马')<0) return null;
      const tags=['驿马'];
      if(F.zrel.some(r=>r.rel==='冲')) tags.push('逢冲');
      if(F.has('七杀')&&F.tagGod('七杀')==='忌') tags.push('七杀');
      if(F.renChongXing(F.N.yangren)) tags.push('羊刃');
      if(F.renChongXing(F.N.xueren)) tags.push('血刃');
      if(F.sha.indexOf('劫煞')>=0) tags.push('劫煞');
      if(F.sha.indexOf('灾煞')>=0) tags.push('灾煞');
      if(tags.length>1) return baziHit(tags.join('、')+'叠加，出行交通宜慎、防磕碰','失',[['神煞','驿马'],['运支',F.z]]);
      return baziHit(F.band==='minor'?'驿马临运，居所或就学环境易有变动、出行增多':'驿马临运，出差、搬迁或远行易见','动',[['神煞','驿马'],['运支',F.z]]);
    },'驿马主奔驰远行，叠冲煞主出行宜慎','《三命通会·论驿马》'),
  baziRule('move.sisheng','迁移',20,F=>{
      const hit=F.zrel.filter(r=>r.rel==='冲'&&((F.z==='寅'&&r.pz==='申')||(F.z==='申'&&r.pz==='寅')||(F.z==='巳'&&r.pz==='亥')||(F.z==='亥'&&r.pz==='巳')));
      return hit.length?baziHit('四生之冲临运，出行变动、车马之扰，远途宜慎','失',[['宫位',BAZI_PAL[hit[0].i]+'支'+hit[0].pz],['关系','冲'],['运支',F.z]]):null;
    },'寅申巳亥为四生之地，冲之主道路车马之动','《三命通会·论驿马》'),
  /* 官非 */
  baziRule('dispute.goujiao','官非',22,F=>{
      const s=F.sha.indexOf('勾煞')>=0?'勾煞':(F.sha.indexOf('绞煞')>=0?'绞煞':'');
      return (s&&F.disputeBase)?baziHit(s+'临运又逢'+F.disputeWhy+'，合同牵连、口舌是非宜防','失',[['神煞',s],['引动',F.disputeWhy],['运支',F.z]]):null;
    },'勾绞主合同牵连口舌，小煞须逢刑忌方显','《三命通会·卷三·论勾绞》'),
  baziRule('dispute.guanfu','官非',22,F=>(F.sha.indexOf('官符')>=0&&F.disputeBase)?baziHit('官符临运又逢'+F.disputeWhy+'，文书词讼宜审','失',[['神煞','官符'],['引动',F.disputeWhy],['运支',F.z]]):null,
    '官符主词讼，小煞须逢刑忌方显','《三命通会·卷三·总论诸神煞》'),
  baziRule('dispute.tianluo','官非',22,F=>(F.isMale&&(F.z==='戌'||F.z==='亥')&&F.disputeBase)?baziHit('天罗临运又逢'+F.disputeWhy+'，困滞网罗、官非口舌宜防','失',[['神煞','天罗'],['引动',F.disputeWhy],['运支',F.z]]):null,
    '戌亥为天罗，男命忌之，小煞须逢刑忌方显','《三命通会·论天罗地网》'),
  baziRule('dispute.diwang','官非',22,F=>(!F.isMale&&(F.z==='辰'||F.z==='巳')&&F.disputeBase)?baziHit('地网临运又逢'+F.disputeWhy+'，拘束困顿、官非牵连宜防','失',[['神煞','地网'],['引动',F.disputeWhy],['运支',F.z]]):null,
    '辰巳为地网，女命忌之，小煞须逢刑忌方显','《三命通会·论天罗地网》'),
  baziRule('dispute.xingDay','官非',18,F=>(F.xing.length&&F.rel(2)==='冲')?baziHit('三刑逢冲又冲日支，职场人事、上级施压、合同纠纷宜防','失',[['关系','三刑逢冲'],['宫位','日支'+F.N.dz],['运支',F.z]]):null,
    '三刑逢冲又冲日支，主刑伤官非','《三命通会·论刑》；职场上级施压为本站取法'),
  baziRule('dispute.xing','官非',20,F=>(F.xing.length&&F.rel(2)!=='冲')?baziHit('三刑逢冲，刑伤官非、诉讼纠纷','失',[['关系','三刑逢冲'],['运支',F.z]]):null,
    '三刑逢冲主刑伤官非','《三命通会·论刑》'),
  baziRule('dispute.shangguan','官非',25,F=>(F.has('伤官')&&F.tou('正官')&&F.tagGod('正官')==='喜')?baziHit('伤官见官，恃才犯上、官非口舌','失',[['十神','伤官'],['十神','正官'],['运',F.word+F.gz]]):null,
    '伤官见官为祸百端','《渊海子平·论伤官》'),
  baziRule('dispute.guanJi','官非',25,F=>(F.hasCat('官杀')&&F.tagGod('正官')==='忌'&&!F.natalCat('印星'))?baziHit('官杀为忌又无印化，是非纠缠、防刑责加身','失',[['十神','官杀'],['十神','印星'],['运',F.word+F.gz]]):null,
    '官杀为忌无印化则攻身','《三命通会·论官杀》'),
  baziRule('dispute.xingHai','官非',30,F=>{
      if(!F.disputeBase) return null;
      const hit=F.zrel.filter(r=>(r.i===1||r.i===2)&&(r.rel==='刑'||r.rel==='害'));
      return hit.length?baziHit('又逢'+F.disputeWhy+'，月日支刑害，合同文书、诉讼纠纷宜审条款','失',[['引动',F.disputeWhy]].concat(hit.map(r=>['宫位',BAZI_PAL[r.i]+'支'+r.pz]),[['关系',hit[0].rel],['运支',F.z]])):null;
    },'刑害主是非牵连，须官非之势方显','《三命通会·论刑》'),
  /* 健康 */
  baziRule('health.wx','健康',10,F=>{
      const el=F.strong, ji=el.filter(w=>F.tag(w)==='忌'), xi=el.filter(w=>F.tag(w)==='喜');
      if(ji.length) return baziHit(ji.map(w=>w+'为忌，主'+F.organ(w)+'压力').join('；')+'，宜调护','失',ji.map(w=>['五行',w]).concat([['运',F.word+F.gz]]));
      if(xi.length) return baziHit(xi.map(w=>w+'为喜得引，'+F.organ(w)+'得养').join('；'),'得',xi.map(w=>['五行',w]).concat([['运',F.word+F.gz]]));
      return null;
    },'五行配五脏，岁运所临五行为忌则其脏受压','《滴天髓·疾病》《三命通会·论疾病》'),
  baziRule('health.pianyin','健康',20,F=>(F.stepMain.has('偏印')&&F.tagGod('偏印')==='忌')?baziHit('偏印为忌，思虑偏多、睡眠易浅','失',[['十神','偏印'],['运',F.word+F.gz]]):null,
    '偏印主思虑，为忌则思虑过度','《三命通会·论疾病》'),
  baziRule('health.shishang','健康',20,F=>{
      const god=F.stepMain.has('伤官')?'伤官':(F.stepMain.has('食神')?'食神':'');
      return (god&&F.tagOfGod(god)==='忌')?baziHit(god+'为忌，情绪起伏、表达压抑','失',[['十神',god],['运',F.word+F.gz]]):null;
    },'食伤主表达，为忌则情绪压抑','《三命通会·论疾病》'),
  baziRule('health.bingfu','健康',20,F=>{
      if(F.sha.indexOf('病符')<0) return null;
      const ji=F.strong.filter(w=>F.tag(w)==='忌');
      return ji.length?baziHit('病符临运，'+ji.join('、')+'为忌，旧疾宜复查','失',[['神煞','病符'],['五行',ji[0]],['运支',F.z]]):null;
    },'病符主旧疾，小煞须忌神同临方显','《三命通会·卷三·总论诸神煞》'),
  baziRule('health.risk','健康',30,F=>{
    /* 驿马叠煞之交通风险由迁移域出句，此处只述血光外伤之属 */
    const rk=F.risk.filter(r=>r.indexOf('驿马')<0);
    if(!rk.length) return null;
    return baziHit(rk.join('、')+'，'+(F.band==='minor'?'儿童青少年防跌撞烫伤与运动损伤':'血光外伤宜防，剧烈运动与劳作皆宜有度'),'失',rk.map(r=>['引动',r]).concat([['运支',F.z]]));
  },'羊刃血刃逢冲刑主血光，七杀无制攻身','《三命通会·卷三·论羊刃》《三命通会》血刃歌诀《滴天髓·疾病》'),
  baziRule('health.muTu','健康',35,F=>(F.band==='adult'&&F.dwx==='土'&&F.elements.indexOf('木')>=0&&F.tag('木')==='忌')?baziHit('木旺克土，防肝风内动、脑血管与脾胃之患，血压宜常查','失',[['五行','木'],['五行','土'],['运',F.word+F.gz]]):null,
    '木旺克土，土主脾胃','《滴天髓·疾病》；肝风脑血管为本站取法')
];
if(typeof window!=='undefined') window.BAZI_EVENT_MATRIX=BAZI_EVENT_MATRIX;
if(typeof window!=='undefined') window.BAZI_DOMAINS=BAZI_DOMAINS;
/* ---------- 十神类映射唯一真源 ----------
 * 十神→类（比肩、劫财→比劫…）与 十神类→五行（比劫=日主、印星=生我、食伤=我生、财星=我克、官杀=克我）
 * 只在此定义一次；bazi-duanyu.js / bazi-core.js 等一律引用本真源（window.catToWx / 词法 TEN_CLASS），
 * 严禁另建同义表，同义表散落多处会造成喜忌双口径。
 */
const TEN_CLASS = {比肩:'比劫',劫财:'比劫',正印:'印星',偏印:'印星',食神:'食伤',伤官:'食伤',正财:'财星',偏财:'财星',正官:'官杀',七杀:'官杀'};
/* 接口真源（同上，规格档与审计报告明列）：当前无消费方。 */
function tenClassOf(ten){ return TEN_CLASS[ten]||ten; }
function catToWx(cat, BZ){
  const dwx = GAN_WX[BZ.dayGan]; if(!dwx) return null;
  const grp = TEN_CLASS[cat]||cat;
  if(grp==='比劫') return dwx;
  if(grp==='印星') return shengWxOfC(dwx);
  if(grp==='食伤') return WX_SHENG[dwx];
  if(grp==='财星') return WX_KE[dwx];
  if(grp==='官杀') return keWxOfC(dwx);
  return null;
}
if(typeof window!=='undefined'){ window.TEN_CLASS=TEN_CLASS; window.tenClassOf=tenClassOf; window.catToWx=catToWx; }

/* ---------- 四柱宫位，身体，人事总表（顶层设计）----------
 * 消费方（事业六亲、性格脏腑等）一律读本真源，严禁另建同义表。
 * 依据：
 *  身体，四柱分治通行体系（命理医学）：年柱=头部（肩以上：脑神经、眼目、面、耳鼻齿舌、毛发）、
 *    月柱=胸部（肩至腰：肺、心、上焦）、日柱=腹部（腰、脐、小肠、消化，支含肾、大肠、膀胱、泌尿）、
 *    时柱=下肢（胯、腿、膝、踝、足、精血）。干支分治：天干主该段上部表浅（十干体外歌
 *    “甲头乙项丙肩求，丁心戊肋己属腹，庚是脐轮辛为股，壬是胫部癸为足”）、
 *    地支主该段下部深部（地支类象“子膀胱水道耳…戌命门腿踝足，亥水为头及肾囊”）。
 *  人事，六亲宫位体系事业化：年=祖辈父母宫（长辈根基人脉）、月=父母兄弟宫（同辈互动合作）、
 *    日=自身夫妻宫（自身+亲密搭档深度合作）、时=子女宫（晚辈传承下属）。
 */
const PILLAR_BODY = {
  年柱:{区域:'肩部以上', 天干:'头、面、脑、发、耳、鼻、齿', 地支:'颈项、咽喉、肩部'},
  月柱:{区域:'肩至腰（胸背）', 天干:'胸、背、上肢、上焦', 地支:'心肺、肝胆、肋'},
  日柱:{区域:'腰至胯（腹腰）', 天干:'腹、胃、肠', 地支:'肾、膀胱、大肠、小肠、生殖、泌尿'},
  时柱:{区域:'腰以下（下肢）', 天干:'胯、腿、膝、胫', 地支:'踝、足、下肢筋骨、精血'}
};
/* ============ 顶层，干支字去重列举（全局唯一，各模块统一调用） ============
 * 背景：命局四柱若天干、地支多柱同字（如四柱皆癸、皆亥），逐字罗列"癸癸癸癸"既冗长又易混。
 * 约定：凡"列举见哪些干支字"的文案（命局天干、地支、某十神透干字形等）统一经本函数去重，
 *      保留各字首次出现顺序、重复字只显一次（如 癸癸癸癸→癸，亥亥亥戌→亥戌）。
 * 注意：四柱表格、逐柱单元格（须保留每柱原样）不应用本函数。
 * 用法：dedupChars(['癸','癸','癸','癸']) → '癸'；也可传字符串 dedupChars('癸癸癸壬') → '癸壬'。 */
function dedupChars(list){
  if(typeof list === 'string') list = list.split('');
  const seen = new Set(), out = [];
  for(const x of list){ if(!x || x === '') continue; if(seen.has(x)) continue; seen.add(x); out.push(x); }
  return out.join('');
}
/* 接口真源（规格档 bazi-requirements-spec 列为唯一真源，消费方只读）：当前无消费方，
   留作接口契约与后续接线，勿按死代码删。 */
const PILLAR_CAREER = {
  年柱:'长辈、根基、人脉资源',
  月柱:'同辈、互动、合作',
  日柱:'自身、亲密搭档、深度合作',
  时柱:'晚辈、传承、下属'
};
/* 五行脏腑→柱位分野（供性格脏腑倾向挂柱位；与 PILLAR_BODY 同一体系）。
 * 土之脾不笼统定位于"月柱腹上"，脾由月干戊己土所主（天干主上表浅）、部位偏胸肋上腹，
 * 腹部胃肠系统由日柱统领（见需求表 1.3.1 分野考证）。 */
const WX_PILLAR_ZANG = {
  木:'肝胆分野在月柱肋下',
  火:'心分野在月柱胸膈、小肠在日柱腰腹',
  土:'脾分野看月干戊己土、胃分野在日柱腰腹',
  金:'肺分野在月柱胸膈、大肠在日柱下腹',
  水:'肾与膀胱分野在日柱下腹'
};

/* ---------- 脏腑特性养护总表 ZANG_CARE（脏腑→养护方向唯一真源，供健康卡脏腑旺衰挂养护建议）
 * 传统医学侧重各异：肝宜疏、心宜清、脾宜健、肺宜润、肾宜补，不能一概"旺清养、弱培补"千篇一律。
 * 每脏腑三态：[旺, 弱, 平]；字段值不含全角括号。 */
const ZANG_CARE = {
  '肝':['肝气偏旺，宜疏肝理气、畅达情志防郁化','肝血不足，宜养肝补血、濡筋明目','肝气平和，宜疏调守中'],
  '胆':['胆气偏旺，宜清胆泄热、利胆舒畅','胆气不足，宜养胆宁神、勿多虑','胆气平和，宜畅达少阳'],
  '心':['心火易亢，宜清泻心火、宁心安神','心血不足，宜养心安神、调摄情志','心气平和，宜养神敛心'],
  '小肠':['小肠火偏旺，宜清利小肠、导火下行','小肠气弱，宜温养小肠、助泌别','小肠气平，宜和调泌别'],
  '脾':['脾气壅，宜健脾化湿、和胃消滞','脾气虚弱，宜健脾益气、培补中州','脾气平和，宜养中气'],
  '胃':['胃气偏亢，宜和胃降逆、消导滞','胃气不足，宜养胃生津、助运化','胃气平和，宜和胃养中'],
  '命门':['命门火旺，宜引火归元、防相火妄动','命门火衰，宜温补命门、培元','命门平和，宜守元温养'],
  '肺':['肺金气燥，宜清肺润燥、肃降理气','肺气不足，宜补肺益气、润养','肺气平和，宜养肺肃降'],
  '大肠':['大肠气燥，宜润肠通便、理气','大肠虚寒，宜温养大肠、助传导','大肠气平，宜理肠传导'],
  '肾':['肾气偏亢，宜平补肾阴、防相火妄动','肾气不足，宜补肾固本、培元化气','肾气平和，宜固肾藏精'],
  '膀胱':['膀胱气滞，宜通利膀胱、化气行水','膀胱气弱，宜温固膀胱、助气化','膀胱气平，宜和调水道'],
  '水道':['水道气滞，宜通利水道','水道不固，宜固摄水道','水道气平，宜畅调水道'],
  '经络':['经络气滞，宜通络活血','经络失养，宜滋养经络','经络气平，宜通和脉络'],
  '脊':['脊气受动，宜护脊养肾','脊骨失养，宜补肾强脊','脊之平和，宜养脊固肾'],
  '膈':['膈气受制，宜宽膈和中','膈气不足，宜养膈和中','膈气平和，宜宽中和膈'],
  '筋脉':['筋脉气强，宜柔筋养血','筋脉失濡，宜养肝濡筋','筋脉平和，宜柔养筋脉']
};

/* ---------- 干支对应脏腑总表 GAN_ZANG / ZHI_ZANG（干支→脏腑唯一真源，禁另建同义表）----------
 * 天干，《针灸大全·十二经纳天干歌》：甲胆乙肝丙小肠，丁心戊胃己脾乡，庚属大肠辛属肺，壬属膀胱癸肾脏；
 *   三焦亦向壬中寄，包络同归入癸方（另有《针灸逢源》"三焦归丙、包络归丁"之异说，此处取主流旧云）。
 * 地支，《十二地支人体类象歌诀》：子属膀胱水道耳，丑为胞肚及脾乡，寅胆发脉并两手，卯木十指内肝方，
 *   辰土为皮肩胸类，巳面齿咽下尻肛，午火精神司眼目，未土胃脘隔脊梁，申金大肠经络肺，酉中精血小肠藏，
 *   戌胃命门腿踝足，亥水为头及肾囊；脏器名兼采藏干所属（辰藏戊土主胃、巳午藏火主心、未藏己土主脾、
 *   酉藏辛金主肺、戌藏戊土主胃）。字段值不含全角括号（消费方拼外层括号时防嵌套）。
 */
const GAN_ZANG = {
  甲:'胆', 乙:'肝', 丙:'小肠', 丁:'心', 戊:'胃', 己:'脾',
  庚:'大肠', 辛:'肺', 壬:'膀胱、三焦', 癸:'肾、心包络'
};
const ZHI_ZANG = {
  子:'膀胱、水道、耳', 丑:'脾、胞肚、腹肌', 寅:'胆、筋脉、两手', 卯:'肝、十指、神经',
  辰:'胃、皮肤、肩胸', 巳:'心、面、齿、咽、肛门', 午:'心、眼目、精神', 未:'胃、脾、脊梁、膈膜',
  申:'大肠、肺、经络', 酉:'肺、精血、小肠', 戌:'命门、胃、腹肌、腿踝足', 亥:'肾、头、生殖泌尿'
};

/* ---------- 五行关系总表 WX_FIVE（唯一真源，全站五行对应统一调用，禁另建同义表）----------
 * 每五行 20 维对应（含四隅方位）。依据：《素问·阴阳应象大论》五方、五色、五味、五脏、五体、五志、五液、
 * 《洪范》五事、河图洛书五数、五音角徵宫商羽、五常仁义礼智信；五经配五行取通行说（木《乐》火《礼》土《诗》金《书》水《易》）。
 * 四隅方位按后天八卦：东北艮土、东南巽木、西南坤土、西北乾金（正位：东木南火西金北水，中央土）。
 */
const WX_FIVE = {
  木:{ 方:'东', 四隅:'东南（巽）', 色:'青', 季:'春', 兽:'青龙', 音:'角', 数:'3、8', 味:'酸', 常:'仁', 经:'《乐》', 事:'貌', 脏:'肝', 腑:'胆', 体:'筋', 志:'怒', 恶:'风', 液:'泪', 劳:'久行伤筋', 指:'食指', 官:'目' },
  火:{ 方:'南', 四隅:'—', 色:'赤', 季:'夏', 兽:'朱雀', 音:'徵', 数:'2、7', 味:'苦', 常:'礼', 经:'《礼》', 事:'视', 脏:'心', 腑:'小肠', 体:'脉', 志:'喜', 恶:'热', 液:'汗', 劳:'久视伤血', 指:'中指', 官:'舌' },
  土:{ 方:'中', 四隅:'东北（艮）、西南（坤）', 色:'黄', 季:'长夏', 兽:'黄龙', 音:'宫', 数:'5、10', 味:'甘', 常:'信', 经:'《诗》', 事:'思', 脏:'脾', 腑:'胃', 体:'肉', 志:'思', 恶:'湿', 液:'涎', 劳:'久坐伤肉', 指:'大拇指', 官:'口' },
  金:{ 方:'西', 四隅:'西北（乾）', 色:'白', 季:'秋', 兽:'白虎', 音:'商', 数:'4、9', 味:'辛', 常:'义', 经:'《书》', 事:'言', 脏:'肺', 腑:'大肠', 体:'皮毛', 志:'悲', 恶:'燥', 液:'涕', 劳:'久卧伤气', 指:'无名指', 官:'鼻' },
  水:{ 方:'北', 四隅:'—', 色:'黑', 季:'冬', 兽:'玄武', 音:'羽', 数:'1、6', 味:'咸', 常:'智', 经:'《易》', 事:'听', 脏:'肾', 腑:'膀胱', 体:'骨', 志:'恐', 恶:'寒', 液:'唾', 劳:'久立伤骨', 指:'小指', 官:'耳' }
};
/* 四隅方位 → 五行（后天八卦，供方位五行判定：东北艮土、东南巽木、西南坤土、西北乾金） */
/* 接口真源（同上）：当前无消费方。 */
const WX_CORNER = { '东北':'土','东南':'木','西南':'土','西北':'金' };

/* ---------- 四柱多维对应总表 PILLAR_MAP（统一调用）----------
 * 把四柱各维度的“一一对应”关系收编于此，消费方（四卡、神煞落宫、运势等）一律读本表，
 * 严禁在消费方另建同义映射。各维度依据：
 *  六亲宫位，《三命通会》宫位论：年上祖上、月上父母兄弟、日上自身妻财、时上子女。
 *  人生阶段，通行四柱管岁（约数）：年 1-16 童少年、月 17-32 青年、日 33-48 中年、时 49 后晚年。
 *  四柱之喻，经典“年为根、月为苗、日为花、时为果”。
 *  神煞落宫，与项目 PILLAR_MARRY_NOTE 同口径（年=早年家门祖上、月=青年环境父母 /
 *    日=自身夫妻宫、时=晚运情缘子女）。
 *  社会圈层、身心层次、财富阶段、环境远近，由六亲宫位体系事业化、生活化推演（不另设依据）。
 *  约定：字段值一律不含全角括号（消费方常拼入外层括号，嵌套会违规，见本文件顶部文案编码约定）；
 *    解释性内容（祖父母外祖父母、日支为夫妻宫、正缘等）入本注释，不入字段值。
 */
const PILLAR_MAP = {
  年柱:{
    六亲宫位:'祖辈宫', /* 祖辈宫（祖父母、外祖父母） */
    人生阶段:'早年（1-16 岁，童少年）',
    四柱之喻:'根（根基、祖上）',
    神煞落宫:'早年家门、祖上根基',
    社会圈层:'长辈、权威、祖荫',
    身心层次:'先天禀赋、精神根基',
    财富阶段:'祖业、遗产',
    环境远近:'远（社会背景、出生根基）'
  },
  月柱:{
    六亲宫位:'父母宫、兄弟宫',
    人生阶段:'青年（17-32 岁）',
    四柱之喻:'苗（月令提纲、生长环境）',
    神煞落宫:'青年环境、父母教养',
    社会圈层:'同辈、朋友、同僚',
    身心层次:'气质教养、情绪底色',
    财富阶段:'青年置业',
    环境远近:'中（社交圈、职场）'
  },
  日柱:{
    六亲宫位:'自身宫、夫妻宫', /* 自身宫（日支为夫妻宫） */
    人生阶段:'中年（33-48 岁）',
    四柱之喻:'花（自身、夫妻）',
    神煞落宫:'自身、夫妻宫、正缘',
    社会圈层:'核心圈（配偶、密友、贴身搭档）',
    身心层次:'本我心性、内在',
    财富阶段:'中年成业',
    环境远近:'近（家庭核心、自我）'
  },
  时柱:{
    六亲宫位:'子女宫',
    人生阶段:'晚年（49 岁后）',
    四柱之喻:'果（归宿、子女、晚景）',
    神煞落宫:'晚运、情缘、子女',
    社会圈层:'晚辈、下属、门生',
    身心层次:'归宿、晚景心性',
    财富阶段:'晚年守成、传家',
    环境远近:'未来（晚景、传承）'
  }
};
if(typeof window!=='undefined'){ window.PILLAR_BODY=PILLAR_BODY; window.PILLAR_CAREER=PILLAR_CAREER; window.WX_PILLAR_ZANG=WX_PILLAR_ZANG; window.PILLAR_MAP=PILLAR_MAP; window.WX_FIVE=WX_FIVE; window.WX_CORNER=WX_CORNER; window.GAN_ZANG=GAN_ZANG; window.ZHI_ZANG=ZHI_ZANG; window.ZANG_CARE=ZANG_CARE; }
const GAN = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
const ZHI_ORDER = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
const YANG = ['甲','丙','戊','庚','壬','子','寅','辰','午','申','戌']; // 阳干+阳支
/* ---------- 阴阳论命 顶层真源：十干象 + 四象五行阴阳 ----------
 * 消费约定：阴阳总纲折叠块、性格卡十干性情、有情无情视角（十神阴阳）统一读本表；
 *   阳、阴判定一律用 YANG 表（上方），禁另建同义表。
 * 依据：《滴天髓·天干论》（十干象与性情）、任铁樵注"阴阳本乎太极，五行播于四时"（四象五行）。
 */
const GAN_NATURE = {
  '甲':{yy:'阳',xiang:'参天大树',xing:'仁厚正直、有进取心',src:'《滴天髓·天干论》'},
  '乙':{yy:'阴',xiang:'花草藤萝',xing:'柔韧细腻、善谋多虑',src:'《滴天髓·天干论》'},
  '丙':{yy:'阳',xiang:'太阳之火',xing:'热情礼敬、光明磊落',src:'《滴天髓·天干论》'},
  '丁':{yy:'阴',xiang:'灯烛星火',xing:'心思细腻、注重细节',src:'《滴天髓·天干论》'},
  '戊':{yy:'阳',xiang:'高山厚土',xing:'厚重诚信、包容稳重',src:'《滴天髓·天干论》'},
  '己':{yy:'阴',xiang:'田园湿土',xing:'温顺细心、务实多思',src:'《滴天髓·天干论》'},
  '庚':{yy:'阳',xiang:'刀剑顽金',xing:'刚毅果断、重义守信',src:'《滴天髓·天干论》'},
  '辛':{yy:'阴',xiang:'珠玉细金',xing:'精致冷静、重情善感',src:'《滴天髓·天干论》'},
  '壬':{yy:'阳',xiang:'江河大水',xing:'灵动智慧、善变多谋',src:'《滴天髓·天干论》'},
  '癸':{yy:'阴',xiang:'雨露之水',xing:'温柔内敛、感知敏锐',src:'《滴天髓·天干论》'}
};
/* 接口真源（同上，规格档明列）：当前无消费方。 */
const WX_SIXIANG = {
  木:'少阳（阳之始、阴消阳长）',火:'太阳（阳极）',土:'中和（阴阳交会、承载万物）',
  金:'少阴（阴之始、阳消阴长）',水:'太阴（阴极）'
};
function zhiOpp(z){ const i=ZHI_ORDER.indexOf(z); return ZHI_ORDER[(i+6)%12]; }

/* 公历闰年、月长、真太阳时校正由全站共享库 assets/xuanji-lib.js 提供，全站唯一真源 */

/* ---------- 时辰 ---------- */
const ZHI_HOUR = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];

/* ---------- 五鼠遁：日上起时 ---------- */
const WUSHU = {甲:0,乙:2,丙:4,丁:6,戊:8,己:0,庚:2,辛:4,壬:6,癸:8};
function wuShuDun(dayGan, zhiIdx){
  const g = (WUSHU[dayGan] + zhiIdx) % 10;
  return GAN[g] + ZHI_HOUR[zhiIdx];
}

/* ---------- 早晚子时修正 ----------
   入参 (y,m,d,h,mi) 为真太阳时刻（装配序：夏令折算、太阳时校正在前，本函数居后判定）。
   子时范围为 23:00–01:00，日柱归属两派只在 23 点一侧分歧：
     晚子时(late，子初换日)：23:00–24:00 归次日，日柱、时柱均按次日日干遁。
     早子时(early，子正换日)：23:00–24:00 归当日，时柱按当日日干遁子。
   00:00–01:00 两派日柱同为当日（该子时起于前夜 23 点、归于本日），故 00 时段不做任何改写；
   23 时段的改写只定日柱归属，钟面改写成次日子时以便历法引擎按次日子时取柱，
   此改写即本函数内完成，其后钟面校正完毕。 */
function adjustZiShi(y,m,d,h,mi,mode){
  if(h===23){
    if(mode==='late'){
      const solar = Solar.fromYmd(y,m,d).nextDay(1);
      return {y:solar.getYear(), m:solar.getMonth(), d:solar.getDay(), h:0, mi,
              note:'晚子时：23时后归次日，日柱按时干遁'};
    }
    /* early：23:00–24:00 仍归当日，日柱不变、时柱按当日子时 */
    return {y,m,d,h:23,mi, note:'早子时：23时仍归当日，日柱不变'};
  }
  return {y,m,d,h,mi, note:''};
}

/* ---------- 十二长生（日干在某地支的状态）---------- */
const CHANGSHENG = ['长生','沐浴','冠带','临官','帝旺','衰','病','死','墓','绝','胎','养'];
/* 十二长生（阳干顺行、阴干逆行，阴干长生为次等根，流派依《渊海子平》）。
   土行长生之位两派并列：
     火土同宫派（子平主流，本站默认）戊随丙长生在寅、己随丁长生在酉，土与火同生旺库；
     水土同宫派（土随壬水，长生在申）戊随壬长生在申、己随癸长生在卯，土与水同生旺库。
   两派之争只在土之生旺库，其余八干两派全同。 */
const CS_START = {甲:'亥',乙:'午',丙:'寅',丁:'酉',戊:'寅',己:'酉',庚:'巳',辛:'子',壬:'申',癸:'卯'};
const CS_START_SHUI = {甲:'亥',乙:'午',丙:'寅',丁:'酉',戊:'申',己:'卯',庚:'巳',辛:'子',壬:'申',癸:'卯'};
const CS_SECT = {1:'火土同宫', 2:'水土同宫'};
function changShengSectOf(){
  const st=(typeof window!=='undefined')?window.changShengSect:null;
  return (2===st)?2:1;
}
function changShengSectName(sect){ return CS_SECT[sect]||CS_SECT[1]; }
/* 帝旺之支：十二长生阳顺阴逆，自长生位行四位即帝旺，土行随长生流派取火土同宫或水土同宫。
   旺衰强根之刃据此取支，不取格局层禄前一辰之刃支，两处各论其事。 */
function diWangZhiOf(gan){
  const si = ZHI_ORDER.indexOf(csStartOf(gan));
  if(si<0) return '';
  return YANG.indexOf(gan)>=0 ? ZHI_ORDER[(si+4)%12] : ZHI_ORDER[(si-4+12)%12];
}
function csStartOf(gan){
  return (2===changShengSectOf()) ? CS_START_SHUI[gan] : CS_START[gan];
}
function getChangSheng(gan, zhi){
  const start = csStartOf(gan);
  const si = ZHI_ORDER.indexOf(start), zi = ZHI_ORDER.indexOf(zhi);
  if(si<0||zi<0) return '';
  const yang = YANG.indexOf(gan) >= 0;
  const idx = yang ? (zi - si + 12) % 12 : (si - zi + 12) % 12;
  return CHANGSHENG[idx];
}

/* ---------- 空亡（旬空）---------- */
const KONG = [['戌','亥'],['申','酉'],['午','未'],['辰','巳'],['寅','卯'],['子','丑']];
function kongWang(gz){
  const g = GAN.indexOf(gz[0]), z = ZHI_ORDER.indexOf(gz[1]);
  if(g<0||z<0) return [];
  let n1 = ((g+1)*6 - (z+1)*5) % 60; if(n1<=0) n1+=60;
  return KONG[Math.floor((n1-1)/10)];
}

/* ============================================================
   四柱神煞引擎
   ============================================================ */
/* 天乙贵人取支，历代有两派并存，本站并列同出。
 * 三命通会派（甲戊庚牛羊、乙己鼠猴乡、丙丁猪鸡位、壬癸兔蛇藏、六辛逢马虎）：甲戊庚丑未、乙己子申、丙丁亥酉、辛寅午、壬癸卯巳。
 *   依据：《三命通会·卷三·论天乙贵人》"如此则甲戊庚牛羊六辛逢马虎明矣"。
 * 玉匣记周易卦派（甲戊兼牛羊、乙己鼠猴乡、丙丁猪鸡位、壬癸兔蛇藏、庚辛逢虎马）：甲戊丑未、庚辛寅午，余干同前派。
 *   依据：《玉匣记》贵人月份方位歌"甲戊兼牛羊、乙己鼠猴乡、丙丁猪鸡位、壬癸兔蛇藏、庚辛逢虎马，此是贵人方。凡占周易卦，用此贵人"。
 * 两派分歧只在庚字（前派庚取丑未、后派庚取寅午），其余九干两派一致。 */
const TIANYI = {甲:['丑','未'],乙:['子','申'],丙:['亥','酉'],丁:['亥','酉'],戊:['丑','未'],己:['子','申'],庚:['丑','未'],辛:['寅','午'],壬:['卯','巳'],癸:['卯','巳']};
const TIANYI_ALT = {甲:['丑','未'],乙:['子','申'],丙:['亥','酉'],丁:['亥','酉'],戊:['丑','未'],己:['子','申'],庚:['寅','午'],辛:['寅','午'],壬:['卯','巳'],癸:['卯','巳']};
const WENCHANG = {甲:'巳',乙:'午',丙:'申',丁:'酉',戊:'申',己:'酉',庚:'亥',辛:'子',壬:'寅',癸:'卯'};
/* 羊刃取法，历代有两派并存，本站并列同出。
 * 禄前一辰派（十干皆取禄之前一辰）：甲卯、乙辰、丙午、丁未、戊午、己未、庚酉、辛戌、壬子、癸丑。
 *   依据：《三车》云"羊言刚也，刃者取宰割之义……故羊刃常居禄前一辰"（《三命通会·卷三·论羊刃》）；
 *   阳者，阴阳之阳，刃者，刀刃之刃，即禄前一位，言旺越其分，故险（《三命通会·卷六·论阳刃》）；
 *   夫阳刃者……以禄前一位是也；如甲禄在寅，卯为阳刃（《渊海子平·论阳刃》）；
 *   甲禄到寅，卯为羊刃……癸禄子，丑为羊刃。禄前一位是也（《神峰通考·羊刃歌》，十干全表）；
 *   此派阴干所落之辰恰是冠带（乙辰、丁未、己未、辛戌、癸丑），非十二长生帝旺位。
 * 帝旺派（阴阳同取十二长生帝旺之支，阳顺阴逆）：甲卯、乙寅、丙午、丁巳、戊午、己巳、庚酉、辛申、壬子、癸亥。
 *   此派取值内部自洽：阴干五支恰是该干帝旺位，亦是该干劫财之干所居的禄位。
 *   未取到可追溯出处：《三命通会》"极盛之地，十干中正处"所举正位为甲卯、乙辰、丙午、丁未、庚酉、辛戌、壬子，
 *   与禄前一辰派同支，并不支持阴干取帝旺；《渊海子平》《神峰通考》通篇禄前一辰口径，无帝旺口径十干表。
 * 五阴干无刃说（甲丙戊庚壬五阳干有刃，乙丁己辛癸五阴干无刃，阴干以伤官与阳刃同祸论）：
 *   子平以甲丙戊庚壬五阳干有刃，乙丁己辛癸五阴干无刃（《三命通会·卷三·论羊刃》《卷六·论阳刃》）；
 *   甲丙戊庚壬五阳有刃，乙丁己辛癸五阴无刃，故名阳刃（《渊海子平·论阳刃》）。
 *   此说与禄前一辰派同取位而异议阴干立不立刃，不另成一套十干表。
 * 阳干三说一致（甲卯、丙午、戊午、庚酉、壬子），分歧只在阴干五干。 */
const YANGREN = {甲:'卯',乙:'寅',丙:'午',丁:'巳',戊:'午',己:'巳',庚:'酉',辛:'申',壬:'子',癸:'亥'};
const YANGREN_LUQIAN = {甲:'卯',乙:'辰',丙:'午',丁:'未',戊:'午',己:'未',庚:'酉',辛:'戌',壬:'子',癸:'丑'};
const LU = {甲:'寅',乙:'卯',丙:'巳',丁:'午',戊:'巳',己:'午',庚:'申',辛:'酉',壬:'亥',癸:'子'};
const TAIJI = {甲:['子','午'],乙:['子','午'],丙:['卯','酉'],丁:['卯','酉'],戊:['辰','戌','丑','未'],己:['辰','戌','丑','未'],庚:['寅','亥'],辛:['寅','亥'],壬:['巳','申'],癸:['巳','申']};
/* 福星贵人（《三命通会》甲丙相邀入虎乡歌）：甲丙见寅子、乙癸见卯丑、戊见申、己见未、丁见亥、
   庚见午、辛见巳、壬见辰。甲丙乙癸原本两见，此处各取其前一位，与查法"见其一即是"一致。 */
const FUXING = {甲:'寅',乙:'丑',丙:'子',丁:'亥',戊:'申',己:'未',庚:'午',辛:'巳',壬:'辰',癸:'卯'};
// 天厨贵人 = 食神之禄
function shiShenGan(dg){ const wx=WX_SHENG[GAN_WX[dg]]; for(const g of GAN){ if(GAN_WX[g]===wx && (YANG.indexOf(g)>=0)===(YANG.indexOf(dg)>=0)) return g; } return null; }
const TIANCHU = {}; GAN.forEach(g=>{ const sg=shiShenGan(g); if(sg) TIANCHU[g]=LU[sg]; });
// 顶层设计：用途句（geUse.xi/ji）在数据层编译一次成结构化十神类集与五行集，消费方直接读结构化字段，不解析句子文本。
// 解析规则：① 先剥离括号注释（如"身弱须兼用印比扶身"），只解析用途主句；② 动词前=施动、主题→加入；
// ③ 受益动词(生、护、配)后=目的→加入；④ 受害动词(夺、分、争、见、制、泄、克、刑、冲、害、破)后=受动对象→不加（方向相反，如"比劫夺财"的财不进忌神集）；
// ⑤ "无X则孤"类跳过（缺而可惜者方向相反）；⑥ 先剔除"伤官"再查"官"，防误入官杀。
function extractCats(str){
  const out=new Set();
  const add=(x)=>{ if(!x) return;
    const nx=x.replace(/伤官/g,'');
    if(/官|杀/.test(nx)) out.add('官杀');
    if(/印|枭/.test(x)) out.add('印星');
    if(/食|伤/.test(x)) out.add('食伤');
    if(/劫|比|刃/.test(x)) out.add('比劫');
    if(/财/.test(x)) out.add('财星'); };
  (str||'').replace(/[（(][^）)]*[）)]/g,'').split(/[、,，，]/).forEach(t=>{
    const tt=t.trim(); if(!tt||/^无/.test(tt)) return;
    const verb=tt.match(/[生护配制夺分争见泄克刑冲害破化驾伏合去解调]/);
    if(!verb){ add(tt); return; }
    const head=tt.slice(0,verb.index), tail=tt.slice(verb.index+1);
    if(head) add(head);
    else if(!/^[官杀印食伤劫比刃财]/.test(tail)) add(tail);
    if(/[生护配]/.test(tt)) add(tail);
  });
  return Array.from(out);
}
/* 飞刃 = 羊刃之冲，刃支随禄前一辰法取冲：甲酉、乙戌、丙子、丁丑、戊子、己丑、庚卯、辛辰、壬午、癸未。 */
const FEIREN = {}; GAN.forEach(g=> FEIREN[g]=zhiOpp(YANGREN_LUQIAN[g]));
/* 血刃取法（《三命通会》血刃歌诀，按日干起）：甲乙见午、丙丁见未、戊己见辰、庚辛见酉、壬癸见申。 */
const XUEREN={甲:'午',乙:'午',丙:'未',丁:'未',戊:'辰',己:'辰',庚:'酉',辛:'酉',壬:'申',癸:'申'};
// 十神类→五行派生。普通格用神类集按日主五行映射；外格 xi/ji 直接是五行名，取五行字符。
function structWxOf(cats, raw, dwx, isOuter){
  const set=new Set();
  if(isOuter){
    String(raw||'').replace(/[（(][^）)]*[）)]/g,'').split(/[、,，，]/).forEach(t=>{ const x=t.trim(); if('木火土金水'.indexOf(x)>=0) set.add(x); });
  } else {
    const CAT_WX={ '食伤':WX_SHENG[dwx], '财星':WX_KE[dwx], '官杀':keWxOfC(dwx), '印星':shengWxOfC(dwx), '比劫':dwx };
    (cats||[]).forEach(c=>{ const w=CAT_WX[c]; if(w) set.add(w); });
  }
  return Array.from(set);
}
function keWxOfC(dwx){ for(const w in WX_KE) if(WX_KE[w]===dwx) return w; return null; }
function shengWxOfC(dwx){ for(const w in WX_SHENG) if(WX_SHENG[w]===dwx) return w; return null; }
// 具体十神名→十神类，精确枚举表。消灭"伤官含官""劫财含财"类单字子串匹配
// （如 spouse.indexOf('官') 会把"伤官"误判为官杀）。标准十神名：比肩、劫财、食神、伤官、偏财、正财、七杀、正官、偏印、正印
function godClass(god){
  const T=(typeof TEN_CLASS!=='undefined')?TEN_CLASS:{'比肩':'比劫','劫财':'比劫','食神':'食伤','伤官':'食伤','偏财':'财星','正财':'财星','七杀':'官杀','正官':'官杀','偏印':'印星','正印':'印星'}; // 十神→类：统一引用顶层唯一真源 TEN_CLASS
  return T[god]||'';
}
// 地支关系文本统一为"类型字+宫位(支)"格式（如"冲年支(子)"），首字符即关系类型。
// relTypeOf 提取类型字，替代 xxx.indexOf('冲') 类任意位置子串匹配（依赖文本巧合，非结构保证）。
function relTypeOf(r){ const m=String(r||'').match(/^(冲|合|刑|害|破)/); return m?m[1]:''; }
const HONGYAN = {甲:'午',乙:'申',丙:'寅',丁:'未',戊:'辰',己:'辰',庚:'戌',辛:'酉',壬:'子',癸:'申'};
// 三合局
const JU = {水:['申','子','辰'],火:['寅','午','戌'],金:['巳','酉','丑'],木:['亥','卯','未']};
const JU_OF = {}; Object.keys(JU).forEach(k=>JU[k].forEach(z=>JU_OF[z]=k));
const YIMA={水:'寅',火:'申',金:'亥',木:'巳'};
const TAOHUA=XJ_SHENSHA.XIANCHI, HUAGAI=XJ_SHENSHA.HUAGAI, JIANGXING=XJ_SHENSHA.JIANGXING;
const JIESHA={水:'巳',火:'亥',金:'寅',木:'申'};
const ZAISHA={水:'午',火:'子',金:'卯',木:'酉'};
const WANGSHEN={水:'亥',火:'巳',金:'申',木:'寅'};
// 年支类
const FANG={寅:'巳',卯:'巳',辰:'巳',巳:'申',午:'申',未:'申',申:'亥',酉:'亥',戌:'亥',亥:'寅',子:'寅',丑:'寅'};
const FANG_GUA={寅:'丑',卯:'丑',辰:'丑',巳:'辰',午:'辰',未:'辰',申:'未',酉:'未',戌:'未',亥:'戌',子:'戌',丑:'戌'};
const HONGLUAN={子:'卯',丑:'寅',寅:'丑',卯:'子',辰:'亥',巳:'戌',午:'酉',未:'申',申:'未',酉:'午',戌:'巳',亥:'辰'};
const TIANXI={}; Object.keys(HONGLUAN).forEach(z=> TIANXI[z]=zhiOpp(HONGLUAN[z]));
const SANGMEN={}; ZHI_ORDER.forEach((z,i)=> SANGMEN[z]=ZHI_ORDER[(i+2)%12]);
const DIAOKE={}; ZHI_ORDER.forEach((z,i)=> DIAOKE[z]=ZHI_ORDER[(i+10)%12]);
/* 破碎煞（《三命通会·论破碎》：此煞三名吟呻、破碎、白衣）：子午卯酉见巳、寅申巳亥见酉、辰戌丑未见丑 */
const POSUI={}; ZHI_ORDER.forEach(z=> POSUI[z]= (['子','午','卯','酉'].indexOf(z)>=0)?'巳':(['寅','申','巳','亥'].indexOf(z)>=0)?'酉':'丑');
// 月德、天德（月柱）
const YUEDE_TG=XJ_SHENSHA.YUEDE_TG;
const YUEDE_HE={丙:'辛',壬:'丁',甲:'己',庚:'乙'};
const TIANDE=XJ_SHENSHA.TIANDE;
// 天德合（月支查，见参考歌诀）：寅壬、卯巳、辰丁、巳丙、午寅、未己、申戊、酉亥、戌辛、亥庚、子申、丑乙
const TIANDE_HE={寅:'壬',卯:'巳',辰:'丁',巳:'丙',午:'寅',未:'己',申:'戊',酉:'亥',戌:'辛',亥:'庚',子:'申',丑:'乙'};
// 披麻（年支后三位，即年支+9）：子酉、丑戌、寅亥、卯子、辰丑、巳寅、午卯、未辰、申巳、酉午、戌未、亥申
const PIMA={子:'酉',丑:'戌',寅:'亥',卯:'子',辰:'丑',巳:'寅',午:'卯',未:'辰',申:'巳',酉:'午',戌:'未',亥:'申'};
/* 官符（太岁前五辰）、病符（太岁后一辰）：与丧门（前二辰）、吊客（后二辰）同以当生太岁即年支立极。
   依据：《三命通会·卷三·总论诸神煞》官符煞取太岁前五辰、是日时遇之；病符煞取太岁后一辰、是犯者多疾病。 */
const GUANFU={}; ZHI_ORDER.forEach((z,i)=> GUANFU[z]=ZHI_ORDER[(i+5)%12]);
const BINGFU={}; ZHI_ORDER.forEach((z,i)=> BINGFU[z]=ZHI_ORDER[(i+11)%12]);
// 勾绞（《三命通会·卷三·论勾绞》：阳男阴女顺行，命前三辰为勾、后三辰为绞；阴男阳女逆行，勾绞互换。按年支或日支立极查四柱余支）
const GOU_JIAO_SHUN={}, GOU_JIAO_NI={};
ZHI_ORDER.forEach((b,i)=>{
  GOU_JIAO_SHUN[b]={勾煞:ZHI_ORDER[(i+3)%12], 绞煞:ZHI_ORDER[(i+9)%12]};
  GOU_JIAO_NI[b]={勾煞:ZHI_ORDER[(i+9)%12], 绞煞:ZHI_ORDER[(i+3)%12]};
});
// 元辰（又名大耗）：阳男阴女用 A，阴男阳女用 B，年支查余支
const YUAN_CHEN_A={子:'未',丑:'申',寅:'酉',卯:'戌',辰:'亥',巳:'子',午:'丑',未:'寅',申:'卯',酉:'辰',戌:'巳',亥:'午'};
const YUAN_CHEN_B={子:'巳',丑:'午',寅:'未',卯:'申',辰:'酉',巳:'戌',午:'亥',未:'子',申:'丑',酉:'寅',戌:'卯',亥:'辰'};
// 十灵日（查日柱）
const SHI_LING=['甲辰','乙亥','丙辰','丁酉','戊午','庚戌','庚寅','辛亥','壬寅','癸未'];
// 六秀日（查日柱）
const LIU_XIU=['丙午','丁未','戊子','戊午','己丑','己未'];
// 天转、地转（以月支分四季查日柱）
const TIAN_ZHUAN={春:'乙卯',夏:'丙午',秋:'辛酉',冬:'壬子'};
const DI_ZHUAN={春:'辛卯',夏:'戊午',秋:'癸酉',冬:'丙子'};
// 日柱专属
const KUI_GANG=['庚戌','庚辰','壬辰','戊戌'];
const JINSHEN=['乙丑','己巳','癸酉'];
// 进神、退神（查日柱）：气之方进与方退。退神四日与魁罡四日两见壬辰、戊戌，
// 刚中带退，古书两说并存，故两神同出、各记其义，参看不混。
const JIN_SHEN_RI=['甲子','甲午','己卯','己酉'];
const TUI_SHEN_RI=['壬辰','壬戌','戊辰','戊戌'];
// 外格杂格（日柱、时柱特殊格局，独立于正格八格与变格专旺、从、两气、化气）
// 全表：子平外格之主要者，凡命局符合即识别，供格局喜用行补充标注（不覆盖正格、变格取格）。
const ZAGE_DEF=[
  // pri=成格严格度（成格条件越苛刻、越贵，主格越优先）：三合、看全柱贵格高，仅日柱离散格低
  {n:'魁罡格', pri:10, c:BZ=>{ const day=BZ.gans[2]+BZ.zhis[2]; if(['庚戌','庚辰','壬辰','戊戌'].indexOf(day)<0) return false; const wx=GAN_WX[BZ.dayGan], cai=WX_KE[wx], guan=Object.keys(WX_KE).find(w=>WX_KE[w]===wx); const has=(arr)=>arr.some(g=>GAN_WX[g]===cai||GAN_WX[g]===guan)||BZ.zhis.some(z=>(HIDE[z]||[]).some(h=>GAN_WX[h]===cai||GAN_WX[h]===guan)); return !has(BZ.gans); }, xi:'印星、比劫', ji:'财星、官杀', yun:'喜身强运任之，忌财官显露、刑冲克破', note:'刚烈果决、掌权持重；喜身强、印比助；财官显露则不入此格。'},
  {n:'金神格', pri:10, d:['乙丑','己巳','癸酉'], xi:'火', ji:'水', yun:'行火乡最吉，水乡则凶', note:'刚毅武贵、性烈。'},
  {n:'壬骑龙背格', pri:20, c:BZ=>BZ.dayGan==='壬'&&(BZ.zhis[3]==='辰'||BZ.zhis.filter(z=>z==='辰').length>=2)&&BZ.zhis[1]!=='辰', xi:'比劫、印星', ji:'财星、官杀', yun:'喜寅辰拱合，忌戌亥冲破', note:'壬日见辰（辰多尤妙），龙背驼财官。'},
  {n:'六乙鼠贵格', pri:28, c:BZ=>BZ.dayGan==='乙'&&BZ.zhis[3]==='子'&&BZ.zhis.indexOf('午')<0, xi:'印星', ji:'官杀', yun:'贵在子，忌午冲丑绊', note:'乙日子时，鼠贵暗合申中庚官；喜子水清贵。'},
  {n:'日贵格', pri:8, d:['丁酉','丁亥','癸卯','癸巳'], xi:'比劫、印星', ji:'财星、官杀', yun:'喜贵人明现，忌空冲', note:'丁癸坐天乙贵人（酉亥卯巳），主贵气、得助。'},
  {n:'日德格', pri:8, d:['甲寅','丙辰','戊辰','庚辰','壬戌'], xi:'印星、比劫', ji:'财星、官杀', yun:'喜身强不犯刑冲', note:'五日坐德，性慈、逢凶化吉；喜身强、印助。'},
  // 井栏叉：庚日申子辰三合水局；时柱见丙丁火（天干）或巳午（地支）则破格（古籍时遇丙子乃偏官见巳午破格）。
  // 典籍改立细则（多方验证：《渊海子平》卷二内十八格原文"若是遇丙子，则是偏官；若时是申时，则是归禄格，
  // 而非井栏叉矣"；《三命通会》卷六"时遇丙子，为时上偏官，甲申为日禄归时，难成此格"，
  // 两典一致），井栏叉格自足成立（申子辰全、无寅午戌、无丙丁巳午）后，还须排除两种"改立"时柱：
  //   ① 时支申（庚日申时＝日禄归时）→ 归禄格，非井栏叉（本表另立"归禄格"条接手判定）；
  //   ② 时柱丙子（天干丙火透）→ 时上偏官（丙丁破格之特例，丙丁时干已拦，天然排除，注文明示）；
  // 《三命通会》另有"时遇子申，其福减半"之说：时逢子或申虽不减为它格（子时仍是井栏叉、申时改归禄），
  // 然福气不全，故评分层（zeri-zaoming）对时支子、申者另设"福减半"减分条，识别与量值两层分开。
  {n:'井栏叉格', pri:40, c:BZ=>BZ.dayGan==='庚'&&['申','子','辰'].every(z=>BZ.zhis.indexOf(z)>=0)&&!['寅','午','戌'].some(z=>BZ.zhis.indexOf(z)>=0)&&!['丙','丁'].includes(BZ.gans[3])&&!['巳','午'].includes(BZ.zhis[3])&&BZ.zhis[3]!=='申'&&!(BZ.gans[3]==='丙'&&BZ.zhis[3]==='子'), xi:'金、水', ji:'火', yun:'喜水局纯，忌冲坏', note:'庚日申子辰三合水局（井栏叉），冲出寅中丙火；时柱见丙丁火或巳午地支则破格；时支申为日禄归时（归禄格）、时柱丙子为时上偏官，皆改立它格而非井栏叉（《渊海子平》《三命通会》同此说）；时遇子申其福减半。'},
  // 归禄格（日禄归时）：庚日申时（申为庚禄），古法专指（《渊海子平》井栏叉条"若时是申时，则是归禄格"）。
  // pri 取 12（日柱自坐禄位即得，条件与魁罡、日德同量级；远苛于三合局全之井栏叉 40）。
  {n:'归禄格', pri:12, c:BZ=>BZ.dayGan==='庚'&&BZ.zhis[3]==='申', xi:'印星、比劫', ji:'财星、官杀', yun:'喜禄旺身强，忌刑冲破禄', note:'庚日申时，日禄归时（归禄格）；《渊海子平》井栏叉条明言"若时是申时，则是归禄格，而非井栏叉矣"。'},
  {n:'丑遥巳格', pri:20, c:BZ=>BZ.dayGan==='辛'&&(BZ.zhis[3]==='丑'||BZ.zhis.filter(z=>z==='丑').length>=2)&&BZ.zhis[1]!=='丑'&&BZ.zhis.indexOf('子')<0&&BZ.zhis.indexOf('巳')<0, xi:'官杀、比劫', ji:'印星', yun:'丑多遥巳为用', note:'辛日见丑，遥合巳中丙官；喜丑多无子绊。'},
  {n:'子遥巳格', pri:20, c:BZ=>BZ.dayGan==='甲'&&(BZ.zhis[3]==='子'||BZ.zhis.filter(z=>z==='子').length>=2)&&BZ.zhis[1]!=='子'&&BZ.zhis.indexOf('丑')<0&&BZ.zhis.indexOf('巳')<0, xi:'食伤、财星', ji:'官杀', yun:'忌巳填实', note:'甲日见子，遥合巳中丙戊；喜子多无丑绊。'},
  {n:'财官双美格', pri:8, d:['壬午','癸巳'], xi:'比劫、印星', ji:'食伤', yun:'财官同宫，喜旺忌破', note:'日坐财官（壬午、癸巳），财官双美。'},
  {n:'飞天禄马格', pri:20, d:['庚子','壬子','辛亥','癸亥'], xi:'比劫、印星', ji:'财星、官杀', yun:'喜冲，忌实忌合', note:'庚壬辛亥癸坐子亥，冲出巳中丙戊官杀（飞天禄马）；喜局中无子绊。'},
  {n:'六阴朝阳格', pri:20, c:BZ=>BZ.dayGan==='辛'&&BZ.zhis[3]==='子', xi:'食伤', ji:'官杀', yun:'朝阳喜清，忌午冲丑绊', note:'辛日子时（戊子时），朝阳（巳中丙官）；喜水局清。'},
  {n:'六甲趋乾格', pri:20, c:BZ=>BZ.dayGan==='甲'&&(BZ.zhis[3]==='亥'||BZ.zhis.filter(z=>z==='亥').length>=2)&&BZ.zhis[1]!=='亥', xi:'印星', ji:'食伤', yun:'亥为天门，喜润忌刑冲', note:'甲日见亥（亥为乾），趋乾得贵。'},
  {n:'六壬趋艮格', pri:20, c:BZ=>BZ.dayGan==='壬'&&(BZ.zhis[3]==='寅'||BZ.zhis.filter(z=>z==='寅').length>=2)&&BZ.zhis[1]!=='寅'&&BZ.zhis.indexOf('申')<0&&BZ.zhis.indexOf('巳')<0, xi:'食伤', ji:'印星', yun:'寅为艮山，喜木生忌申', note:'壬日见寅（寅为艮），趋艮得禄；寅逢申冲、巳刑则格破。'},
  {n:'勾陈得位格', pri:20, c:BZ=>BZ.dayGan==='戊'&&['寅','卯','辰'].indexOf(BZ.zhis[2])>=0&&['寅','卯','辰'].indexOf(BZ.zhis[1])<0, xi:'官杀', ji:'比劫', yun:'土得位喜木疏', note:'戊日坐寅卯辰（勾陈得位），土临东方得用。'},
  {n:'玄武当权格', pri:32, c:BZ=>['壬','癸'].indexOf(BZ.dayGan)>=0&&['申','子','辰'].every(z=>BZ.zhis.indexOf(z)>=0), xi:'水', ji:'土', yun:'水得位喜纯忌壅', note:'壬癸日得申子辰水局（玄武当权），润下得势。'}
];
const SHI_E_BAI=['甲辰','乙巳','丙申','丁亥','戊戌','己丑','庚辰','辛巳','壬申','癸亥'];
const BA_ZHUAN=['甲寅','乙卯','丁未','己未','庚申','辛酉','癸丑'];
const JIU_CHOU=['戊子','戊午','壬子','壬午','乙卯','乙酉','辛卯','辛酉'];
const GU_LUAN=['乙巳','丁巳','辛亥','戊申','壬寅','戊午','壬子','丙午'];
const YIN_CHA_YANG=['丙子','丁丑','戊寅','辛卯','壬辰','癸巳','丙午','丁未','戊申','辛酉','壬戌','癸亥'];
function seasonOf(mz){ if('寅卯辰'.indexOf(mz)>=0)return'春'; if('巳午未'.indexOf(mz)>=0)return'夏'; if('申酉戌'.indexOf(mz)>=0)return'秋'; return'冬'; }
const SI_FEI={春:['庚申','辛酉'],夏:['壬子','癸亥'],秋:['甲寅','乙卯'],冬:['丙午','丁巳']};
const TIAN_SHE=XJ_SHENSHA.TIAN_SHE;
/* 三奇贵人：甲戊庚、乙丙丁、壬癸辛三组，须按“年、月、日”柱序顺布（次序不可乱、不可隔位到时柱）。
   gans 传四柱天干数组 [年,月,日,时]，仅取前三柱按序匹配。 */
function isSanQi(gans){
  const ymd=(gans||[]).slice(0,3);           // 年月日三柱（顺布口径）
  const trips=[['甲','戊','庚'],['乙','丙','丁'],['壬','癸','辛']];
  for(const t of trips){ if(t[0]===ymd[0]&&t[1]===ymd[1]&&t[2]===ymd[2]) return true; }
  return false;
}
/* ---------- 神煞辅助 ---------- */
// 正印（生我同性）天干
function zhengYinGan(dg){ const myWx=GAN_WX[dg]; const shengWx=Object.keys(WX_SHENG).find(w=>WX_SHENG[w]===myWx);
  for(const g of GAN){ if(GAN_WX[g]===shengWx && (YANG.indexOf(g)>=0)===(YANG.indexOf(dg)>=0)) return g; } return null; }
// 六合对照
const LIUHE = {子:'丑',丑:'子',寅:'亥',亥:'寅',卯:'戌',戌:'卯',辰:'酉',酉:'辰',巳:'申',申:'巳',午:'未',未:'午'};
// 流霞（日干）：甲酉乙戌丙未丁申戊巳己午庚辰辛卯壬亥癸寅
const LIUXIA = {甲:'酉',乙:'戌',丙:'未',丁:'申',戊:'巳',己:'午',庚:'辰',辛:'卯',壬:'亥',癸:'寅'};
// 金舆（日干）：甲辰乙巳丙未丁申戊辰己巳庚戌辛亥壬丑癸寅
const JINYU = {甲:'辰',乙:'巳',丙:'未',丁:'申',戊:'辰',己:'巳',庚:'戌',辛:'亥',壬:'丑',癸:'寅'};
// 天医（月支后一位）：寅丑、卯寅…午巳…
function tianYiZhiOf(mz){ const i=ZHI_ORDER.indexOf(mz); return i<0?'':ZHI_ORDER[(i+11)%12]; }
// 德秀贵人：月支三合局五行之天干透出
function hasDexiu(gans, mz){ const juWx=JU_OF[mz]; if(!juWx) return false;
  const tg={木:['甲','乙'],火:['丙','丁'],土:['戊','己'],金:['庚','辛'],水:['壬','癸']}[juWx];
  return (gans||[]).some(g=>tg.includes(g)); }
/* 计算某柱神煞。col={gz,z,lbl,isDay,isMonth,isYear,isTime,gan}; ctx={dayGan,monthGan,yearZ,monthZ,dayZ,gans}
   opts.axisGan='day'|'year'：干类神煞以日干、年干为基准；opts.axisZhi='year'|'day'：部分支类神煞以年支、日支为基准；
   opts.tldw='diZhi'|'naYin'：天罗地网用地支查法、纳音查法。默认保持原行为。 */
function pillarSha(col, ctx, opts){
  opts = opts || {};
  const z=col.z, dg=ctx.dayGan, yz=ctx.yearZ, dz=ctx.dayZ, mz=ctx.monthZ, mg=ctx.monthGan;
  const yg=ctx.gans[0];
  const axisGan = opts.axisGan || 'day';
  const axisZhi = opts.axisZhi || 'year';
  const tldw = opts.tldw || 'diZhi';
  const refGan = axisGan==='year' ? yg : dg;
  const refZhi = axisZhi==='day' ? dz : yz;
  const out=[];
  // 干类神煞（按 axisGan 取日干或年干）
  if((TIANYI[refGan]||[]).includes(z)) out.push('天乙贵人');
  if((TIANYI_ALT[refGan]||[]).includes(z) && !(TIANYI[refGan]||[]).includes(z)) out.push('天乙贵人（另派）');
  if(WENCHANG[refGan]===z) out.push('文昌贵人');
  if(YANGREN_LUQIAN[refGan]===z) out.push('羊刃');
  if(YANGREN[refGan]===z && YANGREN[refGan]!==YANGREN_LUQIAN[refGan]) out.push('羊刃（帝旺位）');
  if(LU[refGan]===z) out.push('禄神');
  if((TAIJI[refGan]||[]).includes(z)) out.push('太极贵人');
  if(FUXING[refGan]===z) out.push('福星贵人');
  if(TIANCHU[refGan]===z) out.push('天厨贵人');
  if(FEIREN[refGan]===z) out.push('飞刃');
  if(HONGYAN[refGan]===z) out.push('红艳煞');
  if(LIUXIA[refGan]===z) out.push('流霞');
  if(csStartOf(refGan)===z) out.push('学堂');                             // 长生位，随土行两派而移
  { const sg=shiShenGan(refGan); if(sg && LU[sg]===z) out.push('词馆'); } // 食神之禄
  { const zy=zhengYinGan(refGan); if(zy && LU[zy]===z) out.push('国印贵人'); }
  if(JINYU[refGan]===z) out.push('金舆');
  if(z===XUEREN[refGan]) out.push('血刃');                               // 血刃歌诀取法（按干起）
  if(LIUHE[LU[refGan]]===z) out.push('暗禄');                            // 禄之六合
  // 天医（月支后一位）- 与年、日轴无关
  if(z===tianYiZhiOf(mz)) out.push('天医');
  // 德秀贵人（月令三合局五行透干）- 与年、日轴无关
  if(col.isDay && hasDexiu(ctx.gans, mz)) out.push('德秀贵人');
  // 三合局长生类：传统以年支或日支查，此处同时查两方，避免任一方遗漏
  [yz,dz].forEach(bz=>{ const ju=JU_OF[bz]; if(!ju)return;
    if(YIMA[ju]===z) out.push('驿马');
    if(TAOHUA[ju]===z) out.push('桃花');
    if(HUAGAI[ju]===z) out.push('华盖');
    if(JIANGXING[ju]===z) out.push('将星');
    if(JIESHA[ju]===z) out.push('劫煞');
    if(ZAISHA[ju]===z) out.push('灾煞');
    if(WANGSHEN[ju]===z) out.push('亡神');
  });
  // 年支、日支类（按 axisZhi）
  if(FANG[refZhi]===z) out.push('孤辰');
  if(FANG_GUA[refZhi]===z) out.push('寡宿');
  if(HONGLUAN[refZhi]===z) out.push('红鸾');
  if(TIANXI[refZhi]===z) out.push('天喜');
  if(SANGMEN[refZhi]===z) out.push('丧门');
  if(DIAOKE[refZhi]===z) out.push('吊客');
  if(POSUI[refZhi]===z) out.push('破碎煞');
  if(PIMA[refZhi]===z) out.push('披麻');
  if(GUANFU[refZhi]===z && (col.isDay||col.isTime)) out.push('官符');   // 岁前五辰，日时遇之
  if(BINGFU[refZhi]===z) out.push('病符');                              // 岁后一辰
  // 元辰（大耗）
  if(ctx.sex!==undefined && ctx.sex!==null){
    const ygYang = GAN.indexOf(ctx.gans[0])%2===0;
    const isMale = (ctx.sex===1 || ctx.sex===true);
    const ym = (ygYang===isMale) ? YUAN_CHEN_A : YUAN_CHEN_B;
    if(ym[refZhi]===z) out.push('元辰');
    const gj = (ygYang===isMale) ? GOU_JIAO_SHUN : GOU_JIAO_NI;   // 阳男阴女顺行，阴男阳女逆行
    const gjb = gj[refZhi];
    if(gjb){ if(gjb.勾煞===z) out.push('勾煞'); if(gjb.绞煞===z) out.push('绞煞'); }
  }
  // 天罗地网：地支查法 vs 纳音查法
  if(tldw==='diZhi'){
    if(z==='戌'||z==='亥') out.push('天罗');
    if(z==='辰'||z==='巳') out.push('地网');
  } else {
    const nyWx = (NAYIN_INFO[nayinOf(ctx.gans[0]+ctx.yearZ)]||{}).wx || '';
    if(nyWx==='火' && (z==='戌'||z==='亥')) out.push('天罗');
    if((nyWx==='水'||nyWx==='土') && (z==='辰'||z==='巳')) out.push('地网');
  }
  // 月德、天德（与轴无关）
  if(col.isMonth){
    const yd=YUEDE_TG[mz];
    if(yd && mg===yd) out.push('月德贵人');
    if(yd && YUEDE_HE[yd] && mg===YUEDE_HE[yd]) out.push('月德合');
    const td=TIANDE[mz];
    if(td){ if(GAN.indexOf(td)>=0){ if(mg===td) out.push('天德贵人'); } else if(z===td) out.push('天德贵人'); }
    const th=TIANDE_HE[mz];
    if(th){ if(GAN.indexOf(th)>=0){ if(mg===th) out.push('天德合'); } else if(z===th) out.push('天德合'); }
  }
  // 日柱专属（与轴无关）
  if(col.isDay){
    if(KUI_GANG.includes(col.gz)) out.push('魁罡');
    if(JINSHEN.includes(col.gz)) out.push('金神');
    if(JIN_SHEN_RI.includes(col.gz)) out.push('进神');
    if(TUI_SHEN_RI.includes(col.gz)) out.push('退神');
    if(SHI_E_BAI.includes(col.gz)) out.push('十恶大败');
    if(BA_ZHUAN.includes(col.gz)) out.push('八专');
    if(JIU_CHOU.includes(col.gz)) out.push('九丑');
    if(GU_LUAN.includes(col.gz)) out.push('孤鸾');
    if(YIN_CHA_YANG.includes(col.gz)) out.push('阴差阳错');
    if(SHI_LING.includes(col.gz)) out.push('十灵日');
    if(LIU_XIU.includes(col.gz)) out.push('六秀日');
    const _sz = seasonOf(mz);
    if(TIAN_ZHUAN[_sz]===col.gz) out.push('天转');
    if(DI_ZHUAN[_sz]===col.gz) out.push('地转');
    const s=seasonOf(mz);
    if(SI_FEI[s] && SI_FEI[s].includes(col.gz)) out.push('四废');
    if(TIAN_SHE[s]===col.gz) out.push('天赦');
    if(isSanQi(ctx.gans)) out.push('三奇贵人');
  }
  // 童子煞（全口径，判定单源见 tongziHit）：季节句+纳音句，任一命中即为童子，查日支、时支
  if((col.isDay||col.isTime)){
    if(tongziHit(ctx.gans[0]+ctx.yearZ, mz, z)) out.push('童子');
  }
  return Array.from(new Set(out));
}

/* 童子命中判（排盘神煞与合婚页共用单源）：渊海子平民俗童子口诀全口径：
 * 季节句：春秋寅子贵、冬夏卯未辰（按月支定季节，不拘纳音，查日支、时支）
 * + 纳音句：金木马卯合、水火鸡犬多、土命逢辰巳（年柱纳音五行立极，查日支、时支）。 */
function tongziHit(yGz, mz, ...zhis){
  const nyWx=(NAYIN_INFO[nayinOf(yGz)]||{}).wx||'';
  const TZ={'金':'午卯','木':'午卯','水':'酉戌','火':'酉戌','土':'辰巳'};
  const sea=seasonOf(mz);
  const S=(sea==='春'||sea==='秋')?'寅子':'卯未辰';
  return zhis.some(zz=>!!zz && ((TZ[nyWx]&&TZ[nyWx].indexOf(zz)>=0)||S.indexOf(zz)>=0));
}
if(typeof window!=='undefined'){ window.tongziHit=tongziHit; }

/* 纳音查法神煞：以年柱纳音五行（学堂词馆孤辰寡宿天罗地网）/月支纳音五行（德秀）/纳音金干支（金神）立极，
   给出与主流“日干+年支”体系并行的另一套结果。仅收录传统上确属“纳音查法”的神煞。 */
const WX_CS_START = {木:'亥',火:'寅',金:'巳',水:'申',土:'申'};   // 纳音五行长生位（纳音法独立口径：土随水长生在申，与日干十二长生的火土同宫派互不相涉）
function pillarShaNaYin(col, ctx){
  const z=col.z, gz=col.gz;
  const nyGz=ctx.gans[0]+ctx.yearZ;
  const nyWx=(NAYIN_INFO[nayinOf(nyGz)]||{}).wx||'';
  const out=[];
  // 天罗地网（纳音）：火命戌亥天罗，水土命辰巳地网（金木命无）
  if(nyWx==='火' && (z==='戌'||z==='亥')) out.push('天罗');
  if((nyWx==='水'||nyWx==='土') && (z==='辰'||z==='巳')) out.push('地网');
  // 学堂、词馆（纳音）：年柱纳音五行的长生位=学堂、临官位=词馆
  // 孤辰、寡宿（纳音）：年柱纳音五行的绝位=孤辰、胎位=寡宿
  const cs=WX_CS_START[nyWx];
  if(cs){ const si=ZHI_ORDER.indexOf(cs);
    if(si>=0){
      const tang=ZHI_ORDER[(si+0)%12];   // 长生
      const guan=ZHI_ORDER[(si+3)%12];   // 临官
      const jue =ZHI_ORDER[(si+9)%12];   // 绝
      const tai =ZHI_ORDER[(si+10)%12];  // 胎
      if(z===tang) out.push('学堂');
      if(z===guan) out.push('词馆');
      if(z===jue)  out.push('孤辰');
      if(z===tai)  out.push('寡宿');
    }
  }
  // 金神（纳音）：乙丑、己巳、癸酉（纳音金），以日柱、时柱为主
  if((col.isDay||col.isTime) && ['乙丑','己巳','癸酉'].includes(gz)) out.push('金神');
  // 德秀贵人（纳音）：月支纳音五行，四柱天干透出该五行
  if(col.isDay){
    const mNy=(NAYIN_INFO[nayinOf(ctx.monthGan+ctx.monthZ)]||{}).wx||'';
    const tg={木:['甲','乙'],火:['丙','丁'],土:['戊','己'],金:['庚','辛'],水:['壬','癸']}[mNy];
    if(tg && (ctx.gans||[]).some(g=>tg.includes(g))) out.push('德秀贵人');
  }
  return Array.from(new Set(out));
}

/* 合并多套神煞：主查法（日干+年支+地支天罗）+ 备查（年干、日支、纳音），去重并加查法后缀 */
function pillarShaMerged(col, ctx){
  const primary = pillarSha(col, ctx);
  const fromYearGan = pillarSha(col, ctx, {axisGan:'year', axisZhi:'year', tldw:'diZhi'});
  const fromDayZhi = pillarSha(col, ctx, {axisGan:'day', axisZhi:'day', tldw:'diZhi'});
  const fromNaYin = pillarShaNaYin(col, ctx);
  const out = primary.slice();
  const has = new Set(primary);
  fromYearGan.forEach(s=>{ if(!has.has(s)){ has.add(s); out.push(s); } });
  fromDayZhi.forEach(s=>{ if(!has.has(s)){ has.add(s); out.push(s); } });
  fromNaYin.forEach(s=>{ if(!has.has(s)){ has.add(s); out.push(s+'（纳音）'); } });
  return out;
}

/* ---------- 五行统计 & 旺相休囚死 ---------- */
function wxCount(gans, zhis){
  const cnt = {木:0,火:0,土:0,金:0,水:0};
  gans.forEach(g=>{ if(GAN_WX[g]) cnt[GAN_WX[g]]++; });
  zhis.forEach(z=>{ if(ZHI_WX[z]) cnt[ZHI_WX[z]]++; });
  return cnt;
}
// 计入藏干（天干 + 地支全部藏干）
function wxCountAll(gans, zhis){
  const cnt = {木:0,火:0,土:0,金:0,水:0};
  gans.forEach(g=>{ if(GAN_WX[g]) cnt[GAN_WX[g]]++; });
  zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>{ if(GAN_WX[h]) cnt[GAN_WX[h]]++; }); });
  return cnt;
}
// 十二地支八卦方位（用于文昌位等）
const ZHI_FANG = {子:'正北',丑:'东北',寅:'东北',卯:'正东',辰:'东南',巳:'东南',午:'正南',未:'西南',申:'西南',酉:'正西',戌:'西北',亥:'西北'};
// 五行 → 利、忌方位（career/marry/schools 共用单一真源，避免各文件重复定义并遮蔽孤辰表 FANG）
const WX_FANG = {
  '木':{li:['东方','东南'],ji:['西方','西北']},
  '火':{li:['南方','东南'],ji:['北方','西南']},
  '土':{li:['中央','西南','东北'],ji:['东方','东南']},
  '金':{li:['西方','西北'],ji:['南方','东方']},
  '水':{li:['北方','西北'],ji:['南方','中央']}
};
/* 八宅命卦（东西四命）：由公历出生年推命卦，命卦即所居之"宫"，东四命主东四宅、西四命主西四宅，为可跨人比较的同一坐标框架。
 * 男 1900-1999：(100−后两位)÷9 取余；2000+：(99−后两位)÷9 取余。
 * 女 1900-1999：(后两位−4)÷9 取余；2000+：(后两位+6)÷9 取余。
 * 余数→卦：1坎 2坤 3震 4巽 5男坤女艮 6乾 7兑 8艮 9离（无余视为9）。
 * 东四命：坎震巽离；西四命：乾坤艮兑。 */
function mingGua(year, isMale){
  const y2=((year%100)+100)%100;
  let r;
  if(isMale){ r = year>=2000 ? (99-y2) : (100-y2); }
  else { r = year>=2000 ? (y2+6) : (y2-4); }
  r=((r%9)+9)%9; if(r===0) r=9;
  let gua;
  if(r===5) gua=isMale?'坤':'艮';
  else gua={1:'坎',2:'坤',3:'震',4:'巽',6:'乾',7:'兑',8:'艮',9:'离'}[r];
  const dong=['坎','震','巽','离'].includes(gua);
  return {gua, dong, group:dong?'东四命':'西四命'};
}
if(typeof window!=='undefined'){ window.mingGua=mingGua; }
/* 命卦年（立春为界）：八宅命卦换年以立春为界，立春前出生按前一年计（与年柱、生肖换年同界）。
 * 取公历生日前最近一次立春所在公历年为命卦年；节气表不可用时退回公历年。 */
function mgYearOf(y, m, d){
  const key=y*10000+(m||1)*100+(d||1);
  let best=y, bestV=-1;
  try{
    for(let ly=y-1; ly<=y+1; ly++){
      const jq=(Solar.fromYmd(ly,1,1).getLunar().getJieQiTable()||{})['立春'];
      if(!jq) continue;
      const v=jq.getYear()*10000+jq.getMonth()*100+jq.getDay();
      if(v<=key && v>bestV){ bestV=v; best=jq.getYear(); }
    }
  }catch(e){}
  return best;
}
/* 按出生公历年月日取命卦（立春界），与 mingGua(year,isMale) 同参同返回 */
function mingGuaDate(y, m, d, isMale){ return mingGua(mgYearOf(y,m,d), isMale); }
if(typeof window!=='undefined'){ window.mgYearOf=mgYearOf; window.mingGuaDate=mingGuaDate; }
function wangXiang(monthZhi){
  const mx = ZHI_WX[monthZhi] || '土';
  const res = {};
  ['木','火','土','金','水'].forEach(wx=>{
    if(wx===mx) res[wx]='旺';
    else if(WX_SHENG[mx]===wx) res[wx]='相';
    else if(WX_SHENG[wx]===mx) res[wx]='休';
    else if(WX_KE[wx]===mx) res[wx]='囚';
    else if(WX_KE[mx]===wx) res[wx]='死';
  });
  return res;
}

/* ---------- 量化四柱：十神、阴阳、生克 统计 ---------- */
// 十神统计（不含日干自身；统计 年、月、时 干 + 四柱全部藏干）
function ssCount(gans, zhis, dayGan){
  const cnt={'比肩':0,'劫财':0,'食神':0,'伤官':0,'正财':0,'偏财':0,'七杀':0,'正官':0,'偏印':0,'正印':0};
  [gans[0],gans[1],gans[3]].forEach(g=>{ if(g) cnt[tenGod(dayGan,g)]++; });
  zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>{ cnt[tenGod(dayGan,h)]++; }); });
  return cnt;
}
// 十神 → 六亲（比劫、食伤、财星、官杀、印星）
function ssLiuqin(ss){
  return {
    '比劫': ss['比肩']+ss['劫财'],
    '食伤': ss['食神']+ss['伤官'],
    '财星': ss['正财']+ss['偏财'],
    '官杀': ss['正官']+ss['七杀'],
    '印星': ss['正印']+ss['偏印']
  };
}
// 阴阳统计（全部干支，含日干）
function yyCount(gans, zhis){
  let yin=0, yang=0;
  const all=[...gans, ...zhis.flatMap(z=>(HIDE[z]||[]))];
  all.forEach(c=>{ if(YANG.indexOf(c)>=0) yang++; else yin++; });
  return {yin, yang, total:yin+yang};
}
// 阴阳 × 五行（10 类，全部干支）
function yyWxCount(gans, zhis){
  const cnt={};
  ['阴','阳'].forEach(y=>['木','火','土','金','水'].forEach(w=>cnt[y+w]=0));
  const all=[...gans, ...zhis.flatMap(z=>(HIDE[z]||[]))];
  all.forEach(c=>{ const y=YANG.indexOf(c)>=0?'阳':'阴'; const w=GAN_WX[c]||ZHI_WX[c]; if(w) cnt[y+w]++; });
  return cnt;
}
// 生克关系（以日主五行为“我”；不含日干自身）
function shengKeCount(gans, zhis, dayGan){
  const dwx=GAN_WX[dayGan];
  const cnt={'生我':0,'同我':0,'我生':0,'克我':0,'我克':0};
  const add=wx=>{
    if(WX_SHENG[wx]===dwx) cnt['生我']++;
    else if(wx===dwx) cnt['同我']++;
    else if(WX_SHENG[dwx]===wx) cnt['我生']++;
    else if(WX_KE[wx]===dwx) cnt['克我']++;
    else if(WX_KE[dwx]===wx) cnt['我克']++;
  };
  [gans[0],gans[1],gans[3]].forEach(g=>{ if(g) add(GAN_WX[g]); });
  zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>add(GAN_WX[h])); });
  return cnt;
}

/* ---------- 天干合化，生克 ---------- */
const TIANGAN_HE = [['甲','己','土'],['乙','庚','金'],['丙','辛','水'],['丁','壬','木'],['戊','癸','火']];
// 天干相冲（阳干对峙：甲庚、乙辛、丙壬、丁癸；戊己居中不冲）
const TIANGAN_CHONG = [['甲','庚'],['乙','辛'],['丙','壬'],['丁','癸']];
// 地支暗合（寅丑、亥午、子巳、卯申）：暗中来合，主隐秘、私下、不易察觉之合
const DIZHI_ANHE = [['寅','丑'],['亥','午'],['子','巳'],['卯','申']];
function tianGanHe(a,b){
  for(const [x,y,h] of TIANGAN_HE){ if((a===x&&b===y)||(a===y&&b===x)) return h; }
  return null;
}
function ganRelations(gans, ctx, labels){
  const rel=[];
  const heParts=[];                 // 记录参与五合的天干（含位置），用于争合、妒合、隔位分流检测
  const hePairs=[];                 // 五合配对（含两端位置），供贴身、隔位判定
  for(let i=0;i<gans.length;i++)for(let j=i+1;j<gans.length;j++){
    const a=gans[i], b=gans[j];
    const la = labels? labels[i] : '';
    const lb = labels? labels[j] : '';
    const lab = labels? `${la}${lb}` : '';
    const he=tianGanHe(a,b);
    if(he){
      const changed = !ctx || heHuaOK(he, ctx.gans||gans, ctx.zhis||[], ctx.monthZ||'', [a,b], ctx.siLing);
      let txt = labels ? `${lab}${a}${b}合化${he}` : `${a}${b}合化${he}`;
      if(!changed) txt = labels ? `${lab}${a}${b}合而不化（绊）` : `${a}${b}合而不化（绊）`;
      rel.push({cls:'he', text:txt, hua:he, changed:changed});
      heParts.push({g:a,i}); heParts.push({g:b,j});
      hePairs.push({ga:a,ia:i,gb:b,ib:j});
    }
    if(pairIn(a,b,TIANGAN_CHONG)) rel.push({cls:'gchong', text: labels ? `${lab}${a}${b}相冲` : `${a}${b}相冲`});   // 天干相冲
    if(WX_SHENG[GAN_WX[a]]===GAN_WX[b]) rel.push({cls:'sheng', text: labels ? `${lab}${a}${b}相生` : `${a}生${b}`});
    else if(WX_KE[GAN_WX[a]]===GAN_WX[b]) rel.push({cls:'ke', text: labels ? `${lab}${a}${b}相克` : `${a}克${b}`});
    else if(WX_SHENG[GAN_WX[b]]===GAN_WX[a]) rel.push({cls:'sheng', text: labels ? `${lab}${b}${a}相生` : `${b}生${a}`});   // b 生 a：顺序须生者在前
    else if(WX_KE[GAN_WX[b]]===GAN_WX[a]) rel.push({cls:'ke', text: labels ? `${lab}${b}${a}相克` : `${b}克${a}`});   // b 克 a 同理
    else rel.push({cls:'bihe', text: labels ? (a===b?`${lab}${a}${b}比肩`:`${lab}${a}${b}比和`) : (a===b?`${a}${b}比肩`:`${a}${b}比和`)});   // 同五行：比肩（同干同名）/比和（同五行异干）
  }
  // 争合、妒合、隔位分流：同一天干被两组合，贴身（相邻）为真争合、隔位为气分两处（分流）
  // 博主辨：隔位合不算争合，顶多算分流（如两己争一甲，己在年、甲在日隔月干，为气分两处非名分分夺）
  const _pairOf=g=>hePairs.filter(p=>p.ga===g||p.gb===g);
  const _dist=(p,g)=>Math.abs((p.ga===g?p.ia:p.ib)-(p.ga===g?p.ib:p.ia));
  const cnt={};
  heParts.forEach(p=> cnt[p.g]=(cnt[p.g]||0)+1);
  Object.keys(cnt).forEach(g=>{ if(cnt[g]>=2){
    const pairs=_pairOf(g);
    const adj=pairs.some(p=>_dist(p,g)===1), far=pairs.some(p=>_dist(p,g)>1);
    const lbl = labels ? gans.map((x,idx)=>x===g?labels[idx]:null).filter(Boolean).join('') : '';
    let txt;
    if(adj&&far) txt=labels?`${lbl}${g}争合（妒合）：贴身之合为主、隔位者气分，主次分明`:`${g}争合（妒合）：贴身之合为主、隔位者气分，主次分明`;
    else if(!adj) txt=labels?`${lbl}${g}与两方隔位相合，非争合、气分两处（分流），合而不专`:`${g}与两方隔位相合，非争合、气分两处（分流），合而不专`;
    else txt=labels?`${lbl}${g}争合（妒合）：被两方贴身争合，名分不定、立场摇摆`:`${g}争合（妒合）：被两方贴身争合，名分不定、立场摇摆`;
    rel.push({cls:'zheng', text:txt});
  }});
  return rel;
}

/* ---------- 地支合化，生克 ---------- */
const DIZHI_HE6 = [['子','丑','土'],['寅','亥','木'],['卯','戌','火'],['辰','酉','金'],['巳','申','水'],['午','未','土']];
/* 六合化神：子丑合土、寅亥合木、卯戌合火、辰酉合金、巳申合水、午未合土（子丑合土见《滴天髓·岁运论》子丑合而化土；午未本站取土，取午火生未土、火生土，渊海子平另作午未合火，两说并列；六合化神六目之可核古籍原文本站尚未取得，配对一系以《星学大成》卷四配乾坤四时为早，化神一系止得朝鲜《选择纪要》一八六七年一条，首发之年无定论）。 */
/* 六合化神取 DIZHI_HE6 单点：输入两支返回化神五行，非六合对返回空串。 */
function he6WxOf(a,b){ const g=DIZHI_HE6.find(function(x){ return (x[0]===a&&x[1]===b)||(x[0]===b&&x[1]===a); }); return g?g[2]:''; }
const DIZHI_SANHE = [['申','子','辰','水'],['亥','卯','未','木'],['寅','午','戌','火'],['巳','酉','丑','金']];
const DIZHI_SANHUI = [['寅','卯','辰','木'],['巳','午','未','火'],['申','酉','戌','金'],['亥','子','丑','水']];
// DIZHI_CHONG（地支六冲）的唯一权威定义位于 assets/xuanji-lib.js（全站共享）。
// 本文件直接引用该全局常量，避免与 xuanji-lib.js 顶层 const 重名导致整段 SyntaxError。
const DIZHI_XING = [['寅','巳','申'],['丑','戌','未'],['子','卯'],['辰'],['午'],['酉'],['亥']];
const DIZHI_HAI = [['子','未'],['丑','午'],['寅','巳'],['卯','辰'],['申','亥'],['酉','戌']];
const DIZHI_PO = [['子','酉'],['寅','亥'],['卯','午'],['辰','丑'],['巳','申'],['未','戌']];
/* ---------- 六害、六破逐对释义（唯一真源，DICT 逐对条目由此生成）----------
 * 害机制：害者穿也，由六合被冲拆而来（子丑合而未冲丑则子未害，余五对同例）；
 *   逐对藏干生克按 HIDE 真源核对，健康分野按 GAN_ZANG/ZHI_ZANG 转译，不另造器官映射；
 *   民谚层为《属相婚配歌》逐句，与 DIZHI_HAI 六对一一相应，只作民俗注脚、不入量化。
 * 破机制：四正相破（子酉、卯午，旺气相伤）、四生相破（寅亥、巳申，本相六合故合中带破、破力最轻）、
 *   四墓相破（辰丑、未戌，同类暗损）。
 * 消费方：DICT 逐对弹出（bazi-core relKey/zhiRelKey 经 pairTipKey 取键）、合婚页害破文案点名对子。
 */
const DIZHI_HAI_MEAN = {
  '子未': '子丑相合而未冲丑，合被拆破，故子未相害。未土克子水，子中癸水又暗伤未中丁火，水土交战、暗损六亲；民间属相婚配歌“羊鼠相逢一旦休”即此对。健康：子主膀胱水道耳、未主胃脾脊梁，防泌尿水道与脾胃失和。',
  '丑午': '午未相合而丑冲未，合被拆破，故丑午相害。丑中癸水暗伤午中丁火，本气丑土又晦午火，热中藏寒、恩里生害；民谚“白马怕青牛”即此对。健康：丑主脾胞肚、午主心眼目精神，防心脾两伤、目倦神疲。',
  '寅巳': '寅亥相合而巳冲亥，合被拆破，故寅巳相害。寅木生巳火本是相生，然巳中庚金暗克寅中甲木，生中带穿、反受其害；民谚“蛇虎如刀错”即此对。健康：寅主胆筋脉、巳主心面齿咽，防筋脉劳伤与咽喉面齿之疾。',
  '卯辰': '卯戌相合而辰冲戌，合被拆破，故卯辰相害。卯木克辰土，木旺土虚、损其库藏；民谚“兔见龙王泪交流”即此对。健康：卯主肝十指神经、辰主胃皮肤肩胸，防肝胃不和、思虑伤脾。',
  '申亥': '巳申相合而亥冲巳，合被拆破，故申亥相害。申金生亥水本是相生，然申中庚金暗伤亥中甲木，生中带穿、害起于暗处；民谚“猪与猿猴不到头”即此对。健康：申主大肠肺经络、亥主肾头生殖泌尿，防肺肾两虚、肠失传导。',
  '酉戌': '辰酉相合而戌冲辰，合被拆破，故酉戌相害。戌为燥土，脆金不生、近而生嫌；民谚“金鸡怕玉犬”即此对。健康：酉主肺精血小肠、戌主命门胃腿踝，防肺胃失润、筋骨暗伤。'
};
const DIZHI_PO_MEAN = {
  '子酉': '四正之破：酉金生子水，生中带破、旺极相伤，主好事难圆。',
  '卯午': '四正之破：卯木生午火，生中带破、光影易散，主成而复损。',
  '寅亥': '四生之破：寅亥本相六合，合中带破、破力最轻，主和睦中偶有暗耗。',
  '巳申': '四生之破：巳申既合且刑又破，恩害交织，主亲密中忽生分歧。',
  '辰丑': '四墓之破：辰丑两湿土同类相破，墓库暗动，主收藏之事实难守。',
  '未戌': '四墓之破：未戌两燥土相激而破，库门暗开，主蓄积易散。'
};
/* ---------- 天干五合逐对释义（唯一真源）----------
 * 五合专名出自《三命通会》论天干五合：甲己中正、乙庚仁义、丙辛威制、丁壬淫慝（一作仁寿）、戊癸无情。
 * 机制均为一阴一阳、刚柔相配；象义取通说归纳，逐对不另造健康断（合主结、非伤象）。
 */
const TIANGAN_HE_MEAN = {
  '甲己': '甲阳木与己阴土相配，刚柔相济而化土，名中正之合。甲以仁得己之信、己以信承甲之仁，主人尊崇守信、宽厚端直。',
  '乙庚': '乙阴木与庚阳金相配，仁义相济而化金，名仁义之合。乙木仁柔得庚金裁成，主人果敢有守、柔中有刚。',
  '丙辛': '丙阳火与辛阴金相配，威肃相济而化水，名威制之合。丙火之威、辛金之肃并见，主人仪表威重、令人生敬。',
  '丁壬': '丁阴火与壬阳水相配而化木，名淫慝之合，一作仁寿之合。丁壬情热亲昵，主人多情易动、亲从过密，宜防感情用事。',
  '戊癸': '戊阳土与癸阴水相配而化火，名无情之合。老少相配、貌合情疏，主人仪表不俗而情义难久，聚散易起。'
};
/* ---------- 天干四冲逐对释义（唯一真源）----------
 * 机制：阳干两两对峙（戊己居中不冲），方位东西、南北相向，五行相克定向；体表脏腑按 GAN_ZANG 与十干体外歌转译。
 */
const TIANGAN_CHONG_MEAN = {
  '甲庚': '甲木居东、庚金居西，金木东西对峙，庚旺则克伤甲木。甲主头与胆、庚主脐与大肠，防头面筋骨与肠道之疾。',
  '乙辛': '乙木居东、辛金居西，金木东西对峙，辛旺则克伤乙木。乙主项与肝、辛主股与肺，防颈项肝肺之疾。',
  '丙壬': '丙火居南、壬水居北，水火南北对峙，壬旺则克伤丙火。丙主肩与小肠、壬主胫与膀胱，防肩背小肠与水道之疾。',
  '丁癸': '丁火居南、癸水居北，水火南北对峙，癸旺则克伤丁火。丁主心、癸主足与肾，防心肾不交、血脉之疾。'
};
/* ---------- 地支六冲逐对释义（唯一真源）----------
 * 机制：三组分野（子午卯酉四正之冲，旺气专而冲烈；寅申巳亥四生之冲，长生驿马主动象；辰戌丑未四库之冲，土动库开），
 *   逐对藏干交战按 HIDE 真源核对，健康分野按 ZHI_ZANG 转译。
 */
const DIZHI_CHONG_MEAN = {
  '子午': '四正之冲：子午皆旺地，水火交战，子中癸水克午中丁火、午中己土又制子中癸水，胜负随旺衰。气专冲烈，冲突变动最骤。健康：子主膀胱水道耳、午主心眼目精神，防心肾失济、目倦失眠。',
  '丑未': '四库之冲：丑未皆土，冲则土动库开，丑中辛金癸水与未中乙木丁火暗战，金木水火同受其扰。健康：丑主脾胞肚、未主胃脾脊梁膈膜，防脾胃腹满、消化失和。',
  '寅申': '四生之冲：寅申皆长生之地兼驿马，金木交战，申中庚金克寅中甲木、寅中丙火又制申中庚金。主动象尤重，主出行变动、车马之扰。健康：寅主胆筋脉、申主大肠肺经络，防筋骨劳伤、肠肺失和。',
  '卯酉': '四正之冲：卯酉皆旺地，金木相战，酉中辛金克卯中乙木，木坚亦能缺金，胜负随旺衰。气专冲烈，主变故明快。健康：卯主肝十指神经、酉主肺精血小肠，防肝肺相伤、筋骨血气之疾。',
  '辰戌': '四库之冲：辰戌冲开水库火库，辰中癸水乙木与戌中丁火辛金交战，土愈动而库藏发。健康：辰主胃皮肤肩胸、戌主命门胃腿踝，防胃气失和、皮肤筋骨之疾。',
  '巳亥': '四生之冲：巳亥皆长生之地兼驿马，水火相战，亥中壬水克巳中丙火、巳中庚金又克亥中甲木。主动象，主奔波动迁。健康：巳主心面齿咽、亥主肾头生殖泌尿，防心肾失济、咽喉头面之疾。'
};
/* ---------- 地支六合逐对释义（唯一真源）----------
 * 机制：生合（寅亥、辰酉、午未）相生而合、情顺而固；克合（子丑、卯戌、巳申）合中有克、亲而有制；
 *   巳申更兼刑破、恩害交织。化神取 DIZHI_HE6 真源。
 */
const DIZHI_HE6_MEAN = {
  '子丑': '子丑合化土，克合：丑为北方湿土、居腊月，子为仲冬之水，水被湿土吸附固定，其势凝聚为土，故合化土，亦称泥合；《滴天髓·岁运论》云子运丑年、丑运子年则和，子丑合而化土，日主喜土则吉；丑土克子水，合中有制，相亲而有牵制，情好而形碍。',
  '寅亥': '寅亥合化木，生合：亥水生寅木，相生而合、最顺最固，主扶持共进。',
  '卯戌': '卯戌合化火，克合：卯木克戌土，合中有克；戌为火库，卯木从火而化，主情热易起。',
  '辰酉': '辰酉合化金，生合：辰土生酉金，相生而合，主相资相养、情分安稳。',
  '巳申': '巳申合化水，克合：巳火克申金，且巳申又带刑破、恩害交织，主亲密中反覆生变。',
  '午未': '午未合土，生合：午为仲夏纯火，未为季夏燥土，午火生未土，火生土，故合化土，火土相生、比和最稳，主和合长久；午火太旺时部分流派论化火，渊海子平一系即作午未合火、午为太阳未为太阴。本站从子平通行土说，取午火生未土，两说并列，读者可参。'
};
/* ---------- 地支暗合逐对释义（唯一真源）----------
 * 机制：暗合由地支藏干相合而来（逐对藏干按 HIDE 真源核对），主隐秘、私下、不宣之情。
 */
const DIZHI_ANHE_MEAN = {
  '寅丑': '寅中甲木暗合丑中己土、寅中戊土又暗合丑中癸水，两组干合藏于支下，暗中牵绊最深。主隐秘之助、不宣之情。',
  '亥午': '亥中壬水暗合午中丁火、亥中甲木又暗合午中己土，丁壬、甲己两组并见，主暗中有情、私相授受。',
  '子巳': '子中癸水暗合巳中戊土，戊癸之合藏于支下，主暗中相就、情分隐而不显。',
  '卯申': '卯中乙木暗合申中庚金，乙庚之合藏于支下，主暗中相助、默契不宣。'
};
/* ---------- 地支相刑逐对释义（唯一真源）----------
 * 刑名沿旧：寅巳申无恩、丑戌未恃势、子卯无礼、辰午酉亥自刑（寅申为冲覆盖，不单列）。
 * 逐对藏干交战按 HIDE 真源核对，健康分野按 ZHI_ZANG 转译。
 */
const DIZHI_XING_MEAN = {
  '子卯': '无礼之刑：子水生卯木，母子反相刑，恩化为怨，故曰无礼。主失礼悖乱、情义生怨。健康：子主膀胱水道耳、卯主肝十指神经，防泌尿与肝系劳扰。',
  '寅巳': '无恩之刑（寅巳申三刑之一）：寅木生巳火，生者反刑，恃恩背义。主恩中生怨、功成遭忌。健康：寅主胆筋脉、巳主心面齿咽，防筋脉劳伤与咽喉之疾。',
  '巳申': '无恩之刑（寅巳申三刑之一）：金火互刑，且巳申又合又破、恩害纠缠。主亲近反目、事成生变。健康：巳主心面齿咽、申主大肠肺经络，防心咽与肠肺之疾。',
  '丑戌': '恃势之刑（丑戌未三刑之一）：两土相战、恃库相凌，丑中金水与戌中火金暗战。主仗势相欺、暗中凌夷。健康：丑主脾胞肚、戌主命门胃腿踝，防脾胃与腰腿之疾。',
  '丑未': '恃势之刑（丑戌未三刑之一）：湿土燥土相战、库门暗动，丑中辛金癸水与未中乙木丁火交战。主暗损六亲、蓄积难守。健康：丑主脾胞肚、未主胃脾脊梁膈膜，防脾腹与脊膈之疾。',
  '戌未': '恃势之刑（丑戌未三刑之一）：两燥土相刑、恃势相凌，戌中丁火辛金与未中乙木丁火暗战。主强凌弱、内耗暗起。健康：戌主命门胃腿踝、未主胃脾脊梁，防胃系与脊背之疾。',
  '辰辰': '自刑：辰见辰同气自刑，库库相并而自动，主自我内耗、自招其烦。健康：辰主胃皮肤肩胸，防胃气壅滞、皮肤之疾。',
  '午午': '自刑：午见午同气自刑，火炎无制，主性急自扰、心绪不宁。健康：午主心眼目精神，防心火偏亢、目倦神烦。',
  '酉酉': '自刑：酉见酉同气自刑，金肃太过，主苛细自苦、多思少决。健康：酉主肺精血小肠，防肺气失肃、精血暗耗。',
  '亥亥': '自刑：亥见亥同气自刑，水泛无归，主多虑多疑、自困自扰。健康：亥主肾头生殖泌尿，防肾气失固、水道之疾。'
};
/* ---------- 半合逐局释义（唯一真源）----------
 * 半合为三合局得其二者：生地旺地相连为生旺半合、力全；旺地墓地相连为旺墓半合、力半。
 * 成局须化神透干得令得根（heHuaOK 判定），否则虚而不实；键序沿 DIZHI_SANHE 各局生旺墓次。
 */
const DIZHI_BANHE_MEAN = {
  '申子': '申子半合水局（生旺，力全）：申为水之长生、子为水之帝旺，生旺相连，水气几近全局；须化神水透干得地方成真局，虚则力减。',
  '子辰': '子辰半合水局（旺墓，力半）：子为旺、辰为水之墓库，旺墓相合、其力减半；化神显则成局，不显则虚。',
  '亥卯': '亥卯半合木局（生旺，力全）：亥为木之长生、卯为木之帝旺，生旺相连，木气几近全局；须化神木透干得地方成真局。',
  '卯未': '卯未半合木局（旺墓，力半）：卯为旺、未为木之墓库，旺墓相合、其力减半；化神显则成局，不显则虚。',
  '寅午': '寅午半合火局（生旺，力全）：寅为火之长生、午为火之帝旺，生旺相连，火气几近全局；须化神火透干得地方成真局。',
  '午戌': '午戌半合火局（旺墓，力半）：午为旺、戌为火之墓库，旺墓相合、其力减半；化神显则成局，不显则虚。',
  '巳酉': '巳酉半合金局（生旺，力全）：巳为金之长生、酉为金之帝旺，生旺相连，金气几近全局；须化神金透干得地方成真局。',
  '酉丑': '酉丑半合金局（旺墓，力半）：酉为旺、丑为金之墓库，旺墓相合、其力减半；化神显则成局，不显则虚。'
};
/* ---------- 拱局逐局释义（唯一真源）----------
 * 拱为三合局中生地与墓地并见、虚拱中间旺支：局象虚设，待岁运填实旺支方能成局。
 */
const DIZHI_GONG_MEAN = {
  '申辰': '申辰拱水局（虚拱子，待时而发）：申长生与辰墓库并见，中间虚拱旺支子水；局象虚设，岁运遇子填实则水局成。',
  '亥未': '亥未拱木局（虚拱卯，待时而发）：亥长生与未墓库并见，中间虚拱旺支卯木；局象虚设，岁运遇卯填实则木局成。',
  '寅戌': '寅戌拱火局（虚拱午，待时而发）：寅长生与戌火库并见，中间虚拱旺支午火；局象虚设，岁运遇午填实则火局成。',
  '巳丑': '巳丑拱金局（虚拱酉，待时而发）：巳长生与丑金库并见，中间虚拱旺支酉金；局象虚设，岁运遇酉填实则金局成。'
};
/* ---------- 三合全局逐局释义（唯一真源）----------
 * 长生、帝旺、墓库三支会齐，一方五行之气最专。
 */
const DIZHI_SANHE_FULL_MEAN = {
  '申子辰': '申子辰三合水局：申长生、子帝旺、辰墓库，生旺墓三支会齐，水气最专、力量强；命局逢之，局势多以水论。',
  '亥卯未': '亥卯未三合木局：亥长生、卯帝旺、未墓库，三支会齐，木气最专、力量强；局势多以木论。',
  '寅午戌': '寅午戌三合火局：寅长生、午帝旺、戌墓库，三支会齐，火气最专、力量强；局势多以火论。',
  '巳酉丑': '巳酉丑三合金局：巳长生、酉帝旺、丑墓库，三支会齐，金气最专、力量强；局势多以金论。'
};
/* ---------- 三会全局逐局释义（唯一真源）----------
 * 三会为一方之气（四正方位），会局力量为诸合局最大。
 */
const DIZHI_SANHUI_FULL_MEAN = {
  '寅卯辰': '寅卯辰会东方木：一方之气聚于东方，三会之力为诸局最大；木气成方，局势以木论。',
  '巳午未': '巳午未会南方火：一方之气聚于南方，三会之力为诸局最大；火气成方，局势以火论。',
  '申酉戌': '申酉戌会西方金：一方之气聚于西方，三会之力为诸局最大；金气成方，局势以金论。',
  '亥子丑': '亥子丑会北方水：一方之气聚于北方，三会之力为诸局最大；水气成方，局势以水论。'
};
/* ---------- 五行相生逐对释义（唯一真源）----------
 * 键为生者受者五行序（金水即金生水）；成象美名取通行格局名（木火通明、金白水清、水木清华等）。
 */
const WX_SHENG_MEAN = {
  '木火': '木生火：木性生发、火性炎上，木火通明之象，主才华文明显发。',
  '火土': '火生土：火之成熟归藏于土，生生不息，主礼信相济、厚重有成。',
  '土金': '土生金：矿藏自土而出，土金相生之象，主信义相成、厚而有刚。',
  '金水': '金生水：金气肃敛化水，金白水清之象，主聪慧明敏、气清而秀。',
  '水木': '水生木：水润木荣，水木清华之象，主仁智相资、生机畅达。'
};
/* ---------- 五行相克逐对释义（唯一真源）----------
 * 键为克者受者五行序（金木即金克木）；制之得宜则成器、太过则伤，喜忌随双方旺衰喜忌定。
 */
const WX_KE_MEAN = {
  '木土': '木克土：木疏土壤，制之得宜则疏松育物；制之太过（木旺土虚）则土陷失载。',
  '土水': '土克水：土堤防水，制之得宜则水有所归；制之太过则水道壅塞、流通不畅。',
  '水火': '水克火：水火既济之机，制之得宜则光明有节；制之太过则火灭无光。',
  '火金': '火克金：火炼金成器，制之得宜则金愈纯；制之太过则金销器毁。',
  '金木': '金克木：金雕木成器，制之得宜则材有所用；制之太过则木伤材折。'
};
// 相刑种类（子卯无礼、寅巳申无恩、丑戌未恃势、同支自刑；寅申因冲覆盖不单列刑）
function xingKindOf(a,b){
  if(a===b) return '自刑';
  if((a==='子'&&b==='卯')||(a==='卯'&&b==='子')) return '无礼之刑';
  if((a==='寅'&&b==='巳')||(a==='巳'&&b==='寅')||(a==='巳'&&b==='申')||(a==='申'&&b==='巳')) return '无恩之刑';
  if((a==='丑'&&b==='戌')||(a==='戌'&&b==='丑')||(a==='戌'&&b==='未')||(a==='未'&&b==='戌')||(a==='丑'&&b==='未')||(a==='未'&&b==='丑')) return '恃势之刑';
  return '';
}
function pairIn(a,b,arr){ return arr.some(g=>g.indexOf(a)>=0 && g.indexOf(b)>=0 && g.length>=2 && (g.indexOf(a)!==g.indexOf(b))); }
// 合化是否成立：化神五行“透干、得令、得根(地支藏干含化神本干)”三者居其一，且化神不被克破；
// 得令以人元司令当值之行为准（有出生日期时经 siLing 传其五行），司令五行或月支本气与化神同气、或司令生
// 化神即算当令；无 siLing 时按月支本气并参（得令取宽松口径，司令生扶月令本气之局不误判失令）。
// 克破者（克化神之干透出）仍作合而不化（合绊）。天干五合时合化两干自身不作克破论，经 pairGans 排除；
// 地支六合、三合之化神克破查天干，无需排除项。
function heHuaOK(huaWx, gans, zhis, monthZ, pairGans, siLing){
  if(!huaWx) return false;
  const stems = GAN_OF_WX[huaWx] || [];
  const tou = stems.some(g=> (gans||[]).includes(g));
  const gen = stems.some(g=> (zhis||[]).some(z=> (HIDE[z]||[]).includes(g)));
  const ml = (monthZ && ZHI_WX[monthZ]) || '';
  const ling = ml && (ml===huaWx || WX_SHENG[ml]===huaWx);
  const lingSi = siLing && (siLing.wx===huaWx || WX_SHENG[siLing.wx]===huaWx);
  if(!(tou || gen || ling || lingSi)) return false;
  const keWx = Object.keys(WX_KE).find(w=>WX_KE[w]===huaWx);
  if(keWx){
    const exc = new Set(pairGans||[]);
    if((GAN_OF_WX[keWx]||[]).some(s=> !exc.has(s) && (gans||[]).includes(s))) return false;
  }
  return true;
}
// 三合局中两支组合类型：0=生 1=旺 2=墓 ： 生旺半合(0,1)力全、旺墓半合(1,2)力半、拱(0,2,生墓)虚拱待发
function sanheKind(g, present){
  const order=g.slice(0,3);
  const pos=order.map(z=> present.includes(z) ? order.indexOf(z) : -1);
  const has=pos.filter(i=>i>=0);
  if(has.length!==2) return null;
  const set=has.join(',');
  if(set==='0,1') return 'shengwang';
  if(set==='1,2') return 'wangmu';
  if(set==='0,2') return 'gong';
  return null;
}
function zhiRelations(zhis, ctx, labels){
  const rel=[];
  const chongPairs=[];
  for(let i=0;i<zhis.length;i++)for(let j=i+1;j<zhis.length;j++){
    const a=zhis[i], b=zhis[j];
    const la = labels? labels[i] : '';
    const lb = labels? labels[j] : '';
    const lab = labels? `${la}${lb}` : '';
    let f;
    if((f=DIZHI_HE6.find(g=>(g[0]===a&&g[1]===b)||(g[0]===b&&g[1]===a)))){
      let txt = labels ? `${lab}${a}${b}合化${f[2]}` : `${a}${b}合化${f[2]}`;
      if(ctx && !heHuaOK(f[2], ctx.gans||[], zhis, ctx.monthZ||'', null, ctx.siLing)) txt = labels ? `${lab}${a}${b}合而不化（绊）` : `${a}${b}合而不化（绊）`;
      rel.push({cls:'he', text:txt});
    }
    if(pairIn(a,b,DIZHI_CHONG)){ rel.push({cls:'chong', text: labels ? `${lab}${a}${b}相冲` : `${a}${b}相冲`}); chongPairs.push([a,b]); }
    if(pairIn(a,b,DIZHI_HAI)) rel.push({cls:'hai', text: labels ? `${lab}${a}${b}相害` : `${a}${b}相害`});
    if(pairIn(a,b,DIZHI_PO)) rel.push({cls:'po', text: labels ? `${lab}${a}${b}相破` : `${a}${b}相破`});
    if(pairIn(a,b,DIZHI_ANHE)) rel.push({cls:'anhe', text: labels ? `${lab}${a}${b}暗合` : `${a}${b}暗合`});   // 地支暗合
  }
  // 合能解冲（贪合忘冲）：冲之两支任一方与命局他支六合、或三合成局、或半合化神显，则冲力有解，补注一行
  chongPairs.forEach(([a,b])=>{
    const mateOf=pz=>{
      const others=[...new Set(zhis.filter(z=>z!==pz))];
      const he6=others.find(z=>DIZHI_HE6.some(g=>(g[0]===z&&g[1]===pz)||(g[0]===pz&&g[1]===z)));
      if(he6) return he6;
      const tri=DIZHI_SANHE.find(g=>{
        const tri3=g.slice(0,3);
        if(tri3.indexOf(pz)<0) return false;
        const present=tri3.filter(x=>zhis.includes(x));
        if(present.length>=3) return true;
        return present.length===2 && ctx ? heHuaOK(g[3], ctx.gans||[], zhis, ctx.monthZ||'') : false;
      });
      if(tri){ const mate=tri.slice(0,3).find(x=>x!==pz && zhis.includes(x)); if(mate) return mate; }
      return null;
    };
    const m0=mateOf(a), m1=mateOf(b);
    if(m0||m1){
      const who=m0?`${a}被${m0}合`:`${b}被${m1}合`;
      rel.push({cls:'chong', text: labels ? `${a}${b}冲而逢合（${who}），贪合忘冲、冲力有解` : `${a}${b}冲而逢合（${who}），贪合忘冲、冲力有解`});
    }
  });
  // 三刑全：三支齐见刑力最重（寅巳申无恩、丑戌未恃势），单列一行，与逐对相刑并见
  [['寅','巳','申','无恩之刑'],['丑','戌','未','恃势之刑']].forEach(g=>{
    if(g.slice(0,3).every(z=>zhis.includes(z))) rel.push({cls:'xing', text:`${g[0]}${g[1]}${g[2]}三刑全（${g[3]}）`});
  });
  // 合局逢冲：三合、三会成局而局中之支与局外支相冲，冲中气（旺支）者局破、冲长生墓库者局力有减；局内无冲不注
  DIZHI_SANHE.forEach(g=>gHeChong(g,`三合${g[3]}局`));
  DIZHI_SANHUI.forEach(g=>gHeChong(g,`三会${g[3]}方`));
  function gHeChong(g, fullName){
    const tri3=g.slice(0,3);
    if(!tri3.every(z=>zhis.includes(z))) return;
    chongPairs.forEach(([a,b])=>{
      const hitZ=tri3.includes(a)?a:(tri3.includes(b)?b:null);
      if(!hitZ) return;
      const out=(a===hitZ)?b:a;
      if(tri3.includes(out)) return;
      const pos=hitZ===tri3[1]?'中气旺支，局破待合':(hitZ===tri3[0]?'长生之支，局力有减、局未全破':'墓库之支，局力有减、局未全破');
      rel.push({cls:'chong', text:`${tri3.join('')}${fullName}逢冲：${out}冲${hitZ}，${pos}`});
    });
  }
  for(let i=0;i<zhis.length;i++)for(let j=i+1;j<zhis.length;j++)for(let k=j+1;k<zhis.length;k++){
    const t=[zhis[i],zhis[j],zhis[k]].sort().join('');
    const sh=DIZHI_SANHE.find(g=>[g[0],g[1],g[2]].sort().join('')===t);
    if(sh){ const la=labels?labels[i]:'',lb=labels?labels[j]:'',lc=labels?labels[k]:''; rel.push({cls:'he', text: labels?`${la}${lb}${lc}${sh[0]}${sh[1]}${sh[2]}三合${sh[3]}局`:`${sh[0]}${sh[1]}${sh[2]}三合${sh[3]}局`}); }
    const hui=DIZHI_SANHUI.find(g=>[g[0],g[1],g[2]].sort().join('')===t);
    if(hui){ const la=labels?labels[i]:'',lb=labels?labels[j]:'',lc=labels?labels[k]:''; rel.push({cls:'he', text: labels?`${la}${lb}${lc}${hui[0]}${hui[1]}${hui[2]}三会${hui[3]}局`:`${hui[0]}${hui[1]}${hui[2]}三会${hui[3]}局`}); }
  }
  // 半合、拱 分级：三合局中只见两支
  DIZHI_SANHE.forEach(g=>{
    const present=g.slice(0,3).filter(z=>zhis.includes(z));
    if(present.length===2){
      const miss=g.slice(0,3).find(z=>!zhis.includes(z));
      const kind=sanheKind(g, present);
      // 找出是哪两个位置出现
      const idxs = present.map(z=> zhis.indexOf(z)).filter(i=>i>=0);
      const la=labels?labels[idxs[0]]:'', lb=labels?labels[idxs[1]]:'';
      let core, full;
      if(kind==='shengwang'){ core=`${present[0]}${present[1]}半合${g[3]}局（生旺，力全）`; full=`${la}${lb}${present[0]}${present[1]}半合${g[3]}局（生旺，力全）`; }
      else if(kind==='wangmu'){ core=`${present[0]}${present[1]}半合${g[3]}局（旺墓，力半）`; full=`${la}${lb}${present[0]}${present[1]}半合${g[3]}局（旺墓，力半）`; }
      else { core=`${present[0]}${present[1]}拱${g[3]}局（虚拱${miss}，待时而发）`; full=`${la}${lb}${present[0]}${present[1]}拱${g[3]}局（虚拱${miss}，待时而发）`; }
      // 半合、拱成局需化神显；化神不显则虚（拱本就虚，不另标）
      if(ctx && kind!=='gong' && !heHuaOK(g[3], ctx.gans||[], zhis, ctx.monthZ||'', null, ctx.siLing)){ core+=`（化神不显，虚）`; full+=`（化神不显，虚）`; }
      rel.push({cls:'he', text: labels?full:core});
    }
  });
  // 刑：统一走全站单一真源 zhiRelTypes（寅申因冲覆盖刑，不单列刑）
  zhis.forEach((z1,i)=>{
    zhis.forEach((z2,j)=>{
      if(i<j && zhiRelTypes(z1,z2).includes('刑')){
        const la=labels?labels[i]:'', lb=labels?labels[j]:'';
        const txt = (z1===z2?`${z1}${z2}自刑`:`${z1}${z2}相刑`);
        rel.push({cls:'xing', text: labels?`${la}${lb}${txt}`:txt});
      }
    });
  });
  const seen=new Set(); const out=[];
  rel.forEach(r=>{ if(!seen.has(r.text)){seen.add(r.text); out.push(r);} });
  return out;
}

/* ---------- 地支藏干 ---------- */
const HIDE = {
  子:['癸'], 丑:['己','癸','辛'], 寅:['甲','丙','戊'], 卯:['乙'],
  辰:['戊','乙','癸'], 巳:['丙','庚','戊'], 午:['丁','己'], 未:['己','丁','乙'],
  申:['庚','壬','戊'], 酉:['辛'], 戌:['戊','辛','丁'], 亥:['壬','甲']
};
/* ---------- 人元司令分野（月令用事日数）----------
   各月支自节入月起，藏干按日数轮流当值，当值者为司令，得令与取格先看司令（渊海子平 论人元司事通行日数）。
   每月三干（或两干）日数合计三十，如寅月戊土七日、丙火七日、甲木十六日；卯月甲木十日、乙木二十日。
   消费方：baziAnalysis 得令（司令之行为准、月支本气并参）与喜用格局模块的司令注记。 */
const SILING = {
  寅:[['戊',7],['丙',7],['甲',16]],
  卯:[['甲',10],['乙',20]],
  辰:[['乙',9],['癸',3],['戊',18]],
  巳:[['戊',7],['庚',7],['丙',16]],
  午:[['丙',10],['己',9],['丁',11]],
  未:[['丁',9],['乙',3],['己',18]],
  申:[['戊',7],['壬',7],['庚',16]],
  酉:[['庚',10],['辛',20]],
  戌:[['辛',9],['丁',3],['戊',18]],
  亥:[['戊',7],['甲',7],['壬',16]],
  子:[['壬',10],['癸',20]],
  丑:[['癸',9],['辛',3],['己',18]]
};
/* 按入节后第几日取司令之干：dayNo 自 1 起，逐段累加日数落段即当值 */
function siLingOf(mz, dayNo){
  const seq=SILING[mz];
  if(!seq||!dayNo||dayNo<1) return null;
  let acc=0;
  for(const [g,n] of seq){ acc+=n; if(dayNo<=acc) return {gan:g, wx:GAN_WX[g], dayNo}; }
  const last=seq[seq.length-1];
  return {gan:last[0], wx:GAN_WX[last[0]], dayNo};
}
/* 由出生时刻所在日取司令：日序 = 该日与前一节入节日相差天数加一；无日期（四柱未确认）时返回 null */
/* 藏干深浅：HIDE 只定"某支藏哪些干"，是成员表，此一层静态不妨；
   各藏干之深浅（发力之多寡）则不恒定，须随出生节令而移，此即本站补算之处。
   辰戌丑未四库居四季之末，所藏杂而不专，深浅随节令的变化尤著：辰藏戊乙癸，春末乙木乘旺、
   癸水为冬之余气渐退、戊土则入夏方起；未戌丑准此，各以所值之季定三味之孰深孰浅。
   故同出一库，月初生与月末生者其藏干深浅并不相同，非一张固定本中余之表所能尽。
   SILING 载月支藏干轮流当值之日数辖段，即节令深浅之真源：辖段中点为其气最深之日，
   出生日离此愈远则气愈薄；本月全无辖段者为寄气，薄至八五折。算法三层相叠：
   (1) 当季旺相休囚死：月支本气定当季之宜忌，旺相者加深、休囚死者转浅，四支通行；
   (2) 司令辖段远近：出生日距某藏干当值辖段之中点愈远则其气愈薄，薄者减至八五折、最深增至一成五；
   (3) 司令当值：出生恰在某干当值之辖段内者，再乘司令权重。
   非四库之支（子午卯酉、寅申巳亥）体气较专，不受此项微调，只行第 (1) 条之旺衰损益。
   返回键为天干、值为权系数之对象，取值恒为正。 */
const HIDE_DEPTH_WX = {旺:1.20, 相:1.10, 休:0.90, 囚:0.80, 死:0.70};
const HIDE_KU = ['辰','戌','丑','未'];                 // 四季库支，藏干杂乱，深浅随节令而移
const HIDE_FAR = 0.85, HIDE_NEAR_FULL = 1.15, HIDE_COMMAND = 1.15;
function hideDepth(z, mz, si){
  const hs=HIDE[z]||[z];
  const out={};
  const siGan=si&&si.gan;
  /* 司令辖段：月支藏干各自当值之日数区间，取 SILING 累加即得 [起, 止] */
  let segs=null;
  if(si && SILING[mz]){
    segs={}; let acc=0;
    SILING[mz].forEach(([g,n])=>{ if(segs[g]==null) segs[g]=[acc+1,acc+n]; acc+=n; });
  }
  const month=wangXiang(mz);
  hs.forEach((h,hi)=>{
    out[h]=(hi===0?0.5:(hi===1?0.3:0.2));
  });
  Object.keys(out).forEach(h=>{ out[h]*=(HIDE_DEPTH_WX[month[GAN_WX[h]]]||1); });
  if(HIDE_KU.indexOf(z)>=0 && segs && si.dayNo!=null){
    Object.keys(out).forEach(h=>{
      const sg=segs[h];
      let f=1;
      if(sg){
        /* 距当值之远近：当值辖段中点为最深，出生日离该中心愈远气愈薄。
           辖段长最多三十日，故以三十日归一化，再夹于八五折与一成五之间。 */
        const mid=(sg[0]+sg[1])/2, spread=(sg[1]-sg[0]+1), half=Math.max(spread,30)/2;
        const dist=Math.abs(si.dayNo-mid);
        f=1+(1-Math.min(1,dist/half))*(HIDE_NEAR_FULL-1);
      }else{
        f=HIDE_FAR;   // 本月不当值者为寄气，薄至八五折
      }
      out[h]*=Math.max(HIDE_FAR,f);
    });
  }
  if(siGan && out[siGan]!=null) out[siGan]*=HIDE_COMMAND;
  return out;
}
/* 取某支某一藏干之深浅权：mz 为月支、si 为 siLingOfSolar 结果（四柱未确认日期时为 null） */
function hideWeightOf(z, h, hs, mz, si){
  const d=hideDepth(z, mz, si);
  if(d[h]!=null) return d[h];
  const hi=(hs||[]).indexOf(h);
  return hi===0?0.5:(hi===1?0.3:0.2);
}
function siLingOfSolar(sol, mz){
  try{
    if(!sol||!sol.getJulianDay||!mz) return null;
    const lunar=sol.getLunar?sol.getLunar():null;
    if(!lunar||!lunar.getPrevJie) return null;
    const jie=lunar.getPrevJie();
    if(!jie||!jie.getSolar) return null;
    const diff=sol.getJulianDay()-jie.getSolar().getJulianDay();
    if(!(diff>=0)) return null;
    const dayNo=Math.floor(diff+1e-6)+1;
    const si=siLingOf(mz, dayNo);
    return si?Object.assign(si,{jie:jie.getName()}):null;
  }catch(e){ return null; }
}

/* ---------- 纳音（六十甲子，逐条释义）----------
 * 来源：三十纳音取象本义（NAYIN_D）系本站依《三命通会·论纳音》《渊海子平》所载纳音取象义例归纳撰写，
 *   非古籍原文照录；每两名纳音共用一条释义，NAYIN_INFO 由 NAYIN_LIST 与 NAYIN_D 对位生成。 */
const NAYIN_LIST = [
  '海中金','炉中火','大林木','路旁土','剑锋金','山头火','涧下水','城头土','白蜡金','杨柳木',
  '泉中水','屋上土','霹雳火','松柏木','长流水','沙中金','山下火','平地木','壁上土','金箔金',
  '覆灯火','天河水','大驿土','钗钏金','桑柘木','大溪水','沙中土','天上火','石榴木','大海水'
];
const NAYIN_D = [
  '藏于深海之金，内敛潜藏，需待时而发，主贵气内蕴。',
  '炉灶之火，炼物成器，主温暖、锻造与内在功力。',
  '山林之木，茂盛成材，主仁厚、有担当、能成事。',
  '道旁之土，承载往来，主踏实、勤劳、得用。',
  '百炼成锋之金，刚锐无比，主威严、果决，刑伤亦带贵。',
  '山之高处火，显耀远方，主声望、光明、外扬。',
  '山涧细流，清澈绵长，主智慧、沉静、积小成。',
  '城墙之土，守卫稳固，主屏障、坚守、权责。',
  '饰物之金，外美内柔，主精巧、文饰、依附得贵。',
  '随风之木，柔韧多姿，主机巧、善变、人缘。',
  '涌泉之水，源源不竭，主灵动、聪慧、生养。',
  '屋顶之土，遮风挡雨，主安宅、庇护、归宿。',
  '雷火，骤发骤止，主骤贵、突变、威势。',
  '耐寒之木，坚贞不朽，主长寿、操守、刚毅。',
  '奔流不息之水，主通达、迁动、不居。',
  '混于沙石之金，淘洗方现，主晚成、勤勉得财。',
  '暮山之火，余晖温婉，主晚景、温和、蓄势。',
  '田园之木，安稳成才，主平和、务实、得地。',
  '墙壁之土，装饰屏障，主内秀、文饰、安稳。',
  '贴饰之金，薄而华美，主表面荣华、虚名浮利。',
  '灯烛之火，照夜引路，主文采、指引、幽明。',
  '银河之水，清贵高远，主聪颖、脱俗、贵气。',
  '驿道之土，通达四方，主交际、奔波、成事。',
  '首饰之金，精致贵重，主温情、情缘、享福。',
  '养蚕之木，实用多益，主勤恳、衣食、技艺。',
  '汇流成溪，主汇聚、交际、成势。',
  '沙里之土，混杂待清，主蕴藏、磨砺、晚发。',
  '太阳之火，普照万物，主光明、磊落、尊贵。',
  '多子之木，繁盛外显，主多才、外华、人丁。',
  '浩瀚之水，包容万物，主胸襟、潜藏、变化。'
];
const NAYIN_MAP = {}, NAYIN_INFO = {};
(function(){
  for(let i=0;i<60;i++){
    const g=GAN[i%10], z=ZHI_ORDER[i%12];
    const name=NAYIN_LIST[Math.floor(i/2)];
    NAYIN_MAP[g+z]=name;
    NAYIN_INFO[name]={wx:name.slice(-1), d:NAYIN_D[Math.floor(i/2)]};
  }
})();
function nayinOf(gz){ return NAYIN_MAP[gz]||''; }

/* ================= 神煞，纳音，十二长生 顶层真源表=================
 * 四张表统一收编"神煞、十二长生、纳音"的基础本义 + 四卡（事业财运、婚姻感情、性格健康、家庭子女）针对性解读 + 古籍依据。
 * 消费约定：四卡神煞、长生、纳音段一律读本表（SHA_MEAN/CS_MEAN_ALL/NAYIN_REL_MEAN/NAYIN_GONG_MEAN 四组表集中于此，集中于此）；
 *   DICT 中神煞、十二长生条目由本表 base 字段生成（排盘表格点击 tooltip 的基础本义继续用，见 DICT 定义后）。
 * 神煞查法、落宫规则仍走 BZ.sha*（bazi-core 推算），本表只管"含义与解读"。
 * ============================================================================= */
const SHA_MEAN = {
  /* ， 吉神贵人（日干、月令类），
   * 主事归位：神煞各有主事领域（古籍本义），非矩阵化。综合解厄吉神（天乙、天德、月德、福星等）四卡各一句；
   * 专主神煞只保留有传统命理依据的方向（如羊刃按宫位分野论日支夫妻、年祖上、月父母、时子孙），
   * 无相关含义的方向一律不写、不输出，严禁生造硬编（消费点 m[area] 字段存在性过滤，代码零改动）。
   * 判定方法：结合大模型（《三命通会》《渊海子平》等古籍知识）核对，宁缺毋滥。
   * 标源口径：古籍有明文可据者 src 记其篇目；古籍无明文、由本站按传统推演补足者 src 记"本站依古法推演"，不冒称古籍原文。
   * 依据：《三命通会》神煞各论，羊刃"在年祖上破败、在月父母刑伤、在日夫妻不和、在时子孙不肖"按宫位分野；
   * 咸池主酒色情欲、驿马主动迁奔波、华盖主孤高技艺，神煞天然只在一二领域论事。 */
  '天乙贵人':{base:'命中最吉之神，主逢凶化吉、得贵人相助，日干见特定地支即得（《三命通会》：天乙乃天上之神，吉神之最）。庚日取支有丑未与寅午两说，本站两说并列同出',career:'多遇贵人、事业得助，宜借力上位',marry:'得长辈媒妁之助、婚缘有贵人牵线',health:'逢凶化吉、得医得助，病厄易解',family:'父母为贵人、得长辈荫庇',src:'《三命通会·论天乙贵人》'},
  '天乙贵人（另派）':{base:'甲戊兼牛羊、庚辛逢虎马取法，庚日取寅午（甲戊丑未、庚辛寅午），余九干与《三命通会》派同，主逢凶化吉、得贵人相助。与《三命通会》派分歧只在庚字，本站两说并列同出',career:'多遇贵人、事业得助，宜借力上位',marry:'得长辈媒妁之助、婚缘有贵人牵线',health:'逢凶化吉、得医得助，病厄易解',family:'父母为贵人、得长辈荫庇',src:'《玉匣记》贵人月份方位歌'},
  '太极贵人':{base:'主聪明好学、喜神秘玄学，遇难有贵人扶（《三命通会》：太极者太初之极，主心性圆融）',career:'多遇明师贵人、思虑深远，宜谋定后动',src:'《三命通会·论太极贵人》'},
  '福星贵人':{base:'主一生福寿安康、多平安顺遂（《三命通会》：福星主福禄安闲）',career:'平安得福、处事顺遂，利稳守成业',marry:'姻缘顺遂、少波折',health:'福体安康、少病厄',family:'家宅安泰、亲缘和顺',src:'《三命通会·论福星贵人》'},
  '天厨贵人':{base:'食神之禄位，主衣食丰足、厨艺宴享之福（《三命通会·论天厨》）',career:'衣食丰足、利餐饮饮食之业',family:'家道殷实、餐食丰裕',src:'《三命通会·论天厨贵人》'},
  '文昌贵人':{base:'主聪明好学、利文途考试，日干见特定地支为文昌（《渊海子平》：文昌主文贵）',career:'利考试进修、文才立身，宜文书案牍之业',src:'《渊海子平·论文昌》'},
  '学堂':{base:'日干长生之地，主聪慧好学、有文才，如人入学堂受教（《三命通会·论学堂词馆》）',career:'利学业深造、有真才实学，宜学术专技',src:'《三命通会·论学堂词馆》'},
  '词馆':{base:'食神之禄位（与天厨同源），主文章、才学、利科名（《三命通会·论学堂词馆》）',career:'利文章功名、才学受用，宜文教出版',src:'《三命通会·论学堂词馆》'},
  '国印贵人':{base:'正印之禄位，主掌印、权柄、诚信，宜公门公职（《三命通会·论国印》）',career:'掌印信、宜公职文书，名分有凭',src:'《三命通会·论国印贵人》'},
  '禄神':{base:'日干临官之地，主俸禄、安稳、享福，为养命之源（《三命通会·论禄》）',career:'俸禄安稳、居官得禄，衣食有源',family:'家底殷实、衣食无忧',src:'《三命通会·论禄》'},
  '暗禄':{base:'日干禄位之六合支，主暗中有福、贵人暗助（《渊海子平·论暗禄》）',career:'暗得俸禄、偏财有源，闷声得利',family:'家底暗中厚实',src:'《渊海子平·论暗禄》'},
  '金舆':{base:'日干之金舆（舆者车也），主富贵荣华、得妻财之助（《三命通会·论金舆》）',career:'车马之福、出行得利，人脉通达',marry:'婚嫁排场、得舆服之荣，配偶助力',src:'《三命通会·论金舆》'},
  '华盖':{base:'主聪明孤高、喜艺术宗教玄学，性近僧道、孤芳自赏（《三命通会·论将星华盖》：多主孤寡）',career:'技艺专精、好玄学数术，宜专业深耕',marry:'感情偏出世、宜精神契合',health:'性孤喜静、防孤郁，宜主动社交',src:'《三命通会·论将星华盖》'},
  '天德贵人':{base:'月支对应之德神，主转危为安、逢凶化吉，最解凶煞（《三命通会·论天德贵人》）',career:'逢凶化吉、德望服众，危中有救',marry:'婚姻有德解、化险为夷',health:'病得化解、厄难有解',family:'家宅得庇、平安顺遂',src:'《三命通会·论天德贵人》'},
  '月德贵人':{base:'月支三合局之阳干，主仁慈、化灾、添福（《三命通会·论月德贵人》）',career:'慈和得助、逢凶化吉，人缘为福',marry:'夫妻仁和、少口角',health:'病得化解、体气安和',family:'家宅平安、亲慈子孝',src:'《三命通会·论月德贵人》'},
  '天德合':{base:'天德之干取其五合之干（四维之月则以所合之支代干），吉同天德而力稍逊，主逢凶化吉、和合助益，无天德而有天德合亦能解厄（《协纪辨方书·义例》天德表之合干）',career:'逢凶化吉、和合得助，危中有人解围',marry:'婚缘得和合、嫌隙易解',health:'灾病有解、得医得助',family:'家宅得和、亲缘化解隔阂',src:'《协纪辨方书·义例》'},
  '月德合':{base:'月德之干取其五合之干（寅午戌月丙合辛、申子辰月壬合丁、亥卯未月甲合己、巳酉丑月庚合乙），吉同月德而力稍逊，主和合、助益、化灾（《协纪辨方书·义例》月德表之合干）',career:'慈和得助、人和事顺，宜以柔克刚',marry:'夫妻和合、口角易散',health:'病得化解、体气安和',family:'家宅和睦、亲邻相助',src:'《协纪辨方书·义例》'},
  '天赦':{base:'春戊寅、夏甲午、秋戊申、冬甲子，主罪过消解、逢凶化吉（《三命通会·论天赦》）',career:'罪过可赦、事多转机，危中有救',health:'灾厄易解、逢凶化吉',src:'《三命通会·论天赦》'},
  '三奇贵人':{base:'天干顺布甲戊庚、乙丙丁、壬癸辛，主奇才异能、富贵清奇（《三命通会·论三奇》）',career:'格局清奇、人中之秀、异路功名',src:'《三命通会·论三奇》'},
  '德秀贵人':{base:'月令三合局五行透干，主慈善、聪秀、逢凶化吉（《三命通会·论德秀》）',career:'才秀德备、利文途清贵',family:'子女秀慧、家教有方',src:'《三命通会·论德秀贵人》'},
  /* ， 武权类 ， */
  '将星':{base:'三合局之中神，主组织领导才能、有权威（《三命通会·论将星华盖》）',career:'掌权统御、有领导才，宜管理军警之业',src:'《三命通会·论将星华盖》'},
  '羊刃':{base:'日干禄前一辰，气盛越分之位，刚烈逞强，吉则掌权、凶则伤灾，主伤残刑法之灾宜制。取法从禄前一辰一说，《三命通会·卷三·论羊刃》引《三车》羊刃常居禄前一辰，《渊海子平·论阳刃》《神峰通考·羊刃歌》并同；阴干另有从帝旺之位取刃一法，别见一条',career:'掌权果决、敢作敢为，宜武职竞争',marry:'羊刃临日支主夫妻不和，性刚易争、宜多让（宫位分野）',health:'性刚易伤、男防血光女防刑克',family:'羊刃临年祖上破败、月父母刑伤、时子孙不肖，家防刚烈宜柔济（宫位分野）',src:'《三命通会·卷三·论羊刃》'},
  '羊刃（帝旺位）':{base:'羊刃之别一取法，从日干十二长生帝旺之位取刃，阴干逆行故乙寅、丁巳、己巳、辛申、癸亥，刚烈逞强同论而阴干所落即帝旺，吉则掌权、凶则伤灾。与禄前一辰一说分歧只在阴干，两法各依其取位分别出之',career:'掌权果决、敢作敢为，宜武职竞争',marry:'羊刃临日支主夫妻不和，性刚易争、宜多让（宫位分野）',health:'性刚易伤、男防血光女防刑克',family:'羊刃临年祖上破败、月父母刑伤、时子孙不肖，家防刚烈宜柔济（宫位分野）',src:'本站依古法推演'},
  '魁罡':{base:'庚戌、庚辰、壬辰、戊戌四日，主刚烈果决、掌权、性严（《三命通会·论魁罡》）',career:'性刚果决、掌权有声，宜纪律之业',health:'性刚气盛、宜疏解情绪',src:'《三命通会·论魁罡》'},
  '金神':{base:'乙丑、己巳、癸酉三日，主刚毅、武贵，遇火乡发福（《三命通会·论金神》）',career:'刚毅有为、逆境奋发，遇火乡发福',src:'《三命通会·论金神》'},
  '进神':{base:'甲子、甲午、己卯、己酉四日，其气方进，主奋发向前、性急果决，谋事一往无前（《三命通会·论进神》）',career:'敢闯敢进、乘势而上，宜开创进取之事',marry:'感情主动、进展神速，防急进而失稳',src:'《三命通会·论进神》'},
  '退神':{base:'壬辰、壬戌、戊辰、戊戌四日，其气方退，主进退反复、谋事先难后易，防半途而废（《三命通会·论退神》）。四日与魁罡两见壬辰、戊戌，刚中带退，两神同出、参看不混',career:'事多反复、宜谋定后动，忌急进频改',marry:'感情易聚散反复，宜稳字当头',src:'《三命通会·论退神》'},
  /* ， 财禄类 ， */
  '驿马':{base:'三合局冲位，主变动、远行、奔波，动中得财（《三命通会·论驿马》：驿马者动也）',career:'好动、宜外出发展，奔波中求财求学',marry:'聚少离多、姻缘或在他乡',health:'防车马出行之险，宜慎旅途',family:'早年或随家迁徙',src:'《三命通会·论驿马》'},
  '破碎煞':{base:'主破败耗散、财物有损，做事多波折（《渊海子平·论破碎》）',career:'防破财损耗，理财宜保守',family:'家财防耗、宜节俭',src:'《渊海子平·论破碎》'},
  '十恶大败':{base:'十日大败，主花钱无度、仓库空虚（《三命通会·论十恶大败》）',career:'防财库虚耗、不宜冒进求财',family:'家财防空、宜勤俭',src:'《三命通会·论十恶大败》'},
  '劫煞':{base:'三合局绝位，主狡黠多变、偶有不测劫夺（《三命通会·论劫煞》）',career:'财防劫夺、动中防失',health:'防意外劫夺、出行谨慎',src:'《三命通会·论劫煞》'},
  '元辰':{base:'年支查余支，主耗损、口舌、颠倒不安，性喜酒色（《三命通会·论元辰》）',career:'防是非暗昧、口舌耗损',marry:'防情缘暗昧、口角是非',health:'防心神不宁、酒色伤身',family:'家防口舌、宜静守',src:'《三命通会·论元辰》'},
  '勾煞':{base:'阳男阴女命前三辰、阴男阳女命后三辰，主勾连牵绊、是非、刑狱之灾（《三命通会·卷三·论勾绞》：勾绞主刑狱、勾连、是非之灾）',career:'防勾连是非、合同牵绊',health:'防官非缠身、宜明断',family:'家防纠缠、宜明断',src:'《三命通会·卷三·论勾绞》'},
  '绞煞':{base:'与勾煞同出，阳男阴女命后三辰、阴男阳女命前三辰，主绞绕困顿、身心不宁（《三命通会·卷三·论勾绞》：勾绞主刑狱、勾连、是非之灾）',career:'防纠缠官非、困顿阻隔',health:'防身心不宁、宜舒展',src:'《三命通会·卷三·论勾绞》'},
  /* ， 情缘类（婚恋神煞）， */
  '红鸾':{base:'主婚恋喜庆、姻缘早动，桃花之正配（《星平会海》：红鸾主婚配喜庆）',marry:'桃花喜庆、姻缘早动，婚缘有喜',src:'《星平会海》'},
  '天喜':{base:'主喜事临门、化解忧疑，与红鸾相辅（《星平会海》：天喜主喜庆）',marry:'婚恋多喜庆、喜事临门',src:'《星平会海》'},
  '桃花':{base:'一名咸池，主异性缘、情欲、人缘，吉则潇洒多情、凶则风流惹祸（《三命通会·卷三·论咸池》：多性巧、耽酒色，查法申子辰见酉、寅午戌见卯、巳酉丑见午、亥卯未见子）',career:'人缘旺、宜社交公关之业',marry:'人缘异性缘佳、须防纷扰',health:'防酒色耗神、宜节制',src:'《三命通会·卷三·论咸池》'},
  '红艳煞':{base:'主异性缘浓、风情多欲，亦主浪漫才情（《渊海子平·论红艳》）',career:'才情浪漫、宜文艺之业',marry:'情缘外露、易有偏缘，宜守正',src:'《渊海子平·论红艳》'},
  '孤鸾':{base:'又名孤鸾煞。主女克夫、男克妻，婚姻多迟或多变（《渊海子平·论孤鸾》）',marry:'婚姻宜迟、宜多沟通经营',health:'性孤防郁、宜外向',src:'《渊海子平·论孤鸾》'},
  '阴差阳错':{base:'主婚姻不顺、门户差错、是非牵缠（《三命通会·论女命》）',career:'事多阴错阳差、宜守正',marry:'婚缘迟误、宜包容晚成',src:'《三命通会·论女命》'},
  '孤辰':{base:'主孤僻少合、六亲缘薄，男女皆忌、主迟婚或离群（《三命通会·论孤辰寡宿》）',marry:'婚缘宜迟、性孤',health:'性孤防郁、宜外向社交',family:'六亲缘淡、宜主动亲近',src:'《三命通会·论孤辰寡宿》'},
  '寡宿':{base:'主孤寡冷清、夫妻缘浅，与孤辰并见尤甚（《三命通会·论孤辰寡宿》）',marry:'婚缘宜迟、性孤',family:'子女缘偏薄、宜用心维系',src:'《三命通会·论孤辰寡宿》'},
  '八专':{base:'八日专气，主情欲偏重、夫妻恩深亦易纠葛（《三命通会·论八专》）',marry:'情欲偏重、宜节制，恩深亦易纠葛',src:'《三命通会·论八专》'},
  '九丑':{base:'九丑日生人，主容貌秀丽、多情，然感情易生波折（《三命通会·论九丑》）',career:'才貌双全、宜台前之业',marry:'感情多波、宜慎宜晚',src:'《三命通会·论九丑》'},
  '童子':{base:'童子煞（查日支、时支：季节句春秋生人见寅子、冬夏生人见卯未辰；纳音句金木命见午卯、水火命见酉戌、土命见辰巳），民俗主姻缘迟滞、体弱多磨，仅供民俗参考（《渊海子平》民俗神煞）',marry:'婚姻迟缓、恋爱波折多，晚婚或易离婚，但并非注定孤寡',health:'主从小体弱多病、或有慢性怪病之扰；心思敏感多思、好神秘之学或艺术天赋较高',src:'《渊海子平》民俗神煞'},
  /* ， 伤灾类 ， */
  '血刃':{base:'血刃临支，主血光刑伤，防刀伤、手术、产厄（《三命通会》血刃歌诀）',career:'宜避刀兵之业、慎风险',health:'防血光、手术、意外伤，出行运动谨慎',src:'《三命通会》血刃歌诀'},
  '血刃（盲派）':{base:'盲派以羊刃之冲取血刃，临运防外伤血光、出行留意。与通书按日干起之血刃歌诀属不同体系，两法并见各具其义',career:'宜避刀兵之业、慎风险',health:'防血光、手术、意外伤，出行运动谨慎',src:'盲师口传，段建业整理体系'},
  '禄':{base:'盲派口诀神煞名，即通书禄神：日干临官之地，逢禄得禄，禄为财官之本，力有所归',career:'俸禄安稳、居官得禄，衣食有源',family:'家底殷实、衣食无忧',src:'《三命通会·论禄》，盲派名禄'},
  '飞刃':{base:'羊刃对冲之地，性烈易伤，主血光刑伤（《三命通会·论羊刃》衍）',career:'宜避风险行业、慎动',health:'防血光意外伤、宜谨慎',src:'《三命通会·论羊刃》衍'},
  '天医':{base:'月支后一位，主医药、逢凶化吉，多从事医卜星相或体弱得医（《三命通会·论天医》）',career:'宜医药养生之业、救人得福',health:'与医药有缘、弱处得医',src:'《三命通会·论天医》'},
  '灾煞':{base:'与将星对冲，主灾患刑伤、防意外血光（《三命通会·论灾煞》）',career:'防灾祸变故、宜稳守',health:'防灾厄意外、慎出行',src:'《三命通会·论灾煞》'},
  '亡神':{base:'主心思深沉、谋略，过旺则易惹官非口舌（《三命通会·论亡神》）',career:'谋略深沉、宜幕后策划',family:'家宅宜静、防口舌',src:'《三命通会·论亡神》'},
  '天罗':{base:'戌亥为天罗，主困滞、网罗，男命尤忌（《三命通会·论天罗地网》）',career:'防困滞网罗、官非之灾',health:'防牢狱官非之灾、慎行',src:'《三命通会·论天罗地网》'},
  '地网':{base:'辰巳为地网，主拘束、困顿，女命尤忌（《三命通会·论天罗地网》）',career:'防拘束困顿、宜破局',health:'防牢狱官非之灾、慎行',src:'《三命通会·论天罗地网》'},
  '流霞':{base:'日干所主之霞光煞（己日见午等），主酒色、血光（《渊海子平·论流霞》）',career:'防酒色误事、慎应酬',health:'防血光、产厄，男防酒色女防产',src:'《渊海子平·论流霞》'},
  '丧门':{base:'主孝服丧事、阴晦之忧，宜谨慎避争（《渊海子平》流年神煞）',family:'防家中有哀、宜慎丧祭',src:'《渊海子平》流年神煞'},
  '吊客':{base:'主吊唁哀戚、是非纠缠（《渊海子平》流年神煞）',family:'防吊唁之忧、宜慎',src:'《渊海子平》流年神煞'},
  '披麻':{base:'年支后三位，主孝服丧事、破财伤病（《渊海子平》流年神煞）',health:'防伤病、宜护养',family:'防孝服之忧、宜慎',src:'《渊海子平》流年神煞'},
  '官符':{base:'当生太岁前五辰，日时遇之，主官府文书、词讼是非之扰（《三命通会·卷三·总论诸神煞》：官符煞，取太岁前五辰，是日时遇之）',career:'防官非词讼、文书牵累，宜守法循章',src:'《三命通会·卷三·总论诸神煞》'},
  '病符':{base:'当生太岁后一辰，主疾病灾晦，行年遇之亦然（《三命通会·卷三·总论诸神煞》：病符煞，取太岁后一辰，是犯者多疾病）',health:'主多疾病之扰，宜调养固本、防旧疾反复',src:'《三命通会·卷三·总论诸神煞》'},
  /* ， 日格类 ， */
  '十灵日':{base:'甲辰、乙亥、丙辰、丁酉、戊午、庚戌、庚寅、辛亥、壬寅、癸未十日，主灵慧聪颖、悟性高、近五术玄学（《渊海子平》日格）',career:'性灵慧、宜术数玄学策划之业',src:'《渊海子平》日格'},
  '六秀日':{base:'丙午、丁未、戊子、戊午、己丑、己未六日，主聪明秀气、才貌双全、人缘佳（《渊海子平》日格）',career:'才貌清秀、利文艺台前之业',marry:'姿仪动人、缘多人喜',src:'《渊海子平》日格'},
  /* ， 日格废转类（凶） ， */
  '四废':{base:'春庚申辛酉、夏壬子癸亥、秋甲寅乙卯、冬丙午丁巳，四季各有废日，日柱逢之主身弱多病、百事无成（《三命通会·卷三·论四废》）。逢生旺之岁运可扶起，逢死绝之岁运尤忌',career:'精力不济、谋事难成，宜守不宜攻',health:'主身弱多病，宜护养固本',src:'《三命通会·卷三·论四废》'},
  '天转':{base:'春乙卯、夏丙午、秋辛酉、冬壬子，五行极旺而当令转极之日，盛极而衰，主大凶，忌出行、经商、建筑、嫁娶。日柱逢之，格局有制者减其凶',career:'盛极防折、宜守成避险，忌冒进扩张',health:'防突发之厄、出行宜慎',src:'《三命通会·卷三》'},
  '地转':{base:'春辛卯、夏戊午、秋癸酉、冬丙子，与天转同类，五行极旺而转，主大凶，格局无制者多磨难。日柱逢之，与天转同参',career:'防反复折腾、宜稳守待时',health:'防积劳成疾、宜调养',src:'《三命通会·卷三》'}
};

/* 十二长生 顶层真源表：十二长生状态 → {base 本义, 四卡解读, src 古籍}
 * 消费约定：婚姻卡 CS_MEAN/CS_MARRY 收编于此（marry 字段）；健康卡日支元气注读 health；
 *   家庭卡年支、时支长生注读 family；事业卡 PILLAR_CS_NOTE（长生×柱位矩阵）与 XI_CS_NOTE（喜用强弱）为
 *   柱位、强弱专用微调、保留消费本表 base；DICT 长生条目由本表 base 生成（tooltip 用）。
 * 依据：长生十二宫出《五行大义》《渊海子平·论长生》，三命通会"五行生旺衰绝"承其说。
 */
const CS_MEAN_ALL = {
  '长生':{base:'万物始生，如人之初生，主生机、朝气、发端（《渊海子平·论长生》）',career:'根基初立、事业起步，宜开创新局',marry:'婚缘有生发之机，关系易见成长',health:'元气初生、生机旺，宜顺势养正',family:'家运始兴、新添人丁之喜',src:'《渊海子平·论长生》'},
  '沐浴':{base:'如婴儿洗浴，主风流、脱败，亦主新局初成之脆弱（《渊海子平·论沐浴》）',career:'新局未稳、防骄纵失机，宜谦持',marry:'感情易波动、须专一，防露水缘',health:'气血外浮、防酒色耗神',family:'家运初立未稳、防外扰',src:'《渊海子平·论沐浴》'},
  '冠带':{base:'如人加冠束带，主成长、名誉渐立（《渊海子平·论冠带》）',career:'名位渐立、才学受用，宜竞取功名',marry:'配偶得体、关系成形稳定',health:'元气渐充、体魄渐健',family:'家声渐起、子弟成才',src:'《渊海子平·论冠带》'},
  '临官':{base:'如人出仕，主自立、有权、得名利（《渊海子平·论临官》）',career:'自立掌权、得名利之位，宜乘势而进',marry:'配偶自立有成、婚姻得力',health:'元气旺盛、精力充沛',family:'家道自立、门庭得势',src:'《渊海子平·论临官》'},
  '帝旺':{base:'如人壮年极盛，主精力充沛、事业顶峰，过则易折（《渊海子平·论帝旺》）',career:'事业顶峰、势不可挡，然盛极防折',marry:'夫妻宫当令、关系主导力强',health:'元气极旺、然过旺防亢',family:'家运极盛、防盛极而衰',src:'《渊海子平·论帝旺》'},
  '衰':{base:'盛极而衰，主气力减弱、守成（《渊海子平·论衰》）',career:'攻势转守、宜守成聚势，不宜冒进',marry:'婚姻气弱、须主动经营',health:'元气转弱、宜养守',family:'家运转平、宜守成',src:'《渊海子平·论衰》'},
  '病':{base:'主虚弱、困顿，需养（《渊海子平·论病》）',career:'事多困顿、宜养精蓄锐待时',marry:'感情易生嫌隙、多体贴沟通',health:'元气偏弱、易倦怠，宜调养',family:'家运有滞、宜养息',src:'《渊海子平·论病》'},
  '死':{base:'主静止、终结，非凶，乃旧气收敛、新气未萌之过渡（《渊海子平·论死》）',career:'旧局收敛、新机未萌，宜守静待时',marry:'感情偏淡、宜培养',health:'元气内敛、宜静养固本',family:'家运收敛、宜积蓄待新',src:'《渊海子平·论死》'},
  '墓':{base:'如入库收藏，主收敛、积蓄，亦为归宿（《渊海子平·论墓》）',career:'积累成库、宜收成储势，勿泄其库',marry:'感情内敛慢热、宜晚婚经营',health:'元气藏蓄、宜固本防郁',family:'家资入库、宜积累传家',src:'《渊海子平·论墓》'},
  '绝':{base:'主断绝、潜伏，旧气已尽、新气未生（《渊海子平·论绝》）',career:'旧路已断、新机待萌，宜蛰伏转型',marry:'情缘易绝、须主动维系',health:'元气潜伏、宜静养待复',family:'家运潜伏、宜蓄力',src:'《渊海子平·论绝》'},
  '胎':{base:'如受孕，主新机萌动、酝酿（《渊海子平·论胎》）',career:'新机酝酿、宜规划布局，静待其发',marry:'缘起微弱、宜渐次培养',health:'新气始萌、宜培元',family:'家运怀新、人丁有望',src:'《渊海子平·论胎》'},
  '养':{base:'如胎养，主滋养、待发，蓄势阶段（《渊海子平·论养》）',career:'蓄势待发、宜养才储力',marry:'关系需养护、宜温和经营',health:'元气待养、宜进补',family:'家运养息、蓄势待兴',src:'《渊海子平·论养》'}
};

/* 纳音五行与日主生克关系 顶层真源表：{base 本义, 四卡解读}
 * 消费约定：婚姻 naNote / 健康 relNote / 家庭纳音段、事业日柱纳音 一律读本表；
 *   六十甲子纳音逐条本义仍走 NAYIN_INFO（tooltip 用）。
 * 标源口径：纳音取象本义见《三命通会·论纳音》；然“以纳音五行与日主正五行论生克”一法，两书无明文成说，
 *   属本站按纳音独立辅助地位所作推演，故各条 src 统一记“本站依古法推演”，不冒称古籍原文。
 */
const NAYIN_REL_MEAN = {
  '生日主':{base:'纳音之气生日主，如母之养子，主得外助、根基有养',career:'纳音生日主，事业得滋养、根基稳、贵人暗助',marry:'配偶宫纳音生日主，关系得助、对方滋养自身',health:'纳音生日主，体质得补、先天得养',family:'纳音生日主，家运得补、祖荫有情',src:'本站依古法推演'},
  '克日主':{base:'纳音之气克日主，如官之制身，主受制、须自强调和',career:'纳音克日主，事业有制、压力偏重，宜以实力化解',marry:'配偶宫纳音克身，配偶气质偏冷、关系对日主有约束，宜温润调和',health:'纳音克日主，体质受制、宜养护',family:'纳音克日主，家运有制、宜以和济之',src:'本站依古法推演'},
  '日主所生':{base:'日主之纳音生外，主付出、泄耗，宜量力而为',career:'日主纳音生外，事业多付出、利创造开拓',marry:'日主生配偶宫纳音，关系中日主多付出、易为对方耗神',health:'纳音泄日主，精力多耗、宜节劳',family:'日主纳音生家，为家付出、宜量力',src:'本站依古法推演'},
  '日主所克':{base:'日主之纳音克外，主得制、驾驭，宜防独断',career:'日主纳音克外，事业可驾驭掌控、宜掌主导',marry:'日主克配偶宫纳音，关系中日主占主导、注意不要独断',health:'纳音为日主所克，体气易过用、宜疏泄有度',family:'日主纳音制家，家计由自身主导、宜宽和',src:'本站依古法推演'},
  '比和':{base:'纳音与日主同气，主同气相扶、相处平顺',career:'纳音与日主比和，事业平稳、同气相助',marry:'配偶宫纳音与日主比和，相处平顺',health:'纳音与日主比和，体质平和、以常养为要',family:'纳音与日主比和，家运平顺、亲缘和合',src:'本站依古法推演'}
};
/* 纳音六亲宫 顶层真源表：禄命古法以年命纳音为身，四柱纳音分主四宫。
 *   年纳音＝祖上根基（称“年命”，为全局本位）、月纳音＝父母兄弟宫、日纳音＝夫妻宫、时纳音＝子息宫。
 *   各宫以“本柱纳音相对年命纳音之向”论向背，键与 wxRel(年命, 本柱).rel 同口径：
 *   生我＝本柱生年命、我生＝年命生本柱、克我＝本柱克年命、我克＝年命克本柱、比和＝同气；
 *   倾向沿用 wxRel 的 tone（吉、耗、制、得、平）。
 *   两字段各归其位（同 SHA_MEAN 四卡式）：
 *     gong ＝六亲宫释义，供纳音深度模块“六亲宫”表（言父母兄弟、夫妻、子息）；
 *     stage＝阶段释义，供事业财运议题纳音段（月主青年、时主晚运，只言运程向背，不谈六亲称谓）。
 *   禁另建同义表；日宫不入事业卡，故只有 gong。 */
const NAYIN_GONG_MEAN = {
  月:{ '生我':{gong:'父母兄弟之纳音生助年命，青年得家荫、根基有扶', stage:'月柱纳音生助年命，青年得荫助、根基有扶，利技艺学业起步'},
       '我生':{gong:'年命生及父母兄弟之纳音，青年多付出、根基荫及亲长', stage:'年命生及月柱纳音，青年多付出、宜稳扎积累'},
       '克我':{gong:'父母兄弟之纳音克年命，青年家计有制、宜自持自立', stage:'月柱纳音克年命，青年有制、宜自持自立'},
       '我克':{gong:'年命克父母兄弟之纳音，青年由自身主导、亲长顺其意', stage:'年命克月柱纳音，青年由自身主导、宜主动开拓'},
       '比和':{gong:'父母兄弟之纳音与年命同气，青年平顺、亲缘和合', stage:'月柱纳音与年命同气，青年平顺、宜顺势经营'} },
  日:{ '生我':{gong:'夫妻宫纳音生助年命，配偶之质补益自身、婚姻有助'},
       '我生':{gong:'年命生及夫妻宫纳音，婚姻中自身多付出、易为对方费心'},
       '克我':{gong:'夫妻宫纳音克年命，配偶气质偏制、宜温润调和'},
       '我克':{gong:'年命克夫妻宫纳音，婚姻中自身占主导、宜防独断'},
       '比和':{gong:'夫妻宫纳音与年命同气，相处平顺、缘分稳固'} },
  时:{ '生我':{gong:'子息之纳音生助年命，晚运得子女之益、根基延于后', stage:'时柱纳音生助年命，晚运得益助、宜守成'},
       '我生':{gong:'年命生及子息之纳音，晚年为子女付出、荫及后代', stage:'年命生及时柱纳音，晚年多付出、宜量力'},
       '克我':{gong:'子息之纳音克年命，晚运有制、宜循序交接', stage:'时柱纳音克年命，晚运有制、宜沉潜蓄势'},
       '我克':{gong:'年命克子息之纳音，晚年由自身主导、子息顺其意', stage:'年命克时柱纳音，晚年由自身主导、宜早作布局'},
       '比和':{gong:'子息之纳音与年命同气，晚运平顺、嗣息和合', stage:'时柱纳音与年命同气，晚运平顺、宜沉淀蓄养'} }
};
if(typeof window!=='undefined'){ window.SHA_MEAN=SHA_MEAN; window.CS_MEAN_ALL=CS_MEAN_ALL; window.NAYIN_REL_MEAN=NAYIN_REL_MEAN; window.NAYIN_GONG_MEAN=NAYIN_GONG_MEAN; window.GAN_NATURE=GAN_NATURE; window.WX_SIXIANG=WX_SIXIANG; }

/* ---------- 十神（同五行异干比肩、劫财）---------- */
function tenGod(dg, og){
  if(dg===og) return '比肩';
  const yin = s=>YANG.indexOf(s)>=0;
  const same = yin(dg)===yin(og);
  const dw=GAN_WX[dg], ow=GAN_WX[og];
  if(dw===ow) return same?'比肩':'劫财';            // 同五行异干
  if(WX_SHENG[dw]===ow) return same?'食神':'伤官';   // 我生
  if(WX_KE[dw]===ow)   return same?'偏财':'正财';    // 我克
  if(WX_SHENG[ow]===dw) return same?'偏印':'正印';   // 生我
  if(WX_KE[ow]===dw)   return same?'七杀':'正官';    // 克我
  return '';
}
/* 具体十神名  类别（与扶抑用神 xi/ji 的类别一致：比劫、食伤、财星、官杀、印星） */
function shenCat(t){
  if(t==='比肩'||t==='劫财') return '比劫';
  if(t==='食神'||t==='伤官') return '食伤';
  if(t==='正财'||t==='偏财') return '财星';
  if(t==='正官'||t==='七杀'||t==='七杀（偏官）') return '官杀';
  if(t==='正印'||t==='偏印'||t==='偏印（枭神）') return '印星';
  return t;
}

/* ---------- 详情词典 ---------- */
const DICT = {
  /* 十神 */
  '比肩':{t:'比肩',d:'与日主同五行同阴阳的天干。代表同辈、朋友、自我意识，主帮扶。'},
  '劫财':{t:'劫财',d:'与日主同五行异阴阳的天干。代表兄弟、竞争、破耗，亦助身但易争财。'},
  '食神':{t:'食神',d:'日主所生、同阴阳者。代表才华、口福、表达，性情温和为福神。'},
  '伤官':{t:'伤官',d:'日主所生、异阴阳者。代表聪明外露、叛逆创新，克官杀。'},
  '正财':{t:'正财',d:'日主所克、同阴阳者。代表稳定收入、妻子（男命）、务实。'},
  '偏财':{t:'偏财',d:'日主所克、异阴阳者。代表横财、父亲、交际、意外之财。'},
  '正官':{t:'正官',d:'克日主、同阴阳者。代表事业、名利、约束、丈夫（女命）。'},
  '七杀':{t:'七杀（偏官）',d:'克日主、异阴阳者。代表压力、权威、魄力，亦为小人灾厄。'},
  '正印':{t:'正印',d:'生日主、同阴阳者。代表母亲、学识、庇护，为贵人福神。'},
  '偏印':{t:'偏印（枭神）',d:'生日主、异阴阳者。代表冷门才学、孤独，过旺为枭神夺食。'},
  /* 六亲（十神归组，量化模块点击释义用） */
  '比劫':{t:'比劫（兄弟）',d:'比肩与劫财的合称，六亲属兄弟、同辈，含日主自身。代表兄弟姐妹、朋友、同事、竞争与分夺；与日主同气，主帮扶也主争财。'},
  '食伤':{t:'食伤（子孙）',d:'食神与伤官的合称，六亲属子孙、晚辈，为日主所生。代表子女、才华、口才、技艺与表达；生财之源，亦泄日主之气。'},
  '财星':{t:'财星（妻财）',d:'正财与偏财的合称，六亲属妻财，为日主所克。代表财富、资产、妻子（男命）、父亲（偏财）；养命之源，亦耗日主。'},
  '官杀':{t:'官杀（官鬼）',d:'正官与七杀的合称，六亲属官鬼，为克日主者。代表事业、名望、丈夫（女命）、管束与压力；成格为贵，过旺为灾。'},
  '印星':{t:'印星（父母）',d:'正印与偏印的合称，六亲属父母、长辈，为生日主者。代表母亲、学识、庇护与贵人；正印为福，偏印过旺为枭神夺食。'},
  /* 神煞（日干类） */
  '天乙贵人':{t:'天乙贵人',d:'命中最吉之神，主逢凶化吉、得贵人相助。日干见特定地支即得。'},
  '文昌贵人':{t:'文昌贵人',d:'主聪明好学、利文途考试。日干见特定地支为文昌。'},
  '文昌':{t:'文昌贵人',d:'主聪明好学、利文途考试。'},
  '羊刃':{t:'羊刃',d:'日干禄前一辰，气盛越分之位，刚烈逞强，吉则掌权、凶则伤灾。男防血光，女防刑克。取法从禄前一辰一说，见《三命通会·卷三·论羊刃》与《神峰通考·羊刃歌》。'},
  '禄神':{t:'禄神',d:'日干临官之地，主俸禄、安稳、享福，为养命之源。'},
  '太极贵人':{t:'太极贵人',d:'主聪明好学、喜神秘玄学，遇难有贵人扶。'},
  '福星贵人':{t:'福星贵人',d:'主一生福寿安康，多平安顺遂。'},
  '天厨贵人':{t:'天厨贵人',d:'食神之禄位，主衣食丰足、厨艺宴享之福。'},
  '飞刃':{t:'飞刃',d:'羊刃对冲之地，性烈易伤，主血光刑伤，须防意外。'},
  '红艳煞':{t:'红艳煞',d:'主异性缘浓、风情多欲，亦主浪漫才情，桃花之外又一重情缘。'},
  '天医':{t:'天医',d:'月支后一位（如午月见巳）。主医药、逢凶化吉，多从事医卜星相或体弱得医。'},
  '流霞':{t:'流霞',d:'日干所主之霞光煞（己日见午等）。主酒色、血光，男防酒色之灾、女防产厄，宜修身。'},
  '词馆':{t:'词馆',d:'食神之禄位（与天厨同源）。主文章、才学、利科名，聪明善文。'},
  '学堂':{t:'学堂',d:'日干长生之地。主聪慧好学、有文才，如人入学堂受教。'},
  '国印贵人':{t:'国印贵人',d:'正印之禄位。主掌印、权柄、诚信，宜公门公职。'},
  '金舆':{t:'金舆',d:'日干之金舆（舆者车也）。主富贵荣华、得妻财之助，出行安稳。'},
  '血刃':{t:'血刃',d:'血刃临支（按日干起，甲乙午、丙丁未、戊己辰、庚辛酉、壬癸申）。主血光刑伤，防刀伤、手术、产厄，宜谨慎。'},
  '德秀贵人':{t:'德秀贵人',d:'月令三合局五行透干（如木局见甲乙）。主慈善、聪秀、逢凶化吉。'},
  '暗禄':{t:'暗禄',d:'日干禄位之六合支。主暗中有福、贵人暗助，虽不见显达而实得庇护。'},
  '文昌位':{t:'文昌位',d:'文昌贵人地支对应的八卦方位（如巳在东南）。主利读书、考试、文才，可于此方位布文昌塔。'},
  '童子':{t:'童子煞',d:'童子煞全口径（查日支或时支）：季节句，春秋生人见寅、子，冬夏生人见卯、未、辰；纳音句，年柱纳音金木命见午、卯，水火命见酉、戌，土命见辰、巳。民俗所谓“童子命”主姻缘迟滞、体弱多磨，仅供民俗参考，切勿迷信。'},
  /* 三合局类（年、日支） */
  '驿马':{t:'驿马',d:'主变动、远行、奔波。命中带驿马者多外出、迁居、动中得财。'},
  '桃花':{t:'桃花（咸池）',d:'主异性缘、情欲、人缘。吉则潇洒多情，凶则风流惹祸。'},
  '华盖':{t:'华盖',d:'主聪明孤高、喜艺术宗教玄学，性近僧道，孤芳自赏。'},
  '将星':{t:'将星',d:'主组织领导才能，有权威，多在军警政界显达。'},
  '劫煞':{t:'劫煞',d:'主狡黠多变、偶有不测劫夺，宜修德免灾。'},
  '灾煞':{t:'灾煞',d:'主灾患刑伤，与将星对冲，防意外血光。'},
  '亡神':{t:'亡神',d:'主心思深沉、谋略，过旺则易惹官非口舌。'},
  /* 年支类 */
  '孤辰':{t:'孤辰',d:'主孤僻少合、六亲缘薄，男女皆忌，主迟婚或离群。'},
  '寡宿':{t:'寡宿',d:'主孤寡冷清、夫妻缘浅，与孤辰并见尤甚。'},
  '红鸾':{t:'红鸾',d:'主婚恋喜庆、姻缘早动，桃花之正配。'},
  '天喜':{t:'天喜',d:'主喜事临门、化解忧疑，与红鸾相辅。'},
  '丧门':{t:'丧门',d:'主孝服丧事、阴晦之忧，宜谨慎避争。'},
  '吊客':{t:'吊客',d:'主吊唁哀戚、是非纠缠，与丧门并见防孝服。'},
  '破碎煞':{t:'破碎煞（大耗）',d:'主破败耗散、财物有损，做事多波折。'},
  '披麻':{t:'披麻',d:'年支后三位（如子年见酉）。主孝服丧事、破财伤病，多与丧门、吊客并论，常见于流年引动。'},
  '元辰':{t:'元辰（大耗）',d:'年支查余支，阳男阴女与阴男阳女所查不同。主耗损、口舌、颠倒不安，性喜酒色；逢六合则转吉。日柱见之克配偶。'},
  '勾煞':{t:'勾煞',d:'勾连纠缠之神，主牵绊、是非、官讼。'},
  '绞煞':{t:'绞煞',d:'绞绕束缚之神，主困顿、纠缠、身心不宁。'},
  '天罗':{t:'天罗',d:'地支查法：戌亥为天罗，主困滞、网罗，男命尤忌。纳音查法：年柱纳音为火者，见戌亥亦为天罗。'},
  '地网':{t:'地网',d:'地支查法：辰巳为地网，主拘束、困顿，女命尤忌。纳音查法：年柱纳音为水、土者，见辰巳亦为地网。'},
  /* 月柱类 */
  '月德贵人':{t:'月德贵人',d:'月支三合局之阳干，主仁慈、化灾、添福，为安祥之吉神。'},
  '月德合':{t:'月德合',d:'月德天干之五合干，吉同月德，主和合、助益。'},
  '天德贵人':{t:'天德贵人',d:'月支对应之德神，主转危为安、逢凶化吉，最解凶煞。'},
  '天德合':{t:'天德合',d:'天德天干之五合干（或四维天德所合之干），吉同天德，主逢凶化吉、和合助益，无天德而有天德合亦能解凶。'},
  /* 日柱专属 */
  '魁罡':{t:'魁罡',d:'庚戌、庚辰、壬辰、戊戌四日。主刚烈果决、掌权，性严衣禄。'},
  '金神':{t:'金神',d:'乙丑、己巳、癸酉三日。主刚毅、武贵，遇火乡发福。'},
  '进神':{t:'进神',d:'甲子、甲午、己卯、己酉四日。其气方进，主奋发向前、性急果决，谋事一往无前。'},
  '退神':{t:'退神',d:'壬辰、壬戌、戊辰、戊戌四日。其气方退，主进退反复、谋事先难后易，防半途而废；与魁罡两日重见，刚中带退。'},
  '十恶大败':{t:'十恶大败',d:'十日大败，主花钱无度、仓库空虚，需勤俭补救。'},
  '八专':{t:'八专',d:'八日专气，主情欲偏重、夫妻恩深亦易纠葛。'},
  '九丑':{t:'九丑',d:'九丑日（戊子、戊午、壬子、壬午、乙卯、乙酉、辛卯、辛酉）生人，主容貌秀丽、多情，然感情易生波折，婚姻宜稳、宜晚。'},
  '孤鸾':{t:'孤鸾',d:'主女克夫、男克妻，婚姻多迟或多变。'},
  '阴差阳错':{t:'阴差阳错',d:'主婚姻不顺、门户差错、是非牵缠。'},
  '四废':{t:'四废',d:'四季废日，主精力不济、谋事难成，宜守不宜攻。'},
  '天赦':{t:'天赦',d:'春戊寅、夏甲午、秋戊申、冬甲子。主罪过消解、逢凶化吉，最吉。'},
  '三奇贵人':{t:'三奇贵人',d:'天干顺布甲戊庚、乙丙丁、壬癸辛。主奇才异能、富贵清奇。'},
  '十灵日':{t:'十灵日',d:'甲辰、乙亥、丙辰、丁酉、戊午、庚戌、庚寅、辛亥、壬寅、癸未十日。主灵慧聪颖、直觉敏锐，善察言观色、悟性高，多近五术玄学。'},
  '六秀日':{t:'六秀日',d:'丙午、丁未、戊子、戊午、己丑、己未六日。主聪明秀气、多才多艺、相貌俊秀、人缘佳。'},
  '天转':{t:'天转',d:'春乙卯、夏丙午、秋辛酉、冬壬子。五行极旺之转日，盛极而衰，主大凶，忌出行、经商、建筑、嫁娶。'},
  '地转':{t:'地转',d:'春辛卯、夏戊午、秋癸酉、冬丙子。与天转同类，五行极旺而转，主大凶，格局无制者多磨难。'},
  /* 十二长生 */
  '长生':{t:'长生',d:'万物始生，主生机、朝气，如人之初生。'},
  '沐浴':{t:'沐浴（败）',d:'如婴儿洗浴，主风流、脱败，亦主新局初成之脆弱。'},
  '冠带':{t:'冠带',d:'如人加冠束带，主成长、名誉渐立。'},
  '临官':{t:'临官',d:'如人出仕，主自立、有权、得名利。'},
  '帝旺':{t:'帝旺',d:'如人壮年极盛，主精力充沛、事业顶峰，过则易折。'},
  '衰':{t:'衰',d:'盛极而衰，主气力减弱、守成。'},
  '病':{t:'病',d:'主虚弱、困顿，需养。'},
  '死（长生）':{t:'死（长生）',d:'十二长生“死”位：主静止、终结，非凶，乃阶段转换，为旧气收敛、新气未萌之过渡。'},
  '墓':{t:'墓（库）',d:'如入库收藏，主收敛、积蓄，亦为归宿。'},
  '绝':{t:'绝',d:'主断绝、潜伏，旧气已尽、新气未生。'},
  '胎':{t:'胎',d:'如受孕，主新机萌动、酝酿。'},
  '养':{t:'养',d:'如胎养，主滋养、待发，蓄势阶段。'},
  /* 旺相休囚死 */
  '旺':{t:'旺',d:'当令者旺。五行得月令之气最盛，如木旺于春。'},
  '相':{t:'相',d:'我生者相。受旺气所生，次旺，如木生火，火相于春。'},
  '休':{t:'休',d:'生我者休。生旺气者功成身退，暂歇，如水生木，水休于春。'},
  '囚':{t:'囚',d:'克我者囚。被旺气所克，囚困无力，如金克木，金囚于春。'},
  '死':{t:'死',d:'我克者死。被旺气所克耗，气绝，如土被木克，土死于春。'},
  /* 纳音 */
  '__NAYIN__':{t:'纳音五行',d:'将干支按六十甲子纳音归为金木水火土之一，用以辅助判别五行强弱与意象。点击具体纳音可见其名与所属五行。'},
  /* 合化，关系 */
  '__HE__':{t:'天干五合',d:'甲己合化土、乙庚合化金、丙辛合化水、丁壬合化木、戊癸合化火。一阴一阳、刚柔相配而合；合为吸引、合作，合化则两干之气归于一五行。五合各有专名：甲己中正之合、乙庚仁义之合、丙辛威制之合、丁壬淫慝之合（一作仁寿）、戊癸无情之合，逐对详解点各关系表中的干合对子（如甲己合化土）。'},
  '__HE6__':{t:'地支六合',d:'子丑合土、寅亥合木、卯戌合火、辰酉合金、巳申合水、午未合土。主融洽、结合。六合分生合克合：寅亥、辰酉、午未为生合，相生而合、情顺而固；子丑、卯戌、巳申为克合，合中有克、亲而有制；巳申更兼刑破、恩害交织。逐对详解点各关系表中的合对子（如子丑合化土）。'},
  '__GANCHONG__':{t:'天干相冲',d:'甲庚、乙辛、丙壬、丁癸相冲（阳干对峙，戊己居中不冲）。甲庚、乙辛金木东西对峙，丙壬、丁癸水火南北对峙。主动荡、离散、外力冲击、口舌是非；冲日主或冲用神根基为病，冲去忌神为药。逐对详解点对子（如甲庚相冲）。'},
  '__ANHE__':{t:'地支暗合',d:'寅丑、亥午、子巳、卯申暗合。暗合由地支藏干相合而来，主隐秘、私下、不易察觉之合，如暗中相助或暗恋；牵绊日主、用神为病，暗中去忌为药。逐对藏干详解点对子。'},
  '__HEBUHUA__':{t:'合而不化（合绊）',d:'两干、两支相合，但化神五行未透干、未得令、未得根，不能真正合化，仅相互牵绊（合绊），各不失其本性；主迟滞、分心、事多羁绊。'},
  '__ZHENGHE__':{t:'争合（妒合）',d:'一干被两干所合（如两甲争一己、两己争一甲），名分不定、意见分夺、立场摇摆；日主被争合则气势被分夺。'},
  '__SANHE__':{t:'地支三合',d:'申子辰合水、亥卯未合木、寅午戌合火、巳酉丑合金。三支会齐长生、帝旺、墓库，一方五行之气最专，力量强。逐局详解点关系表中的三合对子（如申子辰三合水局）。'},
  '__SANHUI__':{t:'地支三会',d:'寅卯辰会东方木、巳午未会南方火、申酉戌会西方金、亥子丑会北方水。会一方之气，力量为诸局最大。逐局详解点关系表中的三会对子（如寅卯辰三会木局）。'},
  '__CHONG__':{t:'地支六冲',d:'子午、丑未、寅申、卯酉、辰戌、巳亥相冲。冲分三组：子午、卯酉四正之冲，四旺气专、冲力最大；寅申、巳亥四生之冲，长生驿马、主动象尤重；辰戌、丑未四库之冲，土动库开、所藏发动。主冲突、变动、离散。冲日主或冲用神根基为病，冲去忌神为药。逐对藏干交战与健康分野，点各关系表中的对子（如子午相冲）。'},
  '__XING__':{t:'地支相刑',d:'寅巳申无恩之刑、丑戌未恃势之刑、子卯无礼之刑、辰午酉亥自刑。主刑伤、是非。刑名各有其由：无恩者恃恩背义、恃势者仗库相凌、无礼者母子反刑、自刑者同气自扰。逐对详解点各关系表中的刑对子（如子卯相刑）。'},
  '__HAI__':{t:'地支相害（相穿）',d:'子未、丑午、寅巳、卯辰、申亥、酉戌相害。害由合破而来：如子丑相合而未冲丑，合被拆破则害生，故害又名相穿。主暗损、阻隔、不和，力缓于冲、其祸暗而不显。喜忌：害及喜用、日主之根为病；害及忌神反为去忌之机。逐对机制、民谚与健康分野，点各关系表中的对子（如卯辰相害）可见。'},
  '__PO__':{t:'地支相破',d:'子酉、寅亥、卯午、辰丑、巳申、未戌相破。破分三组：子酉、卯午四正相破，旺气相伤；寅亥、巳申四生相破，两对本相六合，合中带破、破力最轻；辰丑、未戌四墓相破，同类暗损。主破坏、离散、暗耗，其伤较冲刑为缓、隐蔽而易忽。喜忌：破及喜用为损；破及忌神反泄忌势。逐对详解点各关系表中的对子。'},
  '__BANHE__':{t:'地支半合',d:'半合为三合局得其二者，非六合。生地旺地相连（如申子）为生旺半合、力全；旺地墓地相连（如子辰）为旺墓半合、力半。成局须化神透干得令得根，否则虚而不实。逐局详解点关系表中的半合对子（如申子半合水局）。'},
  '__GONG__':{t:'地支拱局',d:'拱局为三合局中生地与墓地并见、虚拱中间旺支（如申辰拱子），局象虚设，待岁运填实旺支方能成局。逐局详解点关系表中的拱对子（如申辰拱水局）。'},
  '__SHENG__':{t:'五行相生',d:'木生火、火生土、土生金、金生水、水生木。主滋生、帮扶、流通。喜忌：生喜用为助力，生忌神为资敌。逐对详解点关系表中的相生对子（如辛壬相生即金生水）。'},
  '__KE__':{t:'五行相克',d:'木克土、土克水、水克火、火克金、金克木。主制约、消耗、压力。喜忌：克去忌神为药，克及喜用为病。逐对详解点关系表中的相克对子（如甲庚相克即金克木）。'},
  '__BIHE__':{t:'天干比和',d:'同五行异干并见（如甲乙、丙丁），同气相扶而阴阳互济；过旺则为争竞、分夺。'},
  '__BIJIAN__':{t:'天干比肩',d:'同一天干并见（如甲见甲），同气帮身、自我意识与自立之心强；过旺则争竞分夺、刚愎自用。'},
  '__TIANHE__':{t:'天合地合',d:'岁运干支与命局某柱天干五合、地支六合同时成立（如庚寅遇乙日柱：乙庚合、寅亥合），干支俱合、双象并见，引力叠加、关系胶着，主大变动中的深度绑定或彻底转化。吉凶随合化喜忌：合化喜用则喜庆倍增（婚配、合作、得助），合化忌神则深陷难解（被绊、被牵制）。'},
  '__TIANCHONG__':{t:'天克地冲',d:'岁运干支与命局某柱天干相冲、地支相冲同时成立（如甲申遇庚寅柱：庚甲相冲、寅申相冲），干支俱战、双象并见，力量为诸冲最大，主动荡剧烈、变动全面（家庭、事业、身体并见）。吉凶随被冲喜忌：冲去忌神为大变之吉，冲及喜用、日主之根为大变之灾。'}
};
/* DICT 中神煞、十二长生条目由顶层真源表生成（基础本义唯一产地=SHA_MEAN/CS_MEAN_ALL，
 * 排盘表格 tooltip 继续读 DICT 基础本义；保留 DICT 原标题 t 与其它非神煞条目不动） */
(function(){
  Object.keys(SHA_MEAN).forEach(k=>{ DICT[k]={t:(DICT[k]&&DICT[k].t)||k, d:SHA_MEAN[k].base}; });
  Object.keys(CS_MEAN_ALL).forEach(k=>{ DICT[k]={t:(DICT[k]&&DICT[k].t)||k, d:CS_MEAN_ALL[k].base}; });
  /* 墓库释义：供基础信息排盘表"墓库"栏点击弹出（与神煞弹出一致样式） */
  DICT['水库']={t:'水库',d:'辰为水库，收藏蓄积，水之归宿。藏物待用，逢冲则库门开、库中物得用；未冲则藏而不显。'};
  DICT['火库']={t:'火库',d:'戌为火库，归藏待发，火之归宿。藏物待用，逢冲则库门开、库中物得用；未冲则藏而不显。'};
  DICT['金库']={t:'金库',d:'丑为金库，凝炼收藏，金之归宿。藏物待用，逢冲则库门开、库中物得用；未冲则藏而不显。'};
  DICT['木库']={t:'木库',d:'未为木库，生养归藏，木之归宿。藏物待用，逢冲则库门开、库中物得用；未冲则藏而不显。'};
})();
/* 逐对关系条目生成：真源 = 各 *_MEAN 表，键形 __HAI_卯辰__ / __PO_子酉__ / __HE_甲己__ / __CHONG_子午__ /
 * __HE6_子丑__ / __ANHE_寅丑__ / __XING_子卯__ / __GANCHONG_甲庚__（正序为各真源表键序） */
(function(){
  Object.keys(TIANGAN_HE_MEAN).forEach(k=>{ const hua=(TIANGAN_HE.find(g=>g[0]+g[1]===k)||['','',''])[2]; DICT['__HE_'+k+'__']={t:k+'合化'+hua,d:TIANGAN_HE_MEAN[k]}; });
  Object.keys(DIZHI_HAI_MEAN).forEach(k=>{ DICT['__HAI_'+k+'__']={t:k+'相害（相穿）',d:DIZHI_HAI_MEAN[k]}; });
  Object.keys(DIZHI_PO_MEAN).forEach(k=>{ DICT['__PO_'+k+'__']={t:k+'相破',d:DIZHI_PO_MEAN[k]}; });
  Object.keys(DIZHI_CHONG_MEAN).forEach(k=>{ DICT['__CHONG_'+k+'__']={t:k+'相冲',d:DIZHI_CHONG_MEAN[k]}; });
  Object.keys(DIZHI_HE6_MEAN).forEach(k=>{ DICT['__HE6_'+k+'__']={t:k+'六合',d:DIZHI_HE6_MEAN[k]}; });
  Object.keys(DIZHI_ANHE_MEAN).forEach(k=>{ DICT['__ANHE_'+k+'__']={t:k+'暗合',d:DIZHI_ANHE_MEAN[k]}; });
  Object.keys(DIZHI_XING_MEAN).forEach(k=>{ DICT['__XING_'+k+'__']={t:(k[0]===k[1]?k+'自刑':k+'相刑'),d:DIZHI_XING_MEAN[k]}; });
  Object.keys(TIANGAN_CHONG_MEAN).forEach(k=>{ DICT['__GANCHONG_'+k+'__']={t:k+'相冲',d:TIANGAN_CHONG_MEAN[k]}; });
  Object.keys(DIZHI_BANHE_MEAN).forEach(k=>{ DICT['__BANHE_'+k+'__']={t:k+'半合局',d:DIZHI_BANHE_MEAN[k]}; });
  Object.keys(DIZHI_GONG_MEAN).forEach(k=>{ DICT['__GONG_'+k+'__']={t:k+'拱局',d:DIZHI_GONG_MEAN[k]}; });
  Object.keys(DIZHI_SANHE_FULL_MEAN).forEach(k=>{ DICT['__SANHE_'+k+'__']={t:k+'三合局',d:DIZHI_SANHE_FULL_MEAN[k]}; });
  Object.keys(DIZHI_SANHUI_FULL_MEAN).forEach(k=>{ DICT['__SANHUI_'+k+'__']={t:k+'三会局',d:DIZHI_SANHUI_FULL_MEAN[k]}; });
  Object.keys(WX_SHENG_MEAN).forEach(k=>{ DICT['__SHENG_'+k+'__']={t:k.charAt(0)+'生'+k.charAt(1),d:WX_SHENG_MEAN[k]}; });
  Object.keys(WX_KE_MEAN).forEach(k=>{ DICT['__KE_'+k+'__']={t:k.charAt(0)+'克'+k.charAt(1),d:WX_KE_MEAN[k]}; });
})();
/* 逐对释义取键：命中逐对条目（如 __HAI_卯辰__）返回之，未收对回落通用键 base。
 * a、b 两支先后次序随柱序不定，正反各试一次；供 bazi-core relKey/zhiRelKey 与合婚页取键。
 * 键形：base 去尾 __ 后接 _对子__，即 __HAI__ → __HAI_卯辰__（与上方生成键一致）。 */
function pairTipKey(base, a, b){
  if(a && b){
    const stem = base.replace(/__$/, '');
    if(DICT[stem+'_'+a+b+'__']) return stem+'_'+a+b+'__';
    if(DICT[stem+'_'+b+a+'__']) return stem+'_'+b+a+'__';
  }
  return base;
}
function tipHtml(key){
  const o = DICT[key];
  if(!o) return `<div class="tip-body">暂无说明</div>`;
  return `<h3 class="tip-title">${o.t}</h3><div class="tip-body">${o.d}</div>`;
}

/* ============================================================
   格局分析，喜用神引擎（扶抑、调候、通关、格局）， 全局共享
   八字排盘与合婚、择日等页共用本引擎（baziAnalysis）。
   ============================================================ */
const GAN_OF_WX = {'木':['甲','乙'],'火':['丙','丁'],'土':['戊','己'],'金':['庚','辛'],'水':['壬','癸']};
/* 格局层刃表：羊刃取位法两说并存，故分列两表、各依其说立格，不并为一张混拼取值之表。
 * 阳刃取位唯禄前一辰一说有典籍可据，两说共用这一套阳干取值，分歧只在阴干立不立刃。
 * 禄前一辰说：甲卯、乙辰、丙午、丁未、戊午、己未、庚酉、辛戌、壬子、癸丑，十干皆有刃。
 *   依据：《三命通会·卷三·论羊刃》引《三车》羊刃常居禄前一辰；《三命通会·卷六·论阳刃》
 *   阳刃即禄前一位，言旺越其分故险；《渊海子平·论阳刃》以禄前一位是也，如甲禄在寅，卯为阳刃；
 *   《神峰通考·羊刃歌》逐干列全，末句禄前一位是也。
 * 五阴干无刃说：甲丙戊庚壬五阳干有刃，乙丁己辛癸五阴干无刃，阴干惟见伤官与阳刃同祸。
 *   依据：《三命通会·卷三·论羊刃》子平以甲丙戊庚壬五阳干有刃、乙丁己辛癸五阴干无刃，惟见伤官；
 *   《三命通会·卷六·论阳刃》惟甲丙戊庚壬五阳干有刃，乙丁己辛癸五阴干无刃，故曰阳刃，
 *   惟见伤官与阳刃同祸，故乙见丙亦谓之刃；《渊海子平·论阳刃》甲丙戊庚壬五阳有刃、
 *   乙丁己辛癸五阴无刃，故名阳刃；《神峰通考·补曰》与《神峰通考·阳刃格》同此说。
 * 五阴干无刃说非另立一套取位法，故本表只载五阳干之刃，阴干不取刃支，月支为阴干之刃者不立刃格。
 * 与神煞层 YANGREN_LUQIAN 同值同义，两处各归其用，不互相顶替。
 * 逐派出典与原文摘录另立考据一档，随库同存，本处只取结论与出处篇名。 */
const REN_LUQIAN = {'甲':'卯','乙':'辰','丙':'午','丁':'未','戊':'午','己':'未','庚':'酉','辛':'戌','壬':'子','癸':'丑'};
const REN_WUYIN = {'甲':'卯','丙':'午','戊':'午','庚':'酉','壬':'子'};
const GE_USE = {
  '正官格':{xi:'财星（财生官）、印星（印护官）',ji:'伤官克官、官杀混杂、地支刑冲'},
  '七杀格':{xi:'食神制杀、印星化杀',ji:'财星生杀、杀重无制'},
  '正印格':{xi:'官杀、比劫',ji:'财星破印、食伤泄印'},
  '偏印格':{xi:'财星、比劫',ji:'食神（枭神夺食）'},
  '食神格':{xi:'财星（食神生财）',ji:'偏印夺食'},
  '伤官格':{xi:'财星、印星',ji:'正官（伤官见官）'},
  '正财格':{xi:'食伤（食伤生财）、官杀（官杀护财）',ji:'比劫夺财'},
  '偏财格':{xi:'食伤、官杀',ji:'比劫分财'},
  '建禄格':{xi:'财官食伤',ji:'比劫争财、无财官则孤'},
  '羊刃格':{xi:'官杀制刃、食伤泄秀',ji:'刑冲重刃、无制则凶'},
  '月劫格':{xi:'财官食伤（禄劫同途，与建禄格同参）',ji:'比劫争财、无财官则孤'}
};
/* 格局成败救应（《子平真诠·论格局》）：成格者用神透干得根、相神护持；破格者用神被伤，
   有救则败而复成、无救则格破无用。GE_USE 逐格写明破格之由（伤官克官、官杀混杂、枭神夺食、比劫夺财等），
   此处按格立条目：破为何事、救为何神、救应落处如何判有力。
   破（po）为破格之神，救（jiu）为制破格之神或护用神者；两者可写具体十神名，也可写十神类名，
   判据 catPresent 两者皆认，具体名只对同名、类名对同类诸神。 */
const GE_BREAK = {
  '正官格':[{po:'伤官', why:'伤官克官，官格被伤', jiu:'印星', how:'印制伤官以护官'},
            {po:'七杀', why:'官杀混杂，官格不清', jiu:'食神', how:'食神制杀留官，或合杀取清'}],
  '七杀格':[{po:'财星', why:'财星生杀，杀重无制', jiu:'食神', how:'食神制杀'}],
  '正印格':[{po:'财星', why:'财星破印', jiu:'比劫', how:'比劫制财护印'}],
  '偏印格':[{po:'食神', why:'枭神夺食，食神被克', jiu:'财星', how:'财星制枭以存食'}],
  '食神格':[{po:'偏印', why:'枭神夺食', jiu:'财星', how:'财星制枭，食神得存'}],
  '伤官格':[{po:'正官', why:'伤官见官', jiu:'财星', how:'伤官生财，财通关而不犯官'}],
  '正财格':[{po:'比劫', why:'比劫夺财', jiu:'官杀', how:'官杀制劫护财'}],
  '偏财格':[{po:'比劫', why:'比劫分财', jiu:'官杀', how:'官杀制劫护财'}],
  '建禄格':[{po:'比劫', why:'比劫争财，禄无所用', jiu:'官杀', how:'官杀制劫，禄归财官之用'}],
  '羊刃格':[{po:'比劫', why:'刃无制而刑冲', jiu:'官杀', how:'官杀制刃'}],
  '月劫格':[{po:'比劫', why:'比劫争财，劫无所用', jiu:'官杀', how:'官杀制劫，劫归财官之用'}]
};
const BZ_QUOTE = {
  strong:'《滴天髓·体用》云：“旺则宜泄宜伤，强者抑之。”身强宜克、泄、耗以达中和。',
  weak:'《滴天髓·体用》云：“弱者益之，衰者助之。”身弱宜生、扶以培其根。',
  tiao:'《穷通宝鉴·序》（余春台辑）重调候：“天道有寒暖，地道有燥湿，调候为急。”',
  ge:'《子平真诠·论用神》云：“八字用神，专求月令。”格局以月令本气为体。',
  tong:'《滴天髓·通关》云：“关内有织女，关外有牛郎，此关若通也，相将上天堂。”两行相战，取通关为用。',
  geYuanhai:'《渊海子平·继善篇》云：格局专取月令，月令为用神之府；提纲得用，方成贵格。',
  geSanming:'《三命通会·看命口诀》云：看命先取提纲（月令），次审日主，次观财官；提纲有用，命局乃立。',
  geShenfeng:'《神峰通考·病药》云：命贵中和，偏盛偏衰皆为病；去其所偏、补其所缺，是为用药。',
  geYujing:'《玉井奥诀》云：月令提纲乃命之枢，格清局正，福基乃固。',
  geXingping:'《星平会海》云：论命以月令为经、日干为纬，经纬相得，格局乃成。'
};
// 出处说明：所引为各典籍通行要旨（章句以原典为准，版本多有异文，此处取义理大意），重在明理、不作定论。
const BZ_QUOTE_NOTE='以上为各典籍通行要旨（章句以原典为准：版本多有异文，此处取义理大意），命理古籍重在明理，引文仅供参证、不作定论。';
/* 判据依据台账（criterion.basis 的唯一出处）：每条中间判据须标依据，分三类。
   典籍有据：有具体篇目可查者，写篇目名，不补页码。
   本站经验口径：权重、阈值、分等与排序等无典籍数值出处者，写明取义，不冒充典籍。
   待考：出处确实拿不准者，只写待考，不作推测。
   本台账只记依据，判据的权重、阈值、结论与页面输出均不改动。 */
/* 理论层数值依据三分口径（用户令：数值冻结，只补依据）：
   一、原则可考：定性原则注篇目，尽量两源互证；单源者注明单源未互证。
   二、系数经验：权重、阈值、排序、评级一律为 AI 与站长多轮推论设定，非典籍数值。
   三、出处存疑：记待考，不猜不编。
   数值不动；典籍原则与本站取法有分歧者，在对应条目写明分歧，不假装一致。 */
const BZ_BASIS = {
  ling: '原则可考：得令以月令司令当值之干为准，《渊海子平·论人元司事》与《三命通会·论人元司事》两源互证人元司令日数；本站取法：同气、生扶、我生、克我、我克五档分值为 AI 与站长多轮推论设定，非典籍数值。',
  diMonth: '本站经验口径：月支藏干按人元司事本气半权、中气三成、余气二成退气，取义于月令当值者主事、退气者减力；权重为本站经验取值。',
  diPos: '原则可考：子平以坐下最亲、日支最重、月令最要，见《渊海子平·论日主强弱》诸论；本站取法：年支 0.9、日支 1.2、时支 1.05 的系数为 AI 与站长多轮推论设定，典籍只言轻重次序，未给数值。',
  shi: '本站经验口径：透干生助克泄耗五档与合绊、通根、虚透三修正为本站经验取值，取义于透干得根则力显、虚透无根则力浮。',
  diLu: '本站经验口径：禄为临官稳固之强根，柱位权重 3.6、3.1、2.4 为本站经验取值，取义于自坐最重、时支次之、年支再次。',
  diRen: '本站经验口径：刃为帝旺极致之强根，权重 4.0、3.5、2.7 略高于禄，为本站经验取值。',
  diCs: '本站经验口径：长生为生源之根，阳干有力、阴干次等，柱位权重为本站经验取值。',
  lingTotal: '本站经验口径：得令合计直接取前述分档之和，属本站计分体系。',
  diTotal: '本站经验口径：得地合计为各得地判据求和，属本站计分体系。',
  shiTotal: '本站经验口径：得势合计为各得势判据求和，属本站计分体系。',
  score: '本站经验口径：得令、得地、得势三因子计分体系为本站经验模型，三因子权重与合计口径均为本站取值。',
  grade: '原则可考：典籍旺衰只分身强、身弱、中和，无分数界线；本站取法：3、6、9 三档阈值为 AI 与站长多轮推论设定，非典籍绝对界线，上下浮动一分即可能跨档。',
  geMonth: '典籍有据：《子平真诠·论用神》八字用神专求月令；《渊海子平·继善篇》格局专取月令；《三命通会·看命口诀》看命先取提纲。',
  geBian: '原则可考：化气格见《三命通会·卷二·论十干化气》，甲己化土非辰戌丑未月不化，其次午月亦化，有戊字间之则不化，余四化同例；《神峰通考·十段化气》云甲己化土乙庚金，局中奇妙最难寻，《十干从化定诀》云甲己化土乙庚金，丁壬化木尽成林，丙辛分发明清浊，戊癸南方火焰侵，又云甲己化土中正之合、辰戌丑未曰稼穑勾陈得位、天干化合者秀气也、地支合局者福德也、化之真者名公钜卿、化之假者孤儿异姓；《星平会海·论运化气》云夫五运化气者，甲己化土乙庚金，丁壬化木尽成林，丙辛化水分清浊，戊癸南方火焰侵，又云逢龙即化、月令生旺养库临官之地方化、太过不及皆不能化；《化气十段锦》云甲己中央化土神，时逢辰巳脱埃尘；《神趣八法》云化象者甲己化土，争合妒合为破格不成；两气成象见《滴天髓·形象论》，两气合而成象，象不可破也；专旺取义《三命通会》专旺五行格与《滴天髓》独象，从格取义《渊海子平》弃命相从。分歧照实：《渊海子平·四言独步》云十干化气有影无形、祸福难凭，本站仍以化气格为正式格名，读者可据此取舍。本站取法：变格门槛为 AI 与站长多轮推论设定，典籍只立格义，未给数值门槛。',
  geZa: '本站经验口径：杂格 pri 为成格严格度排序，取义于条件越苛刻者越贵；pri 数值为本站经验取值，非典籍定值。',
  geConcl: '本站经验口径：变格优先于杂格、杂格优先于月令正格，为本站取格次序，非典籍原文。',
  geOuter: '本站经验口径：外格成格即定层次，为本站归纳；专旺、化气、从格、两气成象之格义分别取义《三命通会》专旺五行格与化气格、《渊海子平》从格、《滴天髓》两神成象。',
  geLevelOuter: '本站经验口径：外格成格即定层次、破格之患在岁运逆其势，为本站取义；外格格义见《三命通会》专旺五行格与化气格、《渊海子平》从格、《滴天髓》两神成象。',
  geUsePos: '典籍有据：《子平真诠·论格局》成格者用神透干得根、相神护持；透干与得根之查为本站依此义取法。',
  yinHeavy: '原则可考：印重身强者，印多为病，取财制印、食伤泄秀；官杀生印，不取为喜。取义《滴天髓》旺衰与病药、《子平真诠·论印》。',
  caiWeak: '原则可考：财多身弱者，财多为病，取印比扶身；官杀克身、食伤泄身，不取为喜。取义《滴天髓》旺衰与病药、《子平真诠·论财》。',
  gePo: '本站经验口径：破格取义《子平真诠·论格局》用神被伤；成势门槛为破神透干或得根且其五行在局中两位以上，数值与门槛为本站经验取值。',
  geJiu: '原则可考：《子平真诠·论格局》有救则败而复成、无救则格破无用；本站取法：有救、救而力弱、救而不行、无救四等与门槛为 AI 与站长多轮推论设定，典籍只分有救无救。',
  geLevel: '本站经验口径：成格、破格、半成格、待成格之对应关系为本站归纳，概念本《子平真诠·论格局》成格与破格之说。',
  synVote: '原则可考：扶抑、调候、通关、格局、病药五法本义分别见《滴天髓》旺衰与中和、《穷通宝鉴》调候、《滴天髓·通关》、《子平真诠·论用神》、《神峰通考·病药》；本站取法：五法各出一票、同法同五行只计一票，为 AI 与站长多轮推论设定。分歧照实：典籍以月令格局为先（《子平真诠》八字用神专求月令），本站五法等权投票，读者可据此取舍。',
  synRank: '原则可考：典籍无此排序定法；本站取法：先按是否有效喜用降序、再按同五行得票数降序、再按原扶抑喜用优先，为 AI 与站长多轮推论设定。',
  synConflict: '本站经验口径：某五行在有效喜用中得票却属有效忌神即列为冲突，为本站综合取用的自洽检查。',
  synRuling: '本站经验口径：外格顺势、杂格本格喜忌、调候相左按调候裁决分档、病药相左按病神三见及以上去病为先、余者扶抑为主，为本站默认裁断次序；调候与扶抑之主从取义《穷通宝鉴》冬夏调候为急与《子平真诠》格局顺逆。',
  yunXiJi: '本站经验口径：行运翻转则用翻转后喜忌、否则用原局综合喜忌，为本站随运取用口径；翻转判据见随运扶抑净值与缓冲带。',
  yunCount: '原则可考：典籍岁运只论生克喜忌，无计数评级；本站取法：天干一字与地支藏干各一字逐字计，属喜加一、属忌加一，为 AI 与站长多轮推论设定。',
  yunMonth: '原则可考：月令为月之纲，《子平真诠·论用神》八字用神专求月令；本站取法：流月地支本气在逐字计数之外再加两分，即月令按三倍计，为 AI 与站长多轮推论设定。',
  yunBase: '原则可考：典籍岁运吉凶为定性判断，无计数界线；本站取法：忌神计数为零且喜神计数大于零为吉，喜神计数为零且忌神计数大于零为凶，余为平，为 AI 与站长多轮推论设定。',
  yunChong: '本站经验口径：用神之根逢冲且判根基动荡时，吉或平降为中，为本站岁运降档规则。',
  yunQuJi: '本站经验口径：冲去忌神之根为忌神受冲，平且喜神计数大于零升吉、凶降平，冲用神之根时不叠用，为本站岁运升降规则。',
  yunRating: '原则可考：冲用神之根、忌神受冲的取义见《子平真诠》与《滴天髓》岁运诸论；本站取法：基础评级经两条修正后定级，修正幅度为 AI 与站长多轮推论设定。'
};
/* ---------- 调候具体干支取法（《穷通宝鉴》四时取用）常量 ---------- */
// 按月令给出调候优先天干序列（粗表）：冬用丙(太阳)暖，夏用壬(江河)润，春秋酌情。
// 八字排盘用下方日干×月令全表，本粗表现供择日造命页（zeri-zaoming.js）取用。
const TIAOHOU_GAN = {
  '寅':['丙','甲','癸'], '卯':['丙','癸','甲'], '辰':['丙','甲','庚'],
  '巳':['壬','癸','庚'], '午':['壬','癸','庚'], '未':['壬','癸','甲','庚'],
  '申':['壬','癸','甲'], '酉':['壬','癸'],       '戌':['壬','癸','甲'],
  '亥':['丙','丁','甲'], '子':['丙','丁'],       '丑':['丙','甲','庚']
};
/* ---------- 调候取用全表（日干×月令，《穷通宝鉴》四时取用） ----------
 * 十干各十二月，逐格给出调候取用天干，序在前为主、在后为佐：
 * 甲木参天，夏月癸先、冬月丁庚；乙木花草，向阳丙火四季为先；
 * 丙火太阳，四季壬水为尊（阳光照水成既济）；丁火灯烛，甲木为引、庚金劈甲；
 * 戊己田园，夏月癸丙润燥、冬月丙甲解寒疏土；庚金顽钝，丁火煅炼、甲木引丁；
 * 辛金珠玉，壬水淘洗、甲木制戊；壬水江河，秋月戊土为堤、冬月丙火照暖；
 * 癸水雨露，冬月丙辛并用（丙解寒、辛发源）。
 * 月份对月令而言（生于寅月即查寅格），不问节气深浅，司令深浅由旺衰层的司令另断。
 * 版本说明：《穷通宝鉴》传本文字多有异文，取用次序各本略有出入；本表按通行本
 * （徐乐吾《造化元钥评注》所附调候用神表）录入，重在参证，不作定论，与原书
 * 文字出入者以原书为准。 */
const TIAOHOU = {
  '甲':{ '寅':['丙','癸'], '卯':['庚','戊','己'], '辰':['庚','丁'], '巳':['癸','丁','庚'], '午':['癸','丁','庚'], '未':['癸','丁','庚'], '申':['庚','丁','壬'], '酉':['庚','丁','丙'], '戌':['丁','壬','癸','庚'], '亥':['庚','丁','丙','戊'], '子':['丁','庚','丙'], '丑':['丁','庚','丙'] },
  '乙':{ '寅':['丙','癸'], '卯':['丙','癸'], '辰':['癸','丙','戊'], '巳':['癸'], '午':['癸','丙'], '未':['癸','丙'], '申':['丙','癸','己'], '酉':['癸','丙','丁'], '戌':['癸','辛'], '亥':['丙','戊'], '子':['丙'], '丑':['丙'] },
  '丙':{ '寅':['壬','庚'], '卯':['壬','己'], '辰':['壬','甲'], '巳':['壬','庚','癸'], '午':['壬','庚'], '未':['壬','庚'], '申':['壬','戊'], '酉':['壬','癸'], '戌':['甲','壬'], '亥':['甲','戊','庚'], '子':['壬','戊','己'], '丑':['壬','甲'] },
  '丁':{ '寅':['甲','庚'], '卯':['庚','甲'], '辰':['甲','庚'], '巳':['甲','庚'], '午':['壬','庚','癸'], '未':['甲','壬','庚'], '申':['甲','庚','丙','戊'], '酉':['甲','庚','丙','戊'], '戌':['甲','庚','戊'], '亥':['甲','庚'], '子':['甲','庚'], '丑':['甲','庚'] },
  '戊':{ '寅':['丙','甲','癸'], '卯':['丙','甲','癸'], '辰':['甲','丙','癸'], '巳':['甲','丙','癸'], '午':['壬','甲','丙'], '未':['癸','丙','甲'], '申':['丙','癸'], '酉':['丙','癸'], '戌':['甲','丙','癸'], '亥':['甲','丙'], '子':['丙','甲'], '丑':['丙','甲'] },
  '己':{ '寅':['丙','庚','甲'], '卯':['甲','癸','丙'], '辰':['丙','癸','甲'], '巳':['癸','丙'], '午':['癸','丙'], '未':['癸','丙'], '申':['丙','癸'], '酉':['丙','癸'], '戌':['甲','丙','癸'], '亥':['丙','甲','戊'], '子':['丙','甲','戊'], '丑':['丙','甲','戊'] },
  '庚':{ '寅':['丙','甲'], '卯':['丁','甲'], '辰':['甲','丁'], '巳':['壬','戊'], '午':['壬','癸'], '未':['丁','甲'], '申':['丁','甲'], '酉':['丁','甲','丙'], '戌':['甲','壬'], '亥':['丁','丙'], '子':['丁','甲','丙'], '丑':['丙','丁','甲'] },
  '辛':{ '寅':['己','壬','庚'], '卯':['壬','甲'], '辰':['壬','甲'], '巳':['壬','甲','癸'], '午':['壬','己','癸'], '未':['壬','庚','甲'], '申':['壬','甲'], '酉':['壬','甲'], '戌':['壬','甲'], '亥':['壬','丙'], '子':['丙','戊','壬','甲'], '丑':['丙','壬','戊'] },
  '壬':{ '寅':['庚','丙','戊'], '卯':['戊','辛','庚'], '辰':['甲','庚'], '巳':['壬','辛','庚','癸'], '午':['癸','庚','辛'], '未':['辛','甲'], '申':['戊','丁'], '酉':['甲','庚'], '戌':['甲','丙'], '亥':['戊','丙','庚'], '子':['戊','丙'], '丑':['丙','丁','甲'] },
  '癸':{ '寅':['辛','丙'], '卯':['庚','辛'], '辰':['丙','辛','甲'], '巳':['辛'], '午':['庚','辛','壬','癸'], '未':['庚','辛','壬','癸'], '申':['丁'], '酉':['辛','丙'], '戌':['辛','甲','壬','癸'], '亥':['庚','辛'], '子':['丙','辛'], '丑':['丙','丁'] }
};

/* 局势修正（结构战和轴）：地支合冲会刑的简化量化，仅用于旺衰分析的结构参看，不计入身强、身弱档位。
   权重为经验值，随柱位远近衰减（紧贴 full / 隔 0.5、遥 0.25）。三合、三会取成局方，六合取融合，六冲、刑、害取战损。 */
function juShi(zhis){
  const Z=zhis; let s=0; const lines=[];
  /* 分值统一两位小数并防负零：六害等小权重经距离衰减后可低至 0.025，一位小数会显示成 -0.0 */
  const fmt=v=>{ const r=Math.abs(v)<0.005?0:v; return (r>0?'+':'')+r.toFixed(2); };
  const wAdj=(d,full)=> d===1?full : d===2?full*0.5 : full*0.25;
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
    if(DIZHI_CHONG.some(([a,b])=>(Z[i]===a&&Z[j]===b)||(Z[i]===b&&Z[j]===a))){
      const v=-wAdj(Math.abs(i-j),0.8); s+=v; lines.push(`支${Z[i]}${Z[j]}六冲（冲战离散） ${fmt(v)}`);
    }
    if(LIUHE[Z[i]]===Z[j]){ const v=wAdj(Math.abs(i-j),0.4); s+=v; lines.push(`支${Z[i]}${Z[j]}六合（融合） ${fmt(v)}`); }
    if(Z[i]!==Z[j] && zhiRelTypes(Z[i],Z[j]).includes('刑')){ const v=-wAdj(Math.abs(i-j),0.3); s+=v; lines.push(`支${Z[i]}${Z[j]}相刑（内耗） ${fmt(v)}`); }
    DIZHI_HAI.forEach(([a,b])=>{ if((Z[i]===a&&Z[j]===b)||(Z[i]===b&&Z[j]===a)){ const v=-wAdj(Math.abs(i-j),0.1); s+=v; lines.push(`支${Z[i]}${Z[j]}相害（暗损） ${fmt(v)}`); } });
  }
  [['申','子','辰'],['亥','卯','未'],['寅','午','戌'],['巳','酉','丑']].forEach(g=>{
    const hit=g.filter(z=>Z.includes(z)).length;
    if(hit>=3){ s+=1.0; lines.push(`${g.join('')}三合局（聚会成势） +1.00`); }
    else if(hit===2){ s+=0.4; lines.push(`${g.join('')}三合见二（半合待成） +0.40`); }
  });
  DIZHI_SANHUI.forEach(g=>{ const three=g.slice(0,3); if(three.every(z=>Z.includes(z))){ s+=1.2; lines.push(`${three.join('')}三会${g[3]}局（一方之气） +1.20`); } });
  [...new Set(Z)].forEach(z=>{ if(zhiRelTypes(z,z).includes('刑') && Z.filter(x=>x===z).length>=2){ s-=0.3; lines.push(`支${z}自刑（重复内耗） −0.30`); } });
  return {score:s, lines};
}

/* 旺衰主档阈值：三因子合计分的三个分界，原局定档与随运重判同取此一处。 */
const STRENGTH_CUT={strong:9, midStrong:6, midWeak:3};

/* 旺衰三因子（得令，得地，得势）：抽为纯函数，原局与行运两套盘面共用同一部口径。
   ms 为月令司令之五行（无出生日期者按月支本气）；gans、zhis 为待评之干支序列，
   原局传四柱，行运传四柱加大运与流年两支。返回三因子分与逐条判据，明细另由调用方按需生成。 */
function strengthFactors(dg, dwx, gans, zhis, ms, siGan, hideCtx){
  const sub={ling:0,di:0,shi:0};
  const criterion=[];
  const LING_W={同气:4, 生扶:3, 我生:1, 克我:-1, 我克:-2};
  let lingRel='无';
  if(ms===dwx){ sub.ling+=LING_W.同气; lingRel='同气'; }
  else if(WX_SHENG[ms]===dwx){ sub.ling+=LING_W.生扶; lingRel='生扶'; }
  else if(WX_SHENG[dwx]===ms){ sub.ling+=LING_W.我生; lingRel='我生'; }
  else if(WX_KE[ms]===dwx){ sub.ling+=LING_W.克我; lingRel='克我'; }
  else if(WX_KE[dwx]===ms){ sub.ling+=LING_W.我克; lingRel='我克'; }
  criterion.push({key:'得令', basis:BZ_BASIS.ling, input:{ms, dwx, relation:lingRel},
    threshold:Object.keys(LING_W).map(k=>k+' '+(LING_W[k]>0?'+':'')+LING_W[k]).join('、'),
    result:sub.ling});
  /* 得地：地支藏干根气，两处加权：
     一、柱位有别（子平以坐下最亲）：日支最重、时支次之、年支再次，各乘柱位系数；
     二、月支另计：司令当值之干已由得令承担，其余藏干依人元司事退气减权（本气半权、中气三成、余气二成），
     当值者主事、退气者减力，故月支不按普通柱位计，免与得令双计。
     藏干深浅非恒定：库支（辰戌丑未）逢季末，所藏随节令而损益，逢司令当值者益深，
     故乘 hideDepth 之节令权，而非径取固定本中余。 */
  const _hct=hideCtx||{};
  const POSW=[0.9,0,1.2,1.05];   // 年支、月支（另计）、日支、时支
  const DI_BASE={同气:1.2, 生扶:1.0};
  const HIDE_NOM=[0.5,0.3,0.2];
  zhis.forEach((z,i)=>{
    const hs=HIDE[z]||[z];
    hs.forEach((h,hi)=>{
      const hw=GAN_WX[h];
      let base=0, diRel='';
      if(hw===dwx){ base=DI_BASE.同气; diRel='同气'; }
      else if(WX_SHENG[hw]===dwx){ base=DI_BASE.生扶; diRel='生扶'; }
      if(!base) return;
      if(i===1){
        const skip=siGan||hs[0];          // 已由得令计者不再计得地
        if(h===skip) return;
        const w=hideWeightOf(z,h,hs,_hct.mz,_hct.si);
        sub.di+=base*w;
        criterion.push({key:'得地', basis:BZ_BASIS.diMonth, input:{zhi:z, gan:h, relation:diRel, part:'月支退气', base, weight:w},
          threshold:'月支藏干按人元司事退气：基准 '+base+' × 节令权重 '+w,
          result:base*w});
        return;
      }
      const nom=HIDE_NOM[Math.min(hi,2)];   // 本中余基准位，节令深浅以此为基准乘出
      const dep=hideWeightOf(z,h,hs,_hct.mz,_hct.si)/nom;
      const w=POSW[i]*dep;
      sub.di+=base*w;
      criterion.push({key:'得地', basis:BZ_BASIS.diPos, input:{zhi:z, gan:h, relation:diRel, part:'柱位根气', position:i, posWeight:POSW[i], depth:dep},
        threshold:'藏干基准 '+base+' × 柱位 '+POSW[i]+' × 节令深浅 '+dep,
        result:base*w});
    });
  });
  /* 得势：天干透出之力，两处修正：
     一、透干通根则力显、虚透无根则浮：同五行之根在地支（含藏干与禄刃长生诸根）者按实论，无根者减力；
     二、天干五合者羁绊减力（合则绊、绊则力不专，合去之说）；化气成格者由格局层另判，不在此处从化神计，
     免与格局口径两处各判一次。日主自身被合不计入助身分（日主不参与助身），但合去他干仍按上法影响该干之力。 */
  const rootWx=new Set();
  zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>rootWx.add(GAN_WX[h])); });
  const heBond={};
  gans.forEach((g,i)=>{
    if(i===2) return;
    gans.forEach((pg,j)=>{ if(j!==i && tianGanHe(g,pg)) heBond[i]=true; });
  });
  const SHI_W={生:1.5, 助:1, 克:-0.8, 泄:-0.6, 耗:-0.6};
  const SHI_MOD={合绊:0.8, 通根:1.15, 虚透:0.85};
  gans.forEach((g,i)=>{ if(i===2) return;   // 跳过日干位置；年、月、时干中与日干同字之比劫须计分
    const gw=GAN_WX[g];
    let v=0, why='';
    if(WX_SHENG[gw]===dwx){ v=SHI_W.生; why='生'; }
    else if(gw===dwx){ v=SHI_W.助; why='助'; }
    else if(WX_KE[gw]===dwx){ v=SHI_W.克; why='克'; }
    else if(WX_SHENG[dwx]===gw){ v=SHI_W.泄; why='泄'; }
    else if(WX_KE[dwx]===gw){ v=SHI_W.耗; why='耗'; }
    if(!v) return;
    let f=1;
    if(heBond[i]) f*=SHI_MOD.合绊;
    f *= rootWx.has(gw)?SHI_MOD.通根:SHI_MOD.虚透;
    sub.shi+=v*f;
    criterion.push({key:'得势', basis:BZ_BASIS.shi, input:{gan:g, position:i, relation:why, heBond:!!heBond[i], rooted:rootWx.has(gw)},
      threshold:'透干权 '+v+' × 合绊 '+(heBond[i]?SHI_MOD.合绊:1)+' × 通根 '+(rootWx.has(gw)?SHI_MOD.通根:SHI_MOD.虚透),
      result:v*f});
  });
  // 禄（临官）与刃（羊刃）根：日主最旺之根，须显式加权（子平强根，权重大于藏干同气）。
  // 柱位权重：自坐（日支）最重、时支次之、年支再次；月支已由得令覆盖，禄刃仅查年、日、时三支。
  // 专业序：刃为极致之强，临官为稳固之强，故同柱位下 刃 大于 禄。
  // 旺衰论的是气之盛衰，强根之刃按十二长生帝旺之位取（阳干顺行禄之下一辰、阴干逆行禄之后一辰），
  // 与格局层按禄前一辰立刃格者各归其用：旺衰取气之极，格局取刃之名。
  const luZ=LU[dg], renZ=diWangZhiOf(dg);
  const luRenW={2:{lu:3.6,ren:4.0}, 3:{lu:3.1,ren:3.5}, 0:{lu:2.4,ren:2.7}};
  [0,2,3].forEach(i=>{
    const z=zhis[i]; if(!luZ) return; const w=luRenW[i];
    if(z===luZ){ sub.di+=w.lu; criterion.push({key:'得地', basis:BZ_BASIS.diLu, input:{zhi:z, root:'禄', position:i}, threshold:'柱位 '+i+' 禄权重 '+w.lu, result:w.lu}); }
    else if(z===renZ){ sub.di+=w.ren; criterion.push({key:'得地', basis:BZ_BASIS.diRen, input:{zhi:z, root:'刃', position:i}, threshold:'柱位 '+i+' 刃权重 '+w.ren, result:w.ren}); }
  });
  // 长生（生源）根：力量次之。阳干长生（甲亥、丙寅、庚巳、壬申）为有力之根，阴干长生（乙午、丁酉、辛子、癸卯）为次等根。
  const csZ = csStartOf(dg);
  if(csZ){
    const csW = {2:{y:2.2,n:1.4}, 3:{y:1.6,n:1.0}, 0:{y:1.3,n:0.8}};
    const yang=YANG.indexOf(dg)>=0;
    [0,2,3].forEach(i=>{ if(zhis[i]===csZ){ const add=yang?csW[i].y:csW[i].n; sub.di+=add; criterion.push({key:'得地', basis:BZ_BASIS.diCs, input:{zhi:zhis[i], root:'长生', position:i, yang}, threshold:'柱位 '+i+' 长生权重：阳干 '+csW[i].y+'、阴干 '+csW[i].n, result:add}); } });
  }
  criterion.push({key:'得令合计', basis:BZ_BASIS.lingTotal, input:{relation:lingRel}, threshold:'得令判据取值', result:sub.ling});
  criterion.push({key:'得地合计', basis:BZ_BASIS.diTotal, input:{zhi:zhis}, threshold:'各得地判据求和', result:sub.di});
  criterion.push({key:'得势合计', basis:BZ_BASIS.shiTotal, input:{gans}, threshold:'各得势判据求和', result:sub.shi});
  sub.criterion=criterion;
  return sub;
}

/* 行运扶抑净值：一步大运或流年干支对日主强弱之损益，与原局三因子同一部口径而独立计，
   不并入四柱柱位体系（并入则运支无条件加一份根气、中性运亦抬旺，随机干支即有约 1.25 分虚增，
   与真实大运 +1.27 无别，是模型偏差而非命理结构）。
   运干按得势口径计（印比助身为正、官杀食伤财耗身为负，通根则力显、虚透则浮）；
   运支按得地口径计（藏干本气全权、中气半权、余气三成，助身为正、克泄耗为负）。
   净值另减中性基线（六十甲子对同日主净值之均值），使中性运恰为零、旺衰随运方能有升有降。 */
function yunFuYiNet(dg, dwx, yunGan, yunZhi, rootWx){
  const gw=GAN_WX[yunGan];
  let v=0;
  if(WX_SHENG[gw]===dwx){ v=1.5; }
  else if(gw===dwx){ v=1.0; }
  else if(WX_KE[gw]===dwx){ v=-0.8; }
  else if(WX_SHENG[dwx]===gw){ v=-0.6; }
  else if(WX_KE[dwx]===gw){ v=-0.6; }
  v *= rootWx.has(gw)?1.15:0.85;
  let z=0;
  (HIDE[yunZhi]||[yunZhi]).forEach((h,hi)=>{
    const hw=GAN_WX[h];
    let base=0;
    if(hw===dwx){ base=1.2; }
    else if(WX_SHENG[hw]===dwx){ base=1.0; }
    else if(WX_KE[hw]===dwx){ base=-1.0; }
    else if(WX_SHENG[dwx]===hw){ base=-0.8; }
    else if(WX_KE[dwx]===hw){ base=-0.8; }
    if(!base) return;
    z += base*(hi===0?1.0:(hi===1?0.5:0.3));
  });
  return v+z;
}
/* 中性基线：六十甲子对同日主之扶抑净值均值。净值减此即中心化，中性运不抬不抑。 */
function yunNetBase(dwx, rootWx){
  const G='甲乙丙丁戊己庚辛壬癸', Z='子丑寅卯辰巳午未申酉戌亥';
  let acc=0;
  for(let i=0;i<60;i++){ acc+=yunFuYiNet(null, dwx, G[i%10], Z[i%12], rootWx); }
  return acc/60;
}

function baziAnalysis(BZ){
  const dg=BZ.dayGan, dwx=GAN_WX[dg];
  const gans=BZ.gans, zhis=BZ.zhis, mz=BZ.monthZ;
  const cnt=wxCount(gans,zhis);
  const mBen=(HIDE[mz]&&HIDE[mz][0])||mz; const mbWx=GAN_WX[mBen];
  // 旺衰评分：显式拆为得令，得地，得势 三因子，合计即 score；
  // 得势按天干五行的生克耗泄计分：印比助身为正，官杀食伤财透干为负（明面力量须计消耗）；
  // 另列局势为地支合冲会刑的结构战和轴，不计入身强、身弱档位（旺衰与战和为两轴，参看不混）。
  let score=0; const basis=[]; const sub={ling:0,di:0,shi:0};
  /* 人元司令：得令以司令当值之行为准（有出生日期者），四柱未确认日期时按月支本气 */
  const _solSi=(BZ.solarStd&&BZ.solarStd.getJulianDay)?BZ.solarStd:((BZ.lunar&&BZ.lunar.getSolar)?BZ.lunar.getSolar():null);
  const si=siLingOfSolar(_solSi, mz);
  BZ.siLing=si||null;   // 挂命局司令：干支关系与岁运引动的合化判当令经 BZ 读，避免各调用点重算
  const lingWx=si?si.wx:mbWx;
  const mLabel=si?`月令${mz}（${si.jie}后第${si.dayNo}日）司令${si.gan}（${si.wx}）`:`月令${mz}本气${mbWx}`;
  if(lingWx===dwx){ basis.push(`${mLabel}与日主同气得根  得令 +4`); }
  else if(WX_SHENG[lingWx]===dwx){ basis.push(`${mLabel}生扶日主  得令 +3`); }
  else if(WX_SHENG[dwx]===lingWx){ basis.push(`日主生${lingWx}（月令），我生为泄  得令 +1`); }
  else if(WX_KE[lingWx]===dwx){ basis.push(`月令${lingWx}克日主  得令 −1`); }
  else if(WX_KE[dwx]===lingWx){ basis.push(`日主克月令${lingWx}，我克为耗  得令 −2`); }
  /* 三因子由 strengthFactors 一处分算（原局与行运同一部口径），此处只补逐项明细供展示，不另计分。 */
  Object.assign(sub, strengthFactors(dg, dwx, gans, zhis, lingWx, si?si.gan:null, {mz:mz, si:si}));
  const POSW=[0.9,0,1.2,1.05];   // 年支、月支（另计）、日支、时支
  zhis.forEach((z,i)=>{
    const hs=HIDE[z]||[z];
    hs.forEach((h,hi)=>{
      const hw=GAN_WX[h];
      let base=0, kind='';
      if(hw===dwx){ base=1.2; kind='助日主'; }
      else if(WX_SHENG[hw]===dwx){ base=1.0; kind='生日主'; }
      if(!base) return;
      if(i===1){
        const skip=si?si.gan:hs[0];          // 已由得令计者不再计得地
        if(h===skip) return;
        const w=hideWeightOf(z,h,hs,mz,si);  // 本气半权、中气三成、余气二成，再乘节令深浅
        const alt=hi===0?0.5:(hi===1?0.3:0.2);
        const den=w>alt?'当令加深':(w<alt?'失时转浅':'节令持平');
        basis.push(`月支${z}藏干${h}（${hw}）${kind}  得地 +${(base*w).toFixed(2)}（退气×${w.toFixed(2)}，${den}）`);
        return;
      }
      const nom=hi===0?0.5:(hi===1?0.3:0.2);   // 本中余基准位，节令深浅以此为基准乘出
      const dep=hideWeightOf(z,h,hs,mz,si)/nom;
      const w=POSW[i]*dep;
      basis.push(`地支${z}藏干${h}（${hw}）${kind}  得地 +${(base*w).toFixed(2)}（柱位×${POSW[i]}${dep!==1?`，节令深浅×${dep.toFixed(2)}`:''}）`);
    });
  });
  const rootWx=new Set();
  zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>rootWx.add(GAN_WX[h])); });
  const heBond={};
  gans.forEach((g,i)=>{
    if(i===2) return;
    gans.forEach((pg,j)=>{ if(j!==i && tianGanHe(g,pg)) heBond[i]=true; });
  });
  gans.forEach((g,i)=>{ if(i===2) return;   // 跳过日干位置；年、月、时干中与日干同字之比劫须计分
    const gw=GAN_WX[g];
    let v=0, why='';
    if(WX_SHENG[gw]===dwx){ v=1.5; why='生'; }
    else if(gw===dwx){ v=1; why='助'; }
    else if(WX_KE[gw]===dwx){ v=-0.8; why='克'; }
    else if(WX_SHENG[dwx]===gw){ v=-0.6; why='泄'; }
    else if(WX_KE[dwx]===gw){ v=-0.6; why='耗'; }
    if(!v) return;
    let f=1, tag='';
    if(heBond[i]){ f*=0.8; tag='（天干五合，羁绊减力）'; }
    if(rootWx.has(gw)) f*=1.15; else { f*=0.85; tag+='（虚透无根）'; }
    const add=v*f;
    basis.push(`天干${g}（${gw}）${why}日主  得势 ${add>=0?'+':''}${add.toFixed(2)}${tag}`);
  });
  const luZ=LU[dg], renZ=diWangZhiOf(dg);
  const luRenW={2:{lu:3.6,ren:4.0}, 3:{lu:3.1,ren:3.5}, 0:{lu:2.4,ren:2.7}};
  [0,2,3].forEach(i=>{
    const z=zhis[i]; if(!luZ) return; const w=luRenW[i];
    if(z===luZ){ basis.push(`地支${z}为日主${dg}之禄（临官、稳固之强根）  得地 +${w.lu}`); }
    else if(z===renZ){ basis.push(`地支${z}为日主${dg}之刃（帝旺、极致之强根）  得地 +${w.ren}`); }
  });
  const csZ = csStartOf(dg);
  if(csZ){
    const csW = {2:{y:2.2,n:1.4}, 3:{y:1.6,n:1.0}, 0:{y:1.3,n:0.8}};
    [0,2,3].forEach(i=>{
      const z=zhis[i]; const w=csW[i]; const yang=YANG.indexOf(dg)>=0;
      if(z===csZ){ const add=yang?w.y:w.n; basis.push(`地支${z}为日主${dg}之长生根（${yang?'阳干有力之根':'阴干次等根'}）  得地 +${add}`); }
    });
  }
  score = sub.ling + sub.di + sub.shi;   // 三因子显式求和 ≡ 原经验值 score，档位 3/6/9 不变
  // 局势（结构战和轴）：地支合冲会刑量化，仅作旺衰分析的结构参看
  const ju = juShi(zhis);
  const juScore = ju.score;
  const strength = score>=STRENGTH_CUT.strong?'身强': score>=STRENGTH_CUT.midStrong?'中和偏强': score>=STRENGTH_CUT.midWeak?'中和偏弱':'身弱';
  const strong = strength.indexOf('强')>=0, weak = strength.indexOf('弱')>=0;
  const strengthRule=`≥${STRENGTH_CUT.strong} 身强、≥${STRENGTH_CUT.midStrong} 中和偏强、≥${STRENGTH_CUT.midWeak} 中和偏弱、<${STRENGTH_CUT.midWeak} 身弱`;
  const scoreCriterion=[
    {key:'旺衰总分', basis:BZ_BASIS.score, input:{ling:sub.ling, di:sub.di, shi:sub.shi}, threshold:'得令、得地、得势三因子求和', result:score},
    {key:'旺衰档位', basis:BZ_BASIS.grade, input:{score}, threshold:strengthRule, result:strength}
  ];
  /* 七档细分（展示层，与 3/6/9 主档并参；主档口径不变，仅供细化观察） */
  const strengthFine = score>=12?'旺极（12 分以上）': score>=STRENGTH_CUT.strong?'偏强（9 至 12 分）': score>=STRENGTH_CUT.midStrong?'中和偏强（6 至 9 分）': score>=4.5?'中和（4.5 至 6 分）': score>=STRENGTH_CUT.midWeak?'中和偏弱（3 至 4.5 分）': score>=1.5?'身弱（1.5 至 3 分）':'衰弱（1.5 分以下）';
  /* 旺衰阈值敏感性：score = 得令+得地+得势（权重为经验值），3/6/9 三档为经验阈值，
     非绝对界线，±1 分左右即可能跨档；局势为结构战和轴，不计入档位，须与旺衰并参。
     实际强弱须结合根气、合化、透干、寒暖燥湿综合判断，本判定仅供初步参考。 */
  const strengthNote='旺衰以得令，得地，得势 三因子计分（权重为经验值）判定：得令看月令司令（人元司事当值之干，无出生日期时按月支本气），月支其余藏干按本气、中气、余气退气减权；得地看地支藏干根气，按柱位有别（日支最亲、时支次之、年支再次），禄、刃、长生诸强根另按柱位加权；得势看天干比劫印之助与官杀食伤财之耗（透干克泄耗计负分），透干通根者力显、虚透无根者力浮，天干五合者羁绊减力（化气成格由格局层另判）；3、6、9 三档为经验阈值，±1 分左右即可能跨档。另列局势为地支合冲会刑的结构战和轴：冲战伤根则根基动荡、合局会方则气机凝聚，不计入身强、身弱档位，但须与旺衰一并参看。实际强弱须综合寒暖燥湿判断，本结论仅供初步参考，不可执一。';
  // 喜忌五行集合（扶抑、调候、通关、病药、结构 共用）
  const xiCats = weak ? ['印星','比劫'] : ['官杀','食伤','财星'];
  const jiCats = weak ? ['官杀','食伤','财星'] : ['印星','比劫'];
  const catToWx=cat=>{
    if(cat==='比劫') return dwx;
    if(cat==='印星'){ for(const w in WX_SHENG) if(WX_SHENG[w]===dwx) return w; return null; }
    if(cat==='食伤') return WX_SHENG[dwx];
    if(cat==='财星') return WX_KE[dwx];
    if(cat==='官杀'){ for(const w in WX_KE) if(WX_KE[w]===dwx) return w; return null; }
    return null;
  };
  const xiWxSet=new Set(xiCats.map(catToWx).filter(Boolean));
  const jiWxSet=new Set(jiCats.map(catToWx).filter(Boolean));
  const xiWx=[...xiWxSet], jiWx=[...jiWxSet];
  // 扶抑，三得（得令、得地、得势）分解：解释“为何强、弱”
  const deLing = (lingWx===dwx) || (WX_SHENG[lingWx]===dwx);                  // 月令司令（无日期按本气）同气或生扶日主
  const rootN = BZ.zhis.filter(z=>(HIDE[z]||[]).includes(dg)).length;          // 日主之根（地支藏日主本干）
  const yinRootN = BZ.zhis.filter(z=>((HIDE[z]||[]).some(h=>WX_SHENG[GAN_WX[h]]===dwx))).length; // 印星根
  const luRenN = [0,2,3].filter(i=>zhis[i]===luZ||zhis[i]===renZ).length;      // 禄(临官)/刃(帝旺)强根数
  const biGanN = gans.filter((g,i)=>i!==2 && GAN_WX[g]===dwx).length;           // 比劫天干（含同字比劫）
  const yinGanN = gans.filter(g=>WX_SHENG[GAN_WX[g]]===dwx).length;            // 印星天干
  const deDi = rootN+yinRootN+luRenN, deShi = biGanN+yinGanN;
  const sanDe={ling:deLing, di:deDi, shi:deShi};
  let fu;
  // 扶抑用神直接编译结构化（xiCats/jiCats 类名、xiWx/jiWx 五行），零字符串解析；
  // xi/ji 保留原文案（含"生""扶"作用注）供页面展示
  if(strong) fu={xi:['官杀（克）','食伤（泄）','财星（耗）'], ji:['印星（生）','比劫（扶）'],
    xiCats:['官杀','食伤','财星'], jiCats:['印星','比劫'],
    xiWx:[keWxOfC(dwx), WX_SHENG[dwx], WX_KE[dwx]], jiWx:[shengWxOfC(dwx), dwx]};
  else if(weak) fu={xi:['印星（生）','比劫（扶）'], ji:['官杀（克）','食伤（泄）','财星（耗）'],
    xiCats:['印星','比劫'], jiCats:['官杀','食伤','财星'],
    xiWx:[shengWxOfC(dwx), dwx], jiWx:[keWxOfC(dwx), WX_SHENG[dwx], WX_KE[dwx]]};
  else fu={xi:['身平则扶抑不拘，以调候、通关为急'], ji:['视岁运而定'], xiCats:[], jiCats:[], xiWx:[], jiWx:[]};
  const SEASON={'寅':'春','卯':'春','辰':'春','巳':'夏','午':'夏','未':'夏','申':'秋','酉':'秋','戌':'秋','亥':'冬','子':'冬','丑':'冬'};
  const s=SEASON[mz];
  /* 调候取用：《穷通宝鉴》日干×月令全表直取，一百二十格无缺格。取用先后即主佐之序，
     首位为调候之急，余为辅佐；月令粗表 TIAOHOU_GAN 供择日造命页用。
     调候用神之五行即主用干所属五行，不由季节另定：全书逐格取用本就依日干与月令两事而定，
     冬月丙火取甲戊庚者，其调候之急在甲木引丁而非丙火暖局，若按季节一律判作火，
     则一百二十格中三十五格取用诸干根本不含所谓用神之五行，取法与结论自相打架。 */
  const TH = TIAOHOU[dg][mz];
  const _thWx = GAN_WX[TH[0]];
  let tiao;
  tiao={wx:_thWx, reason:{冬:'冬月严寒，水寒金冷，寒暖之偏当调',夏:'夏月燥热，火炎土燥，燥湿之偏当调',
    秋:'秋月金旺，燥气渐起，燥湿之偏当调',春:'春月寒湿犹存，寒暖之偏当调'}[s]};
  tiao.gan = TH;
  /* 调候喜忌：喜为取用诸干所属五行（去重，主佐并列即同喜），
     忌为"克取用五行者"减去取用自身所含之五行。
     后一步不可省：《穷通宝鉴》逐格取用多为主佐并用（如戊土酉月取丙癸、甲木寅月取丙癸），
     佐干之五行往往正是主干的克制方（癸水克丙火），若机械地只取主干五行再判其受克方为忌，
     则同一格里"用丙癸"与"忌水"并列，页面上自相矛盾。一百二十格中此类四十格。
     故忌神取"取用之外的克制方"：克取用五行而其五行不在取用之内者方为忌。 */
  const _thWxAll=[...new Set(TH.map(g=>GAN_WX[g]))];
  tiao.xiWx=_thWxAll;
  tiao.jiWx=_thWxAll.map(w=>keWxOfC(w)).filter(w=>w && _thWxAll.indexOf(w)<0);
  // 调候深化：由全局水火(寒暖)与燥湿土判定程度，而非仅看季节
  // 寒暖以月令季节为纲（夏月偏热、冬月偏寒），水火个数只做修正，午月天干多水不得判"寒"
  const _sHot=(s==='夏')?2:(s==='冬')?-2:0;   // 夏月火势占优、冬月火势受抑
  const _sCold=(s==='冬')?2:(s==='夏')?-2:0;
  const cold=(cnt['水']||0)+_sCold, hot=(cnt['火']||0)+_sHot;
  const wetLand=BZ.zhis.filter(z=>isWetEarth(z)).length, dryLand=BZ.zhis.filter(z=>isDryEarth(z)).length;
  // 燥湿须以月令季节为纲（春冬湿润、夏秋偏燥），仅数燥湿土会误判
  const _sMoist=(s==='春'||s==='冬')?1:0, _sDry=(s==='夏'||s==='秋')?1:0;
  const wetN=wetLand+_sMoist, dryN=dryLand+_sDry;
  let grade;
  if(cold>=hot+2) grade='寒（水冷金寒，需火暖）';
  else if(hot>=cold+2) grade='燥热（火炎土燥，需水润）';
  else if(wetN>dryN) grade='偏湿（湿土多，宜燥土、火助）';
  else if(dryN>wetN) grade='偏燥（燥土多，宜水润）';
  else grade='寒暖燥湿尚均';
  tiao.grade=grade;
  // 有力无力看取用诸干在四柱的落处，与旺衰得地同一部口径
  tiao.zhiGan = TH;
  /* 取用诸干逐个记落处：透干否、坐支通根否（本气为最强）、别支得根否 */
  const thPlaces = TH.map(g=>{
    let tou=-1, sitBen=false, sitRoot=false, otherRoot=false;
    gans.forEach((x,i)=>{ if(x===g) tou=i; });
    zhis.forEach((z,i)=>{
      const hs=HIDE[z]||[z];
      if(i===tou){ sitRoot=hs.indexOf(g)>=0; sitBen=hs[0]===g; }
      else if(hs.indexOf(g)>=0) otherRoot=true;
    });
    return {g, tou, sitBen, sitRoot, otherRoot};
  });
  /* 五级力度：透干坐本气根最得力、透干有根次之、透干无根为虚浮、只藏支者待岁运引出、全无者原局不现。
     取诸干中落处最优者定级（主佐并见时任得一干得力，调候即可行），故取最优不取首位。 */
  const thTier=p=> p.tou>=0 ? (p.sitBen?1:(p.sitRoot||p.otherRoot)?2:3) : (p.otherRoot?4:5);
  const thBest=thPlaces.reduce((a,b)=>thTier(b)<thTier(a)?b:a, thPlaces[0]);
  const thT=thTier(thBest);
  tiao.powerTier=thT;
  tiao.powerGan=thT<=4?thBest.g:'';
  tiao.powerShort={1:'真得力',2:'得力',3:'虚透',4:'待引',5:'原局不现'}[thT];
  tiao.powerWhy={1:'调候用干透出、坐支本气通根，调候有力',
    2:'调候用干透出、四柱有根，调候可行',
    3:'调候用干虽透、四柱无根，力浮待助',
    4:'调候用干未透、仅藏支中，须岁运引出方验',
    5:'调候用干四柱皆无，寒暖之偏须待岁运补救'}[thT];
  tiao.power={1:'真得力（调候用干透出、坐支本气通根，调候有力）',
    2:'得力（调候用干透出、四柱有根，调候可行）',
    3:'虚透（调候用干虽透、四柱无根，力浮待助）',
    4:'待引（调候用干未透、仅藏支中，须岁运引出方验）',
    5:'原局不现（调候用干四柱皆无，寒暖之偏须待岁运补救）'}[thT];
  const thTouArr=thPlaces.filter(p=>p.tou>=0).map(p=>p.g);
  const thRootArr=thPlaces.filter(p=>p.tou<0&&p.otherRoot).map(p=>p.g);
  tiao.d = `《穷通宝鉴》${dg}${dwx}生${SEASON[mz]}（${mz}月）调候取用：${TH.join('、')}（${thTouArr.length?('透干 '+thTouArr.join('')+(thT===3?'、四柱无根':'、四柱得根')):(thRootArr.length?('藏支 '+thRootArr.join('')):'原局未现，待岁运引出')}）。`;
  // 通关深化：扫描任意两行相战（含单边），优先喜用通关，判定通关用神力量
  let tong=null;
  const wars=[];
  ['木','火','土','金','水'].forEach(a=>{ const b=WX_KE[a]; if((cnt[a]||0)>=1 && (cnt[b]||0)>=1) wars.push({a,b,ma:cnt[a],mb:cnt[b]}); });
  if(wars.length){
    wars.sort((x,y)=>{
      const mx=WX_SHENG[x.a], my=WX_SHENG[y.a];
      const sx=xiWxSet.has(mx)?1:0, sy=xiWxSet.has(my)?1:0;
      if(sx!==sy) return sy-sx;                 // 优先通关落在喜用者
      return (y.ma+y.mb)-(x.ma+x.mb);           // 其次选战得最凶者
    });
    const w=wars[0]; const mid=WX_SHENG[w.a];
    const mGans=GAN_OF_WX[mid];
    const mTou=gans.some(g=>mGans.includes(g)), mRoot=BZ.zhis.some(z=>(HIDE[z]||[]).some(h=>mGans.includes(h)));
    const mPower=(mTou&&mRoot)?'强（透干得根）':(mTou||mRoot)?'有（有气）':'弱（需岁运助）';
    const mTend=jiWxSet.has(mid)?'但此通关恰为日主忌神，宜慎用或借岁运扶之':'且其五行正合日主喜用，一通百和';
    tong={wx:mid,gan:GAN_OF_WX[mid],war:`${w.a}（${w.ma}）克${w.b}（${w.mb}）`,power:mPower,
      note:`${w.a}（${w.ma}）克${w.b}（${w.mb}）相战，取“${mid}”通关（${GAN_OF_WX[mid].join('')}）；通关用神${mPower}，${mTend}。`};
    if(wars.length>1) tong.note+=`（另有相战：${wars.slice(1).map(x=>x.a+'克'+x.b).join('、')}）`;
    // 真假通关：通关用神本身是否被其忌神所克
    const keMid = Object.keys(WX_KE).find(w=>WX_KE[w]===mid);   // 克 mid 之五行
    const midAttacked = keMid && (cnt[keMid]||0)>0;
    tong.zhen = midAttacked ? ('假（通关用神“'+mid+'”被'+keMid+'克，须先制'+keMid+'方得通）') : '真（通关得力）';
    // 连环相战化解顺序：按凶度排序，共用通关者一举两得
    tong.order = wars.map(w2=>{ const m=WX_SHENG[w2.a]; return {war:`${w2.a}克${w2.b}（${w2.ma}、${w2.mb}）`, mediator:m, sameAsPrimary:(m===mid)}; });
  }
  let geName, geGan, geNameNote='';
  const geCriterion=[];
  /* 月支本气为比肩、劫财（非禄非刃）者，子平通称月劫格（禄劫一系：建禄、月刃、月劫）。
     本气取格与司令取格两路同用此名，免同一盘因透干路径不同而两名；
     本神之比肩、劫财在格局白话与十神表里仍各见其分，不失正偏。 */
  const geNameOf = tg => (tg==='比肩'||tg==='劫财') ? '月劫格' : tg+'格';
  if(mz===LU[dg]) geName='建禄格';
  /* 羊刃格按阴阳干分列：五阳干两说同支，月支为刃即出羊刃格；
     五阴干不入五阴干无刃说，唯禄前一辰说立刃，仍以羊刃格为名，取法在格下注明，
     不把“禄前一辰说”抬进格名。两说共用一套阳干刃支，分歧只在阴干立不立刃。 */
  else if(mz===REN_WUYIN[dg]) geName='羊刃格';
  else if(mz===REN_LUQIAN[dg]){ geName='羊刃格'; geNameNote='辛金戌月，按禄前一辰取刃；阴干另有帝旺取刃一说，本站从禄前一辰说。'; }
  else {
    // 取格：月令藏干透出者取格（《子平真诠》月令为用神所出）。本气透干恒取本气；
    // 本气不透而人元司令（当值藏干）透干时，以司令取格（中气、余气格），司令不当值的中气透干不在此列，
    // 以司令为月令实际当旺之气，旺者方堪为用；司令亦不透时仍依本气立名，待岁运引出。
    // 影响链：格名入 GE_USE（十神格全表在册），清浊、层次、破格判定、五法投票与五派喜忌均随 geUse 自动跟随。
    const mHide=HIDE[mz]||[mz];
    const benGan=mHide[0];
    const siGan=(si&&si.gan)||null;
    if(!gans.includes(benGan) && siGan && siGan!==benGan && mHide.indexOf(siGan)>=0 && gans.includes(siGan)){
      geGan=siGan;
      geName=geNameOf(tenGod(dg,geGan));
    } else {
      geGan=benGan;
      geName=geNameOf(tenGod(dg,geGan));
    }
  }
  geCriterion.push({key:'取格（月令）', basis:BZ_BASIS.geMonth, input:{monthZhi:mz, dayGan:dg, monthMainQi:mbWx, benGan:(HIDE[mz]||[mz])[0], siGan:(si&&si.gan)||null, gans, lu:LU[dg], renWuyin:REN_WUYIN[dg], renLuqian:REN_LUQIAN[dg], geGan:geGan||null},
    threshold:'月支为日主临官取建禄格；月支为阳干之刃取羊刃格；月支为阴干禄前一辰之刃亦取羊刃格，取法在格下注明；余者本气透干取本气，本气不透而司令透干取司令，否则依本气',
    result:{geName, geGan:geGan||null}});
  let geUse=GE_USE[geName]||{xi:'依格局而定',ji:'依格局而定'};
  // 身强身弱属状态而非喜用条目，随本盘强弱动态叠加，不作格局喜用表的固定项。
  // 格局喜用只表格局本身的十神、五行喜忌；身弱由本处按实际强弱动态叠加（身强则不显示身弱）。外格在下面会重建 geUse，此处叠加不生效。
  if(weak && geUse.xi && geUse.xi.indexOf('身弱')<0){
    geUse={xi: geUse.xi+'（身弱，喜用之外须兼用印比扶身，方堪任财官）', ji: geUse.ji};
  }
  /* 印重身强：正印、偏印格而印星两位以上、日主身强或中和偏强，印多为病；
     取财制印、食伤泄秀，官杀生印不取为喜。 */
  const _yinWxOf=(()=>{ for(const w in WX_SHENG) if(WX_SHENG[w]===dwx) return w; return null; })();
  const _killWxOf=(()=>{ for(const w in WX_KE) if(WX_KE[w]===dwx) return w; return null; })();
  const _yinAll=wxCountAll(gans,zhis)[_yinWxOf]||0;
  const _yinHeavy=(geName==='正印格'||geName==='偏印格')&&(strength==='身强'||strength==='中和偏强')&&(_yinAll>=2);
  if(_yinHeavy){
    geUse=geName==='正印格'
      ? {xi:'财星（财制印）、食伤（泄秀）',ji:'印星（印重）、比劫（帮身）'}
      : {xi:'财星（制枭）、食伤（泄秀）',ji:'印星（印重）、比劫（帮身）'};
    geCriterion.push({key:'印重身强取用',basis:BZ_BASIS.yinHeavy,input:{geName,strength,yinWx:_yinWxOf,yinCnt:_yinAll},
      threshold:'正印、偏印格而身强印重者，印多为病，取财制印、食伤泄秀；官杀生印不取为喜',result:{xi:geUse.xi,ji:geUse.ji}});
  }
  /* 财多身弱：正财、偏财格而财星两位以上、日主身弱或中和偏弱，财多为病；
     取印比扶身，官杀克身、食伤泄身不取为喜。 */
  const _wealthWxOf=WX_KE[dwx];
  const _caiAll=wxCountAll(gans,zhis)[_wealthWxOf]||0;
  const _caiWeak=(geName==='正财格'||geName==='偏财格')&&(strength==='身弱'||strength==='中和偏弱')&&(_caiAll>=2);
  if(_caiWeak){
    geUse={xi:'印星（生身）、比劫（帮身）',ji:'财星（财多身弱）、官杀（克身）、食伤（泄身）'};
    geCriterion.push({key:'财多身弱取用',basis:BZ_BASIS.caiWeak,input:{geName,strength,wealthWx:_wealthWxOf,caiCnt:_caiAll},
      threshold:'财格而身弱财旺者，财多为病，取印比扶身；官杀克身、食伤泄身，不取为喜',result:{xi:geUse.xi,ji:geUse.ji}});
  }
  // 外格识别（特殊格局）：从格、专旺、两气成象
  const wxSet2=new Set();
  gans.forEach(g=>wxSet2.add(GAN_WX[g]));
  zhis.forEach(z=>(HIDE[z]||[z]).forEach(h=>wxSet2.add(GAN_WX[h])));
  const wxDistinct=[...wxSet2];
  // 专旺看“异类（克我、我克、我生，即克泄耗）”是否近无；从格看“印比”是否仅日主自身
  const shengWo=(()=>{ for(const w in WX_SHENG) if(WX_SHENG[w]===dwx) return w; return null; })(); // 生我（印）
  const keWo=(()=>{ for(const w in WX_KE) if(WX_KE[w]===dwx) return w; return null; })();          // 克我（官杀）
  const woKe=WX_KE[dwx];   // 我克（财）
  const woSheng=WX_SHENG[dwx]; // 我生（食伤）
  const yiTotal=(cnt[keWo]||0)+(cnt[woKe]||0)+(cnt[woSheng]||0); // 异类（克泄耗）总量（本气口径）
  const yinBiTotal=(cnt[dwx]||0)+(cnt[shengWo]||0);               // 印比总量（含日主，本气口径）
  // 含藏干印比总量（从格展示用：本气口径印比仅日主，但藏干仍有微弱印比之气时须说明，避免与旺衰“得地”行打架）
  const cntAll=wxCountAll(gans,zhis);
  const yinBiAll=(cntAll[dwx]||0)+(cntAll[shengWo]||0);
  const congC = yiTotal>0 ? (yinBiTotal/yiTotal) : (yinBiTotal>0?999:0);  // 同党(印比)/异党(克泄耗) 比值，从格交叉验证
  let geOuter=null, geOuterNote='', geOuterDoubt='';
  // 化气格（天干五合）：日主参与五合、对方天干相见、且化神当令（月令本气=化神）则化气成格。
  // 此格以合化立局，与专旺、从、两气判法不同，须先于彼等判定，避免被误归普通格或外格。
  // 真伪（用户典籍资料：化气格）：日主有禄刃强根则不论化格，唯强根五行与化神相同者仍可入格；
  // 日主仅中余气微根、劫财透干帮身、合神或日主争合、化神无根而受重克者，立格而存化而不真之疑
  // （假化一类，须待运助方能成真）。
  let huaShen=null, geHuaQi=null;
  const WUHE=[['甲','己','土'],['乙','庚','金'],['丙','辛','水'],['丁','壬','木'],['戊','癸','火']];
  const huaPair=WUHE.find(p=>p[0]===dg||p[1]===dg);
  if(huaPair){
    const other=huaPair[0]===dg?huaPair[1]:huaPair[0];
    huaShen=huaPair[2];
    if(gans.includes(other) && mbWx===huaShen){
      /* 强根之查：禄刃按柱位计（年、日、时三支），与旺衰得地同一部口径；月支由化神当令覆盖，
         若为禄刃其五行必即化神，属强根与化神同气之例外（用户典籍资料：此根与化神五行相同、使化神更旺者仍可入格）。
         根非化神五行者，日主自有强根可倚、化气不专，化气格不成立，回落变格细判。 */
      const hardRoot=[0,2,3].some(i=>(zhis[i]===LU[dg]||zhis[i]===diWangZhiOf(dg)) && ZHI_WX[zhis[i]]!==huaShen);
      if(!hardRoot){
        geHuaQi=huaShen+'化气格';
        geOuter=geHuaQi;
        geOuterNote='日主'+dg+'与'+other+'天干五合（'+huaPair[0]+huaPair[1]+'合化'+huaShen+'），化神'+huaShen+'当令（月令'+mz+'本气'+mbWx+'），化气格成立。喜行化神旺地、顺其化气，忌原局印比扶身破化、克化神者损化。';
        /* 存疑诸因（化而不真之疑），逐因记明：
           一、日主微根未绝或劫财透干帮身，根气虽弱，究非无根；
           二、日主或合神重见，两干争合一干，其情不专（《渊海子平》神趣八法：己字中露出二甲字，谓之争合）；
           三、化神孤悬月令而克化神之五行成势，化神受制（用户典籍资料：化神不旺或局中见克化神者，以不论化格）。 */
        const huaDoubts=[];
        const micro=[];
        zhis.forEach(z=>{ const hs=HIDE[z]||[z]; hs.forEach((h,hi)=>{ if(hi>=1 && GAN_WX[h]===dwx) micro.push(z+'中'+h); }); });
        if(micro.length) huaDoubts.push('日主'+dg+'尚余'+micro.join('、')+'之微根，根气未尽');
        const jieGan=gans.find((g,i)=>i!==2 && g!==dg && GAN_WX[g]===dwx);
        if(jieGan) huaDoubts.push('劫财'+jieGan+'透干帮身');
        const nDg=gans.filter(g=>g===dg).length, nHe=gans.filter(g=>g===other).length;
        if(nDg>=2 || nHe>=2){
          const two=(nDg>=2?dg:other), one=(nDg>=2?other:dg);
          huaDoubts.push('局中'+two+'字重见（两'+two+'争'+one+'），争合、化气不专');
        }
        const huaTou=gans.some(g=>GAN_WX[g]===huaShen);
        const huaRoot=zhis.some((z,i)=>i!==1 && (HIDE[z]||[z]).some(h=>GAN_WX[h]===huaShen));
        const keHua=(()=>{ for(const w in WX_KE) if(WX_KE[w]===huaShen) return w; return null; })();
        const keN=cnt[keHua]||0;
        if(!huaTou && !huaRoot && keN>=2) huaDoubts.push('化神'+huaShen+'孤悬月令、别处无根，而克化神之'+keHua+'成势（'+keN+' 位），化神受制、化气不厚');
        if(huaDoubts.length) geOuterDoubt='日主'+dg+'与'+other+'天干五合、化神'+huaShen+'当令，化气格虽立，然'+huaDoubts.join('；')+'，化而不真之疑，实务须以普通格并参。';
      }
    }
  }
  if(!geOuter){
    // ==== 变格细判：专旺、从旺、从强三格（判据据《滴天髓》五格 + 用户典籍资料综合）====
    const _heOf=(wx)=>{ for(const g of DIZHI_SANHE) if(g[3]===wx&&g.slice(0,3).every(z=>zhis.includes(z))) return `${g[0]}${g[1]}${g[2]}三合${wx}局`; for(const g of DIZHI_SANHUI) if(g[3]===wx&&g.slice(0,3).every(z=>zhis.includes(z))) return `${g[0]}${g[1]}${g[2]}三会${wx}局`; return ''; };
    const _dwxHe=_heOf(dwx), _bi=cnt[dwx]||0, _yin=cnt[shengWo]||0, _gu=cnt[keWo]||0, _cai=cnt[woKe]||0, _shi=cnt[woSheng]||0;
    const _cntAll=wxCountAll(gans,zhis), _guAll=_cntAll[keWo]||0, _caiAll=_cntAll[woKe]||0;
    // 三合、三会成局之五行若属克泄耗日主（官杀、财、食伤），旺气被引去、非纯一势，专旺、从旺、从强均不成立
    const _juLeak=(()=>{ if(_gu||_cai||_shi){ for(const g of DIZHI_SANHE){ if([keWo,woKe,woSheng].indexOf(g[3])>=0 && g.slice(0,3).every(z=>zhis.includes(z))) return g[3]; } for(const g of DIZHI_SANHUI){ if([keWo,woKe,woSheng].indexOf(g[3])>=0 && g.slice(0,3).every(z=>zhis.includes(z))) return g[3]; } } return ''; })();
    // 极旺顺势变格总门槛（原"专旺格"门槛：日主极旺、克泄耗近无；三合泄耗局则非纯一势）→ 内部分 专旺、从旺、从强
    if(strong && yiTotal<=1 && !_juLeak){
      // ① 专旺格：日主得令 + 地支三合、三会成日主局 + 官杀不见 → 一字独旺（最纯贵格）
      if(_guAll===0 && _dwxHe && mbWx===dwx){
        const zn={'木':'曲直格','火':'炎上格','土':'稼穑格','金':'从革格','水':'润下格'}[dwx]||'专旺格';
        geOuter='专旺格'; geOuterNote='日主'+dg+'得令（月令本气'+dwx+'）、地支'+_dwxHe+'，日主极旺而官杀不见，一气独旺成'+zn+'。喜比劫、印、食伤泄秀；忌官杀（最忌），原局无食伤则忌财。';
      }
      // ② 从旺格：比劫主导（比劫>印）、不见官杀与财
      else if(_bi>_yin && _guAll===0 && _caiAll===0){
        geOuter='从旺格'; geOuterNote='满盘比劫（'+_bi+'位）主导、印星'+_yin+'为辅，日主极旺而官杀、财星不见，顺比劫旺势（从旺）。喜比劫、印；忌财星（比劫争财）、官杀；食伤视印轻重（印轻比重可泄秀）。';
      }
      // ③ 从强格：印主导、印比并旺（印≥比劫）、日主不失令
      else if(_guAll===0 && _caiAll===0){
        geOuter='从强格'; geOuterNote='印星'+shengWo+'主导、印比并旺（'+_yin+'位'+( _yin>=_bi?'≥':'>')+'比劫'+_bi+'），全局无财官食伤杂入（官杀生印虽不忌），日主不失令，顺印比之势（从强）。喜印比；忌财星坏印、食伤抗争。';
      }
    }
    // 从印（极旺之外、日主弱而印旺）：日主极弱无根、无比劫帮身而顺印势
    else if(weak && _yin>=2 && mbWx===shengWo && _yin>_bi && _cai===0 && _shi===0){
      geOuter='从印格'; geOuterNote='日主'+dg+'极弱无根、无比劫帮身，印星'+shengWo+'当令独旺（'+_yin+'位）主导，财克印、食伤泄印俱无，弃身顺从印势（从印）。喜印比；忌财星克印、食伤泄印；官杀生印不忌。';
    }
    else if(weak && yinBiTotal<=1){
      // 从格：日主极弱、印比俱无（仅日主自身）。从神须为实际最旺之异党（克我、我克、我生），
      // 直接按五行分布判定，不依赖 jiWxSet（从格时喜忌可能被清空，若为空会误归从杀）。
      const yiCands=[
        { wx:keWo, name:'从杀格', c:cnt[keWo]||0 },                 // 克我（官杀）
        { wx:WX_KE[dwx], name:'从财格', c:cnt[WX_KE[dwx]]||0 },     // 我克（财）
        { wx:WX_SHENG[dwx], name:'从儿格', c:cnt[WX_SHENG[dwx]]||0 } // 我生（食伤）
      ].sort((a,b)=> b.c-a.c);
      const topC=yiCands[0];
      const cn = topC.c>0 ? topC.name : '从格';   // 无明确异党可從（理论不发生，因 yinBiTotal<=1 必有异党）
      geOuter=cn; geOuterNote='日主极弱、印比俱无（仅日主自身），弃命相从：“'+cn+'”，喜行从神旺地、忌见印比扶身。'
        + ' 同党（印比）'+yinBiTotal+' 位、异党（克泄耗）'+yiTotal+' 位，比值 C≈'+(congC>=999?'∞':congC.toFixed(2))+'，几近弃命，从格成立。'
        + (yinBiAll>yinBiTotal ? '（按本气计印比仅日主；藏干中尚有微弱印比之气，力量单薄不足以扶身，仍以从论）' : '');
    }
    else if(weak && congC<0.25 && yinBiTotal>=2){
      // 比值交叉验证：印比不止一枚但同党远少于异党，几近从弱，留疑待斟酌（不强行从格）
      geOuterDoubt='日主印比虽不止一枚（'+yinBiTotal+' 位），但同党、异党比值 C≈'+congC.toFixed(2)+'(<0.25)，几近从弱之象；实务须斟酌是否真从、抑或仅为身弱待岁运扶起。';
    }
    else if(wxDistinct.length<=2){
      /* 两气成象（用户典籍资料：半壁格，又名两神成象）：全局仅两行，两行相生为顺气之象；
         两行相克亦为半壁格所载之一种情形，然相战非顺气，古法更须两行各占二干二支、力量相当，
         此判据宽于古法，故相克者立格而存疑（相克之疑为本站依体系推演）。
         力量相当之查（用户典籍资料：两者力量应平均，不可偏重或偏轻）：取五行能量分（wxElementScore，
         与五行能量卡同一部口径）计两行占比，一行不足一成者存疑。 */
      geOuter='两气成象';
      geOuterNote='全局仅 '+wxDistinct.join('、')+' 两行，两气成象、清纯专凝，喜顺其气、忌杂入他行。';
      const liangDoubts=[];
      if(wxDistinct.length===2){
        const w1=wxDistinct[0], w2=wxDistinct[1];
        if(WX_SHENG[w1]!==w2 && WX_SHENG[w2]!==w1)
          liangDoubts.push('两行相克（'+(WX_KE[w1]===w2?(w1+'克'+w2):(w2+'克'+w1))+'）相战，非相生顺气');
        const es=(typeof wxElementScore==='function')?wxElementScore(BZ):null;
        if(es){
          const lo=Math.min(es[w1]||0,es[w2]||0), hi=Math.max(es[w1]||0,es[w2]||0);
          if(hi>0 && lo/(lo+hi)<0.1) liangDoubts.push('两行能量分约 '+Math.round(lo)+' 比 '+Math.round(hi)+'，一行不足一成，非两气相当');
        }
      }
      if(liangDoubts.length) geOuterDoubt='全局虽仅 '+wxDistinct.join('、')+' 两行，然'+liangDoubts.join('；')+'，两气成象虽立而清纯有间，实务须以战和并参。';
    }
    else if(huaPair && gans.includes(huaPair[0]===dg?huaPair[1]:huaPair[0]) && mbWx!==huaShen){
      // 日主参与五合、对方相见，但化神未当令：合而不化，仅作天干五合论，不构成化气格
      const other=huaPair[0]===dg?huaPair[1]:huaPair[0];
      geOuterDoubt='日主'+dg+'与'+other+'天干五合（'+huaPair[0]+huaPair[1]+'合化'+huaShen+'），然化神'+huaShen+'未当令（月令'+mz+'本气'+mbWx+'），合而不化、化气格不真，仅作天干五合论。';
    }
  }
  if(geOuter) geName=geOuter;
  if(geOuter){
    geCriterion.push({key:'取格（变格）', basis:BZ_BASIS.geBian, input:{geOuter, monthMainQi:mbWx, yiTotal, yinBiTotal, congC, wxDistinct, huaShen:huaShen||null, strength, weak, cnt, reason:geOuterNote||null},
      threshold:'化气格先判：日主五合、对方透干、化神当令且无化神外强根；专旺、从旺、从强、从印、从格、两气成象依次按极旺、极弱、两行判',
      result:geOuter});
  }
  // 外格杂格识别（ZAGE_DEF 全表，16 式）：正格、变格、杂格三者互斥，只取其一，
  // 变格（专旺、从、两气、化气）优先；无变格且杂格命中时，杂格即为主格（以杂格自身立格、取喜忌），不并列正格。
  // 多格命中：按 pri（成格严格度，越大越贵、越苛刻）降序取主格；命中全部保留进 geZaGeAll 供分段展示。
  const geZaGeAll=[];
  for(const z of ZAGE_DEF){ const hit=z.d?(z.d.indexOf(BZ.gans[2]+BZ.zhis[2])>=0):(z.c&&z.c(BZ)); if(hit) geZaGeAll.push(z); }
  geZaGeAll.sort((a,b)=>(b.pri||0)-(a.pri||0));                 // 按成格严格度降序
  const geZaGe = geZaGeAll.map(z=>z.n);
  /* 取格次序：月令正格有气（喜用透干或得根）则正格为主，所有杂格只作辅格；
     月令正格喜用虚浮不成时，杂格按 pri 最高者为主。日贵、日德与其他杂格同一条规则，不另设特例。 */
  const _monthUseWx=structWxOf(extractCats(geUse.xi),geUse.xi,dwx,false);
  const _monthGuGans=_monthUseWx.flatMap(w=>GAN_OF_WX[w]);
  const _monthGuTou=gans.some(g=>_monthGuGans.includes(g));
  const _monthGuRoot=BZ.zhis.some(z=>(HIDE[z]||[]).some(h=>_monthGuGans.includes(h)));
  const _monthOk=_monthGuTou||_monthGuRoot;
  const geZaMain=(!geOuter&&!_monthOk)?(geZaGeAll[0]||null):null;
  const isZaGe = !!geZaMain && !geOuter;
  if(isZaGe){
    const zMain=geZaMain;   // 多格命中取成格严格度最高者（pri 最大）为主格
    geName=zMain.n; geGan=null; // 杂格不取月令藏干
    geUse={xi:zMain.xi||'依格局而定', ji:zMain.ji||'依格局而定'};
    geCriterion.push({key:'取格（杂格）', basis:BZ_BASIS.geZa, input:{hits:geZaGeAll.map(z=>({name:z.n, pri:z.pri||0})),monthGuTou:_monthGuTou,monthGuRoot:_monthGuRoot},
      threshold:'月令正格喜用虚浮不成时，杂格按成格严格度 pri 降序取首为主；正格有气则杂格只作辅格',
      result:{geName, isZaGe}});
  } else if(geZaGeAll.length){
    geCriterion.push({key:'取格（辅格）', basis:BZ_BASIS.geZa, input:{hits:geZaGeAll.map(z=>({name:z.n, pri:z.pri||0})),monthGuTou:_monthGuTou,monthGuRoot:_monthGuRoot},
      threshold:'月令正格有气，杂格只作辅格；主格仍取月令',
      result:{fuGe:geZaGe}});
  }
  // 外格取法：专旺、从、两气，不取月令藏干
  if(geOuter==='专旺格'){
    const zwName={'木':'曲直格','火':'炎上格','土':'稼穑格','金':'从革格','水':'润下格'}[dwx]||'专旺格';
    geGan=zwName;                                  // 取代“取格藏干 X”
    const _shi0=(cnt[woSheng]||0)<=0;
    geUse={xi:`${dwx}、${shengWo}（日主一气独旺，顺其势；食伤泄秀亦可）`, ji:`${keWo}（官杀逆克最忌）${_shi0?('、'+woKe+'（原局无食伤则忌财破局）'):''}`};
    // 取格疑问：异类（克泄耗）未绝、仅余微弱 1 位时，专旺格成立但已伏破格之患，须点明取格之疑
    if(yiTotal>0){
      const weak=[];
      if((cnt[keWo]||0)>0) weak.push(keWo+'（官杀）');
      if((cnt[woKe]||0)>0) weak.push(woKe+'（财）');
      if((cnt[woSheng]||0)>0) weak.push(woSheng+'（食伤）');
      geOuterDoubt='然本局异类（克、泄、耗）仅 '+yiTotal+' 位且微弱：'+weak.join('、')+'，专旺格虽立却非绝对纯粹，岁运逢其旺地（扶起官杀、财、食伤或逆克专旺）则专旺破，转为身强普通格。取格宜留此一问，实务仍当斟酌。';
    }
  } else if(geOuter==='从旺格'){
    // 从旺：顺比劫旺势。喜比劫、印；忌财（比劫争财）、官杀（逆旺）；食伤视印轻重（印重忌抗争、印轻比重可泄秀）
    geGan=null;
    const _yinN=cnt[shengWo]||0;
    const _shiNote=(cnt[woSheng]||0)>0 ? (_yinN>=2?woSheng+'（印重忌食伤抗争）':woSheng+'（印轻比重，食伤可泄秀，不忌）') : '';
    geUse={xi:`${dwx}、${shengWo}（顺比劫旺势）`, ji:`${woKe}（比劫争财）、${keWo}（官杀逆旺）${_shiNote?('、'+_shiNote):''}`};
  } else if(geOuter==='从印格'||geOuter==='从强格'){
    // 从印、从强：顺印比之势，非弃命从异党。喜印比助势，忌财克印、食伤与印抗争；官杀生印不忌
    geGan=null;
    geUse={xi:`${shengWo}、${dwx}（顺印比之势）`, ji:`${woKe}（财克印）、${woSheng}（食伤与印争）`};
  } else if(geOuter && geOuter.indexOf('从')===0){
    let cm=null,cc=-1; jiWxSet.forEach(w=>{ const c=cnt[w]||0; if(c>cc){cc=c;cm=w;} });
    const shengCm=(()=>{ for(const w in WX_SHENG) if(WX_SHENG[w]===cm) return w; return null; })();
    geGan=null;                                    // 从格无“月令藏干”取法
    // 用神优先：从儿格 shengCm 恰为日主原气(dwx)时，忌中的 dwx 与喜重叠，剔除并同步说明词（如甲日主从儿火，木在喜=生食伤之源，又岂能复列为忌）
    const xiArrFrom=[cm, shengCm].filter(Boolean);
    const jiArrFrom=[dwx, shengWo].filter(Boolean);
    const xiSetFrom=new Set(xiArrFrom);
    const jiCleanFrom=jiArrFrom.filter(w=>!xiSetFrom.has(w));
    const jiNoteFrom=(jiCleanFrom.length===jiArrFrom.length)?'（印比扶身则破从）':(jiCleanFrom.length?'（印扶身则破从）':'');
    geUse={xi:xiArrFrom.join('、')+'（从神旺地）', ji:jiCleanFrom.join('、')+jiNoteFrom};
  } else if(geOuter==='两气成象'){
    geGan=null;
    const two=wxDistinct.join('、'), other=['木','火','土','金','水'].filter(w=>!wxDistinct.includes(w)).join('、');
    geUse={xi:`${two}（两气专凝，顺其气）`, ji:`${other}（杂入他行则破）`};
  } else if(geOuter && geOuter.indexOf('化气')>=0){
    // 化气格用神：化神旺地（化神本身及其生源）恒为喜。
    // 忌分两种：日主被化去(dwx≠化神)时，印比扶身则破化，故日主原气+印星+克化神者为忌；
    //          日主即化神(dwx=化神，如庚日乙庚化金)时，印比本是化神同类、反助化，仅克化神者为忌。
    const shengHua=(()=>{ for(const w in WX_SHENG) if(WX_SHENG[w]===huaShen) return w; return null; })();
    const keHua=(()=>{ for(const w in WX_KE) if(WX_KE[w]===huaShen) return w; return null; })();
    const xieHua=WX_SHENG[huaShen]||null;  /* 泄化神者（化神所生），泄化神则损化 → 忌 */
    const keShengHua=shengHua?(()=>{ for(const w in WX_KE) if(WX_KE[w]===shengHua) return w; return null; })():null; /* 克生源者，损化神生源 → 忌 */
    const uniq=a=>{ const s=new Set(); return a.filter(x=>{ if(s.has(x)) return false; s.add(x); return true; }); };
    const xiArr=uniq([huaShen, shengHua].filter(Boolean));
    const selfHua=(dwx===huaShen); // 日主即化神：庚日乙庚化金、戊日戊癸化火、甲日甲己化土、壬日丁壬化木、丙日丙辛化水
    const jiArrRaw=selfHua ? uniq([keHua, xieHua, keShengHua].filter(Boolean))
                           : uniq([dwx, shengWo, keHua, xieHua, keShengHua].filter(Boolean));
    // 用神优先：非 selfHua 且印星=化神时（丁壬化木，丁日主、戊癸化火，戊日主），shengWo 恰在喜中，剔除并同步说明词，防"喜火又忌火"
    const xiSet2=new Set(xiArr);
    const jiArr2=jiArrRaw.filter(w=>!xiSet2.has(w));
    let jiNote2=selfHua?'（克化神者损化）':'（印比扶身破化、克化神者损化）';
    if(!selfHua && jiArr2.length!==jiArrRaw.length){
      const parts=[];
      if(jiArr2.includes(dwx)) parts.push('比劫扶身则破化');
      if(jiArr2.includes(keHua)) parts.push('克化神者损化');
      jiNote2=parts.length?('（'+parts.join('、')+'）'):'';
    }
    geGan=null;
    geUse={xi:xiArr.join('、')+'（化神旺地，顺其化气）',
           ji:jiArr2.join('、')+jiNote2};
  }
  // 全命中格局并列展示（geUse 已全部设置完）：变格用其 geUse.xi/ji、外格杂格用 z.xi/z.ji，每个都列出喜忌（数据多样性）。
  // 主格（喜忌之依）恒为排最前者：变格命中→变格为主；仅杂格→pri 最高者为主。其他模块只读主格 geName/geUse，保证唯一性。
  geCriterion.push({key:'取格结论', basis:BZ_BASIS.geConcl, input:{geOuter:geOuter||null, isZaGe, zaGeHits:geZaGe},
    threshold:'变格优先于杂格；月令正格有气则正格为主、杂格为辅；正格喜用虚浮不成则杂格为主',
    result:{geName, geGan:geGan||null}});
  const geAllDisplay=[];
  if(geOuter){ geAllDisplay.push({tag:'变格', name:geOuter, note:geOuterNote||'', xg:'喜 '+geUse.xi+'；忌 '+geUse.ji, main:true, pri:900}); }
  geZaGeAll.forEach(z=>{ geAllDisplay.push({tag:(z===geZaMain?'格':'辅格'), name:z.n, note:z.note+(z.yun?' 运向：'+z.yun:''), xg:(z.xi?('喜 '+z.xi+'；忌 '+z.ji):''), main:(!geOuter&&z===geZaMain), pri:(z.pri||0)}); });
  geAllDisplay.sort((a,b)=>b.pri-a.pri);
  // 单格不标序号直接输出；多格"以下格局供参考"并按序分段（每条以句号收尾）
  const _onePt=r=>{ const s=r.name+'【'+(r.main?'主':'次')+r.tag+'】'+r.note+(r.xg?('；'+r.xg):''); return s.replace(/[。；\s]+$/,'')+'。'; };
  const geZaGeNote = geAllDisplay.length ? (geAllDisplay.length===1 ? ('所应格局：'+_onePt(geAllDisplay[0])) : ('所应格局：以下格局供参考。'+geAllDisplay.map((r,i)=>'<br>'+(i+1)+'. '+_onePt(r)).join(''))) : '';
  // 顶层设计：用途句在此编译一次为结构化（十神类集 xiCats/jiCats + 五行集 xiWx/jiWx），
  // 编译点位于 geUse 全部赋值完成后，消费方只读编译产物字段，不解析句子文本
  // 杂格主格：xi/ji 为杂格本格喜忌（五行字直接取，十神类按日主映射，如魁罡"印星、比劫"跨日主亦成立）
  const _zageWx=(s)=>{ const set=new Set(); String(s||'').replace(/[（(][^）)]*[）)]/g,'').split(/[、,，，]/).forEach(t=>{ const x=t.trim(); if('木火土金水'.indexOf(x)>=0) set.add(x); else if(/印|枭/.test(x)) set.add(shengWxOfC(dwx)); else if(/比|劫|刃/.test(x)) set.add(dwx); else if(/食|伤/.test(x)) set.add(WX_SHENG[dwx]); else if(/财/.test(x)) set.add(WX_KE[dwx]); else if(/官|杀/.test(x)) set.add(keWxOfC(dwx)); }); return Array.from(set); };
  const _gxiWx = isZaGe ? _zageWx(geUse.xi) : structWxOf(extractCats(geUse.xi), geUse.xi, dwx, !!geOuter);
  // 冲突消解：同五行既在喜又在忌时，喜用五行优先，忌五行剔除，避免喜忌同五行自相矛盾
  const _gjiWx = (isZaGe ? _zageWx(geUse.ji) : structWxOf(extractCats(geUse.ji), geUse.ji, dwx, !!geOuter)).filter(w=>_gxiWx.indexOf(w)<0);
  geUse={ ...geUse,
    xiCats: extractCats(geUse.xi), jiCats: extractCats(geUse.ji),
    xiWx: _gxiWx, jiWx: _gjiWx };
  // 格局清浊（喜用透干得根则清、成；外格另论；杂格以本格喜用判，不依扶抑集）
  const _judgeWx = isZaGe ? (geUse.xiWx||[]) : xiWx;
  const xiGans=_judgeWx.flatMap(w=>GAN_OF_WX[w]);
  const xiTou=gans.some(g=>xiGans.includes(g));
  const xiRoot=BZ.zhis.some(z=>(HIDE[z]||[]).some(h=>xiGans.includes(h)));
  let geQing = geOuter ? (geOuter==='从格'||geOuter.indexOf('从')===0?'从神旺则清（弃命相从，从神即用）':'清纯（特殊格局，一气专凝）')
                       : (xiTou&&xiRoot)?'清（喜用透干得根，格局成立）':(xiTou||xiRoot)?'半清（喜用有一气）':'浊（喜用虚浮，待岁运引出）';
  // 格局层次：成格、变格、破格（正格按喜用透干得根判定；外格另论）
  let geLevel, geLevelNote, geBreak=[];
  /* 十神落处：某十神或十神类在四柱的落处（透干否、坐支本气通根否、别支得根否）。
     正格破格与相神两处共用，故提在成败块之外；日干自身不入透干（日主不参与破与相）。 */
  const TEN_SPECIFIC=new Set(Object.keys(TEN_CLASS));
  const tenMatch=(name,cat)=>TEN_SPECIFIC.has(cat)?name===cat:shenCat(name)===cat;
  const catPresent=(cats)=>{
    let tou=[], root=[];
    const hit=g=>cats.some(c=>tenMatch(tenGod(dg,g),c));
    gans.forEach((g,i)=>{ if(i!==2 && hit(g)) tou.push(g); });
    BZ.zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>{ if(hit(h)) root.push(h); }); });
    return {tou, root:[...new Set(root)], any:tou.length>0||root.length>0};
  };
  /* 成局之查：三合局、三会方皆聚一方之气，某五行得之则势成（支元相合之通例，非专篇断语，故不标篇目）。
     破格之神与救应之神同此一查：破神得局则破格之势益甚，救神得局则救应有力。 */
  const juOfWx=(w)=>{
    if(!w) return '';
    const g=DIZHI_SANHE.find(x=>x[3]===w && x.slice(0,3).every(z=>BZ.zhis.includes(z)));
    if(g) return g.slice(0,3).join('')+'三合'+w+'局';
    const h=DIZHI_SANHUI.find(x=>x[3]===w && x.slice(0,3).every(z=>BZ.zhis.includes(z)));
    return h?h.slice(0,3).join('')+'三会'+w+'方':'';
  };
  /* 受伤之查：一神虽在，尚有自身难保两途，被他干合去则绊住而不得施为，根支逢冲则根气动摇。
     救应之神与相神同此一查，受伤者不得作有力论（救而不行）。日主不预此列：日干合官合财乃
     日主自用其财官，非他神被伤，与 catPresent 排除日干同一口径。 */
  const hurtOf=(gan)=>{
    if(!gan||gan===dg) return '';
    const hePair=TIANGAN_HE.find(p=>p[0]===gan||p[1]===gan);
    const mate=hePair?(hePair[0]===gan?hePair[1]:hePair[0]):'';
    if(mate && gans.includes(mate) && mate!==gan && mate!==dg) return {text:gan+'被'+mate+'合去', kind:'合'};
    /* 根支须藏有此干方为其根：相神、救神之候选常是数类并集，若按类取支，会取到只藏同类他干之支，
       判语却直书"某宫此干之根"，便成无据之说。 */
    const rootZ=BZ.zhis.filter(z=>(HIDE[z]||[]).indexOf(gan)>=0);
    const hurt=[], safe=[], chongSet=new Set();
    for(const z of rootZ){
      const c=DIZHI_CHONG.find(p=>p[0]===z||p[1]===z);
      const o=c?(c[0]===z?c[1]:c[0]):null;
      if(o && BZ.zhis.includes(o)){ hurt.push(z+'宫'+gan+'之根逢'+o+'冲'); chongSet.add(o); } else safe.push(z);
    }
    if(hurt.length && !safe.length){
      /* 一冲而根多者，冲者寡、根众未散，作救而力弱，不作救而不行。 */
      if(rootZ.length>chongSet.size) return {text:hurt.join('、')+'，冲者寡而根多', kind:'冲弱'};
      return {text:hurt.join('、'), kind:'冲'};
    }
    if(hurt.length && safe.length) return {text:hurt.join('、')+'，余根犹存', kind:'冲弱'};
    return '';
  };
  if(geOuter){
    geLevel='成格（特殊格）';
    geLevelNote='专旺、从、两气、化气等外格，一气专凝或化气成形，格局成立；破格之患在岁运逆其势（专旺逢逆克、化气格逢印比扶身或克化神）';
    geCriterion.push({key:'成格（特殊格）', basis:BZ_BASIS.geOuter, input:{geOuter}, threshold:'外格一气专凝或化气成形即成立，破格之患在岁运逆其势', result:geLevel});
    geCriterion.push({key:'层次判据', basis:BZ_BASIS.geLevelOuter, input:{geOuter, special:true}, threshold:'外格成格即定层次，破格之患在岁运逆其势', result:geLevel});
  } else {
    // 喜用五行：直接读编译好的 geUse.xiWx（结构化字段，直接读取）
    const _useWx=new Set(geUse.xiWx||[]);
    const guWx=_useWx;
    const guGans=[...guWx].flatMap(w=>GAN_OF_WX[w]);
    const guTou=gans.some(g=>guGans.includes(g));
    const guRoot=BZ.zhis.some(z=>(HIDE[z]||[]).some(h=>guGans.includes(h)));
    const guFails=!guTou && !guRoot;   // 喜用彻底虚浮（不透干且不得根）
    // 破格判定：喜用虚浮，且存在专破此格之力（克喜用之五行成势、喜用根被冲、财格比劫夺财）。
    // 关键：破格之力不得是喜用本身（避免把“喜用成势”误判为破格）。
    const breakWx=new Set();
    [...guWx].forEach(w=>{ const ke=Object.keys(WX_KE).find(k=>WX_KE[k]===w); if(ke && !guWx.has(ke)) breakWx.add(ke); }); // 克喜用者
    if(/财/.test(geName) && !isZaGe && !guWx.has(dwx)) breakWx.add(dwx);          // 财格：比劫夺财（杂格不套正格破格特判）
    if(/官杀|正官|七杀/.test(geName) && !isZaGe) breakWx.delete(keWo);            // 官杀乃格局本体，不作文破格力（杂格不套）
    const breakGans=[...breakWx].flatMap(w=>GAN_OF_WX[w]);
    const breakTou=gans.some(g=>breakGans.includes(g));
    const breakRoot=BZ.zhis.some(z=>(HIDE[z]||[]).some(h=>breakGans.includes(h)));
    const poStrong=(breakTou||breakRoot) && [...breakWx].some(w=>(cnt[w]||0)>=2);
    // 喜用之根被冲（地支六冲抵消喜用根气）
    const guZhiSet=new Set(BZ.zhis.filter(z=>(HIDE[z]||[]).some(h=>guGans.includes(h))));
    const rootChong=guZhiSet.size>0 && BZ.zhis.some(z=>{ const c=DIZHI_CHONG.find(p=>p[0]===z||p[1]===z); const other=c?(c[0]===z?c[1]:c[0]):null; return other && guZhiSet.has(other); });
    const isPo=guFails && (poStrong || rootChong);
    geCriterion.push({key:'喜用落处', basis:BZ_BASIS.geUsePos, input:{useWx:[...guWx], guTou, guRoot, guFails},
      threshold:'喜用五行之干透干为 guTou，地支藏干见之为 guRoot，两者皆无为虚浮',
      result:{guTou, guRoot, guFails}});
    geCriterion.push({key:'破格之力', basis:BZ_BASIS.gePo, input:{breakWx:[...breakWx], breakTou, breakRoot, poStrong, rootChong, guFails},
      threshold:'克喜用之五行或财格之比劫为破格之力；破神透干或得根且其五行在局中两位以上为成势；喜用之根逢冲亦破',
      result:{isPo}});
    /* 破格之门不止"喜用虚浮"一路：GE_USE 逐格写明的破格之由（伤官克官、官杀混杂、枭神夺食、
       比劫夺财等）按 GE_BREAK 逐格查：
       破格之神透干或得根即成破格之势，再看救应之神是否得力（透干得根为有力、仅藏支为待引、
       四柱皆无为无救）。有救者败而复成，无救者格破无用，破而带救者格成而带疾。 */
    const geBreakList=[];
    const _geBreakDef=_yinHeavy
      ? [{po:'印星',why:'印重身强，印多为病',jiu:'财星',how:'财星制印'},
         {po:'比劫',why:'比劫帮身，身旺无泄',jiu:'食伤',how:'食伤泄秀'}]
      : _caiWeak
      ? [{po:'财星',why:'财多身弱，财多为病',jiu:'比劫',how:'比劫帮身制财'},
         {po:'官杀',why:'官杀克身，身弱难任',jiu:'印星',how:'印星化杀生身'}]
      : (GE_BREAK[geName]||[]);
    _geBreakDef.forEach(b=>{
      const poCats=[b.po], jiuCats=[b.jiu];
      const poAt=catPresent(poCats), jiuAt=catPresent(jiuCats);
      if(!poAt.any) return;                       // 破格之神未现，此条不成立
      if(poAt.root.length && !poAt.tou.length) return;   // 仅藏支未透，破而不显，不作破论
      /* 破格之势不止透干一端：破神之五行在地支成三合三会，则聚成一方之气，虽只一干透出、
        其势已厚，与数干并透同观（论救应须先量破格之力，力厚者救应亦须更力）。 */
      const poJu=juOfWx(GAN_WX[poAt.tou[0]]||'');
      /* 救应之神亦有两等自损：被他干合去则绊住不为我用，根支逢冲则根气动摇。二者皆令
         "有救"降等为"救而不行"，方合"救应须得力"之义，不使纸上之救误作局中之救。 */
      const jiuGan=jiuAt.tou[0]||jiuAt.root[0]||'';
      const _jh=jiuGan?hurtOf(jiuGan):'';
      const jiuHurt=_jh?_jh.text:'';
      const jiuKind=_jh?_jh.kind:'';
      const jiuJu=juOfWx(GAN_WX[jiuGan]||'');
      const jiuLbl=jiuGan?('（'+jiuGan+'）'):'';
      let power;
      if(jiuAt.tou.length && jiuAt.root.length) power=jiuHurt?(jiuKind==='冲弱'?'救而力弱':'救而不行'):'有救';
      else if(jiuAt.any) power='救而力弱';
      else power='无救';
      /* 救神得局只于有救一路言"救之有力"：救而力弱、救而不行既已降等，再称有力便与本句自相矛盾。
         力弱一路亦不隐救神受伤之实（被合被冲皆使救应更难），故受伤之由两句并入。 */
      const jiuJuSays=(jiuJu&&power==='有救')?('，救应'+jiuJu+'，救之有力'):'';
      const jiuHurtSays=jiuHurt?('，'+jiuHurt):'';
      geBreakList.push({po:b.po, poGan:poAt.tou[0]||poAt.root[0]||'', why:b.why, poJu,
        jiu:b.jiu, jiuGan, how:b.how, power, jiuHurt, jiuJu,
        note:b.why+'（'+b.po+(poAt.tou.length?('透'+poAt.tou.join('')):('藏支'+poAt.root.join('')))+'）'
          + (poJu?('，'+poJu+'，破格之势聚而益甚'):'')
          + jiuJuSays
          + (power==='有救' ? ('，所幸'+b.jiu+jiuLbl+'透干得根、'+b.how+'，破而有救、格成而带疾')
             : power==='救而不行' ? ('，'+b.jiu+jiuLbl+'虽有而'+jiuHurt+'，救而不行，须岁运解其'+jiuKind+'、方得施救')
             : power==='救而力弱' ? ('，'+b.jiu+jiuLbl+'虽有而力弱'+jiuHurtSays+'（须'+b.how+'），救应须待岁运引出')
             : ('，四柱无'+b.jiu+'可救（须'+b.how+'），格破无用，宜顺破格之势、待岁运补救'))});
      geCriterion.push({key:'救应', basis:BZ_BASIS.geJiu, input:{po:b.po, poGan:poAt.tou[0]||poAt.root[0]||'', poJu, jiu:b.jiu, jiuGan, jiuTou:jiuAt.tou, jiuRoot:jiuAt.root, jiuHurt, jiuJu},
        threshold:'救神透干且得根为有救；仅透干或仅得根为救而力弱；皆无为无救；救神被合或被冲为救而不行',
        result:power});
    });
    const hasPo=geBreakList.length>0;
    /* 救而不行与无救同归破格：救神被合被冲则绊住而不得施为，纸上之救非局中之救，
       与"无救"结局一致。故降等次第以无救、救而不行为一等（破格），救而力弱为又一等（带疾）。 */
    const worst=hasPo?geBreakList.find(b=>b.power==='无救')||geBreakList.find(b=>b.power==='救而不行')||geBreakList.find(b=>b.power==='救而力弱')||geBreakList[0]:null;
    const poDead=hasPo && (worst.power==='无救'||worst.power==='救而不行');
    if(guTou&&guRoot){
      if(poDead){
        geLevel='破格';
        geLevelNote='喜用虽透干得根，然'+worst.note+'。';
      } else if(hasPo){
        geLevel='成格（带疾）';
        geLevelNote='喜用透干得根，格局成立；'+geBreakList.map(b=>b.note).join('；')+'。';
      } else {
        geLevel='成格（清纯）'; geLevelNote='喜用透干得根，格局成立、清纯。';
      }
    }
    else if(isPo){ geLevel='破格'; geLevelNote='喜用虚浮不上局，且局中'+[...breakWx].map(w=>w+'行').join('、')+(rootChong?'冲克喜用之根':'成势专破此格（'+geName+'）')+'，格局被破，宜制化破格之力、借岁运扶喜用。'; }
    else if(poDead){
      geLevel='破格'; geLevelNote='喜用未透干不得根，兼'+worst.note+'。';
    }
    else if(hasPo){
      geLevel='半成格（破而有救）';
      geLevelNote='喜用仅得透干或得根其一，格局半成；'+geBreakList.map(b=>b.note).join('；')+'。';
    }
    else if(guTou||guRoot){ geLevel='半成格（喜用半透）'; geLevelNote='喜用仅得透干或得根其一，格局半成，岁运引出方全。'; }
    else { geLevel='待成格（喜用未透）'; geLevelNote='喜用未透干不得根，且无明显破格之力，格局待成，须岁运引动。'; }
    geCriterion.push({key:'层次判据', basis:BZ_BASIS.geLevel, input:{guTou, guRoot, isPo, poDead, hasPo, worst:worst?{po:worst.po, power:worst.power}:null},
      threshold:'透干且得根者成格，破神无救或救而不行为破格，破而有救为成格带疾；喜用虚浮兼破力为破格；未透不得根而破神无救为破格；有救为半成；仅得其一为半成；皆无为待成',
      result:geLevel});
    geBreak=geBreakList;
  }
  /* 相神（《子平真诠·论相神》）：相神者辅格而成用者也，生喜用者为相，制忌护用者亦为相。
     格局既由月令取定，成格与否更看有无相神：无相神则格孤，有相神则格活。
     相神之力与喜用同一部口径（透干得根为有力、仅透无根为力浮、仅藏支为待引、皆无为原局不现）。 */
  const geXiang=(()=>{
    if(geOuter||isZaGe) return null;
    const useCats=extractCats(geUse.xi), jiCatsOf=extractCats(geUse.ji);
    if(!useCats.length) return null;
    /* 相神不得取忌神之类：生喜用者是相、制忌护用者亦是相，然某类既列本格之忌、又不在喜用之中，
       则取之为相便与本格忌法自相矛盾（月劫格忌比劫争财，食伤之生源恰是比劫，若径取比劫为相，
       便是以本格所忌者为相）。故候选先汰去入忌而未入喜之类；既入喜者从喜，与本格喜忌冲突消解同口径。 */
    const catOf=c=>shenCat(c);
    const useCatSet=new Set(useCats.map(catOf));
    const jiCatSet=new Set(jiCatsOf.map(catOf));
    const notJi=(c)=>{ const cc=catOf(c); return !(jiCatSet.has(cc) && !useCatSet.has(cc)); };
    // 生喜用之类：十神链上一环（官得财生、印得官生、财得食生……按喜用类反推其生源）
    const SHENG_PAIR={'官杀':'财星','财星':'食伤','印星':'官杀','食伤':'比劫','比劫':'印星'};
    const srcCat=useCats.map(c=>SHENG_PAIR[c]).filter(c=>c&&notJi(c));
    const srcSet=new Set(srcCat.map(catOf));
    // 制忌护用之类：克忌神之类（忌食伤者印制之、忌官杀者食制之、忌比劫者官制之、忌印星者财制之）
    const KEJI_PAIR={'食伤':'印星','官杀':'食神','印星':'财星','财星':'比劫','比劫':'官杀'};
    const guardCats=[...new Set(jiCatsOf.map(c=>KEJI_PAIR[c]).filter(Boolean))].filter(c=>{
      const cc=catOf(c);
      return !useCatSet.has(cc) && !srcSet.has(cc) && notJi(c);
    });
    /* 相神辅格，不含格神自身：格神所属十神类不入取相，免伤官格列食伤、偏印格列印星一类重复。 */
    const geSelf=(geName==='建禄格'||geName==='月劫格'||geName.indexOf('羊刃格')===0)?'比劫':shenCat(geName.replace(/格$/,''));
    const pickCats=[...new Set([...srcCat, ...guardCats])].filter(c=>catOf(c)!==geSelf);
    if(!pickCats.length) return null;
    const at=catPresent(pickCats);
    /* 格已破而无救、或救而不行者，相神不得再言辅格而活：格破则相神无从辅起，
       只可说他神得力、可为岁运救应之备，免与破格结论两处各说各话。
       两途之实不同：无救者局中本无救神可引，救而不行者救神在而绊住，判语各依其因，
       若于无救之盘亦称"救应不行"，便是无据之说（无救应可言其行与不行）。 */
    const poNoJiu=geBreak.some(b=>b.power==='无救');
    const poHopeless=poNoJiu||geBreak.some(b=>b.power==='救而不行');
    const poSays=poNoJiu?'格已破而无救':'格已破、救应不行';
    /* 相神被伤：相神自身被合去或根支逢冲，则辅格之职不得行，与破格无救者同归降等一路。
       相神受伤之由一并入判语，使读者知降等起于何支何干，而非只得一结论。 */
    const _xh=at.tou.length?hurtOf(at.tou[0]):'';
    const xiangHurt=(_xh&&_xh.kind!=='冲弱')?_xh.text:'';
    const xiangWeak=(_xh&&_xh.kind==='冲弱')?_xh.text:'';
    let tier, why;
    if(poHopeless){
      tier='备用';
      why=(at.tou.length && at.root.length)?('相神'+(at.tou[0]||'')+'透干得根，然'+poSays+'，相神无从辅格，可为岁运补救之备')
        :(at.tou.length?('相神透干而无根，兼'+poSays+'，宜待岁运既补相神亦解破格')
        :(at.root.length?('相神藏支未透，兼'+poSays+'，岁运引出方有可为'):('相神原局不现，兼'+poSays+'，成格全赖岁运')));
    }
    else if(at.tou.length && at.root.length){
      if(xiangHurt){ tier='受伤'; why='相神透干得根，然'+xiangHurt+'，相神被伤、辅格之职不得行，宜岁运解之'; }
      else if(xiangWeak){ tier='有力'; why='相神透干得根，'+xiangWeak+'，辅格之力微减，仍可为用'; }
      else { tier='有力'; why='相神透干得根，辅格有力，格局因之而活'; }
    }
    else if(at.tou.length){ tier='力浮'; why='相神透干而无根，辅格之力浮，须岁运培根'; }
    else if(at.root.length){ tier='待引'; why='相神藏支未透，须岁运引出方显其用'; }
    else { tier='不现'; why='相神原局不现，格局孤立，成格与否全赖岁运'; }
    /* hurt 只随受伤一档出：力浮、待引诸档并未言被伤，若一并带出便成无据之由。 */
    return {cats:pickCats, tou:at.tou, root:at.root, tier, why, hurt:tier==='受伤'?xiangHurt:''};
  })();
  // 病药法（日主视角）：《滴天髓》重“偏枯”，核心是全局失衡之根源。
  // 偏枯之“病”= 对日主有害（忌神：克、泄、耗）且数量最多之五行，它正是失衡来源；
  // “药”= 克制该病神之五行，天然落在日主喜用（印、比）一侧，与扶抑法自洽。
  // 若所有忌神皆缺失（无过旺之忌可制），则病在“喜用不足”，药转为补益喜用之五行。
  // 喜忌类别直接由日主强弱推导，避免对中文字面值做脆弱的子串匹配。
  const wxCat=w=>{ const g=GAN_OF_WX[w][0]; return shenCat(tenGod(dg,g)); };
  const restrain = w => { for(const k in WX_KE){ if(WX_KE[k]===w) return k; } return w; }; // 克 w 之五行（药方向）
  const jiEls=['金','土','水','木','火'].filter(w=>jiCats.indexOf(wxCat(w))>=0);   // 忌神（克、泄、耗）
  const xiEls=['木','火','金','土','水'].filter(w=>xiCats.indexOf(wxCat(w))>=0);   // 喜神（生、扶）
  let bingWx=null, bingCnt=-1;
  jiEls.forEach(w=>{ const c=cnt[w]||0; if(c>0 && c>bingCnt){ bingCnt=c; bingWx=w; } }); // 先取过旺忌神为病
  let yaoWx, yaoKind;
  if(bingWx){
    // 病 = 忌神过旺；药 = 克病之五行  天然落在喜用一侧
    yaoWx=restrain(bingWx);
    yaoKind='克病之五行为药，制其过旺之忌';
    if(jiCats.indexOf(wxCat(yaoWx))>=0){ yaoWx=dwx; yaoKind='克病反成忌，转取日主比劫扶身为药'; }
  } else {
    // 忌神皆缺、无过旺：偏枯在“喜用(印比)过盛”，病=喜用中最多者，药=克泄耗以平衡（病药制偏）
    let bingMax=-1; xiEls.forEach(w=>{ const c=cnt[w]||0; if(c>bingMax){ bingMax=c; bingWx=w; } });
    if(bingWx){ yaoWx=restrain(bingWx); yaoKind='忌神皆缺，喜用过盛为病，取克泄耗为药，病药制偏'; }
    else { bingWx=dwx; yaoWx=dwx; yaoKind='五行俱平，无明确偏枯'; }
  }
  const bingYao={bing:bingWx, bingCnt, yao:yaoWx, yaoKind,
    note:`病药法（日主${strength}）：“${bingWx}”（${bingCnt}个）为偏枯之病，乃日主忌神之过旺者；${yaoKind.indexOf('克病反成忌')===0?('转取“'+yaoWx+'”扶身为药'):('取“'+yaoWx+'”制衡为药')}（${yaoKind}）。`};
  // ===== 结构病（干支关系）=====
  // 《滴天髓》《子平真诠》并重“结构失衡”：五行计数之外，干支之冲、刑、害、破、合、三合、三会，
  // 若伤及日主根基、用神之根、月令，即为“结构之病”；若合住或冲去忌神、三会成用神，则为“结构之药”。
  const CHONG_MAP={}; DIZHI_CHONG.forEach(([a,b])=>{CHONG_MAP[a]=b;CHONG_MAP[b]=a;});
  const ganCharsOf=t=>GAN.filter(g=>t.indexOf(g)>=0);
  const vxOf=z=>GAN_WX[(HIDE[z]||[z])[0]];
  const dz=BZ.zhis[2], mz2=BZ.monthZ;
  const rootZhiSet=new Set(BZ.zhis.filter(z=>(HIDE[z]||[]).includes(dg)));   // 含日主本干之支（日主之根）
  // 结构病药用“有效喜忌”：外格（从、专旺、两气、化气）以格局喜用五行（geUse.xiWx/jiWx，顺势口径）为准，
  // 普通格以扶抑 xiWxSet/jiWxSet 为准，避免外格盘（如从财格喜火）把喜用之根误判为“忌神之根”。
  const xiWxS = ((geOuter||isZaGe) && geUse.xiWx) ? new Set(geUse.xiWx) : xiWxSet;
  const jiWxS = ((geOuter||isZaGe) && geUse.jiWx) ? new Set(geUse.jiWx) : jiWxSet;
  const xiRootSet=new Set(BZ.zhis.filter(z=>xiWxS.has(vxOf(z))));          // 用神之根支
  const jiRootSet=new Set(BZ.zhis.filter(z=>jiWxS.has(vxOf(z))));          // 忌神之根支
  const ganKe=(a,b)=>{ const wa=GAN_WX[a], wb=GAN_WX[b]; return WX_KE[wa]===wb||WX_KE[wb]===wa; };
  const allIdx=z=>{ const r=[]; BZ.zhis.forEach((v,i)=>{ if(v===z) r.push(i); }); return r; };
  const tianKeDiChong=zs=>{ const idxs=zs.flatMap(z=>allIdx(z)); for(let p=0;p<idxs.length;p++)for(let q=p+1;q<idxs.length;q++){ if(ganKe(BZ.gans[idxs[p]],BZ.gans[idxs[q]]) && pairIn(BZ.zhis[idxs[p]],BZ.zhis[idxs[q]],DIZHI_CHONG)) return true; } return false; };
  const struct=[];
  const pushDis=(rel,cls,sev,why,yaoWx,yaoText,kind,pos)=>struct.push({rel:rel.text,cls,sev,why,yaoWx,yaoText,kind,pos:pos||[]});
  const PALACE=['年','月','日','时'];
  const palaceOf=idxs=>idxs.map(i=>PALACE[i]+'柱').join('、');
  const zsOf=r=>ZHI_ORDER.filter(z=>r.indexOf(z)>=0);
  const zhis4=BZ.zhis;
  // ---- A. 逐柱对地支关系（保留多重性，不去重）：冲、刑、害、破、六合 ----
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
    const a=zhis4[i], b=zhis4[j];
    const zs=[a,b];
    const emit=(cls,text)=>{
      const rel={text};
      const tdc=tianKeDiChong(zs);
      const touchDay=zs.includes(dz) || [...rootZhiSet].some(z=>zs.includes(z));
      const touchMonth=zs.includes(mz2);
      const touchXi=[...xiRootSet].some(z=>zs.includes(z));
      const touchJi=[...jiRootSet].some(z=>zs.includes(z));
      if(cls==='chong'){
        if(touchDay) pushDis(rel,'chong',tdc?'重':'中',`${text}${tdc?'（天克地冲）':''}：冲日支、日主根基（${dz}），根基动荡，${weak?'日主本弱、冲则更无依傍':'日主之气被冲散'}。`,dwx,`扶日主${dwx}（印比），或以六合解冲。`,'病',[i,j]);
        else if(touchMonth) pushDis(rel,'chong',tdc?'重':'中',`${text}${tdc?'（天克地冲）':''}：冲月令${mz2}（用神之本），月令动摇则取用失据。`,mbWx,`固月令本气${mbWx}，通关化解。`,'病',[i,j]);
        else if(touchXi) pushDis(rel,'chong','中',`${text}：冲用神之根（${zs.join('')}），用神被冲散、吉力受损。`,[...xiWxS][0]||dwx,`补用神${[...xiWxS][0]||dwx}、合住忌冲。`,'病',[i,j]);
        else if(touchJi) pushDis(rel,'chong','轻',`${text}：冲忌神之根（${zs.join('')}），忌神被冲去、其势减。`,null,`顺势而去，不补不制。`,'药',[i,j]);
        else pushDis(rel,'chong','轻',`${text}：两柱相冲，主变动离散，未直伤日主、用神。`,null,`静守待时，逢合则解。`,'病',[i,j]);
      } else if(cls==='xing'){
        const kx = a===b ? '' : '（'+xingKindOf(a,b)+'）';
        if(touchDay||touchXi) pushDis(rel,'xing','中',`${text}${kx}：刑伤${touchDay?'日支根基':''}${touchXi?(touchDay?'、':''):''}${touchXi?'用神之根':''}，主内耗、是非、刑伤。`,touchDay?dwx:([...xiWxS][0]||dwx),`扶日主、用神化解内耗。`,'病',[i,j]);
        else if(touchJi) pushDis(rel,'xing','轻',`${text}${kx}：刑忌神之根，忌神受刑、反减其凶。`,null,`顺势制忌。`,'药',[i,j]);
        else pushDis(rel,'xing','轻',`${text}${kx}：地支相刑，主暗中小人、口舌。`,null,`谨言慎行。`,'病',[i,j]);
      } else if(cls==='hai'){
        if(touchDay||touchXi) pushDis(rel,'hai','轻',`${text}：相害暗损${touchDay?'日支':''}${touchXi?'用神':''}，主阻隔不和。`,touchDay?dwx:([...xiWxS][0]||dwx),`通关解害。`,'病',[i,j]);
        else if(touchJi) pushDis(rel,'hai','轻',`${text}：害忌神，暗中去忌。`,null,`顺势。`,'药',[i,j]);
        else pushDis(rel,'hai','轻',`${text}：相害，主暗损、阻隔。`,null,`静守。`,'病',[i,j]);
      } else if(cls==='po'){
        if(touchDay||touchXi) pushDis(rel,'po','轻',`${text}：相破${touchDay?'日支':''}${touchXi?'用神':''}，主破坏离散、暗耗。`,touchDay?dwx:([...xiWxS][0]||dwx),`补用神化解。`,'病',[i,j]);
        else if(touchJi) pushDis(rel,'po','轻',`${text}：破忌神，破其凶势。`,null,`顺势。`,'药',[i,j]);
        else pushDis(rel,'po','轻',`${text}：相破，主破坏离散。`,null,`静守。`,'病',[i,j]);
      } else if(cls==='he'){
        const gchars=ganCharsOf(text);
        const dayGanHe=gchars.includes(dg);
        const dayZhiHe=zs.includes(dz) || [...rootZhiSet].some(z=>zs.includes(z));
        const huaWx=(text.match(/合化([木火土金水])/)||[])[1]||null;
        if(dayGanHe) pushDis(rel,'he','中',`${text}：日主${dg}被合${huaWx||''}，${weak?'身弱无依、日主之气被夺':'日主被羁绊'}。`,dwx,`扶日主${dwx}（印比）解合。`,'病',[i,j]);
        else if(dayZhiHe){
          if(huaWx&&jiWxSet.has(huaWx)) pushDis(rel,'he','轻',`${text}：合住、合化忌神${huaWx}，忌神被羁，吉。`,null,`顺用。`,'药',[i,j]);
          else if(huaWx&&xiWxSet.has(huaWx)) pushDis(rel,'he','中',`${text}：合化、合住用神${huaWx}，用神被羁绊夺走。`,huaWx,`补用神${huaWx}、或以冲解合。`,'病',[i,j]);
          else pushDis(rel,'he','轻',`${text}：日支被合绊，根基受制。`,dwx,`扶日主${dwx}。`,'病',[i,j]);
        }
        else if(huaWx&&jiWxSet.has(huaWx)) pushDis(rel,'he','轻',`${text}：合化忌神${huaWx}，忌神被制，吉。`,null,`顺用。`,'药',[i,j]);
        else if(huaWx&&xiWxSet.has(huaWx)) pushDis(rel,'he','轻',`${text}：合化用神${huaWx}，用神得助，吉。`,null,`顺用。`,'药',[i,j]);
      } else if(cls==='anhe'){
        if(touchDay||touchXi) pushDis(rel,'anhe','轻',`${text}：暗合牵绊${touchDay?'日支根基':''}${touchXi?'用神之根':''}，主隐伏、私下之合，气机暗滞。`,touchDay?dwx:([...xiWxS][0]||dwx),`扶日主、用神以定其根。`,'病',[i,j]);
        else if(touchJi) pushDis(rel,'anhe','轻',`${text}：暗合忌神之根，暗中去忌，吉。`,null,`顺势。`,'药',[i,j]);
        else pushDis(rel,'anhe','轻',`${text}：暗合，主隐秘、私下之合，吉凶不显。`,null,`静观。`,'病',[i,j]);
      }
    };
    if(pairIn(a,b,DIZHI_CHONG)) emit('chong',`${a}${b}相冲`);
    if(pairIn(a,b,DIZHI_HAI)) emit('hai',`${a}${b}相害`);
    if(pairIn(a,b,DIZHI_PO)) emit('po',`${a}${b}相破`);
    // 刑：统一走全站单一真源 zhiRelTypes（寅申因冲覆盖刑，此处亦不单列刑）
    if(zhiRelTypes(a,b).includes('刑')) emit('xing', a===b?`${a}${b}自刑`:`${a}${b}相刑`);
    if(pairIn(a,b,DIZHI_ANHE)) emit('anhe',`${a}${b}暗合`);
    DIZHI_HE6.forEach(g=>{ if((g[0]===a&&g[1]===b)||(g[0]===b&&g[1]===a)){ const ok=heHuaOK(g[2],BZ.gans,BZ.zhis,BZ.monthZ,null,BZ.siLing); emit('he', ok?`${a}${b}合化${g[2]}`:`${a}${b}合而不化（绊）`); } });
  }
  // ---- B. 三合、三会、半合（三柱成局，保留宫位）----
  const emitSan=(cls,text,huaWx,idxs,kind)=>{
    const rel={text};
    const weak3=(kind==='ban'||kind==='gong');            // 半合、拱 力量弱
    const ok=(kind? heHuaOK(huaWx,BZ.gans,BZ.zhis,BZ.monthZ,null,BZ.siLing) : true);
    if(weak3 && !ok){ pushDis(rel,'sanhe','轻',`${text}：半合、拱而化神不显，虚拱待时、暂不成局，吉凶未著。`,null,`待岁运引动。`,'病',idxs); return; }
    const down = s => weak3 ? (s==='重'?'中':(s==='中'?'轻':'轻')) : s;   // 半合、拱 降一级
    if(huaWx&&jiWxSet.has(huaWx)) pushDis(rel,'sanhe',down('重'),`${text}：忌神${huaWx}聚会成势，忌神极旺为病。`,restrain(huaWx),`以“${restrain(huaWx)}”克忌神、分散其势。`,'病',idxs);
    else if(huaWx&&xiWxSet.has(huaWx)) pushDis(rel,'sanhe',down('轻'),`${text}：用神${huaWx}聚会得力，吉。`,null,`顺用。`,'药',idxs);
    else if(huaWx===dwx) pushDis(rel,'sanhe',down(weak?'轻':'中'),`${text}：比劫${huaWx}聚会成势，${weak?'帮身有力（吉）':'身强则争财耗身'}。`,weak?null:restrain(huaWx),weak?'':'以“'+restrain(huaWx)+'”分散比劫。',weak?'药':'病',idxs);
    else pushDis(rel,'sanhe',down('轻'),`${text}：聚会成${huaWx||'局'}，中性。`,null,`静观。`,'病',idxs);
  };
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)for(let k=j+1;k<4;k++){
    const t=[zhis4[i],zhis4[j],zhis4[k]].sort().join('');
    const sh=DIZHI_SANHE.find(g=>[g[0],g[1],g[2]].sort().join('')===t);
    if(sh) emitSan('sanhe',`${sh[0]}${sh[1]}${sh[2]}三合${sh[3]}局`,sh[3],[i,j,k]);
    const hui=DIZHI_SANHUI.find(g=>[g[0],g[1],g[2]].sort().join('')===t);
    if(hui) emitSan('sanhe',`${hui[0]}${hui[1]}${hui[2]}三会${hui[3]}局`,hui[3],[i,j,k]);
  }
  DIZHI_SANHE.forEach(g=>{
    const present=g.slice(0,3).filter(z=>zhis4.includes(z));
    if(present.length===2){
      const miss=g.slice(0,3).find(z=>!zhis4.includes(z));
      const kind=sanheKind(g, present);
      const idxs=zhis4.map((z,ii)=>present.includes(z)?ii:-1).filter(ii=>ii>=0);
      let label, kd;
      if(kind==='shengwang'){ label=`${present[0]}${present[1]}半合${g[3]}局（生旺，力全）`; kd='ban'; }
      else if(kind==='wangmu'){ label=`${present[0]}${present[1]}半合${g[3]}局（旺墓，力半）`; kd='ban'; }
      else { label=`${present[0]}${present[1]}拱${g[3]}局（虚拱${miss}，待时而发）`; kd='gong'; }
      emitSan('sanhe', label, g[3], idxs, kd);
    }
  });
  // 争合、妒合：日主同时被两干所合
  const gRel=ganRelations(BZ.gans, BZ);
  const dayHe=gRel.filter(r=>r.cls==='he'&&ganCharsOf(r.text).includes(dg));
  if(dayHe.length>1) pushDis({text:`日主${dg}被争合（妒合）`},'he','中',`日主${dg}同时被 ${dayHe.length} 干所合（妒合、争合），日主之气被分夺、立场不定。`,dwx,`扶日主${dwx}（印比）定其根。`,'病',[]);
  // 天干相冲：阳干对峙，主动荡、离散、外力冲击
  gRel.filter(r=>r.cls==='gchong').forEach(r=>{
    const [x,y]=r.text.replace('相冲','').split('');
    const touchDay=(x===dg||y===dg);
    const xiHit=xiWxSet.has(GAN_WX[x])||xiWxSet.has(GAN_WX[y]);
    const jiHit=jiWxSet.has(GAN_WX[x])||jiWxSet.has(GAN_WX[y]);
    if(touchDay) pushDis({text:r.text},'gchong','中',`${r.text}：日主${dg}之干被冲，根基动摇、主变动。`,dwx,`扶日主${dwx}（印比）定其根。`,'病',[]);
    else if(jiHit) pushDis({text:r.text},'gchong','轻',`${r.text}：冲去忌神，忌神被制，反为有利。`,null,`顺势。`,'药',[]);
    else if(xiHit) pushDis({text:r.text},'gchong','中',`${r.text}：冲伤用神，用神根基受损。`,null,`补用神化解。`,'病',[]);
    else pushDis({text:r.text},'gchong','轻',`${r.text}：干支相激，主变动、口舌。`,null,`静守。`,'病',[]);
  });
  // ---- C. 聚合（保留重复次数与宫位，按次数升级严重度）----
  const SEV_ORDER={重:0,中:1,轻:2};
  const groups={};
  struct.forEach(d=>{
    const zs=zsOf(d.rel);
    const key=d.cls+':'+(zs.length?zs.sort().join(''):d.rel);
    if(!groups[key]) groups[key]={rel:d.rel,cls:d.cls,sev:d.sev,why:d.why,yaoWx:d.yaoWx,yaoText:d.yaoText,kind:d.kind,count:0,pairs:[],tdc:false};
    const g=groups[key]; g.count++; g.pairs.push(d.pos);
    if(/天克地冲/.test(d.why)) g.tdc=true;
    // 同一关系反复出现  升级（特殊盘的“全局共振”）
    if(g.count>=3 && g.sev!=='重') g.sev='重';
    if(g.count>=2 && g.sev==='轻' && g.kind==='病') g.sev='中';
  });
  const structDisease=Object.values(groups).map(g=>{
    const posText=g.pairs.filter(p=>p&&p.length).map(p=>palaceOf(p)).join('、');
    let why=g.why;
    if(g.count>=2) why+=`（全局×${g.count}：${posText}${g.pairs.flat().length>=4?'，四宫俱动':''}）`;
    return {rel:g.rel,cls:g.cls,sev:g.sev,why,yaoWx:g.yaoWx,yaoText:g.yaoText,kind:g.kind,count:g.count,positions:g.pairs};
  });
  structDisease.sort((a,b)=>SEV_ORDER[a.sev]-SEV_ORDER[b.sev]);
  const disB=structDisease.filter(d=>d.kind==='病'), disY=structDisease.filter(d=>d.kind==='药');
  // ---- D. 全局特殊结构（格局级：伏吟、反吟、纯阴纯阳、干支不杂；只用有古籍出处的标准术语，禁自造）----
  const specialStruct=[];
  const gz4=[BZ.gans[0]+BZ.zhis[0],BZ.gans[1]+BZ.zhis[1],BZ.gans[2]+BZ.zhis[2],BZ.gans[3]+BZ.zhis[3]];
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
    if(gz4[i]===gz4[j]) specialStruct.push({name:'伏吟',detail:`${PALACE[i]}柱${gz4[i]}与${PALACE[j]}柱${gz4[j]}相同（${PALACE[i]}、${PALACE[j]}伏吟），主反复、迟滞、旧事重演。`,sev:'中',tend:'凶'});
    /* 反吟：两柱天克地冲（干对冲、支对冲同时成立），古歌与伏吟并举（反吟伏吟，泪吟吟）；
       岁运与命局的天克地冲已列岁运引动，此处只记原局内部两柱自成反吟者 */
    else if(pairIn(gz4[i][0],gz4[j][0],TIANGAN_CHONG) && pairIn(gz4[i][1],gz4[j][1],DIZHI_CHONG)){
      specialStruct.push({name:'反吟',detail:`${PALACE[i]}柱${gz4[i]}与${PALACE[j]}柱${gz4[j]}天克地冲（干支俱冲互为反吟），主动荡对立、反复剧烈。`,sev:'重',tend:'凶'});
    }
  }
  const isYin=s=>YANG.indexOf(s)<0;
  const allYinG=gz4.every(x=>isYin(x[0])), allYangG=gz4.every(x=>!isYin(x[0]));
  const allYinZ=gz4.every(x=>isYin(x[1])), allYangZ=gz4.every(x=>!isYin(x[1]));
  if(allYinG&&allYinZ) specialStruct.push({name:'四柱纯阴',detail:'四天干皆阴、四地支皆阴，纯阴之局：内敛、潜藏、多思少发。',sev:'轻',tend:'凶'});
  if(allYangG&&allYangZ) specialStruct.push({name:'四柱纯阳',detail:'四天干皆阳、四地支皆阳，纯阳之局：外扬、刚猛、多动态少静。',sev:'轻',tend:'凶'});
  // 天元一气、地物合一、四柱全同（《三命通会·卷六·一气生成》"天元一气定尊荣，不杂天干一字清"）：
  // 天元一气=四天干全同（四干纯一不杂），地物合一=四地支全同（四支纯一不杂，名芝兰并秀格）。
  // 四柱干支完全并同（四柱天干地支均同一个干支）为"四柱全同"，天元一气与地物合一兼得，乃一气生成极格。
  const allG=gz4.every(x=>x[0]===gz4[0][0]);
  const allZ=gz4.every(x=>x[1]===gz4[0][1]);
  const allGZ=gz4.every(x=>x===gz4[0]);
  if(allG) specialStruct.push({name:'天元一气',detail:'四柱天干皆同（'+gz4[0][0]+'），四干纯一不杂，勿以比肩论；《三命通会》"天元一气定尊荣，不杂天干一字清"，如带财官印合格、岁运不背，必当大贵；冲刑克制亦凶。',sev:'重',tend:'吉'});
  if(allZ) specialStruct.push({name:'地物合一',detail:'四柱地支皆同（'+gz4[0][1]+'），四支纯一不杂，名芝兰并秀格；须看干元是支福聚祸聚，福聚合格多居两府之贵。',sev:'重',tend:'吉'});
  if(allGZ) specialStruct.push({name:'四柱全同',detail:'四柱干支完全并同（'+gz4[0]+'年、月、日、时），天元一气与地物合一兼得，一气生成之极格；此类极罕见，气机高度专一，吉凶倍显，成败系于用神是否被引动、岁运是否背其势。',sev:'极重',tend:'中性'});
  const dG=[...new Set(BZ.gans)]; if(dG.length<=2) specialStruct.push({name:'天干不杂',detail:`天干仅 ${dG.join('、')} 两字（两干不杂），气机专一。`,sev:'轻',tend:'吉'});
  const dZ=[...new Set(BZ.zhis)]; if(dZ.length<=2) specialStruct.push({name:'地支不杂',detail:`地支仅 ${dZ.join('、')} 两字（地支不杂），局势专凝。`,sev:'轻',tend:'吉'});
  let structNote='';
  if(disB.length||disY.length){
    if(disB.length) structNote+=`伤日主根基、用神者为“病”（凶）${disB.length} 项：${disB.map(d=>`${d.rel}${d.count>=2?('×'+d.count):''}（${d.sev}）`).join('、')}；`;
    if(disY.length) structNote+=`解病或成用神者为“药”（吉）${disY.length} 项：${disY.map(d=>`${d.rel}${d.count>=2?('×'+d.count):''}`).join('、')}。`;
  } else structNote+='未见明显冲刑害破，气机平稳。';
  if(specialStruct.length) structNote+=' 全局特殊结构：'+[...new Set(specialStruct.map(s=>s.name))].join('、')+'。';
  // 神煞辅格：天乙贵人、文昌、禄、桃花临用神根、日主、月令，辅格局成败
  const geSha=[];
  const tyz=[...(new Set(TIANYI[dg]||[]))];
  tyz.forEach(z=>{ if(BZ.zhis.includes(z)){ const eff= xiRootSet.has(z)?'贵人临用神之根，格局得贵气助成':(z===dz?'贵人临日支，日主得贵助':(z===mz2?'贵人临月令，用神得贵':'')); if(eff) geSha.push({sha:'天乙贵人',zhi:z,eff}); } });
  if(BZ.zhis.includes(WENCHANG[dg])) geSha.push({sha:'文昌',zhi:WENCHANG[dg],eff: xiRootSet.has(WENCHANG[dg])?'文昌临用神，文贵有助':'文昌临局，利文教'});
  if(BZ.zhis.includes(LU[dg])) geSha.push({sha:'禄神',zhi:LU[dg],eff:(LU[dg]===dz?'禄神临日支（专禄），日主得地有力':(BZ.zhis.indexOf(LU[dg])+1)+'柱见禄，日主得地')});
  const TAOHUA_MAP={'申':'酉','子':'酉','辰':'酉','亥':'子','卯':'子','未':'子','寅':'卯','午':'卯','戌':'卯','巳':'午','酉':'午','丑':'午'};
  const taoby=TAOHUA_MAP[BZ.yearZ]||TAOHUA_MAP[BZ.dayZ]||'';
  if(taoby && BZ.zhis.includes(taoby)){ const eff= jiRootSet.has(taoby)?'桃花临忌神之根，破格之累（防感情纷扰）':'桃花临局，主才情人缘'; geSha.push({sha:'桃花',zhi:taoby,eff}); }
  const geShaNote = geSha.length? ('神煞辅格：'+geSha.map(s=>s.sha+'('+s.zhi+')'+s.eff).join('；')+'。') : '神煞辅格：本局无明显贵人、文昌、禄、桃花临用神或月令。';
  // 用神随运岁转换说明（供岁运引动区块引用）
  const _yunXiSet=(_yinHeavy&&!isZaGe&&!geOuter)?new Set([...xiWxSet].filter(w=>w!==_killWxOf)):xiWxSet;
  const _yunJiSet=(_yinHeavy&&!isZaGe&&!geOuter)?new Set([...jiWxSet,_killWxOf]):jiWxSet;
  const geYunNote = geOuter ? '用神随运岁：外格须顺其势，大运流年逢从神旺地则成、逢逆克、扶起日主则破格。'
                             : (isZaGe ? '用神随运岁：杂格以本格喜忌为纲，大运流年逢喜用五行（'+(geUse.xiWx||[]).join('、')+'）则得力、逢忌神五行（'+(geUse.jiWx||[]).join('、')+'）则受制；破格之患在刑冲克破本格之根。'
                                       : '用神随运岁：大运流年逢生扶用神（'+[..._yunXiSet].join('、')+'）则得力、逢克泄忌神（'+[..._yunJiSet].join('、')+'）则受制；原局破格者更需岁运扶用神、制忌神。');
  // 古籍引证：随格局、日主、旺衰、病药动态变化（每盘不同）
  const quotes=[];
  quotes.push(`《子平真诠》论"${geName}"：八字用神专求月令；${dg}日主${strength.replace(/（.*?）/g,'')}，取用须合月令${mz}之气的强弱。`);
  quotes.push(BZ_QUOTE.geYuanhai);
  quotes.push(BZ_QUOTE.geSanming);
  if(strong) quotes.push(BZ_QUOTE.strong); else if(weak) quotes.push(BZ_QUOTE.weak);
  quotes.push(`《穷通宝鉴》${SEASON[mz]}生人：${tiao.d}`);
  quotes.push(`《滴天髓·疾病章》云："${bingWx}"为病、"${yaoWx}"为药，有病方为贵，无伤不是奇。`);
  if(tong) quotes.push(BZ_QUOTE.tong);
  if(structDisease.length) quotes.push(`《滴天髓》结构：本命${disB.length?('结构病 '+disB.map(d=>`${d.rel}${d.count>=2?('×'+d.count):''}`).join('、')):'结构尚和'}${disY.length?('；结构药 '+disY.map(d=>`${d.rel}${d.count>=2?('×'+d.count):''}`).join('、')):''}。`);
  if(structDisease.length) quotes.push(BZ_QUOTE.geShenfeng);
  if(specialStruct.length) quotes.push(`《滴天髓》特殊结构：本命格局特殊，${[...new Set(specialStruct.map(s=>s.name))].join('、')}；此类盘气机回环、重复共振，吉凶皆被放大，岁运引动时反应强烈，宜以"专一、制化、和解"为用。`);
  if(specialStruct.length){ quotes.push(BZ_QUOTE.geYujing); quotes.push(BZ_QUOTE.geXingping); }
  if(geOuter && geOuter.indexOf('化气')>=0) quotes.push(`《滴天髓》化气格：天干五合、化神当令则化气成格，顺其化气则贵，逆其化气（印比扶身、克化神）则破。`);
  // ============ 综合用神合成：五法用神按共识度排序，解决“各说各话” ============
  // 外格（专旺、从格、两气成象）的常规扶抑喜忌本不适用，改用外格真实喜忌；杂格主格同样以杂格本格喜忌为准
  let xiWxEff=xiWxSet, jiWxEff=jiWxSet;
  if(isZaGe){ xiWxEff=new Set(geUse.xiWx||[]); jiWxEff=new Set(geUse.jiWx||[]); }
  else if(geOuter==='专旺格'){ xiWxEff=new Set([dwx, shengWo]); jiWxEff=new Set([keWo, woKe, woSheng]); }
  else if(geOuter && geOuter.indexOf('从')===0){
    let cm=null,cc=-1; jiWxSet.forEach(w=>{ const c=cnt[w]||0; if(c>cc){cc=c;cm=w;} });
    const shengCm=(()=>{ for(const w in WX_SHENG) if(WX_SHENG[w]===cm) return w; return null; })();   // 生从神者（从杀=财、从财=食伤）
    const woShengC=WX_SHENG[dwx];                       // 食伤（我生）
    const keWoC=(()=>{ for(const w in WX_KE) if(WX_KE[w]===dwx) return w; return null; })();          // 官杀（克我）
    let xiBase=[cm, shengCm];
    if(cm===woShengC) xiBase=[cm, WX_SHENG[cm]];        // 从儿格：从神=食伤，喜食伤+财（食伤所生者）
    xiWxEff=new Set(xiBase.filter(Boolean));
    // 从格忌：印比（扶身破从）+ 官杀（克身破从、泄从神；从杀格官杀=从神本身在喜，由安全网剔除）
    //          + 食伤（从杀、从旺时克从神或泄身破从；从儿、从财时食伤为从神或财之生源、在喜，由安全网处理）
    const jiBase=[dwx, shengWo, keWoC].filter(Boolean);
    if(cm!==woShengC && cm!==shengCm) jiBase.push(woShengC);
    jiWxEff=new Set(jiBase);
  } else if(geOuter==='两气成象'){ xiWxEff=new Set(wxDistinct); jiWxEff=new Set(['木','火','土','金','水'].filter(w=>!wxDistinct.includes(w))); }
  else if(geOuter && geOuter.indexOf('化气')>=0){
    const shengHua=(()=>{ for(const w in WX_SHENG) if(WX_SHENG[w]===huaShen) return w; return null; })();
    const keHua=(()=>{ for(const w in WX_KE) if(WX_KE[w]===huaShen) return w; return null; })();
    const keShengHua=keHua?(()=>{ for(const w in WX_KE) if(WX_KE[w]===shengHua) return w; return null; })():null;  // 克化神之生源者（损化源，亦忌）
    const woShengC=WX_SHENG[dwx];                       // 食伤（泄化神、泄身，损化局之气，亦忌；与喜重叠由安全网剔除）
    const xieHua=WX_SHENG[huaShen]||'';                 // 化神所生者（泄化神，损化局之气，亦忌；官杀、财泄化神皆然）
    xiWxEff=new Set([huaShen, shengHua].filter(Boolean));
    const selfHua=(dwx===huaShen);
    jiWxEff=new Set(selfHua ? [keHua, keShengHua, woShengC].filter(Boolean) : [dwx, shengWo, keHua, keShengHua, woShengC, xieHua].filter(Boolean));
  }
  /* 印重身强：官杀生印，扶抑虽云身强喜克，此处不取官杀为喜，改列忌神；
     用神归财制印、食伤泄秀，与格局取用同路。 */
  if(_yinHeavy && !isZaGe && !geOuter){
    xiWxEff=new Set([...xiWxEff].filter(w=>w!==_killWxOf));
    jiWxEff=new Set([...jiWxEff,_killWxOf]);
  }
  // 安全网：用神与忌神不可重叠（化气格日主印星恰为化神时，生我=化神会同时落入宜见、忌见）。
  // 重叠时从忌神剔除，用神优先（顺势取用为本）。普通格 xi/ji 本就互斥，此行为 no-op。
  jiWxEff = new Set([...jiWxEff].filter(w => !xiWxEff.has(w)));
  // 收集五法用神（五行）：直接读编译好的 geUse.xiWx（外格取五行字符、普通格由类集派生）
  const geWx=new Set(geUse.xiWx||[]);
  const mVotes=[];
  // 外格无常规扶抑，其 xiWxEff 为顺势取用（专旺、从、两气、化气），投票标签用“顺势”，与“外格不取常规扶抑法”不矛盾
  xiWxEff.forEach(w=>mVotes.push({m: geOuter?'顺势':(isZaGe?'格局':'扶抑'), w}));
  if(tiao && tiao.wx) mVotes.push({m:'调候', w:tiao.wx});
  if(tong && tong.wx) mVotes.push({m:'通关', w:tong.wx});
  geWx.forEach(w=>mVotes.push({m:'格局', w}));
  if(bingYao && bingYao.yao) mVotes.push({m:'病药', w:bingYao.yao});
  // 共识统计（同法只算一票）
  const vMap={};
  mVotes.forEach(v=>{ if(!vMap[v.w]) vMap[v.w]={wx:v.w, methods:[], count:0, isXi:xiWxEff.has(v.w), isJi:jiWxEff.has(v.w)}; if(vMap[v.w].methods.indexOf(v.m)<0){ vMap[v.w].methods.push(v.m); vMap[v.w].count++; } });
  const ranked=Object.values(vMap).sort((a,b)=> (b.isXi-a.isXi) || (b.count-a.count) || (xiWxSet.has(b.wx)?1:0)-(xiWxSet.has(a.wx)?1:0));
  // 冲突点：某法用神恰为有效忌神
  const conflicts=ranked.filter(r=>r.isJi).map(r=>({wx:r.wx, methods:r.methods, note:`“${r.methods.join('，')}”取 ${r.wx} 为用神，但 ${r.wx} 为日主${geOuter?('（'+geOuter+'）'):''}忌神，与扶抑（喜 ${[...xiWxEff].join('、')}）相左。`}));
  const primary=ranked[0]||null;
  const secondary=ranked.find(r=>r!==primary)||null;
  const synthesisCriterion=[];
  const _voteByMethod={};
  mVotes.forEach(v=>{ (_voteByMethod[v.m]=_voteByMethod[v.m]||[]).push(v.w); });
  Object.keys(_voteByMethod).forEach(m=>{
    synthesisCriterion.push({key:'五法投票', basis:BZ_BASIS.synVote, input:{method:m},
      threshold:'该法所列用神五行，同法同五行只计一票',
      result:_voteByMethod[m]});
  });
  synthesisCriterion.push({key:'共识排序', basis:BZ_BASIS.synRank, input:{ranked:ranked.map((r,i)=>({rank:i+1, wx:r.wx, methods:r.methods, count:r.count, isXi:r.isXi, isJi:r.isJi}))},
    threshold:'先按是否有效喜用 isXi 降序，再按同五行得票 count 降序，再按原扶抑喜用 xiWxSet 优先',
    result:primary?primary.wx:null});
  conflicts.forEach(c=>synthesisCriterion.push({key:'冲突', basis:BZ_BASIS.synConflict, input:{wx:c.wx, methods:c.methods},
    threshold:'该五行在有效喜用中投票，却属有效忌神',
    result:c.note}));
  // 用神天干取用（透干优先，其次得根）
  let gan={all:[], tou:[], root:[]};
  if(primary){ const pg=GAN_OF_WX[primary.wx]||[]; gan.all=pg; gan.tou=pg.filter(g=>BZ.gans.includes(g)); gan.root=pg.filter(g=>BZ.zhis.some(z=>(HIDE[z]||[]).includes(g))); }
  const xiList=[...xiWxEff], jiList=[...jiWxEff];
  // 综合、顺势喜忌的十神类口径（带标注，与 fu.xi 格式一致：比劫扶、印星生、食伤泄、财星耗、官杀克）
  // 供速览卡、宜忌选择等消费方统一取用，避免特殊格盘扶抑、顺势两套口径并存造成"喜用木金水 vs 喜土火"类矛盾
  const wxTenEff=(wx)=>{
    if(wx===dwx) return '比劫（扶）';
    if(WX_SHENG[wx]===dwx) return '印星（生）';   // wx 生日主
    if(WX_SHENG[dwx]===wx) return '食伤（泄）';   // 日主生 wx
    if(WX_KE[wx]===dwx) return '官杀（克）';      // wx 克日主
    return '财星（耗）';                           // 日主克 wx
  };
  const xiCatsEff=xiList.map(wxTenEff), jiCatsEff=jiList.map(wxTenEff);
  /* 岁运宜忌主句；冲突句的默认取法须待调候裁决与病药外格口径定后成句，由下方冲突默认裁断段补足 */
  const advice=`岁运宜见 ${xiList.join('、')}（助用神、生扶），忌见 ${jiList.join('、')}（助忌神）${conflicts.length?('；⚠ '+conflicts[0].wx+'（'+conflicts[0].methods.join('、')+'）为用神却犯扶抑之忌。'):'。'}`;
  const synthesis={ ranked, primary, secondary, conflicts, gan, advice, xiWxEff:xiList, jiWxEff:jiList, xiCatsEff, jiCatsEff, criterion:synthesisCriterion };
  /* 用神五级分层（展示层）：用神取五法共识首选，相神取生用神与制忌神者，喜神取余下有效喜，
     忌神取有效忌，仇神取生忌神者，余为闲神；供综合用神模块分层展示 */
  const godLevels=(function(){
    const WX5=['木','火','土','金','水'];
    const yong=(synthesis.primary)?[synthesis.primary.wx]:[];
    const xiEff=(synthesis.xiWxEff||[]).slice();
    const jiEff=(synthesis.jiWxEff||[]).slice();
    const uniq=a=>a.filter((w,i)=>w&&a.indexOf(w)===i);
    const yongW=yong[0]||null;
    const xiang=[];
    if(yongW) WX5.forEach(w=>{ if(WX_SHENG[w]===yongW && w!==yongW && jiEff.indexOf(w)<0) xiang.push(w); });
    const ji0=jiEff[0]||null;
    if(ji0) WX5.forEach(w=>{ if(WX_KE[w]===ji0 && w!==yongW && jiEff.indexOf(w)<0) xiang.push(w); });
    const used=new Set(yong.concat(xiang));
    const xi=xiEff.filter(w=>!used.has(w));
    const chou=[];
    if(ji0) WX5.forEach(w=>{ if(WX_SHENG[w]===ji0 && !used.has(w) && xi.indexOf(w)<0 && jiEff.indexOf(w)<0) chou.push(w); });
    const allUsed=new Set(yong.concat(xiang, xi, jiEff, chou));
    const xian=WX5.filter(w=>!allUsed.has(w));
    return {yong, xiang:uniq(xiang), xi:uniq(xi), ji:jiEff, chou, xian};
  })();
  // ============ 墓库与财库（辰戌丑未 库地、逢冲刑开库、逢合锁库、三合三会化局）============
  const MU_WX={'辰':'水','戌':'火','丑':'金','未':'木'};
  const MU_LABEL={'辰':'水库','戌':'火库','丑':'金库','未':'木库'};
  /* 库之开合（墓库与财库共用同一口径）：库支逢冲、刑为开库，库门洞开、所藏得用；
     逢六合为锁库，库门锁闭、藏而不显，须岁运冲开合局；库支入三合、三会成局则化于局、
     所藏随局显用而不作库论。冲解合，故开库优先于锁库。 */
  const kuState=z=>{
    const zi=BZ.zhis.indexOf(z), open=new Set(), lock=new Set();
    BZ.zhis.forEach((pz,i)=>{ if(i===zi) return;
      if(pairIn(z,pz,DIZHI_CHONG)) open.add(pz+'冲');
      else if(pairIn(z,pz,DIZHI_XING)) open.add(pz+'刑');
      else if(pairIn(z,pz,DIZHI_HE6)) lock.add(pz+'合');
    });
    const ju=(DIZHI_SANHE.concat(DIZHI_SANHUI)).find(g=>g.slice(0,3).indexOf(z)>=0 && g.slice(0,3).every(x=>BZ.zhis.indexOf(x)>=0));
    return {open:[...open], lock:[...lock], ju, byOpen:open.size?('逢'+[...open].join('、')+'开库'):''};
  };
  const mukuList=[];
  ['辰','戌','丑','未'].forEach(mz=>{
    if(!BZ.zhis.includes(mz)) return;
    const sw=MU_WX[mz];
    const st=kuState(mz);
    const tou=(HIDE[mz]||[]).filter(h=>BZ.gans.includes(h));
    const opened=st.open.length>0||tou.length>0;             // 冲、刑开库；库中物透干则出而为用
    const byWhat=st.open.length?st.byOpen:(tou.length?('天干透出所藏（'+tou.join('')+'）'):'');
    const closed=st.lock.length?('逢'+st.lock.join('、')+'锁库'):'';
    const juTxt=st.ju?(mz+'入'+st.ju[3]+'局、库化于局'):'';
    const activeTxt=opened?byWhat:(st.ju?juTxt:closed);      // 库门有动：开库、化局、锁库；三者皆无则为空串
    const stateTxt=activeTxt||'库门未开';
    const shown=opened||!!st.ju;                             // 物已出库：开库、透干，或化于局而随局显用
    let tend, detail;
    if(sw===dwx){
      if(shown){ tend='中'; detail=`${mz}为${MU_LABEL[mz]}（藏${sw}），日主${dg}（${dwx}）之根库，${stateTxt}，根气发动得力`; }
      else { tend='凶'; detail=`${mz}为${MU_LABEL[mz]}（藏${sw}），日主${dg}（${dwx}）入墓，${stateTxt}，根气收藏偏弱，须岁运冲开、透出方显`; }
    } else if(xiWxEff.has(sw)){
      if(shown){ tend='吉'; detail=`${mz}为${MU_LABEL[mz]}（藏用神${sw}），${stateTxt}，用神得力`; }
      else { tend='中'; detail=`${mz}为${MU_LABEL[mz]}（藏用神${sw}），${stateTxt}，用神收藏，须岁运冲开、透出方显`; }
    } else if(jiWxEff.has(sw)){
      if(shown){ tend='凶'; detail=`${mz}为${MU_LABEL[mz]}（藏忌神${sw}），${stateTxt}，忌神显而为病`; }
      else { tend='吉'; detail=`${mz}为${MU_LABEL[mz]}（藏忌神${sw}），${stateTxt}，忌神蓄藏不发，岁运冲开则忌动`; }
    } else { tend='中'; detail=`${mz}为${MU_LABEL[mz]}（藏${sw}），${activeTxt||'静守'}，吉凶不显`; }
    mukuList.push({zhi:mz, sw, opened, locked:st.lock.length>0, ju:st.ju?st.ju[3]:'', tend, detail});
  });
  const mukuNote = mukuList.length ? (mukuList.map(m=>m.detail).join('；')+'。') : '四柱无辰戌丑未墓库之地。';
  // ============ 十二长生、空亡、神煞 深化（排盘表已有原始数据，此处合成结论）============
  const csDg=BZ.dayGan;
  const csStates=BZ.zhis.map(z=>({z, s:getChangSheng(csDg,z)}));
  const weakCs=['死','墓','绝','胎','养'], strongCs=['长生','冠带','临官','帝旺'];
  let csNote=`日主${csDg}（${GAN_WX[csDg]}）于四柱：`+BZ.zhis.map((z,i)=>`${PALACE[i]}支${z}（${csStates[i].s}）`).join('、')+'。';
  if(weakCs.includes(csStates[2].s)) csNote+=`日支临${csStates[2].s}，日主根气偏弱；`;
  else if(strongCs.includes(csStates[2].s)) csNote+=`日支临${csStates[2].s}，日主得根有力；`;
  if(weakCs.includes(csStates[1].s)) csNote+=`月令（提纲）临${csStates[1].s}，日主失令之基；`;
  else if(strongCs.includes(csStates[1].s)) csNote+=`月令临${csStates[1].s}，日主得令之基；`;
  if(primary){ const wx=primary.wx, rep=GAN_OF_WX[wx][0];
    csNote+=`再参喜用${wx}之长生：`+BZ.zhis.map((z,i)=>`${PALACE[i]}支${z}（${getChangSheng(rep,z)}）`).join('；')+'。'; }
  const csSectTxt=changShengSectNote(BZ.gans);
  if(csSectTxt) csNote+=csSectTxt;
  const kw=kongWang(BZ.gans[2]+BZ.zhis[2]);
  const kwSet=new Set(kw);
  let kwNote=`以日柱（${BZ.gans[2]+BZ.zhis[2]}）论，旬空 ${kw.join('、')}。`;
  const kwHit=BZ.zhis.filter(z=>kwSet.has(z));
  if(kwHit.length){
    kwNote+=`四柱地支 ${kwHit.join('、')} 落空亡；`;
    if(kwSet.has(BZ.dayZ)) kwNote+='日支空亡，夫妻宫虚；';
    if(primary){ const px=GAN_OF_WX[primary.wx]||[]; const pxRoot=BZ.zhis.filter(z=>(HIDE[z]||[]).some(h=>px.includes(h)));
      if(pxRoot.some(z=>kwSet.has(z))) kwNote+='用神之根落空，用神虚浮无力；'; }
    /* 空亡支若参与全局三合、三会，作“空而逢合、虚中有实”论：合局有力，须岁运填实方全其用 */
    const _fullGs=[['申','子','辰'],['亥','卯','未'],['寅','午','戌'],['巳','酉','丑'],['寅','卯','辰'],['巳','午','未'],['申','酉','戌'],['亥','子','丑']]
      .filter(g=>g.every(z=>BZ.zhis.includes(z)));
    const _kongHe=kwHit.filter(z=>_fullGs.some(g=>g.includes(z)));
    if(_kongHe.length) kwNote+=_kongHe.join('、')+'虽落空亡，然入'+_fullGs.filter(g=>g.some(z=>_kongHe.includes(z))).map(g=>g.join('')).join('、')+'合局，空而逢合、作虚中有实论，须岁运填实方全其用；';
    kwNote+='空者虚而不实，逢冲逢合填实则转实。';
  } else kwNote+='四柱地支不落空亡。';
  // ============ 财库（财星之墓库：我克者为财，取财星五行之墓库）============
  // 四库分配：辰为水库、戌为火库、丑为金库、未为木库；土库辰戌二说，本盘取戌。开合判据与墓库同源（kuState）。
  const CAI_KU={'木':'未','火':'戌','土':'戌','金':'丑','水':'辰'};
  const wealthWx=WX_KE[dwx];
  const caiKuZhi=CAI_KU[wealthWx]||'';
  const caiKuIdx=BZ.zhis.indexOf(caiKuZhi);
  const caiXi=xiWxEff.has(wealthWx), caiJi=jiWxEff.has(wealthWx);
  const caiKuTag=caiXi?'<span class="tip sha-ji">喜用</span>':(caiJi?'<span class="tip sha-xiong">忌神</span>':'喜忌无涉');
  const kuTuShuo=wealthWx!=='土'?'':'土之墓库古有二说：子平通行火土同宫，戊土长生在寅、墓在戌，故取戌为土库；水土同宫一派（《五行大义》载土墓在辰）以辰为土库。本盘从火土同宫取戌，'
    +(caiKuIdx>=0?(BZ.zhis.indexOf('辰')>=0?'本局辰戌并见，二说之库皆在局中。':'本局四柱无辰，别派之说无所取。')
      :(BZ.zhis.indexOf('辰')>=0?'本局四柱见辰，若从别派则财库在辰。':'本局四柱辰戌俱无，二说皆无财库。'));
  let caiKuNote, kuStateTxt='', caiKuKaihe='';
  if(caiKuIdx>=0){
    const st=kuState(caiKuZhi);
    const caiTou=BZ.gans.some(g=>{ const t=tenGod(dg,g); return t==='正财'||t==='偏财'; });
    kuStateTxt=st.open.length?`${st.byOpen}，库门洞开、库中之财得用`
        :st.lock.length?`逢${st.lock.join('、')}锁库，库门锁闭、财藏不显，须待岁运冲开合局`
          :st.ju?`${caiKuZhi}入${st.ju[3]}局、库化于局，所藏之财随局显用，不作库论`
            :'库门未开亦未锁，财藏库中，须岁运冲刑引动方显';
    /* 开合二说（多流派并列，不可择一）：库逢冲为开库，别派任铁樵谓非开反破，二说并存 */
    caiKuKaihe=st.open.length?'库逢冲开为开库之说，别派任铁樵《滴天髓阐微》谓四库之冲藏气受伤、非开反破，二说并存，其别在库中物是否为日主所需。':'';
    caiKuNote=`我克者为财，财星属${wealthWx}，${wealthWx}之墓库为${caiKuZhi}，故以${caiKuZhi}为财库。`
      +`四柱${PALACE[caiKuIdx]}支见${caiKuZhi}，原局带财库，`
      +kuStateTxt
      +(caiTou?'；所藏之财透干，财气外显得用':'')
      +`。财为${caiKuTag}，${caiXi?'库开则财得用、聚财之机显':caiJi?'库开则财耗、宜防因财致累':'库开则财机自见'}；`
      +(weak?'日主偏弱，库中之财须行帮身之运方能担':strong?'日主有力，足以担财':'日主中和，可担财')
      +'。'
      +(kwSet.has(caiKuZhi)?'财库支落空亡，库虚不实、聚而难守。':'')
      +caiKuKaihe
      +kuTuShuo;
  } else {
    caiKuNote=`我克者为财，财星属${wealthWx}，${wealthWx}之墓库为${caiKuZhi}，故以${caiKuZhi}为财库。`
      +`四柱不见${caiKuZhi}，原局无财库，财气多凭流转积累、无库可蓄，须岁运逢${caiKuZhi}方能蓄财，逢冲刑开库之年方显聚财之机。`
      +kuTuShuo;
  }
  /* 财库库位（纯事实，供本命分析速查行取用）：只出财库支与四柱见否，不含定性、状态与二说 */
  const caiKuWhere=`${caiKuZhi}（${wealthWx}之墓库），四柱${caiKuIdx>=0?PALACE[caiKuIdx]+'支见'+caiKuZhi:'不见'+caiKuZhi}`;
  /* 财库定调（一句话）：只出财库有无与库的当前状态，供事业财运本命基调表取用。
     开合二说与土库辰戌二说归本命分析财库速查项，聚财之机与岁运应期不单出，三处互不重复。 */
  const caiKuBrief=caiKuIdx>=0
    ?`财星属${wealthWx}，${wealthWx}之墓库为${caiKuZhi}，四柱${PALACE[caiKuIdx]}支见${caiKuZhi}，原局带财库，${kuStateTxt}`
    :`财星属${wealthWx}，${wealthWx}之墓库为${caiKuZhi}，四柱不见${caiKuZhi}，原局无财库、无库可蓄`;
  const shaCtx={dayGan:BZ.dayGan, monthGan:BZ.gans[1], yearZ:BZ.zhis[0], monthZ:BZ.zhis[1], dayZ:BZ.dayZ, gans:BZ.gans};
  const shaAll={};
  [['年',0,true],['月',1,false],['日',2,false],['时',3,false]].forEach(([lbl,i,isYear])=>{
    const gz=BZ.gans[i]+BZ.zhis[i];
    pillarSha({gz, z:BZ.zhis[i], lbl, isYear, isMonth:(i===1), isDay:(i===2), isTime:(i===3), gan:BZ.gans[i]}, shaCtx)
      .forEach(s=>{ (shaAll[s]=shaAll[s]||[]).push(lbl+'柱'); });
  });
  /* 神煞落柱清单由页面 renderBenmingClickable 依 REL.sha.collect 的四轴（日干、年干、日支、纳音）出，
     引擎侧只出此单轴版本，免两处口径不一。此处只出倾向断语。 */
  const shaTend=[];
  if(shaAll['天乙贵人']) shaTend.push('天乙贵人临局，主逢凶化吉、得外力相助（吉）');
  if(shaAll['天乙贵人（另派）']) shaTend.push('天乙贵人（另派）临局，按庚辛逢虎马取贵法，得贵人相助同论（吉）');
  if(shaAll['羊刃']) shaTend.push('羊刃临局，刚烈逞强，吉则掌权、凶则血光刑伤（须制）');
  if(shaAll['羊刃（帝旺位）']) shaTend.push('羊刃（帝旺位）临局，按日干帝旺之位取刃法，刚烈逞强同论、须制');
  if(shaAll['驿马']) shaTend.push('驿马临局，主变动远行、动中得财');
  if(shaAll['桃花']) shaTend.push('桃花临局，主才情人缘，亦须防感情纷扰');
  if(shaAll['华盖']) shaTend.push('华盖临局，主聪慧孤高、喜玄学技艺');
  // 文名、权威类神煞与"名利层级"模块同源（学堂、太极、将星、文昌）：bazi-data 的 shaAll 由 pillarSha 产出（缺学堂），
  // 这里直接用引擎 BZ.sha* 全量判断（与 bazi-core shaNames 同源），保证两节神煞清单一致。
  const _shaRaw=(BZ.shaYear||[]).concat(BZ.shaMonth||[],BZ.shaDay||[],BZ.shaTime||[]).map(s=>(s||'').replace(/（[^）]+）$/,''));
  const _shaHit=n=>_shaRaw.includes(n);
  if(_shaHit('文昌贵人')) shaTend.push('文昌贵人临局，主文思敏捷、利考学文名');
  if(_shaHit('学堂')) shaTend.push('学堂临局，主学养深厚、利文名');
  if(_shaHit('太极贵人')) shaTend.push('太极贵人临局，主悟性通达、利专业名望');
  if(_shaHit('将星')) shaTend.push('将星临局，增权威气象、主统御之才');
  const shaTendNote=shaTend.length?(' '+shaTend.join('；')+'。'):'';
  // 取格说明标签（详尽经典表述）：正格显示"月令X中Y本气透干、未透"；司令取格时注明本气未透、司令当值透干；
  // 外格（专旺等）保留原名；无则不显示
  let geGanLabel='';
  if(geGan){
    if(geOuter) geGanLabel=`（${geGan}）`;
    else {
      const mHide0=(HIDE[mz]||[mz])[0];
      const _tou=gans.includes(geGan);
      if(geGan!==mHide0 && si && geGan===si.gan) geGanLabel=`（月令${mz}本气${mHide0}${GAN_WX[mHide0]}未透，${si.jie}后第${si.dayNo}日司令${geGan}${GAN_WX[geGan]}当值透干，取司令之格）`;
      else geGanLabel=`（月令${mz}中${geGan}${GAN_WX[geGan]}本气${_tou?'透干':'，未透'}）`;
    }
  }
  // ============ 顶层喜忌一致性回填============
  // 喜忌唯一真源 = synthesis（普通格=扶抑、外格=顺势）。下游各卡只读 synthesis / outer，不得再自判喜忌。
  const _xiEff=new Set(synthesis.xiWxEff||[]), _jiEff=new Set(synthesis.jiWxEff||[]);
  /* 调候与扶抑冲突裁决：两法取用相左时不可两存，须定主从。裁决据三事：
     寒暖燥湿之偏是否当急（尚均则不急）、调候用干在四柱有力与否（透干得根方为有力）、
     有无通关之神且其为喜用（有则一举两得）。偏急而调候有力者从调候，调候为急、扶抑从缓；
     偏不急或调候无力者从扶抑，调候退居为辅、待岁运引出；有通关之神者为两法搭桥，两不相犯。
     裁决只在此一处，下游各卡读 tiao.ruling 与 tiao.rulingNote，不得再自判主从。 */
  if(tiao){
    /* 裁决按取用诸干所属五行整集判，不按首位单判：取用多为主佐并用（如丙癸同取），
       其中一位与扶抑相左、另一位相合是常事，只看首位会得出"整派与扶抑相左"的失真结论。 */
    const _tAll=tiao.xiWx;
    const _tXi=_tAll.filter(w=>_xiEff.has(w));      // 取用中正合日主喜用者
    const _tJi=_tAll.filter(w=>_jiEff.has(w));      // 取用中与日主喜忌相左者
    const _tLead=_tJi[0]||_tAll[0];                 // 论相左时以相左的那位为主，无则取首位
    const _pianJi = grade.indexOf('尚均')<0;                    // 寒暖燥湿确有偏颇，非尚均者其偏当急
    const _youLi = tiao.powerTier<=2;                            // 调候用干透出且四柱有根
    const _tong = (tong && tong.wx && _tAll.indexOf(tong.wx)<0 && _xiEff.has(tong.wx)) ? tong.wx : '';
    if(_tJi.length===0 && _tXi.length){
      tiao.ruling='一物两用';
      tiao.rulingNote='调候取用即日主喜用，一物两用，扶抑与调候同归一路，最为得力。';
    } else if(_tJi.length===0){
      tiao.ruling='并行不悖';
      tiao.rulingNote='调候与扶抑无直接冲突，两法各行其是、并行不悖。';
    } else if(_tXi.length){
      /* 主佐并用而两法各取其一：相左者与相合者并存，须并陈，不把整派判作与扶抑相左 */
      tiao.ruling='两法各取其一';
      tiao.rulingNote='⚠调候取用中“'+_tJi.join('、')+'”为日主忌神、“'+_tXi.join('、')+'”正合日主喜用，'
        +'主佐并用而两法各取其一：岁运见'+_tXi.join('、')+'则扶抑与调候一举两得，见'+_tJi.join('、')
        +'则以济'+tiao.reason.replace(/[，。].*$/,'')+'之偏为先，虽稍犯扶抑之忌不为大害。';
    } else if(_pianJi && _youLi){
      tiao.ruling='调候为急';
      tiao.rulingNote='⚠调候取用“'+_tLead+'”虽为日主忌神，然'+tiao.reason+'，且调候用干透出得根、有力可倚，'
        +'故先调候而后扶抑：岁运见'+_tLead+'以济其偏，虽稍犯扶抑之忌不为大害。';
    } else if(_tong){
      tiao.ruling='通关调和';
      tiao.rulingNote='⚠调候取用“'+_tLead+'”为日主忌神，两法相左；所幸局有通关之神“'+_tong+'”且正合日主喜用，'
        +'取'+_tong+'通关则扶抑与调候两不相犯，一举两得。';
    } else {
      tiao.ruling='扶抑为主';
      tiao.rulingNote='⚠调候取用“'+_tLead+'”为日主忌神，'+(_youLi?'然寒暖燥湿尚均，调候之偏不急':'而调候用干'+tiao.powerShort+'、原局不得力，虽有偏而无以济')
        +'，故从扶抑为主：以'+([..._xiEff].join('、')||'月令用神')+'为用，调候退居为辅、待岁运引出'+_tLead+'方论。';
    }
    tiao.conflict=tiao.rulingNote;
  }
  if(tong){
    const _mTend=_jiEff.has(tong.wx)?'但此通关恰为全局忌神，宜慎用或借岁运扶之':'且其五行正合日主喜用，一通百和';
    const _extra=(tong.note||'').match(/（另有相战：[^）]+）/g)||[];
    tong.note=`${tong.war}相战，取“${tong.wx}”通关（${(GAN_OF_WX[tong.wx]||[]).join('')}）；通关用神${tong.power}，${_mTend}。${_extra.join('')}`;
  }
  // 外格（专旺、从、两气、化气）：一气成势或化气成形，五行制衡的病药法不适用（制从神、逆专旺皆破格），
  // 只保留结构病药（刑冲害合），五行病药段改述顺势语义，避免"专旺水旺反称病"类自相矛盾。
  if(geOuter){
    bingYao.bing=null; bingYao.bingCnt=0; bingYao.yao=null;
    bingYao.yaoKind='外格顺其势，不取扶抑病药制衡';
    bingYao.note=`病药法（${geOuter}）：本命${geUse.xi?'喜 '+geUse.xi:'从势'}、${geUse.ji?'忌 '+geUse.ji:'顺化'}，一气成势，不取五行制衡为药；结构病药见下。`;
  }
  /* ============ 冲突默认裁断 ============
     五法相左时不把取舍全推给读者，按下列四条给出默认取法，冲突之年再按轻重权衡：
     一 外格（专旺、从、化气、两气）与杂格主格：顺其势、以本格为纲，调候、病药为辅；
        《子平真诠》专旺忌官杀、从格忌印比，逆势之取破格，故不可为主。
     二 普通格调候与扶抑相左：读调候裁决 tiao.ruling，极偏而调候有力者调候为先，余者扶抑为主，
        不另立判据（《穷通宝鉴》冬夏调候为急，《用神喜忌》调候、通关为辅扶抑）。
     三 病药与扶抑相左：扶抑为主、病药为辅；病神四柱三见及以上为过旺，病象极显者去病为先。
     四 冲突五行于岁运相见：取主而借通关化其相左，冬夏调候之急可权先。
     默认取法只在此处成句，渲染层三处直读 conflicts[].ruling，不另成句。 */
  if(conflicts.length){
    const _tongOk=(tong && tong.wx && _xiEff.has(tong.wx)) ? tong.wx : '';
    conflicts.forEach(c=>{
      const _m=c.methods.join('、');
      let main, zhu;
      if(geOuter){ main='以顺其势（'+geOuter+'）为主，'+_m+'为辅'; zhu='顺势'; }
      else if(isZaGe){ main='以本格（'+geName+'）喜忌为主，'+_m+'为辅'; zhu='本格喜忌'; }
      else if(c.methods.indexOf('调候')>=0){
        if(tiao.ruling==='调候为急'){ main='以调候为先，扶抑为辅'; zhu='调候'; }
        else if(tiao.ruling==='通关调和'){ main='以通关调和为主，调候与扶抑两不相犯'; zhu='通关调和'; }
        else if(tiao.ruling==='两法各取其一'){ main='以调候为先，扶抑为辅（调候取用主佐并用而两法各取其一，此位为相左之佐）'; zhu='调候'; }
        else { main='以扶抑为主，调候为辅'; zhu='扶抑'; }
      }
      else if(c.methods.indexOf('病药')>=0){
        if(bingYao.bing && bingYao.bingCnt>=3){ main='病象极显（'+bingYao.bing+'过旺），去病为先，药取“'+c.wx+'”'; zhu='去病'; }
        else { main='以扶抑为主，病药为辅'; zhu='扶抑'; }
      }
      else { main='以扶抑为主，'+_m+'为辅'; zhu='扶抑'; }
      const _yun=(_tongOk && _tongOk!==c.wx && zhu!=='通关调和') ? ('岁运见之借“'+_tongOk+'”通关化其相左') : ('岁运见之仍以'+zhu+'为断');
      const _han=((s==='冬'||s==='夏') && tiao.wx===c.wx && zhu!=='调候') ? '，冬夏调候之急可权先' : '';
      c.ruling='默认取法：'+main+'；'+_yun+_han+'；逢冲突之年再按轻重权衡。';
      synthesis.criterion.push({key:'冲突裁断', basis:BZ_BASIS.synRuling, input:{wx:c.wx, methods:c.methods, geOuter:geOuter||null, isZaGe, tiaoRuling:tiao.ruling, bing:bingYao.bing||'', bingCnt:bingYao.bingCnt||0},
        threshold:'外格顺势为主；杂格本格喜忌为主；调候相左按 tiao.ruling 分档；病药相左按病神三见及以上去病为先；余者扶抑为主',
        result:c.ruling});
    });
    synthesis.advice+=conflicts[0].ruling;
  }
  // 外格上下文（供命局断事、婚姻、健康等下游消费）：身弱语义、外格禁忌、喜忌集合一次给全
  const outer={
    isOuter: !!geOuter,
    type: geOuter||'',
    xiWx: synthesis.xiWxEff||[], jiWx: synthesis.jiWxEff||[],
    xiCatsEff: synthesis.xiCatsEff||[], jiCatsEff: synthesis.jiCatsEff||[],
    weakSemantics: geOuter
      ? (geOuter.indexOf('从')===0?'弃命相从，从神为贵，忌印比扶身破从'
         : geOuter.indexOf('化气')>=0?'化气成形，顺化神之势，忌印比扶身破化、克化神者损化'
         : geOuter==='两气成象'?'两气专凝，顺其气，忌杂入他行'
         : '一气专旺，顺其势，忌逆克（扶起日主则破）')
      : (weak?'身弱宜生扶（印比）以固本':'身强宜克泄耗以中和'),
    imprint: geOuter
      ? (geOuter.indexOf('从')===0||geOuter.indexOf('化气')>=0?'忌印比扶身'
         : geOuter==='两气成象'?'忌杂入他行'
         : '忌逆克专旺')
      : ''
  };
  /* 随运喜忌：扶抑一路本随日主强弱而转，行印比运则身转强、喜忌当翻，行财官运则身转弱、喜忌亦翻，
     原局一次定死、岁运同套一套者，与"喜忌随运而变"之实务不合。此处按行运净值重判强弱档位，
     档位既翻则扶抑喜忌随之而翻；调候、通关、格局、病药四法不随运翻（调候依日干月令、通关依局中交战、
     格局依月令、病药依结构之偏，四者皆原局固有，不因岁运而改），
     故翻转只动扶抑一票，五法合成之 primary 仍由共识度定，不会因为一票而全盘推翻。
     外格（专旺、从、化气、两气成象）顺其势取用，本不取扶抑，故不随运翻，免与顺势口径打架。 */
  const yunXiJi=(yunGZ, baseGZ)=>{
    if(!yunGZ || geOuter || isZaGe) return null;
    const rootWx=new Set();
    BZ.zhis.forEach(z=>{ (HIDE[z]||[]).forEach(h=>rootWx.add(GAN_WX[h])); });
    const base=yunNetBase(dwx, rootWx);
    const net=(yunFuYiNet(dg, dwx, yunGZ[0], yunGZ[1], rootWx)-base)
      + (baseGZ ? (yunFuYiNet(dg, dwx, baseGZ[0], baseGZ[1], rootWx)-base) : 0);
    const s2=score+net;
    const lv=x=>x>=STRENGTH_CUT.strong?'身强':x>=STRENGTH_CUT.midStrong?'中和偏强':x>=STRENGTH_CUT.midWeak?'中和偏弱':'身弱';
    /* 缓冲带：净值须把分推过阈值外 0.6 分方认翻转，免在阈值线上一步一抖、喜忌朝夕数改。 */
    const BAND=0.6;
    const st2=(s2>=STRENGTH_CUT.strong+BAND)?'身强':(s2>=STRENGTH_CUT.midStrong+BAND)?'中和偏强':(s2>=STRENGTH_CUT.midWeak+BAND)?'中和偏弱':(s2<STRENGTH_CUT.midWeak-BAND?'身弱':null);
    const src=baseGZ?('大运'+baseGZ+'并流年'+yunGZ):('行运'+yunGZ);
    const sign=(net>=0?'+':'')+net.toFixed(2);
    if(!st2) return {net, s2, strength:lv(s2), flipped:false,
      xiWx:[...xiWxEff], jiWx:[...jiWxEff], note:src+'扶抑净值'+sign+'，旺衰仍在原档之内，喜忌从原局综合喜忌。'};
    const weak2=st2==='身弱'||st2==='中和偏弱';
    const flipped=weak2? !weak : !!weak;
    const xiC2=weak2?['印星','比劫']:['官杀','食伤','财星'];
    const jiC2=weak2?['官杀','食伤','财星']:['印星','比劫'];
    const xi2=[...new Set(xiC2.map(catToWx).filter(Boolean))];
    const ji2=[...new Set(jiC2.map(catToWx).filter(Boolean))];
    return {net, s2, strength:st2, flipped, xiWx:xi2, jiWx:ji2, xiCats:xiC2, jiCats:jiC2,
      note:flipped
        ? (src+'扶抑净值'+sign+'，旺衰由'+strength+'转为'+st2+'，扶抑喜忌随之而翻：宜 '+xi2.join('、')+'，忌 '+ji2.join('、')+'；调候、通关、格局、病药四法仍从原局。')
        : (src+'扶抑净值'+sign+'，旺衰仍为'+st2+'，喜忌从原局不变。')};
  };
  // 格局合化注：月令官杀而三合局化为印者，杀化为印、杀印相生，破印者为财；此注只解释格局路径，不改格名
  const geHua=(function(){
    if(!geName||geName.indexOf('杀')<0) return '';
    const _tri=[['申','子','辰','水'],['亥','卯','未','木'],['寅','午','戌','火'],['巳','酉','丑','金']];
    const _g=_tri.find(g=>g.slice(0,3).every(z=>BZ.zhis.includes(z)));
    if(!_g) return '';
    const _yin=Object.keys(WX_SHENG).find(w=>WX_SHENG[w]===dwx);
    if(_g[3]!==_yin) return '';
    const _mz=BZ.monthZ, _mh=(HIDE[_mz]||[_mz])[0], _mTen=tenGod(BZ.dayGan,_mh);
    if(_mTen!=='七杀') return '';
    const _tou=BZ.gans.some(x=>GAN_WX[x]===_g[3]);
    return `月令${_mz}本气${_mh}${GAN_WX[_mh]||''}为七杀，命局${_g.slice(0,3).join('')}三合${_g[3]}局，杀化为印，杀印相生为主${_tou?'、化神透干':'、化神藏支待引'}；财星${WX_KE[dwx]}破印为病，食神制杀为辅，食伤过则泄身，扶抑仍以印比为急。`;
  })();
  /* 盘面事实与结论链：四卡、岁运、五派、应期只读这一份；各模块原有字段保留作兼容入口，值同此一份 */
  const _PAL=['年','月','日','时'];
  const _factGroups=[['申','子','辰','水'],['亥','卯','未','木'],['寅','午','戌','火'],['巳','酉','丑','金'],['寅','卯','辰','木'],['巳','午','未','火'],['申','酉','戌','金'],['亥','子','丑','水']]
    .filter(g=>g.slice(0,3).every(z=>BZ.zhis.includes(z))).map((g,i)=>g.slice(0,3).join('')+(i<4?'三合':'三会')+g[3]+'局');
  const _facts={
    pillars:BZ.gans.map((g,i)=>g+BZ.zhis[i]),
    dayGan:BZ.dayGan,
    tenGods:BZ.gans.map((g,i)=>({pillar:_PAL[i],gan:g,ganGod:tenGod(BZ.dayGan,g),zhi:BZ.zhis[i],zhiGod:tenGod(BZ.dayGan,(HIDE[BZ.zhis[i]]||[BZ.zhis[i]])[0]),hidden:(HIDE[BZ.zhis[i]]||[]).map(h=>({gan:h,god:tenGod(BZ.dayGan,h)}))})),
    palaces:_PAL.slice(),
    kong:{branches:kw.slice(),note:kwNote},
    ku:{list:mukuList.slice(),caiKuZhi:caiKuZhi,caiKuBrief:caiKuBrief},
    groups:_factGroups,
    shensha:{year:(BZ.shaYear||[]).slice(),month:(BZ.shaMonth||[]).slice(),day:(BZ.shaDay||[]).slice(),time:(BZ.shaTime||[]).slice()},
    special:(specialStruct||[]).slice(),
    pattern:{name:geName,level:geLevel,hua:geHua},
    strength:{grade:strength,score:score,sanDe:sanDe}
  };
  const _chain={
    facts:_facts,
    dayMaster:{gan:BZ.dayGan,wx:dwx,strength:strength,score:score},
    monthCommand:{zhi:BZ.monthZ,main:(HIDE[BZ.monthZ]||[BZ.monthZ])[0],god:tenGod(BZ.dayGan,(HIDE[BZ.monthZ]||[BZ.monthZ])[0])},
    pattern:{name:geName,level:geLevel,levelNote:geLevelNote,note:geNameNote,hua:geHua},
    strength:{grade:strength,score:score,sanDe:sanDe,juScore:juScore},
    xiJi:synthesis,
    yong:{primary:synthesis.primary,secondary:synthesis.secondary},
    evidence:[_facts.groups.join('、'),geHua,kwNote].filter(Boolean)
  };
  // 顶层设计：用途句编译已上移（geUse 全部赋值完成后），此处直接返回结构化字段
  return {strength,strengthNote,score,strengthFine,godLevels,cnt,fu,tiao,tong,geName,geGan,geGanLabel,geNameNote,geUse,geOuter,isZaGe,geOuterNote,geOuterDoubt,geQing,geLevel,geLevelNote,geHua,geBreak,geXiang,geSha,geShaNote,geYunNote,geZaGe,geZaGeAll,sanDe,quotes,scoreBasis:basis,subLing:sub.ling,subDi:sub.di,subShi:sub.shi,juScore,juLines:ju.lines,strengthRule,congC,bingYao,structDisease,structNote,specialStruct,xiWx,jiWx,synthesis,outer,yunXiJi,facts:_facts,chain:_chain,muku:{list:mukuList,note:mukuNote,caiku:caiKuNote,kuTuShuo:kuTuShuo,caiKuZhi:caiKuZhi,caiKuWhere:caiKuWhere,caiKuKaihe:caiKuKaihe,caiKuBrief:caiKuBrief},changsheng:csNote,kongwang:kwNote,shaTend:shaTendNote,siLing:si,criterion:[...(sub.criterion||[]),...scoreCriterion],geCriterion};
}

/* ============ 起运法两派 ============
   两派折算比率相同（三日折一岁、一日折四月、一时辰折十日），差别只在取整的粒度：
   时辰派按整日数与整时辰档取整，分钟派按实际分钟连续折算，故两派之交运时刻有差。
   差异量级：多在数日内，大者十余日；大运干支序列两派全同，唯交节之先后有别。 */
const QIYUN_SECT = {1:'时辰折算', 2:'分钟折算'};
function qiYunSectOf(){
  const st=(typeof window!=='undefined')?window.qiYunSect:null;
  return (2===st)?2:1;
}
function qiYunSectName(sect){ return QIYUN_SECT[sect]||QIYUN_SECT[1]; }
/* 长生土行两派并注：只报土干（戊己）两派之别，其余八干两派全同故不赘 */
function changShengSectNote(gans){
  const tu=(gans||[]).filter(g=>g==='戊'||g==='己');
  if(!tu.length) return '';
  const cur=changShengSectOf(), alt=(2===cur)?1:2;
  const pairs=tu.map(g=>{
    const a=cur===2?CS_START_SHUI[g]:CS_START[g], b=alt===2?CS_START_SHUI[g]:CS_START[g];
    return `${g}长生${a}（另派${b}）`;
  });
  return `十二长生土行用${changShengSectName(cur)}派：${pairs.join('、')}；另派${changShengSectName(alt)}则土随水，生旺库随之移易，余八干两派全同。`;
}
/* 本派与其另派之交运日并列，供起运行注明差异量级 */
function qiYunPair(ec, sex){
  const sect=qiYunSectOf(), altSect=(2===sect)?1:2;
  const cur=ec.getYun(sex, sect), alt=ec.getYun(sex, altSect);
  const curSolar=cur.getStartSolar(), altSolar=alt.getStartSolar();
  const diff=(curSolar&&altSolar)?Math.abs(curSolar.subtractMinute(altSolar)):0;
  return {sect, name:qiYunSectName(sect), altSect, altName:qiYunSectName(altSect),
    altSolar:altSolar?altSolar.toYmd():'', diffDays:Math.abs(Math.round(diff/1440))};
}

/* ============ 盖头、截脚 ============
   干支同柱而五行相克者：天干克地支为盖头，地支克天干为截脚。
   大运前五年天干主事、后五年地支主事，故盖头者前五年得力而后五年减力，截脚者反之；
   流年只一年，则盖头者天干之力专、地支之力减，截脚者地支之力专、天干之力减。 */
function ganZhiGaiJie(gz){
  if(!gz || gz.length<2) return '';
  const gw=GAN_WX[gz[0]], zw=ZHI_WX[gz[1]];
  if(!gw || !zw) return '';
  if(WX_KE[gw]===zw) return '盖头';
  if(WX_KE[zw]===gw) return '截脚';
  return '';
}

/* ============ 命宫小限与命宫大限 ============
   小限与大限皆自命宫起：小限一年一宫、大限十年一宫，顺逆同四柱大运之定向（阳男阴女顺行、阴男阳女逆行）。
   命宫为一命之枢，二者皆其行度，用于补大运流年之未逮：大限言十年之总纲，小限言一岁之细节。
   命宫未出（四柱模式未确认出生时间、公元前）时返回空，本项整块不出。 */
function mingGongBase(BZ){
  const mg=(BZ && ((BZ.ec && BZ.ec.getMingGong && BZ.ec.getMingGong()) || (BZ.meta && BZ.meta.mingGong))) || '';
  if(!mg || mg.length<2) return null;
  const i0=ZHI_ORDER.indexOf(mg[1]);
  if(i0<0) return null;
  const isMale=(BZ.sex===1||BZ.sex==='男'||BZ.sex===true);
  return {gz:mg, i0, fwd:(YANG.indexOf(BZ.yearGan)>=0)===isMale};
}
/* 小限：自命宫起，一岁一宫，顺逆依命宫行度；以虚岁取宫。 */
function xiaoXianZhi(BZ, age){
  const base=mingGongBase(BZ);
  if(!base || !age || age<1) return '';
  const n=Math.floor(age)-1;
  return ZHI_ORDER[(((base.i0+(base.fwd?n:-n))%12)+12)%12];
}
/* 命宫大限：自命宫起，一宫十年，顺逆同小限；返回本宫、所辖虚岁区间与行向。 */
function mingGongDaXian(BZ, age){
  const base=mingGongBase(BZ);
  if(!base || !age || age<1) return null;
  const n=Math.floor((age-1)/10);
  return {gz:base.gz, zhi:ZHI_ORDER[(((base.i0+(base.fwd?n:-n))%12)+12)%12],
    from:n*10+1, to:n*10+10, dir:base.fwd?'顺行':'逆行'};
}

/* ============ 岁运引动：从 lunar 库取大运序列（复用 buildYunData 的锚点步进避开首步空值） ============ */
function baziDaYunSteps(BZ){
  const yun=BZ.ec.getYun(BZ.sex, qiYunSectOf());
  const dys=yun.getDaYun(11);                 // index 0 起运前，1~10 真实大运
  const _GAN=['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
  const _ZHI=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
  const _gzIndex=gz=>{ for(let k=0;k<60;k++) if(_GAN[k%10]===gz[0]&&_ZHI[k%12]===gz[1]) return k; return 0; };
  let firstReal=dys.findIndex((d,i)=>i>0 && d.getGanZhi());
  if(firstReal<0) firstReal=1;
  /* 起运年龄统一虚岁口径：Yun.getStartYear() 是起运折算年数（6.9 年折为 7），
     虚岁 = 起运公历年 − 出生年 + 1（与 DaYun.getStartAge() 同口径，避免“起运前”步与大运步差 1 岁）。 */
  const _birthYear=BZ.birthYear||((BZ.lunar&&BZ.lunar.getSolar&&BZ.lunar.getSolar().getYear())||0);
  const _startSolar=(yun.getStartSolar&&yun.getStartSolar())||null;
  const startAge=(_startSolar&&_birthYear)?(_startSolar.getYear()-_birthYear+1):(yun.getStartYear&&yun.getStartYear())||0;
  const startYear=_startSolar?_startSolar.getYear():0;
  const startSolar=_startSolar?_startSolar.toYmd():'';
  /* 交脱月日按起运日推：每步交运日在起运日的同月同日，逐年只在闰年差一日，故页面以“约”冠之 */
  const _sm=startSolar?startSolar.slice(5,7):'', _sd=startSolar?startSolar.slice(8,10):'';
  const steps=[{idx:0, gz:'', gan:'', zhi:'', age:startAge, year:startYear, kind:'起运前'}];
  for(let i=firstReal;i<dys.length;i++){
    const dy=dys[i]; const gz=dy.getGanZhi(); if(!gz) continue;
    const age=(dy.getStartAge&&dy.getStartAge())||(startAge+(i-firstReal)*10);
    // 起始年用确定性的算术推导（起运年 + 步差×10），避免 lunar.js DaYun.getStartYear() 多次调用被惰性改写导致的整体偏移
    const year=startYear+(i-firstReal)*10;
    const jtB=(_sm&&_sd&&year)?`${year}-${_sm}-${_sd}`:'';
    const jtA=(jtB&&i>firstReal)?`${year-1}-${_sm}-${_sd}`:'';
    steps.push({idx:i, gz, gan:gz[0], zhi:gz[1], age, year, jtA, jtB, kind:'大运'});
  }
  return {start:{age:startAge, month:(yun.getStartMonth&&yun.getStartMonth())||0, solar:startSolar}, steps};
}

/* ============ 岁运年龄档：只有两档，满十八岁为成年档 ============
   流年、流月、流日按当年年龄定档；大运一步十年，起运年龄加四已满十八岁即按成年档。 */
function baziAgeBand(age, kind){
  const a=(age==null||age==='')?NaN:Number(age);
  if(!isFinite(a)) return 'adult';
  return (kind==='大运' ? a+4>=BAZI_AGE_ADULT : a>=BAZI_AGE_ADULT) ? 'adult' : 'minor';
}
/* 上下两档的中文名，页面与导出一律取此 */
function baziBandName(band){ return band==='minor'?'未成年':'成年'; }

/* ============ 原局事实：十神落位只在此读一次 ============
   透干看年、月、时三干，藏支看四支所藏，日干自身不计比肩；
   羊刃取禄前一辰之支，血刃随日干，旬空随日柱。 */
function baziNatalFacts(BZ){
  const gans=(BZ&&BZ.gans)||[], zhis=(BZ&&BZ.zhis)||[], dg=(BZ&&BZ.dayGan)||gans[2]||'';
  const N={ gans:gans, zhis:zhis, dg:dg, isMale:!!(BZ&&(BZ.sex===1||BZ.sex==='男'||BZ.sex===true)),
    yz:zhis[0]||'', mz:zhis[1]||'', dz:zhis[2]||'', tz:zhis[3]||'',
    godPos:{}, yangren:YANGREN_LUQIAN[dg]||'', xueren:XUEREN[dg]||'',
    kongDay:(gans[2]&&zhis[2])?kongWang(gans[2]+zhis[2]):[] };
  gans.forEach((g,i)=>{ if(i===2||!g) return; const t=tenGod(dg,g); if(t) (N.godPos[t]=N.godPos[t]||[]).push(BAZI_PAL[i]+'干'); });
  zhis.forEach((z,i)=>{ (HIDE[z]||[]).forEach(h=>{ const t=tenGod(dg,h); if(t) (N.godPos[t]=N.godPos[t]||[]).push(BAZI_PAL[i]+'支'); }); });
  return N;
}

/* ============ 本步所临神煞：只读顶层神煞表，年支、日支两诀并列同出 ============
   驿马、桃花、将星、劫煞、灾煞按年支与日支三合局同取；红鸾、天喜依卯上起子逆行之法只从年支起；
   文昌、学堂随日干；勾绞阳男阴女顺行、阴男阳女逆行；官符、丧门、吊客、披麻随年支；病符随日支。 */
function baziStepSha(N, z){
  const out=[];
  if(!z) return out;
  const jy=JU_OF[N.yz]||'', jd=JU_OF[N.dz]||'';
  if(WENCHANG[N.dg]===z) out.push('文昌');
  if(csStartOf(N.dg)===z) out.push('学堂');
  if(YIMA[jy]===z||YIMA[jd]===z) out.push('驿马');
  if(TAOHUA[jy]===z||TAOHUA[jd]===z) out.push('桃花');
  if(JIANGXING[jy]===z||JIANGXING[jd]===z) out.push('将星');
  if(HONGLUAN[N.yz]===z) out.push('红鸾');
  if(TIANXI[N.yz]===z) out.push('天喜');
  if(FANG[N.yz]===z) out.push('孤辰');
  if(FANG_GUA[N.yz]===z) out.push('寡宿');
  if(JIESHA[jy]===z||JIESHA[jd]===z) out.push('劫煞');
  if(ZAISHA[jy]===z||ZAISHA[jd]===z) out.push('灾煞');
  const gou=((YANG.indexOf(N.gans[0])>=0)===N.isMale)?GOU_JIAO_SHUN[N.yz]:GOU_JIAO_NI[N.yz];
  if(gou){ if(gou.勾煞===z) out.push('勾煞'); if(gou.绞煞===z) out.push('绞煞'); }
  if(GUANFU[N.yz]===z) out.push('官符');
  if(SANGMEN[N.yz]===z) out.push('丧门');
  if(DIAOKE[N.yz]===z) out.push('吊客');
  if(PIMA[N.yz]===z) out.push('披麻');
  if(BINGFU[N.dz]===z) out.push('病符');
  return out;
}

/* ============ 本步事实：干支、十神、与原局及所寄大运的关系、神煞、空亡、墓库，一步只判一次 ============
   喜忌取结论链综合喜忌，行运翻转则取翻转后的一套，翻转按本步并所寄上层并算扶抑净值，流年寄大运、流月寄流年、流日寄流月；
   本步实引指天干一字与地支本气一字，藏干中余气只入喜忌计数与门槛，不单独出句。
   评级、事件、计分与页面各模块都只读这份事实，不再各自回原局另判。 */
function baziStepFacts(BZ, A, step, baseGZ, flipGZ){
  const N=baziNatalFacts(BZ), dg=N.dg, dwx=GAN_WX[dg]||'', g=step.gan||'', z=step.zhi||'', kind=step.kind||'';
  const _xj=(A&&A.chain&&A.chain.xiJi)||A.synthesis||{xiWxEff:[],jiWxEff:[]};
  const flip=(A&&typeof A.yunXiJi==='function')?A.yunXiJi(step.gz, flipGZ||baseGZ):null;
  const on=!!(flip&&flip.flipped);
  const xi=new Set(on?flip.xiWx:(_xj.xiWxEff||[])), ji=new Set(on?flip.jiWx:(_xj.jiWxEff||[]));
  const hide=HIDE[z]||[z], main=hide[0]||'';
  const gans=N.gans, zhis=N.zhis;
  const killWx=keWxOfC(dwx), yinWx=shengWxOfC(dwx), shangWx=WX_SHENG[dwx], wealthWx=WX_KE[dwx];
  const godOf=h=>h?tenGod(dg,h):'';
  const wxOfGod=t=>(t==='比肩'||t==='劫财')?dwx:((t==='正印'||t==='偏印')?yinWx:((t==='食神'||t==='伤官')?shangWx:((t==='正财'||t==='偏财')?wealthWx:killWx)));
  const baseG=baseGZ?baseGZ[0]:'', baseZ=baseGZ?baseGZ[1]:'';
  const stepGods=new Set([g].concat(hide).map(godOf).filter(Boolean)), stepMain=new Set([g,main].map(godOf).filter(Boolean));
  const natTou=new Set(gans.filter((x,i)=>i!==2&&x).map(godOf).filter(Boolean));
  const natGods=new Set(Array.from(natTou).concat(zhis.reduce((a,b)=>a.concat((HIDE[b]||[]).map(godOf)),[])).filter(Boolean));
  const baseGods=new Set([baseG].concat(HIDE[baseZ]||[]).map(godOf).filter(Boolean));
  const tag=w=>xi.has(w)?'喜':(ji.has(w)?'忌':'');
  const stepG=gans.concat([g]), stepZ=zhis.concat([z]);
  const huaOK=(w,pairGans)=>!!w&&heHuaOK(w, stepG, stepZ, BZ&&BZ.monthZ, pairGans||null, BZ&&BZ.siLing);
  /* 运支与原局四支：冲、合、刑、害、破、暗合逐对列出，同支为伏吟，辰午酉亥同支为自刑；合而兼刑者只记合 */
  const zrel=[];
  zhis.forEach((pz,i)=>{
    if(!pz||!z) return;
    const list=[];
    if(pz===z) list.push(BAZI_ZI_XING.indexOf(z)>=0?'自刑':'伏吟');
    else{
      if(pairIn(z,pz,DIZHI_CHONG)) list.push('冲');
      if(pairIn(z,pz,DIZHI_HE6)) list.push('合');
      if(list.indexOf('冲')<0&&pairIn(z,pz,DIZHI_XING)) list.push('刑');
      if(pairIn(z,pz,DIZHI_HAI)) list.push('害');
      if(pairIn(z,pz,DIZHI_PO)) list.push('破');
      if(pairIn(z,pz,DIZHI_ANHE)) list.push('暗合');
    }
    if(!list.length) return;
    const huaWx=list.indexOf('合')>=0?he6WxOf(z,pz):'';
    const mz=(HIDE[pz]||[pz])[0]||'';
    zrel.push({ i:i, pal:BAZI_PAL[i], pz:pz, rel:list[0], rels:list, huaWx:huaWx, huaOK:huaOK(huaWx), tag:tag(GAN_WX[mz]||''), zhiGod:godOf(mz) });
  });
  /* 运干与原局四干：五合、天干相冲、相克；天干相合而支亦六合为天合地合，相克而支相冲为天克地冲 */
  const grel=[];
  gans.forEach((pg,i)=>{
    if(!pg||!g) return;
    const he=tianGanHe(g,pg)||'', wa=GAN_WX[g]||'', wb=GAN_WX[pg]||'';
    const chong=pairIn(g,pg,TIANGAN_CHONG), ke=(WX_KE[wa]||'')===wb||(WX_KE[wb]||'')===wa;
    if(he||chong||ke) grel.push({ i:i, pal:BAZI_PAL[i], pg:pg, he:he, huaWx:he, huaOK:huaOK(he,[g,pg]), chong:chong, ke:ke });
  });
  /* 三合：运支补足原局两支为全局，补一而化神成立为半合；三会须运支补足另两支 */
  const sanhe=[], sanhui=[];
  DIZHI_SANHE.forEach(tri=>{
    const c=tri.slice(0,3), w=tri[3];
    if(c.indexOf(z)<0||zhis.indexOf(z)>=0) return;
    const have=c.filter(x=>x!==z&&zhis.indexOf(x)>=0);
    if(have.length===2){ if(xi.has(w)||ji.has(w)) sanhe.push({ tri:c.join(''), w:w, full:true, tag:tag(w) }); }
    else if(have.length===1&&huaOK(w)) sanhe.push({ tri:c.join(''), w:w, full:false, tag:tag(w) });
  });
  DIZHI_SANHUI.forEach(hui=>{
    const c=hui.slice(0,3), w=hui[3];
    if(c.indexOf(z)<0||zhis.indexOf(z)>=0) return;
    if(c.filter(x=>x!==z).every(x=>zhis.indexOf(x)>=0)&&(xi.has(w)||ji.has(w))) sanhui.push({ hui:c.join(''), w:w, tag:tag(w) });
  });
  /* 三刑逢冲：原局三支已全而运支来冲其中之支，或原局两支而运支补齐 */
  const xing=[];
  [['寅','巳','申'],['丑','戌','未']].forEach(tri=>{
    const inChart=tri.filter(x=>zhis.indexOf(x)>=0);
    if(inChart.length<2) return;
    const cp=tri.filter(x=>tri.some(y=>y!==x&&pairIn(x,y,DIZHI_CHONG)));
    if(inChart.length===3){ const hit=cp.filter(x=>pairIn(z,x,DIZHI_CHONG)); if(hit.length) xing.push({ tri:tri.join(''), full:true, in:inChart, hit:hit }); }
    else if(tri.indexOf(z)>=0) xing.push({ tri:tri.join(''), full:false, in:inChart, hit:cp });
  });
  /* 官非之势：三刑逢冲、伤官见官而官为喜、官杀临运而为忌，三者居一；勾绞官符天罗地网等小煞只在此势之上助断 */
  const guanJi=baziCatGods('官杀').some(n=>stepMain.has(n))&&ji.has(killWx);
  const shangGuan=stepMain.has('伤官')&&natTou.has('正官')&&xi.has(killWx);
  const disputeBase=xing.length>0||guanJi||shangGuan, disputeWhy=xing.length?'三刑逢冲':(shangGuan?'伤官见官':'官杀为忌');
  const mu=BAZI_MU_KU.indexOf(z)>=0;
  const muHit=mu||zrel.some(r=>(r.rel==='冲'||r.rel==='合')&&BAZI_MU_KU.indexOf(r.pz)>=0);
  const kuZ=(A&&A.muku&&A.muku.caiKuZhi)||'';
  const ku={ zhi:kuZ, is:!!(kuZ&&z===kuZ), inNatal:!!(kuZ&&zhis.indexOf(kuZ)>=0), inBase:!!(kuZ&&baseZ===kuZ),
    he:!!(kuZ&&pairIn(z,kuZ,DIZHI_HE6)), kai:!!(kuZ&&(pairIn(z,kuZ,DIZHI_CHONG)||pairIn(z,kuZ,DIZHI_XING))), chong:!!(kuZ&&pairIn(z,kuZ,DIZHI_CHONG)) };
  const chongBase=!!(baseZ&&z&&pairIn(z,baseZ,DIZHI_CHONG));
  const tdcBase=!!(kind==='流年'&&baseG&&chongBase&&(pairIn(g,baseG,TIANGAN_CHONG)||WX_KE[GAN_WX[g]]===GAN_WX[baseG]||WX_KE[GAN_WX[baseG]]===GAN_WX[g]));
  const sui={ bingLin:!!(kind==='流年'&&baseGZ&&baseGZ===step.gz), tdcBase:tdcBase, chongBase:chongBase&&!tdcBase,
    baseChong:(baseZ?zhis.map((pz,i)=>(pz&&pairIn(baseZ,pz,DIZHI_CHONG))?{ i:i, pz:pz }:null).filter(Boolean):[]) };
  const sha=baziStepSha(N, z), kong=!!z&&(N.kongDay.indexOf(z)>=0);
  const elements=Array.from(new Set([g].concat(hide).map(h=>GAN_WX[h]).filter(Boolean)));
  /* 风险之引：七杀透干或本气而无制攻身、羊刃血刃在原局而逢冲刑、干支金木相战、岁运并临与天克地冲；
     驿马须叠冲煞方论，运支冲四支与劫煞灾煞只作叠煞之数，不单独成句 */
  const chongAt=i=>!!(z&&zhis[i]&&pairIn(z,zhis[i],DIZHI_CHONG));
  const renHit=b=>!!(b&&z&&zhis.indexOf(b)>=0&&(pairIn(z,b,DIZHI_CHONG)||pairIn(z,b,DIZHI_XING)));
  const c0=chongAt(0), c1=chongAt(1), c2=chongAt(2), c3=chongAt(3);
  const kill=stepMain.has('七杀')&&ji.has(killWx)&&!['食神','伤官','正印','偏印'].some(n=>stepGods.has(n));
  const yrHit=renHit(N.yangren), xrHit=renHit(N.xueren), shaZ=['劫煞','灾煞'].filter(s=>sha.indexOf(s)>=0);
  const gw=GAN_WX[g]||'', mw=GAN_WX[main]||'';
  const jm=gw!==mw&&['金','木'].indexOf(gw)>=0&&['金','木'].indexOf(mw)>=0&&(ji.has(gw)||ji.has(mw));
  const suiChong=tdcBase||sui.bingLin, anyChong=c0||c1||c2||c3;
  const trafficCnt=(anyChong?1:0)+(kill?1:0)+(yrHit?1:0)+(xrHit?1:0)+shaZ.length+(suiChong?1:0);
  const yima=sha.indexOf('驿马')>=0, traffic=yima&&trafficCnt>=1;
  const risk=[];
  if(traffic) risk.push((anyChong||suiChong)?'驿马逢冲':'驿马叠煞');
  if(kill) risk.push('七杀攻身');
  if(yrHit) risk.push('羊刃逢冲刑');
  if(xrHit) risk.push('血刃逢冲刑');
  if(jm) risk.push('金木相战');
  if(suiChong) risk.push('岁运冲并');
  /* 喜忌计数：天干一字与地支本气、藏干各一字逐字计；流月地支即月令，本气按三倍计 */
  let xiHits=0, jiHits=0;
  [g].concat(hide).forEach(h=>{ const w=GAN_WX[h]; if(xi.has(w)) xiHits++; else if(ji.has(w)) jiHits++; });
  if(kind==='流月'&&main){ for(let k=0;k<2;k++){ const w=GAN_WX[main]; if(xi.has(w)) xiHits++; else if(ji.has(w)) jiHits++; } }
  const F={ N:N, gz:step.gz||'', g:g, z:z, main:main, hide:hide.slice(), kind:kind,
    word:(kind==='大运'||kind==='流月'||kind==='流日'||kind==='流年')?kind:'此运',
    age:step.age, year:step.year, band:baziAgeBand(step.age, kind), isMale:N.isMale,
    baseGZ:baseGZ||'', baseG:baseG, baseZ:baseZ, dwx:dwx, killWx:killWx, yinWx:yinWx, shangWx:shangWx, wealthWx:wealthWx,
    xi:xi, ji:ji, baseXi:(_xj.xiWxEff||[]).slice(), baseJi:(_xj.jiWxEff||[]).slice(), added:[g].concat(hide).map(h=>GAN_WX[h]).filter(Boolean),
    flipped:on, flipNote:(flip&&flip.note)||'', yunFlip:flip||null, yongGans:((_xj.gan&&typeof _xj.gan==='object'&&_xj.gan.all)||[]),
    stepGods:stepGods, stepMain:stepMain, natGods:natGods, baseGods:baseGods,
    zrel:zrel, grel:grel, sanhe:sanhe, sanhui:sanhui, xing:xing, muHit:muHit, ku:ku, kuHit:ku.is||((ku.inNatal||ku.inBase)&&(ku.he||ku.kai)),
    kong:kong, sha:sha, sui:sui, disputeBase:disputeBase, disputeWhy:disputeWhy,
    strong:Array.from(new Set([g,main].map(h=>GAN_WX[h]).filter(Boolean))),
    spouseXi:N.isMale?xi.has(wealthWx):xi.has(killWx), spouseJi:N.isMale?ji.has(wealthWx):ji.has(killWx),
    chongAt:[c0,c1,c2,c3], elements:elements, risk:risk, moveOnly:yima&&trafficCnt===0,
    xiHits:xiHits, jiHits:jiHits };
  F.tag=tag;
  F.tagGod=t=>t?tag(wxOfGod(t)):'';
  F.tagOfGod=F.tagGod;
  F.has=n=>stepMain.has(n)||baziCatGods(n).some(x=>stepMain.has(x));
  F.hasCat=F.has;
  F.natal=n=>natGods.has(n)||baziCatGods(n).some(x=>natGods.has(x));
  F.natalCat=F.natal;
  F.tou=n=>natTou.has(n)||baziCatGods(n).some(x=>natTou.has(x));
  F.touCat=F.tou;
  F.lingCat=c=>baziCatGods(c).indexOf(godOf((HIDE[N.mz]||[N.mz])[0]))>=0;
  F.pos=god=>(N.godPos[god]||[]).join('、');
  F.baseHasCat=c=>baziCatGods(c).some(x=>baseGods.has(x));
  F.rel=i=>{ const r=zrel.filter(x=>x.i===i)[0]; return r?r.rel:''; };
  F.thd=i=>{ const r=grel.filter(x=>x.i===i)[0]; return !!(r&&r.he&&F.rel(i)==='合'); };
  F.tdc=i=>{ const r=grel.filter(x=>x.i===i)[0]; return !!(r&&r.ke&&F.rel(i)==='冲'); };
  F.renChongXing=renHit;
  /* 脏腑取五行关系总表：脏腑各一字者连写，否则以与字相接 */
  F.organ=w=>{ const f=WX_FIVE[w]||{}; return (f.脏&&f.腑)?((f.脏.length===1&&f.腑.length===1)?f.脏+f.腑:f.脏+'与'+f.腑):''; };
  return F;
}

/* ============ 关系成句：只述本步干支与原局、所寄大运的机械关系 ============
   每句带所动之柱、关系、化神与化神成败；运支只认本步一支，所寄大运之冲另起一句。 */
const BAZI_XI_TIP='<span class="tip sha-ji">用神</span>', BAZI_JI_TIP='<span class="tip sha-xiong">忌神</span>';
function baziStepRels(F){
  const N=F.N, z=F.z, g=F.g, XI=BAZI_XI_TIP, JI=BAZI_JI_TIP, tip=t=>(t==='喜'?XI:(t==='忌'?JI:''));
  const out=[];
  const put=(i,rel,wx,ok,text)=>out.push({ i:i, rel:rel, wx:wx||'', ok:!!ok, text:text });
  const muAnno=(a,b)=>(BAZI_MU_KU.indexOf(a)>=0||BAZI_MU_KU.indexOf(b)>=0);
  if(F.kind==='流年'&&F.baseGZ){
    if(F.sui.bingLin) put(-1,'并临','',false,`与当前大运${F.baseGZ}干支相同，岁运并临、吉凶之象倍增`);
    else if(F.sui.tdcBase) put(-1,'天克地冲','',false,`流年${F.gz}与大运${F.baseGZ}天克地冲，变动剧烈`);
  }
  if(F.yongGans.indexOf(g)>=0) put(-1,'用神天干',GAN_WX[g]||'',false,`天干${g}（${GAN_WX[g]}）正为${XI}天干，引动${XI}透干力增`);
  F.zrel.forEach(r=>{
    const P=r.pal, pz=r.pz, has=k=>r.rels.indexOf(k)>=0;
    if(has('伏吟')) put(r.i,'伏吟','',false,`支${z}与${P}支同支，伏吟、旧事重叠`);
    if(has('自刑')) put(r.i,'自刑','',false,`支${z}与${P}支同支，自刑、内耗自扰`);
    if(has('冲')) put(r.i,'冲',GAN_WX[(HIDE[pz]||[pz])[0]]||'',false,(r.tag==='喜'?`支${z}冲${P}支${pz}（${XI}之根），${XI}根基动荡，宜合解`:(r.tag==='忌'?`支${z}冲${P}支${pz}（${JI}之根），冲去${JI}，忌神受冲而去、其势减`:`支${z}冲${P}支${pz}，主变动离散`))+(muAnno(z,pz)?'（墓库逢冲，库门洞开、所藏发动）':''));
    if(has('合')) put(r.i,'合',r.huaWx,r.huaOK,`支${z}合${P}支${pz}${r.huaWx?(r.huaOK?('（合化'+r.huaWx+'）'):'（合而不化，绊）'):''}${muAnno(z,pz)?'（墓库引动）':''}`);
    if(has('刑')) put(r.i,'刑','',false,`支${z}刑${P}支${pz}（${xingKindOf(z,pz)}），刑伤、是非、牵绊`);
    if(has('害')) put(r.i,'害','',false,`支${z}害${P}支${pz}，暗损、妨害`);
    if(has('破')) put(r.i,'破','',false,`支${z}破${P}支${pz}，破坏、离散`);
    if(has('暗合')) put(r.i,'暗合','',false,`支${z}暗合${P}支${pz}，暗中牵绊`);
  });
  if(F.baseZ){
    if(F.sui.chongBase) put(-1,'岁运相冲','',false,`${F.word}${F.gz}支${z}冲所行大运${F.baseGZ}支${F.baseZ}，岁运相冲、变动剧烈`);
    F.sui.baseChong.forEach(b=>put(b.i,'大运冲','',false,`大运${F.baseGZ}支${F.baseZ}冲${BAZI_PAL[b.i]}支${b.pz}，十年主题逢冲、应期多在此`));
  }
  F.sanhe.forEach(s=>{
    if(s.full) put(-1,'三合',s.w,true,`支${z}引动三合${s.w}局（${tip(s.tag)}${s.w}聚会${s.tag==='忌'?'成势':'得力'}）${s.tag==='忌'?'，库开则'+JI+'显现':'，大运助喜用'}`);
    else put(-1,'半合',s.w,true,`支${z}半合、拱${s.w}局（${tip(s.tag)}${s.w}化神显，岁运引动${s.tag==='忌'?'为病':'则吉'}）`);
  });
  F.sanhui.forEach(s=>put(-1,'三会',s.w,true,`支${z}引动三会${s.w}局（${tip(s.tag)}${s.w}聚会${s.tag==='忌'?'成势':'得力'}）`));
  F.xing.forEach(x=>{
    if(x.full) put(-1,'三刑逢冲','',false,`命局${x.tri}三刑已全，岁运${z}来冲${x.hit.join('、')}，三刑逢冲、刑冲并见，主刑伤官非、变动剧烈`);
    else put(-1,'刑中带冲','',false,`命局${x.in.join('')}已带半刑，岁运${z}至而${x.tri}三刑齐全，且${x.hit.join('、')}本相冲，刑中带冲，主刑伤官非、变动剧烈`);
  });
  if(BAZI_MU_KU.indexOf(z)>=0&&!F.zrel.some(r=>r.rel==='冲'||r.rel==='合')){
    const storeWx=Object.keys(JU).filter(w=>JU[w][2]===z)[0]||'';
    const tou=(HIDE[z]||[]).some(h=>N.gans.indexOf(h)>=0);
    if(tou) put(-1,'墓库',storeWx,true,`支${z}（${storeWx}墓库）天干透出所藏，库开、所藏${storeWx}得用`);
    else if(storeWx===F.dwx) put(-1,'墓库',storeWx,false,`支${z}（${storeWx}墓库）闭库无冲、天干不透，日主${N.dg}（${F.dwx}）入墓，根气收藏偏弱`);
    else if(F.xi.has(storeWx)) put(-1,'墓库',storeWx,false,`支${z}（${storeWx}墓库）闭库，所藏${XI}${storeWx}被收，待岁运冲开、透出方显`);
    else if(F.ji.has(storeWx)) put(-1,'墓库',storeWx,false,`支${z}（${storeWx}墓库）闭库，所藏${JI}${storeWx}蓄藏，岁运冲开则忌发`);
    else put(-1,'墓库',storeWx,false,`支${z}（${storeWx}墓库）闭库静守`);
  }
  const seen={}, pl=pg=>(N.gans.filter(x=>x===pg).length>1?'两'+pg:pg);
  F.grel.forEach(r=>{
    const tdc=r.ke&&F.rel(r.i)==='冲';
    if(r.he&&!seen['he'+r.pg]){ seen['he'+r.pg]=1; put(r.i,'天干合',r.he,r.huaOK,`天干${g}与${pl(r.pg)}${r.huaOK?('合化'+r.he):'合而不化（绊）'}，气机交合、羁绊`); }
    if(r.he&&F.rel(r.i)==='合'&&!seen['yy'+r.i]){ seen['yy'+r.i]=1; put(r.i,'天合地合',r.he,r.huaOK,`天干${g}合${r.pal}干${r.pg}、地支${z}合${r.pal}支${N.zhis[r.i]}，干支俱合，成鸳鸯合，主和合顺遂、人事易得默契相助`); }
    if(r.chong&&!tdc&&!seen['ch'+r.pg]){ seen['ch'+r.pg]=1; put(r.i,'天干冲','',false,`天干${g}与${pl(r.pg)}相冲，干头交战`); }
    if(tdc&&!seen['tdc'+r.pg]){ seen['tdc'+r.pg]=1; put(r.i,'天克地冲','',false,`天干${g}与${pl(r.pg)}相战，且支${z}成天克地冲，引动剧烈`); }
  });
  if(F.kong) put(-1,'空亡','',false,`支${z}落日柱旬空，所谋易虚、宜落实`);
  return out;
}

/* ============ 评级：喜忌计数定基础四等，再按结构升降 ============
   吉为只见喜、凶为只见忌、余为平；比劫夺财遇空亡、冲提纲、岁运天克地冲、三刑冲日支、冲用神之根只降不升，
   财官同临而合绊日柱者直落凶；合化为喜可由凶升中，冲去忌神之根可由凶升平、由平升吉。 */
const BAZI_RANK_NAME={3:'吉',2:'平',1:'中',0:'凶'};
const BAZI_RANK_ORDER=['凶','中','平','吉'];
if(typeof window!=='undefined'){ window.BAZI_RANK_NAME=BAZI_RANK_NAME; window.BAZI_RANK_ORDER=BAZI_RANK_ORDER; }
function baziJudgeRank(F){
  const name=r=>BAZI_RANK_NAME[r], adj=[], criterion=[];
  const base=(F.jiHits===0&&F.xiHits>0)?3:(F.xiHits===0&&F.jiHits>0)?0:2;
  const high=r=>r===3||r===2, notBad=r=>r!==0;
  const move=(label,to,ok)=>{ if(!ok(F.rank)) return; adj.push({ label:label, from:F.rank, to:to }); F.rank=to; };
  F.baseRank=base; F.rank=base;
  const biKong=F.natal('比劫')&&F.ji.has(F.dwx)&&F.kong;
  const stepCai=['正财','偏财'].some(n=>F.stepMain.has(n)), stepGuan=['正官','七杀'].some(n=>F.stepMain.has(n));
  const guanHe=stepCai&&stepGuan&&F.thd(2)&&F.ji.has(F.yinWx);
  let heXi=0, heJi=0;
  const count=w=>{ if(F.xi.has(w)) heXi++; else if(F.ji.has(w)) heJi++; };
  /* 合化之多寡：天干五合按不同的原局天干各计一次，同干两见不重计；地支六合按所合之支各计一次 */
  const heSeen=new Set();
  F.grel.forEach(r=>{ if(r.he&&r.huaOK&&!heSeen.has(r.pg)){ heSeen.add(r.pg); count(r.huaWx); } });
  F.zrel.forEach(r=>{ if(r.huaWx&&r.huaOK) count(r.huaWx); });
  /* 冲提纲：运支自身冲月支，或流年所寄大运之支冲月支，皆算；十年根基动摇，运内流年难言吉 */
  const selfChongYue=F.rel(1)==='冲', chongYue=selfChongYue||F.sui.baseChong.some(b=>b.i===1), tdc=F.sui.tdcBase, sanXingDay=F.xing.length>0&&F.rel(2)==='冲';
  const chongXi=F.zrel.some(r=>r.rel==='冲'&&r.tag==='喜'), quJi=F.zrel.some(r=>r.rel==='冲'&&r.tag==='忌');
  criterion.push({ key:'喜忌集合', basis:BZ_BASIS.yunXiJi, input:{ flipped:F.flipped, baseXi:Array.from(new Set(F.baseXi)), baseJi:Array.from(new Set(F.baseJi)) },
    threshold:'行运翻转则用翻转后喜忌，否则用原局综合喜忌', result:{ xi:[...F.xi], ji:[...F.ji] } });
  criterion.push({ key:'喜忌计数', basis:BZ_BASIS.yunCount, input:{ added:F.added, xi:[...F.xi], ji:[...F.ji] },
    threshold:'天干一字与地支藏干各一字逐字计：属喜则 xiHits 加一，属忌则 jiHits 加一', result:{ xiHits:F.xiHits, jiHits:F.jiHits } });
  if(F.kind==='流月') criterion.push({ key:'月令加权', basis:BZ_BASIS.yunMonth, input:{ monthWx:GAN_WX[F.main]||'', xi:[...F.xi], ji:[...F.ji] },
    threshold:'流月地支本气已计一次，再补两次，合为三倍', result:{ xiHits:F.xiHits, jiHits:F.jiHits } });
  criterion.push({ key:'基础评级', basis:BZ_BASIS.yunBase, input:{ xiHits:F.xiHits, jiHits:F.jiHits },
    threshold:'jiHits 为零且 xiHits 大于零为吉；xiHits 为零且 jiHits 大于零为凶；余为平', result:name(base) });
  if(biKong) move('比劫夺财遇空亡',1,high);
  if(guanHe) move('财官同临合绊',0,notBad);
  criterion.push({ key:'结构降档二', basis:BZ_BASIS.yunChong, input:{ biKong:biKong, guanHe:guanHe },
    threshold:'比劫夺财遇流年空亡降为中；财官同临又天合地合日柱、官星合绊时降为凶', result:{ applied:biKong||guanHe, rating:name(F.rank) } });
  if(heXi>heJi) move('合化为喜',1,r=>r===0);
  else if(heJi>heXi) move('合化为忌',1,r=>r===3);
  criterion.push({ key:'合化升降', basis:BZ_BASIS.yunChong, input:{ heXi:heXi, heJi:heJi },
    threshold:'合化之神为喜而原判凶者升中；合化之神为忌而原判吉者降中', result:{ applied:heXi!==heJi, rating:name(F.rank) } });
  if(chongYue) move(selfChongYue?'冲月支':'大运冲月支',1,notBad);
  if(tdc) move('岁运天克地冲',1,notBad);
  if(sanXingDay) move('三刑冲日支',1,notBad);
  criterion.push({ key:'结构降档', basis:BZ_BASIS.yunChong, input:{ chongYue:chongYue, tdc:tdc, sanXingDay:sanXingDay },
    threshold:'冲月柱、岁运天克地冲或三刑又冲日支时，吉、平一律降为中，凶不升', result:{ applied:chongYue||tdc||sanXingDay, rating:name(F.rank) } });
  if(chongXi) move('冲用神之根',1,high);
  criterion.push({ key:'冲用神之根', basis:BZ_BASIS.yunChong, input:{ chongXi:chongXi },
    threshold:'用神之根逢冲且判根基动荡时，吉或平降为中', result:{ applied:chongXi, rating:name(F.rank) } });
  if(!chongXi&&quJi){ move('冲去忌神之根',3,r=>r===2&&F.xiHits>0); move('冲去忌神之根',2,r=>r===0); }
  criterion.push({ key:'忌神受冲', basis:BZ_BASIS.yunQuJi, input:{ quJi:quJi, chongXi:chongXi, xiHits:F.xiHits },
    threshold:'冲去忌神之根：平且 xiHits 大于零升吉，凶降平；冲用神之根时不叠用', result:{ applied:quJi&&!chongXi, rating:name(F.rank) } });
  criterion.push({ key:'评级', basis:BZ_BASIS.yunRating, input:{ baseRating:name(base), xiHits:F.xiHits, jiHits:F.jiHits },
    threshold:'基础评级经冲用神之根与忌神受冲两条修正后定级', result:name(F.rank) });
  F.adj=adj; F.criterion=criterion; F.rating=name(F.rank);
  return F;
}

/* ============ 事件归域：逐域跑规则矩阵，按优先级排序、整句去重、按上限截断；空域留说明 ============ */
function baziJudgeEvents(F){
  const events=[], coverage=[], notes={}, dups=[], audit=[];
  BAZI_DOMAINS.forEach(D=>{
    const on=D.bands.indexOf(F.band)>=0, fired=[];
    if(on) BAZI_EVENT_MATRIX.forEach(R=>{
      if(R.d!==D.d) return;
      const h=R.when(F);
      if(h&&h.text) fired.push(Object.assign({ id:R.id, d:R.d, pri:R.pri, basis:R.basis, src:R.src }, h));
    });
    fired.sort((a,b)=>a.pri-b.pri);
    const kept=[], seen=new Set();
    fired.forEach(h=>{
      const text=h.text;
      const base=String(text).replace(/[。；\s]+$/,'').trim();
      if(seen.has(base)){ dups.push({ domain:D.d, line:text }); return; }
      seen.add(base); kept.push(Object.assign({}, h, { text:text }));
    });
    const shown=kept.slice(0, D.cap);
    if(shown.length) events.push.apply(events, shown);
    else if(on) notes[D.d]=D.empty;
    coverage.push({ domain:D.d, applicable:on, count:shown.length, fired:kept.length, cap:D.cap, basis:D.basis, src:D.src,
      note:(on&&!shown.length)?D.empty:'' });
    const bad=shown.filter(h=>!(h.ev&&h.ev.length));
    audit.push({ domain:D.d, off:!on, noBasis:shown.length>0&&!D.basis, noSrc:shown.length>0&&!D.src, noEvidence:bad.map(h=>h.id),
      overCap:kept.length>D.cap, truncated:kept.length-shown.length });
  });
  F.events=events; F.coverage=coverage; F.notes=notes;
  const rows=coverage.filter(c=>c.applicable);
  F.matrix={ order:rows.filter(c=>c.count>0).map(c=>c.domain), coverage:rows, missing:rows.filter(c=>!c.count).map(c=>c.domain),
    audit:{ unknownDomains:[], noBasis:audit.filter(a=>a.noBasis).map(a=>a.domain), noSrc:audit.filter(a=>a.noSrc).map(a=>a.domain),
      noEvidence:audit.filter(a=>a.noEvidence.length).map(a=>a.domain), overCap:audit.filter(a=>a.overCap).map(a=>a.domain),
      dups:dups, ok:audit.every(a=>a.off||(!a.noBasis&&!a.noSrc&&!a.noEvidence.length)) } };
  return F;
}

/* ============ 计分：天干正负十二、地支本气正负十、藏干各正负五，合成后按本步评级落档 ============
   曲线与表格同读这一份分数：档位由评级定，档内高低由喜忌计数定，前五年偏天干、后五年偏地支。 */
const BAZI_SCORE={ base:50, gan:12, zhi:10, hide:5, span:32, frontGan:0.7, frontZhi:0.3 };
const BAZI_RANK_BAND={ 3:[76,10], 2:[52,8], 1:[36,6], 0:[22,8] };
function baziJudgeScore(F){
  const wx=h=>GAN_WX[h]||'', sign=w=>(F.xi.has(w)?1:(F.ji.has(w)?-1:0));
  const gp=BAZI_SCORE.gan*sign(wx(F.g));
  const zp=F.hide.map(h=>BAZI_SCORE.hide*sign(wx(h)));
  zp[0]=BAZI_SCORE.zhi*sign(wx(F.main));
  const sum=zp.reduce((a,b)=>a+b,0), band=BAZI_RANK_BAND[F.rank];
  const map=v=>{ const t=Math.max(-1,Math.min(1,v/BAZI_SCORE.span)); return Math.round(band[0]+band[1]*t); };
  const tagOf=w=>(F.xi.has(w)?'喜':(F.ji.has(w)?'忌':'中')), signed=v=>(v>=0?'+':'')+v;
  const parts=['天干'+F.g+'（'+tagOf(wx(F.g))+signed(gp)+'）',
    '地支'+F.z+'['+F.hide.map((h,i)=>h+'('+tagOf(wx(h))+signed(zp[i])+')').join(' ')+']',
    '评级'+F.rating+(F.adj.length?'，'+F.adj.map(a=>a.label+'，'+BAZI_RANK_NAME[a.from]+'转'+BAZI_RANK_NAME[a.to]).join('；'):'')];
  F.score={ rank:F.rank, rating:F.rating, full:map(gp+sum), front:map(gp*BAZI_SCORE.frontGan+sum*BAZI_SCORE.frontZhi),
    back:map(gp*BAZI_SCORE.frontZhi+sum*BAZI_SCORE.frontGan), parts:parts };
  return F;
}

/* ============ 结论表出口：一步岁运一份结论，页面各模块与导出一律读此 ============ */
function baziJudgeStep(BZ, A, step, baseGZ, flipGZ){
  const F=baziStepFacts(BZ, A, step, baseGZ, flipGZ);
  const rels=baziStepRels(F);
  baziJudgeRank(F);
  const z=F.z, g=F.g, gw=GAN_WX[g]||'';
  const xiStr=F.hide.filter(h=>F.xi.has(GAN_WX[h])).map(h=>h+GAN_WX[h]).join(' ');
  const jiStr=F.hide.filter(h=>F.ji.has(GAN_WX[h])).map(h=>h+GAN_WX[h]).join(' ');
  let eff='中性（不助不损）';
  if(F.xiHits>F.jiHits) eff='<span class="tip sha-ji">助喜用</span>（'+(xiStr||gw)+'）';
  else if(F.jiHits>F.xiHits) eff='<span class="tip sha-xiong">助忌神</span>（'+(jiStr||gw)+'）';
  else if(F.xiHits>0) eff='<span class="tip sha-neutral">喜忌交参</span>（<span class="sha-axis">喜</span>'+(xiStr||gw)+' <span class="sha-axis">忌</span>'+(jiStr||gw)+'）';
  F.eff=eff;
  if(F.ji.has(gw)&&jiStr.indexOf(g)<0) rels.push({ i:-1, rel:'天干助忌', wx:gw, ok:false, text:'天干'+g+'亦助忌神' });
  else if(F.xi.has(gw)&&xiStr.indexOf(g)<0) rels.push({ i:-1, rel:'天干助喜', wx:gw, ok:false, text:'天干'+g+'亦助喜用' });
  F.rels=rels; F.keys=rels.map(r=>r.text); F.xiWx=[...F.xi]; F.jiWx=[...F.ji];
  baziJudgeEvents(F);
  baziJudgeScore(F);
  return F;
}

/* 岁运引动出口：保留原有字段名，合婚、择日两页与大运表照旧读取；judge 为整份结论表。
   baseGZ 为流年所寄之大运，只流年传；flipGZ 为翻转所并之上层干支，流月并流年、流日并流月，缺省同 baseGZ */
function evalGZ(BZ, A, step, baseGZ, flipGZ){
  if(!step.gz) return { gz:'', kind:step.kind, age:step.age, year:step.year, empty:true, criterion:[], keys:[], events:[], coverage:[], score:null };
  const C=baziJudgeStep(BZ, A, step, baseGZ, flipGZ);
  return { gz:C.gz, gan:C.g, zhi:C.z, kind:C.kind, age:C.age, year:C.year, rating:C.rating, eff:C.eff, xiHits:C.xiHits, jiHits:C.jiHits,
    xiWx:C.xiWx, jiWx:C.jiWx, keys:C.keys, matrix:C.matrix, yunFlip:C.yunFlip, criterion:C.criterion,
    events:C.events, coverage:C.coverage, score:C.score, judge:C };
}

/* 单柱计分入口：只有干支、没有步可读之处，按干支立一步取分，返回与结论表同源的整运、前五年、后五年分数；flipGZ 为翻转所并之上层 */
function baziGzScore(BZ, A, gz, kind, age, flipGZ){
  return baziJudgeStep(BZ, A, { gz:gz, gan:gz[0], zhi:gz[1], kind:kind||'大运', age:(age==null?30:age), year:0 }, null, flipGZ).score;
}

/* 综合运势权重：大运主导；大运加流年、大运加流月为两层，大运、流月、流日为三层 */
const YUN_W_TWO={ dayun:0.55, leaf:0.45 }, YUN_W_THREE={ dayun:0.40, mid:0.30, leaf:0.30 };
/* 综合运势分：两层传大运分与流年或流月分，三层再传流月分；各层分数乘权重相加后取整，未起运之年大运分记基准分 */
function yunComposite(dy, mid, leaf){
  const dyScore=(dy==null?BAZI_SCORE.base:dy);
  if(mid==null) return Math.round(dyScore*YUN_W_TWO.dayun+leaf*YUN_W_TWO.leaf);
  return Math.round(dyScore*YUN_W_THREE.dayun+mid*YUN_W_THREE.mid+leaf*YUN_W_THREE.leaf);
}

function baziYunDong(BZ, A, dy, liuNianYear){
  const steps=dy.steps.map(s=>Object.assign(evalGZ(BZ,A,s,null), {jtA:s.jtA, jtB:s.jtB}));
  let liuNian=null;
  // 历史盘守卫：出生距今 >120 年（无"当前年份"概念）时不生成"当前流年"行，
  // 否则默认取今年（如 2026）对 570 年古人出"流年 2026"荒谬（1456 岁）。
  const _HIST = !(BZ.birthYear>0 && baziNowDate().getFullYear()-BZ.birthYear+1<=120);
  if(_HIST) return {start:dy.start, steps, liuNian};
  const ty=(typeof liuNianYear==='number')?liuNianYear:baziNowDate().getFullYear();
  try{
    /* 流年干支：以立春为干支年界（非公历元旦）。元旦至立春之间，今日尚在上一干支年之内，
       公历年的周期公式给出的是立春之后才生效的柱，故改问今日 EightChar 之年柱，
       与四柱表岁运三列同源同值。 */
    const gzLn=(function(){
      const _nd=baziNowDate();
      try{ return Solar.fromYmd(_nd.getFullYear(), _nd.getMonth()+1, _nd.getDate()).getLunar().getEightChar().getYear(); }
      catch(e){ return liunianGZ(ty); }
    })();
    /* 流年之扶抑净值须与其所寄之大运并计：大运管十年、流年管一年而同参，流年不另起炉灶。 */
    const _ay=(typeof getActiveYun==='function')?getActiveYun(BZ):null;
    const _baseGZ=(_ay&&_ay.step&&_ay.step.gz)||'';
    liuNian=Object.assign({year:ty}, evalGZ(BZ,A,{gz:gzLn, gan:gzLn[0], zhi:gzLn[1], age:ty-BZ.birthYear+1, year:ty, kind:'流年'}, _baseGZ));
  }catch(e){}
  return {start:dy.start, steps, liuNian};
}
