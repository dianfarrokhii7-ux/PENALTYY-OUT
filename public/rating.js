(function(g){
const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
// قیمت منصفانه فقط از کیفیت سخت‌افزار و سیستم‌عامل می‌آید
const fair=p=>Math.round(25+(p.quality||0)*8.5+(p.osScore||0)*4);
// ضریب تقاضا نسبت به قیمت: ارزان‌تر از منصفانه = تقاضای بیشتر، گران‌تر از ۱.۹ برابر = صفر فروش
const pf=(price,f)=>{const r=price/Math.max(1,f);return r<=1?1+(1-r)*.9:cl(Math.pow(Math.max(0,1.9-r)/.9,2),0,1)};
const rate=p=>{const q=p.quality||0,hw=cl(q/34*10,1,10),os=cl(p.osScore==null?3:p.osScore,0,10),er=cl(p.ergo==null?5:p.ergo,0,10),f=fair(p),price=p.sale||p.price||f,r=price/f,val=cl(10-(r-.8)*9,0,10),s=cl(hw*.4+os*.2+er*.15+val*.25,1,10),f1=x=>+x.toFixed(1);
return{score:f1(s),hw:f1(hw),os:f1(os),ergo:f1(er),value:f1(val),fair:f,price}};
const RT={fair,pf,rate};
if(typeof module!=='undefined')module.exports=RT;else g.RT=RT;
})(typeof window!=='undefined'?window:globalThis);
