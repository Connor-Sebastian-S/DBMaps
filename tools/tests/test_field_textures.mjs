import * as F from '../../js/fields.js';
for (const n of ['FIELD_CROPS','FIELD_SEASONS','pickFieldLook','fieldKey','fieldKeysOf','fieldBaseColour','createFieldTextureManager']) if (!(n in F)) throw new Error('missing export '+n);
console.log('viewer imports from fields.js all exist; FIELD_SEASONS =', F.FIELD_SEASONS);
// fake map: images registry that records order of calls
const images = new Map(); const log = [];
const mgr = F.createFieldTextureManager({ hasImage: id => images.has(id), addImage: (id, img) => { if (images.has(id)) throw new Error('duplicate '+id); images.set(id, img); log.push(id); } });
const feats = [['barley', 0], ['oats', 3], ['potatoes', 2], ['pasture', 5], ['barley', 0]].map(([c, d]) => ({ properties: { _looks_s: `|${c}|hay|`, _field_dir: d } }));
mgr.setKeys(F.fieldKeysOf(feats)); console.log('distinct looks', mgr.keys.length, mgr.keys); if (mgr.keys.length !== 8) throw new Error('expected 8 distinct (look, direction) keys, got ' + mgr.keys.length);
console.log('ensure(summer) drew', mgr.ensure('summer'), 'again drew', mgr.ensure('summer'), '(must be 0)');
console.log('missing(autumn) before prewarm', mgr.missing('autumn'));
await mgr.prewarm(['autumn','winter','spring']);
console.log('after prewarm missing:', ['spring','summer','autumn','winter'].map(s=>mgr.missing(s)).join(','), ' total images', images.size, '(expect', mgr.keys.length*4+')');
console.log('onMissing(unknown id) ->', mgr.onMissing('road:tarmac:summer'), '; onMissing(already there) ->', mgr.onMissing('field:barley:0:summer'), ' fallbackHits', mgr.stats.fallbackHits);
images.delete('field:oats:3:winter'); console.log('deleted one; fallback redraws it ->', mgr.onMissing('field:oats:3:winter'), 'fallbackHits', mgr.stats.fallbackHits);
console.log('stats', mgr.stats);
