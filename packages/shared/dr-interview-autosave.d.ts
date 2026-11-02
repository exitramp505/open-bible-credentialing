export type DRSaveState="pending"|"saving"|"saved"|"error";
export declare function createDRInterviewAutosaver<T>(options:{
 save:(draft:T)=>Promise<unknown>; onStatus?:(status:DRSaveState,message?:string)=>void;delayMs?:number;
}):{
 update:(draft:T)=>void;flush:()=>Promise<void>;destroy:()=>void;dirty:()=>boolean;
};
