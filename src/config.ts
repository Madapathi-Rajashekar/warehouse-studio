/** The product name lives here and nowhere else, so it can be changed in one edit. */
export const PRODUCT = {
  name: 'Warehouse Design Tool',
  tagline: 'Plan and simulate a warehouse',
  /** Prefix for browser storage keys. */
  key: 'wplan',
  /** Extension of saved project files. */
  fileExt: 'warehouse.json',
} as const;

export const DISCLAIMER = 'Planning estimate. Check with a qualified engineer before you build, buy or hire.';
