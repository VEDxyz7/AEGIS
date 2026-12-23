import assert from 'node:assert/strict';
import { network } from 'hardhat';

export const { ethers, fhevm } = await network.create('hardhatMainnet');
export const gas = { gasLimit: 16_777_216 };
export const UNIT = 1_000_000n;
export const helpers = fhevm.helpers;
export const encryptOffer = (value, contractAddress, userAddress) =>
  helpers.encryptUint64({ value, contractAddress, userAddress });
export const decrypt64 = (euint64, contractAddress, who) =>
  helpers.decryptUint64({ euint64, contractAddress, userAddress: who.address });
export const decryptSize = (euint8, contractAddress, who) =>
  helpers.decryptUint8({ euint8, contractAddress, userAddress: who.address });

export async function advance(seconds) {
  await ethers.provider.send('evm_increaseTime', [seconds]);
  await ethers.provider.send('evm_mine', []);
}

export function encryptEnrolment(size, flags, contractAddress, userAddress) {
  return fhevm.client.encryptValues({ values: [
    { type: 'euint8', value: BigInt(size) },
    ...flags.map(value => ({ type: 'ebool', value })),
  ], contractAddress, userAddress });
}

export async function setup(coverage, options = {}) {
  const count = coverage[0].length;
  const { limit = 12_300n * UNIT, sizes = coverage.map(() => 1), group = 2,
    sweepDelay = 60, cancelDelay = 86_400, closeIn = 3600, withRoster = true, money = 100_000_000n * UNIT,
    tokenName = 'MockCUSD', contractName = 'Aegis' } = options;
  const [registrar, auditor, treasury, outsider, ...signers] = await ethers.getSigners();
  const agencies = signers.slice(0, count);
  const families = signers.slice(count, count + coverage.length);
  const token = await ethers.deployContract(tokenName, [], gas);
  const tk = await token.getAddress();
  const closesAt = (await ethers.provider.getBlock('latest')).timestamp + closeIn;
  const aegis = await ethers.deployContract(contractName, [tk, registrar.address, auditor.address,
    treasury.address, limit, group, closesAt, agencies.map(a => a.address), sweepDelay, cancelDelay], gas);
  const at = await aegis.getAddress();
  if (withRoster) {
    for (const [i, family] of families.entries()) {
      const e = await encryptEnrolment(sizes[i], coverage[i], at, registrar.address);
      const [size, ...flags] = e.encryptedValues;
      await (await aegis.connect(registrar).enrol(family.address, size, flags, e.inputProof, gas)).wait();
    }
    await (await aegis.connect(registrar).lock(gas)).wait();
    for (const agency of agencies) {
      await (await token.mint(agency.address, money, gas)).wait();
      await (await token.connect(agency).setOperator(at, 2 ** 47, gas)).wait();
    }
  }
  return { aegis, token, registrar, auditor, treasury, outsider, agencies, families,
    at, tk, limit, sizes, closesAt, sweepDelay, cancelDelay };
}

export async function submitFunding(c, id, value) {
  const agency = c.agencies[id];
  const e = await encryptOffer(value, c.at, agency.address);
  await (await c.aegis.connect(agency).fund(e.externalEuint64, e.inputProof, gas)).wait();
}

export async function getFundingProof(c, id) {
  const { funded } = await c.aegis.roundOf(id);
  return helpers.decryptPublicBoolWithSignatures({ ebool: funded });
}

export async function fund(c, id, value) {
  await submitFunding(c, id, value);
  const { clearValue, checkSignaturesArgs } = await getFundingProof(c, id);
  await (await c.aegis.confirmFunding(id, clearValue, checkSignaturesArgs.decryptionProof, gas)).wait();
  assert.equal(clearValue, true);
}

export const balance = async (c, who) => decrypt64(await c.token.confidentialBalanceOf(who.address), c.tk, who);

export function logsOf(contract, address, receipt, event) {
  return receipt.logs.filter(log => log.address === address).flatMap(log => {
    const parsed = contract.interface.parseLog(log);
    return parsed?.name === event ? [parsed] : [];
  });
}

export async function process(c, id, size) {
  const state = await c.aegis.roundOf(id);
  return (await c.aegis.process(id, state.next, size, gas)).wait();
}

export async function round(c, id, batchSize = 6) {
  const receipts = [];
  while ((await c.aegis.roundOf(id)).status === 2n) receipts.push(await process(c, id, batchSize));
  return receipts;
}

export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
