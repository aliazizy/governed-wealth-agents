import {randomUUID} from 'node:crypto';
import {can,rowsFor,schemas,validate} from './schema.mjs';
import {audit} from './store.mjs';
export const onboardingAgent='Family onboarding assistant';
export const canOnboard=user=>['families','goals'].some(k=>can(user.role,k,'write'));
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
function checkFamily(db,user,collection,record){if(collection==='goals'&&record.familyId&&!rowsFor(db,user,'families').some(f=>f.id===record.familyId&&!f.archived))fail(403,'Choose an accessible family profile');}
export function prepareOnboardingProposal(db,user,{collection,recordId='',changes}){
 if(!['families','goals'].includes(collection)||!can(user.role,collection,'write'))fail(403,'Your role cannot propose changes to this collection');
 if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length||Object.keys(changes).some(k=>!Object.hasOwn(schemas[collection].fields,k)))fail(400,'Choose valid profile or goal fields');
 const current=recordId?rowsFor(db,user,collection).find(r=>r.id===recordId&&!r.archived):null;
 if(recordId&&!current)fail(404,'Record not found');
 const record=validate(collection,{...current,...changes},db);checkFamily(db,user,collection,record);
 const before=current?Object.fromEntries(Object.keys(record).map(k=>[k,current[k]??''])):null;
 return {collection,operation:current?'update':'create',targetId:current?.id||null,before,record};
}
export function acceptOnboardingProposal(db,user,p){
 if(!can(user.role,p.collection,'write'))fail(403,'Your role cannot save these changes');
 const current=p.targetId?rowsFor(db,user,p.collection).find(r=>r.id===p.targetId&&!r.archived):null;
 if(p.operation==='update'){
  if(!current)fail(409,'The record is no longer accessible. Request a fresh proposal.');
  if(Object.keys(p.before).some(k=>(current[k]??'')!==p.before[k]))fail(409,'This record changed after the proposal was drafted. Request a fresh proposal.');
 }
 const fields=validate(p.collection,p.record,db);checkFamily(db,user,p.collection,fields);const now=new Date().toISOString();
 if(current){Object.assign(current,fields,{updatedAt:now,sourceProposal:p.id});p.recordId=current.id;}
 else{const record={...fields,id:randomUUID(),createdBy:user.id,visibility:'private',roles:[user.role],createdAt:now,updatedAt:now,sourceProposal:p.id};db[p.collection].push(record);p.recordId=record.id;}
 audit(db,user,p.operation==='update'?'record.updated':'record.created',p.collection,p.recordId,'Approved onboarding proposal '+p.id);
}
export const onboardingTools=[{name:'propose_onboarding_change',description:'Draft a family profile or goal creation/update for human approval. Never saves records directly. For updates provide recordId and only changed fields. For creation provide all required fields, including enum fields; ask the user for missing facts first. Goals require a positive targetAmount and YYYY-MM-DD targetDate. familyId must reference an existing accessible family; save a new family proposal before linking goals to it.',parameters:{type:'object',properties:{collection:{type:'string',enum:['families','goals']},recordId:{type:'string',description:'Existing record ID for update; empty string for creation'},changes:{type:'object',properties:Object.fromEntries(Object.entries({...schemas.families.fields,...schemas.goals.fields}).map(([key,type])=>[key,Array.isArray(type)?{type:'string',enum:type}:{type:type==='money'?'number':'string'}])),additionalProperties:false}},required:['collection','recordId','changes'],additionalProperties:false}}];
