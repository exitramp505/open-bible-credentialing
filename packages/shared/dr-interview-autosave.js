/**
 * Serialize confidential interview draft writes. Fast edits cannot be
 * overwritten by a slower earlier network response.
 */
export function createDRInterviewAutosaver({save,onStatus=()=>{},delayMs=700}){
  let current=null,saved=null,timer=null,inFlight=null;
  const copy=d=>JSON.parse(JSON.stringify(d));
  const encode=d=>JSON.stringify(d);
  function clear(){if(timer!==null){clearTimeout(timer);timer=null;}}
  function update(draft){
    current=copy(draft);clear();
    onStatus("pending");
    timer=setTimeout(()=>{timer=null;void flush().catch(()=>{});},delayMs);
  }
  async function flush(){
    clear();
    if(current===null)return;
    if(inFlight){
      await inFlight;
      if(saved!==encode(current))return flush();
      return;
    }
    if(saved===encode(current)){onStatus("saved");return;}
    const next=copy(current),version=encode(next);
    onStatus("saving");
    const task=Promise.resolve().then(()=>save(next))
      .then(()=>{saved=version;onStatus(saved===encode(current)?"saved":"pending");})
      .catch(err=>{onStatus("error",err instanceof Error?err.message:"Could not save");throw err;})
      .finally(()=>{inFlight=null;});
    inFlight=task;
    await task;
    if(saved!==encode(current))return flush();
  }
  function destroy(){clear();}
  function dirty(){return timer!==null||inFlight!==null||(current!==null&&saved!==encode(current));}
  return {update,flush,destroy,dirty};
}
