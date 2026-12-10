// AUREX Championship: unchanged round-robin table followed by two-legged top-four play-offs.
const assert = require('assert');
const { createApi } = require('../aurex/api');
const mem = require('../aurex/store-mem');
const Rules = require('../aurex/pen-rules');

(async () => {
  assert.deepStrictEqual(Rules.semiPairs([1,2,3,4,5,6]), [[1,4],[2,3]]);
  assert.deepStrictEqual(Rules.semiPairs([1,2,3,4]), [[1,4],[2,3]]);
  assert.deepStrictEqual(Rules.finalPair([1,2,3,4], [1,3]), [1,3]);
  const store=mem.create(), api=createApi({store,env:{NODE_ENV:'test',TRUST_PROXY:'0'}}), core=api.core;
  const mk=async(name,i)=>{const s=await core.register('10.2.0.'+i,'ua',{username:name,password:'Strong-Pass-1',confirmPassword:'Strong-Pass-1'});return {...s.user,token:s.token};};
  const owner=await mk('owner_new',250); await store.updateUser(owner.id,{role:'OWNER'}); const o=await store.getUserById(owner.id);
  const teams=[];
  for(let i=0;i<4;i++){const p1=await mk('newp'+i,2*i+1),p2=await mk('newq'+i,2*i+2);const t=await core.registerTeam(p1,{name:'Club '+i,teamPassword:'secret1',player1Username:p1.username,player2Username:p2.username});await store.updateTeam(t.id,{status:'active'});teams.push({...t,p1});}
  const ids=teams.map(t=>t.id); await core.admin.startPenLeague(o); await core.admin.generatePenFixtures(o);
  const all=await store.listPenFixtures(); assert.strictEqual(all.length,6);
  const play=async(f,ga,gb)=>{const result=ga>gb?'A':gb>ga?'B':'DRAW';const rec={id:'m'+Math.random().toString(36).slice(2),teamA:f.teamA,teamB:f.teamB,playerA:1,playerB:2,goalsA:ga,goalsB:gb,kicksA:5,kicksB:5,result,reason:'normal',league:f.stage==='league',stage:f.stage,fixtureId:f.id,winnerTeam:result==='A'?f.teamA:result==='B'?f.teamB:null,varCount:0};const r=await store.recordPenMatch(rec);await core.penAdvance();return r;};
  // Preserve the existing round-robin table: top seed wins every league fixture.
  for(const f of all){const ia=ids.indexOf(f.teamA),ib=ids.indexOf(f.teamB);await play(f,ia<ib?2:0,ia<ib?0:2);}
  let cup=await core.penCup(); assert.strictEqual(cup.league.phase,'playoffs'); assert.deepStrictEqual(cup.standings.map(r=>r.teamId),ids);
  let fx=await store.listPenFixtures(); assert.strictEqual(fx.filter(f=>f.stage.startsWith('semi')).length,4);
  const byStage=s=>fx.find(f=>f.stage===s);
  assert.strictEqual(byStage('semi1a').teamA,ids[0]); assert.strictEqual(byStage('semi1a').teamB,ids[3]);
  assert.strictEqual(byStage('semi2a').teamA,ids[1]); assert.strictEqual(byStage('semi2a').teamB,ids[2]);
  await play(byStage('semi1a'),2,0); await play(byStage('semi1b'),0,1);
  await play(byStage('semi2a'),0,1); await play(byStage('semi2b'),1,0);
  fx=await store.listPenFixtures(); assert.strictEqual(fx.filter(f=>['finala','finalb','thirda','thirdb'].includes(f.stage)).length,4);
  assert.strictEqual(byStage('finala').teamA,ids[0]); assert.strictEqual(byStage('finala').teamB,ids[2]);
  // The aggregate, not either individual leg, decides the winner.
  await play(byStage('finala'),0,1); await play(byStage('finalb'),0,2);
  await play(byStage('thirda'),2,0); await play(byStage('thirdb'),1,0);
  cup=await core.penCup(); assert.strictEqual(cup.league.phase,'finished'); assert.strictEqual(cup.league.champion.id,ids[0]);
  assert.deepStrictEqual(cup.standings.map(r=>r.teamId),ids,'knock-out fixtures never alter league standings');
  assert.strictEqual(cup.standings[0].points,9);
  console.log('pen-league two-legged top-four ok');
})().catch(e=>{console.error(e);process.exit(1);});
