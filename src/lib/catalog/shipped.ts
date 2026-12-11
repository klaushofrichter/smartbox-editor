// The catalogue shipped with the app and the notices that go with it, as one module that is loaded on demand
// (catalog.ts, loadShipped). public-catalog.json is a copy: scripts/sync-catalog.mjs.
import catalog from './public-catalog.json';
import notices from '../../../THIRD-PARTY-NOTICES.md?raw';

export { catalog, notices };
