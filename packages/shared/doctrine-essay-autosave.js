/**
 * Keep one queued save per essay so slower responses cannot overwrite newer notes.
 * This is intentionally independent of React and does not finalize grading.
 *
 * @typedef {{score:number|null,graderNote:string,doctrinalConcern:boolean,concernNote?:string}} EssayDraft
 * @typedef {"pending"|"saving"|"saved"|"error"|"needs-score"} EssaySaveStatus
 * @typedef {{draft:EssayDraft,saved:string,timer:ReturnType<typeof setTimeout>|null,inFlight:Promise<void>|null}} Entry
 */

/** @param {EssayDraft} draft */
function snapshot(draft) {
  return JSON.stringify({
    score: draft.score,
    graderNote: draft.graderNote,
    doctrinalConcern: draft.doctrinalConcern,
    concernNote: draft.concernNote || ""
  });
}

/**
 * @param {{
 *  save: (questionId:string, draft:EssayDraft)=>Promise<unknown>,
 *  onStatus?: (questionId:string,status:EssaySaveStatus,message?:string)=>void,
 *  delayMs?:number
 * }} options
 */
export function createDoctrineEssayAutosaver({save,onStatus=()=>{},delayMs=650}) {
  /** @type {Map<string,Entry>} */
  const entries = new Map();

  /** @param {string} id @param {EssayDraft} draft */
  function initialize(id,draft) {
    if (entries.has(id)) return;
    const normalized={...draft};
    entries.set(id,{draft:normalized,saved:snapshot(normalized),timer:null,inFlight:null});
  }

  /** @param {Entry} entry */
  function clearTimer(entry) {
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer=null;
    }
  }

  /**
   * @param {string} id
   * @param {EssayDraft} draft
   * @param {boolean} immediate
   */
  function update(id,draft,immediate=false) {
    initialize(id,draft);
    const entry=entries.get(id);
    if (!entry) return;
    entry.draft={...draft};
    clearTimer(entry);
    if (entry.draft.score === null) {
      onStatus(id,"needs-score");
    } else if (snapshot(entry.draft) === entry.saved && !entry.inFlight) {
      onStatus(id,"saved");
    } else {
      onStatus(id,"pending");
      if (immediate) void flush(id).catch(()=>{});
      else entry.timer=setTimeout(()=>{entry.timer=null;void flush(id).catch(()=>{});},delayMs);
    }
  }

  /** @param {string} id */
  async function flush(id) {
    const entry=entries.get(id);
    if (!entry) return;
    clearTimer(entry);
    // The server requires an actual score. Notes entered first remain in this
    // draft, and are persisted together as soon as the reviewer chooses a score.
    if (entry.draft.score === null) return;

    if (entry.inFlight) {
      await entry.inFlight;
      if (entry.saved !== snapshot(entry.draft)) return flush(id);
      return;
    }
    if (entry.saved === snapshot(entry.draft)) {
      onStatus(id,"saved");
      return;
    }

    const task=(async()=>{
      while (entry.draft.score !== null && entry.saved !== snapshot(entry.draft)) {
        const next={...entry.draft};
        const nextSnapshot=snapshot(next);
        onStatus(id,"saving");
        // Each iteration waits for the prior write before saving the newest
        // draft. Do not mark a write as saved until the server confirms it.
        await save(id,next);
        entry.saved=nextSnapshot;
      }
      onStatus(id,"saved");
    })().catch((err)=>{
      onStatus(id,"error",err instanceof Error?err.message:"Could not save this essay.");
      throw err;
    }).finally(()=>{entry.inFlight=null;});
    entry.inFlight=task;
    await task;
  }

  async function flushAll() {
    await Promise.all([...entries.keys()].map(flush));
  }

  function hasUnsavedChanges() {
    return [...entries.values()].some(entry=>entry.inFlight!==null || entry.timer!==null || entry.saved!==snapshot(entry.draft));
  }

  return {initialize,update,flush,flushAll,hasUnsavedChanges};
}
