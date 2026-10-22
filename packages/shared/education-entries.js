// Dynamic education entries while retaining prior Jotform-derived free-text data.
// Existing form submissions are never rewritten merely by opening the application.
const asText = (value) => String(value ?? "").trim();
export const EMPTY_SCHOOL = () => ({id: crypto.randomUUID(), schoolName:"", location:"", program:"", dates:"", outcome:"", notes:""});
export const EMPTY_CERTIFICATE = () => ({id: crypto.randomUUID(), provider:"", program:"", completed:"", notes:""});

function recordOrNull(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}
function sanitizeEntries(value, type) {
  if (!Array.isArray(value)) return null;
  return value.slice(0,50).map((entry,index) => {
    const row = recordOrNull(entry) || {};
    const base = type === "school"
      ? {schoolName:"",location:"",program:"",dates:"",outcome:"",notes:""}
      : {provider:"",program:"",completed:"",notes:""};
    return {id:asText(row.id)||`${type}-${index}`, ...Object.fromEntries(Object.keys(base).map((key)=>[key,asText(row[key])]))};
  });
}
export function educationEntriesFromAnswers(answers) {
  const schools = sanitizeEntries(answers?.schools,"school") ??
    Array.from({length:5}, (_,i)=>({id:`legacy-school-${i+1}`,schoolName:"",location:"",program:"",dates:"",outcome:"",notes:asText(answers?.[`collegeEducation${i+1}`])}))
      .filter((entry)=>entry.notes);
  const certificates = sanitizeEntries(answers?.certificates,"certificate") ??
    Array.from({length:4}, (_,i)=>({id:`legacy-certificate-${i+1}`,provider:"",program:"",completed:"",notes:asText(answers?.[`certificateProgram${i+1}`])}))
      .filter((entry)=>entry.notes);
  return {schools,certificates};
}

export function educationEntryIsFilled(entry) {
  return Object.entries(entry).some(([key,value])=>key!=="id"&&asText(value)!=="");
}
