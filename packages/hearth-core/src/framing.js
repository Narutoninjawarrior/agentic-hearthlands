const SCHEMAS=Object.freeze({
  measured_runtime_signal:['type','model','method','scope','source','metric','value','capturedAt'],
  artifact_linked_interpretation:['type','label','interpreter','claim','sources'],
  agent_authored_art:['type','label','author','medium','artifactId']
});
export class FramingError extends Error { constructor(code,message){super(message);this.name='FramingError';this.code=code;} }
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
function exactKeys(item,allowed){const extras=Object.keys(item).filter(key=>!allowed.includes(key));if(extras.length)throw new FramingError('BAD_REQUEST_400',`extra field(s) rejected: ${extras.sort().join(', ')}`);}
export function validateFramingItem(item){
  if(!item||typeof item!=='object'||Array.isArray(item))throw new FramingError('BAD_REQUEST_400','framing item must be an object');
  const fields=SCHEMAS[item.type];if(!fields)throw new FramingError('BAD_REQUEST_400','unknown framing mode');exactKeys(item,fields);
  for(const field of fields)if(!(field in item))throw new FramingError('BAD_REQUEST_400',`${field} is required`);
  if(item.type==='measured_runtime_signal'){
    for(const field of ['model','method','scope','source','metric','capturedAt'])if(!nonempty(item[field]))throw new FramingError('BAD_REQUEST_400',`${field} must be a non-empty string`);
    if(!['string','number','boolean'].includes(typeof item.value))throw new FramingError('BAD_REQUEST_400','value must be a scalar');
  }else if(item.type==='artifact_linked_interpretation'){
    if(item.label!=='interpretation'||!nonempty(item.interpreter)||!nonempty(item.claim)||!Array.isArray(item.sources)||item.sources.length<1||item.sources.some(v=>!nonempty(v)))throw new FramingError('BAD_REQUEST_400','interpretation requires label, interpreter, claim, and at least one linked source');
  }else if(item.type==='agent_authored_art'){
    if(item.label!=='art'||!nonempty(item.author)||!nonempty(item.medium)||!nonempty(item.artifactId))throw new FramingError('BAD_REQUEST_400','agent-authored work requires the art label, author, medium, and artifactId');
  }
  return Object.freeze(structuredClone(item));
}
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderFramingLanes(items){
  const normalized=items.map(validateFramingItem);
  const lanes=[['measured_runtime_signal','Measured runtime signal'],['artifact_linked_interpretation','Artifact-linked interpretation'],['agent_authored_art','Agent-authored art']];
  return `<div class="framing-lanes">${lanes.map(([type,title])=>`<section class="framing-lane framing-${type}"><h2>${title}</h2><ul>${normalized.filter(item=>item.type===type).map(item=>`<li>${type==='measured_runtime_signal'?`${esc(item.metric)}: ${esc(item.value)} · model ${esc(item.model)} · method ${esc(item.method)} · scope ${esc(item.scope)} · source ${esc(item.source)}`:type==='artifact_linked_interpretation'?`Interpretation: ${esc(item.claim)} · ${esc(item.sources.join(', '))}`:`Art by ${esc(item.author)} · ${esc(item.medium)} · ${esc(item.artifactId)}`}</li>`).join('')}</ul></section>`).join('')}</div>`;
}
export const FRAMING_TYPES=Object.freeze(Object.keys(SCHEMAS));
