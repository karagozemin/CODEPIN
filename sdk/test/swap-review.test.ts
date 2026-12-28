import { test } from "node:test";
import assert from "node:assert/strict";
import { Address, SorobanDataBuilder, xdr, type rpc, type Transaction } from "@stellar/stellar-sdk";
import { decodeSwap, compareSwap, swapV2, units } from "../src/swap.js";
import { discoverSwap, selectSwap, resolveInstances } from "../src/discovery.js";
import { review, cases, profile } from "../review/model.js";
import samples from "../../docs/review/swaps.json" with {type:"json"};

const good=review("exact"), t=good.approval;
test("decode real Rust entries, rebuild every signed child and check rollback evidence",()=>{
  for(const id of cases) assert.equal(review(id).approval.version,2);
  assert.equal(review("before").comparison.pre[0],t.pool);
  assert.equal(review("short").currentQuote,"199");
  assert.equal(good.comparison.credit,"200");
  assert.throws(()=>review("exact",[]));
  const altered=structuredClone(samples);
  altered[0].end[1]="1";
  assert.throws(()=>review("exact",altered));
});
test("credentials are bound to network, account configuration and exact invocation",()=>{
  const s=samples[0].entry;
  for(const change of [{network:"other"},{rule:1},{key:"00".repeat(32)},{owner:t.pool},{guard:t.pool},{verifier:t.router}])
    assert.throws(()=>decodeSwap(s,{...profile,...change}));
  const raw=Buffer.from(s,"base64");
  raw[raw.length-5]^=1;
  assert.throws(()=>decodeSwap(raw.toString("base64"),profile));
  assert.throws(()=>decodeSwap(samples[5].entry,profile));
});
test("exact integers, asset kinds and canonical order",()=>{
  for(const value of [0.01,1,NaN,"1e3","01","-1",(1n<<127n).toString()]) assert.throws(()=>units(value as string));
  assert.equal(units("9007199254740993"),9007199254740993n);
  assert.deepEqual(swapV2(t,[...t.pins].reverse()).selected,t.pins);
  for (const pins of [t.pins.slice(1),[...t.pins,t.pins[0]],t.pins.map(p=>({...p,code:"sac"}))])
    assert.throws(()=>swapV2(t,pins));
  assert.throws(()=>swapV2({...t,receiver:"C".repeat(56)},t.pins));
});
test("missing, extra, expired, pre, post and economic observations stay distinct",()=>{
  const o=good.observation;
  const status=(patch:Partial<typeof o>)=>compareSwap(t,{...o,...patch}).status;
  assert.equal(status({after:undefined}),"incomplete");
  assert.equal(status({ledger:t.expiry+1}),"expired");
  assert.equal(status({ledger:t.expiry}),"consistent");
  assert.throws(()=>status({before:{}}));
  assert.throws(()=>status({before:{...o.before,[t.owner]:"sac"}}));
  assert.equal(status({after:review("before").observation.before}),"changed-after");
  assert.equal(status({end:["899","200"]}),"excess-debit");
  assert.equal(status({end:["900","199"]}),"short-credit");
});

// Offline RPC boundary control. Real XDR ledger keys, synthetic server responses.
const keys = t.pins.map(p=>xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
  contract:Address.fromString(p.address).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),
  durability:xdr.ContractDataDurability.persistent
})));
const data = new SorobanDataBuilder().setReadOnly(keys.slice(0,2)).setReadWrite(keys.slice(2));
const server = {
  simulateTransaction:async()=>({transactionData:data,latestLedger:50,result:{auth:[]}}),
  getLatestLedger:async()=>({sequence:50}),
  getContractInstance:async(id:string)=>({executable:id===t.pool?{type:"contractExecutableExternalRef",externalRef:"tag"}:
    id===t.router?{type:"contractExecutableWasm",value:{value:Buffer.from(good.observation.before[id],"hex")}}:
    {type:"contractExecutableStellarAsset"}}),
  getExternalRefWasmHash:async(ref:string)=>{assert.equal(ref,"tag");return Buffer.from(good.observation.before[t.pool],"hex");}
} as unknown as rpc.Server;
test("record simulation combines both footprint halves, resolves shared code, requires explicit selection",async()=>{
  const d=await discoverSwap(server,{} as Transaction);
  assert.deepEqual(d.observed.filter(o=>o.shared).map(o=>o.address),[t.pool]);
  assert.deepEqual(selectSwap(t,d,t.pins).selected,t.pins);
  assert.throws(()=>selectSwap(t,{...d,unresolved:[t.pool]},t.pins));
  assert.throws(()=>selectSwap(t,{...d,observed:[...d.observed,d.observed[0]]},t.pins));
  await assert.rejects(resolveInstances([...keys,keys[0]],server));
  const missing=await resolveInstances(keys,{getContractInstance:server.getContractInstance,getExternalRefWasmHash:async()=>{throw Error()}});
  assert.deepEqual(missing.unresolved,[t.pool]);
  await assert.rejects(discoverSwap({...server,getLatestLedger:async()=>({sequence:51})} as unknown as rpc.Server,{} as Transaction));
});
test("a fresh nonce and pool version preserve the original owner bounds",()=>{
  const stale=review("before"),fresh=review("fresh");
  assert.equal(fresh.comparison.credit,"201");
  assert.notEqual(fresh.approval.nonce,stale.approval.nonce);
  assert.deepEqual(fresh.approval,{...stale.approval,nonce:"2",pins:stale.approval.pins.map(p=>
    ({...p,code:stale.observation.before[p.address]}))});
});
