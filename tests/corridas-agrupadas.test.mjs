import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
globalThis.localStorage = {getItem:()=>null,setItem:()=>{}};
globalThis.window = {};
const {buildRidePayload,buildGroupedEntryPayload,rideCount,sumRideCounts,state,calculateDashboard,getWeekNumber} = await import('../utils.js');
const date='2026-12-05';
const group=(overrides={})=>buildGroupedEntryPayload({date,origin:'Uber',value:300,trips:20,km:110,minutes:480,note:'',...overrides});
const ride=(overrides={})=>buildRidePayload({date,origin:'99 Pop',fare:15,tip:0,rideTime:'18:30',km:5,...overrides});
function setup(entries,expenses=[{date,value:80}],drivingSessions=[]) {
  Object.assign(state,{selectedDate:new Date(2026,11,5),selectedYear:2026,selectedMonth:11,selectedWeek:getWeekNumber(date),entries,expenses,drivingSessions,goals:[]});
}
const periods=['daily','weekly','monthly','yearly'];
test('grupo de 20 + individual = 21 corridas nos quatro períodos, sem duplicar receita',()=>{
  setup([group(),ride()]);
  for(const period of periods){
    const d=calculateDashboard(period);
    assert.deepEqual([d.entries.length,d.trips,d.revenue,d.costs,d.balance,d.km,d.minutes],[2,21,315,80,235,115,480]);
    assert.equal(d.revenue/d.trips,15);
    assert.equal((d.costs/d.trips).toFixed(2),'3.81');
    assert.equal((d.balance/d.trips).toFixed(2),'11.19');
  }
});
test('edição e exclusão recalculam as corridas, receita e km',()=>{
  const entries=[{id:'g',...group()},{id:'i',...ride()}];
  setup(entries);
  state.entries=entries.map(e=>e.id==='g'?{id:e.id,...group({trips:25,value:375,km:125})}:e);
  assert.deepEqual([calculateDashboard('daily').trips,calculateDashboard('daily').revenue,calculateDashboard('daily').km],[26,390,130]);
  state.entries=state.entries.filter(e=>e.id!=='g');
  assert.deepEqual([calculateDashboard('daily').trips,calculateDashboard('daily').revenue,calculateDashboard('daily').km],[1,15,5]);
});
test('registros antigos e outras entradas preservam sua contagem',()=>{
  const old={date,value:100,trips:5};
  const other=buildGroupedEntryPayload({date,origin:'Outros',value:30,trips:0},{requireTrips:false});
  assert.equal(rideCount({entryType:'ride'}),1);
  assert.equal(rideCount({trips:'5'}),5);
  assert.equal(rideCount(other),0);
  assert.equal(sumRideCounts([old,other,group(),ride()]),26);
  setup([old,other,group(),ride()]);
  assert.equal(calculateDashboard('daily').trips,26);
  assert.equal(calculateDashboard('daily').revenue,445);
});
test('grupo requer quantidade inteira positiva e valida campos antes de salvar',()=>{
  for(const trips of [0,-1,1.5,'abc',Infinity,100001,'']) assert.throws(()=>group({trips}));
  for(const overrides of [{date:'2026-02-31'},{origin:''},{value:0},{km:-1},{minutes:1440},{minutes:NaN}]) assert.throws(()=>group(overrides));
  const data=group({km:'',minutes:0,trips:1});
  assert.equal(data.trips,1);
  assert.equal(data.km,0);
  assert.equal(data.minutes,0);
  assert.ok(!('entryType' in data)); // compatível com as regras e documentos anteriores
});
test('jornada registrada prevalece sobre horas agrupadas, sem soma em duplicidade',()=>{
  setup([group(),ride()],[],[{startDate:date,totalSeconds:6*3600}]);
  assert.equal(calculateDashboard('daily').minutes,360);
  assert.equal(calculateDashboard('daily').trips,21);
});
test('filtros não contam corridas de outro dia, mês ou ano indevidamente',()=>{
  setup([group(),ride(),group({date:'2026-11-05'}),group({date:'2025-12-05'})]);
  assert.equal(calculateDashboard('daily').trips,21);
  assert.equal(calculateDashboard('weekly').trips,21);
  assert.equal(calculateDashboard('monthly').trips,21);
  assert.equal(calculateDashboard('yearly').trips,41);
});
test('interfaces usam o seletor, a mesma contagem no histórico e IDs reais na gravação',()=>{
  const read=f=>readFileSync(new URL(`../${f}`,import.meta.url),'utf8');
  const app=read('app.js'),tx=read('transactions.js'),dash=read('dashboard.js');
  assert.match(app,/data-new-ride[^\n]*openRideChooser\(\)/);
  assert.match(tx,/data-ride-mode="individual"/);
  assert.match(tx,/data-ride-mode="group"/);
  assert.match(tx,/data-ride-mode="other"/);
  assert.match(tx,/sumRideCounts\(entries\)/);
  assert.match(tx,/saveRideDocument\(recordId, payload\)/);
  assert.match(tx,/filter\(entry => entry.id !== recordId\)/);
  assert.match(dash,/Total de corridas/);
  assert.match(dash,/data-dashboard-expense/);
  assert.match(dash,/data-dashboard-goals/);
});
