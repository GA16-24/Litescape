import { type linkedView, shareable, validView } from './viewpoints.js';

// A different build or host can reject a well-formed view or public share.
declare const view: ReturnType<typeof linkedView>;
declare const data: Parameters<typeof validView>[1];
declare const share: Extract<Parameters<typeof shareable>[0], { id: string }> & { access: 'everyone' };
export const rejectedLayer = !validView(view, data) && view?.layerY;
export const rejectedShare = !shareable(share, location) && share.id;
