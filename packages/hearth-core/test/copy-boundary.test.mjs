import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=resolve(new URL('..',import.meta.url).pathname);
test('package copy contains no claims that a model is conscious or has feelings',async()=>{
 const files=['README.md','web/index.html','web/tier2/index.html'];
 const positive=/\b(?:the|this|an?)\s+(?:agent|model|ai)\s+(?:is conscious|feels?\s+\w+|has feelings|wants to)\b/i;
 for(const file of files){try{const text=await readFile(resolve(root,file),'utf8');assert.doesNotMatch(text,positive,file);}catch(error){if(error.code!=='ENOENT')throw error;}}
});
