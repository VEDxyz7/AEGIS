import assert from 'node:assert/strict';
import {ethers,helpers,gas,UNIT,decrypt64} from '../test/helpers/aegis.js';

// Explicit review probe, outside the passing regression suite. It demonstrates an unsupported-route loss;
// do not treat its failure as a regression-suite pass or silently add a recovery authority.
describe('Open finding: a plain token transfer bypasses Shops receipts',function(){
  it('requires funds to remain claimable by the sender or a shop',async()=>{
    const all=await ethers.getSigners(),family=all[40],shopWallets=all.slice(20,28);
    const token=await ethers.deployContract('MockCUSD',[],gas),tk=await token.getAddress();
    const shops=await ethers.deployContract('Shops',[tk,shopWallets.map(s=>s.address)],gas),at=await shops.getAddress();
    await(await token.mint(family.address,100n*UNIT,gas)).wait();
    const input=await helpers.encryptUint64({value:UNIT,contractAddress:tk,userAddress:family.address});
    await(await token.connect(family)['confidentialTransfer(address,bytes32,bytes)'](at,input.externalEuint64,input.inputProof,gas)).wait();
    await(await shops.payOut(gas)).wait();
    assert.equal(await shops.payments(),0n);
    const remaining=await decrypt64(await token.confidentialBalanceOf(family.address),tk,family);
    const paid=await Promise.all(shopWallets.map(async s=>decrypt64(await token.confidentialBalanceOf(s.address),tk,s)));
    assert.equal(remaining+paid.reduce((n,v)=>n+v,0n)===100n*UNIT,true,'Plain transfer left funds without a receipt or a recovery route');
  });
});
