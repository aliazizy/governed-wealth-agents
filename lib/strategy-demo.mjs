export function demoGoals(asOf=new Date()){
 const now=new Date(asOf).toISOString();const date=years=>{const d=new Date(asOf);d.setUTCFullYear(d.getUTCFullYear()+years);return d.toISOString().slice(0,10)};
 return [
  ['preserve','Preserve family purchasing power','Wealth floor',100000000,10,'Essential','Minimum real net worth in today’s GBP; an illustrative objective, not a guarantee.'],
  ['education','Next-generation education and enterprise capital','One-off spending',2000000,4,'Important','Additional one-off capital budget, separate from recurring annual spending.'],
  ['endowment','Foundation long-term endowment','One-off spending',5000000,8,'Aspirational','Additional one-off philanthropic outflow. Do not also include it in the recurring spending assumption.']
 ].map(([id,name,kind,targetAmount,years,priority,notes])=>({id:'demo-goal-'+id,name,familyId:'demo-kelvin-family',kind,targetAmount,currency:'GBP',targetDate:date(years),priority,notes,visibility:'family',createdBy:'demo-loader',createdAt:now,updatedAt:now,demo:'kelvin-demo-v1'}));
}
