import type { translator } from './translate.js';

declare const t: ReturnType<typeof translator>['t'];

// walk.js builds one variables object before it knows whether the row names an item or just locks a slot.
declare const item: string | undefined;
const at = { slot: 5, n: 1, item };
t('Lock slot {slot}', { slot: 5 });
t('Lock slot {slot}', { slot: 5, n: 1, item: undefined });
t('Unlock slot {slot}', at);
t('Missing {n} {item} in slot {slot}', at);
t('{n} blocks', { n: '1,021' });

type Reject<T extends never> = T;
type Invalid = { slot: boolean } | { n: null } | { item: string[] } | { name: { text: string } };
export type InvalidVariables = Reject<Extract<Invalid, Parameters<typeof t>[1]>>;

// An omitted field keeps the placeholder. An explicit undefined would print "undefined" if the key uses it.
t('Remove {name}', {});
export type UndefinedName = Reject<Parameters<typeof t<'Remove {name}', { name: undefined }>>[0]>;
