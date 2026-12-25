import { attemptForbidden } from './verification.ts';
import { errorKind } from './transactions.ts';

export type CheckStep = 'history' | 'old balance' | 'receipt' | 'transfers' | 'shop parts' | 'refusals';
class CheckFailure extends Error {
  readonly step: CheckStep;
  readonly pending: boolean;
  constructor(step: CheckStep, pending: boolean) { super('Verification did not finish'); this.step = step; this.pending = pending; }
}
/** Only fixed diagnostic text reaches stdout. SDK errors can contain private request material. */
export class ShopCheck {
  current: CheckStep = 'history';
  confirmOlder?: () => Promise<boolean>;
  private before?: (step: CheckStep, newest: boolean) => void;
  constructor(before?: (step: CheckStep, newest: boolean) => void) { this.before = before; }
  async run<T>(step: CheckStep, work: () => Promise<T>, newest = false): Promise<T> {
    this.current = step;
    try { this.before?.(step, newest); return await work(); }
    catch (error) {
      if (error instanceof CheckFailure) throw error;
      const denied = await attemptForbidden(async () => { throw error; }) === 'refused';
      const pending = newest && !denied && errorKind(error) !== 'network' && !!this.confirmOlder
        && await this.confirmOlder().catch(() => false);
      throw new CheckFailure(step, pending);
    }
  }
  message(error): string {
    const step = error instanceof CheckFailure ? error.step : this.current;
    return `Verification ${step}: FAIL (could not finish; no access refusal is proved).` +
      (error instanceof CheckFailure && error.pending ? ' Zama may not have finished the newest values yet. Wait and run the check again.' : ' Check the history server or decryption service and retry.');
  }
}
