/** Native applicant lesson progress. This is read-only staff presentation and
 * never approves a credential, records a lesson, or grants access. */
export const NATIVE_LEARNING_GROUPS={
  "pathways-intro":["pathway_to_credentials"],
  'our-statements':['our_statements'],
  orientation:["orientation_who_we_are","orientation_how_we_function","orientation_how_we_minister"],
  "regional-orientation":["open_bible_east"]
};

export function nativeLearningSummary(rows,key,available){
  const expected=NATIVE_LEARNING_GROUPS[key];
  if(!expected)return null;
  if(!available)return {available:false,label:"Checking progress",complete:false,completed:0,total:0};
  const selected=expected.map(sectionKey=>
    (Array.isArray(rows)?rows:[]).find(item=>item.sectionKey===sectionKey)
  );
  if(selected.some(item=>!item||!Number.isFinite(item.total)||item.total<1))
    return {available:false,label:"Progress unavailable",complete:false,completed:0,total:0};
  const completed=selected.reduce((sum,item)=>sum+Math.max(0,Math.min(item.completed,item.total)),0);
  const total=selected.reduce((sum,item)=>sum+item.total,0);
  const complete=total>0&&completed===total;
  return {available:true,complete,completed,total,
    label:complete?"Completed":completed>0?completed+" of "+total+" lessons completed":"Not started"};
}
