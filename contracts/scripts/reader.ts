type Item = { handle: string; contract: string; bits?: 8 };

/** Decrypts as one wallet, through the same path a real user takes. `local` is the local runtime, or undefined on testnet. */
export const reader = (rpc: string, local?) => async (signer, items: Item[]): Promise<bigint[]> => {
  const userAddress = await signer.getAddress();
  if (local) {
    return Promise.all(items.map(async ({ handle, contract: contractAddress, bits }) => BigInt(await (bits === 8
      ? local.helpers.decryptUint8({ euint8: handle, contractAddress, userAddress })
      : local.helpers.decryptUint64({ euint64: handle, contractAddress, userAddress })))));
  }
  const { liveSdk } = await import('./sdk.ts');
  const sdk = liveSdk(rpc, signer);
  try {
    await sdk.permits.grantPermit([...new Set(items.map(item => item.contract))] as `0x${string}`[]);
    const values = await sdk.decryption.decryptValues(items.map(({ handle, contract }) =>
      ({ encryptedValue: handle as `0x${string}`, contractAddress: contract as `0x${string}` })));
    return items.map(({ handle }) => BigInt(values[handle]));
  } finally {
    try { await sdk.permits.clear(); } finally { sdk.terminate(); }
  }
};
