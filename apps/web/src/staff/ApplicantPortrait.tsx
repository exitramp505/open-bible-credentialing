import {useEffect,useState} from "react";
import {getStaffApplicantMaterials} from "../lib/staffMaterials";
import {requireSupabase} from "../lib/supabase";

export default function ApplicantPortrait({applicationId,applicantName}:{applicationId:string;applicantName:string}){
  const [imageUrl,setImageUrl]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    let url:string|null=null;
    void (async()=>{
      try {
        const materials=await getStaffApplicantMaterials(applicationId);
        const photos=(materials?.documents||[]).filter(item=>item.kind==="photo");
        const photo=photos[photos.length-1];
        if(!photo)return;
        const {data,error}=await requireSupabase().storage.from("credentialing-uploads").download(photo.storagePath);
        if(error||!data||!active||(!data.type.startsWith("image/")&&!/\.(?:jpe?g|png|webp|gif)$/i.test(photo.fileName)))return;
        url=URL.createObjectURL(data);
        setImageUrl(url);
      } catch { /* Missing photos or lack of storage permission use the initials fallback. */ }
    })();
    return ()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[applicationId]);
  const initials=applicantName.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase()||"AP";
  return <div className="staff-applicant-avatar">
    {imageUrl?<img src={imageUrl} alt={"Applicant portrait for "+applicantName}/>:<span aria-hidden="true">{initials}</span>}
  </div>;
}
