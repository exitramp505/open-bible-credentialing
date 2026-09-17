import {Navigate,useParams} from "react-router-dom";

export default function StaffApplicantPage(){
  const {id=""}=useParams();
  return <Navigate to={"/staff?app="+encodeURIComponent(id)} replace/>;
}
